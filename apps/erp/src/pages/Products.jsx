import React, { useMemo, useRef, useState } from 'react';
import { Badge, Button, Card, Field, Input, Kpi, Modal, PageHeader, Select, Spinner, Table, Textarea, money, num, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';
import { Icon } from '../icons.jsx';

const FORMS = [['sirop', 'Sirop'], ['tomchi', 'Tomchi'], ['sprey', 'Sprey'], ['kapsula', 'Kapsula'], ['boshqa', 'Boshqa']];
const FORM_LABEL = Object.fromEntries(FORMS);

/** Mahsulotlar va narxlar: do'kon (WebApp, sayt) va agentlar ko'radigan katalog shu yerdan boshqariladi */
export default function Products() {
  const { can } = useAuth();
  const edit = can('products', 'edit');
  const list = useFetch(() => api.get('/catalog/products'));
  const [view, setView] = useState(() => localStorage.getItem('farm.admin.products.view') || 'grid');
  const [q, setQ] = useState('');
  const [form, setForm] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(null);
  const [run] = useAction();

  const items = list.data?.items || [];
  const shown = useMemo(() => items.filter((p) =>
    (!q || `${p.name} ${p.sku}`.toLowerCase().includes(q.toLowerCase()))
    && (!form || p.form === form)
    && (!status || (status === 'on' ? p.is_active : !p.is_active)))
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name)), [items, q, form, status]); // sotuvdagilar oldinda

  const pickView = (v) => { setView(v); localStorage.setItem('farm.admin.products.view', v); };
  const toggle = (p) => run(async () => { await api.put(`/catalog/products/${p.id}`, { is_active: !p.is_active }); list.reload(); },
    p.is_active ? 'Sotuvdan olindi' : 'Sotuvga chiqarildi');

  if (list.loading && !list.data) return <Spinner />;
  const active = items.filter((p) => p.is_active).length;
  const out = items.filter((p) => p.is_active && Number(p.stock) <= 0).length;

  return (
    <>
      <PageHeader title="Mahsulotlar va narxlar" subtitle="Do'kon, Telegram WebApp va agentlar ko'radigan katalog: narx, ulgurji pog'onalar, rasm va sotuvdagi holati"
        actions={edit && <Button onClick={() => setOpen({})}><Icon name="plus" size={16} stroke={2.2} />Yangi mahsulot</Button>} />

      <div className="kpis">
        <Kpi label="Jami mahsulotlar" value={num(items.length)} />
        <Kpi label="Sotuvda" value={num(active)} hint={`${items.length - active} tasi yopiq`} />
        <Kpi label="Omborda tugagan" value={num(out)} tone={out ? 'bad' : undefined} hint="sotuvda, lekin qoldiq 0" />
        <Kpi label="O'rtacha dona narxi" value={`${money(items.length ? items.reduce((s, p) => s + Number(p.retail_price), 0) / items.length : 0)} so'm`} />
      </div>

      <Card>
        <div className="filters">
          <Field label="Qidirish"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nomi yoki SKU" /></Field>
          <Field label="Shakl"><Select value={form} onChange={(e) => setForm(e.target.value)} options={[{ value: '', label: 'Hammasi' }, ...FORMS.map(([v, l]) => ({ value: v, label: l }))]} /></Field>
          <Field label="Holat"><Select value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'Hammasi' }, { value: 'on', label: 'Sotuvda' }, { value: 'off', label: 'Yopiq' }]} /></Field>
          <span className="grow" />
          <div className="seg" role="group" aria-label="Ko'rinish">
            <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => pickView('grid')}>Kartalar</button>
            <button className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => pickView('table')}>Jadval</button>
          </div>
        </div>
      </Card>

      {view === 'grid' ? (
        <div className="pgrid">
          {shown.map((p) => (
            <div key={p.id} className={`card pcard${p.is_active ? '' : ' off'}`} role="button" tabIndex={0}
              onClick={() => setOpen(p)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(p))}>
              <div className="pimg">
                {p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <Icon name="image" size={34} stroke={1.4} />}
                {Number(p.stock) <= 0 && <Badge tone="bad">Omborda yo'q</Badge>}
              </div>
              <div className="pbody">
                <div className="row gap8 between"><span className="pname">{p.name}</span>
                  <button className="switch" role="switch" aria-checked={p.is_active} aria-label={`${p.name}: sotuvda`} disabled={!edit}
                    onClick={(e) => { e.stopPropagation(); toggle(p); }} />
                </div>
                <span className="small muted">{FORM_LABEL[p.form] || p.form}{p.volume ? ` · ${p.volume}` : ''} · blokda {p.pack_size} dona · {p.sku}</span>
                <div className="row between" style={{ marginTop: 4 }}>
                  <span><b style={{ fontSize: 16 }}>{money(p.retail_price)}</b> <span className="small muted">so'm</span></span>
                  <span className="small muted">ulgurji {money(p.wholesale_price)}</span>
                </div>
                <span className="small muted">Omborda: <b style={{ color: 'var(--text)' }}>{num(p.stock)}</b> dona{(p.wholesale_tiers || []).length ? ` · ${p.wholesale_tiers.length} pog'ona` : ''}</span>
              </div>
            </div>
          ))}
          {!shown.length && <div className="card empty-state" style={{ gridColumn: '1 / -1' }}><Icon name="box" size={28} />Mahsulot topilmadi</div>}
        </div>
      ) : (
        <Card pad={false}>
          <Table onRow={setOpen} rows={shown} columns={[
            { key: 'sku', title: 'SKU' },
            { key: 'name', title: 'Nomi', render: (r) => <b>{r.name}</b> },
            { key: 'form', title: 'Shakl', render: (r) => `${FORM_LABEL[r.form] || r.form}${r.volume ? ` · ${r.volume}` : ''}` },
            { key: 'pack_size', title: 'Blokda', align: 'right' },
            { key: 'retail_price', title: 'Dona narxi', align: 'right', render: (r) => money(r.retail_price) },
            { key: 'wholesale_price', title: 'Ulgurji', align: 'right', render: (r) => money(r.wholesale_price) },
            { key: 'stock', title: 'Omborda', align: 'right', render: (r) => <span className={Number(r.stock) <= 0 ? 'c-bad' : ''}>{num(r.stock)}</span> },
            { key: 'is_active', title: 'Sotuvda', render: (r) => (
              <button className="switch" role="switch" aria-checked={r.is_active} aria-label={`${r.name}: sotuvda`} disabled={!edit}
                onClick={(e) => { e.stopPropagation(); toggle(r); }} />) }
          ]} />
        </Card>
      )}

      {open && <ProductForm p={open} readOnly={!edit} onClose={() => setOpen(null)} onDone={() => { setOpen(null); list.reload(); }} />}
    </>
  );
}

