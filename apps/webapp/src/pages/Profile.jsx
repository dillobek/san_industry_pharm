import React, { useEffect, useState } from 'react';
import { Button, Field, Input, Spinner, Textarea, money, phone as fmtPhone, toast, useAction, useFetch } from '@farm/shared';
import { api, tg } from '../api.js';
import { LANGS, useT } from '../i18n.js';
import { Stepper, Thumb, useProducts } from './Products.jsx';
import { blockUnitPrice } from './Cart.jsx';

const SUPPORT = 'https://t.me/San_industry_pharm';
const STATUS_TONE = { new: 'warn', confirmed: 'ok', picking: 'info', shipping: 'purple', delivered: 'mute', cancelled: 'bad' };
const PAY_TONE = { unpaid: 'bad', partial: 'warn', paid: 'ok' };
const openLink = (url) => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));

/** Telegram "Orqaga" tugmasi ichki sahifalarda */
function useBack(onBack) {
  useEffect(() => {
    if (!tg?.BackButton || !onBack) return undefined;
    tg.BackButton.show(); tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
}

export default function Profile({ user, c, initial, goCart }) {
  const { t, tx, lang, setLang } = useT();
  const [view, setView] = useState(initial || null);
  const prof = useFetch(() => api.get('/webapp/profile'));
  const back = view ? () => setView(null) : null;
  useBack(back);

  const changeLang = (l) => { setLang(l); api.patch('/webapp/profile', { lang: l }).catch(() => {}); };

  if (view === 'orders') return <Sub title={t('my_orders')} onBack={back}><MyOrders /></Sub>;
  if (view === 'bulk') return <Sub title={t('bulk')} onBack={back}><Bulk c={c} goCart={goCart} /></Sub>;
  if (view === 'agent') return <Sub title={t('become_agent')} onBack={back}><BecomeAgent user={user} app={prof.data?.agent_application} onSent={() => prof.reload()} /></Sub>;

  const app = prof.data?.agent_application;
  return (
    <>
      <div className="tg-card row gap12">
        <div className="avatar" aria-hidden="true">{(user.full_name || '?').trim().charAt(0).toUpperCase()}</div>
        <div className="col grow">
          <b style={{ fontSize: 17 }}>{tx(user.full_name) || '—'}</b>
          <span className="tg-hint">{fmtPhone(user.phone)} · {user.role === 'agent' ? t('role_agent') : user.role === 'customer' ? t('role_customer') : user.role_name}</span>
        </div>
      </div>

      <div className="tg-card tg-list menu">
        <MenuRow icon="📦" title={t('my_orders')} onClick={() => setView('orders')} />
        <MenuRow icon="🏭" title={t('bulk')} sub={t('bulk_sub')} onClick={() => setView('bulk')} />
        <MenuRow icon="🤝" title={t('become_agent')} onClick={() => setView('agent')}
          sub={user.role === 'agent' ? t('app_approved') : app?.status === 'pending' ? t('app_pending') : t('become_agent_sub')} />
      </div>

      <div className="tg-card col gap8">
        <span className="field-label">{t('language')}</span>
        <div className="seg" role="radiogroup" aria-label={t('language')}>
          {LANGS.map(([k, l]) => <button key={k} role="radio" aria-checked={lang === k} className={lang === k ? 'on' : ''} onClick={() => changeLang(k)}>{l}</button>)}
        </div>
      </div>

      <div className="tg-card tg-list menu">
        <MenuRow icon="💬" title={t('support')} sub="@San_industry_pharm" onClick={() => openLink(SUPPORT)} />
      </div>
    </>
  );
}

function MenuRow({ icon, title, sub, onClick }) {
  return (
    <button className="tg-row menu-row" onClick={onClick}>
      <span className="micon" aria-hidden="true">{icon}</span>
      <span className="col grow" style={{ textAlign: 'left' }}><b>{title}</b>{sub && <span className="tg-hint">{sub}</span>}</span>
      <span aria-hidden="true" className="tg-hint" style={{ fontSize: 18 }}>›</span>
    </button>
  );
}

function Sub({ title, onBack, children }) {
  return (
    <>
      <div className="row gap8"><button className="link" onClick={onBack} aria-label="←">←</button><h1 style={{ fontSize: 19, margin: 0 }}>{title}</h1></div>
      {children}
    </>
  );
}

function MyOrders() {
  const { t, tx } = useT();
  const list = useFetch(() => api.get('/shop/orders'));
  const [run] = useAction();
  if (list.loading || !list.data) return <Spinner />;
  if (!list.data.items.length) return <div className="tg-card tg-hint">{t('orders_empty')}</div>;
  return list.data.items.map((o) => (
    <div key={o.id} className="tg-card col gap8">
      <div className="row between"><b>{o.number}</b><span className={`badge badge-${STATUS_TONE[o.status] || 'mute'}`}>{t(`st_${o.status}`)}</span></div>
      <span className="tg-hint">{new Date(o.created_at).toLocaleDateString('ru-RU')} · {(o.items || []).map((i) => `${tx(i.name)} × ${i.blocks ? `${i.blocks} ${t('blocks')}` : `${i.units} ${t('pcs')}`}`).join(', ')}</span>
      <div className="row between"><span className={`badge badge-${PAY_TONE[o.payment_status]}`}>{t(`pay_${o.payment_status}`)}</span><b>{money(o.total)} {t('sum')}</b></div>
      {o.payment_status !== 'paid' && o.status !== 'cancelled' && ['click', 'payme'].includes(o.payment_method) && (
        <div className="row gap8">
          {['click', 'payme'].map((p) => <Button key={p} className="btn-sm" variant="ghost" onClick={() => run(async () => {
            const { url } = await api.get(`/shop/orders/${o.id}/pay?provider=${p}`); openLink(url);
          })}>{t('pay_with', { p: p === 'click' ? 'Click' : 'Payme' })}</Button>)}
        </div>
      )}
    </div>
  ));
}

/** Katta miqdorda xarid: blok narxlari va pog'onalar, ulgurji savat, maxsus narx so'rovi */
function Bulk({ c, goCart }) {
  const { t, tx } = useT();
  const products = useProducts();
  const [sel, setSel] = useState({});
  const [f, setF] = useState({ pharmacy_name: '', region: '', comment: '' });
  const [sent, setSent] = useState(false);
  const [run, busy] = useAction();
  if (products.loading || !products.data) return <Spinner />;

  const items = products.data.items;
  const chosen = items.filter((p) => sel[p.id] > 0);
  const estimate = chosen.reduce((s, p) => s + sel[p.id] * p.pack_size * blockUnitPrice(p, sel[p.id]), 0);
  const toCart = () => { for (const p of chosen) c.add('block', p.id, sel[p.id]); setSel({}); toast(t('added')); goCart(); };
  const ask = () => run(async () => {
    if (!chosen.length && !f.comment.trim()) throw new Error(t('bulk_need'));
    await api.post('/webapp/bulk-request', {
      pharmacy_name: f.pharmacy_name || undefined, region: f.region || undefined, comment: f.comment || undefined,
      items: chosen.map((p) => ({ product_id: p.id, blocks: sel[p.id] }))
    });
    setSent(true);
  });

  return (
    <>
      <div className="dark-card"><span>{t('bulk_intro')}</span></div>
      {items.map((p) => (
        <div key={p.id} className="tg-card col gap8">
          <div className="row gap12">
            <Thumb p={p} />
            <div className="col grow" style={{ minWidth: 0 }}>
              <b style={{ fontSize: 14 }}>{tx(p.name)}</b>
              <span className="tg-hint">{p.volume} · {t('per_block', { n: p.pack_size })}</span>
            </div>
            {sel[p.id] ? <Stepper value={sel[p.id]} label={tx(p.name)} onChange={(v) => setSel({ ...sel, [p.id]: Math.max(0, v) })} />
              : <Button className="btn-sm" variant="ghost" disabled={!p.in_stock} onClick={() => setSel({ ...sel, [p.id]: 1 })}>{t('add')}</Button>}
          </div>
          <div className="tiers">
            <span><span className="tg-hint">{t('from_blocks', { n: 1 })}</span><b>{money(p.wholesale_price)}</b></span>
            {(p.wholesale_tiers || []).map((tr) => (
              <span key={tr.min_blocks} className={sel[p.id] >= tr.min_blocks ? 'hit' : ''}><span className="tg-hint">{t('from_blocks', { n: tr.min_blocks })}</span><b>{money(tr.price)}</b></span>
            ))}
            <span className="tg-hint" style={{ alignSelf: 'end' }}>{t('price_piece')}</span>
          </div>
        </div>
      ))}

      {chosen.length > 0 && (
        <div className="tg-card col gap8">
          <div className="row between"><span>{t('estimate')}</span><b style={{ fontSize: 18 }}>{money(estimate)} {t('sum')}</b></div>
          <Button onClick={toCart}>{t('add_to_cart_wholesale')}</Button>
        </div>
      )}

      <div className="tg-card col gap12">
        <b>{t('ask_price')}</b>
        {sent ? <div className="alert alert-ok">{t('bulk_sent')}</div> : (
          <>
            <span className="tg-hint">{t('ask_price_hint')}</span>
            <Field label={t('pharmacy_name')}><Input value={f.pharmacy_name} onChange={(e) => setF({ ...f, pharmacy_name: e.target.value })} /></Field>
            <Field label={t('region')}><Input value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} /></Field>
            <Field label={t('comment')}><Textarea rows={3} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></Field>
            <Button variant="ghost" disabled={busy} onClick={ask}>{t('send')}</Button>
          </>
        )}
      </div>
    </>
  );
}

function BecomeAgent({ user, app, onSent }) {
  const { t } = useT();
  const [f, setF] = useState({ full_name: user.full_name || '', region: user.region || '', experience: '', comment: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  if (user.role === 'agent') return <div className="tg-card col gap8"><b>{t('app_approved')}</b><span className="tg-hint">{t('app_approved_hint')}</span></div>;
  if (app?.status === 'pending') return (
    <div className="tg-card col gap8" style={{ textAlign: 'center', padding: 24 }}>
      <div className="ok-ring" aria-hidden="true">⏳</div>
      <b>{t('app_pending')}</b><span className="tg-hint">{t('app_pending_hint')}</span>
    </div>
  );
  const submit = () => run(async () => {
    await api.post('/webapp/agent-application', { ...f, experience: f.experience || undefined, comment: f.comment || undefined });
    onSent();
  });
  return (
    <>
      <div className="dark-card">
        <span>{t('agent_intro')}</span>
        <ul className="benefits">{['agent_b1', 'agent_b2', 'agent_b3'].map((k) => <li key={k}>{t(k)}</li>)}</ul>
      </div>
      {app?.status === 'rejected' && <div className="alert alert-bad">{t('app_rejected')}</div>}
      <div className="tg-card col gap12">
        <Field label={t('full_name')}><Input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label={t('phone')}><Input value={fmtPhone(user.phone)} disabled /></Field>
        <Field label={t('region')}><Input value={f.region} onChange={set('region')} /></Field>
        <Field label={t('experience')}><Input value={f.experience} onChange={set('experience')} placeholder={t('experience_ph')} /></Field>
        <Field label={t('comment')}><Textarea rows={2} value={f.comment} onChange={set('comment')} /></Field>
      </div>
      <div className="main-btn"><Button disabled={busy || f.full_name.trim().length < 2 || f.region.trim().length < 2} onClick={submit}>{t('apply')}</Button></div>
    </>
  );
}
