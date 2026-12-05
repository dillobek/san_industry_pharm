import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, money, num, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

export default function Catalog() {
  const [tab, setTab] = useState('products');
  return (
    <>
      <PageHeader title="Mahsulot va retseptlar" subtitle="Narxlar, ulgurji pog'onalar, xomashyo va BOM" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'products', label: 'Mahsulotlar' }, { value: 'materials', label: 'Xomashyo va qadoq' }, { value: 'recipes', label: 'Retseptlar' }]} />
      {tab === 'products' && <Products />}
      {tab === 'materials' && <Materials />}
      {tab === 'recipes' && <Recipes />}
    </>
  );
}

function Products() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/catalog/products'));
  const [edit, setEdit] = useState(null);
  if (list.loading) return <Spinner />;
  return (
    <Card pad={false} title=" " actions={can('production', 'edit') && <Button onClick={() => setEdit({})}>+ Mahsulot</Button>}>
      <Table onRow={can('production', 'edit') ? setEdit : undefined} rows={list.data.items} columns={[
        { key: 'sku', title: 'SKU' },
        { key: 'name', title: 'Nomi', render: (r) => <b>{r.name}</b> },
        { key: 'form', title: 'Shakl', render: (r) => `${r.form} · ${r.volume || ''}` },
        { key: 'pack_size', title: 'Blokda', align: 'right' },
        { key: 'retail_price', title: 'Dona narxi', align: 'right', render: (r) => money(r.retail_price) },
        { key: 'wholesale_price', title: 'Ulgurji', align: 'right', render: (r) => money(r.wholesale_price) },
        { key: 'stock', title: 'Omborda', align: 'right', render: (r) => num(r.stock) },
        { key: 'is_active', title: 'Holat', render: (r) => <Badge tone={r.is_active ? 'ok' : 'mute'}>{r.is_active ? 'Sotuvda' : 'Yopiq'}</Badge> }
      ]} />
      {edit && <ProductForm p={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </Card>
  );
}

function ProductForm({ p, onClose, onDone }) {
  const [f, setF] = useState({
    sku: p.sku || '', name: p.name || '', form: p.form || 'sirop', volume: p.volume || '', pack_size: p.pack_size || 24,
    retail_price: p.retail_price || 0, wholesale_price: p.wholesale_price || 0,
    tiers: (p.wholesale_tiers || []).map((t) => `${t.min_blocks}:${t.price}`).join(', '), description: p.description || '', is_active: p.is_active ?? true
  });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    const body = {
      sku: f.sku, name: f.name, form: f.form, volume: f.volume, pack_size: Number(f.pack_size), retail_price: Number(f.retail_price),
      wholesale_price: Number(f.wholesale_price), description: f.description, is_active: f.is_active === true || f.is_active === 'true',
      wholesale_tiers: f.tiers.split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const [a, b] = s.split(':'); return { min_blocks: Number(a), price: Number(b) }; })
    };
    if (p.id) await api.put(`/catalog/products/${p.id}`, body); else await api.post('/catalog/products', body);
    onDone();
  }, 'Saqlandi');
  return (
    <Modal title={p.id ? p.name : 'Yangi mahsulot'} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Bekor</Button><Button disabled={busy} onClick={save}>Saqlash</Button></>}>
      <div className="form-grid">
        <Field label="SKU"><Input value={f.sku} onChange={set('sku')} /></Field>
        <Field label="Nomi"><Input value={f.name} onChange={set('name')} /></Field>
        <Field label="Shakl"><Select value={f.form} onChange={set('form')} options={['sirop', 'tomchi', 'sprey', 'kapsula', 'boshqa']} /></Field>
        <Field label="Hajm"><Input value={f.volume} onChange={set('volume')} placeholder="100 ml" /></Field>
        <Field label="Blokda (dona)"><Input type="number" value={f.pack_size} onChange={set('pack_size')} /></Field>
        <Field label="Dona narxi"><Input type="number" value={f.retail_price} onChange={set('retail_price')} /></Field>
        <Field label="Ulgurji narx (dona)"><Input type="number" value={f.wholesale_price} onChange={set('wholesale_price')} /></Field>
        <Field label="Holat"><Select value={String(f.is_active)} onChange={set('is_active')} options={[{ value: 'true', label: 'Sotuvda' }, { value: 'false', label: 'Yopiq' }]} /></Field>
      </div>
      <Field label="Ulgurji pog'onalar" hint="blok:narx, vergul bilan. Masalan: 10:30000, 50:29000"><Input value={f.tiers} onChange={set('tiers')} /></Field>
      <Field label="Tavsif"><Input value={f.description} onChange={set('description')} /></Field>
    </Modal>
  );
}