/** Rasmni brauzerda kichraytiradi (uzun tomoni 1200px, WEBP/JPEG) — server va mijozlar trafigi tejaladi */
async function shrinkImage(file, max = 1200) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Faqat JPG, PNG yoki WEBP rasm');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const enc = (type, q) => new Promise((ok) => c.toBlob(ok, type, q));
  let blob = await enc('image/webp', 0.86);
  if (!blob || blob.type !== 'image/webp') blob = await enc('image/jpeg', 0.86);
  if (blob.size > 5 * 1024 * 1024) throw new Error('Rasm juda katta');
  return blob;
}

function ImagePicker({ value, onChange, readOnly }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [run, busy] = useAction();
  const pick = (file) => file && run(async () => {
    const r = await api.upload(`/media?name=${encodeURIComponent(file.name)}`, await shrinkImage(file));
    onChange(r.url);
  }, 'Rasm yuklandi');
  return (
    <div className="col gap8">
      <div className={`card img-drop${over ? ' over' : ''}`} style={{ overflow: 'hidden' }}
        onDragOver={(e) => { if (readOnly) return; e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!readOnly) pick(e.dataTransfer.files[0]); }}>
        <div className="pimg" style={{ aspectRatio: '3 / 4', background: 'var(--fill)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--faint)' }}>
          {busy ? <Spinner /> : value ? <img src={value} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <span className="col" style={{ alignItems: 'center', gap: 6 }}><Icon name="image" size={34} stroke={1.4} />{!readOnly && <span className="small">Rasmni shu yerga tashlang</span>}</span>}
        </div>
      </div>
      {!readOnly && (
        <div className="row gap8">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
          <Button variant="ghost" className="btn-sm grow" disabled={busy} onClick={() => input.current.click()}><Icon name="image" size={15} />{value ? 'Rasmni almashtirish' : 'Rasm yuklash'}</Button>
          {value && <Button variant="ghost" className="btn-sm" disabled={busy} onClick={() => onChange('')}>Olib tashlash</Button>}
        </div>
      )}
    </div>
  );
}

