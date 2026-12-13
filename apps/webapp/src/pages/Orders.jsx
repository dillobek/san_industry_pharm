import React, { useState } from 'react';
import { Button, Spinner, money, useAction, useFetch } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';
import { Icon } from '../icons.jsx';

/** ERP statuslari → mijozga ko'rinadigan 4 bosqich */
const STEPS = ['accepted', 'preparing', 'shipped', 'delivered'];
const STEP_OF = { new: 0, confirmed: 0, picking: 1, shipping: 2, delivered: 3 };
const STEP_ICON = ['check', 'box', 'truck', 'home'];
const PAY_TONE = { unpaid: 'bad', partial: 'warn', paid: 'ok' };
const openLink = (url) => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));

export const orderStage = (status) => (status === 'cancelled' ? 'cancelled' : STEPS[STEP_OF[status] ?? 0]);
const isActive = (o) => !['delivered', 'cancelled'].includes(o.status);

function when(at) {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

/** Har bir bosqichga birinchi marta o'tilgan vaqt */
function stepTimes(o) {
  const times = [];
  for (const e of o.events || []) {
    const i = STEP_OF[e.status];
    if (i !== undefined && !times[i]) times[i] = e.at;
  }
  if (!times[0]) times[0] = o.created_at;
  return times;
}

export function StageBadge({ status }) {
  const { t } = useT();
  const st = orderStage(status);
  return <span className={`os-badge os-${st}`}><i aria-hidden="true" />{t(`os_${st}`)}</span>;
}

export default function Orders({ goProducts }) {
  const { t } = useT();
  const list = useFetch(() => api.get('/shop/orders'));
  const [seg, setSeg] = useState('active');
  if (list.loading || !list.data) return <Spinner />;
  const items = list.data.items;
  const active = items.filter(isActive);
  const history = items.filter((o) => !isActive(o));
  const shown = seg === 'active' ? active : history;

  return (
    <>
      <h1 className="page-title">{t('my_orders')}</h1>
      <div className="seg" role="radiogroup" aria-label={t('my_orders')}>
        {[['active', t('orders_active'), active.length], ['history', t('orders_history'), history.length]].map(([k, l, n]) => (
          <button key={k} role="radio" aria-checked={seg === k} className={seg === k ? 'on' : ''} onClick={() => setSeg(k)}>{l} · {n}</button>
        ))}
      </div>

      {!shown.length && (
        <div className="tg-card empty">
          <div className="empty-ic"><Icon name="orders" size={32} /></div>
          <b>{seg === 'active' ? t('active_empty') : t('orders_empty')}</b>
          {seg === 'active' && goProducts && <Button onClick={goProducts} style={{ minWidth: 200 }}>{t('go_shopping')}</Button>}
        </div>
      )}

      {seg === 'active'
        ? shown.map((o) => <OrderCard key={o.id} o={o} />)
        : shown.length > 0 && (
          <div className="tg-card tg-list">
            {shown.map((o) => <HistoryRow key={o.id} o={o} />)}
          </div>
        )}
    </>
  );
}

function OrderCard({ o }) {
  const { t, tx } = useT();
  const [run] = useAction();
  const cur = STEP_OF[o.status] ?? 0;
  const times = stepTimes(o);
  return (
    <section className="tg-card order-track">
      <div className="row between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="col gap4">
          <b className="o-num">№ {o.number}</b>
          <span className="tg-hint">{new Date(o.created_at).toLocaleDateString('ru-RU')} · {t('n_items', { n: (o.items || []).length })}</span>
        </div>
        <StageBadge status={o.status} />
      </div>

      <div className="track-bar" aria-hidden="true">{STEPS.map((s, i) => <span key={s} className={i <= cur ? 'on' : ''} />)}</div>

      <ol className="timeline">
        {STEPS.map((s, i) => {
          const state = i < cur || o.status === 'delivered' ? 'done' : i === cur ? 'now' : 'next';
          return (
            <li key={s} className={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span className="tl-dot"><Icon name={state === 'done' ? 'check' : STEP_ICON[i]} size={16} stroke={state === 'done' ? 2.8 : 2} /></span>
              <span className="col tl-text">
                <b>{t(`os_${s}`)}</b>
                <span className="tg-hint">{times[i] ? when(times[i]) : t('waiting')}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="o-lines">
        {(o.items || []).map((i, k) => (
          <div key={k} className="row between gap12">
            <span className="soft">{tx(i.name)} × {i.blocks ? `${i.blocks} ${t('blocks')}` : `${i.units} ${t('pcs')}`}</span>
            <b>{money(i.line_total)}</b>
          </div>
        ))}
        <div className="o-foot">
          <span className={`badge badge-${PAY_TONE[o.payment_status]}`}>{t(`pay_${o.payment_status}`)}</span>
          <span className="price" style={{ fontSize: 20 }}>{money(o.total)}<small>{t('sum')}</small></span>
        </div>
      </div>

      {o.payment_status !== 'paid' && ['click', 'payme'].includes(o.payment_method) && (
        <div className="form-grid">
          {['click', 'payme'].map((p) => <Button key={p} className="btn-sm" variant="ghost" onClick={() => run(async () => {
            const { url } = await api.get(`/shop/orders/${o.id}/pay?provider=${p}`); openLink(url);
          })}>{t('pay_with', { p: p === 'click' ? 'Click' : 'Payme' })}</Button>)}
        </div>
      )}
    </section>
  );
}

function HistoryRow({ o }) {
  const { t } = useT();
  return (
    <div className="tg-row">
      <span className="col grow" style={{ gap: 3 }}>
        <b>№ {o.number}</b>
        <span className="tg-hint">{new Date(o.created_at).toLocaleDateString('ru-RU')} · {money(o.total)} {t('sum')}</span>
      </span>
      <StageBadge status={o.status} />
    </div>
  );
}
