import React, { useMemo, useState } from 'react';
import { Badge, Button, Field, Input, ORDER_STATUS, PAY_STATUS, Spinner, StatusBadge, Textarea, money, toast, useAction, useFetch } from '@farm/shared';
import { api, tg } from '../api.js';

const FORMS = [['', 'Barchasi'], ['sirop', 'Sirop'], ['tomchi', 'Tomchi'], ['sprey', 'Sprey'], ['kapsula', 'Kapsula']];

export default function Shop({ user }) {
  const [view, setView] = useState('catalog');
  const [mode, setMode] = useState('piece');
  const [cart, setCart] = useState({});
  const products = useFetch(() => api.get('/public/products'));

  const lines = useMemo(() => (products.data?.items || []).filter((p) => cart[p.id] > 0).map((p) => {
    const q = cart[p.id];
    if (mode === 'block') {
      let price = Number(p.wholesale_price);
      for (const t of p.wholesale_tiers || []) if (q >= t.min_blocks && t.price < price) price = Number(t.price);
      return { p, q, total: q * p.pack_size * price, label: `${q} blok × ${p.pack_size}` };
    }
    return { p, q, total: q * Number(p.retail_price), label: `${q} dona` };
  }), [products.data, cart, mode]);
  const total = lines.reduce((s, l) => s + l.total, 0);
  const count = lines.reduce((s, l) => s + l.q, 0);

  if (view === 'checkout') return <Checkout mode={mode} lines={lines} total={total} user={user} onBack={() => setView('catalog')} onDone={() => { setCart({}); setView('orders'); }} />;

  return (
    <>
      <div className="seg" role="group" aria-label="Bo'lim">
        <button className={view === 'catalog' ? 'on' : ''} onClick={() => setView('catalog')}>Katalog</button>
        <button className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>Buyurtmalarim</button>
      </div>
      {view === 'orders' ? <MyOrders /> : (
        <Catalog products={products} mode={mode} setMode={(m) => { setMode(m); setCart({}); }} cart={cart} setCart={setCart} />
      )}
      {view === 'catalog' && (
        <div className="main-btn">
          <Button disabled={!count} onClick={() => setView('checkout')}>{count ? `Savat · ${count} ${mode === 'block' ? 'blok' : 'dona'} · ${money(total)} so'm` : 'Mahsulot tanlang'}</Button>
        </div>
      )}
    </>
  );
}

function Catalog({ products, mode, setMode, cart, setCart }) {
  const [form, setForm] = useState('');
  if (products.loading) return <Spinner />;
  const items = products.data.items.filter((p) => !form || p.form === form);
  const set = (id, v) => setCart({ ...cart, [id]: Math.max(0, v) });
  return (
    <>
      <div className="seg" role="group" aria-label="Xarid turi">
        <button className={mode === 'piece' ? 'on' : ''} onClick={() => setMode('piece')}>Donalab</button>
        <button className={mode === 'block' ? 'on' : ''} onClick={() => setMode('block')}>Ulgurji (blok)</button>
      </div>
      <div className="chips">{FORMS.map(([v, l]) => <button key={v} className={form === v ? 'chip on' : 'chip'} onClick={() => setForm(v)}>{l}</button>)}</div>
      <div className="tg-card tg-list">
        {items.map((p) => (
          <div key={p.id} className="tg-row">
            {p.image_url ? <img src={p.image_url} alt="" className="thumb" style={{ objectFit: 'cover' }} /> : <div className="thumb" />}
            <div className="col grow">
              <b style={{ fontSize: 14 }}>{p.name}</b>
              <span className="tg-hint">{p.volume}{mode === 'block' ? ` · blokda ${p.pack_size} dona` : ''}{!p.in_stock && ' · tugagan'}</span>
              <b>{mode === 'block' ? `${money(p.wholesale_price * p.pack_size)} so'm / blok` : `${money(p.retail_price)} so'm`}</b>
            </div>
            {!cart[p.id]
              ? <Button className="btn-sm" variant="ghost" disabled={!p.in_stock} onClick={() => set(p.id, 1)}>Qo'shish</Button>
              : <div className="stepper"><button aria-label="Kamaytirish" onClick={() => set(p.id, cart[p.id] - 1)}>−</button><span>{cart[p.id]}</span><button aria-label="Ko'paytirish" onClick={() => set(p.id, cart[p.id] + 1)}>+</button></div>}
          </div>
        ))}
      </div>
    </>
  );
}

