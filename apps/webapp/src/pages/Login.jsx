import React, { useState } from 'react';
import { Button, Field, Input } from '@farm/shared';
import { api, tg } from '../api.js';

/**
 * Telegram ichida: initData + telefon + OTP => Telegram akkaunt telefon raqamga bog'lanadi.
 * Brauzerda (test uchun): oddiy telefon + OTP.
 */
export default function Login() {
  const [phone, setPhone] = useState('+998 ');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('phone');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inTelegram = !!tg?.initData;

  const send = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (inTelegram) await api.post('/webapp/otp/request', { initData: tg.initData, phone });
      else await api.post('/auth/otp/request', { phone, app: 'app' });
      setStep('code');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = inTelegram
        ? await api.post('/webapp/otp/verify', { initData: tg.initData, phone, code })
        : await api.post('/auth/otp/verify', { phone, code, app: 'app' });
      api.setSession(r);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  return (
    <div className="tg-app">
      <form className="tg-card col gap12" onSubmit={step === 'phone' ? send : verify}>
        <div className="row gap12"><span className="logo-mark" style={{ background: 'var(--g700)', color: '#fff' }}>SP</span>
          <div><b>San Industry Pharm</b><div className="tg-hint">Telefon raqamingizni tasdiqlang</div></div></div>
        {step === 'phone'
          ? <Field label="Telefon raqam"><Input inputMode="tel" autoFocus value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          : <Field label={`SMS kod (${phone})`}><Input inputMode="numeric" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>}
        {err && <div className="alert alert-bad">{err}</div>}
        <Button disabled={busy} type="submit">{step === 'phone' ? 'Kod olish' : 'Tasdiqlash'}</Button>
        {step === 'code' && <button type="button" className="link small" onClick={() => setStep('phone')}>Raqamni o'zgartirish</button>}
      </form>
    </div>
  );
}
