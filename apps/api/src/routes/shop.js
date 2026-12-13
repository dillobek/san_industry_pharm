import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, forbidden, notFound } from '../lib/http.js';
import { normalizePhone } from '../lib/audit.js';
import { requireAuth } from '../middleware/auth.js';
import { createOrder } from '../services/orders.js';
import { getSecret } from '../services/settings.js';
import { paymentLink } from './payments.js';

/*
 * Sayt, mobil ilova (mijoz/dorixona) va Telegram WebApp uchun umumiy "do'kon" API.
 */
export const publicRouter = Router();

const ONLINE_KEYS = {
  click: ['click.service_id', 'click.merchant_id', 'click.secret_key'],
  payme: ['payme.merchant_id', 'payme.key']
};

async function paymentReady(method) {
  const keys = ONLINE_KEYS[method];
  return !keys || (await Promise.all(keys.map((key) => getSecret(key)))).every(Boolean);
}

publicRouter.get('/checkout', ah(async (_req, res) => {
  const methods = ['cash', 'bank', 'click', 'payme'];
  const available = await Promise.all(methods.map(paymentReady));
  res.json({ payment_methods: methods.filter((_, index) => available[index]) });
}));

publicRouter.get('/products', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT p.id, p.sku, p.name, p.form, p.volume, p.pack_size, p.retail_price, p.wholesale_price, p.wholesale_tiers,
            p.description, p.image_url,
            COALESCE((SELECT sum(qty) FROM stock_lots l WHERE l.product_id=p.id AND l.status='available'),0) > 0 AS in_stock
     FROM products p WHERE p.is_active AND ($1::text IS NULL OR p.form=$1) ORDER BY p.name`, [req.query.form || null]) });
}));

publicRouter.get('/products/:id', ah(async (req, res) => {
  const p = await db.one('SELECT * FROM products WHERE id=$1 AND is_active', [req.params.id]);
  if (!p) throw notFound();
  res.json(p);
}));

/** Saytdagi "So'rov qoldirish" formasi -> CRM lid */
publicRouter.post('/leads', rateLimit({ windowMs: 60_000, limit: 5 }), ah(async (req, res) => {
  const b = z.object({
    name: z.string().min(2).max(100), phone: z.string(), request_type: z.string().max(60).optional(),
    pharmacy_name: z.string().max(120).optional(), message: z.string().max(2000).optional(),
    utm: z.record(z.string()).optional()
  }).parse(req.body);
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('Telefon noto\'g\'ri');
  const campaign = b.utm?.utm_campaign ? await db.one('SELECT id FROM campaigns WHERE utm_campaign=$1', [b.utm.utm_campaign]) : null;
  const src = ['instagram', 'facebook', 'telegram'].includes(b.utm?.utm_source) ? b.utm.utm_source : 'site';
  await db.query(
    `INSERT INTO leads (source, name, phone, pharmacy_name, message, campaign_id, utm) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [src, b.name, phone, b.pharmacy_name || null, [b.request_type, b.message].filter(Boolean).join(': ') || null, campaign?.id || null, b.utm || null]);
  res.status(201).json({ ok: true });
}));

/**
 * Saytdan buyurtma — SMS tasdiqsiz (SMS faqat mobil ilova uchun). Akkauntga bog'lanmaydi:
 * ism, telefon va manzil buyurtmaning o'zida saqlanadi, menejer qo'ng'iroq qilib tasdiqlaydi.
 */
