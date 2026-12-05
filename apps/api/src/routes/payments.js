import { Router } from 'express';
import crypto from 'node:crypto';
import express from 'express';
import { db, tx } from '../db/pool.js';
import { safeEqual } from '../lib/crypto.js';
import { applyPayment } from '../services/orders.js';
import { getSecret } from '../services/settings.js';

const r = Router();
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');

// =====================================================================
//  CLICK (Shop API): Prepare / Complete
//  Click kabinetida Prepare URL: https://<domen>/api/payments/click/prepare
//                    Complete URL: https://<domen>/api/payments/click/complete
// =====================================================================
r.use('/click', express.urlencoded({ extended: false }));

async function clickCheck(b, withPrepareId) {
  const secret = await getSecret('click.secret_key');
  const serviceId = await getSecret('click.service_id');
  if (!secret || !serviceId) return { error: -8, error_note: 'Click sozlanmagan' };
  const base = `${b.click_trans_id}${b.service_id}${secret}${b.merchant_trans_id}${withPrepareId ? b.merchant_prepare_id : ''}${b.amount}${b.action}${b.sign_time}`;
  if (!b.sign_string || !safeEqual(md5(base), b.sign_string)) return { error: -1, error_note: 'SIGN CHECK FAILED!' };
  if (String(b.service_id) !== String(serviceId)) return { error: -1, error_note: 'Service ID mos emas' };
  const order = await db.one('SELECT id, total, paid_amount, payment_status, status FROM orders WHERE id=$1', [Number(b.merchant_trans_id) || 0]);
  if (!order) return { error: -5, error_note: 'Buyurtma topilmadi' };
  if (order.status === 'cancelled') return { error: -9, error_note: 'Buyurtma bekor qilingan' };
  if (order.payment_status === 'paid') return { error: -4, error_note: 'Allaqachon to\'langan' };
  const due = Number(order.total) - Number(order.paid_amount);
  if (Math.abs(Number(b.amount) - due) > 0.01) return { error: -2, error_note: 'Summa noto\'g\'ri' };
  return { order };
}

r.post('/click/prepare', async (req, res) => {
  const b = req.body;
  const base = { click_trans_id: b.click_trans_id, merchant_trans_id: b.merchant_trans_id };
  try {
    if (String(b.action) !== '0') return res.json({ ...base, error: -3, error_note: 'Action not found' });
    const chk = await clickCheck(b, false);
    if (chk.error) return res.json({ ...base, ...chk });
    const row = await db.one(
      `INSERT INTO click_transactions (click_trans_id, order_id, amount, status) VALUES ($1,$2,$3,'prepared')
       ON CONFLICT (click_trans_id) DO UPDATE SET click_trans_id=EXCLUDED.click_trans_id RETURNING id, status`,
      [b.click_trans_id, chk.order.id, b.amount]);
    if (row.status === 'cancelled') return res.json({ ...base, error: -9, error_note: 'Tranzaksiya bekor qilingan' });
    res.json({ ...base, merchant_prepare_id: row.id, error: 0, error_note: 'Success' });
  } catch (e) {
    console.error('click prepare', e);
    res.json({ ...base, error: -7, error_note: 'Server xatosi' });
  }
});

r.post('/click/complete', async (req, res) => {
  const b = req.body;
  const base = { click_trans_id: b.click_trans_id, merchant_trans_id: b.merchant_trans_id, merchant_confirm_id: b.merchant_prepare_id };
  try {
    if (String(b.action) !== '1') return res.json({ ...base, error: -3, error_note: 'Action not found' });
    const ct = await db.one('SELECT * FROM click_transactions WHERE id=$1 AND click_trans_id=$2', [Number(b.merchant_prepare_id) || 0, b.click_trans_id]);
    if (!ct) return res.json({ ...base, error: -6, error_note: 'Tranzaksiya topilmadi' });
    if (ct.status === 'completed') return res.json({ ...base, error: -4, error_note: 'Allaqachon to\'langan' });
    if (ct.status === 'cancelled') return res.json({ ...base, error: -9, error_note: 'Bekor qilingan' });
    // Click to'lov xatosi bilan kelsa (error < 0) — tranzaksiyani bekor qilamiz
    if (Number(b.error) < 0) {
      await db.query(`UPDATE click_transactions SET status='cancelled' WHERE id=$1`, [ct.id]);
      return res.json({ ...base, error: -9, error_note: 'Bekor qilindi' });
    }
    const chk = await clickCheck(b, true);
    if (chk.error) return res.json({ ...base, ...chk });
    await tx(async (t) => {
      await t.query(`UPDATE click_transactions SET status='completed' WHERE id=$1`, [ct.id]);
      await applyPayment(t, { order_id: ct.order_id, provider: 'click', amount: Number(b.amount), provider_txn_id: String(b.click_trans_id), meta: { click_paydoc_id: b.click_paydoc_id } });
    });
    res.json({ ...base, error: 0, error_note: 'Success' });
  } catch (e) {
    console.error('click complete', e);
    res.json({ ...base, error: -7, error_note: 'Server xatosi' });
  }
});

