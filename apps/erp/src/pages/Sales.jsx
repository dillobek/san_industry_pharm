import React, { useState } from 'react';
import { Card, CHANNEL, ORDER_STATUS, OrdersView, PageHeader, Select, Spinner, StatusBadge, Table, Tabs, date, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const EF = { draft: 'Qoralama', sent: 'Yuborildi', signed: 'Imzolandi', rejected: 'Rad etildi' };

export default function Sales() {
  const [tab, setTab] = useState('orders');
  return (
    <>
      <PageHeader title="Sotuv va hisob-fakturalar" subtitle="Barcha kanallardan buyurtmalar: sayt, ilova, Telegram bot, agentlar, CRM" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'orders', label: 'Buyurtmalar' }, { value: 'invoices', label: 'Hisob-fakturalar' }]} />
      {tab === 'orders' ? <OrdersView api={api} /> : <Invoices />}
    </>
  );
}

function Invoices() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/sales/invoices'));
  const [run] = useAction();
  if (list.loading) return <Spinner />;
  return (
    <Card pad={false}>
      <Table rows={list.data.items} columns={[
        { key: 'number', title: 'Faktura', render: (r) => <div className="col"><b>{r.number}</b><span className="muted small">{date(r.created_at)}</span></div> },
        { key: 'pharmacy_name', title: 'Mijoz', render: (r) => <div className="col"><b>{r.pharmacy_name || '—'}</b><span className="muted small">{CHANNEL[r.channel]}{r.agent_name ? ` · ${r.agent_name}` : ''}</span></div> },
        { key: 'total', title: 'Summa', align: 'right', render: (r) => <b>{money(r.total)}</b> },
        { key: 'paid_amount', title: 'To\'landi', align: 'right', render: (r) => money(r.paid_amount) },
        { key: 'rest', title: 'Qoldiq', align: 'right', render: (r) => <b className={Number(r.rest) > 0 ? 'c-bad' : 'muted'}>{money(r.rest)}</b> },
        { key: 'efaktura_status', title: 'E-faktura', render: (r) => (can('sales', 'edit')
          ? <Select aria-label="E-faktura holati" value={r.efaktura_status} onChange={(e) => run(() => api.put(`/sales/invoices/${r.id}`, { efaktura_status: e.target.value }), 'Saqlandi').then(list.reload)} options={Object.entries(EF).map(([value, label]) => ({ value, label }))} />
          : EF[r.efaktura_status]) },
        { key: 'shipping_status', title: 'Jo\'natish', render: (r) => <StatusBadge map={ORDER_STATUS} value={r.shipping_status} /> }
      ]} />
    </Card>
  );
}
