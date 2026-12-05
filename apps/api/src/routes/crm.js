import { Router } from 'express';
import { z } from 'zod';
import { db, tx } from '../db/pool.js';
import { ah, badRequest, notFound } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { perm } from '../middleware/auth.js';
import { createOrder } from '../services/orders.js';
import { sendTelegramMessage } from '../services/telegram.js';
import { orderInput } from './sales.js';

const r = Router();

// ==================== Lidlar ====================
r.get('/leads', perm('crm'), ah(async (req, res) => {
  const items = await db.many(
    `SELECT l.*, u.full_name AS assignee_name, c.name AS campaign_name
     FROM leads l LEFT JOIN users u ON u.id=l.assignee_id LEFT JOIN campaigns c ON c.id=l.campaign_id
     WHERE ($1::text IS NULL OR l.source=$1) AND ($2::date IS NULL OR l.created_at >= $2::date)
       AND ($3::text IS NULL OR l.name ILIKE '%'||$3||'%' OR l.pharmacy_name ILIKE '%'||$3||'%' OR l.phone LIKE '%'||$3||'%')
     ORDER BY l.updated_at DESC LIMIT 500`, [req.query.source || null, req.query.from || null, req.query.q || null]);
  const sources = await db.many(
    `SELECT source, count(*)::int AS n, round(100.0 * count(*) FILTER (WHERE stage='won') / GREATEST(count(*),1)) AS cv
     FROM leads WHERE created_at >= date_trunc('month', now()) GROUP BY source`);
  res.json({ items, sources });
}));

r.get('/leads/:id', perm('crm'), ah(async (req, res) => {
  const lead = await db.one('SELECT l.*, u.full_name AS assignee_name FROM leads l LEFT JOIN users u ON u.id=l.assignee_id WHERE l.id=$1', [req.params.id]);
  if (!lead) throw notFound();
  const [notes, tasks, conv] = await Promise.all([
    db.many('SELECT n.*, u.full_name FROM lead_notes n LEFT JOIN users u ON u.id=n.user_id WHERE lead_id=$1 ORDER BY n.id DESC', [lead.id]),
    db.many('SELECT * FROM tasks WHERE lead_id=$1 ORDER BY done, due_at NULLS LAST', [lead.id]),
    db.one('SELECT id FROM conversations WHERE lead_id=$1 ORDER BY last_message_at DESC LIMIT 1', [lead.id])
  ]);
  const messages = conv ? await db.many('SELECT * FROM messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 30', [conv.id]) : [];
  res.json({ ...lead, notes, tasks, conversation_id: conv?.id || null, messages: messages.reverse() });
}));

const leadSchema = z.object({
  source: z.enum(['instagram', 'telegram', 'facebook', 'site', 'call', 'other']),
  name: z.string().optional(), phone: z.string().optional(), pharmacy_name: z.string().optional(), region: z.string().optional(),
  message: z.string().optional(), assignee_id: z.number().int().optional().nullable(), estimated_amount: z.number().optional().nullable(),
  campaign_id: z.number().int().optional().nullable()
});