function Materials() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/catalog/materials'));
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ code: '', name: '', kind: 'raw', unit: 'kg', min_qty: 0, unit_cost: 0 });
  const [run, busy] = useAction();
  if (list.loading) return <Spinner />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Card pad={false} title=" " actions={can('warehouse', 'edit') && <Button onClick={() => setOpen(true)}>+ Material</Button>}>
      <Table rows={list.data.items} columns={[
        { key: 'code', title: 'Kod' }, { key: 'name', title: 'Nomi', render: (r) => <b>{r.name}</b> },
        { key: 'kind', title: 'Turi', render: (r) => (r.kind === 'raw' ? 'Xomashyo' : 'Qadoq') },
        { key: 'stock', title: 'Qoldiq', align: 'right', render: (r) => <span className={Number(r.stock) < Number(r.min_qty) ? 'c-bad strong' : ''}>{num(r.stock)} {r.unit}</span> },
        { key: 'min_qty', title: 'Min', align: 'right', render: (r) => num(r.min_qty) },
        { key: 'unit_cost', title: 'Narx (birlik)', align: 'right', render: (r) => money(r.unit_cost) }
      ]} />
      {open && (
        <Modal title="Yangi material" onClose={() => setOpen(false)} footer={<Button disabled={busy} onClick={() => run(async () => {
          await api.post('/catalog/materials', { ...f, min_qty: Number(f.min_qty), unit_cost: Number(f.unit_cost) }); setOpen(false); list.reload();
        }, 'Qo\'shildi')}>Saqlash</Button>}>
          <div className="form-grid">
            <Field label="Kod"><Input value={f.code} onChange={set('code')} /></Field>
            <Field label="Nomi"><Input value={f.name} onChange={set('name')} /></Field>
            <Field label="Turi"><Select value={f.kind} onChange={set('kind')} options={[{ value: 'raw', label: 'Xomashyo' }, { value: 'pack', label: 'Qadoq' }]} /></Field>
            <Field label="O'lchov"><Input value={f.unit} onChange={set('unit')} /></Field>
            <Field label="Minimal qoldiq"><Input type="number" value={f.min_qty} onChange={set('min_qty')} /></Field>
            <Field label="Narx (birlik)"><Input type="number" value={f.unit_cost} onChange={set('unit_cost')} /></Field>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function Recipes() {
  const { can } = useAuth();
  const recipes = useFetch(() => api.get('/catalog/recipes'));
  const products = useFetch(() => api.get('/catalog/products'));
  const materials = useFetch(() => api.get('/catalog/materials'));
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ product_id: '', version: 'v1', batch_size: 6000, items: [{ material_id: '', qty: '' }] });
  const [run, busy] = useAction();
  if (recipes.loading) return <Spinner />;
  return (
    <div className="col gap12">
      {can('production', 'edit') && <div><Button onClick={() => setOpen(true)}>+ Retsept</Button></div>}
      {recipes.data.items.map((r) => (
        <Card key={r.id} title={`${r.product_name} · ${r.version}`} actions={<Badge tone={r.is_active ? 'ok' : 'mute'}>{r.is_active ? 'Faol' : 'Arxiv'}</Badge>}>
          <p className="muted small" style={{ marginTop: 0 }}>{num(r.batch_size)} dona uchun</p>
          <Table rowKey="material_id" rows={r.items} columns={[{ key: 'code', title: 'Kod' }, { key: 'name', title: 'Material' }, { key: 'qty', title: 'Miqdor', align: 'right', render: (x) => `${num(x.qty)} ${x.unit}` }]} />
        </Card>
      ))}
      {open && (
        <Modal wide title="Yangi retsept (avvalgisi arxivga o'tadi)" onClose={() => setOpen(false)} footer={<Button disabled={busy} onClick={() => run(async () => {
          await api.post('/catalog/recipes', {
            product_id: Number(f.product_id), version: f.version, batch_size: Number(f.batch_size),
            items: f.items.filter((i) => i.material_id && i.qty).map((i) => ({ material_id: Number(i.material_id), qty: Number(i.qty) }))
          });
          setOpen(false); recipes.reload();
        }, 'Retsept saqlandi')}>Saqlash</Button>}>
          <div className="form-grid">
            <Field label="Mahsulot"><Select value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })} options={[{ value: '', label: 'Tanlang' }, ...(products.data?.items || []).map((p) => ({ value: p.id, label: p.name }))]} /></Field>
            <Field label="Versiya"><Input value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} /></Field>
            <Field label="Partiya hajmi (dona)"><Input type="number" value={f.batch_size} onChange={(e) => setF({ ...f, batch_size: e.target.value })} /></Field>
          </div>
          {f.items.map((it, i) => (
            <div key={i} className="row gap8">
              <div className="grow"><Select value={it.material_id} onChange={(e) => { const items = [...f.items]; items[i] = { ...it, material_id: e.target.value }; setF({ ...f, items }); }}
                options={[{ value: '', label: 'Material' }, ...(materials.data?.items || []).map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` }))]} /></div>
              <div style={{ width: 140 }}><Input type="number" placeholder="Miqdor" value={it.qty} onChange={(e) => { const items = [...f.items]; items[i] = { ...it, qty: e.target.value }; setF({ ...f, items }); }} /></div>
            </div>
          ))}
          <div><Button variant="ghost" className="btn-sm" onClick={() => setF({ ...f, items: [...f.items, { material_id: '', qty: '' }] })}>+ Qator</Button></div>
        </Modal>
      )}
    </div>
  );
}
