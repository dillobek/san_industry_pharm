import React, { useEffect, useState } from 'react';
import { Button, phone as fmtPhone, useAction } from '@farm/shared';
import { api, tg } from '../api.js';
import { LANGS, useT } from '../i18n.js';
import { Icon } from '../icons.jsx';
import { THEMES, getTheme, setTheme } from '../theme.js';
import Support from './Support.jsx';

const SUPPORT = 'https://t.me/San_industry_pharm';
const openLink = (url) => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));
/** API'dagi ro'yxat bilan bir xil (apps/api/src/routes/webapp.js → REGIONS) */
export const REGIONS = [
  'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona", 'Jizzax', 'Xorazm', 'Namangan',
  'Navoiy', 'Qashqadaryo', "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo'
];
const QUICK = [5, 10, 25, 50, 100];
const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');


/** Telegram "Orqaga" tugmasi ichki sahifalarda */
function useBack(onBack) {
  useEffect(() => {
    if (!tg?.BackButton || !onBack) return undefined;
    tg.BackButton.show(); tg.BackButton.onClick(onBack);
    return () => { tg.BackButton.offClick(onBack); tg.BackButton.hide(); };
  }, [onBack]);
}

export default function Profile({ user, onUser, initial, goProducts, goOrders }) {
  const { t, tx, lang, setLang } = useT();
  const [view, setView] = useState(initial || null);
  const [theme, setThemeState] = useState(getTheme);
  const back = view ? () => setView(null) : null;
  useBack(back);
  useEffect(() => {
    if (view) return undefined;
    document.documentElement.classList.add('flat-page');
    return () => document.documentElement.classList.remove('flat-page');
  }, [view]);

  const changeLang = (l) => { setLang(l); api.patch('/webapp/profile', { lang: l }).catch(() => {}); };
  const changeTheme = (v) => { setTheme(v); setThemeState(v); tg?.HapticFeedback?.selectionChanged?.(); };

  if (view === 'big') return <Sub title={t('big_order_short')} backLabel={t('tab_profile')} onBack={back}><BigOrder user={user} goProducts={goProducts} goProfile={back} /></Sub>;
  if (view === 'support') return <Sub title={t('support')} backLabel={t('tab_profile')} onBack={back}><Support /></Sub>;
  if (view === 'me') return <Sub title={t('my_info')} backLabel={t('tab_profile')} onBack={back}><MyInfo user={user} onUser={onUser} onDone={back} /></Sub>;

  const photo = tg?.initDataUnsafe?.user?.photo_url;
  return (
    <div className="pf">
      <header className="pf-head">
        <div className="pf-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" /> : initials(tx(user.full_name))}</div>
        <h1>{tx(user.full_name) || '—'}</h1>
      </header>

      <div className="pf-list">
        <label className="pf-row">
          <span>{t('language')}</span>
          <select className="pf-select" value={lang} onChange={(e) => changeLang(e.target.value)}>
            {LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="pf-row">
          <span>{t('appearance')}</span>
          <select className="pf-select" value={theme} onChange={(e) => changeTheme(e.target.value)}>
            {THEMES.map((k) => <option key={k} value={k}>{t(`theme_${k}`)}</option>)}
          </select>
        </label>
        <button className="pf-row" onClick={goOrders}><span>{t('my_orders')}</span><PfChev /></button>
        <button className="pf-row" onClick={() => setView('me')}><span>{t('my_info')}</span><PfChev /></button>
        <button className="pf-row" onClick={() => setView('big')}><span>{t('big_order_menu')}</span><PfChev /></button>
        <button className="pf-row" onClick={() => setView('support')}><span>{t('support')}</span><PfChev /></button>
      </div>
    </div>
  );
}

const PfChev = () => <svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m1.5 1.5 6 6-6 6" /></svg>;

/** Ma'lumotlarim: ismni o'zgartirish; telefon Telegram orqali tasdiqlangan, o'zgarmaydi */
function MyInfo({ user, onUser, onDone }) {
  const { t } = useT();
  const [name, setName] = useState(user.full_name || '');
  const [run, busy] = useAction();
  const changed = name.trim() !== (user.full_name || '') && name.trim().length >= 2;
  const save = () => run(async () => {
    const r = await api.patch('/webapp/profile', { full_name: name.trim() });
    onUser?.({ ...user, full_name: name.trim(), ...(r?.user || {}) });
    onDone();
  }, t('saved'));
  return (
    <>
      <h2 className="ios-head">{t('contact_info')}</h2>
      <div className="ios-group">
        <label className="ios-field"><span>{t('name')}</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={120} /></label>
        <label className="ios-field"><span>{t('phone')}</span><input value={fmtPhone(user.phone)} disabled /></label>
      </div>
      <p className="ios-foot">{t('phone_locked')}</p>
      <div className="main-btn"><Button disabled={busy || !changed} onClick={save}>{t('save')}</Button></div>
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
