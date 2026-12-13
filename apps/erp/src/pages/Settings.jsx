import React, { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Table, Tabs, dateTime, toast, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

export default function Settings() {
  const [tab, setTab] = useState('secrets');
  return (
    <>
      <PageHeader title="Sozlamalar" subtitle="Integratsiya kalitlari, OTP, rollar va huquqlar" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'secrets', label: 'Integratsiyalar (kalitlar)' }, { value: 'general', label: 'OTP va umumiy' },
        { value: 'roles', label: 'Rollar va huquqlar' }, { value: 'audit', label: 'Audit jurnali' }
      ]} />
      {tab === 'secrets' && <Secrets />}
      {tab === 'general' && <General />}
      {tab === 'roles' && <Roles />}
      {tab === 'audit' && <Audit />}
    </>
  );
}

function Secrets() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/admin/secrets'));
  if (list.loading) return <Spinner />;
  const groups = list.data.items.reduce((g, s) => ({ ...g, [s.group]: [...(g[s.group] || []), s] }), {});
  return (
    <>
      <Alert tone="info">
        Kalitlar bazada <b>AES-256-GCM</b> bilan shifrlangan holda saqlanadi va bu yerda hech qachon qayta ko'rsatilmaydi. Faqat
        o'rnatilgan-o'rnatilmaganini va barmoq izini (fingerprint) ko'rasiz. O'zgartirish uchun yangi qiymatni kiriting.
      </Alert>
      <TelegramStatus />
      <BigOrderGroup />
      {Object.entries(groups).map(([g, items]) => (
        <Card key={g} title={g}>
          <div className="col gap12">{items.map((s) => <SecretRow key={s.key} s={s} editable={can('settings', 'edit') && !s.system} onDone={list.reload} />)}</div>
        </Card>
      ))}
    </>
  );
}

