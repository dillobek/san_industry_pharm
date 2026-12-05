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

/** Telefon + OTP orqali kirish (ERP va CRM uchun, app='panel') */
export function LoginPage({ api, title, subtitle }) {
  const [phone, setPhone] = useState('+998 ');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('phone');
  const [left, setLeft] = useState(0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const send = async (e) => {
    e?.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await api.post('/auth/otp/request', { phone, app: 'panel' });
      setStep('code'); setLeft(Math.min(r.ttl || 60, 60));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      api.setSession(await api.post('/auth/otp/verify', { phone, code, app: 'panel' }));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="login-bg">
      <form className="card login" onSubmit={step === 'phone' ? send : verify}>
        <div className="row gap12 center-v">
          <span className="logo-mark" aria-hidden="true">SP</span>
          <div><h1 className="h2">{title}</h1><p className="muted small">{subtitle}</p></div>
        </div>
        {step === 'phone' ? (
          <Field label="Telefon raqam"><Input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        ) : (
          <>
            <p className="small">SMS kod <b>{phone}</b> raqamiga yuborildi.</p>
            <Field label="Tasdiqlash kodi"><Input autoFocus inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
          </>
        )}
        {err && <div className="alert alert-bad">{err}</div>}
        <Button disabled={busy} type="submit">{step === 'phone' ? 'Kod olish' : 'Kirish'}</Button>
        {step === 'code' && (
          <div className="row between small">
            <button type="button" className="link" onClick={() => { setStep('phone'); setCode(''); }}>Raqamni o'zgartirish</button>
            <button type="button" className="link" disabled={left > 0 || busy} onClick={send}>{left > 0 ? `Qayta yuborish: ${left}s` : 'Qayta yuborish'}</button>
          </div>
        )}
      </form>
    </div>
  );
}
