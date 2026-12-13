import React, { useEffect, useRef, useState } from 'react';
import { Badge, Button, Card, Input, PageHeader, SOURCE, Spinner, dateTime, useAction, useAuth, useFetch } from '@farm/shared';
import { api } from '../../api.js';

const TONE = { telegram: 'info', instagram: 'bad', facebook: 'purple', site: 'ok' };

export default function Chats() {
  const [unread, setUnread] = useState(false);
  const list = useFetch(() => api.get(`/crm/conversations${unread ? '?unread=1' : ''}`), [unread]);
  const [sel, setSel] = useState(null);

  // Yangi xabarlarni 15 soniyada bir tekshiramiz
  useEffect(() => { const t = setInterval(list.reload, 15000); return () => clearInterval(t); }, [list.reload]);

  return (
    <>
      <PageHeader title="Chatlar" subtitle="Telegram bot, Instagram va Facebook xabarlari bitta oynada" />
      <div className="split">
        <div className="side-col">
          <Card pad={false}>
            <div className="row gap8" style={{ padding: 12 }}>
              <Button className="btn-sm" variant={unread ? 'ghost' : 'primary'} onClick={() => setUnread(false)}>Hammasi</Button>
              <Button className="btn-sm" variant={unread ? 'primary' : 'ghost'} onClick={() => setUnread(true)}>Javobsiz</Button>
            </div>
            {list.loading && !list.data ? <Spinner /> : (list.data?.items || []).map((c) => (
              <button key={c.id} onClick={() => setSel(c)} className="row gap8" style={{ width: '100%', textAlign: 'left', border: 0, borderTop: '1px solid var(--line2)', background: sel?.id === c.id ? 'var(--brand-soft)' : 'var(--surface)', color: 'inherit', padding: '12px 14px', cursor: 'pointer', font: 'inherit' }}>
                <span className="avatar">{(c.title || '?').slice(0, 2).toUpperCase()}</span>
                <span className="col grow">
                  <span className="row between"><b>{c.title || c.external_id}</b><span className="small muted">{dateTime(c.last_message_at)}</span></span>
                  <span className="row gap8"><Badge tone={TONE[c.channel]}>{SOURCE[c.channel] || c.channel}</Badge><span className="small muted" style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{c.last_text}</span></span>
                </span>
                {c.unread > 0 && <span className="nav-badge">{c.unread}</span>}
              </button>
            ))}
          </Card>
        </div>
        <div className="main-col">{sel ? <Thread c={sel} onChange={list.reload} /> : <Card><p className="muted" style={{ margin: 0 }}>Suhbatni tanlang</p></Card>}</div>
      </div>
    </>
  );
}

function Thread({ c, onChange }) {
  const { can } = useAuth();
  const msgs = useFetch(() => api.get(`/crm/conversations/${c.id}/messages`), [c.id]);
  const [text, setText] = useState('');
  const [run, busy] = useAction();
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView(); onChange(); }, [msgs.data]); // eslint-disable-line
  useEffect(() => { const t = setInterval(msgs.reload, 10000); return () => clearInterval(t); }, [msgs.reload]);
  const send = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    run(async () => { await api.post(`/crm/conversations/${c.id}/messages`, { text }); setText(''); msgs.reload(); });
  };
  return (
    <Card title={c.title || c.external_id} actions={<Badge tone={TONE[c.channel]}>{c.channel}</Badge>} pad={false}>
      <div className="chat">
        {(msgs.data?.items || []).map((m) => <div key={m.id} className={`msg ${m.direction}`}>{m.text}<small>{m.sender_name || (m.direction === 'in' ? 'Mijoz' : '')} · {dateTime(m.created_at)}</small></div>)}
        <div ref={end} />
      </div>
      {can('crm', 'edit') && (
        <form onSubmit={send} className="row gap8" style={{ padding: 12, borderTop: '1px solid var(--line)' }}>
          <Input aria-label="Xabar" placeholder="Javob yozing…" value={text} onChange={(e) => setText(e.target.value)} />
          <Button disabled={busy || !text.trim()} type="submit">Yuborish</Button>
        </form>
      )}
    </Card>
  );
}