function SecretRow({ s, editable, onDone }) {
  const [v, setV] = useState('');
  const [run, busy] = useAction();
  return (
    <div className="row gap12 wrap" style={{ borderBottom: '1px solid var(--line2)', paddingBottom: 12 }}>
      <div className="col" style={{ flex: '1 1 260px' }}>
        <b>{s.label}</b>
        <span className="small muted"><code>{s.key}</code> · {s.is_set ? <>o'rnatilgan, fp <code>{s.fingerprint}</code> · {dateTime(s.updated_at)}{s.updated_by ? ` · ${s.updated_by}` : ''}</> : 'kiritilmagan'}</span>
      </div>
      <Badge tone={s.is_set ? 'ok' : 'warn'}>{s.is_set ? 'O\'RNATILGAN' : 'YO\'Q'}</Badge>
      {editable && (
        <div className="row gap8" style={{ flex: '1 1 340px' }}>
          <Input type="password" autoComplete="new-password" aria-label={s.label} placeholder={s.is_set ? 'Yangi qiymat' : 'Qiymat'} value={v} onChange={(e) => setV(e.target.value)} />
          <Button className="btn-sm" disabled={busy || !v} onClick={() => run(async () => {
            const r = await api.put(`/admin/secrets/${s.key}`, { value: v });
            setV(''); onDone();
            if (r.telegram) toast(r.telegram.ok ? `Bot ulandi: @${r.telegram.bot?.username}` : `Bot: ${r.telegram.error || r.telegram.problems?.join('; ')}`, r.telegram.ok ? 'ok' : 'bad');
            window.dispatchEvent(new Event('tg-status'));
          }, 'Shifrlab saqlandi')}>Saqlash</Button>
          {s.is_set && <Button className="btn-sm" variant="danger" disabled={busy} onClick={() => window.confirm('Kalit o\'chirilsinmi?') && run(async () => { await api.put(`/admin/secrets/${s.key}`, { value: '' }); onDone(); }, 'O\'chirildi')}>O'chirish</Button>}
        </div>
      )}
    </div>
  );
}

function BigOrderGroup() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/admin/settings'));
  const [val, setVal] = useState('');
  const [run, busy] = useAction();
  useEffect(() => {
    const s = list.data?.items.find((i) => i.key === 'telegram.big_order_chat_id');
    setVal(s?.value || '');
  }, [list.data]);
  const edit = can('settings', 'edit');
  return (
    <Card title="Katta buyurtmalar guruhi" actions={edit && val && (
      <Button className="btn-sm" variant="ghost" disabled={busy} onClick={() => run(() => api.post('/admin/telegram/test-group'), 'Sinov xabari yuborildi')}>Sinov xabari</Button>)}>
      <div className="col gap12">
        <span className="small muted">
          WebApp'dagi "Ko'proq buyurtma berish" formasi shu guruhga yuboriladi. Botni guruhga qo'shing, guruhda <b>/chatid</b> deb yozing
          va bot ko'rsatgan raqamni shu yerga kiriting.
        </span>
        <div className="row gap8 wrap" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 320px' }}>
            <Field label="Guruh ID (masalan -1001234567890)">
              <Input disabled={!edit || list.loading} value={val} onChange={(e) => setVal(e.target.value.trim())} placeholder="-100..." />
            </Field>
          </div>
          {edit && <Button className="btn-sm" disabled={busy} onClick={() => run(async () => {
            await api.put('/admin/settings/telegram.big_order_chat_id', { value: val });
            list.reload();
          }, 'Saqlandi')}>Saqlash</Button>}
        </div>
      </div>
    </Card>
  );
}

function TelegramStatus() {
  const { can } = useAuth();
  const st = useFetch(() => api.get('/admin/telegram/status'));
  const [run, busy] = useAction();
  useEffect(() => { const h = () => st.reload(); window.addEventListener('tg-status', h); return () => window.removeEventListener('tg-status', h); }, [st.reload]); // eslint-disable-line
  const d = st.data;
  return (
    <Card title="Telegram bot holati" actions={can('settings', 'edit') && (
      <Button className="btn-sm" disabled={busy} onClick={() => run(async () => {
        const r = await api.post('/admin/telegram/setup');
        st.reload();
        if (!r.ok && r.error) throw new Error(r.error);
      }, 'Bot qayta ulandi')}>Ulash / tekshirish</Button>)}>
      {st.loading && !d ? <Spinner /> : !d ? null : d.error && !d.bot ? <Alert tone="warn">{d.error}</Alert> : (
        <div className="col gap8">
          <div className="row gap12 wrap">
            <Badge tone={d.ok ? 'ok' : 'warn'}>{d.ok ? 'ISHLAYAPTI' : 'DIQQAT'}</Badge>
            <span><b>@{d.bot?.username}</b> · rejim: <b>{d.mode === 'polling' ? 'polling (server o\'zi so\'raydi)' : 'webhook'}</b></span>
            {d.polling?.last_update_at && <span className="small muted">oxirgi xabar: {dateTime(d.polling.last_update_at)}</span>}
          </div>
          {d.mode === 'webhook' && <span className="small muted">Webhook: {d.webhook?.url || 'o\'rnatilmagan'}</span>}
          {(d.problems || []).map((p) => <Alert key={p} tone="warn">{p}</Alert>)}
        </div>
      )}
    </Card>
  );
}

const SETTING_META = {
  'company.name': { label: 'Korxona nomi' },
  'otp.provider': { label: 'OTP yuborish usuli', options: [{ value: 'eskiz', label: 'SMS (Eskiz.uz)' }, { value: 'telegram', label: 'Telegram bot (bog\'langan bo\'lsa), aks holda SMS' }] },
  'otp.ttl_seconds': { label: 'OTP amal qilish muddati (soniya)', number: true },
  'otp.max_attempts': { label: 'OTP urinishlar soni', number: true },
  'otp.resend_seconds': { label: 'Qayta yuborish oralig\'i (soniya)', number: true },
  'otp.message_template': { label: 'SMS matni ({code} — kod o\'rni; Eskiz\'da tasdiqlangan shablon bilan bir xil bo\'lsin)' },
  'auth.access_ttl_minutes': { label: 'Access token muddati (daqiqa)', number: true },
  'auth.refresh_ttl_days': { label: 'Sessiya muddati (kun)', number: true },
  'telegram.mode': { label: 'Telegram bot rejimi', options: [{ value: 'polling', label: 'Polling — server o\'zi so\'raydi (tavsiya, HTTPS shart emas)' }, { value: 'webhook', label: 'Webhook — Telegram API manziliga yuboradi (HTTPS kerak)' }] },
  'telegram.webapp_url': { label: 'Telegram WebApp manzili (masalan https://web.sanindustrypharm.uz/tg/)' },
  'app.public_api_url': { label: 'API manzili — faqat webhook uchun (masalan https://api.sanindustrypharm.uz)' },
  'orders.delivery_fee_piece': { label: 'Donalab buyurtma yetkazish narxi', number: true },
  'orders.delivery_fee_block': { label: 'Ulgurji buyurtma yetkazish narxi', number: true },
  'orders.free_delivery_blocks': { label: 'Bepul yetkazish (blokdan boshlab)', number: true }
};

function General() {
  const { can } = useAuth();
  const list = useFetch(() => api.get('/admin/settings'));
  const [vals, setVals] = useState({});
  const [run, busy] = useAction();
  useEffect(() => { if (list.data) setVals(Object.fromEntries(list.data.items.map((s) => [s.key, s.value]))); }, [list.data]);
  if (list.loading) return <Spinner />;
  const edit = can('settings', 'edit');
  return (
    <Card>
      <div className="col gap12">
        {Object.entries(SETTING_META).map(([k, m]) => (
          <div key={k} className="row gap8 wrap" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 380px' }}>
              <Field label={m.label}>
                {m.options
                  ? <Select disabled={!edit} value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} options={m.options} />
                  : <Input disabled={!edit} type={m.number ? 'number' : 'text'} value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: m.number ? Number(e.target.value) : e.target.value })} />}
              </Field>
            </div>
            {edit && <Button className="btn-sm" variant="ghost" disabled={busy} onClick={() => run(async () => {
              const r = await api.put(`/admin/settings/${k}`, { value: vals[k] });
              if (r.telegram && !r.telegram.ok) toast(`Bot: ${r.telegram.error || r.telegram.problems?.join('; ')}`, 'bad');
            }, 'Saqlandi')}>Saqlash</Button>}
          </div>
        ))}
      </div>
    </Card>
  );
}

