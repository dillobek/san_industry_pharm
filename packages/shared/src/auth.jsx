import React, { createContext, useContext, useEffect, useState } from 'react';
import { Button, Field, Input } from './ui.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ api, children }) {
  const [user, setUser] = useState(undefined); // undefined = tekshirilmoqda
  useEffect(() => {
    const off = api.onUser(setUser);
    api.refresh().then((ok) => { if (!ok) setUser(null); });
    return off;
  }, [api]);
  const can = (module, level = 'view') => {
    if (!user) return false;
    if (user.role === 'super_admin') return true;
    const p = user.permissions?.[module];
    return level === 'view' ? p === 'view' || p === 'edit' : p === 'edit';
  };
  return <Ctx.Provider value={{ user, api, can, logout: () => api.logout() }}>{children}</Ctx.Provider>;
}

/** ERP va CRM: login + parol orqali kirish */
export function LoginPage({ api, title, subtitle }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      api.setSession(await api.post('/auth/login', { username: username.trim(), password }));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-bg">
      <form className="card login" onSubmit={submit}>
        <div className="row gap12 center-v">
          <span className="logo-mark" aria-hidden="true">SP</span>
          <div><h1 className="h2">{title}</h1><p className="muted small">{subtitle}</p></div>
        </div>
        <Field label="Login"><Input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
        <Field label="Parol"><Input type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <label className="row gap8 small"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Parolni ko'rsatish</label>
        {err && <div className="alert alert-bad">{err}</div>}
        <Button disabled={busy || !username || !password} type="submit">Kirish</Button>
      </form>
    </div>
  );
}

/** O'z parolini o'zgartirish oynasi */
export function ChangePassword({ api, onClose }) {
  const [f, setF] = useState({ old_password: '', new_password: '', repeat: '' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (f.new_password !== f.repeat) return setErr('Yangi parollar mos emas');
    setErr(''); setBusy(true);
    try {
      api.setSession(await api.post('/auth/password', { old_password: f.old_password, new_password: f.new_password }));
      setOk(true);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-label="Parolni o'zgartirish" onSubmit={submit}>
        <div className="card-head"><h2>Parolni o'zgartirish</h2><button type="button" className="icon-btn" aria-label="Yopish" onClick={onClose}>×</button></div>
        <div className="card-body col gap12">
          {ok ? <div className="alert alert-ok">Parol o'zgardi. Boshqa qurilmalardagi sessiyalar yopildi.</div> : <>
            <Field label="Joriy parol"><Input type="password" autoComplete="current-password" value={f.old_password} onChange={set('old_password')} /></Field>
            <Field label="Yangi parol" hint="Kamida 8 belgi, harf va raqam"><Input type="password" autoComplete="new-password" value={f.new_password} onChange={set('new_password')} /></Field>
            <Field label="Yangi parolni takrorlang"><Input type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} /></Field>
            {err && <div className="alert alert-bad">{err}</div>}
          </>}
        </div>
        <div className="modal-foot">{ok ? <Button type="button" onClick={onClose}>Yopish</Button> : <Button disabled={busy} type="submit">Saqlash</Button>}</div>
      </form>
    </div>
  );
}
