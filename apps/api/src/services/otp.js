import { db } from '../db/pool.js';
import { config } from '../config.js';
import { hmac, randomDigits, safeEqual } from '../lib/crypto.js';
import { HttpError } from '../lib/http.js';
import { getSetting } from './settings.js';
import { sendSmsEskiz } from './sms/eskiz.js';
import { sendTelegramMessage } from './telegram.js';

const codeHash = (phone, purpose, code) => hmac(`${phone}:${purpose}:${code}`);

async function deliver(phone, code) {
  const provider = await getSetting('otp.provider', 'eskiz');
  const tpl = await getSetting('otp.message_template', 'Tasdiqlash kodi: {code}');
  const text = tpl.replace('{code}', code);

  if (config.otpDevConsole) {
    console.log(`\n[OTP DEV] ${phone} -> ${code}\n`);
    return 'console';
  }
  if (provider === 'telegram') {
    // Telegram orqali — foydalanuvchi bot bilan bog'langan bo'lsa
    const u = await db.one('SELECT telegram_id FROM users WHERE phone=$1', [phone]);
    if (u?.telegram_id) {
      await sendTelegramMessage(u.telegram_id, text);
      return 'telegram';
    }
  }
  await sendSmsEskiz(phone, text);
  return 'sms';
}

export async function requestOtp(phone, purpose = 'login', ip = null) {
  const resendSec = Number(await getSetting('otp.resend_seconds', 60));
  const ttl = Number(await getSetting('otp.ttl_seconds', 120));

  const last = await db.one(
    `SELECT created_at FROM otp_codes WHERE phone=$1 AND purpose=$2 ORDER BY created_at DESC LIMIT 1`,
    [phone, purpose]
  );
  if (last && Date.now() - new Date(last.created_at).getTime() < resendSec * 1000) {
    throw new HttpError(429, `Qayta yuborish uchun ${resendSec} soniya kuting`, 'otp_wait');
  }
  // Soatiga 5 tadan ko'p emas (SMS sarfini himoya qilish)
  const hourCount = await db.one(
    `SELECT count(*)::int AS n FROM otp_codes WHERE phone=$1 AND created_at > now() - interval '1 hour'`, [phone]);
  if (hourCount.n >= 5) throw new HttpError(429, 'Juda ko\'p urinish. 1 soatdan keyin urinib ko\'ring', 'otp_limit');

  const code = randomDigits(6);
  await db.query(`UPDATE otp_codes SET consumed_at=now() WHERE phone=$1 AND purpose=$2 AND consumed_at IS NULL`, [phone, purpose]);
  await db.query(
    `INSERT INTO otp_codes (phone, purpose, code_hash, expires_at, ip) VALUES ($1,$2,$3, now() + make_interval(secs => $4), $5)`,
    [phone, purpose, codeHash(phone, purpose, code), ttl, ip]
  );
  const channel = await deliver(phone, code);
  return { ttl, channel };
}

export async function verifyOtp(phone, code, purpose = 'login') {
  const maxAttempts = Number(await getSetting('otp.max_attempts', 5));
  const row = await db.one(
    `SELECT id, code_hash, attempts, expires_at FROM otp_codes
     WHERE phone=$1 AND purpose=$2 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [phone, purpose]
  );
  if (!row) throw new HttpError(400, 'Kod topilmadi, qaytadan so\'rang', 'otp_missing');
  if (new Date(row.expires_at) < new Date()) throw new HttpError(400, 'Kod muddati tugagan', 'otp_expired');
  if (row.attempts >= maxAttempts) throw new HttpError(429, 'Urinishlar soni tugadi, yangi kod so\'rang', 'otp_attempts');

  const ok = safeEqual(row.code_hash, codeHash(phone, purpose, String(code).trim()));
  if (!ok) {
    await db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id=$1', [row.id]);
    throw new HttpError(400, 'Kod noto\'g\'ri', 'otp_invalid');
  }
  await db.query('UPDATE otp_codes SET consumed_at=now() WHERE id=$1', [row.id]);
  return true;
}
