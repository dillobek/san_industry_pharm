import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, forbidden, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm, requireRole } from '../middleware/auth.js';
import { applyPayment, createOrder } from '../services/orders.js';
import { pickFEFO, returnProduct } from '../services/stock.js';
import { resolveRange } from '../lib/dates.js';

/*
 * Agent balansi (korxona oldidagi javobgarlik):
 *   + ombordan olingan tovar qiymati (stock_in)
 *   − omborga qaytarilgan tovar (stock_return)
 *   − kassaga topshirilgan pul (handover)
 * Sotuv va yig'im balansni o'zgartirmaydi: tovar → mijoz qarzi → agent qo'lidagi naqd pulga aylanadi.
 * Shuning uchun: balans = qo'lidagi tovar + mijozlar qarzi + qo'lidagi naqd.
 */
export async function agentSummary(agentId) {
  return db.one(
    `SELECT u.id, u.full_name, u.phone, u.region,
       COALESCE((SELECT sum(balance_delta) FROM agent_ledger WHERE agent_id=u.id AND status='approved'),0) AS balance,
       COALESCE((SELECT sum(s.units * p.wholesale_price) FROM agent_stock s JOIN products p ON p.id=s.product_id WHERE s.agent_id=u.id),0) AS stock_value,
       COALESCE((SELECT sum(total - paid_amount) FROM orders WHERE agent_id=u.id AND status<>'cancelled'),0) AS clients_debt,
       COALESCE((SELECT sum(total - paid_amount) FROM orders WHERE agent_id=u.id AND status<>'cancelled' AND due_date < CURRENT_DATE),0) AS overdue,
       COALESCE((SELECT sum(amount) FROM agent_ledger WHERE agent_id=u.id AND type='collect' AND status='approved'),0)
         - COALESCE((SELECT sum(amount) FROM agent_ledger WHERE agent_id=u.id AND type='handover' AND status='approved'),0) AS cash_in_hand,
       COALESCE((SELECT sum(amount) FROM agent_ledger WHERE agent_id=u.id AND type='sale' AND created_at >= date_trunc('month', now())),0) AS month_sales,
       COALESCE((SELECT sum(amount) FROM agent_ledger WHERE agent_id=u.id AND type='collect' AND created_at::date = CURRENT_DATE),0) AS today_collected
     FROM users u WHERE u.id=$1`, [agentId]);
}

async function akt(agentId, from, to) {
  const opening = await db.one(
    `SELECT COALESCE(sum(balance_delta),0) AS v FROM agent_ledger WHERE agent_id=$1 AND status='approved' AND created_at < $2::date`, [agentId, from]);
  const byType = await db.many(
    `SELECT type, sum(amount) AS amount, sum(balance_delta) AS delta FROM agent_ledger
     WHERE agent_id=$1 AND status='approved' AND created_at >= $2::date AND created_at < $3::date + 1 GROUP BY type`, [agentId, from, to]);
  const rows = await db.many(
    `SELECT l.*, ph.name AS pharmacy_name, o.number AS order_number FROM agent_ledger l
     LEFT JOIN pharmacies ph ON ph.id=l.pharmacy_id LEFT JOIN orders o ON o.id=l.order_id
     WHERE l.agent_id=$1 AND l.created_at >= $2::date AND l.created_at < $3::date + 1 ORDER BY l.id DESC`, [agentId, from, to]);
  const closing = Number(opening.v) + byType.reduce((s, x) => s + Number(x.delta), 0);
  return { from, to, opening: Number(opening.v), by_type: byType, closing, rows };
}


// ==================== ADMIN / ERP tomoni ====================
export const adminRouter = Router();

adminRouter.get('/', perm('agents'), ah(async (_req, res) => {
  const agents = await db.many(`SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='agent' AND u.is_active ORDER BY u.full_name`);
  const items = await Promise.all(agents.map((a) => agentSummary(a.id)));
  const aging = await db.one(
    `SELECT
       COALESCE(sum(rest) FILTER (WHERE age <= 30),0) AS d0_30,
       COALESCE(sum(rest) FILTER (WHERE age BETWEEN 31 AND 60),0) AS d31_60,
       COALESCE(sum(rest) FILTER (WHERE age BETWEEN 61 AND 90),0) AS d61_90,
       COALESCE(sum(rest) FILTER (WHERE age > 90),0) AS d90
     FROM (SELECT total - paid_amount AS rest, CURRENT_DATE - created_at::date AS age FROM orders
           WHERE status<>'cancelled' AND total > paid_amount) x`);
  res.json({ items, aging });
}));

