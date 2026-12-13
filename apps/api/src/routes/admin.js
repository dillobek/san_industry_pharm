import { sendTelegramMessage } from '../services/telegram.js';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest, forbidden, notFound } from '../lib/http.js';
import { audit, normalizePhone } from '../lib/audit.js';
import { MODULES, STAFF_ROLES } from '../lib/permissions.js';
import { hashPassword, passwordProblem } from '../lib/crypto.js';
import { requirePerm } from '../middleware/auth.js';
import { allSettings, getSetting, listSecretsMeta, SECRET_REGISTRY, setSecret, setSetting } from '../services/settings.js';
import { DEFAULT_SETTINGS } from '../db/seed.js';
import { setupTelegram, telegramStatus } from '../services/telegramBot.js';

const r = Router();

// ---------- Maxfiy kalitlar (integratsiyalar) ----------
r.get('/secrets', requirePerm('settings', 'view'), ah(async (_req, res) => {
  res.json({ items: await listSecretsMeta() });
}));

r.put('/secrets/:key', requirePerm('settings', 'edit'), ah(async (req, res) => {
  const def = SECRET_REGISTRY.find((s) => s.key === req.params.key);
  if (!def) throw notFound('Bunday kalit yo\'q');
  if (def.system) throw forbidden('Bu kalitni tizim o\'zi boshqaradi');
  const { value } = z.object({ value: z.string().max(4000) }).parse(req.body);
  await setSecret(def.key, value.trim(), req.user.id);
  // Qiymatning o'zi audit jurnaliga yozilmaydi
  await audit(req, value ? 'secret.set' : 'secret.clear', 'secret', def.key);
  // Telegram kaliti o'zgarsa botni darhol ulaymiz va natijani qaytaramiz
  if (def.key.startsWith('telegram.') && value) {
    const telegram = await setupTelegram().catch((e) => ({ ok: false, error: e.message }));
    return res.json({ ok: true, telegram });
  }
  res.json({ ok: true });
}));

// ---------- Oddiy sozlamalar ----------
r.get('/settings', requirePerm('settings', 'view'), ah(async (_req, res) => {
  res.json({ items: await allSettings() });
}));

r.put('/settings/:key', requirePerm('settings', 'edit'), ah(async (req, res) => {
  if (!(req.params.key in DEFAULT_SETTINGS)) throw notFound('Bunday sozlama yo\'q');
  const { value } = z.object({ value: z.any() }).parse(req.body);
  if (req.params.key === 'otp.provider' && !['eskiz', 'telegram'].includes(value)) throw badRequest('Provayder: eskiz yoki telegram');
  if (req.params.key === 'telegram.mode' && !['polling', 'webhook'].includes(value)) throw badRequest('Rejim: polling yoki webhook');
  if (req.params.key === 'telegram.big_order_chat_id' && value && !/^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/.test(String(value).trim())) {
    throw badRequest('Guruh ID raqam bo\'lishi kerak, masalan -1001234567890 (guruhda /chatid yozib bilib olasiz)');
  }
  if (['telegram.webapp_url', 'app.public_api_url'].includes(req.params.key) && value && !/^https:\/\/[^\s]+$/.test(value)) {
    throw badRequest('Manzil https:// bilan boshlanishi kerak');
  }
  await setSetting(req.params.key, value);
  await audit(req, 'setting.set', 'setting', req.params.key, { value });
  if (['telegram.mode', 'telegram.webapp_url', 'app.public_api_url'].includes(req.params.key)) {
    const telegram = await setupTelegram().catch((e) => ({ ok: false, error: e.message }));
    return res.json({ ok: true, telegram });
  }
  res.json({ ok: true });
}));

// ---------- Telegram bot holati ----------
r.get('/telegram/status', requirePerm('settings', 'view'), ah(async (_req, res) => {
  res.json(await telegramStatus());
}));

r.post('/telegram/setup', requirePerm('settings', 'edit'), ah(async (_req, res) => {
  res.json(await setupTelegram().catch((e) => ({ ok: false, error: e.message })));
}));

/** Katta buyurtmalar guruhiga sinov xabari */
r.post('/telegram/test-group', requirePerm('settings', 'edit'), ah(async (_req, res) => {
  const chatId = String(await getSetting('telegram.big_order_chat_id', '') || '').trim();
  if (!chatId) throw badRequest('Avval guruh ID sini saqlang');
  try {
    await sendTelegramMessage(chatId, '✅ Sinov xabari: katta buyurtma so\'rovlari shu guruhga tushadi.');
  } catch (e) {
    throw badRequest(`Yuborilmadi: ${e.message}. Bot guruhga qo'shilganini tekshiring.`);
  }
  res.json({ ok: true });
}));

// ---------- Rollar ----------
r.get('/roles', requirePerm('settings', 'view'), ah(async (_req, res) => {
  res.json({ modules: MODULES, items: await db.many('SELECT * FROM roles ORDER BY id') });
}));

r.put('/roles/:id', requirePerm('settings', 'edit'), ah(async (req, res) => {
  const { permissions } = z.object({
    permissions: z.record(z.enum(MODULES), z.enum(['edit', 'view', 'none']))
  }).parse(req.body);
  const role = await db.one('SELECT * FROM roles WHERE id=$1', [req.params.id]);
  if (!role) throw notFound();
  if (role.code === 'super_admin') throw forbidden('Super admin huquqlari o\'zgarmaydi');
  const clean = Object.fromEntries(Object.entries(permissions).filter(([, v]) => v !== 'none'));
  await db.query('UPDATE roles SET permissions=$2 WHERE id=$1', [role.id, clean]);
  await audit(req, 'role.update', 'role', role.id, clean);
  res.json({ ok: true });
}));

