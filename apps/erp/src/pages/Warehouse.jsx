import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, Table, Tabs, date, dateTime, mln, num, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

const STATUS = { available: ['Yetarli', 'ok'], quarantine: ['Karantin (QC)', 'info'], blocked: ['Bloklangan', 'bad'] };

export default function Warehouse() {
  const { can } = useAuth();
  const [tab, setTab] = useState('product');
  const [receipt, setReceipt] = useState(false);
  const [adjust, setAdjust] = useState(null);
  const q = tab === 'product' ? '?type=product' : `?type=material&kind=${tab}`;
  const lots = useFetch(() => api.get(`/warehouse/lots${q}`), [tab]);
  const sum = useFetch(() => api.get('/warehouse/summary'));
  const moves = useFetch(() => api.get('/warehouse/moves'));
  const reload = () => { lots.reload(); sum.reload(); moves.reload(); };

  return (
    <>
      <PageHeader title="Ombor" subtitle="FEFO: muddati yaqin partiya birinchi chiqariladi"
        actions={can('warehouse', 'edit') && <Button onClick={() => setReceipt(true)}>+ Kirim</Button>} />
      {sum.data && (
        <div className="kpis">
          <Kpi label="Tayyor mahsulot" value={`${mln(sum.data.products.value)} so'm`} hint={`${sum.data.products.skus} SKU · ${num(sum.data.products.units)} dona`} />
          <Kpi label="Xomashyo va qadoq" value={`${mln(sum.data.materials_value)} so'm`} />
          <Kpi label="Minimumdan past" value={sum.data.low_stock.length} tone="bad" />
          <Kpi label="Muddati < 90 kun" value={sum.data.expiring.length} tone="warn" />
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'product', label: 'Tayyor mahsulot' }, { value: 'raw', label: 'Xomashyo' }, { value: 'pack', label: 'Qadoq materiallari' }]} />
      <div className="split">
        <div className="main-col">
          <Card pad={false}>
            {lots.loading ? <Spinner /> : (
              <Table rows={lots.data.items} onRow={can('warehouse', 'edit') ? setAdjust : undefined} columns={[
                { key: 'sku', title: 'SKU' },
                { key: 'name', title: 'Nomi', render: (r) => <b>{r.name}</b> },
                { key: 'lot_code', title: 'Partiya' },
                { key: 'qty', title: 'Qoldiq', align: 'right', render: (r) => <b>{num(r.qty)} {r.unit || 'dona'}</b> },
                { key: 'expires_at', title: 'Yaroqlilik', render: (r) => <span className={r.expiring ? 'c-warn strong' : ''}>{date(r.expires_at)}</span> },
                { key: 'location', title: 'Joy' },
                { key: 'status', title: 'Holat', render: (r) => <Badge tone={STATUS[r.status][1]}>{r.expiring && r.status === 'available' ? 'Muddati yaqin' : STATUS[r.status][0]}</Badge> }
              ]} />
            )}
          </Card>
        </div>
        <div className="side-col">
          <Card title="Oxirgi harakatlar">
            <div className="col gap8">
              {(moves.data?.items || []).slice(0, 12).map((m) => (
                <div key={m.id} className="row gap8 small" style={{ alignItems: 'flex-start' }}>
                  <Badge tone={{ in: 'ok', out: 'bad', adjust: 'warn', status: 'info' }[m.type]}>{{ in: 'KIRIM', out: 'CHIQIM', adjust: 'TUZATISH', status: 'HOLAT' }[m.type]}</Badge>
                  <div className="col grow"><b>{m.item_name} · {num(m.qty)}</b><span className="muted">{m.reason} · {m.full_name || ''} · {dateTime(m.created_at)}</span></div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
      {receipt && <Receipt onClose={() => setReceipt(false)} onDone={() => { setReceipt(false); reload(); }} />}
      {adjust && <Adjust lot={adjust} onClose={() => setAdjust(null)} onDone={() => { setAdjust(null); reload(); }} />}
    </>
  );
}

function Receipt({ onClose, onDone }) {
  const mats = useFetch(() => api.get('/catalog/materials'));
  const prods = useFetch(() => api.get('/catalog/products'));
  const [f, setF] = useState({ item_type: 'material', item: '', lot_code: '', qty: '', expires_at: '', location: '', unit_cost: '' });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const items = f.item_type === 'material' ? (mats.data?.items || []).map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` })) : (prods.data?.items || []).map((p) => ({ value: p.id, label: p.name }));
  const save = () => run(async () => {
    await api.post('/warehouse/receipts', {
      item_type: f.item_type, [f.item_type === 'material' ? 'material_id' : 'product_id']: Number(f.item), lot_code: f.lot_code, qty: Number(f.qty),
      expires_at: f.expires_at || null, location: f.location || undefined, unit_cost: f.unit_cost ? Number(f.unit_cost) : undefined
    });
    onDone();
  }, 'Kirim qilindi');
  return (
    <Modal title="Omborga kirim" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Bekor</Button><Button disabled={busy} onClick={save}>Saqlash</Button></>}>
      <div className="form-grid">
        <Field label="Turi"><Select value={f.item_type} onChange={(e) => setF({ ...f, item_type: e.target.value, item: '' })} options={[{ value: 'material', label: 'Xomashyo / qadoq' }, { value: 'product', label: 'Tayyor mahsulot' }]} /></Field>
        <Field label="Nomi"><Select value={f.item} onChange={set('item')} options={[{ value: '', label: 'Tanlang' }, ...items]} /></Field>
        <Field label="Partiya / lot raqami"><Input value={f.lot_code} onChange={set('lot_code')} /></Field>
        <Field label="Miqdor"><Input type="number" value={f.qty} onChange={set('qty')} /></Field>
        <Field label="Yaroqlilik"><Input type="date" value={f.expires_at} onChange={set('expires_at')} /></Field>
        <Field label="Joy"><Input value={f.location} onChange={set('location')} placeholder="C-01" /></Field>
        {f.item_type === 'material' && <Field label="Narx (birlik)"><Input type="number" value={f.unit_cost} onChange={set('unit_cost')} /></Field>}
      </div>
      {f.item_type === 'material' && <p className="small muted">Xomashyo QC tasdiqlaguncha karantinda turadi va ishlab chiqarishga berilmaydi.</p>}
    </Modal>
  );
}

function Adjust({ lot, onClose, onDone }) {
  const [qty, setQty] = useState(lot.qty);
  const [reason, setReason] = useState('Inventarizatsiya');
  const [run, busy] = useAction();
  return (
    <Modal title={`Qoldiqni tuzatish · ${lot.lot_code}`} onClose={onClose}
      footer={<Button disabled={busy} onClick={() => run(async () => { await api.post(`/warehouse/lots/${lot.id}/adjust`, { qty: Number(qty), reason }); onDone(); }, 'Tuzatildi')}>Saqlash</Button>}>
      <p className="small">{lot.name} · hozirgi qoldiq <b>{num(lot.qty)}</b></p>
      <Field label="Haqiqiy qoldiq"><Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
      <Field label="Sabab"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}