// =====================================================================
//  PAYME (Merchant API, JSON-RPC 2.0)
//  Payme kabinetida endpoint: https://<domen>/api/payments/payme
// =====================================================================
const PAYME_TIMEOUT = 43_200_000; // 12 soat
const perr = (id, code, msg, data) => ({ jsonrpc: '2.0', id, error: { code, message: { uz: msg, ru: msg, en: msg }, data } });
const pok = (id, result) => ({ jsonrpc: '2.0', id, result });

async function paymeAuthOk(header) {
  if (!header?.startsWith('Basic ')) return false;
  const [login, pass] = Buffer.from(header.slice(6), 'base64').toString().split(':');
  if (login !== 'Paycom') return false;
  const keys = [await getSecret('payme.key'), await getSecret('payme.test_key')].filter(Boolean);
  return keys.some((k) => safeEqual(k, pass || ''));
}

async function paymeOrder(params) {
  const id = Number(params?.account?.order_id);
  return id ? db.one('SELECT id, total, paid_amount, payment_status, status FROM orders WHERE id=$1', [id]) : null;
}

const txView = (t) => ({
  create_time: Number(t.create_time), perform_time: Number(t.perform_time), cancel_time: Number(t.cancel_time),
  transaction: String(t.id), state: t.state, reason: t.reason ?? null
});

