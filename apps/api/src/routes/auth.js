import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, forbidden, unauthorized } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { STAFF_ROLES } from '../lib/permissions.js';
import { requestOtp, verifyOtp } from '../services/otp.js';
import { issueTokens, loadUser, revokeRefresh, rotateRefresh } from '../services/tokens.js';
import { requireAuth } from '../middleware/auth.js';

const r = Router();
const otpLimiter = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false });

const phoneSchema = z.string().transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) ctx.addIssue({ code: 'custom', message: 'Telefon raqam noto\'g\'ri' });
  return p;
});

/**
 * app: 'panel' — ERP/CRM (faqat mavjud xodimlar)
 *      'app'   — mobil ilova / sayt (yangi mijoz avtomatik ro'yxatdan o'tadi)
 */
r.post('/otp/request', otpLimiter, ah(async (req, res) => {
  const { phone, app } = z.object({ phone: phoneSchema, app: z.enum(['panel', 'app']).default('app') }).parse(req.body);
  if (app === 'panel') {
    const u = await db.one(
      'SELECT u.is_active, r.code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.phone=$1', [phone]);
    // Raqam bazada bor-yo'qligini oshkor qilmaslik uchun bir xil javob qaytaramiz
    if (!u || !u.is_active || !STAFF_ROLES.includes(u.code)) return res.json({ ok: true, ttl: 120 });
  }
  const { ttl } = await requestOtp(phone, 'login', req.ip);
  res.json({ ok: true, ttl });
}));

r.post('/otp/verify', otpLimiter, ah(async (req, res) => {
  const body = z.object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{4,8}$/),
    app: z.enum(['panel', 'app']).default('app'),
    full_name: z.string().max(120).optional()
  }).parse(req.body);

  await verifyOtp(body.phone, body.code, 'login');

  let row = await db.one('SELECT id FROM users WHERE phone=$1', [body.phone]);
  if (!row) {
    if (body.app === 'panel') throw forbidden('Bu raqam xodim sifatida ro\'yxatdan o\'tmagan');
    row = await db.one(
      `INSERT INTO users (phone, full_name, role_id) SELECT $1, $2, id FROM roles WHERE code='customer' RETURNING id`,
      [body.phone, body.full_name || '']
    );
  }
  const user = await loadUser(row.id);
  if (!user.is_active) throw forbidden('Akkaunt bloklangan');
  if (body.app === 'panel' && !STAFF_ROLES.includes(user.role_code)) throw forbidden('Panelga kirish huquqi yo\'q');

  await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [user.id]);
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: req.headers['user-agent'] });
  req.user = user;
  await audit(req, 'login', 'user', user.id, { app: body.app });
  res.json({ ...tokens, user: publicUser(user) });
}));

r.post('/refresh', ah(async (req, res) => {
  const { refresh_token } = z.object({ refresh_token: z.string().min(20) }).parse(req.body);
  const out = await rotateRefresh(refresh_token, { ip: req.ip, userAgent: req.headers['user-agent'] });
  if (!out) throw unauthorized('Sessiya tugagan, qaytadan kiring');
  res.json({ ...out.tokens, user: publicUser(out.user) });
}));

r.post('/logout', ah(async (req, res) => {
  const { refresh_token } = z.object({ refresh_token: z.string() }).parse(req.body || {});
  if (!refresh_token) throw badRequest('refresh_token kerak');
  await revokeRefresh(refresh_token);
  res.json({ ok: true });
}));

r.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export function publicUser(u) {
  return {
    id: u.id, phone: u.phone, full_name: u.full_name, role: u.role_code, role_name: u.role_name,
    permissions: u.permissions, region: u.region, telegram_linked: !!u.telegram_id
  };
}

export default r;
