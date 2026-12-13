import React, { useState } from 'react';
import {
  Badge, Button, Card, Field, Input, Kpi, LEAD_STAGE, Modal, OrderForm, PageHeader, SOURCE, Select, Spinner, Textarea,
  dateTime, money, phone, useAction, useAuth, useFetch
} from '@farm/shared';
import { api } from '../../api.js';

const SRC_TONE = { instagram: 'bad', telegram: 'info', facebook: 'purple', site: 'ok', call: 'warn', other: 'mute' };
const STAGES = ['new', 'contacted', 'offer', 'negotiation', 'won', 'lost'];

export default function Leads() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const list = useFetch(() => api.get(`/crm/leads${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const [sel, setSel] = useState(null);
  const [creating, setCreating] = useState(false);
  const edit = can('crm', 'edit');

  return (
    <>
      <PageHeader title="Lidlar" subtitle="Instagram, Facebook, Telegram, sayt va qo'ng'iroqlardan kelgan murojaatlar"
        actions={<><Input placeholder="Ism, dorixona, telefon" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />{edit && <Button onClick={() => setCreating(true)}>+ Lid</Button>}</>} />
      {list.loading ? <Spinner /> : (
        <>
          <div className="kpis">
            {list.data.sources.map((s) => <Kpi key={s.source} label={SOURCE[s.source]} value={s.n} hint={`konversiya ${s.cv}% · shu oy`} />)}
          </div>
          <div className="kanban">
            {STAGES.map((st) => {
              const items = list.data.items.filter((l) => l.stage === st);
              return (
                <section key={st} className="kanban-col" aria-label={LEAD_STAGE[st]}>
                  <div className="row between" style={{ padding: '2px 4px' }}><b>{LEAD_STAGE[st]}</b><Badge tone="mute">{items.length}</Badge></div>
                  {items.map((l) => (
                    <article key={l.id} className="kcard" tabIndex={0} onClick={() => setSel(l.id)} onKeyDown={(e) => e.key === 'Enter' && setSel(l.id)}>
                      <div className="row between"><Badge tone={SRC_TONE[l.source]}>{SOURCE[l.source].toUpperCase()}</Badge><span className="small muted">{dateTime(l.updated_at)}</span></div>
                      <b>{l.pharmacy_name || l.name || 'Nomsiz'}</b>
                      {l.message && <span className="small" style={{ color: 'var(--ink2)' }}>{l.message.slice(0, 90)}</span>}
                      <div className="row between small muted"><span>{phone(l.phone)}</span><span>{l.assignee_name || ''}</span></div>
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
        </>
      )}
      {sel && <LeadModal id={sel} onClose={() => setSel(null)} onChange={list.reload} />}
      {creating && <NewLead onClose={() => setCreating(false)} onDone={() => { setCreating(false); list.reload(); }} />}
    </>
  );
}

function LeadModal({ id, onClose, onChange }) {
  const { can } = useAuth();
  const { data: l, loading, reload } = useFetch(() => api.get(`/crm/leads/${id}`), [id]);
  const [note, setNote] = useState('');
  const [task, setTask] = useState({ title: '', due_at: '' });
  const [convert, setConvert] = useState(false);
  const [run, busy] = useAction();
  const done = () => { reload(); onChange(); };
  const edit = can('crm', 'edit');
  return (
    <Modal wide title={l ? (l.pharmacy_name || l.name || 'Lid') : 'Lid'} onClose={onClose}>
      {loading || !l ? <Spinner /> : (
        <div className="split">
          <div className="main-col col gap12">
            <div className="form-grid small">
              <div className="col"><span className="muted">Manba</span><b>{SOURCE[l.source]}</b></div>
              <div className="col"><span className="muted">Telefon</span><b>{phone(l.phone)}</b></div>
              <div className="col"><span className="muted">Hudud</span><b>{l.region || '—'}</b></div>
              <div className="col"><span className="muted">Taxminiy summa</span><b>{l.estimated_amount ? money(l.estimated_amount) : '—'}</b></div>
            </div>
            {l.message && <div className="alert alert-info" style={{ whiteSpace: 'pre-wrap' }}>{l.message}</div>}
            {edit && (
              <Field label="Bosqich">
                <Select value={l.stage} onChange={(e) => run(() => api.patch(`/crm/leads/${id}`, { stage: e.target.value }), 'Bosqich o\'zgardi').then(done)}
                  options={STAGES.map((s) => ({ value: s, label: LEAD_STAGE[s] }))} />
              </Field>
            )}
            <div className="row gap8 wrap">
              {l.phone && <a className="btn btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={`tel:+${l.phone}`}>Qo'ng'iroq</a>}
              {edit && !l.order_id && <Button onClick={() => setConvert(true)}>Buyurtmaga aylantirish</Button>}
              {l.order_id && <Badge tone="ok">Buyurtma yaratilgan</Badge>}
            </div>
            {l.messages.length > 0 && (
              <div className="chat" style={{ minHeight: 0, maxHeight: 260 }}>
                {l.messages.map((m) => <div key={m.id} className={`msg ${m.direction}`}>{m.text}<small>{dateTime(m.created_at)}</small></div>)}
              </div>
            )}
          </div>
          <div className="side-col col gap12">
            <b>Izohlar</b>
            {edit && <div className="row gap8"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Muloqot natijasi…" />
              <Button className="btn-sm" disabled={!note || busy} onClick={() => run(async () => { await api.post(`/crm/leads/${id}/notes`, { text: note }); setNote(''); done(); })}>+</Button></div>}
            {l.notes.map((n) => <div key={n.id} className="small"><b>{n.text}</b><div className="muted">{n.full_name} · {dateTime(n.created_at)}</div></div>)}
            <b>Vazifalar</b>
            {l.tasks.map((t) => (
              <label key={t.id} className="row gap8 small"><input type="checkbox" checked={t.done} disabled={!edit} onChange={(e) => run(() => api.patch(`/crm/tasks/${t.id}`, { done: e.target.checked })).then(done)} />
                <span style={{ textDecoration: t.done ? 'line-through' : 'none' }}>{t.title} {t.due_at && <span className="muted">· {dateTime(t.due_at)}</span>}</span></label>
            ))}
            {edit && <div className="col gap8">
              <Input placeholder="Vazifa: qayta qo'ng'iroq" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
              <div className="row gap8"><Input type="datetime-local" value={task.due_at} onChange={(e) => setTask({ ...task, due_at: e.target.value })} />
                <Button className="btn-sm" disabled={!task.title || busy} onClick={() => run(async () => { await api.post(`/crm/leads/${id}/tasks`, { title: task.title, due_at: task.due_at ? new Date(task.due_at).toISOString() : undefined }); setTask({ title: '', due_at: '' }); done(); })}>+</Button></div>
            </div>}
          </div>
        </div>
      )}
      {convert && <OrderForm api={api} convertLeadId={id} onClose={() => setConvert(false)} onDone={() => { setConvert(false); done(); }} />}
    </Modal>
  );
}

function NewLead({ onClose, onDone }) {
  const [f, setF] = useState({ source: 'call', name: '', phone: '+998 ', pharmacy_name: '', region: '', message: '', estimated_amount: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Yangi lid" onClose={onClose} footer={<Button disabled={busy} onClick={() => run(async () => {
      await api.post('/crm/leads', { ...f, estimated_amount: f.estimated_amount ? Number(f.estimated_amount) : null }); onDone();
    }, 'Lid qo\'shildi')}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="Manba"><Select value={f.source} onChange={set('source')} options={Object.entries(SOURCE).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label="Ism"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="Telefon"><Input value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Dorixona"><Input value={f.pharmacy_name} onChange={set('pharmacy_name')} /></Field>
        <Field label="Hudud"><Input value={f.region} onChange={set('region')} /></Field>
        <Field label="Taxminiy summa"><Input type="number" value={f.estimated_amount} onChange={set('estimated_amount')} /></Field>
      </div>
      <Field label="Xabar / qiziqish"><Textarea value={f.message} onChange={set('message')} /></Field>
    </Modal>
  );
}
