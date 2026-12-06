import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, unauthorized } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { verifyInitData, verifyTelegramSigned } from '../services/telegram.js';
import { linkTelegramPhone } from '../services/telegramLink.js';
import { issueTokens, loadUser } from '../services/tokens.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { publicUser } from './auth.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 10 });

/**
 * 1-qadam: Telegram initData ni tekshiramiz. Telegram akkaunt avval telefon bilan bog'langan bo'lsa — token beramiz.
 * Aks holda need_phone: true qaytadi va WebApp "Raqamni ulashish" tugmasini ko'rsatadi.
 */
r.post('/auth', limiter, ah(async (req, res) => {
  const { initData } = z.object({ initData: z.string().min(10) }).parse(req.body);
  const tg = await verifyInitData(initData);
  if (!tg) throw unauthorized('Telegram ma\'lumotlari tasdiqlanmadi');
  const u = await db.one('SELECT id FROM users WHERE telegram_id=$1', [tg.id]);
  if (!u) return res.json({ need_phone: true, telegram: { first_name: tg.first_name, username: tg.username } });
  const user = await loadUser(u.id);
  if (!user.is_active) throw unauthorized('Akkaunt bloklangan');
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: 'telegram-webapp' });
  res.json({ ...tokens, user: publicUser(user) });
}));

/**
 * 2-qadam: WebApp ichida "Raqamni ulashish" (Telegram.WebApp.requestContact).
 * Telegram imzolagan javob tekshiriladi, raqam shu Telegram akkauntniki bo'lsa — bog'laymiz. SMS yo'q.
 */
r.post('/contact', limiter, ah(async (req, res) => {
  const b = z.object({ initData: z.string().min(10), contact: z.string().min(10) }).parse(req.body);
  const tg = await verifyInitData(b.initData);
  if (!tg) throw unauthorized('Telegram ma\'lumotlari tasdiqlanmadi');
  const signed = await verifyTelegramSigned(b.contact, 600);
  const contact = signed && JSON.parse(signed.get('contact') || 'null');
  if (!contact || Number(contact.user_id) !== Number(tg.id)) throw unauthorized('Raqam tasdiqlanmadi');
  const phone = normalizePhone(contact.phone_number);
  if (!phone) throw badRequest('Telefon noto\'g\'ri');
  const user = await loadUser(await linkTelegramPhone(tg, phone));
  if (!user.is_active) throw unauthorized('Akkaunt bloklangan');
  req.user = user;
  await audit(req, 'telegram.link', 'user', user.id);
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: 'telegram-webapp' });
  res.json({ ...tokens, user: publicUser(user) });
}));

// ------------------------------------------------------------------
//  Mijoz profili (WebApp → Profil)
// ------------------------------------------------------------------
const formLimiter = rateLimit({ windowMs: 10 * 60_000, limit: 5 });

r.get('/profile', requireAuth, ah(async (req, res) => {
  const application = await db.one(
    'SELECT id, status, region, created_at FROM agent_applications WHERE user_id=$1 ORDER BY id DESC LIMIT 1', [req.user.id]);
  res.json({ user: publicUser(req.user), agent_application: application || null });
}));

r.patch('/profile', requireAuth, ah(async (req, res) => {
  const b = z.object({ lang: z.enum(['uz', 'oz', 'ru']).optional(), full_name: z.string().trim().min(2).max(120).optional() }).parse(req.body);
  await db.query('UPDATE users SET lang=COALESCE($2, lang), full_name=COALESCE($3, full_name) WHERE id=$1', [req.user.id, b.lang || null, b.full_name || null]);
  res.json({ user: publicUser(await loadUser(req.user.id)) });
}));

