import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/pool.js';
import { ah, badRequest } from '../lib/http.js';
import { audit } from '../lib/audit.js';
import { requirePerm } from '../middleware/auth.js';
import { getSetting, setSetting } from '../services/settings.js';
import { sendTelegramMessage } from '../services/telegram.js';
import { setupTelegram, telegramStatus } from '../services/telegramBot.js';

/** Admin → Telegram bot: holat, statistika, foydalanuvchilar, matnlar va ommaviy xabar */
const r = Router();

const BOT_KEYS = {
  'telegram.mode': (v) => ['polling', 'webhook'].includes(v) || 'Rejim: polling yoki webhook',
  'telegram.webapp_url': (v) => !v || /^https:\/\/[^\s]+$/.test(v) || 'Manzil https:// bilan boshlanishi kerak',
  'telegram.big_order_chat_id': (v) => !v || /^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/.test(String(v).trim())
    || 'Guruh ID raqam bo\'lishi kerak, masalan -1001234567890 (guruhda /chatid yozib bilib olasiz)',
  'telegram.welcome_text': (v) => String(v ?? '').length <= 1000 || 'Salomlashuv matni 1000 belgidan oshmasin',
  'telegram.shop_button_text': (v) => (String(v ?? '').trim().length >= 2 && String(v).length <= 40) || 'Tugma matni 2–40 belgi'
};

r.get('/overview', requirePerm('bot', 'view'), ah(async (_req, res) => {
  const [status, stats, settings] = await Promise.all([
    telegramStatus(),
    db.one(`SELECT
        (SELECT count(*) FROM users WHERE telegram_id IS NOT NULL)::int AS linked,
        (SELECT count(*) FROM users u JOIN roles ro ON ro.id=u.role_id WHERE u.telegram_id IS NOT NULL AND ro.code='customer')::int AS customers,
        (SELECT count(*) FROM users WHERE telegram_id IS NOT NULL AND created_at >= CURRENT_DATE - 7)::int AS new_week,
        (SELECT count(*) FROM bot_registrations)::int AS registering,
        (SELECT count(*) FROM conversations WHERE channel='telegram')::int AS chats,
        (SELECT COALESCE(sum(unread),0) FROM conversations WHERE channel='telegram')::int AS unread,
        (SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id
          WHERE c.channel='telegram' AND m.created_at >= CURRENT_DATE)::int AS messages_today,
        (SELECT count(*) FROM orders WHERE channel='telegram' AND created_at >= date_trunc('month', now()))::int AS orders_month`),
    Promise.all(Object.keys(BOT_KEYS).map(async (k) => [k, await getSetting(k, '')])).then(Object.fromEntries)
  ]);
  res.json({ status, stats, settings, broadcast: lastBroadcast });
}));

r.get('/users', requirePerm('bot', 'view'), ah(async (req, res) => {
  const q = String(req.query.q || '').trim();
  res.json({ items: await db.many(
    `SELECT u.id, u.full_name, u.phone, u.telegram_id, u.lang, u.created_at, ro.name AS role_name,
        (SELECT count(*) FROM orders o WHERE o.customer_id=u.id)::int AS orders,
        (SELECT max(m.created_at) FROM messages m JOIN conversations c ON c.id=m.conversation_id
          WHERE c.channel='telegram' AND c.external_id=u.telegram_id::text) AS last_message_at
       FROM users u LEFT JOIN roles ro ON ro.id=u.role_id
      WHERE u.telegram_id IS NOT NULL
        AND ($1 = '' OR u.full_name ILIKE '%'||$1||'%' OR ($2 <> '' AND u.phone LIKE '%'||$2||'%'))
      ORDER BY u.created_at DESC LIMIT 300`, [q, q.replace(/\D/g, '')]) });
}));

r.put('/settings/:key', requirePerm('bot', 'edit'), ah(async (req, res) => {
  const check = BOT_KEYS[req.params.key];
  if (!check) throw badRequest('Bu sozlama bot bo\'limiga tegishli emas');
  const { value } = z.object({ value: z.any() }).parse(req.body);
  const v = typeof value === 'string' ? value.trim() : value;
  const ok = check(v);
  if (ok !== true) throw badRequest(ok);
  await setSetting(req.params.key, v);
  await audit(req, 'setting.set', 'setting', req.params.key, { value: v });
  if (['telegram.mode', 'telegram.webapp_url'].includes(req.params.key)) {
    return res.json({ ok: true, telegram: await setupTelegram().catch((e) => ({ ok: false, error: e.message })) });
  }
  res.json({ ok: true });
}));

r.post('/setup', requirePerm('bot', 'edit'), ah(async (_req, res) => {
  res.json(await setupTelegram().catch((e) => ({ ok: false, error: e.message })));
}));

r.post('/test-group', requirePerm('bot', 'edit'), ah(async (_req, res) => {
  const chatId = String(await getSetting('telegram.big_order_chat_id', '') || '').trim();
  if (!chatId) throw badRequest('Avval guruh ID sini saqlang');
  try {
    await sendTelegramMessage(chatId, '✅ Sinov xabari: katta buyurtma so\'rovlari shu guruhga tushadi.');
  } catch (e) {
    throw badRequest(`Yuborilmadi: ${e.message}. Bot guruhga qo'shilganini tekshiring.`);
  }
  res.json({ ok: true });
}));

/**
 * Ommaviy xabar. Telegram cheklovi (~30 xabar/soniya) uchun ketma-ket, 50 ms oraliq bilan yuboriladi;
 * so'rov darhol javob qaytaradi, natija /overview dagi "broadcast" da ko'rinadi.
 */
let lastBroadcast = null;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

r.post('/broadcast', requirePerm('bot', 'edit'), ah(async (req, res) => {
  const b = z.object({ text: z.string().trim().min(1).max(4000), audience: z.enum(['all', 'customers']).default('customers') }).parse(req.body);
  if (lastBroadcast?.running) throw badRequest('Oldingi xabar hali yuborilmoqda, tugashini kuting');
  const rows = await db.many(
    `SELECT u.telegram_id FROM users u LEFT JOIN roles ro ON ro.id=u.role_id
      WHERE u.telegram_id IS NOT NULL AND u.is_active AND ($1 = 'all' OR ro.code = 'customer')`, [b.audience]);
  lastBroadcast = { running: true, total: rows.length, sent: 0, failed: 0, audience: b.audience, started_at: new Date().toISOString(), by: req.user.full_name };
  await audit(req, 'bot.broadcast', 'bot', null, { audience: b.audience, total: rows.length, text: b.text.slice(0, 200) });
  res.status(202).json(lastBroadcast);
  const job = lastBroadcast;
  for (const u of rows) {
    try { await sendTelegramMessage(u.telegram_id, b.text, { parse_mode: undefined }); job.sent += 1; } catch { job.failed += 1; }
    await sleep(50);
  }
  job.running = false; job.finished_at = new Date().toISOString();
}));

export default r;
