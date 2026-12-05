import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, Table, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const time = (v) => (v ? new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—');

export default function Employees() {
  const { can } = useAuth();
  const data = useFetch(() => api.get('/employees'));
  const [open, setOpen] = useState(false);
  const [run] = useAction();
  if (data.loading) return <Spinner />;
  const d = data.data;
  const edit = can('employees', 'edit');
  return (
    <>
      <PageHeader title="Xodimlar" actions={edit && <Button onClick={() => setOpen(true)}>+ Xodim</Button>} />
      <div className="kpis">
        {d.departments.map((x) => <Kpi key={x.department} label={x.department} value={x.total} hint={`bugun keldi: ${x.present}/${x.total}`} tone={x.present < x.total ? 'bad' : undefined} />)}
        <Kpi label="Ish haqi fondi (oy)" value={money(Number(d.payroll.salary) + Number(d.payroll.piece) + Number(d.payroll.bonus))} />
      </div>
      <Card pad={false}>
        <Table rows={d.items} columns={[
          { key: 'full_name', title: 'Xodim', render: (r) => <div className="col"><b>{r.full_name}</b><span className="muted small">{r.position}</span></div> },
          { key: 'department', title: 'Bo\'lim' },
          { key: 'shift', title: 'Smena', render: (r) => r.shift || '—' },
          { key: 'check_in', title: 'Keldi', render: (r) => time(r.check_in) },
          { key: 'check_out', title: 'Ketdi', render: (r) => time(r.check_out) },
          { key: 'role_name', title: 'Tizimdagi rol', render: (r) => r.role_name || <span className="muted">akkauntsiz</span> },
          { key: 'salary', title: 'Oylik', align: 'right', render: (r) => money(r.salary) },
          { key: 'act', title: '', render: (r) => edit && (!r.check_in
            ? <Button className="btn-sm" variant="ghost" onClick={(e) => { e.stopPropagation(); run(() => api.post(`/employees/${r.id}/attendance`, { action: 'in' })).then(data.reload); }}>Keldi</Button>
            : !r.check_out ? <Button className="btn-sm" variant="ghost" onClick={(e) => { e.stopPropagation(); run(() => api.post(`/employees/${r.id}/attendance`, { action: 'out' })).then(data.reload); }}>Ketdi</Button>
              : <Badge tone="ok">Yakunlandi</Badge>) }
        ]} />
      </Card>
      {open && <NewEmployee onClose={() => setOpen(false)} onDone={() => { setOpen(false); data.reload(); }} />}
    </>
  );
}

function NewEmployee({ onClose, onDone }) {
  const [f, setF] = useState({ full_name: '', position: '', department: 'Ishlab chiqarish', shift: '', pay_type: 'salary', salary: '', hired_at: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Yangi xodim" onClose={onClose} footer={<Button disabled={busy} onClick={() => run(async () => {
      await api.post('/employees', { ...f, salary: Number(f.salary || 0), hired_at: f.hired_at || undefined, shift: f.shift || undefined }); onDone();
    }, 'Qo\'shildi')}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="F.I.Sh"><Input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Lavozim"><Input value={f.position} onChange={set('position')} /></Field>
        <Field label="Bo'lim"><Select value={f.department} onChange={set('department')} options={['Ishlab chiqarish', 'Ombor', 'Laboratoriya (QC)', 'Sotuv', 'Logistika', 'Ofis']} /></Field>
        <Field label="Smena"><Input value={f.shift} onChange={set('shift')} placeholder="1-smena, 5/2" /></Field>
        <Field label="To'lov turi"><Select value={f.pay_type} onChange={set('pay_type')} options={[{ value: 'salary', label: 'Oklad' }, { value: 'piece', label: 'Ishbay' }, { value: 'bonus', label: 'Bonus (sotuvdan)' }]} /></Field>
        <Field label="Oylik"><Input type="number" value={f.salary} onChange={set('salary')} /></Field>
        <Field label="Ishga kirgan sana"><Input type="date" value={f.hired_at} onChange={set('hired_at')} /></Field>
      </div>
    </Modal>
  );
}
