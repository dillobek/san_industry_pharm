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

  const steps = [['phone', 'step1', ''], ['products', 'step2', 'c-blue'], ['card', 'step3', 'c-amber']];

  return (
    <div className="welcome">
      <div className="welcome-top">
        <div className="brand-row">
          <span className="logo" aria-hidden="true">SP</span>
          <b style={{ fontSize: 16 }}>San Industry Pharm</b>
        </div>
        <div className="welcome-arts" aria-hidden="true">
          <div className="art-box f-tomchi"><FormArt form="tomchi" /></div>
          <div className="art-box f-sirop"><FormArt form="sirop" /></div>
        </div>
        <h1>{t('welcome_title')}</h1>
        <p>{t('welcome_sub')}</p>
      </div>

      <div className="welcome-body">
        <div className="tg-card col gap16">
          <div className="steps">
            {steps.map(([ic, k, tone]) => (
              <div key={k}><span className={`micon ${tone}`}><Icon name={ic} size={20} /></span>{t(k)}</div>
            ))}
          </div>
        </div>

        <div className="tg-card col gap12">
          <b style={{ fontSize: 16 }}>{t('login_title')}</b>
          {inTelegram ? (
            <>
              <span className="tg-hint" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><Icon name="shield" size={18} style={{ flex: 'none', color: 'var(--brand)' }} />{t('login_hint')}</span>
              {err && <div className="alert alert-bad">{err}</div>}
              <Button disabled={busy} onClick={share}><Icon name="phone" size={18} />{busy ? t('checking') : t('share_phone')}</Button>
            </>
          ) : (
            <div className="alert alert-bad">{t('open_in_tg')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
