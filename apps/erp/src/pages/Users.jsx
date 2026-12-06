import React, { useState } from 'react';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, dateTime, phone, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

export default function Users() {
  const { can, user: me } = useAuth();
  const [role, setRole] = useState('');
  const list = useFetch(() => api.get(`/admin/users${role ? `?role=${role}` : ''}`), [role]);
  const roles = useFetch(() => api.get('/admin/roles').catch(() => ({ items: [] })));
  const [edit, setEdit] = useState(null);
  const roleOpts = (roles.data?.items || []).filter((r) => r.code !== 'super_admin' || me.role === 'super_admin').map((r) => ({ value: r.code, label: r.name }));
  return (
    <>
      <PageHeader title="Foydalanuvchilar" subtitle="Xodimlar ERP/CRM'ga login va parol bilan, agent, haydovchi va mijozlar ilova/botga telefon + OTP bilan kiradi"
        actions={can('users', 'edit') && <Button onClick={() => setEdit({})}>+ Foydalanuvchi</Button>} />
      <Tabs value={role} onChange={setRole} tabs={[{ value: '', label: 'Barchasi' }, { value: 'agent', label: 'Agentlar' }, { value: 'driver', label: 'Haydovchilar' }, { value: 'pharmacy', label: 'Dorixonalar' }, { value: 'customer', label: 'Mijozlar' }]} />
      <Card pad={false}>
        {list.loading ? <Spinner /> : <Table onRow={can('users', 'edit') ? setEdit : undefined} rows={list.data.items} columns={[
          { key: 'full_name', title: 'F.I.Sh', render: (r) => <b>{r.full_name || '—'}</b> },
          { key: 'username', title: 'Login', render: (r) => r.username ? <code>{r.username}</code> : <span className="muted">—</span> },
          { key: 'phone', title: 'Telefon', render: (r) => phone(r.phone) },
          { key: 'role_name', title: 'Rol' },
          { key: 'region', title: 'Hudud', render: (r) => r.region || '—' },
          { key: 'telegram_linked', title: 'Telegram', render: (r) => (r.telegram_linked ? <Badge tone="info">bog'langan</Badge> : '—') },
          { key: 'last_login_at', title: 'Oxirgi kirish', render: (r) => dateTime(r.last_login_at) },
          { key: 'is_active', title: 'Holat', render: (r) => (!r.is_active ? <Badge tone="bad">Bloklangan</Badge>
            : r.locked_until && new Date(r.locked_until) > new Date() ? <Badge tone="warn">Vaqtincha qulflangan</Badge> : <Badge tone="ok">Faol</Badge>) }
        ]} />}
      </Card>
      {edit && <UserForm u={edit} roles={roleOpts} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

const STAFF = ['super_admin', 'director', 'technologist', 'storekeeper', 'qc', 'accountant', 'crm_manager', 'main_admin'];

function UserForm({ u, roles, onClose, onDone }) {
  const [f, setF] = useState({ phone: u.phone || '+998 ', full_name: u.full_name || '', role: u.role || 'agent', region: u.region || '', is_active: u.is_active ?? true, username: u.username || '', password: '' });
  const staff = STAFF.includes(f.role);
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    const cred = { username: f.username || undefined, password: f.password || undefined };
    if (u.id) await api.put(`/admin/users/${u.id}`, { full_name: f.full_name, role: f.role, region: f.region, is_active: f.is_active === true || f.is_active === 'true', ...cred });
    else await api.post('/admin/users', { phone: f.phone, full_name: f.full_name, role: f.role, region: f.region, ...cred });
    onDone();
  }, 'Saqlandi');
  return (
    <Modal title={u.id ? u.full_name : 'Yangi foydalanuvchi'} onClose={onClose} footer={<Button disabled={busy} onClick={save}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label={staff ? 'Telefon (ixtiyoriy)' : 'Telefon (ilovaga OTP bilan kiradi)'}><Input value={f.phone} disabled={!!u.id} onChange={set('phone')} /></Field>
        <Field label="F.I.Sh"><Input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Rol"><Select value={f.role} onChange={set('role')} options={roles} /></Field>
        <Field label="Hudud"><Input value={f.region} onChange={set('region')} /></Field>
        {staff && <Field label="Login (admin panel)"><Input autoComplete="off" value={f.username} onChange={set('username')} placeholder="masalan: aziza.k" /></Field>}
        {staff && <Field label={u.id ? 'Yangi parol (o\'zgartirish uchun)' : 'Parol'} hint="Kamida 8 belgi, harf va raqam"><Input type="password" autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>}
        {u.id && <Field label="Holat"><Select value={String(f.is_active)} onChange={set('is_active')} options={[{ value: 'true', label: 'Faol' }, { value: 'false', label: 'Bloklangan (sessiyalar yopiladi)' }]} /></Field>}
      </div>
    </Modal>
  );
}
