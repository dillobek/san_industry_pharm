import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { resolveRange } from '../lib/dates.js';

const r = Router();
r.use(perm('finance'));

r.get('/accounts', ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT a.*, COALESCE(sum(CASE WHEN t.direction='in' THEN t.amount ELSE -t.amount END),0) AS balance
     FROM cash_accounts a LEFT JOIN cash_transactions t ON t.account_id=a.id GROUP BY a.id ORDER BY a.id`) });
}));

r.get('/transactions', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT t.*, a.name AS account_name, u.full_name FROM cash_transactions t JOIN cash_accounts a ON a.id=t.account_id
     LEFT JOIN users u ON u.id=t.user_id
     WHERE ($1::int IS NULL OR t.account_id=$1) AND ($2::date IS NULL OR t.created_at >= $2::date)
     ORDER BY t.id DESC LIMIT 300`, [req.query.account_id || null, req.query.from || null]) });
}));

r.post('/transactions', ah(async (req, res) => {
  const b = z.object({
    account_id: z.number().int(), direction: z.enum(['in', 'out']), amount: z.number().positive(),
    category: z.string().min(2), description: z.string().optional()
  }).parse(req.body);
  const row = await db.one(
    `INSERT INTO cash_transactions (account_id, direction, amount, category, description, user_id)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [b.account_id, b.direction, b.amount, b.category, b.description || null, req.user.id]);
  await audit(req, 'cash.create', 'cash_transaction', row.id, b);
  res.status(201).json(row);
}));

/**
 * Barcha pul harakatlari bitta jurnalda: mijoz to'lovlari (Click, Payme, naqd, bank), kassa kirim-chiqimlari
 * va agentlar operatsiyalari. Filtrlar: kind, direction, from, to, q (izoh, raqam, nom bo'yicha qidiruv).
 */
r.get('/ledger', ah(async (req, res) => {
  const f = z.object({
    kind: z.enum(['payment', 'cash', 'agent']).optional(),
    direction: z.enum(['in', 'out']).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    q: z.string().trim().max(100).optional()
  }).parse(req.query);
  const rows = await db.many(
    `WITH j AS (
       SELECT 'payment' AS kind, 'p-'||p.id AS uid, 'in' AS direction, p.amount, p.provider AS method,
              COALESCE(o.number, '') AS ref, COALESCE(ph.name, o.contact_name, '') AS party,
              'Mijoz to''lovi' AS title, p.provider_txn_id AS note, ag.full_name AS actor, 'approved' AS status, p.created_at
         FROM payments p LEFT JOIN orders o ON o.id=p.order_id LEFT JOIN pharmacies ph ON ph.id=COALESCE(p.pharmacy_id, o.pharmacy_id)
         LEFT JOIN users ag ON ag.id=p.agent_id
       UNION ALL
       SELECT 'cash', 'c-'||t.id, t.direction, t.amount, a.name, COALESCE(t.ref_id, ''), '', t.category, t.description, u.full_name, 'approved', t.created_at
         FROM cash_transactions t JOIN cash_accounts a ON a.id=t.account_id LEFT JOIN users u ON u.id=t.user_id
       UNION ALL
       SELECT 'agent', 'a-'||l.id, CASE WHEN l.type IN ('collect','sale','stock_in') THEN 'in' ELSE 'out' END, l.amount, l.type,
              COALESCE(o.number, ''), COALESCE(ph.name, ''), l.type, l.note, ag.full_name, l.status, l.created_at
         FROM agent_ledger l JOIN users ag ON ag.id=l.agent_id LEFT JOIN pharmacies ph ON ph.id=l.pharmacy_id LEFT JOIN orders o ON o.id=l.order_id
     )
     SELECT * FROM j
      WHERE ($1::text IS NULL OR kind=$1) AND ($2::text IS NULL OR direction=$2)
        AND ($3::date IS NULL OR created_at >= $3::date) AND ($4::date IS NULL OR created_at < $4::date + 1)
        AND ($5::text IS NULL OR concat_ws(' ', ref, party, title, note, actor, method) ILIKE '%'||$5||'%')
      ORDER BY created_at DESC LIMIT 500`,
    [f.kind || null, f.direction || null, f.from || null, f.to || null, f.q || null]);
  // Jami: agent operatsiyalari ichki hisob — kirim/chiqim yig'indisiga faqat haqiqiy pul (to'lov va kassa) qo'shiladi
  const money = rows.filter((x) => x.kind !== 'agent' && x.status === 'approved');
  const sum = (d) => money.filter((x) => x.direction === d).reduce((a, x) => a + Number(x.amount), 0);
  res.json({ items: rows, totals: { in: sum('in'), out: sum('out'), net: sum('in') - sum('out'), count: rows.length } });
}));

/** Foyda va zarar (oddiy boshqaruv hisobi) */
r.get('/pnl', ah(async (req, res) => {
  const { from, to } = await resolveRange(req.query.from, req.query.to);
  const rev = await db.one(
    `SELECT COALESCE(sum(subtotal),0) AS v FROM orders WHERE status<>'cancelled' AND created_at >= $1::date AND created_at < $2::date + 1`, [from, to]);
  // Tannarx: sotilgan dona × mahsulotning oxirgi chiqarilgan partiyasi tannarxi
  const cogs = await db.one(
    `SELECT COALESCE(sum(oi.units * COALESCE(
        (SELECT unit_cost FROM batches b WHERE b.product_id=oi.product_id AND b.unit_cost IS NOT NULL ORDER BY b.id DESC LIMIT 1), 0)),0) AS v
     FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE o.status<>'cancelled' AND o.created_at >= $1::date AND o.created_at < $2::date + 1`, [from, to]);
  const expenses = await db.many(
    `SELECT category, sum(amount) AS amount FROM cash_transactions
     WHERE direction='out' AND category NOT IN ('Xomashyo','Qadoq materiallari') AND created_at >= $1::date AND created_at < $2::date + 1
     GROUP BY category ORDER BY amount DESC`, [from, to]);
  const opex = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const gross = Number(rev.v) - Number(cogs.v);
  res.json({ from, to, revenue: Number(rev.v), cogs: Number(cogs.v), gross, opex, net: gross - opex, expenses });
}));

export default r;
