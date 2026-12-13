import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Table, Tabs, Textarea, date, dateTime, num, phone, toast, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../api.js';
import { Icon } from '../icons.jsx';

/** Telegram bot: holati, statistika, matnlar, guruh va bot foydalanuvchilari */
export default function Bot() {
  const [tab, setTab] = useState('overview');
  const ov = useFetch(() => api.get('/bot/overview'));
  return (
    <>
      <PageHeader title="Telegram bot" subtitle="Bot ulanishi, ro'yxatdan o'tish matnlari, katta buyurtmalar guruhi va bot foydalanuvchilari"
        actions={<Link className="btn btn-ghost" to="/bot/broadcast"><Icon name="send" size={16} />Ommaviy xabar</Link>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'overview', label: 'Umumiy holat' }, { value: 'texts', label: 'Matnlar va tugma' },
        { value: 'connect', label: 'Ulanish va guruh' }, { value: 'users', label: 'Foydalanuvchilar', count: ov.data?.stats?.linked }
      ]} />
      {ov.loading && !ov.data ? <Spinner /> : !ov.data ? <Alert tone="bad">{ov.error?.message || 'Yuklab bo\'lmadi'}</Alert> : (
        <>
          {tab === 'overview' && <Overview d={ov.data} reload={ov.reload} />}
          {tab === 'texts' && <Texts settings={ov.data.settings} reload={ov.reload} />}
          {tab === 'connect' && <Connect d={ov.data} reload={ov.reload} />}
          {tab === 'users' && <BotUsers />}
        </>
      )}
    </>
  );
}

function StatusBox({ s, onSetup, canEdit, busy }) {
  if (s.error && !s.bot) return <Alert tone="warn">{s.error}. Tokenni <Link to="/settings">Sozlamalar → Integratsiyalar</Link> bo'limida kiriting.</Alert>;
  return (
    <div className="col gap12">
      <div className="row gap12 wrap">
        <span className={`stat-ic ${s.ok ? 'tone-brand' : 'tone-warn'}`}><Icon name="bot" size={18} /></span>
        <span className="col grow"><b style={{ fontSize: 15 }}>@{s.bot?.username}</b><span className="small muted">{s.bot?.name}</span></span>
        <Badge tone={s.ok ? 'ok' : 'warn'}><span className="dot" />{s.ok ? 'Ishlayapti' : 'Diqqat talab qiladi'}</Badge>
        {canEdit && <Button className="btn-sm" variant="ghost" disabled={busy} onClick={onSetup}><Icon name="refresh" size={15} />Qayta ulash</Button>}
      </div>
      <dl className="kv-list">
        <dt>Rejim</dt><dd>{s.mode === 'polling' ? 'Polling — server o\'zi so\'raydi' : 'Webhook'}</dd>
        {s.mode === 'webhook' && <><dt>Webhook</dt><dd>{s.webhook?.url || 'o\'rnatilmagan'}</dd></>}
        <dt>Oxirgi xabar</dt><dd>{s.polling?.last_update_at ? dateTime(s.polling.last_update_at) : '—'}</dd>
        <dt>WebApp</dt><dd>{s.webapp_url || <span className="c-warn">kiritilmagan</span>}</dd>
      </dl>
      {(s.problems || []).map((p) => <Alert key={p} tone="warn">{p}</Alert>)}
    </div>
  );
}