adminRouter.get('/approvals', perm('agents'), ah(async (req, res) => {
  const items = await db.many(
    `SELECT a.*, u.full_name AS agent_name, ph.name AS pharmacy_name FROM approvals a JOIN users u ON u.id=a.agent_id
     LEFT JOIN pharmacies ph ON ph.id = (a.payload->>'pharmacy_id')::bigint
     WHERE ($1::text IS NULL OR a.status=$1) ORDER BY a.id DESC LIMIT 200`, [req.query.status || 'pending']);
  const names = Object.fromEntries((await db.many('SELECT id, name FROM products')).map((p) => [p.id, p.name]));
  for (const a of items) for (const i of a.payload.items || []) i.name = names[i.product_id];
  res.json({ items });
}));

adminRouter.post('/approvals/:id/decide', perm('agents'), ah(async (req, res) => {
  const { approve, note } = z.object({ approve: z.boolean(), note: z.string().optional() }).parse(req.body);
  await tx(async (t) => {
    const a = await t.one('SELECT * FROM approvals WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!a) throw notFound();
    if (a.status !== 'pending') throw badRequest('So\'rov allaqachon ko\'rib chiqilgan');
    const status = approve ? 'approved' : 'rejected';
    await t.query('UPDATE approvals SET status=$2, decided_by=$3, decided_at=now() WHERE id=$1', [a.id, status, req.user.id]);

    if (a.type === 'stock_request' && approve) {
      // Ombordan FEFO bo'yicha yechib, agent qo'liga beramiz
      let value = 0;
      for (const it of a.payload.items) {
        const p = await t.one('SELECT id, pack_size, wholesale_price FROM products WHERE id=$1', [it.product_id]);
        const units = it.blocks * p.pack_size;
        await pickFEFO(t, 'product', p.id, units, { reason: `Agentga berildi (so'rov #${a.id})`, refType: 'approval', refId: a.id, userId: req.user.id });
        await t.query(
          `INSERT INTO agent_stock (agent_id, product_id, units) VALUES ($1,$2,$3)
           ON CONFLICT (agent_id, product_id) DO UPDATE SET units = agent_stock.units + EXCLUDED.units`, [a.agent_id, p.id, units]);
        value += units * Number(p.wholesale_price);
      }
      await t.query(
        `INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, items, status, decided_by, decided_at, note)
         VALUES ($1,'stock_in',$2,$2,$3,'approved',$4,now(),$5)`, [a.agent_id, value, JSON.stringify(a.payload.items), req.user.id, `So'rov #${a.id}`]);
    }
    if (a.type === 'return' && approve) {
      let value = 0;
      for (const it of a.payload.items) {
        const p = await t.one('SELECT id, wholesale_price FROM products WHERE id=$1', [it.product_id]);
        const upd = await t.one('UPDATE agent_stock SET units = units - $3 WHERE agent_id=$1 AND product_id=$2 AND units >= $3 RETURNING units',
          [a.agent_id, p.id, it.units]);
        if (!upd) throw badRequest('Agentda bunday miqdor yo\'q');
        await returnProduct(t, p.id, it.units, { reason: `Agentdan qaytdi (#${a.id})`, refType: 'approval', refId: a.id, userId: req.user.id });
        value += it.units * Number(p.wholesale_price);
      }
      await t.query(
        `INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, items, status, decided_by, decided_at)
         VALUES ($1,'stock_return',$2,$3,$4,'approved',$5,now())`, [a.agent_id, value, -value, JSON.stringify(a.payload.items), req.user.id]);
    }
    if (a.type === 'handover' && a.ledger_id) {
      await t.query('UPDATE agent_ledger SET status=$2, decided_by=$3, decided_at=now(), note=COALESCE($4,note) WHERE id=$1',
        [a.ledger_id, status, req.user.id, note || null]);
      if (approve) {
        await t.query(
          `INSERT INTO cash_transactions (account_id, direction, amount, category, description, ref_type, ref_id, user_id)
           SELECT id, 'in', $1, 'Agentdan tushum', $2, 'agent_ledger', $3, $4 FROM cash_accounts WHERE kind='cash' ORDER BY id LIMIT 1`,
          [a.payload.amount, `Agent #${a.agent_id} kassaga topshirdi`, String(a.ledger_id), req.user.id]);
      }
    }
  });
  await audit(req, 'approval.decide', 'approval', req.params.id, { approve });
  res.json({ ok: true });
}));

adminRouter.get('/:id/akt', perm('agents'), ah(async (req, res) => {
  const { from, to } = await resolveRange(req.query.from, req.query.to);
  const s = await agentSummary(req.params.id);
  if (!s) throw notFound();
  res.json({ agent: s, ...(await akt(req.params.id, from, to)) });
}));

// ==================== AGENT ilovasi / bot tomoni ====================
export const agentRouter = Router();
agentRouter.use(requireRole('agent'));

agentRouter.get('/me', ah(async (req, res) => {
  const summary = await agentSummary(req.user.id);
  const stock = await db.many(
    `SELECT s.product_id, p.name, p.pack_size, s.units, s.units * p.wholesale_price AS value
     FROM agent_stock s JOIN products p ON p.id=s.product_id WHERE s.agent_id=$1 AND s.units > 0 ORDER BY p.name`, [req.user.id]);
  const recent = await db.many(
    `SELECT l.id, l.type, l.amount, l.balance_delta, l.status, l.created_at, ph.name AS pharmacy_name
     FROM agent_ledger l LEFT JOIN pharmacies ph ON ph.id=l.pharmacy_id WHERE l.agent_id=$1 ORDER BY l.id DESC LIMIT 20`, [req.user.id]);
  res.json({ summary, stock, recent });
}));

agentRouter.get('/pharmacies', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT ph.*, COALESCE(d.debt,0) AS debt, COALESCE(d.overdue,0) AS overdue, d.last_order
     FROM pharmacies ph LEFT JOIN LATERAL (
       SELECT sum(total - paid_amount) AS debt,
              sum(total - paid_amount) FILTER (WHERE due_date < CURRENT_DATE) AS overdue, max(created_at) AS last_order
       FROM orders WHERE pharmacy_id=ph.id AND status<>'cancelled') d ON true
     WHERE ph.agent_id=$1 ORDER BY d.overdue DESC NULLS LAST, ph.name`, [req.user.id]) });
}));

agentRouter.get('/pharmacies/:id/orders', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT id, number, total, paid_amount, total - paid_amount AS rest, due_date, created_at FROM orders
     WHERE pharmacy_id=$1 AND agent_id=$2 AND status<>'cancelled' AND total > paid_amount ORDER BY created_at`, [req.params.id, req.user.id]) });
}));