function ProductForm({ p, readOnly, onClose, onDone }) {
  const [f, setF] = useState({
    sku: p.sku || '', name: p.name || '', form: p.form || 'sirop', volume: p.volume || '', pack_size: p.pack_size || 24,
    retail_price: p.retail_price || '', wholesale_price: p.wholesale_price || '', description: p.description || '',
    image_url: p.image_url || '', is_active: p.is_active ?? true,
    tiers: (p.wholesale_tiers || []).map((t) => ({ min_blocks: t.min_blocks, price: t.price }))
  });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setTier = (i, k, v) => setF({ ...f, tiers: f.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) });

  const save = () => run(async () => {
    if (f.name.trim().length < 2 || !f.sku.trim()) throw new Error('Nomi va SKU kiritilishi shart');
    const tiers = f.tiers.filter((t) => Number(t.min_blocks) > 0 && Number(t.price) > 0)
      .map((t) => ({ min_blocks: Number(t.min_blocks), price: Number(t.price) })).sort((a, b) => a.min_blocks - b.min_blocks);
    const body = {
      sku: f.sku.trim(), name: f.name.trim(), form: f.form, volume: f.volume.trim(), pack_size: Number(f.pack_size),
      retail_price: Number(f.retail_price || 0), wholesale_price: Number(f.wholesale_price || 0), wholesale_tiers: tiers,
      description: f.description.trim(), image_url: f.image_url.trim() || null, is_active: f.is_active
    };
    if (p.id) await api.put(`/catalog/products/${p.id}`, body); else await api.post('/catalog/products', body);
    onDone();
  }, 'Saqlandi');

  return (
    <Modal wide title={p.id ? p.name : 'Yangi mahsulot'} onClose={onClose}
      footer={readOnly ? <Button variant="ghost" onClick={onClose}>Yopish</Button>
        : <><Button variant="ghost" onClick={onClose}>Bekor qilish</Button><Button disabled={busy} onClick={save}>Saqlash</Button></>}>
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} className="col gap16">
        <div className="pform">
          <div className="col gap12" style={{ minWidth: 0 }}>
            <div className="form-grid">
              <Field label="Nomi"><Input value={f.name} onChange={set('name')} /></Field>
              <Field label="SKU"><Input value={f.sku} onChange={set('sku')} /></Field>
              <Field label="Shakl"><Select value={f.form} onChange={set('form')} options={FORMS.map(([v, l]) => ({ value: v, label: l }))} /></Field>
              <Field label="Hajm"><Input value={f.volume} onChange={set('volume')} placeholder="100 ml" /></Field>
              <Field label="Blokda (dona)"><Input type="number" min="1" value={f.pack_size} onChange={set('pack_size')} /></Field>
            </div>
            <div className="form-grid">
              <Field label="Dona narxi (so'm)"><Input type="number" min="0" value={f.retail_price} onChange={set('retail_price')} /></Field>
              <Field label="Ulgurji dona narxi (so'm)"><Input type="number" min="0" value={f.wholesale_price} onChange={set('wholesale_price')} /></Field>
            </div>
            <div className="col gap8">
              <div className="row between"><b className="small">Ulgurji pog'onalar</b>
                {!readOnly && <button type="button" className="link small" onClick={() => setF({ ...f, tiers: [...f.tiers, { min_blocks: '', price: '' }] })}>+ Pog'ona qo'shish</button>}</div>
              {!f.tiers.length && <span className="small muted">Pog'ona yo'q — barcha ulgurji buyurtmalar bir narxda.</span>}
              {f.tiers.map((t, i) => (
                <div key={i} className="tier-row">
                  <Field label={i === 0 ? 'Blokdan boshlab' : undefined}><Input type="number" min="1" value={t.min_blocks} onChange={(e) => setTier(i, 'min_blocks', e.target.value)} aria-label="Blokdan boshlab" /></Field>
                  <Field label={i === 0 ? 'Dona narxi' : undefined}><Input type="number" min="0" value={t.price} onChange={(e) => setTier(i, 'price', e.target.value)} aria-label="Dona narxi" /></Field>
                  {!readOnly && <button type="button" className="icon-btn" aria-label="Pog'onani o'chirish" onClick={() => setF({ ...f, tiers: f.tiers.filter((_, j) => j !== i) })}>×</button>}
                </div>
              ))}
            </div>
            <Field label="Tavsif"><Textarea value={f.description} onChange={set('description')} rows={3} /></Field>
          </div>
          <div className="col gap12 pform-side">
            <ImagePicker value={f.image_url} readOnly={readOnly} onChange={(url) => setF((x) => ({ ...x, image_url: url }))} />
            <div className="row between card" style={{ padding: '12px 14px' }}>
              <span className="col"><b>Sotuvda</b><span className="small muted">Do'kon va botda ko'rinadi</span></span>
              <button type="button" className="switch" role="switch" aria-checked={f.is_active} aria-label="Sotuvda" onClick={() => setF({ ...f, is_active: !f.is_active })} />
            </div>
            {p.id && <span className="small muted">Omborda: <b>{num(p.stock)}</b> dona</span>}
          </div>
        </div>
      </fieldset>
    </Modal>
  );
}
