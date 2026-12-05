import React, { useState } from 'react';
import { Badge, Button, Field, Input, Select, Spinner, money, mln, toast, useAction, useFetch } from '@farm/shared';
import { api } from '../api.js';

const TYPE = { stock_in: ['Ombordan oldim', '+'], stock_return: ['Omborga qaytardim', '−'], sale: ['Sotdim', '→'], collect: ["To'lov oldim", '+'], handover: ['Kassaga topshirdim', '↑'], adjust: ['Tuzatish', '±'] };

export default function Agent({ user }) {
  const [tab, setTab] = useState('home');
  const me = useFetch(() => api.get('/agent/me'));
  const reload = () => me.reload();
  return (
    <>
      <div className="seg" role="group" aria-label="Agent bo'limi">
        {[['home', 'Bosh'], ['sale', 'Sotuv'], ['collect', "To'lov"], ['stock', 'Tovar']].map(([k, l]) =>
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {me.loading || !me.data ? <Spinner /> : (
        <>
          {tab === 'home' && <Home data={me.data} user={user} onChange={reload} />}
          {tab === 'sale' && <Sale stock={me.data.stock} onDone={() => { reload(); setTab('home'); }} />}
          {tab === 'collect' && <Collect onDone={() => { reload(); setTab('home'); }} />}
          {tab === 'stock' && <Stock stock={me.data.stock} onDone={reload} />}
        </>
      )}
    </>
  );
}

function Home({ data, user, onChange }) {
  const s = data.summary;
  const [amount, setAmount] = useState('');
  const [run, busy] = useAction();
  return (
    <>
      <div className="dark-card">
        <span className="tg-hint" style={{ fontWeight: 700 }}>{user.full_name} · balansim (korxona oldida)</span>
        <b style={{ fontSize: 26 }}>{money(s.balance)} so'm</b>
        <div className="mini">
          <div><span className="tg-hint">Qo'limdagi tovar</span><b>{mln(s.stock_value)}</b></div>
          <div><span className="tg-hint">Mijozlar qarzi</span><b style={{ color: 'var(--amber)' }}>{mln(s.clients_debt)}</b></div>
          <div><span className="tg-hint">Qo'limdagi naqd</span><b>{mln(s.cash_in_hand)}</b></div>
        </div>
      </div>
      {Number(s.cash_in_hand) > 0 && (
        <div className="tg-card col gap8">
          <b>Kassaga topshirish</b>
          <div className="row gap8">
            <Input type="number" inputMode="numeric" placeholder={money(s.cash_in_hand)} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Button className="btn-sm" disabled={busy || !amount} onClick={() => run(async () => { await api.post('/agent/handover', { amount: Number(amount) }); setAmount(''); onChange(); }, 'Kassir tasdig\'iga yuborildi')}>Yuborish</Button>
          </div>
        </div>
      )}
      <div className="tg-card tg-list">
        <b style={{ display: 'block', paddingBottom: 6 }}>Oldi-berdi tarixi</b>
        {data.recent.map((r) => (
          <div key={r.id} className="tg-row">
            <span className="avatar">{TYPE[r.type][1]}</span>
            <div className="col grow"><b style={{ fontSize: 14 }}>{TYPE[r.type][0]}{r.pharmacy_name ? ` · ${r.pharmacy_name}` : ''}</b>
              <span className="tg-hint">{new Date(r.created_at).toLocaleString('ru-RU')} {r.status === 'pending' && <Badge tone="warn">tasdiq kutilmoqda</Badge>}{r.status === 'rejected' && <Badge tone="bad">rad etildi</Badge>}</span></div>
            <b>{money(r.amount)}</b>
          </div>
        ))}
      </div>
    </>
  );
}

function usePharmacies() { return useFetch(() => api.get('/agent/pharmacies')); }

function Sale({ stock, onDone }) {
  const ph = usePharmacies();
  const [pharmacy, setPharmacy] = useState('');
  const [qty, setQty] = useState({});
  const [paid, setPaid] = useState('');
  const [due, setDue] = useState(30);
  const [run, busy] = useAction();
  if (ph.loading) return <Spinner />;
  const items = stock.filter((s) => qty[s.product_id] > 0).map((s) => ({ product_id: s.product_id, qty: qty[s.product_id] }));
  return (
    <>
      <div className="tg-card col gap12">
        <Field label="Dorixona"><Select value={pharmacy} onChange={(e) => setPharmacy(e.target.value)}
          options={[{ value: '', label: 'Tanlang' }, ...ph.data.items.map((p) => ({ value: p.id, label: `${p.name} · qarz ${mln(p.debt)}` }))]} /></Field>
      </div>
      <div className="tg-card tg-list">
        {stock.length === 0 && <span className="tg-hint">Qo'lingizda tovar yo'q — "Tovar" bo'limidan so'rang.</span>}
        {stock.map((s) => (
          <div key={s.product_id} className="tg-row">
            <div className="col grow"><b style={{ fontSize: 14 }}>{s.name}</b><span className="tg-hint">qo'limda {Math.floor(s.units / s.pack_size)} blok ({s.units} dona)</span></div>
            <div className="stepper"><button aria-label="Kamaytirish" onClick={() => setQty({ ...qty, [s.product_id]: Math.max(0, (qty[s.product_id] || 0) - 1) })}>−</button>
              <span>{qty[s.product_id] || 0}</span>
              <button aria-label="Ko'paytirish" onClick={() => setQty({ ...qty, [s.product_id]: Math.min(Math.floor(s.units / s.pack_size), (qty[s.product_id] || 0) + 1) })}>+</button></div>
          </div>
        ))}
      </div>
      <div className="tg-card col gap12">
        <div className="form-grid">
          <Field label="Hozir olingan to'lov"><Input type="number" inputMode="numeric" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
          <Field label="Nasiya muddati (kun)"><Input type="number" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        </div>
      </div>
      <div className="main-btn"><Button disabled={busy || !pharmacy || !items.length} onClick={() => run(async () => {
        await api.post('/agent/sales', { pharmacy_id: Number(pharmacy), items, paid_now: Number(paid || 0), due_days: Number(due), payment_method: 'credit' });
        onDone();
      }, 'Sotuv saqlandi, faktura yaratildi')}>Sotuvni saqlash</Button></div>
    </>
  );
}

function Collect({ onDone }) {
  const ph = usePharmacies();
  const [pharmacy, setPharmacy] = useState('');
  const [amount, setAmount] = useState('');
  const [provider, setProvider] = useState('cash');
  const [run, busy] = useAction();
  if (ph.loading) return <Spinner />;
  const sel = ph.data.items.find((p) => String(p.id) === pharmacy);
  return (
    <>
      <div className="tg-card col gap12">
        <Field label="Dorixona"><Select value={pharmacy} onChange={(e) => setPharmacy(e.target.value)}
          options={[{ value: '', label: 'Tanlang' }, ...ph.data.items.filter((p) => Number(p.debt) > 0).map((p) => ({ value: p.id, label: `${p.name} · ${money(p.debt)}` }))]} /></Field>
        {sel && <div className="row between"><span className="tg-hint">Umumiy qarz</span><b className="c-bad">{money(sel.debt)} so'm</b></div>}
        <Field label="Qabul qilingan summa"><Input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="chips">{[['cash', 'Naqd'], ['bank', "O'tkazma"], ['card', 'Karta']].map(([v, l]) =>
          <button key={v} className={provider === v ? 'chip on' : 'chip'} style={{ border: '1px solid var(--line)' }} onClick={() => setProvider(v)}>{l}</button>)}</div>
        <p className="tg-hint" style={{ margin: 0 }}>To'lov eng eski fakturalardan boshlab yopiladi.</p>
      </div>
      <div className="main-btn"><Button disabled={busy || !pharmacy || !amount} onClick={() => run(async () => {
        await api.post('/agent/collect', { pharmacy_id: Number(pharmacy), amount: Number(amount), provider }); onDone();
      }, 'To\'lov qabul qilindi')}>Tasdiqlash · {money(amount || 0)} so'm</Button></div>
    </>
  );
}

function Stock({ stock, onDone }) {
  const products = useFetch(() => api.get('/public/products'));
  const [req, setReq] = useState({});
  const [run, busy] = useAction();
  if (products.loading) return <Spinner />;
  const items = Object.entries(req).filter(([, b]) => b > 0).map(([id, blocks]) => ({ product_id: Number(id), blocks }));
  return (
    <>
      <div className="tg-card tg-list">
        <b style={{ display: 'block', paddingBottom: 6 }}>Qo'limdagi tovar</b>
        {stock.map((s) => <div key={s.product_id} className="tg-row"><span className="grow">{s.name}</span><b>{s.units} dona</b><span className="tg-hint">{money(s.value)}</span></div>)}
        {!stock.length && <span className="tg-hint">Bo'sh</span>}
      </div>
      <div className="tg-card tg-list">
        <b style={{ display: 'block', paddingBottom: 6 }}>Ombordan so'rash (blok)</b>
        {products.data.items.map((p) => (
          <div key={p.id} className="tg-row">
            <span className="grow">{p.name} <span className="tg-hint">· {p.pack_size} dona/blok</span></span>
            <div className="stepper"><button aria-label="Kamaytirish" onClick={() => setReq({ ...req, [p.id]: Math.max(0, (req[p.id] || 0) - 1) })}>−</button>
              <span>{req[p.id] || 0}</span><button aria-label="Ko'paytirish" onClick={() => setReq({ ...req, [p.id]: (req[p.id] || 0) + 1 })}>+</button></div>
          </div>
        ))}
      </div>
      <div className="main-btn"><Button disabled={busy || !items.length} onClick={() => run(async () => {
        await api.post('/agent/stock-request', { items }); setReq({}); toast('So\'rov admin tasdig\'iga yuborildi'); onDone();
      })}>So'rov yuborish</Button></div>
    </>
  );
}
