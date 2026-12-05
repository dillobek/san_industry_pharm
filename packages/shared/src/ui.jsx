import React, { useCallback, useEffect, useState } from 'react';

export const Button = ({ variant = 'primary', className = '', ...p }) => <button className={`btn btn-${variant} ${className}`} {...p} />;

export const Card = ({ title, actions, children, className = '', pad = true }) => (
  <section className={`card ${className}`}>
    {(title || actions) && (
      <div className="card-head">{title && <h2>{title}</h2>}{actions && <div className="row gap8">{actions}</div>}</div>
    )}
    <div className={pad ? 'card-body' : ''}>{children}</div>
  </section>
);

export const Badge = ({ tone = 'mute', children }) => <span className={`badge badge-${tone}`}>{children}</span>;
export const StatusBadge = ({ map, value }) => {
  const [label, tone] = map[value] || [value, 'mute'];
  return <Badge tone={tone}>{label}</Badge>;
};

export const Kpi = ({ label, value, hint, tone }) => (
  <div className="card kpi"><span className="muted small strong">{label}</span><span className={`kpi-v ${tone ? 'c-' + tone : ''}`}>{value}</span>{hint && <span className="muted small">{hint}</span>}</div>
);

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="page-head">
    <div><h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>
    {actions && <div className="row gap8 wrap">{actions}</div>}
  </div>
);

/** columns: [{key, title, render?, align?}] */
export function Table({ columns, rows, onRow, empty = "Ma'lumot yo'q", rowKey = 'id', selected }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>{columns.map((c) => <th key={c.key} style={{ textAlign: c.align || 'left' }}>{c.title}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length} className="muted center pad">{empty}</td></tr>}
          {rows.map((r) => (
            <tr key={r[rowKey]} onClick={onRow ? () => onRow(r) : undefined} className={`${onRow ? 'clickable' : ''} ${selected === r[rowKey] ? 'selected' : ''}`}>
              {columns.map((c) => <td key={c.key} style={{ textAlign: c.align || 'left' }}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Field = ({ label, children, hint }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>
);
export const Input = (p) => <input className="input" {...p} />;
export const Textarea = (p) => <textarea className="input" rows={3} {...p} />;
export const Select = ({ options, ...p }) => (
  <select className="input" {...p}>
    {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
  </select>
);

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head"><h2>{title}</h2><button className="icon-btn" aria-label="Yopish" onClick={onClose}>×</button></div>
        <div className="card-body col gap12">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={value === t.value ? 'tab active' : 'tab'} onClick={() => onChange(t.value)}>
          {t.label}{t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const Alert = ({ tone = 'warn', children }) => <div className={`alert alert-${tone}`}>{children}</div>;
export const Spinner = () => <div className="spinner" aria-label="Yuklanmoqda" />;

/** Ma'lumot yuklash hooki */
export function useFetch(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      setState({ data: await fn(), error: null, loading: false });
    } catch (e) {
      setState({ data: null, error: e, loading: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

/** Xatolarni ko'rsatish uchun oddiy toast */
let toastFn = null;
export function toast(msg, tone = 'ok') { toastFn?.(msg, tone); }
export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    toastFn = (msg, tone) => {
      const id = Math.random();
      setItems((x) => [...x, { id, msg, tone }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
    };
    return () => { toastFn = null; };
  }, []);
  return <div className="toaster">{items.map((i) => <div key={i.id} className={`toast toast-${i.tone}`}>{i.msg}</div>)}</div>;
}

/** async tugma ishlovchisi: xatoni toast qiladi */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast(okMsg);
      return r;
    } catch (e) {
      toast(e.message, 'bad');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return [run, busy];
}