r.post('/leads', perm('crm'), ah(async (req, res) => {
  const b = leadSchema.parse(req.body);
  const row = await db.one(
    `INSERT INTO leads (source, name, phone, pharmacy_name, region, message, assignee_id, estimated_amount, campaign_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [b.source, b.name || null, normalizePhone(b.phone) || b.phone || null, b.pharmacy_name || null, b.region || null, b.message || null,
      b.assignee_id ?? req.user.id, b.estimated_amount ?? null, b.campaign_id ?? null]);
  res.status(201).json(row);
}));

r.patch('/leads/:id', perm('crm'), ah(async (req, res) => {
  const b = leadSchema.partial().extend({ stage: z.enum(['new', 'contacted', 'offer', 'negotiation', 'won', 'lost']).optional() }).parse(req.body);
  const keys = Object.keys(b);
  if (!keys.length) throw badRequest('O\'zgarish yo\'q');
  const sets = keys.map((k, i) => `${k}=$${i + 2}`).join(', ');
  const row = await db.one(`UPDATE leads SET ${sets}, updated_at=now() WHERE id=$1 RETURNING *`, [req.params.id, ...Object.values(b)]);
  if (!row) throw notFound();
  if (b.stage) await db.query('INSERT INTO lead_notes (lead_id, user_id, text) VALUES ($1,$2,$3)', [row.id, req.user.id, `Bosqich: ${b.stage}`]);
  res.json(row);
}));

r.post('/leads/:id/notes', perm('crm'), ah(async (req, res) => {
  const { text } = z.object({ text: z.string().min(1) }).parse(req.body);
  await db.query('INSERT INTO lead_notes (lead_id, user_id, text) VALUES ($1,$2,$3)', [req.params.id, req.user.id, text]);
  await db.query('UPDATE leads SET updated_at=now() WHERE id=$1', [req.params.id]);
  res.status(201).json({ ok: true });
}));

r.post('/leads/:id/tasks', perm('crm'), ah(async (req, res) => {
  const b = z.object({ title: z.string(), due_at: z.string().optional() }).parse(req.body);
  res.status(201).json(await db.one('INSERT INTO tasks (lead_id, assignee_id, title, due_at) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.params.id, req.user.id, b.title, b.due_at || null]));
}));

r.patch('/tasks/:id', perm('crm'), ah(async (req, res) => {
  const { done } = z.object({ done: z.boolean() }).parse(req.body);
  await db.query('UPDATE tasks SET done=$2 WHERE id=$1', [req.params.id, done]);
  res.json({ ok: true });
}));

/** Lidni dorixona + buyurtmaga aylantirish */
r.post('/leads/:id/convert', perm('crm'), ah(async (req, res) => {
  const b = orderInput.extend({
    pharmacy: z.object({ name: z.string(), inn: z.string().optional(), region: z.string().optional(), address: z.string().optional(),
      agent_id: z.number().int().optional() }).optional()
  }).parse(req.body);
  const out = await tx(async (t) => {
    const lead = await t.one('SELECT * FROM leads WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!lead) throw notFound();
    let pharmacyId = b.pharmacy_id || lead.pharmacy_id;
    if (!pharmacyId && b.pharmacy) {
      const ph = await t.one(
        `INSERT INTO pharmacies (name, inn, phone, region, address, agent_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [b.pharmacy.name, b.pharmacy.inn || null, lead.phone, b.pharmacy.region || lead.region, b.pharmacy.address || null, b.pharmacy.agent_id || null]);
      pharmacyId = ph.id;
    }
    const order = await createOrder(t, { ...b, pharmacy_id: pharmacyId, channel: 'crm', contact_name: lead.name, contact_phone: lead.phone }, req.user.id);
    await t.query(`UPDATE leads SET stage='won', pharmacy_id=$2, order_id=$3, updated_at=now() WHERE id=$1`, [lead.id, pharmacyId, order.id]);
    return order;
  });
  await audit(req, 'lead.convert', 'lead', req.params.id, { order_id: out.id });
  res.status(201).json(out);
}));

// ==================== Dorixonalar ====================
r.get('/pharmacies', perm('crm'), ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT ph.*, u.full_name AS agent_name, COALESCE(s.debt,0) AS debt, s.last_order, COALESCE(s.year_total,0) AS year_total
     FROM pharmacies ph LEFT JOIN users u ON u.id=ph.agent_id
     LEFT JOIN LATERAL (SELECT sum(total-paid_amount) AS debt, max(created_at) AS last_order,
         sum(total) FILTER (WHERE created_at > now() - interval '1 year') AS year_total
       FROM orders WHERE pharmacy_id=ph.id AND status<>'cancelled') s ON true
     WHERE ($1::text IS NULL OR ph.region=$1) AND ($2::text IS NULL OR ph.segment=$2) AND ($3::bigint IS NULL OR ph.agent_id=$3)
       AND ($4::text IS NULL OR ph.name ILIKE '%'||$4||'%' OR ph.inn LIKE $4||'%' OR ph.phone LIKE '%'||$4||'%')
     ORDER BY ph.name LIMIT 1000`,
    [req.query.region || null, req.query.segment || null, req.query.agent_id || null, req.query.q || null]) });
}));

const phSchema = z.object({
  name: z.string().min(2), inn: z.string().optional().nullable(), phone: z.string().optional().nullable(), region: z.string().optional().nullable(),
  address: z.string().optional().nullable(), segment: z.enum(['A', 'B', 'C']).default('C'), agent_id: z.number().int().optional().nullable(),
  credit_limit: z.number().nonnegative().default(0)
});

r.post('/pharmacies', perm('crm'), ah(async (req, res) => {
  const b = phSchema.parse(req.body);
  res.status(201).json(await db.one(
    `INSERT INTO pharmacies (name, inn, phone, region, address, segment, agent_id, credit_limit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [b.name, b.inn || null, normalizePhone(b.phone) || b.phone || null, b.region || null, b.address || null, b.segment, b.agent_id || null, b.credit_limit]));
}));

