import React, { useState } from 'react';
import { Button } from '@farm/shared';
import { api, tg } from '../api.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Kirish SMS'siz: foydalanuvchi "Raqamni ulashish" tugmasini bosadi, Telegram raqamni o'zi tasdiqlaydi.
 * 1) Telegram imzolagan javob bo'lsa — /webapp/contact orqali darhol kiramiz.
 * 2) Eski Telegram ilovalarida imzo kelmasa — kontakt botga boradi, bot raqamni bog'laydi,
 *    biz esa /webapp/auth ni bir necha soniya qayta tekshiramiz.
 */
export default function Login() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inTelegram = !!tg?.initData;

  const waitForBot = async () => {
    for (let i = 0; i < 15; i++) {
      await sleep(1500);
      const r = await api.post('/webapp/auth', { initData: tg.initData }).catch(() => null);
      if (r?.access_token) return api.setSession(r);
    }
    throw new Error('Raqam tasdiqlanmadi. Qaytadan urinib ko\'ring.');
  };

  const share = () => {
    setErr('');
    if (!tg.requestContact) { setErr('Telegram ilovangizni yangilang'); return; }
    tg.requestContact(async (shared, event) => {
      if (!shared) { setErr('Davom etish uchun raqamni ulashing'); return; }
      setBusy(true);
      try {
        const raw = event?.response;
        if (raw) api.setSession(await api.post('/webapp/contact', { initData: tg.initData, contact: raw }));
        else await waitForBot();
      } catch (x) { setErr(x.message); } finally { setBusy(false); }
    });
  };

  return (
    <div className="tg-app">
      <div className="tg-card col gap12">
        <div className="row gap12"><span className="logo-mark" style={{ background: 'var(--g700)', color: '#fff' }}>SP</span>
          <div><b>San Industry Pharm</b><div className="tg-hint">Buyurtma berish uchun raqamingizni ulashing</div></div></div>
        {inTelegram ? (
          <>
            <p className="small" style={{ margin: 0 }}>Raqamingizni Telegram o'zi tasdiqlaydi — SMS kod kerak emas.</p>
            {err && <div className="alert alert-bad">{err}</div>}
            <Button disabled={busy} onClick={share}>{busy ? 'Tekshirilmoqda…' : 'Raqamni ulashish'}</Button>
          </>
        ) : (
          <div className="alert alert-bad">Bu sahifa Telegram bot ichida ochiladi. Botga kirib "Katalog" tugmasini bosing.</div>
        )}
      </div>
    </div>
  );
}
