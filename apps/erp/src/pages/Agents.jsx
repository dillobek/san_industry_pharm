import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, PageHeader, Spinner, Table, Tabs, dateTime, mln, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const TYPE = { stock_in: 'Ombordan oldi', stock_return: 'Omborga qaytardi', sale: 'Dorixonaga sotdi', collect: "To'lov yig'di", handover: 'Kassaga topshirdi', adjust: 'Tuzatish' };
const APPR = { stock_request: ['TOVAR SO\'ROVI', 'info'], handover: ['KASSAGA TOPSHIRISH', 'ok'], discount: ['CHEGIRMA', 'warn'], return: ['QAYTARISH', 'bad'] };

export default function Agents() {
  const [tab, setTab] = useState('agents');
  const appr = useFetch(() => api.get('/agents/approvals?status=pending'));
  return (
    <>
      <PageHeader title="Agentlar va qarzdorlik" subtitle="Agentlarning oldi-berdisi mobil ilova va Telegram botdan real vaqtda tushadi" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'agents', label: 'Agentlar' }, { value: 'approvals', label: 'Tasdiqlash', count: appr.data?.items.length }]} />
      {tab === 'agents' ? <AgentsList /> : <Approvals list={appr} />}
    </>
  );
}

function AgentsList() {
  const data = useFetch(() => api.get('/agents'));
  const [sel, setSel] = useState(null);
  if (data.loading) return <Spinner />;
  const a = data.data.aging;
  const total = Number(a.d0_30) + Number(a.d31_60) + Number(a.d61_90) + Number(a.d90) || 1;
  const parts = [['0–30 kun', a.d0_30, '#0F6B4F'], ['31–60 kun', a.d31_60, '#7FB89F'], ['61–90 kun', a.d61_90, '#F2B544'], ['90+ kun', a.d90, '#C2410C']];
  return (
    <>
      <Card title="Debitorlik yoshi bo'yicha" actions={<b style={{ fontSize: 20 }}>{mln(total === 1 ? 0 : total)} so'm</b>}>
        <div className="row" style={{ height: 16, borderRadius: 8, overflow: 'hidden' }}>{parts.map(([l, v, c]) => <div key={l} style={{ width: `${(100 * v) / total}%`, background: c, height: '100%' }} />)}</div>
        <div className="row gap16 wrap small" style={{ marginTop: 10 }}>{parts.map(([l, v, c]) => <span key={l} className="row gap8"><span style={{ width: 10, height: 10, borderRadius: 3, background: c }} />{l} · <b>{mln(v)}</b></span>)}</div>
      </Card>
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            <Table selected={sel} onRow={(r) => setSel(r.id)} rows={data.data.items} columns={[
              { key: 'full_name', title: 'Agent', render: (r) => <div className="col"><b>{r.full_name}</b><span className="muted small">{r.region || ''}</span></div> },
              { key: 'balance', title: 'Balans', align: 'right', render: (r) => <b>{money(r.balance)}</b> },
              { key: 'stock_value', title: 'Qo\'lidagi tovar', align: 'right', render: (r) => money(r.stock_value) },
              { key: 'clients_debt', title: 'Mijozlar qarzi', align: 'right', render: (r) => money(r.clients_debt) },
              { key: 'overdue', title: 'Muddati o\'tgan', align: 'right', render: (r) => <b className={Number(r.overdue) > 0 ? 'c-bad' : 'muted'}>{money(r.overdue)}</b> },
              { key: 'cash_in_hand', title: 'Qo\'lidagi naqd', align: 'right', render: (r) => money(r.cash_in_hand) },
              { key: 'month_sales', title: 'Oylik sotuv', align: 'right', render: (r) => money(r.month_sales) }
            ]} />
          </Card>
        </div>
        <div className="side-col">{sel && <Akt id={sel} />}</div>
      </div>
    </>
  );
}

function Akt({ id }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading } = useFetch(() => api.get(`/agents/${id}/akt?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`), [id, from, to]);
  if (loading || !data) return <Card><Spinner /></Card>;
  return (
    <Card title={`Akt sverka · ${data.agent.full_name}`}>
      <div className="col gap8">
        <div className="form-grid">
          <Field label="Dan"><Input type="date" value={from || data.from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Gacha"><Input type="date" value={to || data.to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="row between small"><span>Boshlang'ich qoldiq</span><b>{money(data.opening)}</b></div>
        {data.by_type.map((t) => <div key={t.type} className="row between small"><span className="muted">{TYPE[t.type]}</span><b>{money(t.amount)}{Number(t.delta) ? ` (${Number(t.delta) > 0 ? '+' : ''}${money(t.delta)})` : ''}</b></div>)}
        <div className="row between" style={{ fontSize: 16, borderTop: '1px solid var(--line)', paddingTop: 8 }}><b>Yakuniy qoldiq</b><b>{money(data.closing)}</b></div>
        <p className="small muted" style={{ margin: 0 }}>Balans = qo'lidagi tovar + mijozlar qarzi + qo'lidagi naqd. Sotuv va yig'im balansni o'zgartirmaydi.</p>
        <h3 className="h2" style={{ fontSize: 15 }}>Yozuvlar</h3>
        {data.rows.map((r) => (
          <div key={r.id} className="row between small" style={{ alignItems: 'flex-start' }}>
            <div className="col"><b>{TYPE[r.type]}{r.pharmacy_name ? ` · ${r.pharmacy_name}` : ''}</b><span className="muted">{dateTime(r.created_at)} {r.status !== 'approved' && <Badge tone="warn">{r.status}</Badge>}</span></div>
            <b>{money(r.amount)}</b>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Approvals({ list }) {
  const { can } = useAuth();
  const [run, busy] = useAction();
  if (list.loading) return <Spinner />;
  const describe = (a) => {
    if (a.type === 'handover') return `${money(a.payload.amount)} so'm naqd`;
    if (a.type === 'discount') return `${a.pharmacy_name || 'Dorixona'} uchun −${a.payload.percent}% · ${a.payload.reason}`;
    return (a.payload.items || []).map((i) => `${i.name || '#' + i.product_id}: ${i.blocks ? `${i.blocks} blok` : `${i.units} dona`}`).join(', ');
  };
  if (!list.data.items.length) return <Card><p className="muted" style={{ margin: 0 }}>Tasdiq kutayotgan so'rov yo'q.</p></Card>;
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
      {list.data.items.map((a) => (
        <Card key={a.id}>
          <div className="col gap8">
            <div className="row between"><Badge tone={APPR[a.type][1]}>{APPR[a.type][0]}</Badge><span className="small muted">{dateTime(a.created_at)}</span></div>
            <b>{a.agent_name}</b>
            <span className="small">{describe(a)}</span>
            {can('agents', 'edit') && (
              <div className="form-grid">
                <Button variant="danger" disabled={busy} onClick={() => run(() => api.post(`/agents/approvals/${a.id}/decide`, { approve: false }), 'Rad etildi').then(list.reload)}>Rad etish</Button>
                <Button disabled={busy} onClick={() => run(() => api.post(`/agents/approvals/${a.id}/decide`, { approve: true }), 'Tasdiqlandi').then(list.reload)}>Tasdiqlash</Button>
              </div>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
