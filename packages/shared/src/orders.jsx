import React, { useState } from 'react';
import { useAuth } from './auth.jsx';
import { CHANNEL, ORDER_STATUS, PAY_STATUS, dateTime, money, phone } from './format.js';
import { Button, Card, Field, Input, Modal, Select, Spinner, StatusBadge, Table, Tabs, useAction, useFetch } from './ui.jsx';

const NEXT = { new: ['confirmed', 'cancelled'], confirmed: ['picking', 'cancelled'], picking: ['shipping'], shipping: ['delivered'] };
const NEXT_LABEL = { confirmed: 'Tasdiqlash', picking: 'Omborga yuborish (yig\'ish)', shipping: 'Jo\'natildi', delivered: 'Yetkazildi', cancelled: 'Bekor qilish' };

/** ERP "Sotuv" va CRM "Dorixona buyurtmalari" uchun umumiy ko'rinish */
export function OrdersView({ api }) {
  const { can } = useAuth();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null);
  const [creating, setCreating] = useState(false);
  const list = useFetch(() => api.get(`/sales/orders?${new URLSearchParams({ ...(status && { status }), ...(q && { q }) })}`), [status, q]);
  const counts = list.data?.counts || {};
  const total = Object.values(counts).reduce((s, n) => s + n, 0);

  return (
    <>
      <div className="row between wrap gap8">
        <Tabs value={status} onChange={setStatus} tabs={[{ value: '', label: 'Barchasi', count: total }, ...Object.entries(ORDER_STATUS).map(([value, [label]]) => ({ value, label, count: counts[value] || 0 }))]} />
        <div className="row gap8">
          <Input placeholder="№, dorixona, telefon" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          {can('sales', 'edit') && <Button onClick={() => setCreating(true)}>+ Buyurtma</Button>}
        </div>
      </div>
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            {list.loading ? <Spinner /> : (
              <Table selected={sel} onRow={(r) => setSel(r.id)} rows={list.data.items} columns={[
                { key: 'number', title: '№', render: (r) => <div className="col"><b>{r.number}</b><span className="muted small">{dateTime(r.created_at)}</span></div> },
                { key: 'client', title: 'Mijoz', render: (r) => <div className="col"><b>{r.pharmacy_name || r.contact_name || phone(r.contact_phone)}</b><span className="muted small">{r.region || ''}</span></div> },
                { key: 'channel', title: 'Manba', render: (r) => CHANNEL[r.channel] },
                { key: 'agent_name', title: 'Agent', render: (r) => r.agent_name || '—' },
                { key: 'total', title: 'Summa', align: 'right', render: (r) => <b>{money(r.total)}</b> },
                { key: 'payment_status', title: 'To\'lov', render: (r) => <StatusBadge map={PAY_STATUS} value={r.payment_status} /> },
                { key: 'status', title: 'Holat', render: (r) => <StatusBadge map={ORDER_STATUS} value={r.status} /> }
              ]} />
            )}
          </Card>
        </div>
        <div className="side-col">{sel && <OrderDetail api={api} id={sel} onChange={list.reload} />}</div>
      </div>
      {creating && <OrderForm api={api} onClose={() => setCreating(false)} onDone={(o) => { setCreating(false); list.reload(); setSel(o.id); }} />}
    </>
  );
}