/** "Agent bo'lish" arizasi — CRM'da lid bo'lib chiqadi; tasdiqlansa ERP → Foydalanuvchilar'da rolini "agent" qilinadi */
r.post('/agent-application', requireAuth, formLimiter, ah(async (req, res) => {
  const b = z.object({
    full_name: z.string().trim().min(2).max(120), region: z.string().trim().min(2).max(120),
    experience: z.string().max(500).optional(), comment: z.string().max(1000).optional()
  }).parse(req.body);
  if (req.user.role_code === 'agent') throw badRequest('Siz allaqachon agentsiz');
  const pending = await db.one(`SELECT id FROM agent_applications WHERE user_id=$1 AND status='pending'`, [req.user.id]);
  if (pending) throw badRequest('Arizangiz ko\'rib chiqilmoqda');
  const lead = await db.one(
    `INSERT INTO leads (source, name, phone, region, message) VALUES ('telegram',$1,$2,$3,$4) RETURNING id`,
    [b.full_name, req.user.phone, b.region, ['Agent bo\'lish arizasi', b.experience && `Tajriba: ${b.experience}`, b.comment].filter(Boolean).join('. ')]);
  const a = await db.one(
    `INSERT INTO agent_applications (user_id, full_name, region, experience, comment, lead_id) VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, status, region, created_at`,
    [req.user.id, b.full_name, b.region, b.experience || null, b.comment || null, lead.id]);
  await audit(req, 'agent.apply', 'agent_application', a.id);
  res.status(201).json({ agent_application: a });
}));

/** Katta miqdorda xarid — maxsus narx so'rovi (CRM lid, taxminiy summa bilan) */
r.post('/bulk-request', requireAuth, formLimiter, ah(async (req, res) => {
  const b = z.object({
    pharmacy_name: z.string().max(120).optional(), region: z.string().max(120).optional(),
    items: z.array(z.object({ product_id: z.number().int(), blocks: z.number().int().positive().max(100000) })).max(50).default([]),
    comment: z.string().max(2000).optional()
  }).parse(req.body);
  if (!b.items.length && !b.comment) throw badRequest('Mahsulot yoki izoh kiriting');
  const prods = b.items.length ? await db.many('SELECT id, name, pack_size, wholesale_price FROM products WHERE id = ANY($1)', [b.items.map((i) => i.product_id)]) : [];
  const byId = Object.fromEntries(prods.map((p) => [p.id, p]));
  const lines = b.items.filter((i) => byId[i.product_id]).map((i) => ({ ...i, p: byId[i.product_id] }));
  const estimate = lines.reduce((s, l) => s + l.blocks * l.p.pack_size * Number(l.p.wholesale_price), 0);
  const text = ['Katta xarid so\'rovi', lines.map((l) => `${l.p.name}: ${l.blocks} blok`).join(', '), b.comment].filter(Boolean).join('. ');
  await db.query(
    `INSERT INTO leads (source, name, phone, pharmacy_name, region, message, estimated_amount) VALUES ('telegram',$1,$2,$3,$4,$5,$6)`,
    [req.user.full_name || null, req.user.phone, b.pharmacy_name || null, b.region || null, text, estimate || null]);
  res.status(201).json({ ok: true });
}));

/** Glavni admin uchun bugungi qisqa hisobot (bot ichida) */
r.get('/admin/summary', requireAuth, requirePerm('agents', 'view'), ah(async (_req, res) => {
  const [today, pending, agents, newLeads] = await Promise.all([
    db.one(`SELECT COALESCE(sum(total),0) AS sales FROM orders WHERE status<>'cancelled' AND created_at::date=CURRENT_DATE`),
    db.one(`SELECT count(*)::int AS n FROM approvals WHERE status='pending'`),
    db.many(`SELECT u.id, u.full_name,
               COALESCE((SELECT sum(amount) FROM agent_ledger WHERE agent_id=u.id AND type='collect' AND created_at::date=CURRENT_DATE),0) AS collected,
               COALESCE((SELECT sum(total-paid_amount) FROM orders WHERE agent_id=u.id AND status<>'cancelled'),0) AS debt
             FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='agent' AND u.is_active ORDER BY debt DESC`),
    db.one(`SELECT count(*)::int AS n FROM leads WHERE stage='new'`)
  ]);
  const cash = await db.one(`SELECT COALESCE(sum(amount),0) AS v FROM cash_transactions WHERE direction='in' AND created_at::date=CURRENT_DATE`);
  const produced = await db.one(`SELECT COALESCE(sum(produced_qty),0) AS v FROM batches WHERE produced_at=CURRENT_DATE`);
  res.json({ sales_today: today.sales, cash_today: cash.v, produced_today: produced.v, approvals_pending: pending.n, new_leads: newLeads.n, agents });
}));

export default r;
