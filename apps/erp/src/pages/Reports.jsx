import React, { useState } from 'react';
import { Button, Card, Field, Input, PageHeader, Spinner, Table, useAction, useFetch } from '@farm/shared';
import { api } from '../api.js';

export default function Reports() {
  const list = useFetch(() => api.get('/reports'));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState(null);
  const [run, busy] = useAction();
  const qs = () => new URLSearchParams({ ...(from && { from }), ...(to && { to }) }).toString();

  return (
    <>
      <PageHeader title="Hisobotlar" subtitle="Davrni tanlang. Excel uchun CSV fayl yuklanadi (Excel to'g'ridan-to'g'ri ochadi)"
        actions={<div className="row gap8">
          <Field label="Dan"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Gacha"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>} />
      {list.loading ? <Spinner /> : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {list.data.items.map((r) => (
            <Card key={r.key}>
              <div className="col gap12">
                <b>{r.title}</b>
                <div className="row gap8">
                  <Button className="btn-sm" disabled={busy} onClick={() => run(() => api.download(`/reports/${r.key}?${qs()}&format=csv`, `${r.key}.csv`))}>Excel (CSV)</Button>
                  <Button className="btn-sm" variant="ghost" disabled={busy} onClick={() => run(async () => setPreview(await api.get(`/reports/${r.key}?${qs()}`)))}>Ko'rish</Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {preview && (
        <Card title={`${preview.title} · ${preview.from} — ${preview.to}`} pad={false} actions={<Button variant="ghost" className="btn-sm" onClick={() => setPreview(null)}>Yopish</Button>}>
          <Table rowKey="__i" rows={preview.rows.map((r, i) => ({ ...r, __i: i }))}
            columns={Object.keys(preview.rows[0] || {}).map((k) => ({ key: k, title: k, render: (r) => (r[k] === null ? '—' : String(r[k]).slice(0, 40)) }))} />
        </Card>
      )}
    </>
  );
}
