import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, date, money, phone, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../../api.js';

const SEG = { A: ['var(--g700)', '#fff'], B: ['var(--g100)', 'var(--g900)'], C: ['var(--fill)', 'var(--ink2)'] };

export default function Pharmacies() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const [segment, setSegment] = useState('');
  const list = useFetch(() => api.get(`/crm/pharmacies?${new URLSearchParams({ ...(q && { q }), ...(segment && { segment }) })}`), [q, segment]);
  const agents = useFetch(() => api.get('/admin/users?role=agent').catch(() => ({ items: [] })));
  const [edit, setEdit] = useState(null);
  return (
    <>
      <PageHeader title="Dorixonalar bazasi" subtitle={list.data ? `${list.data.items.length} ta mijoz` : ''}
        actions={<>
          <Input placeholder="Nomi, STIR, telefon" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <Select aria-label="Segment" value={segment} onChange={(e) => setSegment(e.target.value)} options={[{ value: '', label: 'Segment: barchasi' }, 'A', 'B', 'C']} />
          {can('crm', 'edit') && <Button onClick={() => setEdit({})}>+ Dorixona</Button>}
        </>} />
      <Card pad={false}>
        {list.loading ? <Spinner /> : <Table onRow={can('crm', 'edit') ? setEdit : undefined} rows={list.data.items} columns={[
          { key: 'name', title: 'Dorixona', render: (r) => <div className="col"><b>{r.name}</b><span className="muted small">STIR {r.inn || '—'} · {phone(r.phone)}</span></div> },
          { key: 'segment', title: 'Segment', render: (r) => <span className="avatar" style={{ borderRadius: 8, background: SEG[r.segment][0], color: SEG[r.segment][1] }}>{r.segment}</span> },
          { key: 'region', title: 'Hudud' },
          { key: 'agent_name', title: 'Agent', render: (r) => r.agent_name || '—' },
          { key: 'last_order', title: 'Oxirgi buyurtma', render: (r) => date(r.last_order) },
          { key: 'year_total', title: 'Yillik aylanma', align: 'right', render: (r) => money(r.year_total) },
          { key: 'debt', title: 'Qarz / limit', align: 'right', render: (r) => <span><b className={Number(r.credit_limit) > 0 && Number(r.debt) > Number(r.credit_limit) ? 'c-bad' : ''}>{money(r.debt)}</b><span className="muted"> / {money(r.credit_limit)}</span></span> },
          { key: 'status', title: 'Holat', render: (r) => (Number(r.credit_limit) > 0 && Number(r.debt) > Number(r.credit_limit) ? <Badge tone="bad">Limit oshgan</Badge> : r.last_order ? <Badge tone="ok">Faol</Badge> : <Badge tone="info">Yangi</Badge>) }
        ]} />}
      </Card>
      {edit && <PharmacyForm p={edit} agents={agents.data?.items || []} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function PharmacyForm({ p, agents, onClose, onDone }) {
  const [f, setF] = useState({ name: p.name || '', inn: p.inn || '', phone: p.phone || '', region: p.region || '', address: p.address || '', segment: p.segment || 'C', agent_id: p.agent_id || '', credit_limit: p.credit_limit || 0 });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    const body = { ...f, agent_id: f.agent_id ? Number(f.agent_id) : null, credit_limit: Number(f.credit_limit) };
    if (p.id) await api.put(`/crm/pharmacies/${p.id}`, body); else await api.post('/crm/pharmacies', body);
    onDone();
  }, 'Saqlandi');
  return (
    <Modal title={p.id ? p.name : 'Yangi dorixona'} onClose={onClose} footer={<Button disabled={busy} onClick={save}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="Nomi"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="STIR"><Input value={f.inn} onChange={set('inn')} /></Field>
        <Field label="Telefon"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Hudud"><Input value={f.region} onChange={set('region')} /></Field>
        <Field label="Segment"><Select value={f.segment} onChange={set('segment')} options={['A', 'B', 'C']} /></Field>
        <Field label="Agent"><Select value={f.agent_id} onChange={set('agent_id')} options={[{ value: '', label: 'Biriktirilmagan' }, ...agents.map((a) => ({ value: a.id, label: a.full_name }))]} /></Field>
        <Field label="Kredit limiti"><Input type="number" value={f.credit_limit} onChange={set('credit_limit')} /></Field>
      </div>
      <Field label="Manzil"><Input value={f.address} onChange={set('address')} /></Field>
    </Modal>
  );
}