function Overview({ d, reload }) {
  const { can } = useAuth();
  const [run, busy] = useAction();
  const st = d.stats;
  const setup = () => run(async () => { const r = await api.post('/bot/setup'); reload(); if (!r.ok && r.error) throw new Error(r.error); }, 'Bot qayta ulandi');
  const tiles = [
    ['users', 'tone-brand', 'Bot foydalanuvchilari', num(st.linked), `${num(st.customers)} mijoz · +${num(st.new_week)} shu hafta`],
    ['chat', 'tone-info', 'Suhbatlar', num(st.chats), st.unread ? `${num(st.unread)} ta o'qilmagan` : 'hammasi o\'qilgan'],
    ['send', 'tone-purple', 'Bugungi xabarlar', num(st.messages_today), 'kiruvchi va chiquvchi'],
    ['orders', 'tone-warn', 'Bot buyurtmalari', num(st.orders_month), 'shu oy'],
    ['team', 'tone-mute', "Ro'yxatdan o'tmoqda", num(st.registering), 'ism yoki telefon kutilmoqda']
  ];
  return (
    <>
      <div className="kpis">
        {tiles.map(([ic, tone, l, v, h]) => (
          <div key={l} className="card kpi"><span className={`stat-ic ${tone}`}><Icon name={ic} size={17} /></span><span className="muted small">{l}</span><span className="kpi-v">{v}</span><span className="small muted">{h}</span></div>
        ))}
      </div>
      <div className="split">
        <div className="main-col"><Card title="Ulanish holati"><StatusBox s={d.status} onSetup={setup} canEdit={can('bot', 'edit')} busy={busy} /></Card></div>
        <div className="side-col col gap12">
          <Card title="Tezkor amallar">
            <div className="col gap8">
              <Link className="btn btn-ghost" to="/chats" style={{ justifyContent: 'flex-start' }}><Icon name="chat" size={16} />Suhbatlarga javob berish</Link>
              <Link className="btn btn-ghost" to="/bot/broadcast" style={{ justifyContent: 'flex-start' }}><Icon name="send" size={16} />Hammaga xabar yuborish</Link>
              <Link className="btn btn-ghost" to="/products" style={{ justifyContent: 'flex-start' }}><Icon name="box" size={16} />Do'kondagi mahsulotlar</Link>
            </div>
          </Card>
          {d.broadcast && (
            <Card title="Oxirgi ommaviy xabar">
              <span className="small">{d.broadcast.running ? 'Yuborilmoqda…' : 'Tugadi'} · {num(d.broadcast.sent)} / {num(d.broadcast.total)} yuborildi{d.broadcast.failed ? `, ${d.broadcast.failed} ta xato` : ''}</span>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function useSave(reload) {
  const [run, busy] = useAction();
  const save = (key, value, msg = 'Saqlandi') => run(async () => {
    const r = await api.put(`/bot/settings/${key}`, { value });
    reload();
    if (r.telegram) toast(r.telegram.ok ? `Bot ulandi: @${r.telegram.bot?.username}` : `Bot: ${r.telegram.error || r.telegram.problems?.join('; ')}`, r.telegram.ok ? 'ok' : 'bad');
  }, msg);
  return [save, busy];
}

function Texts({ settings, reload }) {
  const { can } = useAuth();
  const edit = can('bot', 'edit');
  const [save, busy] = useSave(reload);
  const [welcome, setWelcome] = useState(settings['telegram.welcome_text'] || '');
  const [btn, setBtn] = useState(settings['telegram.shop_button_text'] || 'Do\'konni ochish');
  const company = 'San Industry Pharm';
  return (
    <div className="split">
      <div className="main-col col gap12">
        <Card title="/start salomlashuvi">
          <div className="col gap12">
            <Field label="Salomlashuv matni" hint="Bo'sh qoldirilsa standart matn ishlatiladi. Shundan keyin bot ism-familiyani so'raydi.">
              <Textarea rows={4} maxLength={1000} disabled={!edit} value={welcome} onChange={(e) => setWelcome(e.target.value)}
                placeholder={`Assalomu alaykum! ${company} do'koniga xush kelibsiz.`} />
            </Field>
            {edit && <div><Button disabled={busy} onClick={() => save('telegram.welcome_text', welcome)}>Saqlash</Button></div>}
          </div>
        </Card>
        <Card title="Do'kon tugmasi">
          <div className="col gap12">
            <Field label="Tugma matni" hint="Ro'yxatdan o'tgan foydalanuvchiga WebApp'ni ochadigan tugma"><Input maxLength={40} disabled={!edit} value={btn} onChange={(e) => setBtn(e.target.value)} /></Field>
            {edit && <div><Button disabled={busy || btn.trim().length < 2} onClick={() => save('telegram.shop_button_text', btn)}>Saqlash</Button></div>}
          </div>
        </Card>
      </div>
      <div className="side-col">
        <Card title="Botda qanday ko'rinadi">
          <div className="preview-tg">
            <div className="bubble">{welcome.trim() || `Assalomu alaykum! ${company} do'koniga xush kelibsiz.`}{'\n\n'}<b>Ism va familiyangizni yozing.</b></div>
            <div className="bubble">Tayyor! Siz ro'yxatdan o'tdingiz.{'\n\n'}Mahsulotlarni ko'rish va buyurtma berish uchun <b>do'konni oching</b>.</div>
            <div className="tg-btn">{btn.trim() || 'Do\'konni ochish'}</div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function Connect({ d, reload }) {
  const { can } = useAuth();
  const edit = can('bot', 'edit');
  const [save, busy] = useSave(reload);
  const [run, testing] = useAction();
  const s = d.settings;
  const [url, setUrl] = useState(s['telegram.webapp_url'] || '');
  const [group, setGroup] = useState(s['telegram.big_order_chat_id'] || '');
  useEffect(() => { setUrl(s['telegram.webapp_url'] || ''); setGroup(s['telegram.big_order_chat_id'] || ''); }, [s]);
  return (
    <div className="split">
      <div className="main-col col gap12">
        <Card title="Ulanish">
          <div className="col gap12">
            <Field label="Bot rejimi">
              <Select disabled={!edit || busy} value={s['telegram.mode'] || 'polling'} onChange={(e) => save('telegram.mode', e.target.value)} options={[
                { value: 'polling', label: 'Polling — server o\'zi so\'raydi (tavsiya, HTTPS shart emas)' },
                { value: 'webhook', label: 'Webhook — Telegram API manziliga yuboradi (HTTPS kerak)' }]} />
            </Field>
            <Field label="WebApp manzili" hint="Masalan https://web.sanindustrypharm.uz/tg/ — botdagi do'kon tugmasi shu sahifani ochadi">
              <div className="row gap8"><Input disabled={!edit} value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="https://…/tg/" />
                {edit && <Button disabled={busy} onClick={() => save('telegram.webapp_url', url)}>Saqlash</Button>}</div>
            </Field>
            <span className="small muted">Bot tokeni maxfiy kalit sifatida <Link to="/settings">Sozlamalar → Integratsiyalar</Link> bo'limida saqlanadi.</span>
          </div>
        </Card>
        <Card title="Katta buyurtmalar guruhi" actions={edit && group && (
          <Button className="btn-sm" variant="ghost" disabled={testing} onClick={() => run(() => api.post('/bot/test-group'), 'Sinov xabari yuborildi')}>Sinov xabari</Button>)}>
          <div className="col gap12">
            <span className="small muted">WebApp'dagi "Katta hajmda buyurtma" formasi shu guruhga yuboriladi. Botni guruhga qo'shing, guruhda <b>/chatid</b> deb yozing va bot ko'rsatgan raqamni kiriting.</span>
            <Field label="Guruh ID">
              <div className="row gap8"><Input disabled={!edit} value={group} onChange={(e) => setGroup(e.target.value.trim())} placeholder="-1001234567890" />
                {edit && <Button disabled={busy} onClick={() => save('telegram.big_order_chat_id', group)}>Saqlash</Button>}</div>
            </Field>
          </div>
        </Card>
      </div>
      <div className="side-col"><Card title="Holat"><StatusBox s={d.status} canEdit={false} /></Card></div>
    </div>
  );
}

function BotUsers() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const list = useFetch(() => api.get(`/bot/users${query ? `?q=${encodeURIComponent(query)}` : ''}`), [query]);
  return (
    <Card pad={false} title="Botdan ro'yxatdan o'tganlar" actions={
      <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }} className="row gap8">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism yoki telefon" aria-label="Qidirish" style={{ width: 220 }} />
        <Button className="btn-sm" variant="ghost" type="submit">Qidirish</Button>
      </form>}>
      <div style={{ marginTop: 14 }}>
        {list.loading && !list.data ? <Spinner /> : (
          <Table rows={list.data?.items || []} empty="Hali hech kim ro'yxatdan o'tmagan" columns={[
            { key: 'full_name', title: 'Ism', render: (r) => <span className="row gap8"><span className="avatar">{(r.full_name || '?').split(' ').map((x) => x[0]).join('').slice(0, 2)}</span><b style={{ fontWeight: 550 }}>{r.full_name || '—'}</b></span> },
            { key: 'phone', title: 'Telefon', render: (r) => phone(r.phone) },
            { key: 'role_name', title: 'Rol', render: (r) => <Badge tone="mute">{r.role_name}</Badge> },
            { key: 'lang', title: 'Til', render: (r) => ({ uz: "O'zbek", oz: 'Ўзбек', ru: 'Русский' }[r.lang] || '—') },
            { key: 'orders', title: 'Buyurtmalar', align: 'right' },
            { key: 'last_message_at', title: 'Oxirgi xabar', render: (r) => (r.last_message_at ? dateTime(r.last_message_at) : '—') },
            { key: 'created_at', title: "Qo'shilgan", render: (r) => date(r.created_at) }
          ]} />
        )}
      </div>
    </Card>
  );
}
