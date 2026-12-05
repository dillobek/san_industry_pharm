import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { applyPayment, createOrder } from '../services/orders.js';
import { pickFEFO } from '../services/stock.js';
import { notifyOrderStatus } from '../services/notify.js';

const r = Router();

const FLOW = { new: ['confirmed', 'cancelled'], confirmed: ['picking', 'cancelled'], picking: ['shipping'], shipping: ['delivered'], delivered: [], cancelled: [] };

r.get('/orders', perm('sales'), ah(async (req, res) => {
  const { status, channel, q } = req.query;
  const items = await db.many(
    `SELECT o.id, o.number, o.channel, o.mode, o.status, o.payment_status, o.payment_method, o.total, o.paid_amount,
            o.created_at, o.contact_name, o.contact_phone, ph.name AS pharmacy_name, ph.region, ag.full_name AS agent_name
     FROM orders o LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id LEFT JOIN users ag ON ag.id=o.agent_id
     WHERE ($1::text IS NULL OR o.status=$1) AND ($2::text IS NULL OR o.channel=$2)
       AND ($3::text IS NULL OR o.number ILIKE '%'||$3||'%' OR ph.name ILIKE '%'||$3||'%' OR o.contact_phone LIKE '%'||$3||'%')
     ORDER BY o.id DESC LIMIT 300`, [status || null, channel || null, q || null]);
  const counts = await db.many(`SELECT status, count(*)::int AS n FROM orders GROUP BY status`);
  res.json({ items, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
}));

r.get('/orders/:id', perm('sales'), ah(async (req, res) => {
  const o = await db.one(
    `SELECT o.*, ph.name AS pharmacy_name, ph.region, ag.full_name AS agent_name, i.number AS invoice_number, i.efaktura_status
     FROM orders o LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id LEFT JOIN users ag ON ag.id=o.agent_id
     LEFT JOIN invoices i ON i.order_id=o.id WHERE o.id=$1`, [req.params.id]);
  if (!o) throw notFound();
  const [items, events, payments] = await Promise.all([
    db.many('SELECT oi.*, p.name, p.pack_size FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE order_id=$1', [o.id]),
    db.many('SELECT e.*, u.full_name FROM order_events e LEFT JOIN users u ON u.id=e.user_id WHERE order_id=$1 ORDER BY e.id', [o.id]),
    db.many('SELECT * FROM payments WHERE order_id=$1 ORDER BY id', [o.id])
  ]);
  res.json({ ...o, items, events, payments });
}));

export const orderInput = z.object({
  pharmacy_id: z.number().int().optional(),
  agent_id: z.number().int().optional(),
  mode: z.enum(['piece', 'block']),
  items: z.array(z.object({ product_id: z.number().int(), qty: z.number().int().positive() })).min(1),
  payment_method: z.enum(['cash', 'click', 'payme', 'bank', 'card', 'credit']).optional(),
  contact_name: z.string().optional(), contact_phone: z.string().optional(),
  address: z.string().optional(), comment: z.string().optional(), due_date: z.string().optional()
});

r.post('/orders', perm('sales'), ah(async (req, res) => {
  const b = orderInput.parse(req.body);
  const order = await tx((t) => createOrder(t, { ...b, channel: 'crm' }, req.user.id));
  await audit(req, 'order.create', 'order', order.id);
  res.status(201).json(order);
}));

/** Holatni o'zgartirish. "picking" bosqichida tovar ombordan FEFO bo'yicha yechiladi */
r.post('/orders/:id/status', perm('sales'), ah(async (req, res) => {
  const { status } = z.object({ status: z.enum(['confirmed', 'picking', 'shipping', 'delivered', 'cancelled']) }).parse(req.body);
  const order = await tx(async (t) => {
    const o = await t.one('SELECT * FROM orders WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!o) throw notFound();
    if (!FLOW[o.status].includes(status)) throw badRequest(`"${o.status}" holatidan "${status}" ga o'tib bo'lmaydi`);
    // Agent o'z qo'lidagi tovardan sotgan buyurtma ombordan yechilmaydi
    if (status === 'picking' && o.channel !== 'agent') {
      const items = await t.many('SELECT product_id, units FROM order_items WHERE order_id=$1', [o.id]);
      for (const i of items) {
        await pickFEFO(t, 'product', i.product_id, i.units, { reason: `Buyurtma ${o.number}`, refType: 'order', refId: o.id, userId: req.user.id });
      }
    }
    await t.query('UPDATE orders SET status=$2, updated_at=now() WHERE id=$1', [o.id, status]);
    await t.query('INSERT INTO order_events (order_id, status, user_id) VALUES ($1,$2,$3)', [o.id, status, req.user.id]);
    return { ...o, status };
  });
  notifyOrderStatus(order).catch(() => {});
  await audit(req, 'order.status', 'order', order.id, { status });
  res.json({ ok: true, status });
}));

r.post('/orders/:id/invoice', perm('sales'), ah(async (req, res) => {
  const inv = await db.one(
    `INSERT INTO invoices (order_id) VALUES ($1) ON CONFLICT (order_id) DO UPDATE SET order_id=EXCLUDED.order_id RETURNING *`, [req.params.id]);
  res.json(inv);
}));

r.post('/orders/:id/payments', perm('sales'), ah(async (req, res) => {
  const b = z.object({ provider: z.enum(['cash', 'bank', 'card']), amount: z.number().positive() }).parse(req.body);
  const out = await tx((t) => applyPayment(t, { order_id: Number(req.params.id), ...b }));
  await audit(req, 'order.payment', 'order', req.params.id, b);
  res.json(out);
}));

r.get('/invoices', perm('sales'), ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT i.*, o.number AS order_number, o.total, o.paid_amount, o.total - o.paid_amount AS rest, o.channel, o.status AS shipping_status,
            ph.name AS pharmacy_name, ag.full_name AS agent_name
     FROM invoices i JOIN orders o ON o.id=i.order_id LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id
     LEFT JOIN users ag ON ag.id=o.agent_id ORDER BY i.id DESC LIMIT 300`) });
}));

r.put('/invoices/:id', perm('sales'), ah(async (req, res) => {
  const { efaktura_status } = z.object({ efaktura_status: z.enum(['draft', 'sent', 'signed', 'rejected']) }).parse(req.body);
  await db.query('UPDATE invoices SET efaktura_status=$2 WHERE id=$1', [req.params.id, efaktura_status]);
  res.json({ ok: true });
}));

export default r;
