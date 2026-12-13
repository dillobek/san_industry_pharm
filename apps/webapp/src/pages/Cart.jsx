import React, { useState } from 'react';
import { Button, Spinner, money, phone as fmtPhone, useAction, useFetch } from '@farm/shared';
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

const PAY = [
  ['click', 'Click', 'bg-blue', <b key="c">C</b>],
  ['payme', 'Payme', 'bg-teal', <b key="p">P</b>],
  ['cash', null, 'bg-green', <Icon key="n" name="cash" size={17} stroke={2.2} />],
  ['bank', null, 'bg-gray', <Icon key="b" name="bank" size={17} stroke={2.2} />]
];
const CHECK = <svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m1.5 7.5 4.5 4.5L14.5 1.5" /></svg>;

export default function Cart({ c, user, goProducts, goOrders }) {
  const { t, tx } = useT();
  const products = useProducts();
  const { data: checkout } = useFetch(() => api.get('/public/checkout'));
  const hasPiece = c.count('piece') > 0; const hasBlock = c.count('block') > 0;
  const [mode, setMode] = useState(hasPiece || !hasBlock ? 'piece' : 'block');
  const [f, setF] = useState({ contact_name: user.full_name || '', address: '', comment: '', payment_method: 'cash' });
  const [done, setDone] = useState(null);
  const [run, busy] = useAction();

  if (products.loading || !products.data) return <Spinner />;
  if (done) return (
    <div className="done-screen">
      <div className="ok-ring" aria-hidden="true"><Icon name="check" size={44} stroke={2.8} /></div>
      <h1>{t('order_ok', { n: done.number })}</h1>
      <p>{t('order_ok_hint')}</p>
      <div className="done-actions" style={{ alignSelf: 'stretch' }}>
        <Button onClick={goOrders}>{t('my_orders')}</Button>
        <Button variant="ghost" onClick={() => setDone(null)}>{t('tab_cart')}</Button>
      </div>
    </div>
  );
  if (!hasPiece && !hasBlock) return (
    <>
      <h1 className="ios-title">{t('tab_cart')}</h1>
      <div className="empty">
        <div className="empty-ic"><Icon name="cart" size={30} /></div>
        <b>{t('cart_empty')}</b>
        <span className="tg-hint" style={{ fontSize: 15 }}>{t('cart_empty_hint')}</span>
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
    setDone(r.order);
    if (r.pay_url) openPay(r.pay_url);
  });

  return (
    <>
      <div className="ios-title-row">
        <h1 className="ios-title">{t('tab_cart')}</h1>
        <span className="tg-hint">{c.count(m)} {m === 'block' ? t('blocks') : t('pcs')}</span>
      </div>

      {hasPiece && hasBlock && (
        <div className="seg" role="radiogroup" aria-label={t('tab_cart')}>
          <button role="radio" className={m === 'piece' ? 'on' : ''} aria-checked={m === 'piece'} onClick={() => setMode('piece')}>{t('retail')} · {c.count('piece')}</button>
          <button role="radio" className={m === 'block' ? 'on' : ''} aria-checked={m === 'block'} onClick={() => setMode('block')}>{t('wholesale')} · {c.count('block')}</button>
        </div>
      )}

      <h2 className="ios-head" style={{ marginTop: 22 }}>{t('tab_products')}</h2>
      <div className="ios-group">
        {lines.map((l) => (
          <div key={l.p.id} className="cart-line">
            <Thumb p={l.p} />
            <div className="col grow" style={{ minWidth: 0, gap: 1 }}>
              <span className="lname">{tx(l.p.name)}</span>
              <span className="tg-hint">{m === 'block' ? `${l.q} ${t('blocks')} · ${l.units} ${t('pcs')}` : `${l.q} ${t('pcs')}`} × {money(l.unit)}</span>
              <b className="price" style={{ fontSize: 15, marginTop: 2 }}>{money(l.total)} {t('sum')}</b>
            </div>
            <Stepper value={l.q} label={tx(l.p.name)} onChange={(v) => c.set(m, l.p.id, v)} />
          </div>
        ))}
        <div className="total-row"><span>{t('total')}</span><span className="price">{money(total)} {t('sum')}</span></div>
      </div>

      <h2 className="ios-head">{t('delivery')}</h2>
      <div className="ios-group">
        <label className="ios-field"><span>{t('name')}</span><input value={f.contact_name} onChange={set('contact_name')} autoComplete="name" /></label>
        <label className="ios-field"><span>{t('phone')}</span><input value={fmtPhone(user.phone)} disabled /></label>
        <label className="ios-field"><span>{t('address')}</span><input value={f.address} onChange={set('address')} placeholder={t('address_ph')} autoComplete="street-address" /></label>
        <label className="ios-field"><span>{t('comment')}</span><input value={f.comment} onChange={set('comment')} placeholder={t('optional')} /></label>
      </div>

      <h2 className="ios-head">{t('payment')}</h2>
      <div className="ios-group" role="radiogroup" aria-label={t('payment')}>
        {PAY.filter(([v]) => (checkout?.payment_methods ?? ['cash', 'bank']).includes(v)).map(([v, label, bg, icon]) => (
          <button key={v} role="radio" aria-checked={f.payment_method === v} className="ios-row" onClick={() => setF({ ...f, payment_method: v })}>
            <span className={`ios-icon ${bg}`} aria-hidden="true">{icon}</span>
            <span className="ios-body">
              <span className="ios-label">{label || t(v)}</span>
              <span className="ios-check">{f.payment_method === v && CHECK}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="ios-foot">{t('delivery_note')}</p>

      <div className="main-btn"><Button disabled={busy || !lines.length} onClick={submit}>{['click', 'payme'].includes(f.payment_method) ? t('pay') : t('place_order')} · {money(total)} {t('sum')}</Button></div>
    </>
  );
}
