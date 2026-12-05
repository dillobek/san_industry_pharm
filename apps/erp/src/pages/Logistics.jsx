import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, date, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const TRIP = { planned: ['Rejada', 'mute'], loading: ['Yuklanmoqda', 'info'], on_road: ["Yo'lda", 'purple'], done: ['Yakunlandi', 'ok'] };
const STOP = { pending: ['Kutilmoqda', 'mute'], arrived: ['Yetib keldi', 'warn'], delivered: ['Topshirildi', 'ok'], failed: ['Topshirilmadi', 'bad'] };

export default function Logistics() {
  const { can } = useAuth();
  const trips = useFetch(() => api.get('/logistics/trips'));
  const [sel, setSel] = useState(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title="Logistika" subtitle="Reyslar, marshrut nuqtalari va yetkazish holati" actions={can('logistics', 'edit') && <Button onClick={() => setOpen(true)}>+ Reys</Button>} />
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            {trips.loading ? <Spinner /> : <Table selected={sel} onRow={(r) => setSel(r.id)} rows={trips.data.items} columns={[
              { key: 'code', title: 'Reys', render: (r) => <div className="col"><b>{r.code}</b><span className="muted small">{date(r.trip_date)}</span></div> },
              { key: 'driver', title: 'Haydovchi · mashina', render: (r) => <div className="col"><b>{r.driver_name || '—'}</b><span className="muted small">{r.vehicle || ''}</span></div> },
              { key: 'route_name', title: 'Yo\'nalish' },
              { key: 'stops', title: 'Nuqtalar', render: (r) => `${r.delivered} / ${r.stops}` },
              { key: 'cargo_value', title: 'Yuk qiymati', align: 'right', render: (r) => money(r.cargo_value) },
              { key: 'status', title: 'Holat', render: (r) => <Badge tone={TRIP[r.status][1]}>{TRIP[r.status][0]}</Badge> }
            ]} />}
          </Card>
        </div>
        <div className="side-col">{sel && <TripDetail id={sel} onChange={trips.reload} />}</div>
      </div>
      {open && <CreateTrip onClose={() => setOpen(false)} onDone={() => { setOpen(false); trips.reload(); }} />}
    </>
  );
}

function TripDetail({ id, onChange }) {
  const { can } = useAuth();
  const { data: t, loading, reload } = useFetch(() => api.get(`/logistics/trips/${id}`), [id]);
  const [run, busy] = useAction();
  if (loading || !t) return <Card><Spinner /></Card>;
  const done = () => { reload(); onChange(); };
  const edit = can('logistics', 'edit');
  const next = { planned: 'loading', loading: 'on_road', on_road: 'done' }[t.status];
  return (
    <Card title={`${t.code} · nuqtalar`}>
      <div className="col gap12">
        {t.stops.map((s) => (
          <div key={s.id} className="row gap8" style={{ alignItems: 'flex-start' }}>
            <span className="avatar">{s.seq}</span>
            <div className="col grow"><b>{s.client}</b><span className="muted small">{s.number} · {money(s.total)} · {s.address || ''}</span><span><Badge tone={STOP[s.status][1]}>{STOP[s.status][0]}</Badge></span></div>
            {edit && t.status === 'on_road' && s.status !== 'delivered' && (
              <div className="col gap4">
                <Button className="btn-sm" disabled={busy} onClick={() => run(() => api.post(`/logistics/stops/${s.id}`, { status: 'delivered' }), 'Topshirildi').then(done)}>Topshirildi</Button>
                <Button className="btn-sm" variant="danger" disabled={busy} onClick={() => run(() => api.post(`/logistics/stops/${s.id}`, { status: 'failed' })).then(done)}>Bo'lmadi</Button>
              </div>
            )}
          </div>
        ))}
        {edit && next && <Button disabled={busy} onClick={() => run(() => api.post(`/logistics/trips/${id}/status`, { status: next }), 'Holat yangilandi').then(done)}>{TRIP[next][0]} →</Button>}
      </div>
    </Card>
  );
}

function CreateTrip({ onClose, onDone }) {
  const ready = useFetch(() => api.get('/logistics/ready-orders'));
  const drivers = useFetch(() => api.get('/admin/users?role=driver').catch(() => ({ items: [] })));
  const [f, setF] = useState({ driver_id: '', vehicle: '', route_name: '', trip_date: '', order_ids: [] });
  const [run, busy] = useAction();
  const toggle = (id) => setF({ ...f, order_ids: f.order_ids.includes(id) ? f.order_ids.filter((x) => x !== id) : [...f.order_ids, id] });
  return (
    <Modal wide title="Yangi reys" onClose={onClose} footer={<Button disabled={busy || !f.order_ids.length} onClick={() => run(async () => {
      await api.post('/logistics/trips', { ...f, driver_id: f.driver_id ? Number(f.driver_id) : undefined, trip_date: f.trip_date || undefined }); onDone();
    }, 'Reys yaratildi')}>Yaratish ({f.order_ids.length})</Button>}>
      <div className="form-grid">
        <Field label="Haydovchi"><Select value={f.driver_id} onChange={(e) => setF({ ...f, driver_id: e.target.value })} options={[{ value: '', label: 'Tanlanmagan' }, ...(drivers.data?.items || []).map((d) => ({ value: d.id, label: d.full_name }))]} /></Field>
        <Field label="Mashina"><Input value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })} placeholder="Isuzu · 01 A 482 BC" /></Field>
        <Field label="Yo'nalish"><Input value={f.route_name} onChange={(e) => setF({ ...f, route_name: e.target.value })} /></Field>
        <Field label="Sana"><Input type="date" value={f.trip_date} onChange={(e) => setF({ ...f, trip_date: e.target.value })} /></Field>
      </div>
      <h3 className="h2" style={{ fontSize: 15 }}>Yetkazishga tayyor buyurtmalar</h3>
      {(ready.data?.items || []).map((o) => (
        <label key={o.id} className="row gap12 small" style={{ padding: '6px 0' }}>
          <input type="checkbox" checked={f.order_ids.includes(o.id)} onChange={() => toggle(o.id)} style={{ width: 18, height: 18 }} />
          <span className="grow"><b>{o.number}</b> · {o.client} · {o.region || ''}</span><b>{money(o.total)}</b>
        </label>
      ))}
      {ready.data && !ready.data.items.length && <p className="muted small">Tayyor buyurtma yo'q (tasdiqlangan yoki yig'ilayotgan bo'lishi kerak).</p>}
    </Modal>
  );
}