r.post('/payme', express.json(), async (req, res) => {
  const { id, method, params } = req.body || {};
  try {
    if (!(await paymeAuthOk(req.headers.authorization))) return res.json(perr(id, -32504, 'Avtorizatsiya xatosi'));
    const now = Date.now();

    if (method === 'CreateTransaction') {
      const existing = await db.one('SELECT * FROM payme_transactions WHERE payme_id=$1', [params.id]);
      if (existing) {
        if (existing.state !== 1) return res.json(perr(id, -31008, 'Tranzaksiyani bajarib bo\'lmaydi'));
        if (now - Number(existing.create_time) > PAYME_TIMEOUT) {
          await db.query('UPDATE payme_transactions SET state=-1, reason=4, cancel_time=$2 WHERE id=$1', [existing.id, now]);
          return res.json(perr(id, -31008, 'Tranzaksiya muddati o\'tgan'));
        }
        return res.json(pok(id, { create_time: Number(existing.create_time), transaction: String(existing.id), state: existing.state }));
      }
    }

    if (method === 'CheckPerformTransaction' || method === 'CreateTransaction') {
      const order = await paymeOrder(params);
      if (!order || order.status === 'cancelled') return res.json(perr(id, -31050, 'Buyurtma topilmadi', 'order_id'));
      if (order.payment_status === 'paid') return res.json(perr(id, -31051, 'Buyurtma to\'langan', 'order_id'));
      const due = Math.round((Number(order.total) - Number(order.paid_amount)) * 100);
      if (Number(params.amount) !== due) return res.json(perr(id, -31001, 'Summa noto\'g\'ri'));

      if (method === 'CheckPerformTransaction') return res.json(pok(id, { allow: true }));

      // Bitta buyurtmaga bir vaqtda faqat bitta faol tranzaksiya
      const active = await db.one('SELECT id FROM payme_transactions WHERE order_id=$1 AND state=1', [order.id]);
      if (active) return res.json(perr(id, -31050, 'Buyurtma bo\'yicha boshqa to\'lov kutilmoqda', 'order_id'));
      const t = await db.one(
        `INSERT INTO payme_transactions (payme_id, order_id, amount, state, create_time) VALUES ($1,$2,$3,1,$4) RETURNING *`,
        [params.id, order.id, params.amount, Number(params.time) || now]);
      return res.json(pok(id, { create_time: Number(t.create_time), transaction: String(t.id), state: 1 }));
    }

    if (method === 'PerformTransaction') {
      const out = await tx(async (t) => {
        const p = await t.one('SELECT * FROM payme_transactions WHERE payme_id=$1 FOR UPDATE', [params.id]);
        if (!p) return perr(id, -31003, 'Tranzaksiya topilmadi');
        if (p.state === 2) return pok(id, { transaction: String(p.id), perform_time: Number(p.perform_time), state: 2 });
        if (p.state !== 1) return perr(id, -31008, 'Tranzaksiyani bajarib bo\'lmaydi');
        if (now - Number(p.create_time) > PAYME_TIMEOUT) {
          await t.query('UPDATE payme_transactions SET state=-1, reason=4, cancel_time=$2 WHERE id=$1', [p.id, now]);
          return perr(id, -31008, 'Tranzaksiya muddati o\'tgan');
        }
        await t.query('UPDATE payme_transactions SET state=2, perform_time=$2 WHERE id=$1', [p.id, now]);
        await applyPayment(t, { order_id: p.order_id, provider: 'payme', amount: Number(p.amount) / 100, provider_txn_id: params.id });
        return pok(id, { transaction: String(p.id), perform_time: now, state: 2 });
      });
      return res.json(out);
    }

    if (method === 'CancelTransaction') {
      const out = await tx(async (t) => {
        const p = await t.one('SELECT * FROM payme_transactions WHERE payme_id=$1 FOR UPDATE', [params.id]);
        if (!p) return perr(id, -31003, 'Tranzaksiya topilmadi');
        if (p.state < 0) return pok(id, { transaction: String(p.id), cancel_time: Number(p.cancel_time), state: p.state });
        if (p.state === 2) {
          const o = await t.one('SELECT status FROM orders WHERE id=$1', [p.order_id]);
          if (['shipping', 'delivered'].includes(o.status)) return perr(id, -31007, 'Buyurtma yetkazilgan, bekor qilib bo\'lmaydi');
          // To'lovni qaytarish: buyurtmaning to'langan summasidan ayiramiz
          await t.query(`UPDATE orders SET paid_amount = GREATEST(paid_amount - $2, 0),
                           payment_status = CASE WHEN paid_amount - $2 <= 0 THEN 'unpaid' ELSE 'partial' END WHERE id=$1`,
            [p.order_id, Number(p.amount) / 100]);
          await t.query(`INSERT INTO cash_transactions (account_id, direction, amount, category, description, ref_type, ref_id)
                         SELECT id, 'out', $1, 'To\'lov qaytarildi', 'Payme bekor qildi', 'order', $2 FROM cash_accounts WHERE name='Payme' LIMIT 1`,
            [Number(p.amount) / 100, String(p.order_id)]);
        }
        const state = p.state === 2 ? -2 : -1;
        await t.query('UPDATE payme_transactions SET state=$2, reason=$3, cancel_time=$4 WHERE id=$1', [p.id, state, params.reason ?? null, now]);
        return pok(id, { transaction: String(p.id), cancel_time: now, state });
      });
      return res.json(out);
    }

    if (method === 'CheckTransaction') {
      const p = await db.one('SELECT * FROM payme_transactions WHERE payme_id=$1', [params.id]);
      if (!p) return res.json(perr(id, -31003, 'Tranzaksiya topilmadi'));
      return res.json(pok(id, txView(p)));
    }

    if (method === 'GetStatement') {
      const rows = await db.many('SELECT * FROM payme_transactions WHERE create_time BETWEEN $1 AND $2 ORDER BY create_time', [params.from, params.to]);
      return res.json(pok(id, {
        transactions: rows.map((p) => ({
          id: p.payme_id, time: Number(p.create_time), amount: Number(p.amount), account: { order_id: String(p.order_id) }, ...txView(p)
        }))
      }));
    }

    return res.json(perr(id, -32601, 'Metod topilmadi'));
  } catch (e) {
    console.error('payme', e);
    res.json(perr(id, -32400, 'Server xatosi'));
  }
});

/** Mijoz uchun to'lov havolasi */
export async function paymentLink(order, provider, returnUrl) {
  const due = Number(order.total) - Number(order.paid_amount);
  if (provider === 'click') {
    const [serviceId, merchantId] = [await getSecret('click.service_id'), await getSecret('click.merchant_id')];
    if (!serviceId || !merchantId) throw new Error('Click sozlanmagan');
    const q = new URLSearchParams({ service_id: serviceId, merchant_id: merchantId, amount: due.toFixed(2), transaction_param: String(order.id) });
    if (returnUrl) q.set('return_url', returnUrl);
    return `https://my.click.uz/services/pay?${q}`;
  }
  const merchant = await getSecret('payme.merchant_id');
  if (!merchant) throw new Error('Payme sozlanmagan');
  const test = !(await getSecret('payme.key'));
  const params = `m=${merchant};ac.order_id=${order.id};a=${Math.round(due * 100)}${returnUrl ? `;c=${returnUrl}` : ''}`;
  return `https://checkout${test ? '.test' : ''}.paycom.uz/${Buffer.from(params).toString('base64')}`;
}

export default r;
