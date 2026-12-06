import React, { useState } from 'react';
import { Button, Spinner, money, useFetch } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';

export const useProducts = () => useFetch(() => api.get('/public/products'));
const FORMS = ['', 'sirop', 'tomchi', 'sprey', 'kapsula'];

export function Thumb({ p, className = 'thumb' }) {
  return p.image_url ? <img src={p.image_url} alt="" className={className} style={{ objectFit: 'cover' }} /> : <div className={className} />;
}

export function Stepper({ value, onChange, label = '' }) {
  return (
    <div className="stepper">
      <button aria-label={`${label} −`} onClick={() => onChange(value - 1)}>−</button>
      <span>{value}</span>
      <button aria-label={`${label} +`} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

/** Mahsulotlar: qidiruv, shakl bo'yicha saralash, donalab savatga qo'shish */
export default function Products({ c, goCart }) {
  const { t, tx } = useT();
  const products = useProducts();
  const [form, setForm] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  if (products.loading || !products.data) return <Spinner />;

  const needle = q.trim().toLowerCase();
  const items = products.data.items.filter((p) => (!form || p.form === form) && (!needle || p.name.toLowerCase().includes(needle) || tx(p.name).toLowerCase().includes(needle)));
  const count = c.count('piece');
  const qty = (id) => c.cart.piece[id] || 0;
  const add = (p) => { c.add('piece', p.id); tg?.HapticFeedback?.impactOccurred('light'); };

  return (
    <>
      <input className="input search" type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips" role="group" aria-label={t('tab_products')}>
        {FORMS.map((v) => <button key={v} className={form === v ? 'chip on' : 'chip'} aria-pressed={form === v} onClick={() => setForm(v)}>{v ? t(`f_${v}`) : t('all')}</button>)}
      </div>
      {!items.length && <div className="tg-card tg-hint">{t('nothing_found')}</div>}
      <div className="pgrid">
        {items.map((p) => (
          <article key={p.id} className="pcard">
            <button className="pimg-btn" onClick={() => setOpen(p)} aria-label={`${tx(p.name)} — ${t('details')}`}><Thumb p={p} className="pimg" /></button>
            <div className="pbody">
              <b className="pname">{tx(p.name)}</b>
              <span className="tg-hint">{tx(p.volume)}{!p.in_stock && ` · ${t('out_of_stock')}`}</span>
              <b>{money(p.retail_price)} {t('sum')}</b>
              {qty(p.id)
                ? <Stepper value={qty(p.id)} label={tx(p.name)} onChange={(v) => c.set('piece', p.id, v)} />
                : <Button className="btn-sm" disabled={!p.in_stock} onClick={() => add(p)}>{t('add')}</Button>}
            </div>
          </article>
        ))}
      </div>
      {count > 0 && <div className="main-btn"><Button onClick={goCart}>{t('go_cart', { n: count })}</Button></div>}
      {open && <ProductSheet p={open} qty={qty(open.id)} onClose={() => setOpen(null)} onAdd={() => add(open)} onSet={(v) => c.set('piece', open.id, v)} />}
    </>
  );
}

function ProductSheet({ p, qty, onClose, onAdd, onSet }) {
  const { t, tx } = useT();
  return (
    <div className="sheet-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={tx(p.name)}>
        <Thumb p={p} className="pimg big" />
        <div className="row between"><b style={{ fontSize: 18 }}>{tx(p.name)}</b><button className="x" aria-label={t('close')} onClick={onClose}>×</button></div>
        <span className="tg-hint">{t(`f_${p.form}`)} · {p.volume} · {t('per_block', { n: p.pack_size })}</span>
        {p.description && <p style={{ margin: 0, lineHeight: 1.5 }}>{tx(p.description)}</p>}
        <div className="row between">
          <b style={{ fontSize: 20 }}>{money(p.retail_price)} {t('sum')}</b>
          {qty ? <Stepper value={qty} label={tx(p.name)} onChange={onSet} /> : <Button disabled={!p.in_stock} onClick={onAdd}>{p.in_stock ? t('add') : t('out_of_stock')}</Button>}
        </div>
        <span className="tg-hint">{t('bfq_note')}</span>
      </div>
    </div>
  );
}
