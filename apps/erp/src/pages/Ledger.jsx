import React, { useMemo, useState } from 'react';
import { Badge, Card, Field, Input, PageHeader, Select, Spinner, Table, dateTime, money, num, useFetch } from '@farm/shared';
import { api } from '../api.js';
import { Icon } from '../icons.jsx';

const KIND = { payment: ['Mijoz to\'lovi', 'info'], cash: ['Kassa', 'purple'], agent: ['Agent', 'warn'] };
const METHOD = { click: 'Click', payme: 'Payme', cash: 'Naqd', bank: "Bank o'tkazmasi", card: 'Karta' };
const AGENT_OP = { stock_in: 'Tovar oldi', stock_return: 'Tovar qaytardi', sale: 'Sotuv', collect: 'Puldan yig\'di', handover: 'Kassaga topshirdi', adjust: 'Tuzatish' };
const STATUS = { approved: null, pending: ['Kutilmoqda', 'warn'], rejected: ['Rad etilgan', 'bad'] };

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const PERIODS = [['today', 'Bugun', () => [today(), today()]], ['7', '7 kun', () => [daysAgo(6), today()]],
  ['30', '30 kun', () => [daysAgo(29), today()]], ['all', 'Hammasi', () => ['', '']]];

/** Barcha pul harakatlari: to'lovlar, kassa va agentlar — bitta jurnalda, filtr va CSV eksport bilan */
export default function Ledger() {
  const [period, setPeriod] = useState('30');
  const [range, setRange] = useState(PERIODS[2][2]());
  const [kind, setKind] = useState('');
  const [direction, setDirection] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');

  const params = new URLSearchParams(Object.entries({ kind, direction, from: range[0], to: range[1], q: query }).filter(([, v]) => v)).toString();
  const list = useFetch(() => api.get(`/finance/ledger${params ? `?${params}` : ''}`), [params]);

  const pickPeriod = (k) => { setPeriod(k); setRange(PERIODS.find((p) => p[0] === k)[2]()); };
  const rows = list.data?.items || [];
  const t = list.data?.totals;
  const byMethod = useMemo(() => {
    const m = {};
    for (const r of rows) if (r.kind === 'payment') m[r.method] = (m[r.method] || 0) + Number(r.amount);
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const exportCsv = () => {
    const head = ['Sana', 'Turi', 'Yo\'nalish', 'Summa', 'Usul/hisob', 'Izoh', 'Buyurtma', 'Kontragent', 'Mas\'ul', 'Holat'];
    const lines = rows.map((r) => [dateTime(r.created_at), KIND[r.kind][0], r.direction === 'in' ? 'Kirim' : 'Chiqim', r.amount,
      METHOD[r.method] || r.method, r.kind === 'agent' ? AGENT_OP[r.title] || r.title : r.title, r.ref, r.party, r.actor, r.status]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `otkazmalar-${range[0] || 'hammasi'}-${range[1] || ''}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHeader title="Barcha o'tkazmalar" subtitle="Mijoz to'lovlari (Click, Payme, naqd, bank), kassa kirim-chiqimlari va agentlar operatsiyalari — bitta jurnalda"
        actions={<button className="btn btn-ghost" onClick={exportCsv} disabled={!rows.length}><Icon name="arrowIn" size={16} />CSV yuklab olish</button>} />

      <div className="kpis">
        <div className="card kpi"><span className="stat-ic tone-brand"><Icon name="arrowIn" size={17} /></span><span className="muted small">Kirim</span><span className="kpi-v c-ok">{t ? money(t.in) : '—'}</span></div>
        <div className="card kpi"><span className="stat-ic tone-bad"><Icon name="arrowOut" size={17} /></span><span className="muted small">Chiqim</span><span className="kpi-v c-bad">{t ? money(t.out) : '—'}</span></div>
        <div className="card kpi"><span className="stat-ic tone-info"><Icon name="wallet" size={17} /></span><span className="muted small">Sof oqim</span><span className="kpi-v">{t ? money(t.net) : '—'}</span><span className="small muted">agent operatsiyalari ichki hisob, qo'shilmaydi</span></div>
        <div className="card kpi"><span className="stat-ic tone-purple"><Icon name="ledger" size={17} /></span><span className="muted small">Yozuvlar</span><span className="kpi-v">{t ? num(t.count) : '—'}</span>
          {byMethod.length > 0 && <span className="small muted">{byMethod.slice(0, 3).map(([m, v]) => `${METHOD[m] || m}: ${money(v)}`).join(' · ')}</span>}</div>
      </div>

      <Card>
        <form className="filters" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <div className="seg" role="group" aria-label="Davr" style={{ alignSelf: 'flex-end' }}>
            {PERIODS.map(([k, l]) => <button type="button" key={k} className={period === k ? 'on' : ''} aria-pressed={period === k} onClick={() => pickPeriod(k)}>{l}</button>)}
          </div>
          <Field label="Dan"><Input type="date" value={range[0]} onChange={(e) => { setPeriod(''); setRange([e.target.value, range[1]]); }} /></Field>
          <Field label="Gacha"><Input type="date" value={range[1]} onChange={(e) => { setPeriod(''); setRange([range[0], e.target.value]); }} /></Field>
          <Field label="Turi"><Select value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: '', label: 'Hammasi' }, ...Object.entries(KIND).map(([v, [l]]) => ({ value: v, label: l }))]} /></Field>
          <Field label="Yo'nalish"><Select value={direction} onChange={(e) => setDirection(e.target.value)} options={[{ value: '', label: 'Hammasi' }, { value: 'in', label: 'Kirim' }, { value: 'out', label: 'Chiqim' }]} /></Field>
          <Field label="Qidirish"><Input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setQuery(q.trim())} placeholder="Buyurtma, dorixona, izoh…" /></Field>
        </form>
      </Card>

      <Card pad={false}>
        {list.loading && !list.data ? <Spinner /> : (
          <Table rowKey="uid" rows={rows} empty="Bu filtr bo'yicha o'tkazma yo'q" columns={[
            { key: 'created_at', title: 'Sana', render: (r) => <span className="small">{dateTime(r.created_at)}</span> },
            { key: 'kind', title: 'Turi', render: (r) => <Badge tone={KIND[r.kind][1]}>{KIND[r.kind][0]}</Badge> },
            { key: 'title', title: 'Izoh', render: (r) => (
              <span className="col"><b style={{ fontWeight: 550 }}>{r.kind === 'agent' ? AGENT_OP[r.title] || r.title : r.title}</b>
                {(r.note || r.party) && <span className="small muted">{[r.party, r.note].filter(Boolean).join(' · ')}</span>}</span>) },
            { key: 'method', title: 'Usul / hisob', render: (r) => (r.kind === 'agent' ? '—' : METHOD[r.method] || r.method) },
            { key: 'ref', title: 'Buyurtma', render: (r) => r.ref || '—' },
            { key: 'actor', title: 'Mas\'ul', render: (r) => r.actor || '—' },
            { key: 'status', title: 'Holat', render: (r) => (STATUS[r.status] ? <Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge> : <Badge tone="ok">Tasdiqlangan</Badge>) },
            { key: 'amount', title: 'Summa', align: 'right', render: (r) => (
              <span className={r.direction === 'in' ? 'amount-in' : 'amount-out'}>{r.direction === 'in' ? '+' : '−'}{money(r.amount)}</span>) }
          ]} />
        )}
      </Card>
      {rows.length >= 500 && <span className="small muted">Oxirgi 500 ta yozuv ko'rsatildi — aniqroq davr tanlang.</span>}
    </>
  );
}
