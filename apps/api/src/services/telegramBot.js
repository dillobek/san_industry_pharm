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
  const text = String(await getSetting('telegram.shop_button_text', '') || '').trim() || 'Do\'konni ochish';
  return url && url.startsWith('https://')
    ? { reply_markup: { inline_keyboard: [[{ text, web_app: { url } }]] } }
    : {};
}

const CONTACT_KB = {
  reply_markup: { keyboard: [[{ text: 'Raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }
};

/** Ro'yxatdan o'tib bo'lgach: "Do'konni ochish" tugmasi bilan xabar */
async function sendShopButton(chatId, text) {
  const kb = await webappKeyboard();
  await sendTelegramMessage(chatId,
    text + (kb.reply_markup
      ? '\n\nMahsulotlarni ko\'rish va buyurtma berish uchun <b>do\'konni oching</b>.'
      : '\n\nDo\'kon tez orada ochiladi. Savolingiz bo\'lsa, shu yerga yozing.'),
    kb);
}

const isStart = (text) => text === '/start' || text?.startsWith('/start ');

/** Bitta Telegram update'ini qayta ishlash (webhook va polling uchun umumiy) */
export async function handleUpdate(update) {
  const msg = update?.message;
  if (!msg) return;
  // Guruhda: /chatid — adminkaga kiritish uchun guruh ID sini ko'rsatadi
  if (msg.chat?.type === 'group' || msg.chat?.type === 'supergroup') {
    if (/^\/chatid(@\w+)?$/.test(msg.text || '')) {
      await sendTelegramMessage(msg.chat.id, `Guruh ID: <code>${msg.chat.id}</code>\nBuni ERP → Sozlamalar → "Katta buyurtmalar guruhi" maydoniga kiriting.`);
    }
    return;
  }
  if (msg.chat?.type !== 'private') return;
  const name = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || msg.from.username || String(msg.from.id);
  const company = await getSetting('company.name', 'San Industry Pharm');
  const welcome = String(await getSetting('telegram.welcome_text', '') || '').trim();
  const user = await db.one('SELECT id, full_name FROM users WHERE telegram_id=$1', [msg.from.id]);
  const reg = user ? null : await db.one('SELECT step, full_name FROM bot_registrations WHERE telegram_id=$1', [msg.from.id]);

  // 1) /start: ro'yxatdan o'tgan bo'lsa — do'kon tugmasi, aks holda ism-familiya so'raladi
  if (isStart(msg.text)) {
    if (user) {
      await sendShopButton(msg.chat.id, `Assalomu alaykum, ${esc(user.full_name || msg.from.first_name || '')}! <b>${esc(company)}</b> do'koniga xush kelibsiz.`);
      return;
    }
    await db.query(
      `INSERT INTO bot_registrations (telegram_id, step) VALUES ($1,'name')
       ON CONFLICT (telegram_id) DO UPDATE SET step='name', full_name=NULL, updated_at=now()`, [msg.from.id]);
    await sendTelegramMessage(msg.chat.id,
      `${welcome ? esc(welcome) : `Assalomu alaykum! <b>${esc(company)}</b> do'koniga xush kelibsiz.`}\n\n<b>Ism va familiyangizni yozing.</b>`,
      { reply_markup: { remove_keyboard: true } });
    return;
  }

  // 2) Ism-familiya
  if (reg?.step === 'name') {
    const fullName = (msg.text || '').trim().replace(/\s+/g, ' ');
    if (fullName.length < 2 || fullName.length > 120 || fullName.startsWith('/')) {
      await sendTelegramMessage(msg.chat.id, 'Iltimos, ism va familiyangizni matn ko\'rinishida yozing. Masalan: <i>Aziza Karimova</i>');
      return;
    }
    await db.query(`UPDATE bot_registrations SET step='phone', full_name=$2, updated_at=now() WHERE telegram_id=$1`, [msg.from.id, fullName]);
    await sendTelegramMessage(msg.chat.id,
      `Rahmat, ${esc(fullName.split(' ')[0])}! Endi <b>telefon raqamingizni</b> yuboring — pastdagi tugmani bosing.`, CONTACT_KB);
    return;
  }

  // 3) Telefon (faqat o'z kontakti — Telegram tasdiqlagan raqam)
  if (msg.contact) {
    if (msg.contact.user_id !== msg.from.id) {
      await sendTelegramMessage(msg.chat.id, 'Iltimos, o\'zingizning raqamingizni pastdagi tugma orqali yuboring.', CONTACT_KB);
      return;
    }
    const phone = normalizePhone(msg.contact.phone_number);
    if (!phone) {
      await sendTelegramMessage(msg.chat.id, 'Bu raqamni qabul qila olmadik. Iltimos, O\'zbekiston raqamini yuboring.', CONTACT_KB);
      return;
    }
    const fullName = reg?.full_name || user?.full_name || name;
    await linkTelegramPhone(msg.from, phone, fullName);
    await db.query('DELETE FROM bot_registrations WHERE telegram_id=$1', [msg.from.id]);
    await upsertConversation('telegram', msg.chat.id, fullName, `Ro'yxatdan o'tdi: ${fullName}, ${phone}`, msg.message_id);
    await sendTelegramMessage(msg.chat.id, 'Raqamingiz qabul qilindi ✅', { reply_markup: { remove_keyboard: true } });
    await sendShopButton(msg.chat.id, 'Tayyor! Siz ro\'yxatdan o\'tdingiz.');
    return;
  }
  if (reg?.step === 'phone') {
    await sendTelegramMessage(msg.chat.id, 'Telefon raqamingizni pastdagi <b>"Raqamni yuborish"</b> tugmasi orqali yuboring.', CONTACT_KB);
    return;
  }
  if (!user && !reg && msg.text) {
    // Ro'yxatdan o'tmagan va /start bosmagan — ro'yxatdan o'tishni boshlaymiz
    await db.query(`INSERT INTO bot_registrations (telegram_id, step) VALUES ($1,'name') ON CONFLICT (telegram_id) DO NOTHING`, [msg.from.id]);
    await sendTelegramMessage(msg.chat.id, `Buyurtma berish uchun avval ro'yxatdan o'ting.\n\n<b>Ism va familiyangizni yozing.</b>`);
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
    await tgApi('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Do\'kon', web_app: { url: webappUrl } } });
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
    if (!webappUrl) problems.push('WebApp manzili kiritilmagan — botda "Do\'konni ochish" tugmasi chiqmaydi');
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
