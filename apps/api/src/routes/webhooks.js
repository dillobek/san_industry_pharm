import { Router } from 'express';
import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db/pool.js';
import { safeEqual } from '../lib/crypto.js';
import { normalizePhone } from '../lib/audit.js';
import { getSecret, getSetting } from '../services/settings.js';
import { sendTelegramMessage } from '../services/telegram.js';

const r = Router();

async function upsertConversation(channel, externalId, title, text, extId) {
  const c = await db.one(
    `INSERT INTO conversations (channel, external_id, title, unread, last_message_at) VALUES ($1,$2,$3,1,now())
     ON CONFLICT (channel, external_id) DO UPDATE SET unread = conversations.unread + 1, last_message_at = now(),
       title = COALESCE(EXCLUDED.title, conversations.title)
     RETURNING id, lead_id`, [channel, String(externalId), title]);
  await db.query(`INSERT INTO messages (conversation_id, direction, text, external_id) VALUES ($1,'in',$2,$3)`, [c.id, text, extId ? String(extId) : null]);
  // Yangi suhbat — avtomatik lid
  if (!c.lead_id) {
    const lead = await db.one(`INSERT INTO leads (source, name, message) VALUES ($1,$2,$3) RETURNING id`,
      [channel === 'site' ? 'site' : channel, title, text.slice(0, 500)]);
    await db.query('UPDATE conversations SET lead_id=$2 WHERE id=$1', [c.id, lead.id]);
  }
  return c;
}

// =====================================================================
//  Telegram bot webhook: https://<domen>/api/webhooks/telegram
//  O'rnatish: npm run cli -- telegram:set-webhook https://<domen>
// =====================================================================
r.post('/telegram', express.json(), async (req, res) => {
  try {
    const secret = await getSecret('telegram.webhook_secret');
    if (secret && !safeEqual(req.headers['x-telegram-bot-api-secret-token'] || '', secret)) return res.sendStatus(401);
    const msg = req.body?.message;
    if (msg?.chat?.type === 'private') {
      const name = [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') || msg.from.username;
      if (msg.text === '/start') {
        const webappUrl = await getSetting('telegram.webapp_url', null);
        await sendTelegramMessage(msg.chat.id,
          `Assalomu alaykum! <b>${await getSetting('company.name', 'San Industry Pharm')}</b> botiga xush kelibsiz.\nBuyurtma berish uchun quyidagi tugmani bosing.`,
          webappUrl ? { reply_markup: { inline_keyboard: [[{ text: 'Katalogni ochish', web_app: { url: webappUrl } }]] } } : {});
      } else if (msg.contact?.phone_number && msg.contact.user_id === msg.from.id) {
        const phone = normalizePhone(msg.contact.phone_number);
        await upsertConversation('telegram', msg.chat.id, name, `Kontakt yubordi: ${phone}`, msg.message_id);
      } else if (msg.text) {
        await upsertConversation('telegram', msg.chat.id, name, msg.text, msg.message_id);
      }
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('telegram webhook', e.message);
    res.json({ ok: true }); // Telegram qayta yubormasligi uchun
  }
});

// =====================================================================
//  Meta (Instagram/Facebook) webhook: https://<domen>/api/webhooks/meta
//  Lead Ads (leadgen) va Messenger/Instagram Direct xabarlari
// =====================================================================
r.get('/meta', async (req, res) => {
  const token = await getSecret('meta.verify_token');
  if (req.query['hub.mode'] === 'subscribe' && token && req.query['hub.verify_token'] === token) {
    return res.send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

r.post('/meta', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  try {
    const appSecret = await getSecret('meta.app_secret');
    const sig = String(req.headers['x-hub-signature-256'] || '');
    if (!appSecret) return res.sendStatus(503);
    const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(req.body).digest('hex');
    if (!safeEqual(sig, expected)) return res.sendStatus(401);
    res.sendStatus(200); // Meta tez javob kutadi — qayta ishlashni keyin qilamiz

    const body = JSON.parse(req.body.toString('utf8'));
    for (const entry of body.entry || []) {
      for (const ch of entry.changes || []) {
        if (ch.field === 'leadgen') await handleLeadgen(ch.value, body.object).catch((e) => console.error('leadgen', e.message));
      }
      for (const m of entry.messaging || []) {
        if (m.message?.text && !m.message.is_echo) {
          const channel = body.object === 'instagram' ? 'instagram' : 'facebook';
          await upsertConversation(channel, m.sender.id, null, m.message.text, m.message.mid);
        }
      }
    }
  } catch (e) {
    console.error('meta webhook', e.message);
    if (!res.headersSent) res.sendStatus(200);
  }
});

async function handleLeadgen(v, object) {
  const token = await getSecret('meta.page_access_token');
  if (!token) throw new Error('meta.page_access_token kiritilmagan');
  const r = await fetch(`https://graph.facebook.com/v21.0/${v.leadgen_id}?access_token=${encodeURIComponent(token)}`);
  const lead = await r.json();
  if (lead.error) throw new Error(lead.error.message);
  const f = Object.fromEntries((lead.field_data || []).map((x) => [x.name, x.values?.[0]]));
  const campaign = v.form_id ? await db.one('SELECT id, platform FROM campaigns WHERE meta_form_id=$1', [String(v.form_id)]) : null;
  const source = campaign?.platform === 'instagram' || object === 'instagram' ? 'instagram' : 'facebook';
  await db.query(
    `INSERT INTO leads (source, name, phone, pharmacy_name, region, message, campaign_id, external_id, utm)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (external_id) DO NOTHING`,
    [source, f.full_name || f.name || null, normalizePhone(f.phone_number) || f.phone_number || null,
      f.company_name || f.pharmacy || null, f.city || null, JSON.stringify(f), campaign?.id || null, String(v.leadgen_id),
      { form_id: v.form_id, ad_id: v.ad_id, adgroup_id: v.adgroup_id }]);
}

export default r;
