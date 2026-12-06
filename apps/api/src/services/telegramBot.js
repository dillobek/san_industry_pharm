import { db } from '../db/pool.js';
import { normalizePhone } from '../lib/audit.js';
import { getSecret, getSetting } from './settings.js';
import { sendTelegramMessage, tgApi } from './telegram.js';
import { linkTelegramPhone } from './telegramLink.js';

/*
 * Telegram bot ikki rejimda ishlaydi (ERP → Sozlamalar → OTP va umumiy → "Telegram bot rejimi"):
 *  - polling (standart): server Telegram'dan yangi xabarlarni o'zi so'raydi. HTTPS yoki domen shart emas,
 *    token kiritilishi bilan bot ishlay boshlaydi.
 *  - webhook: Telegram xabarlarni https://<API domeni>/api/webhooks/telegram ga yuboradi. "API manzili" sozlamasi kerak.
 */

/** Yangi suhbat/xabarni CRM'ga yozadi; yangi suhbat avtomatik lidga aylanadi */
export async function upsertConversation(channel, externalId, title, text, extId) {
  const c = await db.one(
    `INSERT INTO conversations (channel, external_id, title, unread, last_message_at) VALUES ($1,$2,$3,1,now())
     ON CONFLICT (channel, external_id) DO UPDATE SET unread = conversations.unread + 1, last_message_at = now(),
       title = COALESCE(EXCLUDED.title, conversations.title)
     RETURNING id, lead_id`, [channel, String(externalId), title]);
  await db.query(`INSERT INTO messages (conversation_id, direction, text, external_id) VALUES ($1,'in',$2,$3)`, [c.id, text, extId ? String(extId) : null]);
  if (!c.lead_id) {
    const lead = await db.one(`INSERT INTO leads (source, name, message) VALUES ($1,$2,$3) RETURNING id`,
      [channel === 'site' ? 'site' : channel, title, text.slice(0, 500)]);
    await db.query('UPDATE conversations SET lead_id=$2 WHERE id=$1', [c.id, lead.id]);
  }
  return c;
}

const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

async function webappKeyboard() {
  const url = await getSetting('telegram.webapp_url', '');
  return url && url.startsWith('https://')
    ? { reply_markup: { inline_keyboard: [[{ text: 'Katalogni ochish', web_app: { url } }]] } }
    : {};
}

/** Bitta Telegram update'ini qayta ishlash (webhook va polling uchun umumiy) */
export async function handleUpdate(update) {
  const msg = update?.message;
  if (!msg || msg.chat?.type !== 'private') return;
  const name = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || msg.from.username || String(msg.from.id);
  const company = await getSetting('company.name', 'San Industry Pharm');

  if (msg.text === '/start' || msg.text?.startsWith('/start ')) {
    const kb = await webappKeyboard();
    await sendTelegramMessage(msg.chat.id,
      `Assalomu alaykum, ${esc(msg.from.first_name || '')}! <b>${esc(company)}</b> botiga xush kelibsiz.\n\n` +
      (kb.reply_markup ? 'Mahsulotlarni ko\'rish va buyurtma berish uchun quyidagi tugmani bosing.' : 'Savolingizni yozing — menejerimiz javob beradi.') +
      '\n\nSavol bo\'lsa, shu yerga yozing.',
      kb);
    return;
  }
  if (msg.contact?.phone_number && msg.contact.user_id === msg.from.id) {
    const phone = normalizePhone(msg.contact.phone_number);
    await upsertConversation('telegram', msg.chat.id, name, `Kontakt yubordi: ${phone || msg.contact.phone_number}`, msg.message_id);
    if (phone) {
      await linkTelegramPhone(msg.from, phone);
      await sendTelegramMessage(msg.chat.id, 'Raqamingiz tasdiqlandi ✅', { ...(await webappKeyboard()) });
    }
    return;
  }
  const text = msg.text || msg.caption;
  if (text) {
    const c = await db.one(`SELECT id FROM conversations WHERE channel='telegram' AND external_id=$1`, [String(msg.chat.id)]);
    await upsertConversation('telegram', msg.chat.id, name, text, msg.message_id);
    // Birinchi xabarga avtomatik javob
    if (!c) await sendTelegramMessage(msg.chat.id, 'Xabaringiz qabul qilindi. Menejerimiz tez orada javob beradi.');
  }
}

// ------------------------------------------------------------------
//  Sozlash va holat
// ------------------------------------------------------------------
const state = { mode: null, running: false, lastError: null, lastUpdateAt: null, offset: 0, botToken: null };

export async function telegramMode() {
  return (await getSetting('telegram.mode', 'polling')) === 'webhook' ? 'webhook' : 'polling';
}