/** Ombordan tovar so'rash — admin tasdiqlaydi */
agentRouter.post('/stock-request', ah(async (req, res) => {
  const { items } = z.object({ items: z.array(z.object({ product_id: z.number().int(), blocks: z.number().int().positive() })).min(1) }).parse(req.body);
  const a = await db.one(`INSERT INTO approvals (type, agent_id, payload) VALUES ('stock_request',$1,$2) RETURNING id`, [req.user.id, { items }]);
  res.status(201).json({ id: a.id, status: 'pending' });
}));

/** Dorixonaga o'z qo'lidagi tovardan sotish (buyurtma + hisob-faktura) */
agentRouter.post('/sales', ah(async (req, res) => {
  const b = z.object({
    pharmacy_id: z.number().int(),
    items: z.array(z.object({ product_id: z.number().int(), qty: z.number().int().positive() })).min(1),
    payment_method: z.enum(['cash', 'bank', 'credit']).default('credit'),
    due_days: z.number().int().min(0).max(90).default(30),
    paid_now: z.number().nonnegative().default(0),
    comment: z.string().optional()
  }).parse(req.body);
  const order = await tx(async (t) => {
    const ph = await t.one('SELECT * FROM pharmacies WHERE id=$1', [b.pharmacy_id]);
    if (!ph) throw notFound('Dorixona topilmadi');
    if (ph.agent_id !== req.user.id) throw forbidden('Bu dorixona sizga biriktirilmagan');
    const { due } = await t.one(`SELECT to_char(CURRENT_DATE + $1::int, 'YYYY-MM-DD') AS due`, [b.due_days]);
    const o = await createOrder(t, { ...b, mode: 'block', channel: 'agent', agent_id: req.user.id, due_date: due, delivery_fee: 0 }, req.user.id);
    // Kredit limitini tekshirish
    const debt = await t.one(`SELECT COALESCE(sum(total - paid_amount),0) AS d FROM orders WHERE pharmacy_id=$1 AND status<>'cancelled'`, [ph.id]);
    if (Number(ph.credit_limit) > 0 && Number(debt.d) - b.paid_now > Number(ph.credit_limit)) {
      throw badRequest(`Kredit limiti oshadi (limit ${ph.credit_limit}, qarz ${debt.d})`, 'credit_limit');
    }
    const items = await t.many('SELECT product_id, units FROM order_items WHERE order_id=$1', [o.id]);
    for (const i of items) {
      const upd = await t.one('UPDATE agent_stock SET units = units - $3 WHERE agent_id=$1 AND product_id=$2 AND units >= $3 RETURNING units',
        [req.user.id, i.product_id, i.units]);
      if (!upd) throw badRequest('Qo\'lingizda yetarli tovar yo\'q', 'agent_stock');
    }
    await t.query(`UPDATE orders SET status='delivered' WHERE id=$1`, [o.id]);
    await t.query(`INSERT INTO order_events (order_id, status, user_id) VALUES ($1,'delivered',$2)`, [o.id, req.user.id]);
    await t.query(
      `INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, pharmacy_id, order_id, items) VALUES ($1,'sale',$2,0,$3,$4,$5)`,
      [req.user.id, o.total, ph.id, o.id, JSON.stringify(b.items)]);
    await t.query('INSERT INTO invoices (order_id) VALUES ($1)', [o.id]);
    if (b.paid_now > 0) {
      await applyPayment(t, { order_id: o.id, provider: b.payment_method === 'bank' ? 'bank' : 'cash', amount: b.paid_now, agent_id: req.user.id });
      if (b.payment_method !== 'bank') {
        await t.query(`INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, pharmacy_id, order_id) VALUES ($1,'collect',$2,0,$3,$4)`,
          [req.user.id, b.paid_now, ph.id, o.id]);
      }
    }
    return o;
  });
  res.status(201).json(order);
}));

