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
      <PageHeader title="Foydalanuvchilar" subtitle="Xodimlar, agentlar, haydovchilar va dorixona akkauntlari. Kirish faqat telefon + OTP orqali."
        actions={can('users', 'edit') && <Button onClick={() => setEdit({})}>+ Foydalanuvchi</Button>} />
      <Tabs value={role} onChange={setRole} tabs={[{ value: '', label: 'Barchasi' }, { value: 'agent', label: 'Agentlar' }, { value: 'driver', label: 'Haydovchilar' }, { value: 'pharmacy', label: 'Dorixonalar' }, { value: 'customer', label: 'Mijozlar' }]} />
      <Card pad={false}>
        {list.loading ? <Spinner /> : <Table onRow={can('users', 'edit') ? setEdit : undefined} rows={list.data.items} columns={[
          { key: 'full_name', title: 'F.I.Sh', render: (r) => <b>{r.full_name || '—'}</b> },
          { key: 'phone', title: 'Telefon', render: (r) => phone(r.phone) },
          { key: 'role_name', title: 'Rol' },
          { key: 'region', title: 'Hudud', render: (r) => r.region || '—' },
          { key: 'telegram_linked', title: 'Telegram', render: (r) => (r.telegram_linked ? <Badge tone="info">bog'langan</Badge> : '—') },
          { key: 'last_login_at', title: 'Oxirgi kirish', render: (r) => dateTime(r.last_login_at) },
          { key: 'is_active', title: 'Holat', render: (r) => <Badge tone={r.is_active ? 'ok' : 'bad'}>{r.is_active ? 'Faol' : 'Bloklangan'}</Badge> }
        ]} />}
      </Card>
      {edit && <UserForm u={edit} roles={roleOpts} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function UserForm({ u, roles, onClose, onDone }) {
  const [f, setF] = useState({ phone: u.phone || '+998 ', full_name: u.full_name || '', role: u.role || 'agent', region: u.region || '', is_active: u.is_active ?? true });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    if (u.id) await api.put(`/admin/users/${u.id}`, { full_name: f.full_name, role: f.role, region: f.region, is_active: f.is_active === true || f.is_active === 'true' });
    else await api.post('/admin/users', { phone: f.phone, full_name: f.full_name, role: f.role, region: f.region });
    onDone();
  }, 'Saqlandi');
  return (
    <Modal title={u.id ? u.full_name : 'Yangi foydalanuvchi'} onClose={onClose} footer={<Button disabled={busy} onClick={save}>Saqlash</Button>}>
      <div className="form-grid">
        <Field label="Telefon"><Input value={f.phone} disabled={!!u.id} onChange={set('phone')} /></Field>
        <Field label="F.I.Sh"><Input value={f.full_name} onChange={set('full_name')} /></Field>
        <Field label="Rol"><Select value={f.role} onChange={set('role')} options={roles} /></Field>
        <Field label="Hudud"><Input value={f.region} onChange={set('region')} /></Field>
        {u.id && <Field label="Holat"><Select value={String(f.is_active)} onChange={set('is_active')} options={[{ value: 'true', label: 'Faol' }, { value: 'false', label: 'Bloklangan (sessiyalar yopiladi)' }]} /></Field>}
      </div>
    </Modal>
  );
}