function Checkout({ mode, lines, total, user, onBack, onDone }) {
  const [f, setF] = useState({ contact_name: user.full_name || '', address: '', comment: '', payment_method: 'click' });
  const [run, busy] = useAction();
  const submit = () => run(async () => {
    const r = await api.post('/shop/orders', {
      mode, channel: 'telegram', ...f,
      items: lines.map((l) => ({ product_id: l.p.id, qty: l.q }))
    });
    if (r.pay_url) {
      if (tg?.openLink) tg.openLink(r.pay_url); else window.open(r.pay_url, '_blank');
    }
    toast(`Buyurtma ${r.order.number} qabul qilindi`);
    onDone();
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <button className="link" onClick={onBack}>← Katalogga qaytish</button>
      <h1 style={{ fontSize: 18 }}>Buyurtmani rasmiylashtirish</h1>
      <div className="tg-card tg-list">
        {lines.map((l) => <div key={l.p.id} className="tg-row"><div className="col grow"><b>{l.p.name}</b><span className="tg-hint">{l.label}</span></div><b>{money(l.total)}</b></div>)}
      </div>
      <div className="tg-card col gap12">
        <Field label="Ism / dorixona nomi"><Input value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label="Manzil"><Input value={f.address} onChange={set('address')} placeholder="Ko'cha, uy, mo'ljal" /></Field>
        <Field label="Izoh"><Textarea rows={2} value={f.comment} onChange={set('comment')} /></Field>
        <div className="chips" role="group" aria-label="To'lov">
          {[['click', 'Click'], ['payme', 'Payme'], ['cash', 'Naqd'], ['bank', 'Bank o\'tkazmasi']].map(([v, l]) =>
            <button key={v} className={f.payment_method === v ? 'chip on' : 'chip'} style={{ border: '1px solid var(--line)' }} onClick={() => setF({ ...f, payment_method: v })}>{l}</button>)}
        </div>
        <p className="tg-hint" style={{ margin: 0 }}>Yetkazish narxi buyurtma tasdiqlanganda qo'shiladi (ulgurji 10 blokdan — bepul).</p>
      </div>
      <div className="main-btn"><Button disabled={busy} onClick={submit}>{['click', 'payme'].includes(f.payment_method) ? 'To\'lash' : 'Buyurtma berish'} · {money(total)} so'm</Button></div>
    </>
  );
}

function MyOrders() {
  const list = useFetch(() => api.get('/shop/orders'));
  const [run] = useAction();
  if (list.loading) return <Spinner />;
  if (!list.data.items.length) return <div className="tg-card tg-hint">Hali buyurtma yo'q.</div>;
  return list.data.items.map((o) => (
    <div key={o.id} className="tg-card col gap8">
      <div className="row between"><b>{o.number}</b><StatusBadge map={ORDER_STATUS} value={o.status} /></div>
      <span className="tg-hint">{(o.items || []).map((i) => `${i.name} × ${i.blocks ? `${i.blocks} blok` : i.units}`).join(', ')}</span>
      <div className="row between"><StatusBadge map={PAY_STATUS} value={o.payment_status} /><b>{money(o.total)} so'm</b></div>
      {o.payment_status !== 'paid' && o.status !== 'cancelled' && (
        <div className="row gap8">
          {['click', 'payme'].map((p) => <Button key={p} className="btn-sm" variant="ghost" onClick={() => run(async () => {
            const { url } = await api.get(`/shop/orders/${o.id}/pay?provider=${p}`);
            if (tg?.openLink) tg.openLink(url); else window.open(url, '_blank');
          })}>{p === 'click' ? 'Click' : 'Payme'} orqali to'lash</Button>)}
        </div>
      )}
      {o.mode === 'block' && <Badge tone="info">Ulgurji</Badge>}
    </div>
  ));
}
