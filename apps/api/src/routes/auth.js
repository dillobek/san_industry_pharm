import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, forbidden, HttpError, unauthorized } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { STAFF_ROLES } from '../lib/permissions.js';
import { passwordProblem, verifyPassword, hashPassword } from '../lib/crypto.js';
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

const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/**
 * ERP / CRM admin paneli: login + parol.
 * 5 marta noto'g'ri kiritilsa akkaunt 15 daqiqaga bloklanadi. Login bor-yo'qligi javobdan bilinmaydi.
 */
r.post('/login', loginLimiter, ah(async (req, res) => {
  const { username, password } = z.object({ username: z.string().min(3).max(60), password: z.string().min(1).max(200) }).parse(req.body);
  const row = await db.one(
    `SELECT u.id, u.password_hash, u.failed_logins, u.locked_until, u.is_active, r.code AS role_code
     FROM users u JOIN roles r ON r.id=u.role_id WHERE lower(u.username)=lower($1)`, [username.trim()]);
  const fail = () => unauthorized('Login yoki parol noto\'g\'ri');
  if (!row) { verifyPassword(password, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '=='); throw fail(); }
  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    const min = Math.ceil((new Date(row.locked_until) - Date.now()) / 60000);
    throw new HttpError(423, `Ko'p noto'g'ri urinish. ${min} daqiqadan keyin qayta urinib ko'ring`, 'locked');
  }
  if (!verifyPassword(password, row.password_hash)) {
    const fails = row.failed_logins + 1;
    if (fails >= MAX_FAILS) {
      await db.query(`UPDATE users SET failed_logins=0, locked_until=now() + make_interval(mins => $2) WHERE id=$1`, [row.id, LOCK_MINUTES]);
    } else {
      await db.query('UPDATE users SET failed_logins=$2 WHERE id=$1', [row.id, fails]);
    }
    await audit({ ip: req.ip, user: { id: row.id } }, 'login.failed', 'user', row.id);
    throw fail();
  }
  if (!row.is_active) throw forbidden('Akkaunt bloklangan');
  if (!STAFF_ROLES.includes(row.role_code)) throw forbidden('Panelga kirish huquqi yo\'q');

  await db.query('UPDATE users SET failed_logins=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [row.id]);
  const user = await loadUser(row.id);
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: req.headers['user-agent'] });
  req.user = user;
  await audit(req, 'login', 'user', user.id, { app: 'panel' });
  res.json({ ...tokens, user: publicUser(user) });
}));

/** O'z parolini o'zgartirish (eski parol talab qilinadi, boshqa sessiyalar yopiladi) */
r.post('/password', requireAuth, ah(async (req, res) => {
  const { old_password, new_password } = z.object({ old_password: z.string(), new_password: z.string().max(200) }).parse(req.body);
  const row = await db.one('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!verifyPassword(old_password, row.password_hash)) throw badRequest('Joriy parol noto\'g\'ri');
  const problem = passwordProblem(new_password);
  if (problem) throw badRequest(problem);
  await db.query('UPDATE users SET password_hash=$2, password_changed_at=now() WHERE id=$1', [req.user.id, hashPassword(new_password)]);
  await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [req.user.id]);
  await audit(req, 'password.change', 'user', req.user.id);
  const tokens = await issueTokens(req.user, { ip: req.ip, userAgent: req.headers['user-agent'] });
  res.json({ ...tokens, user: publicUser(req.user) });
}));

/** OTP — mobil ilova va sayt uchun (yangi mijoz avtomatik ro'yxatdan o'tadi). Admin panel OTP bilan kirmaydi. */
r.post('/otp/request', otpLimiter, ah(async (req, res) => {
  const { phone } = z.object({ phone: phoneSchema }).parse(req.body);
  const { ttl } = await requestOtp(phone, 'login', req.ip);
  res.json({ ok: true, ttl });
}));

r.post('/otp/verify', otpLimiter, ah(async (req, res) => {
  const body = z.object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{4,8}$/),
    full_name: z.string().max(120).optional()
  }).parse(req.body);

  await verifyOtp(body.phone, body.code, 'login');

  let row = await db.one('SELECT id FROM users WHERE phone=$1', [body.phone]);
  if (!row) {
    row = await db.one(
      `INSERT INTO users (phone, full_name, role_id) SELECT $1, $2, id FROM roles WHERE code='customer' RETURNING id`,
      [body.phone, body.full_name || '']
    );
  }
  const user = await loadUser(row.id);
  if (!user.is_active) throw forbidden('Akkaunt bloklangan');

  await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [user.id]);
  const tokens = await issueTokens(user, { ip: req.ip, userAgent: req.headers['user-agent'] });
  req.user = user;
  await audit(req, 'login', 'user', user.id, { app: 'app' });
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
    permissions: u.permissions, region: u.region, telegram_linked: !!u.telegram_id, username: u.username || null, lang: u.lang || 'uz'
  };
}

export default r;