/**
 * Token yoki sozlama o'zgarganda chaqiriladi: webhook o'rnatadi yoki o'chiradi (polling uchun),
 * bot menyusiga WebApp tugmasini qo'yadi. Natija — holat ma'lumoti.
 */
export async function setupTelegram() {
  const token = await getSecret('telegram.bot_token');
  if (!token) return { ok: false, error: 'Bot token kiritilmagan' };
  const me = await tgApi('getMe', {});
  const mode = await telegramMode();
  if (mode === 'webhook') {
    const base = String(await getSetting('app.public_api_url', '')).replace(/\/+$/, '');
    if (!base.startsWith('https://')) {
      return { ok: false, bot: me, mode, error: 'Webhook rejimi uchun "API manzili" (https://...) sozlamasini kiriting yoki polling rejimini tanlang' };
    }
    const secret = await getSecret('telegram.webhook_secret');
    await tgApi('setWebhook', { url: `${base}/api/webhooks/telegram`, secret_token: secret || undefined, allowed_updates: ['message'], drop_pending_updates: false });
  } else {
    await tgApi('deleteWebhook', { drop_pending_updates: false });
  }
  const webappUrl = await getSetting('telegram.webapp_url', '');
  if (webappUrl && webappUrl.startsWith('https://')) {
    await tgApi('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Katalog', web_app: { url: webappUrl } } });
  } else {
    await tgApi('setChatMenuButton', { menu_button: { type: 'commands' } });
  }
  await tgApi('setMyCommands', { commands: [{ command: 'start', description: 'Boshlash' }] });
  state.lastError = null;
  return telegramStatus();
}

export async function telegramStatus() {
  const token = await getSecret('telegram.bot_token');
  if (!token) return { ok: false, error: 'Bot token kiritilmagan' };
  try {
    const [me, wh] = await Promise.all([tgApi('getMe', {}), tgApi('getWebhookInfo', {})]);
    const mode = await telegramMode();
    const webappUrl = await getSetting('telegram.webapp_url', '');
    const problems = [];
    if (mode === 'polling' && wh.url) problems.push('Webhook hali o\'rnatilgan — "Ulash" tugmasini bosing');
    if (mode === 'polling' && !state.running) problems.push('Polling ishlamayapti — API serverni qayta ishga tushiring');
    if (mode === 'webhook' && !wh.url) problems.push('Webhook o\'rnatilmagan — "Ulash" tugmasini bosing');
    if (mode === 'webhook' && wh.last_error_message) problems.push(`Telegram webhook xatosi: ${wh.last_error_message}`);
    if (!webappUrl) problems.push('WebApp manzili kiritilmagan — botda "Katalog" tugmasi chiqmaydi');
    if (state.lastError) problems.push(`Oxirgi xato: ${state.lastError}`);
    return {
      ok: problems.length === 0, mode, bot: { username: me.username, name: me.first_name },
      webhook: { url: wh.url || null, pending: wh.pending_update_count, last_error: wh.last_error_message || null },
      polling: { running: state.running, last_update_at: state.lastUpdateAt }, webapp_url: webappUrl || null, problems
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ------------------------------------------------------------------
//  Polling tsikli (API server bilan birga ishga tushadi)
// ------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startTelegramPolling() {
  if (state.running) return;
  state.running = true;
  (async () => {
    let configuredFor = null; // qaysi token uchun sozlangan
    while (state.running) {
      try {
        const token = await getSecret('telegram.bot_token');
        if (!token || (await telegramMode()) !== 'polling') { await sleep(5000); continue; }
        if (configuredFor !== token) {
          await setupTelegram();               // webhook'ni o'chiradi, menyu tugmasini qo'yadi
          configuredFor = token;
          state.offset = 0;
          console.log('✔ Telegram bot ulandi (polling)');
        }
        const updates = await tgApi('getUpdates', { offset: state.offset, timeout: 25, allowed_updates: ['message'] });
        for (const u of updates) {
          state.offset = u.update_id + 1;
          state.lastUpdateAt = new Date().toISOString();
          await handleUpdate(u).catch((e) => { state.lastError = e.message; console.error('telegram update', e.message); });
        }
      } catch (e) {
        state.lastError = e.message;
        // 409 — boshqa joyda webhook/polling ishlayapti; 401 — token noto'g'ri
        if (/Conflict|webhook is active/i.test(e.message)) configuredFor = null;
        console.error('telegram polling:', e.message);
        await sleep(5000);
      }
    }
  })();
}

/** Token yoki rejim o'zgarganda polling qayta sozlansin */
export function resetTelegram() {
  state.lastError = null;
  state.offset = 0;
}
