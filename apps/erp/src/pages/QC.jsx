import React, { useEffect, useState } from 'react';
import { Badge, Button, Card, Field, Input, PageHeader, Spinner, Table, Tabs, Textarea, dateTime, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const ST = { pending: ['Kutilmoqda', 'warn'], lab: ['Laboratoriyada', 'info'], approved: ['Tasdiqlandi', 'ok'], rejected: ['Rad etildi', 'bad'] };
const KIND = { raw: 'Kiruvchi xomashyo', finished: 'Tayyor mahsulot', pack: 'Qadoq materiali' };
const TEMPLATES = {
  finished: ['Tashqi ko\'rinish', 'pH', 'Zichlik, g/ml', 'Faol modda miqdori', 'To\'ldirish hajmi', 'Mikrobiologik tozalik'],
  raw: ['Tashqi ko\'rinish', 'Namlik', 'Faol modda', 'Sertifikat muvofiqligi'],
  pack: ['Tashqi ko\'rinish', 'O\'lchamlar', 'Germetiklik']
};

export default function QC() {
  const [status, setStatus] = useState('');
  const [sel, setSel] = useState(null);
  const list = useFetch(() => api.get(`/qc/samples${status ? `?status=${status}` : ''}`), [status]);
  return (
    <>
      <PageHeader title="Sifat nazorati (QC)" subtitle="Kiruvchi xomashyo va tayyor partiyalar laboratoriya tekshiruvi" />
      <Tabs value={status} onChange={setStatus} tabs={[{ value: '', label: 'Barchasi' }, ...Object.entries(ST).map(([value, [label]]) => ({ value, label }))]} />
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            {list.loading ? <Spinner /> : (
              <Table selected={sel} onRow={(r) => setSel(r.id)} rows={list.data.items} columns={[
                { key: 'code', title: 'Namuna', render: (r) => <b>{r.code}</b> },
                { key: 'item_name', title: 'Obyekt', render: (r) => <div className="col"><b>{r.item_name}</b><span className="muted small">{r.lot_code}</span></div> },
                { key: 'kind', title: 'Turi', render: (r) => KIND[r.kind] },
                { key: 'taken_at', title: 'Olindi', render: (r) => dateTime(r.taken_at) },
                { key: 'status', title: 'Holat', render: (r) => <Badge tone={ST[r.status][1]}>{ST[r.status][0]}</Badge> }
              ]} />
            )}
          </Card>
        </div>
        <div className="side-col">{sel && <Protocol id={sel} onChange={list.reload} />}</div>
      </div>
    </>
  );
}

function Protocol({ id, onChange }) {
  const { can } = useAuth();
  const { data: s, loading, reload } = useFetch(() => api.get(`/qc/samples/${id}`), [id]);
  const [rows, setRows] = useState([]);
  const [conclusion, setConclusion] = useState('');
  const [run, busy] = useAction();

  useEffect(() => {
    if (!s) return;
    setRows(s.results.length ? s.results : TEMPLATES[s.kind].map((p) => ({ parameter: p, norm: '', result: '', passed: null })));
    setConclusion(s.conclusion || '');
  }, [s]);
  if (loading || !s) return <Card><Spinner /></Card>;
  const locked = ['approved', 'rejected'].includes(s.status) || !can('qc', 'edit');
  const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const done = () => { reload(); onChange(); };

  return (
    <Card title={`Protokol ${s.code}`}>
      <div className="col gap12">
        <div><b>{s.item_name}</b><div className="muted small">{s.lot_code} · {KIND[s.kind]}</div></div>
        {rows.map((r, i) => (
          <div key={i} className="row gap8">
            <div className="grow"><Input aria-label="Ko'rsatkich" value={r.parameter} disabled={locked} onChange={(e) => upd(i, 'parameter', e.target.value)} /></div>
            <div style={{ width: 90 }}><Input aria-label="Me'yor" placeholder="Me'yor" value={r.norm || ''} disabled={locked} onChange={(e) => upd(i, 'norm', e.target.value)} /></div>
            <div style={{ width: 90 }}><Input aria-label="Natija" placeholder="Natija" value={r.result || ''} disabled={locked} onChange={(e) => upd(i, 'result', e.target.value)} /></div>
            <button type="button" disabled={locked} aria-label="Muvofiqlik" className="perm-btn"
              style={{ background: r.passed === true ? 'var(--g700)' : r.passed === false ? 'var(--bad)' : 'var(--fill)', color: r.passed === null ? 'var(--ink2)' : '#fff' }}
              onClick={() => upd(i, 'passed', r.passed === true ? false : r.passed === false ? null : true)}>
              {r.passed === true ? '✓' : r.passed === false ? '✗' : '…'}
            </button>
          </div>
        ))}
        {!locked && <div className="row gap8">
          <Button variant="ghost" className="btn-sm" onClick={() => setRows([...rows, { parameter: '', norm: '', result: '', passed: null }])}>+ Ko'rsatkich</Button>
          <Button variant="ghost" className="btn-sm" disabled={busy} onClick={() => run(() => api.put(`/qc/samples/${id}/results`, { results: rows.filter((r) => r.parameter) }), 'Natijalar saqlandi').then(done)}>Natijalarni saqlash</Button>
        </div>}
        <Field label="Xulosa izohi"><Textarea value={conclusion} disabled={locked} onChange={(e) => setConclusion(e.target.value)} /></Field>
        {!locked && (
          <div className="form-grid">
            <Button variant="danger" disabled={busy} onClick={() => run(() => api.post(`/qc/samples/${id}/decision`, { approve: false, conclusion }), 'Rad etildi').then(done)}>Rad etish</Button>
            <Button disabled={busy} onClick={() => run(async () => {
              await api.put(`/qc/samples/${id}/results`, { results: rows.filter((r) => r.parameter) });
              await api.post(`/qc/samples/${id}/decision`, { approve: true, conclusion });
            }, 'Tasdiqlandi — partiya omborga chiqdi').then(done)}>Tasdiqlash → ombor</Button>
          </div>
        )}
        {locked && s.decided_at && <p className="small muted">Xulosa: {dateTime(s.decided_at)}</p>}
      </div>
    </Card>
  );
}
