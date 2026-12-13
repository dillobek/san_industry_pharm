import React from 'react';
import { Link } from 'react-router-dom';
import { Alert, Card, CHANNEL, Kpi, PageHeader, Spinner, date, mln, num, useAuth, useFetch } from '@farm/shared';
import { NAV } from '../shell.jsx';
import { Icon } from '../icons.jsx';
import { api } from '../api.js';

export default function Dashboard() {
  const { can } = useAuth();
  const { data: d, loading } = useFetch(() => api.get('/dashboard'));
  if (loading || !d) return <Spinner />;
  const maxDay = Math.max(1, ...(d.production_week || []).map((x) => Math.max(Number(x.produced), Number(x.planned))));
  const maxCh = Math.max(1, ...(d.channels || []).map((c) => Number(c.total)));
  return (
    <>
      <PageHeader title="Bosh panel" subtitle={new Date().toLocaleDateString('uz-UZ', { weekday: 'long', day: 'numeric', month: 'long' })} />
      <div className="kpis">
        {d.production && <Kpi label="Bugun ishlab chiqarildi" value={`${num(d.production.today)} dona`} hint={`${d.production.active} faol partiya · ${d.production.in_qc} tasi QC'da`} />}
        {d.stock && <Kpi label="Tayyor mahsulot ombori" value={`${mln(d.stock.value)} so'm`} hint={`${num(d.stock.units)} dona`} />}
        {d.sales && <Kpi label="Sotuv (shu oy)" value={`${mln(d.sales.month)} so'm`} hint={`${d.sales.new_orders} ta yangi buyurtma`} />}
        {d.sales && <Kpi label="Debitorlik" value={`${mln(d.sales.receivables)} so'm`} tone="bad" />}
      </div>
      <div className="split">
        {d.production_week && (
          <div className="main-col">
            <Card title="Ishlab chiqarish: reja va fakt, 7 kun">
              <div className="row gap12" style={{ alignItems: 'flex-end', height: 220 }}>
                {d.production_week.map((x) => (
                  <div key={x.day} className="col gap4 grow" style={{ alignItems: 'center' }}>
                    <div className="row gap4" style={{ alignItems: 'flex-end', height: 190 }}>
                      <div title={`Fakt: ${x.produced}`} style={{ width: 16, borderRadius: '4px 4px 0 0', background: 'var(--g700)', height: (190 * x.produced) / maxDay }} />
                      <div title={`Reja: ${x.planned}`} style={{ width: 16, borderRadius: '4px 4px 0 0', background: 'var(--g100)', height: (190 * x.planned) / maxDay }} />
                    </div>
                    <span className="small muted">{date(x.day).slice(0, 5)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
        <div className="side-col col gap12">
          <Card title="Diqqat talab qiladi">
            <div className="col gap8">
              {(d.low_materials || []).map((m) => <Alert key={m.name} tone="bad"><b>{m.name}</b>: {num(m.stock)} {m.unit} qoldi (min {num(m.min_qty)})</Alert>)}
              {(d.expiring || []).map((l) => <Alert key={l.lot_code} tone="warn"><b>{l.lot_code}</b> · {l.name}: muddati {date(l.expires_at)}</Alert>)}
              {d.qc_pending > 0 && <Alert tone="info"><Link to="/qc">{d.qc_pending} ta namuna QC kutmoqda</Link></Alert>}
              {d.approvals_pending > 0 && <Alert tone="info"><Link to="/agents">{d.approvals_pending} ta agent so'rovi tasdiq kutmoqda</Link></Alert>}
              {d.new_leads > 0 && <Alert tone="ok">{d.new_leads} ta yangi lid (CRM)</Alert>}
            </div>
          </Card>
          {d.channels && (
            <Card title="Sotuv kanallari, shu oy">
              <div className="col gap12">
                {d.channels.map((c) => (
                  <div key={c.channel} className="col gap4">
                    <div className="row between small"><b>{CHANNEL[c.channel]}</b><b>{mln(c.total)}</b></div>
                    <div className="bar"><i style={{ width: `${(100 * c.total) / maxCh}%` }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
      <h2 style={{ marginTop: 6 }}>Bo'limlar</h2>
      <div className="section-grid">
        {NAV.filter((g) => g.group !== 'Asosiy').flatMap((g) => g.items.filter((i) => !i.module || can(i.module)).map((i) => (
          <Link key={i.to} to={i.to} className="card section-link">
            <span className="stat-ic tone-brand"><Icon name={i.icon} size={17} /></span>
            <span className="col"><b>{i.label}</b><span className="muted">{g.group}</span></span>
          </Link>
        )))}
      </div>
    </>
  );
}