const LVL = { edit: ['TAHR', 'var(--g700)', '#fff'], view: ["KO'R", 'var(--g100)', 'var(--g900)'], none: ['', '#EEF2EF', 'var(--ink2)'] };
const MOD_LABEL = { production: 'Ishlab chiqarish', warehouse: 'Ombor', qc: 'Sifat nazorati', sales: 'Sotuv', agents: 'Agentlar', finance: 'Moliya', logistics: 'Logistika', employees: 'Xodimlar', reports: 'Hisobotlar', crm: 'CRM', settings: 'Sozlamalar', users: 'Foydalanuvchilar' };

function Roles() {
  const { can } = useAuth();
  const data = useFetch(() => api.get('/admin/roles'));
  const [run] = useAction();
  if (data.loading) return <Spinner />;
  const roles = data.data.items.filter((r) => !['agent', 'driver', 'pharmacy', 'customer'].includes(r.code));
  const edit = can('settings', 'edit');
  const toggle = (role, mod) => {
    const cur = role.permissions[mod] || 'none';
    const next = { edit: 'view', view: 'none', none: 'edit' }[cur];
    const perms = Object.fromEntries(data.data.modules.map((m) => [m, m === mod ? next : role.permissions[m] || 'none']));
    run(() => api.put(`/admin/roles/${role.id}`, { permissions: perms })).then(data.reload);
  };
  return (
    <Card title="Rollar va huquqlar" actions={<span className="small muted">Katakni bosing: tahrirlash → ko'rish → yo'q</span>} pad={false}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Modul</th>{roles.map((r) => <th key={r.id} style={{ textAlign: 'center' }}>{r.name}</th>)}</tr></thead>
          <tbody>
            {data.data.modules.map((m) => (
              <tr key={m}>
                <td><b>{MOD_LABEL[m]}</b></td>
                {roles.map((r) => {
                  const lvl = r.code === 'super_admin' ? 'edit' : r.permissions[m] || 'none';
                  const [t, bg, fg] = LVL[lvl];
                  return <td key={r.id} style={{ textAlign: 'center' }}>
                    <button className="perm-btn" style={{ background: bg, color: fg, border: lvl === 'none' ? '1px solid var(--line)' : 0 }}
                      disabled={!edit || r.code === 'super_admin'} aria-label={`${r.name}, ${MOD_LABEL[m]}: ${lvl}`} onClick={() => toggle(r, m)}>{t}</button>
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Audit() {
  const list = useFetch(() => api.get('/admin/audit'));
  if (list.loading) return <Spinner />;
  return (
    <Card pad={false}>
      <Table rows={list.data.items} columns={[
        { key: 'created_at', title: 'Vaqt', render: (r) => dateTime(r.created_at) },
        { key: 'full_name', title: 'Foydalanuvchi', render: (r) => r.full_name || '—' },
        { key: 'action', title: 'Amal', render: (r) => <code>{r.action}</code> },
        { key: 'entity', title: 'Obyekt', render: (r) => `${r.entity || ''} ${r.entity_id || ''}` },
        { key: 'ip', title: 'IP' }
      ]} />
    </Card>
  );
}
