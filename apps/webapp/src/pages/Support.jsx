import React, { useEffect, useRef, useState } from 'react';
import { Spinner, toast } from '@farm/shared';
import { api, tg } from '../api.js';
import { useT } from '../i18n.js';
import { Icon } from '../icons.jsx';

const SUPPORT_TG = 'https://t.me/San_industry_pharm';
const hhmm = (d) => new Date(d).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dayKey = (d) => new Date(d).toLocaleDateString('ru-RU');

/** Qo'llab-quvvatlash chati: CRM'dagi Telegram suhbati bilan bitta. Operator javoblari har 8 soniyada yangilanadi. */
export default function Support() {
  const { t } = useT();
  const [items, setItems] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef(null);

  const load = () => api.get('/webapp/support').then((r) => setItems(r.items)).catch(() => setItems((x) => x || []));
  useEffect(() => { load(); const id = setInterval(load, 8000); return () => clearInterval(id); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [items?.length]);

  const send = async () => {
    const v = text.trim();
    if (!v || sending) return;
    setSending(true);
    try {
      const m = await api.post('/webapp/support', { text: v });
      setItems((x) => [...(x || []), m]);
      setText('');
      tg?.HapticFeedback?.impactOccurred?.('light');
    } catch (e) { toast(e.message || 'Xatolik', 'bad'); }
    setSending(false);
  };

  let lastDay = null;
  return (
    <div className="chat">
      <div className="chat-list" aria-live="polite">
        {items === null && <div className="chat-empty"><Spinner /></div>}
        {items?.length === 0 && (
          <div className="chat-empty">
            <div className="empty-ic"><Icon name="chat" size={28} /></div>
            <b>{t('support_empty')}</b>
            <span className="tg-hint" style={{ fontSize: 15 }}>{t('support_empty_hint')}</span>
          </div>
        )}
        {items?.map((m) => {
          const day = dayKey(m.created_at);
          const sep = day !== lastDay; lastDay = day;
          return (
            <React.Fragment key={m.id}>
              {sep && <div className="chat-day">{day}</div>}
              <div className={`bubble ${m.direction === 'in' ? 'me' : 'op'}`}>
                {m.direction === 'out' && <span className="bubble-who">{t('support_team')}</span>}
                <span className="bubble-text">{m.text}</span>
                <span className="bubble-time">{hhmm(m.created_at)}</span>
              </div>
            </React.Fragment>
          );
        })}
        <div ref={end} />
      </div>

      <p className="chat-note">{t('support_note')} <button className="link" onClick={() => (tg?.openLink ? tg.openLink(SUPPORT_TG) : window.open(SUPPORT_TG, '_blank'))}>@San_industry_pharm</button></p>

      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={1} value={text} maxLength={2000} placeholder={t('support_ph')} aria-label={t('support_ph')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button type="submit" className="chat-send" disabled={!text.trim() || sending} aria-label={t('send')}><Icon name="send" size={18} stroke={2.4} /></button>
      </form>
    </div>
  );
}