function OrderDetail({ api, id, onChange }) {
  const { can } = useAuth();
  const { data: o, loading, reload } = useFetch(() => api.get(`/sales/orders/${id}`), [id]);
  const [run, busy] = useAction();
  const [pay, setPay] = useState(false);
  if (loading || !o) return <Card><Spinner /></Card>;
  const done = () => { reload(); onChange(); };
  const edit = can('sales', 'edit');
  return (
    <Card title={`Buyurtma ${o.number}`}>
      <div className="col gap12">
        <div className="row between"><div className="col"><b>{o.pharmacy_name || o.contact_name}</b><span className="muted small">{CHANNEL[o.channel]} · {o.agent_name || 'agentsiz'}</span></div><StatusBadge map={ORDER_STATUS} value={o.status} /></div>
        {o.items.map((i) => (
          <div key={i.id} className="row between small"><div className="col"><b>{i.name}</b><span className="muted">{i.blocks ? `${i.blocks} blok × ${i.pack_size}` : `${i.units} dona`} · {money(i.unit_price)}</span></div><b>{money(i.line_total)}</b></div>
        ))}
        <div className="col gap4 small" style={{ borderTop: '1px dashed var(--line)', paddingTop: 10 }}>
          <div className="row between"><span className="muted">Yetkazish</span><b>{money(o.delivery_fee)}</b></div>
          <div className="row between" style={{ fontSize: 16 }}><b>Jami</b><b>{money(o.total)} so'm</b></div>
          <div className="row between"><span className="muted">To'langan</span><b>{money(o.paid_amount)}</b></div>
        </div>
        {o.address && <p className="small" style={{ margin: 0 }}>Manzil: {o.address}</p>}
        {o.comment && <p className="small muted" style={{ margin: 0 }}>{o.comment}</p>}
        {edit && (NEXT[o.status] || []).length > 0 && (
          <div className="form-grid">
            {NEXT[o.status].map((s) => (
              <Button key={s} variant={s === 'cancelled' ? 'danger' : 'primary'} disabled={busy}
                onClick={() => run(() => api.post(`/sales/orders/${id}/status`, { status: s }), 'Holat yangilandi').then(done)}>{NEXT_LABEL[s]}</Button>
            ))}
          </div>
        )}
        {edit && (
          <div className="form-grid">
            <Button variant="ghost" disabled={busy} onClick={() => run(() => api.post(`/sales/orders/${id}/invoice`), 'Hisob-faktura tayyor').then(done)}>{o.invoice_number ? `Faktura ${o.invoice_number}` : 'Hisob-faktura'}</Button>
            {o.payment_status !== 'paid' && o.status !== 'cancelled' && <Button variant="ghost" onClick={() => setPay(true)}>To'lov kiritish</Button>}
          </div>
        )}
        <div className="col gap4 small">
          {o.events.map((e) => <span key={e.id}><b>{ORDER_STATUS[e.status]?.[0] || e.status}</b> · {e.full_name || 'tizim'} · {dateTime(e.created_at)}</span>)}
          {o.payments.map((p) => <span key={p.id} className="c-ok">To'lov {p.provider}: <b>{money(p.amount)}</b> · {dateTime(p.created_at)}</span>)}
        </div>
      </div>
      {pay && <PayModal api={api} order={o} onClose={() => setPay(false)} onDone={() => { setPay(false); done(); }} />}
    </Card>
  );
}

function PayModal({ api, order, onClose, onDone }) {
  const [amount, setAmount] = useState(Number(order.total) - Number(order.paid_amount));
  const [provider, setProvider] = useState('bank');
  const [run, busy] = useAction();
  return (
    <Modal title="To'lov kiritish" onClose={onClose}
      footer={<Button disabled={busy} onClick={() => run(async () => { await api.post(`/sales/orders/${order.id}/payments`, { provider, amount: Number(amount) }); onDone(); }, 'To\'lov saqlandi')}>Saqlash</Button>}>
      <Field label="Usul"><Select value={provider} onChange={(e) => setProvider(e.target.value)} options={[{ value: 'bank', label: 'Bank o\'tkazmasi' }, { value: 'cash', label: 'Naqd' }, { value: 'card', label: 'Karta' }]} /></Field>
      <Field label="Summa"><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
    </Modal>
  );
}

export function OrderForm({ api, onClose, onDone, convertLeadId }) {
  const products = useFetch(() => api.get('/public/products'));
  const pharmacies = useFetch(() => api.get('/crm/pharmacies').catch(() => ({ items: [] })));
  const [f, setF] = useState({ pharmacy_id: '', new_pharmacy: '', mode: 'block', payment_method: 'credit', address: '', comment: '', items: [{ product_id: '', qty: 1 }] });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    const body = {
      mode: f.mode, payment_method: f.payment_method, address: f.address || undefined, comment: f.comment || undefined,
      items: f.items.filter((i) => i.product_id).map((i) => ({ product_id: Number(i.product_id), qty: Number(i.qty) })),
      ...(f.pharmacy_id ? { pharmacy_id: Number(f.pharmacy_id) } : {})
    };
    const o = convertLeadId
      ? await api.post(`/crm/leads/${convertLeadId}/convert`, { ...body, ...(!f.pharmacy_id && f.new_pharmacy ? { pharmacy: { name: f.new_pharmacy } } : {}) })
      : await api.post('/sales/orders', body);
    onDone(o);
  }, 'Buyurtma yaratildi');
  return (
    <Modal wide title={convertLeadId ? 'Lidni buyurtmaga aylantirish' : 'Yangi buyurtma'} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>Bekor</Button><Button disabled={busy} onClick={save}>Saqlash</Button></>}>
      <div className="form-grid">
        <Field label="Dorixona"><Select value={f.pharmacy_id} onChange={set('pharmacy_id')} options={[{ value: '', label: convertLeadId ? 'Yangi dorixona' : 'Tanlanmagan' }, ...(pharmacies.data?.items || []).map((p) => ({ value: p.id, label: p.name }))]} /></Field>
        {convertLeadId && !f.pharmacy_id && <Field label="Yangi dorixona nomi"><Input value={f.new_pharmacy} onChange={set('new_pharmacy')} /></Field>}
        <Field label="Xarid turi"><Select value={f.mode} onChange={set('mode')} options={[{ value: 'block', label: 'Ulgurji (blok)' }, { value: 'piece', label: 'Donalab' }]} /></Field>
        <Field label="To'lov"><Select value={f.payment_method} onChange={set('payment_method')} options={[{ value: 'credit', label: 'Nasiya' }, { value: 'bank', label: 'Bank' }, { value: 'cash', label: 'Naqd' }, { value: 'click', label: 'Click' }, { value: 'payme', label: 'Payme' }]} /></Field>
      </div>
      {f.items.map((it, i) => (
        <div key={i} className="row gap8">
          <div className="grow"><Select value={it.product_id} onChange={(e) => { const items = [...f.items]; items[i] = { ...it, product_id: e.target.value }; setF({ ...f, items }); }}
            options={[{ value: '', label: 'Mahsulot' }, ...(products.data?.items || []).map((p) => ({ value: p.id, label: `${p.name} ${p.volume || ''}` }))]} /></div>
          <div style={{ width: 120 }}><Input type="number" min={1} aria-label={f.mode === 'block' ? 'Blok' : 'Dona'} value={it.qty} onChange={(e) => { const items = [...f.items]; items[i] = { ...it, qty: e.target.value }; setF({ ...f, items }); }} /></div>
          <span className="small muted" style={{ width: 40 }}>{f.mode === 'block' ? 'blok' : 'dona'}</span>
        </div>
      ))}
      <div><Button variant="ghost" className="btn-sm" onClick={() => setF({ ...f, items: [...f.items, { product_id: '', qty: 1 }] })}>+ Mahsulot</Button></div>
      <div className="form-grid">
        <Field label="Manzil"><Input value={f.address} onChange={set('address')} /></Field>
        <Field label="Izoh"><Input value={f.comment} onChange={set('comment')} /></Field>
      </div>
    </Modal>
  );
}
