import React, { useEffect, useState } from 'react';
import { Button, phone as fmtPhone, useAction } from '@farm/shared';
import { api, tg } from '../api.js';
import { LANGS, useT } from '../i18n.js';
import { Icon } from '../icons.jsx';

const SUPPORT = 'https://t.me/San_industry_pharm';
const openLink = (url) => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));
/** API'dagi ro'yxat bilan bir xil (apps/api/src/routes/webapp.js → REGIONS) */
export const REGIONS = [
  'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Xorazm', 'Namangan',
  'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo'
];
const QUICK = [5, 10, 25, 50, 100];
const CHECK = <svg width="16" height="14" viewBox="0 0 16 14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m1.5 7.5 4.5 4.5L14.5 1.5" /></svg>;
const Chev = () => <Icon name="chevron" size={16} stroke={2.4} className="ios-chev" />;
const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');


/** Telegram "Orqaga" tugmasi ichki sahifalarda */
function useBack(onBack) {
  useEffect(() => {
    if (!tg?.BackButton || !onBack) return undefined;
    tg.BackButton.show(); tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
}

export default function Profile({ user, initial, goProducts }) {
  const { t, tx, lang, setLang } = useT();
  const [view, setView] = useState(initial || null);
  const back = view ? () => setView(null) : null;
  useBack(back);

  const changeLang = (l) => { setLang(l); api.patch('/webapp/profile', { lang: l }).catch(() => {}); };

  if (view === 'big') return <Sub title={t('big_order_short')} backLabel={t('tab_profile')} onBack={back}><BigOrder user={user} goProducts={goProducts} goProfile={back} /></Sub>;

  const roleLabel = user.role === 'customer' ? t('role_customer') : user.role_name;
  return (
    <>
      <h1 className="ios-title">{t('tab_profile')}</h1>
      <div className="ios-group">
        <div className="me-row">
          <div className="avatar" aria-hidden="true">{initials(tx(user.full_name))}</div>
          <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
            <b>{tx(user.full_name) || '—'}</b>
            <span className="tg-hint" style={{ fontSize: 15 }}>{fmtPhone(user.phone)}{roleLabel ? ` · ${roleLabel}` : ''}</span>
          </div>
        </div>
      </div>

      <div className="ios-group gap-top">
        <button className="ios-row" onClick={() => setView('big')} style={{ minHeight: 60 }}>
          <span className="ios-icon bg-amber" aria-hidden="true"><Icon name="box" size={18} stroke={2.2} /></span>
          <span className="ios-body" style={{ minHeight: 60 }}>
            <span className="ios-label">{t('big_order')}<span>{t('big_order_short_sub')}</span></span>
            <Chev />
          </span>
        </button>
      </div>
      <p className="ios-foot">{t('big_intro')}</p>

      <h2 className="ios-head">{t('language')}</h2>
      <div className="ios-group" role="radiogroup" aria-label={t('language')}>
        {LANGS.map(([k, l]) => (
          <button key={k} role="radio" aria-checked={lang === k} className="ios-row" onClick={() => changeLang(k)}>
            <span className="ios-body"><span className="ios-label">{l}</span><span className="ios-check">{lang === k && CHECK}</span></span>
          </button>
        ))}
      </div>

      <div className="ios-group gap-top">
        <button className="ios-row" onClick={() => openLink(SUPPORT)}>
          <span className="ios-icon bg-teal" aria-hidden="true"><Icon name="chat" size={17} stroke={2.2} /></span>
          <span className="ios-body"><span className="ios-label">{t('support')}</span><span className="ios-value">Telegram</span><Chev /></span>
        </button>
      </div>
      <p className="ios-foot" style={{ textAlign: 'center', marginTop: 22 }}>San Industry Pharm</p>
    </>
  );
}

function Sub({ title, backLabel, onBack, children }) {
  return (
    <>
      <header className="ios-nav">
        <button onClick={onBack}><Icon name="back" size={22} stroke={2.4} />{backLabel}</button>
        <h1>{title}</h1>
        <span />
      </header>
      {children}
    </>
  );
}

const fmtAmount = (digits) => (digits ? Number(digits).toLocaleString('ru-RU').replace(/\u00a0/g, ' ') : '');

/** "Ko'proq buyurtma berish": ism, telefon, viloyat, summa → sotuv guruhiga */
function BigOrder({ user, goProducts, goProfile }) {
  const { t, tx } = useT();
  const [f, setF] = useState({ full_name: user.full_name || '', phone: user.phone ? fmtPhone(user.phone) : '', region: '', amount: '' });
  const [sent, setSent] = useState(null);
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const amount = Number(f.amount || 0);
  const ready = f.full_name.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 9 && f.region && amount > 0;

  const submit = () => run(async () => {
    if (!ready) throw new Error(t('big_need'));
    if (amount < 100000) throw new Error(t('big_min'));
    await api.post('/webapp/big-order', { full_name: f.full_name.trim(), phone: f.phone, region: f.region, amount });
    tg?.HapticFeedback?.notificationOccurred?.('success');
    setSent({ ...f });
  });

  if (sent) return (
    <div className="done-screen">
      <div className="ok-ring" aria-hidden="true"><Icon name="check" size={44} stroke={2.8} /></div>
      <h1>{t('big_sent')}</h1>
      <p>{t('big_sent_hint')}</p>
      <div className="ios-group" style={{ alignSelf: 'stretch', marginTop: 28, textAlign: 'left' }}>
        <div className="ios-row plain"><span className="ios-label">{t('name')}</span><span className="ios-value">{sent.full_name}</span></div>
        <div className="ios-row plain"><span className="ios-label">{t('phone')}</span><span className="ios-value">{sent.phone}</span></div>
        <div className="ios-row plain"><span className="ios-label">{t('big_region')}</span><span className="ios-value">{tx(sent.region)}</span></div>
        <div className="ios-row plain"><span className="ios-label">{t('amount')}</span><b className="price">{fmtAmount(sent.amount)} {t('sum')}</b></div>
      </div>
      <div className="done-actions" style={{ alignSelf: 'stretch' }}>
        <Button onClick={goProducts}>{t('back_catalog')}</Button>
        <Button variant="ghost" onClick={goProfile}>{t('back_profile')}</Button>
      </div>
    </div>
  );

  return (
    <>
      <h2 className="ios-head">{t('contact_info')}</h2>
      <div className="ios-group">
        <label className="ios-field"><span>{t('name')}</span><input value={f.full_name} onChange={set('full_name')} autoComplete="name" /></label>
        <label className="ios-field"><span>{t('phone')}</span><input value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" /></label>
        <label className="ios-field">
          <span>{t('big_region')}</span>
          <select className={f.region ? 'set' : ''} value={f.region} onChange={set('region')}>
            <option value="">{t('region_ph')}</option>
            {REGIONS.map((r) => <option key={r} value={r}>{tx(r)}</option>)}
          </select>
          <Icon name="updown" size={14} stroke={2} className="ios-chev" />
        </label>
      </div>

      <h2 className="ios-head">{t('big_amount')}</h2>
      <div className="ios-group amount-box">
        <label className="amount-input">
          <input value={fmtAmount(f.amount)} inputMode="numeric" placeholder="0" aria-label={t('big_amount')}
            onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '').slice(0, 12) })} />
          <span>{t('sum')}</span>
        </label>
        <div className="seg" role="radiogroup" aria-label={t('big_amount')}>
          {QUICK.map((m) => {
            const v = String(m * 1_000_000);
            return <button key={m} type="button" role="radio" className={f.amount === v ? 'on' : ''} aria-checked={f.amount === v}
              onClick={() => setF({ ...f, amount: v })}>{m === 100 ? '100+' : `${m} ${t('mln')}`}</button>;
          })}
        </div>
      </div>
      <p className="ios-foot">{t('big_privacy')}</p>

      <div className="main-btn"><Button disabled={busy || !ready} onClick={submit}>{t('send')}</Button></div>
    </>
  );
}
