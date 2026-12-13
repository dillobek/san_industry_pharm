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
      <button aria-label={`${label} −`} onClick={() => onChange(value - 1)}><Icon name="minus" size={16} stroke={2.2} /></button>
      <span aria-live="polite">{value}</span>
      <button aria-label={`${label} +`} onClick={() => onChange(value + 1)}><Icon name="plus" size={16} stroke={2.2} /></button>
    </div>
  );
}

function SkeletonGrid() {
  return (
    <>
      <div className="skel" style={{ height: 41, width: '45%', margin: '4px 4px 10px' }} />
      <div className="skel" style={{ height: 36, marginBottom: 60 }} />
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
      <h1 className="ios-title">{t('catalog')}</h1>

      <label className="search-box">
        <Icon name="search" size={17} stroke={2.4} />
        <input type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>

      <div className="chips" role="group" aria-label={t('tab_products')}>
        {forms.map((v) => (
          <button key={v} className={`chip ${form === v ? 'on' : ''}`} aria-pressed={form === v} onClick={() => setForm(v)}>
            {v ? t(`f_${v}`) : t('all')}
          </button>
        ))}
      </div>

      {!needle && !form && goBigOrder && (
        <button className="ios-row ios-group promo-row" onClick={goBigOrder}>
          <span className="ios-icon lg bg-amber" aria-hidden="true"><Icon name="box" size={22} stroke={2.1} /></span>
          <span className="ios-body">
            <span className="ios-label"><b>{t('promo_title')}</b><span>{t('promo_btn')}</span></span>
            <Icon name="chevron" size={16} stroke={2.4} className="ios-chev" />
          </span>
        </button>
      )}

      <h2 className="ios-head" style={{ marginTop: 24 }}>{t('tab_products')} · {items.length}</h2>
      {!items.length ? (
        <div className="tg-card empty">
          <div className="empty-ic"><Icon name="search" size={32} /></div>
          <b>{t('nothing_found')}</b>
        </div>
      ) : (
        <div className="pgrid">
          {items.map((p) => (
            <article key={p.id} className={`pcard ${formClass(p.form)}${p.in_stock ? '' : ' out'}`}>
              <button className="pimg-btn" onClick={() => setOpen(p)} aria-label={`${tx(p.name)} — ${t('details')}`}>
                <Thumb p={p} className="pimg" />
                {!p.in_stock && <span className="tag">{t('out_of_stock')}</span>}
              </button>
              <div className="pbody">
                <b className="pname">{tx(p.name)}</b>
                <span className="tg-hint">{tx(p.volume)}</span>
                {qty(p.id) ? (
                  <>
                    <span className="price" style={{ marginTop: 'auto', paddingTop: 6 }}>{money(p.retail_price)}<small>{t('sum')}</small></span>
                    <div style={{ paddingTop: 8 }}><Stepper value={qty(p.id)} label={tx(p.name)} onChange={(v) => c.set('piece', p.id, v)} /></div>
                  </>

                ) : (
                  <div className="pfoot">
                    <span className="price">{money(p.retail_price)}<small>{t('sum')}</small></span>
                    <button className="add-fab" disabled={!p.in_stock} onClick={() => add(p)} aria-label={`${tx(p.name)} — ${t('add')}`}>
                      <Icon name="plus" size={16} stroke={2.6} />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {count > 0 && (
        <div className="main-btn clear">
          <button className="cart-bar" onClick={goCart}>
            <span className="cb-text"><small>{t('in_cart', { n: count })}</small><b>{money(cartTotal)} {t('sum')}</b></span>
            <span className="cb-go">{t('go_cart_btn')}</span>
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
        <div className="row between gap12" style={{ alignItems: 'center', marginTop: 4 }}>
          <h2>{tx(p.name)}</h2>
          <button className="x" aria-label={t('close')} onClick={onClose}><Icon name="close" size={14} stroke={2.6} /></button>
        </div>
        <Thumb p={p} className="pimg big" />
        <div className="ios-group">
          {FORMS.includes(p.form) && p.form && <div className="ios-row plain"><span className="ios-label">{t('form')}</span><span className="ios-value">{t(`f_${p.form}`)}</span></div>}
          {p.volume && <div className="ios-row plain"><span className="ios-label">{t('volume')}</span><span className="ios-value">{tx(p.volume)}</span></div>}
          <div className="ios-row plain"><span className="ios-label">{t('in_block')}</span><span className="ios-value">{t('n_pcs', { n: p.pack_size })}</span></div>
        </div>
        {p.description && <p>{tx(p.description)}</p>}
        <span className="note">{t('bfq_note')}</span>
        <div className="buy">
          <span className="col"><span className="tg-hint">{t('price_label')}</span><b className="price" style={{ fontSize: 22, fontWeight: 700 }}>{money(p.retail_price)} {t('sum')}</b></span>
          {qty ? <Stepper value={qty} label={tx(p.name)} onChange={onSet} />
            : <Button disabled={!p.in_stock} onClick={onAdd}>{p.in_stock ? t('add_to_cart') : t('out_of_stock')}</Button>}
        </div>
      </div>
    </div>
  );
}
