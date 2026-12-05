import React, { useState } from 'react';
import { Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, Table, dateTime, mln, money, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const CATS = ['Sotuv tushumi', 'Agentdan tushum', 'Xomashyo', 'Qadoq materiallari', 'Ish haqi', 'Marketing va reklama', 'Logistika', 'Kommunal va ijara', 'Soliqlar', 'Boshqa'];

export default function Finance() {
  const { can } = useAuth();
  const acc = useFetch(() => api.get('/finance/accounts'));
  const tx = useFetch(() => api.get('/finance/transactions'));
  const pnl = useFetch(() => api.get('/finance/pnl'));
  const [open, setOpen] = useState(null);
  const total = (acc.data?.items || []).reduce((s, a) => s + Number(a.balance), 0);
  const reload = () => { acc.reload(); tx.reload(); pnl.reload(); };

  return (
    <>
      <PageHeader title="Moliya va kassa" actions={can('finance', 'edit') && <>
        <Button variant="ghost" onClick={() => setOpen('out')}>− Chiqim</Button><Button onClick={() => setOpen('in')}>+ Kirim</Button></>} />
      <div className="kpis">
        <Kpi label="Umumiy pul qoldig'i" value={`${mln(total)} so'm`} />
        {(acc.data?.items || []).map((a) => <Kpi key={a.id} label={a.name} value={`${money(a.balance)}`} />)}
      </div>
      <div className="split">
        <div className="main-col">
          <Card title="Kassa jurnali" pad={false}>
            {tx.loading ? <Spinner /> : <Table rows={tx.data.items} columns={[
              { key: 'created_at', title: 'Sana', render: (r) => <span className="muted">{dateTime(r.created_at)}</span> },
              { key: 'description', title: 'Izoh', render: (r) => <b>{r.description || r.category}</b> },
              { key: 'category', title: 'Modda' },
              { key: 'account_name', title: 'Hisob' },
              { key: 'amount', title: 'Summa', align: 'right', render: (r) => <b className={r.direction === 'in' ? 'c-ok' : 'c-bad'}>{r.direction === 'in' ? '+' : '−'}{money(r.amount)}</b> }
            ]} />}
          </Card>
        </div>
        <div className="side-col">
          {pnl.data && (
            <Card title="Foyda va zarar · shu oy">
              <div className="col gap8">
                {[['Daromad', pnl.data.revenue], ['Mahsulot tannarxi', -pnl.data.cogs], ['Yalpi foyda', pnl.data.gross, true], ['Operatsion xarajatlar', -pnl.data.opex], ['Sof foyda (soliqqacha)', pnl.data.net, true]].map(([l, v, b]) => (
                  <div key={l} className="row between" style={{ fontWeight: b ? 800 : 600, borderBottom: '1px solid var(--line2)', paddingBottom: 6 }}><span>{l}</span><span className={v < 0 ? 'c-bad' : ''}>{money(v)}</span></div>
                ))}
                {pnl.data.expenses.map((e) => <div key={e.category} className="row between small muted"><span>{e.category}</span><span>{money(e.amount)}</span></div>)}
              </div>
            </Card>
          )}
        </div>
      </div>
      {open && <TxModal direction={open} accounts={acc.data?.items || []} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function TxModal({ direction, accounts, onClose, onDone }) {
  const [f, setF] = useState({ account_id: accounts[0]?.id || '', amount: '', category: direction === 'in' ? 'Sotuv tushumi' : 'Xomashyo', description: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={direction === 'in' ? 'Kirim' : 'Chiqim'} onClose={onClose} footer={<Button disabled={busy} onClick={() => run(async () => {
      await api.post('/finance/transactions', { ...f, direction, account_id: Number(f.account_id), amount: Number(f.amount) }); onDone();
    }, 'Saqlandi')}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="Hisob"><Select value={f.account_id} onChange={set('account_id')} options={accounts.map((a) => ({ value: a.id, label: a.name }))} /></Field>
        <Field label="Summa"><Input type="number" value={f.amount} onChange={set('amount')} /></Field>
        <Field label="Modda"><Select value={f.category} onChange={set('category')} options={CATS} /></Field>
      </div>
      <Field label="Izoh"><Input value={f.description} onChange={set('description')} /></Field>
    </Modal>
  );
}
