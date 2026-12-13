import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, unauthorized } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { sendTelegramMessage, verifyInitData, verifyTelegramSigned } from '../services/telegram.js';
import { getSetting } from '../services/settings.js';
import { linkTelegramPhone } from '../services/telegramLink.js';
import { upsertConversation } from '../services/telegramBot.js';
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

/**
 * Qo'llab-quvvatlash chati. Mijozning Telegram suhbati bilan bitta: WebApp'dan yozilgani ham, botga yozilgani ham
 * CRM → Suhbatlar'da bitta oynada chiqadi; operator javobi botga boradi va shu yerda ham ko'rinadi.
 */
const supportLimiter = rateLimit({ windowMs: 60_000, limit: 20 });
const supportChatId = (u) => (u.telegram_id ? String(u.telegram_id) : null);

r.get('/support', requireAuth, ah(async (req, res) => {
  const chatId = supportChatId(req.user);
  if (!chatId) return res.json({ items: [] });
  const items = await db.many(
    `SELECT m.id, m.direction, m.text, m.created_at FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
      WHERE c.channel='telegram' AND c.external_id=$1
      ORDER BY m.id DESC LIMIT 100`, [chatId]);
  res.json({ items: items.reverse() });
}));

r.post('/support', requireAuth, supportLimiter, ah(async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body);
  const chatId = supportChatId(req.user);
  if (!chatId) throw badRequest('Xabar yozish uchun botda ro\'yxatdan o\'ting');
  const c = await upsertConversation('telegram', chatId, req.user.full_name || null, text, null);
  const m = await db.one(
    `SELECT id, direction, text, created_at FROM messages WHERE conversation_id=$1 AND direction='in' ORDER BY id DESC LIMIT 1`, [c.id]);
  res.status(201).json(m);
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

export const REGIONS = [
  'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Xorazm', 'Namangan',
  'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo'
];
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const fmtSum = (n) => Math.round(n).toLocaleString('ru-RU').replace(/ /g, ' ');
const fmtPhone = (p) => (p.length === 12 ? `+${p.slice(0, 3)} ${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}` : p);

/**
 * "Ko'proq buyurtma berish" — ism, telefon, viloyat, summa. CRM'ga lid bo'lib yoziladi va
 * ERP → Sozlamalar → "Katta buyurtmalar guruhi"dagi Telegram guruhga xabar yuboriladi.
 */
r.post('/big-order', requireAuth, formLimiter, ah(async (req, res) => {
  const b = z.object({
    full_name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(30),
    region: z.enum(REGIONS),
    amount: z.number().int().min(100_000).max(100_000_000_000)
  }).parse(req.body);
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('Telefon raqami noto\'g\'ri');
  const lead = await db.one(
    `INSERT INTO leads (source, name, phone, region, message, estimated_amount) VALUES ('telegram',$1,$2,$3,$4,$5) RETURNING id`,
    [b.full_name, phone, b.region, 'Ko\'proq buyurtma so\'rovi (WebApp)', b.amount]);
  await audit(req, 'big_order.request', 'lead', lead.id);

  let delivered = false;
  const chatId = String(await getSetting('telegram.big_order_chat_id', '') || '').trim();
  if (chatId) {
    const tgLink = req.user.telegram_id ? `\n<b>Telegram:</b> <a href="tg://user?id=${Number(req.user.telegram_id)}">profilni ochish</a>` : '';
    try {
      await sendTelegramMessage(chatId,
        `<b>Yangi katta buyurtma so'rovi</b> · #${lead.id}\n\n` +
        `<b>Ism:</b> ${esc(b.full_name)}\n<b>Telefon:</b> ${esc(fmtPhone(phone))}\n<b>Viloyat:</b> ${esc(b.region)}\n` +
        `<b>Summa:</b> ${fmtSum(b.amount)} so'm${tgLink}`);
      delivered = true;
    } catch (e) {
      console.error('big-order → telegram guruh:', e.message);
    }
  }
  res.status(201).json({ ok: true, lead_id: lead.id, delivered });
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
