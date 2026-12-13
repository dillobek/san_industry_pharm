import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, Table, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../../api.js';

const PL = { instagram: ['INSTAGRAM', 'bad'], facebook: ['FACEBOOK', 'purple'], telegram: ['TELEGRAM', 'info'], site: ['SAYT', 'ok'], other: ['BOSHQA', 'mute'] };

export default function Campaigns() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/crm/campaigns'));
  const [open, setOpen] = useState(false);
  const [run] = useAction();
  if (list.loading) return <Spinner />;
  const items = list.data.items;
  const t = items.reduce((a, c) => ({ spend: a.spend + Number(c.spend), leads: a.leads + c.leads, orders: a.orders + c.orders, revenue: a.revenue + Number(c.revenue) }), { spend: 0, leads: 0, orders: 0, revenue: 0 });
  return (
    <>
      <PageHeader title="Reklama manbalari" subtitle="Sarf → lid → buyurtma → tushum. Lidlar UTM (utm_campaign) yoki Meta Lead Ads form_id orqali kampaniyaga bog'lanadi."
        actions={can('crm', 'edit') && <Button onClick={() => setOpen(true)}>+ Kampaniya</Button>} />
      <div className="kpis">
        <Kpi label="Reklama sarfi" value={money(t.spend)} />
        <Kpi label="Lidlar" value={t.leads} />
        <Kpi label="O'rtacha lid narxi" value={t.leads ? money(t.spend / t.leads) : '—'} />
        <Kpi label="Buyurtmaga aylandi" value={`${t.orders} · ${t.leads ? Math.round((100 * t.orders) / t.leads) : 0}%`} />
        <Kpi label="Reklamadan tushum" value={money(t.revenue)} />
      </div>
      <Card pad={false}>
        <Table rows={items} columns={[
          { key: 'name', title: 'Kampaniya', render: (r) => <span className="row gap8"><Badge tone={PL[r.platform][1]}>{PL[r.platform][0]}</Badge><b>{r.name}</b></span> },
          { key: 'utm', title: 'UTM / form', render: (r) => <span className="small muted">{r.utm_campaign || r.meta_form_id || '—'}</span> },
          { key: 'spend', title: 'Sarf', align: 'right', render: (r) => (can('crm', 'edit')
            ? <Input type="number" aria-label="Sarf" defaultValue={r.spend} style={{ width: 120, textAlign: 'right' }} onBlur={(e) => Number(e.target.value) !== Number(r.spend) && run(() => api.put(`/crm/campaigns/${r.id}`, { spend: Number(e.target.value) }), 'Saqlandi').then(list.reload)} />
            : money(r.spend)) },
          { key: 'leads', title: 'Lidlar', align: 'right' },
          { key: 'cpl', title: '1 lid narxi', align: 'right', render: (r) => money(r.cpl) },
          { key: 'orders', title: 'Buyurtmalar', align: 'right' },
          { key: 'revenue', title: 'Tushum', align: 'right', render: (r) => <b>{money(r.revenue)}</b> },
          { key: 'romi', title: 'ROMI', align: 'right', render: (r) => (r.romi === null ? '—' : <b className={r.romi >= 0 ? 'c-ok' : 'c-bad'}>{r.romi > 0 ? '+' : ''}{r.romi}%</b>) }
        ]} />
      </Card>
      {open && <NewCampaign onClose={() => setOpen(false)} onDone={() => { setOpen(false); list.reload(); }} />}
    </>
  );
}

function NewCampaign({ onClose, onDone }) {
  const [f, setF] = useState({ platform: 'instagram', name: '', utm_campaign: '', meta_form_id: '', spend: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Yangi kampaniya" onClose={onClose} footer={<Button disabled={busy || !f.name} onClick={() => run(async () => {
      await api.post('/crm/campaigns', { platform: f.platform, name: f.name, utm_campaign: f.utm_campaign || undefined, meta_form_id: f.meta_form_id || undefined, spend: Number(f.spend || 0) }); onDone();
    }, 'Qo\'shildi')}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="Platforma"><Select value={f.platform} onChange={set('platform')} options={Object.keys(PL)} /></Field>
        <Field label="Nomi"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="utm_campaign" hint="Saytdagi formadan kelgan lid shu orqali bog'lanadi"><Input value={f.utm_campaign} onChange={set('utm_campaign')} /></Field>
        <Field label="Meta Lead form ID"><Input value={f.meta_form_id} onChange={set('meta_form_id')} /></Field>
        <Field label="Sarf (so'm)"><Input type="number" value={f.spend} onChange={set('spend')} /></Field>
      </div>
    </Modal>
  );
}