r.put('/pharmacies/:id', perm('crm'), ah(async (req, res) => {
  const b = phSchema.partial().parse(req.body);
  const keys = Object.keys(b);
  if (keys.length) {
    await db.query(`UPDATE pharmacies SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [req.params.id, ...Object.values(b)]);
  }
  res.json({ ok: true });
}));

// ==================== Yagona chat ====================
r.get('/conversations', perm('crm'), ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT c.*, (SELECT text FROM messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) AS last_text
     FROM conversations c WHERE ($1::boolean IS NULL OR (c.unread > 0) = $1)
     ORDER BY c.last_message_at DESC LIMIT 200`, [req.query.unread === '1' ? true : null]) });
}));

r.get('/conversations/:id/messages', perm('crm'), ah(async (req, res) => {
  await db.query('UPDATE conversations SET unread=0 WHERE id=$1', [req.params.id]);
  res.json({ items: await db.many(
    `SELECT m.*, u.full_name AS sender_name FROM messages m LEFT JOIN users u ON u.id=m.sender_user_id
     WHERE conversation_id=$1 ORDER BY m.id DESC LIMIT 100`, [req.params.id]).then((x) => x.reverse()) });
}));

r.post('/conversations/:id/messages', perm('crm'), ah(async (req, res) => {
  const { text } = z.object({ text: z.string().min(1).max(4000) }).parse(req.body);
  const c = await db.one('SELECT * FROM conversations WHERE id=$1', [req.params.id]);
  if (!c) throw notFound();
  if (c.channel === 'telegram') await sendTelegramMessage(c.external_id, text, { parse_mode: undefined });
  else throw badRequest(`${c.channel} kanaliga javob yuborish hali ulanmagan (Meta Messenger API kerak)`);
  const m = await db.one(
    `INSERT INTO messages (conversation_id, direction, text, sender_user_id) VALUES ($1,'out',$2,$3) RETURNING *`, [c.id, text, req.user.id]);
  await db.query('UPDATE conversations SET last_message_at=now() WHERE id=$1', [c.id]);
  res.status(201).json(m);
}));

// ==================== Reklama manbalari ====================
r.get('/campaigns', perm('crm'), ah(async (req, res) => {
  res.json({ items: await db.many(
    `SELECT c.*, count(l.id)::int AS leads,
       count(l.order_id)::int AS orders,
       COALESCE(sum(o.total),0) AS revenue,
       CASE WHEN count(l.id) > 0 THEN round(c.spend / count(l.id)) END AS cpl,
       CASE WHEN c.spend > 0 THEN round(100 * (COALESCE(sum(o.total),0) - c.spend) / c.spend) END AS romi
     FROM campaigns c LEFT JOIN leads l ON l.campaign_id=c.id LEFT JOIN orders o ON o.id=l.order_id AND o.status<>'cancelled'
     GROUP BY c.id ORDER BY c.id DESC`) });
}));

r.post('/campaigns', perm('crm'), ah(async (req, res) => {
  const b = z.object({
    platform: z.enum(['instagram', 'facebook', 'telegram', 'site', 'other']), name: z.string(), utm_campaign: z.string().optional(),
    meta_form_id: z.string().optional(), spend: z.number().nonnegative().default(0), period_start: z.string().optional(), period_end: z.string().optional()
  }).parse(req.body);
  res.status(201).json(await db.one(
    `INSERT INTO campaigns (platform, name, utm_campaign, meta_form_id, spend, period_start, period_end) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [b.platform, b.name, b.utm_campaign || null, b.meta_form_id || null, b.spend, b.period_start || null, b.period_end || null]));
}));

r.put('/campaigns/:id', perm('crm'), ah(async (req, res) => {
  const { spend } = z.object({ spend: z.number().nonnegative() }).parse(req.body);
  await db.query('UPDATE campaigns SET spend=$2 WHERE id=$1', [req.params.id, spend]);
  res.json({ ok: true });
}));

export default r;
