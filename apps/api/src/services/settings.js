import { db } from '../db/pool.js';
import { encrypt, decrypt, hmac, randomToken } from '../lib/crypto.js';

/**
 * Admin paneldan kiritiladigan maxfiy kalitlar ro'yxati.
 * Hammasi `secrets` jadvalida AES-256-GCM bilan shifrlanadi.
 * `system: true` — tizim o'zi yaratadi/yangilaydi (qo'lda kiritish shart emas).
 */
export const SECRET_REGISTRY = [
  { group: 'OTP — Eskiz.uz SMS', key: 'otp.eskiz.email', label: 'Eskiz email' },
  { group: 'OTP — Eskiz.uz SMS', key: 'otp.eskiz.password', label: 'Eskiz parol / secret key' },
  { group: 'OTP — Eskiz.uz SMS', key: 'otp.eskiz.sender', label: 'Jo\'natuvchi nomi (nickname), masalan 4546' },
  { group: 'OTP — Eskiz.uz SMS', key: 'otp.eskiz.token', label: 'Eskiz API token (avtomatik yangilanadi)', system: true },

  { group: 'Telegram bot', key: 'telegram.bot_token', label: 'Bot token (@BotFather)' },
  { group: 'Telegram bot', key: 'telegram.webhook_secret', label: 'Webhook secret token (ixtiyoriy matn)' },

  { group: 'Click', key: 'click.service_id', label: 'Service ID' },
  { group: 'Click', key: 'click.merchant_id', label: 'Merchant ID' },
  { group: 'Click', key: 'click.merchant_user_id', label: 'Merchant user ID' },
  { group: 'Click', key: 'click.secret_key', label: 'Secret key' },

  { group: 'Payme', key: 'payme.merchant_id', label: 'Kassa (merchant) ID' },
  { group: 'Payme', key: 'payme.key', label: 'Kassa kaliti (production)' },
  { group: 'Payme', key: 'payme.test_key', label: 'Test kaliti (sandbox)' },

  { group: 'Meta (Instagram / Facebook)', key: 'meta.verify_token', label: 'Webhook verify token' },
  { group: 'Meta (Instagram / Facebook)', key: 'meta.app_secret', label: 'App secret' },
  { group: 'Meta (Instagram / Facebook)', key: 'meta.page_access_token', label: 'Page access token' },

  { group: 'Tizim', key: 'auth.jwt_secret', label: 'JWT imzo kaliti (avtomatik yaratiladi)', system: true }
];

const cache = new Map(); // key -> { value, at }
const TTL_MS = 60_000;

export async function getSecret(key) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL_MS) return c.value;
  const row = await db.one('SELECT ciphertext, iv, tag FROM secrets WHERE key=$1', [key]);
  const value = row ? decrypt(row) : null;
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function setSecret(key, value, userId = null) {
  if (value === null || value === undefined || value === '') {
    await db.query('DELETE FROM secrets WHERE key=$1', [key]);
    cache.delete(key);
    return;
  }
  const enc = encrypt(value);
  await db.query(
    `INSERT INTO secrets (key, ciphertext, iv, tag, fingerprint, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (key) DO UPDATE SET ciphertext=EXCLUDED.ciphertext, iv=EXCLUDED.iv, tag=EXCLUDED.tag,
       fingerprint=EXCLUDED.fingerprint, updated_by=EXCLUDED.updated_by, updated_at=now()`,
    [key, enc.ciphertext, enc.iv, enc.tag, hmac(value), userId]
  );
  cache.set(key, { value: String(value), at: Date.now() });
}

/** UI uchun: qiymat KO'RSATILMAYDI, faqat o'rnatilgan/yo'qligi va qisqa barmoq izi */
export async function listSecretsMeta() {
  const rows = await db.many(
    `SELECT s.key, s.fingerprint, s.updated_at, u.full_name AS updated_by
     FROM secrets s LEFT JOIN users u ON u.id = s.updated_by`
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  return SECRET_REGISTRY.map((s) => ({
    ...s,
    is_set: !!byKey[s.key],
    fingerprint: byKey[s.key] ? byKey[s.key].fingerprint.slice(0, 8) : null,
    updated_at: byKey[s.key]?.updated_at || null,
    updated_by: byKey[s.key]?.updated_by || null
  }));
}

export async function getJwtSecret() {
  let s = await getSecret('auth.jwt_secret');
  if (!s) {
    s = randomToken(64);
    await setSecret('auth.jwt_secret', s);
  }
  return s;
}

// ---------- oddiy sozlamalar ----------
const sCache = new Map();
export async function getSetting(key, fallback = null) {
  const c = sCache.get(key);
  if (c && Date.now() - c.at < TTL_MS) return c.value ?? fallback;
  const row = await db.one('SELECT value FROM settings WHERE key=$1', [key]);
  const value = row ? row.value : null;
  sCache.set(key, { value, at: Date.now() });
  return value ?? fallback;
}

export async function setSetting(key, value) {
  await db.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1,$2,now())
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
    [key, JSON.stringify(value)]
  );
  sCache.set(key, { value, at: Date.now() });
}

export async function allSettings() {
  return db.many('SELECT key, value, updated_at FROM settings ORDER BY key');
}
