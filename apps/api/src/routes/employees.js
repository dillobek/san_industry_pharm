import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { today } from '../lib/dates.js';

const r = Router();
r.use(perm('employees'));

r.get('/', ah(async (req, res) => {
  const day = req.query.day || (await today());
  const items = await db.many(
    `SELECT e.*, a.check_in, a.check_out, r.name AS role_name
     FROM employees e LEFT JOIN attendance a ON a.employee_id=e.id AND a.day=$1
     LEFT JOIN users u ON u.id=e.user_id LEFT JOIN roles r ON r.id=u.role_id
     WHERE e.is_active ORDER BY e.department, e.full_name`, [day]);
  const departments = await db.many(
    `SELECT e.department, count(*)::int AS total, count(a.check_in)::int AS present
     FROM employees e LEFT JOIN attendance a ON a.employee_id=e.id AND a.day=$1 WHERE e.is_active GROUP BY e.department ORDER BY e.department`, [day]);
  const payroll = await db.one(
    `SELECT COALESCE(sum(salary) FILTER (WHERE pay_type='salary'),0) AS salary,
            COALESCE(sum(salary) FILTER (WHERE pay_type='piece'),0) AS piece,
            COALESCE(sum(salary) FILTER (WHERE pay_type='bonus'),0) AS bonus FROM employees WHERE is_active`);
  res.json({ day, items, departments, payroll });
}));

const schema = z.object({
  full_name: z.string().min(2), position: z.string(), department: z.string(), shift: z.string().optional(),
  pay_type: z.enum(['salary', 'piece', 'bonus']).default('salary'), salary: z.number().nonnegative().default(0),
  hired_at: z.string().optional(), user_id: z.number().int().optional().nullable()
});

r.post('/', ah(async (req, res) => {
  const b = schema.parse(req.body);
  const row = await db.one(
    `INSERT INTO employees (full_name, position, department, shift, pay_type, salary, hired_at, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [b.full_name, b.position, b.department, b.shift || null, b.pay_type, b.salary, b.hired_at || null, b.user_id || null]);
  await audit(req, 'employee.create', 'employee', row.id);
  res.status(201).json(row);
}));

r.put('/:id', ah(async (req, res) => {
  const b = schema.partial().extend({ is_active: z.boolean().optional() }).parse(req.body);
  const sets = Object.keys(b).map((k, i) => `${k}=$${i + 2}`).join(', ');
  if (sets) await db.query(`UPDATE employees SET ${sets} WHERE id=$1`, [req.params.id, ...Object.values(b)]);
  res.json({ ok: true });
}));

/** Davomat: kelish/ketish (turniket, bot yoki qo'lda) */
r.post('/:id/attendance', ah(async (req, res) => {
  const { action, source } = z.object({ action: z.enum(['in', 'out']), source: z.string().default('manual') }).parse(req.body);
  if (action === 'in') {
    await db.query(
      `INSERT INTO attendance (employee_id, day, check_in, source) VALUES ($1, CURRENT_DATE, now(), $2)
       ON CONFLICT (employee_id, day) DO NOTHING`, [req.params.id, source]);
  } else {
    await db.query('UPDATE attendance SET check_out=now() WHERE employee_id=$1 AND day=CURRENT_DATE', [req.params.id]);
  }
  res.json({ ok: true });
}));

export default r;
