import { Router } from 'express';
import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db/pool.js';
import { safeEqual } from '../lib/crypto.js';
import { normalizePhone } from '../lib/audit.js';
import { handleUpdate, telegramMode, upsertConversation } from '../services/telegramBot.js';
import { getSecret } from '../services/settings.js';

const r = Router();

// =====================================================================
//  Telegram bot webhook: https://<domen>/api/webhooks/telegram
//  Faqat "webhook" rejimida ishlatiladi; standart rejim — polling (services/telegramBot.js)
// =====================================================================
r.post('/telegram', express.json(), async (req, res) => {
  try {
    const secret = await getSecret('telegram.webhook_secret');
    if (secret && !safeEqual(req.headers['x-telegram-bot-api-secret-token'] || '', secret)) return res.sendStatus(401);
    if ((await telegramMode()) !== 'webhook') return res.json({ ok: true });
    await handleUpdate(req.body);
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
