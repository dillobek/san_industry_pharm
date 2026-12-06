import jwt from 'jsonwebtoken';
import { db } from '../db/pool.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { getJwtSecret, getSetting } from './settings.js';

export async function issueTokens(user, meta = {}) {
  const secret = await getJwtSecret();
  const accessMin = Number(await getSetting('auth.access_ttl_minutes', 15));
  const refreshDays = Number(await getSetting('auth.refresh_ttl_days', 30));
  const access = jwt.sign({ sub: String(user.id), role: user.role_code }, secret, { expiresIn: `${accessMin}m` });
  const refresh = randomToken(48);
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, user_agent, ip, expires_at)
     VALUES ($1,$2,$3,$4, now() + make_interval(days => $5))`,
    [user.id, sha256(refresh), meta.userAgent || null, meta.ip || null, refreshDays]
  );
  return { access_token: access, refresh_token: refresh, expires_in: accessMin * 60 };
}

/** Refresh token rotatsiyasi: eskisi bekor qilinadi, yangisi beriladi */
export async function rotateRefresh(refresh, meta = {}) {
  const row = await db.one(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [sha256(refresh)]
  );
  if (!row) return null;
  const user = await loadUser(row.user_id);
  if (!user || !user.is_active) return null;
  return { user, tokens: await issueTokens(user, meta) };
}

export async function revokeRefresh(refresh) {
  await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [sha256(refresh)]);
}

export async function verifyAccess(token) {
  const secret = await getJwtSecret();
  return jwt.verify(token, secret);
}

export async function loadUser(id) {
  return db.one(
    `SELECT u.id, u.phone, u.username, u.full_name, u.is_active, u.telegram_id, u.region, u.lang,
            r.code AS role_code, r.name AS role_name, r.permissions
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id=$1`,
    [id]
  );
}
