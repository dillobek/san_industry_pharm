import React, { useEffect, useState } from 'react';
import { Button, Field, Input, Select, phone as fmtPhone, useAction } from '@farm/shared';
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

  if (view === 'big') return <Sub title={t('big_order')} onBack={back}><BigOrder user={user} goProducts={goProducts} goProfile={back} /></Sub>;

  const roleLabel = user.role === 'customer' ? t('role_customer') : user.role_name;
  return (
    <>
      <section className="hero">
        <div className="row gap12">
          <div className="avatar" aria-hidden="true">{(user.full_name || '?').trim().charAt(0).toUpperCase()}</div>
          <div className="col grow gap4">
            <b style={{ fontSize: 19, letterSpacing: '-.015em' }}>{tx(user.full_name) || '—'}</b>
            <span className="soft" style={{ fontSize: 14 }}>{fmtPhone(user.phone)}</span>
          </div>
        </div>
        {roleLabel && <span className="role-pill"><i aria-hidden="true" />{roleLabel}</span>}
      </section>

      <button className="big-cta" onClick={() => setView('big')}>
        <span className="big-cta-ic" aria-hidden="true"><Icon name="box" size={22} stroke={2} /></span>
        <span className="col grow" style={{ gap: 3 }}><b>{t('big_order')}</b><span>{t('big_order_sub')}</span></span>
        <Icon name="chevron" size={20} stroke={2.2} />
      </button>

      <div className="tg-card col gap12">
        <div className="row gap12"><span className="micon c-blue"><Icon name="globe" size={20} /></span><b style={{ fontSize: 15 }}>{t('language')}</b></div>
        <div className="seg on-card" role="radiogroup" aria-label={t('language')}>
          {LANGS.map(([k, l]) => <button key={k} role="radio" aria-checked={lang === k} className={lang === k ? 'on' : ''} onClick={() => changeLang(k)}>{l}</button>)}
        </div>
      </div>

      <div className="tg-card tg-list menu">
        <MenuRow icon="chat" tone="c-teal" title={t('support')} sub="@San_industry_pharm" onClick={() => openLink(SUPPORT)} />
      </div>
    </>
  );
}

function MenuRow({ icon, tone = '', title, sub, onClick }) {
  return (
    <button className="tg-row menu-row" onClick={onClick}>
      <span className={`micon ${tone}`} aria-hidden="true"><Icon name={icon} size={20} /></span>
      <span className="col grow" style={{ gap: 2 }}><b>{title}</b>{sub && <span className="tg-hint">{sub}</span>}</span>
      <Icon name="chevron" size={18} className="chev" />
    </button>
  );
}

function Sub({ title, onBack, children }) {
  return (
    <>
      <div className="sub-head">
        <button className="icon-round" onClick={onBack} aria-label="←"><Icon name="back" size={20} stroke={2.2} /></button>
        <h1>{title}</h1>
      </div>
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
    <>
      <div className="tg-card empty big-sent">
        <div className="ok-ring" aria-hidden="true"><Icon name="check" size={38} stroke={2.6} /></div>
        <b style={{ fontSize: 20 }}>{t('big_sent')}</b>
        <span className="tg-hint" style={{ maxWidth: 280 }}>{t('big_sent_hint')}</span>
        <div className="kv">
          <div><span>{t('name')}</span><b>{sent.full_name}</b></div>
          <div><span>{t('phone')}</span><b>{sent.phone}</b></div>
          <div><span>{t('big_region')}</span><b>{tx(sent.region)}</b></div>
          <div><span>{t('amount')}</span><b>{fmtAmount(sent.amount)} {t('sum')}</b></div>
        </div>
      </div>
      <Button onClick={goProducts}>{t('back_catalog')}</Button>
      <Button variant="ghost" onClick={goProfile}>{t('tab_profile')}</Button>
    </>
  );

  return (
    <>
      <div className="info-banner"><span className="micon"><Icon name="sparkle" size={20} /></span><span>{t('big_intro')}</span></div>
      <div className="tg-card col gap12">
        <Field label={t('name')}><Input value={f.full_name} onChange={set('full_name')} autoComplete="name" /></Field>
        <Field label={t('phone')}><Input value={f.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" /></Field>
        <Field label={t('big_region')}>
          <Select value={f.region} onChange={set('region')} options={[{ value: '', label: t('region_ph') }, ...REGIONS.map((r) => ({ value: r, label: tx(r) }))]} />
        </Field>
        <Field label={t('big_amount')}>
          <div className="sum-input">
            <Input value={fmtAmount(f.amount)} inputMode="numeric" placeholder="25 000 000"
              onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '').slice(0, 12) })} />
            <span>{t('sum')}</span>
          </div>
        </Field>
        <div className="chips" role="group" aria-label={t('big_amount')}>
          {QUICK.map((m) => {
            const v = String(m * 1_000_000);
            return <button key={m} type="button" className={f.amount === v ? 'on' : ''} aria-pressed={f.amount === v}
              onClick={() => setF({ ...f, amount: v })}>{m}{m === 100 ? '+' : ''} {t('mln')}</button>;
          })}
        </div>
        <span className="tg-hint row gap8"><Icon name="shield" size={16} />{t('big_privacy')}</span>
      </div>
      <div className="main-btn"><Button disabled={busy || !ready} onClick={submit}><Icon name="send" size={18} />{t('send')}</Button></div>
    </>
  );
}
