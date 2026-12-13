import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, PageHeader, Textarea, num, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';

/** Bot orqali ommaviy xabar. Yuborish fon rejimida ketadi, holat shu yerda yangilanib turadi. */
export default function Broadcast() {
  const { can } = useAuth();
  const edit = can('bot', 'edit');
  const ov = useFetch(() => api.get('/bot/overview'));
  const [text, setText] = useState('');
  const [audience, setAudience] = useState('customers');
  const [run, busy] = useAction();
  const b = ov.data?.broadcast;
  const st = ov.data?.stats;

  useEffect(() => {
    if (!b?.running) return undefined;
    const id = setInterval(ov.reload, 2000);
    return () => clearInterval(id);
  }, [b?.running]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = st ? (audience === 'all' ? st.linked : st.customers) : 0;
  const send = () => {
    if (!window.confirm(`${num(count)} kishiga xabar yuborilsinmi? Bu amalni qaytarib bo'lmaydi.`)) return;
    run(async () => { await api.post('/bot/broadcast', { text, audience }); setText(''); ov.reload(); }, 'Yuborish boshlandi');
  };

  return (
    <>
      <PageHeader title="Ommaviy xabar" subtitle="Bot foydalanuvchilariga aksiya, yangi mahsulot yoki muhim e'lon yuborish" />
      <div className="split">
        <div className="main-col">
          <Card title="Yangi xabar">
            <div className="col gap16">
              {!edit && <Alert tone="info">Xabar yuborish uchun "Telegram bot" bo'limiga tahrirlash huquqi kerak.</Alert>}
              <Field label="Kimga">
                <div className="seg" role="radiogroup" aria-label="Kimga">
                  {[['customers', `Mijozlar · ${num(st?.customers ?? 0)}`], ['all', `Hammasi · ${num(st?.linked ?? 0)}`]].map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={audience === v} className={audience === v ? 'on' : ''} onClick={() => setAudience(v)}>{l}</button>
                  ))}
                </div>
              </Field>
              <Field label="Matn" hint={`${text.length} / 4000 belgi. Oddiy matn sifatida yuboriladi.`}>
                <Textarea rows={8} maxLength={4000} value={text} disabled={!edit} onChange={(e) => setText(e.target.value)}
                  placeholder="Masalan: Hurmatli mijoz! Shu hafta Omega-3 kapsulaga 15% chegirma…" />
              </Field>
              <div className="row gap8 wrap">
                <Button disabled={!edit || busy || !text.trim() || !count || b?.running} onClick={send}>{num(count)} kishiga yuborish</Button>
                <span className="small muted">Telegram cheklovi sababli taxminan {Math.max(1, Math.ceil((count * 0.06) / 60))} daqiqa davom etadi.</span>
              </div>
            </div>
          </Card>
        </div>
        <div className="side-col col gap12">
          <Card title="Ko'rinishi">
            <div className="preview-tg"><div className="bubble">{text.trim() || 'Xabar matni shu yerda ko\'rinadi'}</div></div>
          </Card>
          <Card title="Oxirgi yuborish">
            {!b ? <span className="small muted">Server ishga tushgandan beri ommaviy xabar yuborilmagan.</span> : (
              <div className="col gap8">
                <div className="row between small"><b>{b.running ? 'Yuborilmoqda…' : 'Tugadi'}</b><span>{num(b.sent + b.failed)} / {num(b.total)}</span></div>
                <div className="bar"><i style={{ width: `${b.total ? (100 * (b.sent + b.failed)) / b.total : 100}%` }} /></div>
                <span className="small muted">{num(b.sent)} ta yetkazildi{b.failed ? `, ${num(b.failed)} ta xato (botni bloklaganlar)` : ''} · {b.audience === 'all' ? 'hammasiga' : 'mijozlarga'} · {b.by}</span>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
