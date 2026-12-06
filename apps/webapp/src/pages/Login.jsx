import React, { useState } from 'react';
import { Button } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Kirish SMS'siz: foydalanuvchi "Raqamni ulashish" tugmasini bosadi, Telegram raqamni o'zi tasdiqlaydi.
 * 1) Telegram imzolagan javob bo'lsa — /webapp/contact orqali darhol kiramiz.
 * 2) Eski Telegram ilovalarida imzo kelmasa — kontakt botga boradi, bot raqamni bog'laydi,
 *    biz esa /webapp/auth ni bir necha soniya qayta tekshiramiz.
 */
export default function Login() {
  const { t } = useT();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const inTelegram = !!tg?.initData;

  const waitForBot = async () => {
    for (let i = 0; i < 15; i++) {
      await sleep(1500);
      const r = await api.post('/webapp/auth', { initData: tg.initData }).catch(() => null);
      if (r?.access_token) return api.setSession(r);
    }
    throw new Error(t('not_confirmed'));
  };

  const share = () => {
    setErr('');
    if (!tg.requestContact) { setErr(t('update_tg')); return; }
    tg.requestContact(async (shared, event) => {
      if (!shared) { setErr(t('share_needed')); return; }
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
          <div><b>San Industry Pharm</b><div className="tg-hint">{t('login_title')}</div></div></div>
        {inTelegram ? (
          <>
            <p className="small" style={{ margin: 0 }}>{t('login_hint')}</p>
            {err && <div className="alert alert-bad">{err}</div>}
            <Button disabled={busy} onClick={share}>{busy ? t('checking') : t('share_phone')}</Button>
          </>
        ) : (
          <div className="alert alert-bad">{t('open_in_tg')}</div>
        )}
      </div>
    </div>
  );
}