// ---------- Foydalanuvchilar ----------
r.get('/users', requirePerm('users', 'view'), ah(async (req, res) => {
  const role = req.query.role || null;
  const items = await db.many(
    `SELECT u.id, u.phone, u.username, u.full_name, u.is_active, u.region, u.last_login_at, u.telegram_id IS NOT NULL AS telegram_linked,
            u.password_hash IS NOT NULL AS has_password, u.locked_until,
            r.code AS role, r.name AS role_name
     FROM users u JOIN roles r ON r.id=u.role_id
     WHERE ($1::text IS NULL OR r.code=$1) ORDER BY u.id DESC LIMIT 500`, [role]);
  res.json({ items });
}));

const userSchema = z.object({
  phone: z.string().optional().nullable(), full_name: z.string().min(2), role: z.string(), region: z.string().optional().nullable(), is_active: z.boolean().optional(),
  username: z.string().regex(/^[a-zA-Z0-9._-]{3,40}$/, 'Login: 3-40 belgi, lotin harf, raqam, . _ -').optional().nullable(),
  password: z.string().max(200).optional().nullable()
});

/** Xodim (panel) roli uchun login + parol majburiy */
function checkCredentials(b, isNew) {
  if (b.password) {
    const problem = passwordProblem(b.password);
    if (problem) throw badRequest(problem);
  }
  if (isNew && STAFF_ROLES.includes(b.role) && (!b.username || !b.password)) {
    throw badRequest('Xodim uchun login va parol kiritilishi shart');
  }
}

r.post('/users', requirePerm('users', 'edit'), ah(async (req, res) => {
  const b = userSchema.parse(req.body);
  const phone = b.phone && b.phone.replace(/\D/g, '').length > 3 ? normalizePhone(b.phone) : null;
  if (b.phone && b.phone.replace(/\D/g, '').length > 3 && !phone) throw badRequest('Telefon noto\'g\'ri');
  if (!phone && !b.username) throw badRequest('Telefon yoki login kerak');
  if (!phone && !STAFF_ROLES.includes(b.role)) throw badRequest('Agent, haydovchi va mijoz uchun telefon shart (ilovaga OTP bilan kiradi)');
  if (b.role === 'super_admin' && req.user.role_code !== 'super_admin') throw forbidden();
  checkCredentials(b, true);
  const u = await db.one(
    `INSERT INTO users (phone, full_name, role_id, region, username, password_hash, password_changed_at)
     SELECT $1,$2,id,$4,$5,$6, CASE WHEN $6::text IS NOT NULL THEN now() END FROM roles WHERE code=$3 RETURNING id`,
    [phone, b.full_name, b.role, b.region || null, b.username || null, b.password ? hashPassword(b.password) : null]);
  if (!u) throw badRequest('Rol topilmadi');
  await audit(req, 'user.create', 'user', u.id, { role: b.role, username: b.username });
  res.status(201).json({ id: u.id });
}));

r.put('/users/:id', requirePerm('users', 'edit'), ah(async (req, res) => {
  const b = userSchema.partial().parse(req.body);
  if (b.role === 'super_admin' && req.user.role_code !== 'super_admin') throw forbidden();
  checkCredentials(b, false);
  const target = await db.one('SELECT r.code FROM users u JOIN roles r ON r.id=u.role_id WHERE u.id=$1', [req.params.id]);
  if (!target) throw notFound();
  if (target.code === 'super_admin' && req.user.role_code !== 'super_admin') throw forbidden('Super admin ma\'lumotini faqat super admin o\'zgartiradi');
  const roleId = b.role ? (await db.one('SELECT id FROM roles WHERE code=$1', [b.role]))?.id : null;
  if (b.role && !roleId) throw badRequest('Rol topilmadi');
  await db.query(
    `UPDATE users SET full_name=COALESCE($2,full_name), role_id=COALESCE($3,role_id),
       region=COALESCE($4,region), is_active=COALESCE($5,is_active), username=COALESCE($6,username),
       password_hash=COALESCE($7,password_hash), password_changed_at=CASE WHEN $7::text IS NOT NULL THEN now() ELSE password_changed_at END,
       failed_logins=CASE WHEN $7::text IS NOT NULL THEN 0 ELSE failed_logins END,
       locked_until=CASE WHEN $7::text IS NOT NULL THEN NULL ELSE locked_until END WHERE id=$1`,
    [req.params.id, b.full_name ?? null, roleId, b.region ?? null, b.is_active ?? null, b.username || null, b.password ? hashPassword(b.password) : null]);
  if (b.is_active === false || b.password) await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [req.params.id]);
  // WebApp'dan "Agent bo'lish" arizasi bergan mijoz agent qilinsa — ariza tasdiqlanadi va Telegram'ga xabar boradi
  if (b.role === 'agent' && target.code !== 'agent') {
    const done = await db.many(`UPDATE agent_applications SET status='approved' WHERE user_id=$1 AND status='pending' RETURNING id`, [req.params.id]);
    const u = await db.one('SELECT telegram_id FROM users WHERE id=$1', [req.params.id]);
    if (done.length && u?.telegram_id) sendTelegramMessage(u.telegram_id, 'Tabriklaymiz! Agent bo\'lish arizangiz tasdiqlandi. Katalogni qayta oching — "Agent" bo\'limi paydo bo\'ldi.').catch(() => {});
  }
  await audit(req, 'user.update', 'user', req.params.id, { ...b, password: b.password ? '***' : undefined });
  res.json({ ok: true });
}));

r.get('/audit', requirePerm('settings', 'view'), ah(async (_req, res) => {
  res.json({ items: await db.many(
    `SELECT a.*, u.full_name FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 300`) });
}));

export default r;