publicRouter.post('/orders', rateLimit({ windowMs: 10 * 60_000, limit: 5 }), ah(async (req, res) => {
  const b = z.object({
    mode: z.enum(['piece', 'block']),
    items: z.array(z.object({ product_id: z.number().int(), qty: z.number().int().positive().max(10000) })).min(1).max(50),
    payment_method: z.enum(['cash', 'click', 'payme', 'bank']),
    contact_name: z.string().trim().min(2).max(120), phone: z.string(), address: z.string().trim().min(3).max(300),
    comment: z.string().max(1000).optional()
  }).parse(req.body);
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('Telefon noto\'g\'ri');
  if (!(await paymentReady(b.payment_method))) throw badRequest('Bu to\'lov usuli hozircha mavjud emas');
  const order = await tx((t) => createOrder(t, {
    mode: b.mode, items: b.items, payment_method: b.payment_method, channel: 'site',
    contact_name: b.contact_name, contact_phone: phone, address: b.address, comment: b.comment
  }, null));
  let pay_url = null;
  if (['click', 'payme'].includes(b.payment_method)) {
    try { pay_url = await paymentLink(order, b.payment_method, req.body.return_url); } catch (e) { pay_url = null; console.error(e.message); }
  }
  res.status(201).json({ order: { id: order.id, number: order.number, total: order.total, status: order.status }, pay_url });
}));

// ---------- Avtorizatsiyalangan mijoz ----------
export const shopRouter = Router();
shopRouter.use(requireAuth);

shopRouter.get('/orders', ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT o.id, o.number, o.status, o.payment_status, o.payment_method, o.total, o.mode, o.created_at,
       (SELECT json_agg(json_build_object('name',p.name,'units',oi.units,'blocks',oi.blocks,'line_total',oi.line_total))
        FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=o.id) AS items
       ,(SELECT json_agg(json_build_object('status',e.status,'at',e.created_at) ORDER BY e.created_at)
        FROM order_events e WHERE e.order_id=o.id) AS events
     FROM orders o LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id
     WHERE o.customer_id=$1 OR ph.user_id=$1 ORDER BY o.id DESC LIMIT 100`, [req.user.id]) });
}));

shopRouter.post('/orders', ah(async (req, res) => {
  const b = z.object({
    mode: z.enum(['piece', 'block']),
    items: z.array(z.object({ product_id: z.number().int(), qty: z.number().int().positive().max(10000) })).min(1).max(50),
    payment_method: z.enum(['cash', 'click', 'payme', 'bank']),
    contact_name: z.string().max(120).optional(), address: z.string().max(300).optional(), comment: z.string().max(1000).optional(),
    channel: z.enum(['site', 'app', 'telegram']).default('app')
  }).parse(req.body);
  if (!(await paymentReady(b.payment_method))) throw badRequest('Bu to\'lov usuli hozircha mavjud emas');
  // Dorixona akkaunti bo'lsa buyurtma dorixonaga bog'lanadi. Blok (ulgurji) xaridni oddiy mijoz ham qila oladi.
  const pharmacy = await db.one('SELECT id FROM pharmacies WHERE user_id=$1', [req.user.id]);
  const order = await tx((t) => createOrder(t, {
    ...b, customer_id: req.user.id, pharmacy_id: pharmacy?.id, contact_phone: req.user.phone
  }, req.user.id));
  let pay_url = null;
  if (['click', 'payme'].includes(b.payment_method)) {
    try { pay_url = await paymentLink(order, b.payment_method, req.body.return_url); } catch (e) { pay_url = null; console.error(e.message); }
  }
  res.status(201).json({ order, pay_url });
}));

shopRouter.get('/orders/:id/pay', ah(async (req, res) => {
  const provider = z.enum(['click', 'payme']).parse(req.query.provider);
  const o = await db.one(
    `SELECT o.* FROM orders o LEFT JOIN pharmacies ph ON ph.id=o.pharmacy_id WHERE o.id=$1 AND (o.customer_id=$2 OR ph.user_id=$2)`,
    [req.params.id, req.user.id]);
  if (!o) throw notFound();
  if (o.payment_status === 'paid') throw badRequest('Buyurtma to\'langan');
  if (o.status === 'cancelled') throw forbidden('Buyurtma bekor qilingan');
  res.json({ url: await paymentLink(o, provider, req.query.return_url) });
}));
