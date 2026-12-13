import React, { useEffect, useState } from 'react';
import { Button, money, useFetch } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';
import { FormArt, Icon } from '../icons.jsx';

export const useProducts = () => useFetch(() => api.get('/public/products'));
const FORMS = ['', 'sirop', 'tomchi', 'sprey', 'kapsula'];
const formClass = (form) => `f-${FORMS.includes(form) && form ? form : 'boshqa'}`;

/** Mahsulot rasmi: yuklangan rasm yoki shakl bo'yicha rangli illyustratsiya */
export function Thumb({ p, className = 'thumb' }) {
  return p.image_url
    ? <img src={p.image_url} alt="" className={className} style={{ objectFit: 'cover' }} />
    : <div className={`${className} art-box ${formClass(p.form)}`}><FormArt form={p.form} /></div>;
}

export function Stepper({ value, onChange, label = '' }) {
  return (
    <div className="stepper">
      <button aria-label={`${label} −`} onClick={() => onChange(value - 1)}><Icon name="minus" size={18} stroke={2.4} /></button>
      <span aria-live="polite">{value}</span>
      <button aria-label={`${label} +`} onClick={() => onChange(value + 1)}><Icon name="plus" size={18} stroke={2.4} /></button>
    </div>
  );
}

function SkeletonGrid() {
  return (
    <>
      <div className="skel" style={{ height: 44, width: '55%' }} />
      <div className="skel" style={{ height: 50 }} />
      <div className="pgrid">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 250 }} />)}</div>
    </>
  );
}

/** Mahsulotlar: qidiruv, shakl bo'yicha saralash, donalab savatga qo'shish */
export default function Products({ c, goCart, goBigOrder }) {
  const { t, tx } = useT();
  const products = useProducts();
  const [form, setForm] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  if (products.loading || !products.data) return <SkeletonGrid />;

  const all = products.data.items;
  const needle = q.trim().toLowerCase();
  const items = all.filter((p) => (!form || p.form === form) && (!needle || p.name.toLowerCase().includes(needle) || tx(p.name).toLowerCase().includes(needle)));
  const count = c.count('piece');
  const qty = (id) => c.cart.piece[id] || 0;
  const add = (p) => { c.add('piece', p.id); tg?.HapticFeedback?.impactOccurred('light'); };
  const cartTotal = all.reduce((s, p) => s + qty(p.id) * Number(p.retail_price), 0);
  const forms = FORMS.filter((v) => !v || all.some((p) => p.form === v));

  return (
    <>
      <header className="top-bar">
        <div className="brand-row">
          <span className="logo" aria-hidden="true">SP</span>
          <div style={{ minWidth: 0 }}>
            <h1 className="h-title">{t('catalog')}</h1>
            <span className="tg-hint">{t('catalog_sub')}</span>
          </div>
        </div>
      </header>

      <div className="search-box">
        <Icon name="search" size={20} />
        <input className="input" type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="chips" role="group" aria-label={t('tab_products')}>
        {forms.map((v) => (
          <button key={v} className={`chip ${v ? formClass(v) : ''} ${form === v ? 'on' : ''}`} aria-pressed={form === v} onClick={() => setForm(v)}>
            {v && <span className="dot-c" aria-hidden="true" />}{v ? t(`f_${v}`) : t('all')}
          </button>
        ))}
      </div>

      {!needle && !form && goBigOrder && (
        <section className="promo">
          <b>{t('promo_title')}</b>
          <span>{t('promo_sub')}</span>
          <button className="promo-btn" onClick={goBigOrder}>{t('promo_btn')} <Icon name="arrowRight" size={16} stroke={2.2} /></button>
          <div className="promo-art f-sirop" aria-hidden="true"><FormArt form="sirop" /></div>
        </section>
      )}

      {!items.length ? (
        <div className="tg-card empty">
          <div className="empty-ic"><Icon name="search" size={32} /></div>
          <b>{t('nothing_found')}</b>
        </div>
      ) : (
        <div className="pgrid">
          {items.map((p) => (
            <article key={p.id} className={`pcard ${formClass(p.form)}`}>
              <button className="pimg-btn" onClick={() => setOpen(p)} aria-label={`${tx(p.name)} — ${t('details')}`}>
                <Thumb p={p} className="pimg" />
                {p.in_stock
                  ? (FORMS.includes(p.form) && p.form ? <span className="tag">{t(`f_${p.form}`)}</span> : null)
                  : <span className="tag out">{t('out_of_stock')}</span>}
              </button>
              <div className="pbody">
                <b className="pname">{tx(p.name)}</b>
                <span className="tg-hint">{tx(p.volume)}</span>
                {qty(p.id) ? (
                  <>
                    <span className="price" style={{ fontSize: 15, marginTop: 'auto', paddingTop: 6 }}>{money(p.retail_price)}<small>{t('sum')}</small></span>
                    <div className="pfoot" style={{ marginTop: 0, paddingTop: 6 }}><Stepper value={qty(p.id)} label={tx(p.name)} onChange={(v) => c.set('piece', p.id, v)} /></div>
                  </>

                ) : (
                  <div className="pfoot">
                    <span className="price">{money(p.retail_price)}<small>{t('sum')}</small></span>
                    <button className="add-fab" disabled={!p.in_stock} onClick={() => add(p)} aria-label={`${tx(p.name)} — ${t('add')}`}>
                      <Icon name="plus" size={20} stroke={2.4} />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {count > 0 && (
        <div className="main-btn">
          <button className="cart-bar" onClick={goCart}>
            <span className="cb-count">{count}</span>
            <span className="cb-text"><small>{t('your_cart')}</small><b className="price">{money(cartTotal)} <small style={{ color: 'inherit', opacity: .7 }}>{t('sum')}</small></b></span>
            <span className="cb-go">{t('tab_cart')} <Icon name="arrowRight" size={18} stroke={2.2} /></span>
          </button>
        </div>
      )}
      {open && <ProductSheet p={open} qty={qty(open.id)} onClose={() => setOpen(null)} onAdd={() => add(open)} onSet={(v) => c.set('piece', open.id, v)} />}
    </>
  );
}

function ProductSheet({ p, qty, onClose, onAdd, onSet }) {
  const { t, tx } = useT();
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="sheet-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={tx(p.name)}>
        <div className="grab" aria-hidden="true" />
        <Thumb p={p} className="pimg big" />
        <div className="row between gap12" style={{ alignItems: 'flex-start' }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.02em', lineHeight: 1.25 }}>{tx(p.name)}</h2>
          <button className="x" aria-label={t('close')} onClick={onClose}><Icon name="close" size={18} stroke={2.2} /></button>
        </div>
        <div className="meta">
          {FORMS.includes(p.form) && p.form && <span>{t(`f_${p.form}`)}</span>}
          {p.volume && <span>{tx(p.volume)}</span>}
          <span>{t('per_block', { n: p.pack_size })}</span>
        </div>
        {p.description && <p style={{ margin: 0, lineHeight: 1.55, color: 'var(--text-2)' }}>{tx(p.description)}</p>}
        <div className="buy">
          <span className="price" style={{ fontSize: 22 }}>{money(p.retail_price)}<small>{t('sum')}</small></span>
          {qty ? <Stepper value={qty} label={tx(p.name)} onChange={onSet} />
            : <Button disabled={!p.in_stock} onClick={onAdd}>{p.in_stock ? <><Icon name="plus" size={18} stroke={2.4} />{t('add')}</> : t('out_of_stock')}</Button>}
        </div>
        <div className="note"><Icon name="info" size={16} />{t('bfq_note')}</div>
      </div>
    </div>
  );
}
