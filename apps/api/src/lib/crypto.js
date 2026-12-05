import crypto from 'node:crypto';
import { config } from '../config.js';

/*
 * Ikki xil himoya:
 *  1) XESH (qaytarib bo'lmaydi) — OTP kodlar, refresh tokenlar. Tekshirishda solishtiriladi.
 *  2) SHIFRLASH (AES-256-GCM, qaytariladi) — tashqi xizmat kalitlari: SMS provayder,
 *     Click/Payme, Telegram bot tokeni. Ularni ishlatish uchun asl qiymat kerak bo'ladi,
 *     shuning uchun xeshlab bo'lmaydi — shifrlanadi.
 */

// Master kalitdan alohida maqsadlar uchun kalitlar chiqaramiz (HKDF)
function derive(label) {
  return Buffer.from(crypto.hkdfSync('sha256', config.masterKey, Buffer.alloc(0), Buffer.from(label), 32));
}
const ENC_KEY = derive('farm:secrets:enc:v1');
const HASH_KEY = derive('farm:hash:v1');

export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return {
    ciphertext: ct.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64')
  };
}

export function decrypt({ ciphertext, iv, tag }) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

/** Kalitli xesh (HMAC-SHA256) — OTP kod, fingerprint uchun */
export function hmac(value) {
  return crypto.createHmac('sha256', HASH_KEY).update(String(value)).digest('hex');
}

/** Tasodifiy token va uning xeshi (refresh token uchun) */
export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function randomToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomDigits(len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += crypto.randomInt(0, 10);
  return s;
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
