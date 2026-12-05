import React from 'react';
import { Badge, Button, Spinner, mln, money, useAction, useFetch } from '@farm/shared';
import { api } from '../api.js';

const APPR = { stock_request: ['TOVAR SO\'ROVI', 'info'], handover: ['KASSAGA TOPSHIRISH', 'ok'], discount: ['CHEGIRMA', 'warn'], return: ['QAYTARISH', 'bad'] };

export default function Admin() {
  const sum = useFetch(() => api.get('/webapp/admin/summary'));
  const appr = useFetch(() => api.get('/agents/approvals?status=pending'));
  const [run, busy] = useAction();
  if (sum.loading || !sum.data) return <Spinner />;
  const s = sum.data;
  const decide = (id, approve) => run(() => api.post(`/agents/approvals/${id}/decide`, { approve }), approve ? 'Tasdiqlandi' : 'Rad etildi').then(() => { appr.reload(); sum.reload(); });
  return (
    <>
      <div className="dark-card" style={{ background: 'var(--ink)' }}>
        <span className="tg-hint" style={{ color: 'var(--amber)', fontWeight: 800 }}>ADMIN · BUGUN</span>
        <div className="mini">
          <div style={{ background: '#22332B' }}><span className="tg-hint">Sotuv</span><b>{mln(s.sales_today)}</b></div>
          <div style={{ background: '#22332B' }}><span className="tg-hint">Kassaga</span><b>{mln(s.cash_today)}</b></div>
          <div style={{ background: '#22332B' }}><span className="tg-hint">Ishlab chiq.</span><b>{money(s.produced_today)}</b></div>
        </div>
      </div>
      <b>Tasdiq kutayotgan so'rovlar · {appr.data?.items.length ?? '…'}</b>
      {(appr.data?.items || []).map((a) => (
        <div key={a.id} className="tg-card col gap8">
          <div className="row between"><Badge tone={APPR[a.type][1]}>{APPR[a.type][0]}</Badge><span className="tg-hint">{new Date(a.created_at).toLocaleString('ru-RU')}</span></div>
          <b>{a.agent_name}</b>
          <span className="small">{a.type === 'handover' ? `${money(a.payload.amount)} so'm` : a.type === 'discount' ? `${a.pharmacy_name}: −${a.payload.percent}% · ${a.payload.reason}` : (a.payload.items || []).map((i) => `${i.name}: ${i.blocks ? `${i.blocks} blok` : `${i.units} dona`}`).join(', ')}</span>
          <div className="form-grid">
            <Button variant="danger" className="btn-sm" disabled={busy} onClick={() => decide(a.id, false)}>Rad etish</Button>
            <Button className="btn-sm" disabled={busy} onClick={() => decide(a.id, true)}>Tasdiqlash</Button>
          </div>
        </div>
      ))}
      <div className="tg-card tg-list">
        <div className="row between" style={{ paddingBottom: 6 }}><b>Agentlar</b><span className="tg-hint">bugun yig'ildi / qarz</span></div>
        {s.agents.map((a) => (
          <div key={a.id} className="tg-row"><span className="grow"><b>{a.full_name}</b></span><b>{mln(a.collected)}</b><span className="tg-hint">/ {mln(a.debt)}</span></div>
        ))}
      </div>
      <div className="tg-card row between"><span>Yangi lidlar (CRM)</span><b>{s.new_leads}</b></div>
    </>
  );
}