/** Dorixonadan to'lov qabul qilish — eng eski qarzlardan boshlab yopiladi */
agentRouter.post('/collect', ah(async (req, res) => {
  const b = z.object({
    pharmacy_id: z.number().int(), amount: z.number().positive(),
    provider: z.enum(['cash', 'bank', 'card']).default('cash'), order_ids: z.array(z.number().int()).optional()
  }).parse(req.body);
  const out = await tx(async (t) => {
    const orders = await t.many(
      `SELECT id, total - paid_amount AS rest FROM orders WHERE pharmacy_id=$1 AND agent_id=$2 AND status<>'cancelled'
         AND total > paid_amount AND ($3::bigint[] IS NULL OR id = ANY($3)) ORDER BY created_at`,
      [b.pharmacy_id, req.user.id, b.order_ids || null]);
    const totalRest = orders.reduce((s, o) => s + Number(o.rest), 0);
    if (b.amount > totalRest + 0.01) throw badRequest(`Summa qarzdan ko'p (qarz: ${totalRest})`);
    let left = b.amount;
    const applied = [];
    for (const o of orders) {
      if (left <= 0) break;
      const pay = Math.min(left, Number(o.rest));
      await applyPayment(t, { order_id: o.id, provider: b.provider, amount: pay, agent_id: req.user.id });
      await t.query(`INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, pharmacy_id, order_id) VALUES ($1,'collect',$2,0,$3,$4)`,
        [req.user.id, pay, b.pharmacy_id, o.id]);
      applied.push({ order_id: o.id, amount: pay });
      left -= pay;
    }
    return applied;
  });
  res.json({ ok: true, applied: out });
}));

/** Naqd pulni kassaga topshirish — kassir/admin tasdiqlaydi */
agentRouter.post('/handover', ah(async (req, res) => {
  const { amount } = z.object({ amount: z.number().positive() }).parse(req.body);
  const s = await agentSummary(req.user.id);
  if (amount > Number(s.cash_in_hand) + 0.01) throw badRequest(`Qo'lingizdagi naqd: ${s.cash_in_hand}`);
  const id = await tx(async (t) => {
    const l = await t.one(`INSERT INTO agent_ledger (agent_id, type, amount, balance_delta, status) VALUES ($1,'handover',$2,$3,'pending') RETURNING id`,
      [req.user.id, amount, -amount]);
    const a = await t.one(`INSERT INTO approvals (type, agent_id, ledger_id, payload) VALUES ('handover',$1,$2,$3) RETURNING id`,
      [req.user.id, l.id, { amount }]);
    return a.id;
  });
  res.status(201).json({ id, status: 'pending' });
}));

agentRouter.post('/returns', ah(async (req, res) => {
  const { items, reason } = z.object({
    items: z.array(z.object({ product_id: z.number().int(), units: z.number().int().positive() })).min(1), reason: z.string().optional()
  }).parse(req.body);
  const a = await db.one(`INSERT INTO approvals (type, agent_id, payload) VALUES ('return',$1,$2) RETURNING id`, [req.user.id, { items, reason }]);
  res.status(201).json({ id: a.id, status: 'pending' });
}));

agentRouter.post('/discount-request', ah(async (req, res) => {
  const b = z.object({ pharmacy_id: z.number().int(), percent: z.number().min(0.5).max(30), reason: z.string() }).parse(req.body);
  const a = await db.one(`INSERT INTO approvals (type, agent_id, payload) VALUES ('discount',$1,$2) RETURNING id`, [req.user.id, b]);
  res.status(201).json({ id: a.id, status: 'pending' });
}));

agentRouter.get('/akt', ah(async (req, res) => {
  const { from, to } = await resolveRange(req.query.from, req.query.to);
  res.json(await akt(req.user.id, from, to));
}));
