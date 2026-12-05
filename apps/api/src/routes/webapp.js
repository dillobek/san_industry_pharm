import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, unauthorized } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { requestOtp, verifyOtp } from '../services/otp.js';
import { verifyInitData } from '../services/telegram.js';
import { issueTokens, loadUser } from '../services/tokens.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { publicUser } from './auth.js';

const r = Router();
const limiter = rateLimit({ windowMs: 60_000, limit: 10 });

/**
 * 1-qadam: Telegram initData ni tekshiramiz. Telegram akkaunt avval telefon bilan bog'langan bo'lsa — token beramiz.
 * Aks holda need_phone: true qaytadi va WebApp telefon + OTP so'raydi.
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

/** 2-qadam: telefonga OTP yuborish */
r.post('/otp/request', limiter, ah(async (req, res) => {
  const b = z.object({ initData: z.string(), phone: z.string() }).parse(req.body);
  const tg = await verifyInitData(b.initData);
  if (!tg) throw unauthorized('Telegram ma\'lumotlari tasdiqlanmadi');
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('Telefon noto\'g\'ri');
  const out = await requestOtp(phone, 'tg_link', req.ip);
  res.json({ ok: true, ttl: out.ttl });
}));

/** 3-qadam: OTP to'g'ri bo'lsa Telegram akkauntni telefon raqamga bog'laymiz */
r.post('/otp/verify', limiter, ah(async (req, res) => {
  const b = z.object({ initData: z.string(), phone: z.string(), code: z.string().regex(/^\d{4,8}$/) }).parse(req.body);
  const tg = await verifyInitData(b.initData);
  if (!tg) throw unauthorized('Telegram ma\'lumotlari tasdiqlanmadi');
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('Telefon noto\'g\'ri');
  await verifyOtp(phone, b.code, 'tg_link');

  let u = await db.one('SELECT id FROM users WHERE phone=$1', [phone]);
  if (!u) {
    const name = [tg.first_name, tg.last_name].filter(Boolean).join(' ');
    u = await db.one(`INSERT INTO users (phone, full_name, role_id, telegram_id) SELECT $1,$2,id,$3 FROM roles WHERE code='customer' RETURNING id`,
      [phone, name, tg.id]);
  } else {
    await db.query('UPDATE users SET telegram_id=NULL WHERE telegram_id=$1 AND id<>$2', [tg.id, u.id]);
    await db.query('UPDATE users SET telegram_id=$2 WHERE id=$1', [u.id, tg.id]);
  }
  const user = await loadUser(u.id);
  req.user = user;
  await audit(req, 'telegram.link', 'user', user.id);
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: 'telegram-webapp' });
  res.json({ ...tokens, user: publicUser(user) });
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
