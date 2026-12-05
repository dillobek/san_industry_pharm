import React, { useState } from 'react';
import {
  BATCH_STAGE, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, StatusBadge, Table, Tabs,
  date, dateTime, money, num, useAction, useAuth, useFetch
} from '@farm/shared';
import { api } from '../api.js';

const NEXT_LABEL = { materials_issued: 'Ishlab chiqarishni boshlash', production: 'Qadoqlashga o\'tkazish', packaging: 'QC\'ga topshirish' };

export default function Production() {
  const { can } = useAuth();
  const [stage, setStage] = useState('');
  const [sel, setSel] = useState(null);
  const [creating, setCreating] = useState(false);
  const list = useFetch(() => api.get(`/production/batches${stage ? `?stage=${stage}` : ''}`), [stage]);

  return (
    <>
      <PageHeader title="Ishlab chiqarish" subtitle="Partiyalar, retsept bo'yicha xomashyo sarfi va bosqichlar"
        actions={can('production', 'edit') && <Button onClick={() => setCreating(true)}>+ Partiya</Button>} />
      <Tabs value={stage} onChange={setStage} tabs={[{ value: '', label: 'Barchasi' }, ...Object.entries(BATCH_STAGE).map(([value, [label]]) => ({ value, label }))]} />
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            {list.loading ? <Spinner /> : (
              <Table selected={sel} onRow={(r) => setSel(r.id)} rows={list.data.items} columns={[
                { key: 'code', title: 'Partiya', render: (r) => <b>{r.code}</b> },
                { key: 'product_name', title: 'Mahsulot' },
                { key: 'stage', title: 'Bosqich', render: (r) => <StatusBadge map={BATCH_STAGE} value={r.stage} /> },
                { key: 'qty', title: 'Reja / fakt', align: 'right', render: (r) => `${num(r.planned_qty)} / ${num(r.produced_qty)}` },
                { key: 'line', title: 'Liniya · smena', render: (r) => [r.line, r.shift && `${r.shift}-smena`].filter(Boolean).join(' · ') || '—' },
                { key: 'expires_at', title: 'Yaroqlilik', render: (r) => date(r.expires_at) }
              ]} />
            )}
          </Card>
        </div>
        <div className="side-col">{sel && <BatchDetail id={sel} onChange={list.reload} />}</div>
      </div>
      {creating && <CreateBatch onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); list.reload(); setSel(id); }} />}
    </>
  );
}

function BatchDetail({ id, onChange }) {
  const { can } = useAuth();
  const { data: b, loading, reload } = useFetch(() => api.get(`/production/batches/${id}`), [id]);
  const [run, busy] = useAction();
  const [produced, setProduced] = useState('');
  if (loading || !b) return <Card><Spinner /></Card>;
  const refresh = () => { reload(); onChange(); };
  const edit = can('production', 'edit');

  return (
    <Card title={`Partiya ${b.code}`}>
      <div className="col gap12">
        <div className="row between"><b>{b.product_name}</b><StatusBadge map={BATCH_STAGE} value={b.stage} /></div>
        <div className="form-grid small">
          <div className="col"><span className="muted">Retsept</span><b>{b.recipe_version || '—'}</b></div>
          <div className="col"><span className="muted">Tannarx (dona)</span><b>{b.unit_cost ? `${money(b.unit_cost)} so'm` : '—'}</b></div>
          <div className="col"><span className="muted">Mas'ul</span><b>{b.responsible_name || '—'}</b></div>
          <div className="col"><span className="muted">Yaroqlilik</span><b>{date(b.expires_at)}</b></div>
        </div>
        <h3 className="h2" style={{ fontSize: 15 }}>Retsept (BOM)</h3>
        <Table rowKey="material_id" rows={b.bom} columns={[
          { key: 'name', title: 'Xomashyo' },
          { key: 'need', title: 'Me\'yor', align: 'right', render: (r) => `${num(r.need)} ${r.unit}` },
          { key: 'issued', title: 'Berildi', align: 'right', render: (r) => num(r.issued) },
          { key: 'stock', title: 'Qoldiq', align: 'right', render: (r) => <span className={Number(r.stock) < Number(r.min_qty) ? 'c-bad strong' : ''}>{num(r.stock)}</span> }
        ]} />
        {edit && b.stage === 'planned' && (
          <Button disabled={busy} onClick={() => run(() => api.post(`/production/batches/${id}/issue-materials`), 'Xomashyo ombordan berildi').then(refresh)}>
            Xomashyoni ombordan berish (FEFO)
          </Button>
        )}
        {edit && NEXT_LABEL[b.stage] && (
          <div className="col gap8">
            {b.stage === 'packaging' && (
              <Field label="Ishlab chiqarilgan miqdor (dona)"><Input type="number" value={produced} onChange={(e) => setProduced(e.target.value)} placeholder={String(b.planned_qty)} /></Field>
            )}
            <Button disabled={busy} onClick={() => run(() => api.post(`/production/batches/${id}/advance`,
              b.stage === 'packaging' ? { produced_qty: Number(produced || b.planned_qty) } : {}), 'Bosqich o\'zgardi').then(refresh)}>
              {NEXT_LABEL[b.stage]} →
            </Button>
          </div>
        )}
        <h3 className="h2" style={{ fontSize: 15 }}>Amallar tarixi</h3>
        <div className="col gap8">
          {b.events.map((e) => <div key={e.id} className="small"><b>{e.action}</b>{e.note && ` — ${e.note}`}<div className="muted">{e.full_name} · {dateTime(e.created_at)}</div></div>)}
        </div>
      </div>
    </Card>
  );
}

function CreateBatch({ onClose, onDone }) {
  const products = useFetch(() => api.get('/catalog/products'));
  const [f, setF] = useState({ product_id: '', planned_qty: 6000, line: '', shift: '1', shelf_life_months: 24 });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = () => run(async () => {
    const b = await api.post('/production/batches', {
      product_id: Number(f.product_id), planned_qty: Number(f.planned_qty), line: f.line || undefined, shift: f.shift, shelf_life_months: Number(f.shelf_life_months)
    });
    onDone(b.id);
  }, 'Partiya yaratildi');
  return (
    <Modal title="Yangi partiya" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Bekor</Button><Button disabled={busy || !f.product_id} onClick={submit}>Yaratish</Button></>}>
      <Field label="Mahsulot">
        <Select value={f.product_id} onChange={set('product_id')} options={[{ value: '', label: 'Tanlang' }, ...(products.data?.items || []).map((p) => ({ value: p.id, label: `${p.name} (${p.volume})` }))]} />
      </Field>
      <div className="form-grid">
        <Field label="Reja (dona)"><Input type="number" value={f.planned_qty} onChange={set('planned_qty')} /></Field>
        <Field label="Yaroqlilik (oy)"><Input type="number" value={f.shelf_life_months} onChange={set('shelf_life_months')} /></Field>
        <Field label="Liniya"><Input value={f.line} onChange={set('line')} placeholder="Sirop liniyasi №1" /></Field>
        <Field label="Smena"><Select value={f.shift} onChange={set('shift')} options={['1', '2', '3']} /></Field>
      </div>
    </Modal>
  );
}
