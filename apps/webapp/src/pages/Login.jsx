import React, { useState } from 'react';
import { Button } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';
import { FormArt, Icon } from '../icons.jsx';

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
    <div className="welcome">
      <span className="logo" aria-hidden="true">SP</span>
      <h1>{t('welcome_title')}</h1>
      <p>{t('welcome_sub')}</p>

      <h2 className="ios-head" style={{ marginTop: 36 }}>{t('login_title')}</h2>
      <div className="ios-group">
        {[['phone', 'step1', 'bg-tint'], ['products', 'step2', 'bg-blue'], ['card', 'step3', 'bg-amber']].map(([ic, k, bg]) => (
          <div key={k} className="ios-row">
            <span className={`ios-icon ${bg}`} aria-hidden="true"><Icon name={ic} size={17} stroke={2.2} /></span>
            <span className="ios-body"><span className="ios-label" style={{ fontSize: 15 }}>{t(k)}</span></span>
          </div>
        ))}
      </div>
      {inTelegram ? (
        <>
          <p className="ios-foot">{t('login_hint')}</p>
          {err && <div className="alert alert-bad" style={{ marginTop: 16 }}>{err}</div>}
          <Button disabled={busy} onClick={share}>{busy ? t('checking') : t('share_phone')}</Button>
        </>
      ) : (
        <div className="alert alert-bad" style={{ marginTop: 16 }}>{t('open_in_tg')}</div>
      )}
    </div>
  );
}
