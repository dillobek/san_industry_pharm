import crypto from 'node:crypto';
import { getSecret } from './settings.js';
import { safeEqual } from '../lib/crypto.js';

export async function tgApi(method, payload) {
  const token = await getSecret('telegram.bot_token');
  if (!token) throw new Error('Telegram bot token kiritilmagan');
  // TELEGRAM_API_BASE — o'z Bot API serveringiz bo'lsa (ixtiyoriy)
  const base = process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!j.ok) throw new Error('Telegram API: ' + j.description);
  return j.result;
}

export const sendTelegramMessage = (chatId, text, extra = {}) =>
  tgApi('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });

/**
 * Telegram WebApp initData imzosini tekshirish
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
/** Telegram imzolagan satr (initData yoki requestContact javobi) — to'g'ri bo'lsa parametrlar, aks holda null */
export async function verifyTelegramSigned(raw, maxAgeSec = 24 * 3600) {
  const token = await getSecret('telegram.bot_token');
  if (!token) throw new Error('Telegram bot token kiritilmagan');
  const params = new URLSearchParams(raw);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (!safeEqual(calc, hash)) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || Date.now() / 1000 - authDate > maxAgeSec) return null;
  return params;
}

export async function verifyInitData(initData, maxAgeSec) {
  const params = await verifyTelegramSigned(initData, maxAgeSec);
  return params ? JSON.parse(params.get('user') || 'null') : null;
}
