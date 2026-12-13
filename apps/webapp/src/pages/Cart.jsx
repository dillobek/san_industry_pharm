import React, { useState } from 'react';
import { Button, Field, Input, Spinner, Textarea, money, phone as fmtPhone, useAction } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { Stepper, Thumb, useProducts } from './Products.jsx';

/** Narx hisobi API bilan bir xil: blok rejimida ulgurji pog'onalar qo'llanadi */
export function blockUnitPrice(p, blocks) {
  let price = Number(p.wholesale_price);
  for (const tr of p.wholesale_tiers || []) if (blocks >= tr.min_blocks && Number(tr.price) < price) price = Number(tr.price);
  return price;
}
export function cartLines(products, items, mode) {
  return (products || []).filter((p) => items[p.id] > 0).map((p) => {
    const q = items[p.id];
    if (mode === 'block') { const unit = blockUnitPrice(p, q); return { p, q, unit, units: q * p.pack_size, total: q * p.pack_size * unit }; }
    return { p, q, unit: Number(p.retail_price), units: q, total: q * Number(p.retail_price) };
  });
}
const openPay = (url) => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));

const PAY_ICON = { click: <b style={{ fontSize: 15 }}>C</b>, payme: <b style={{ fontSize: 15 }}>P</b>, cash: <Icon name="cash" size={18} />, bank: <Icon name="bank" size={18} /> };

export default function Cart({ c, user, goProducts, goOrders }) {
  const { t, tx } = useT();
  const products = useProducts();
  const hasPiece = c.count('piece') > 0; const hasBlock = c.count('block') > 0;
  const [mode, setMode] = useState(hasPiece || !hasBlock ? 'piece' : 'block');
  const [f, setF] = useState({ contact_name: user.full_name || '', address: '', comment: '', payment_method: 'click' });
  const [done, setDone] = useState(null);
  const [run, busy] = useAction();

  if (products.loading || !products.data) return <Spinner />;
  if (done) return (
    <div className="tg-card empty" style={{ marginTop: 24 }}>
      <div className="ok-ring" aria-hidden="true"><Icon name="check" size={38} stroke={2.6} /></div>
      <b>{t('order_ok', { n: done.number })}</b>
      <span className="tg-hint" style={{ maxWidth: 280 }}>{t('order_ok_hint')}</span>
      <Button onClick={goOrders}>{t('my_orders')}</Button>
      <Button variant="ghost" onClick={() => setDone(null)} style={{ minWidth: 220 }}>{t('tab_cart')}</Button>
    </div>
  );
  if (!hasPiece && !hasBlock) return (
    <>
      <h1 className="h-title" style={{ paddingTop: 6 }}>{t('tab_cart')}</h1>
      <div className="tg-card empty">
        <div className="empty-ic"><Icon name="cart" size={34} /></div>
        <b>{t('cart_empty')}</b>
        <span className="tg-hint">{t('cart_empty_hint')}</span>
        <Button onClick={goProducts}>{t('to_products')}</Button>
      </div>
    </>
  );

  const m = (mode === 'piece' && !hasPiece) || (mode === 'block' && !hasBlock) ? (hasPiece ? 'piece' : 'block') : mode;
  const lines = cartLines(products.data.items, c.cart[m], m);
  const total = lines.reduce((s, l) => s + l.total, 0);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = () => run(async () => {
    if (f.contact_name.trim().length < 2 || f.address.trim().length < 3) throw new Error(t('fill_required'));
    const r = await api.post('/shop/orders', {
      mode: m, channel: 'telegram', ...f, comment: f.comment || undefined,
      items: lines.map((l) => ({ product_id: l.p.id, qty: l.q }))
    });
    c.clear(m);
    if (r.pay_url) openPay(r.pay_url);
    setDone(r.order);
  });

  return (
    <>
      <div className="sec-head" style={{ paddingTop: 6 }}>
        <h1 className="h-title">{t('tab_cart')}</h1>
        <span className="tg-hint">{c.count(m)} {m === 'block' ? t('blocks') : t('pcs')}</span>
      </div>

      {hasPiece && hasBlock && (
        <div className="seg" role="group" aria-label={t('tab_cart')}>
          <button className={m === 'piece' ? 'on' : ''} aria-pressed={m === 'piece'} onClick={() => setMode('piece')}>{t('retail')} · {c.count('piece')}</button>
          <button className={m === 'block' ? 'on' : ''} aria-pressed={m === 'block'} onClick={() => setMode('block')}>{t('wholesale')} · {c.count('block')}</button>
        </div>
      )}

      <div className="tg-card tg-list">
        {lines.map((l) => (
          <div key={l.p.id} className="tg-row">
            <Thumb p={l.p} />
            <div className="col grow gap4" style={{ minWidth: 0 }}>
              <span className="lname">{tx(l.p.name)}</span>
              <span className="tg-hint">{m === 'block' ? `${l.q} ${t('blocks')} · ${l.units} ${t('pcs')}` : `${l.q} ${t('pcs')}`} × {money(l.unit)}</span>
              <span className="price" style={{ fontSize: 15 }}>{money(l.total)}<small>{t('sum')}</small></span>
            </div>
            <Stepper value={l.q} label={tx(l.p.name)} onChange={(v) => c.set(m, l.p.id, v)} />
          </div>
        ))}
        <div className="sum-row total"><span>{t('total')}</span><span className="price">{money(total)}<small>{t('sum')}</small></span></div>
      </div>

      <div className="tg-card col gap12">
        <h2 className="h-sec">{t('checkout')}</h2>
        <Field label={t('name_or_pharmacy')}><Input value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label={t('phone')}><Input value={fmtPhone(user.phone)} disabled /></Field>
        <Field label={t('address')}><Input value={f.address} onChange={set('address')} placeholder={t('address_ph')} /></Field>
        <Field label={t('comment')}><Textarea rows={2} value={f.comment} onChange={set('comment')} /></Field>
      </div>

      <div className="tg-card col gap12">
        <h2 className="h-sec">{t('payment')}</h2>
        <div className="pay-grid" role="radiogroup" aria-label={t('payment')}>
          {[['click', 'Click'], ['payme', 'Payme'], ['cash', t('cash')], ['bank', t('bank')]].map(([v, l]) => (
            <button key={v} role="radio" aria-checked={f.payment_method === v} className={f.payment_method === v ? 'pay-opt on' : 'pay-opt'} onClick={() => setF({ ...f, payment_method: v })}>
              <span className="pi" aria-hidden="true">{PAY_ICON[v]}</span>{l}
            </button>
          ))}
        </div>
        <div className="note-box"><Icon name="truck" size={18} />{t('delivery_note')}</div>
      </div>

      <div className="main-btn"><Button disabled={busy} onClick={submit}>{['click', 'payme'].includes(f.payment_method) ? t('pay') : t('place_order')} · {money(total)} {t('sum')}</Button></div>
    </>
  );
}
