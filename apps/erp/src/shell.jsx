import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChangePassword, Toaster, useAuth } from '@farm/shared';
import { Icon } from './icons.jsx';
import { getTheme, setTheme } from './theme.js';

/**
 * Admin panel bo'limlari. Har bir bo'lim o'z moduliga bog'langan: Sozlamalar → Rollar va huquqlar'da
 * har bir rol uchun alohida "ko'rish" yoki "tahrirlash" beriladi, ruxsati yo'q bo'limlar menyuda ko'rinmaydi.
 */
export const NAV = [
  { group: 'Asosiy', items: [
    { to: '/', label: 'Bosh panel', icon: 'home' }
  ] },
  { group: 'Savdo va CRM', items: [
    { to: '/sales', label: 'Buyurtmalar va fakturalar', icon: 'orders', module: 'sales' },
    { to: '/leads', label: 'Lidlar', icon: 'leads', module: 'crm' },
    { to: '/chats', label: 'Suhbatlar', icon: 'chat', module: 'crm', badge: 'unread' },
    { to: '/pharmacies', label: 'Dorixonalar', icon: 'pharmacy', module: 'crm' },
    { to: '/campaigns', label: 'Reklama manbalari', icon: 'megaphone', module: 'crm' },
    { to: '/agents', label: 'Agentlar va qarzdorlik', icon: 'agents', module: 'agents' }
  ] },
  { group: 'Moliya', items: [
    { to: '/ledger', label: "Barcha o'tkazmalar", icon: 'ledger', module: 'finance' },
    { to: '/finance', label: 'Kassa va foyda', icon: 'wallet', module: 'finance' }
  ] },
  { group: 'Mahsulotlar', items: [
    { to: '/products', label: 'Mahsulotlar va narxlar', icon: 'box', module: 'products' },
    { to: '/catalog', label: 'Xomashyo va retseptlar', icon: 'flask', module: 'production' }
  ] },
  { group: 'Ishlab chiqarish', items: [
    { to: '/production', label: 'Ishlab chiqarish', icon: 'factory', module: 'production' },
    { to: '/warehouse', label: 'Ombor', icon: 'warehouse', module: 'warehouse' },
    { to: '/qc', label: 'Sifat nazorati', icon: 'shield', module: 'qc' },
    { to: '/logistics', label: 'Logistika', icon: 'truck', module: 'logistics' }
  ] },
  { group: 'Telegram bot', items: [
    { to: '/bot', label: 'Bot boshqaruvi', icon: 'bot', module: 'bot' },
    { to: '/bot/broadcast', label: 'Ommaviy xabar', icon: 'send', module: 'bot' }
  ] },
  { group: 'Tizim', items: [
    { to: '/employees', label: 'Xodimlar', icon: 'team', module: 'employees' },
    { to: '/users', label: 'Foydalanuvchilar', icon: 'users', module: 'users' },
    { to: '/reports', label: 'Hisobotlar', icon: 'chart', module: 'reports' },
    { to: '/settings', label: 'Sozlamalar', icon: 'settings', module: 'settings' }
  ] }
];

const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } }
};

/** Suhbatlardagi o'qilmagan xabarlar soni (30 soniyada yangilanadi) */
function useUnread(api, enabled) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const load = () => api.get('/crm/conversations?unread=1')
      .then((r) => setN((r.items || []).reduce((s, c) => s + Number(c.unread || 0), 0))).catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [api, enabled]);
  return n;
}

export function AdminShell() {
  const { user, can, logout, api } = useAuth();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => store.get('farm.admin.collapsed', false));
  const [closed, setClosed] = useState(() => store.get('farm.admin.groups', {}));
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [theme, setThemeState] = useState(getTheme);
  const [menu, setMenu] = useState(false);
  const [pw, setPw] = useState(false);
  const menuRef = useRef(null);
  const unread = useUnread(api, can('crm'));

  useEffect(() => { setOpen(false); setMenu(false); }, [loc.pathname]);
  useEffect(() => {
    if (!menu) return undefined;
    const h = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    const k = (e) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [menu]);

  const groups = useMemo(() => NAV.map((g) => ({
    ...g, items: g.items.filter((i) => (!i.module || can(i.module)) && (!q || i.label.toLowerCase().includes(q.toLowerCase())))
  })).filter((g) => g.items.length), [can, q]);

  const current = useMemo(() => {
    let best = null;
    for (const g of NAV) for (const i of g.items) {
      const hit = i.to === '/' ? loc.pathname === '/' : loc.pathname === i.to || loc.pathname.startsWith(i.to + '/');
      if (hit && (!best || i.to.length > best.item.to.length)) best = { group: g.group, item: i };
    }
    return best;
  }, [loc.pathname]);

  const toggleGroup = (g) => { const n = { ...closed, [g]: !closed[g] }; setClosed(n); store.set('farm.admin.groups', n); };
  const toggleCollapsed = () => { setCollapsed(!collapsed); store.set('farm.admin.collapsed', !collapsed); };
  const pickTheme = (v) => { setTheme(v); setThemeState(v); };
  const initials = (user?.full_name || '?').split(' ').map((s) => s[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className={`admin${collapsed ? ' collapsed' : ''}${open ? ' open' : ''}`}>
      <aside className="sidebar" aria-label="Bo'limlar">
        <div className="sb-brand">
          <span className="logo-mark" aria-hidden="true">SP</span>
          <div><b>San Pharm Admin</b><small>Boshqaruv paneli</small></div>
        </div>
        <label className="sb-search">
          <Icon name="search" size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bo'lim qidirish…" aria-label="Bo'lim qidirish" />
        </label>
        <nav className="sb-nav">
          {groups.map((g) => (
            <div key={g.group} className={`sb-group${closed[g.group] && !q ? ' closed' : ''}`}>
              <button className="sb-group-btn" onClick={() => toggleGroup(g.group)} aria-expanded={!closed[g.group]}>
                {g.group}<Icon name="chevron" size={13} stroke={2.2} />
              </button>
              <div className="sb-items">
                {g.items.map((i) => {
                  const badge = i.badge === 'unread' ? unread : 0;
                  return (
                    <NavLink key={i.to} to={i.to} end={i.to === '/' || i.to === '/bot'} title={collapsed ? i.label : undefined}
                      className={({ isActive }) => (isActive ? 'nav active' : 'nav')}>
                      <Icon name={i.icon} size={18} />
                      <span className="lbl">{i.label}</span>
                      {badge > 0 && <span className="nav-badge">{badge > 99 ? '99+' : badge}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
          {!groups.length && <span className="small muted" style={{ padding: 10 }}>Hech narsa topilmadi</span>}
        </nav>
        <div className="sb-me">
          <span className="avatar">{initials}</span>
          <div className="col grow"><b>{user?.full_name}</b><small>{user?.role_name}</small></div>
        </div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} />

      <div className="workspace">
        <header className="topbar">
          <button className="icon-btn plain mobile-only" aria-label="Menyuni ochish" onClick={() => setOpen(true)}><Icon name="menu" size={20} /></button>
          <button className="icon-btn plain desktop-only" aria-label={collapsed ? 'Menyuni kengaytirish' : 'Menyuni yig\'ish'} title={collapsed ? 'Menyuni kengaytirish' : 'Menyuni yig\'ish'} onClick={toggleCollapsed}><Icon name="panel" size={19} /></button>
          <div className="crumbs">
            {current && current.group !== 'Asosiy' && <><span className="desktop-only">{current.group}</span><Icon name="right" size={14} className="desktop-only" /></>}
            <b>{current?.item.label || 'Bosh panel'}</b>
          </div>
          <span className="spacer" />
          <div className="theme-switch" role="group" aria-label="Mavzu">
            {[['light', 'sun', "Yorug'"], ['dark', 'moon', "Qorong'i"], ['system', 'monitor', 'Qurilma bo\'yicha']].map(([v, ic, l]) => (
              <button key={v} aria-pressed={theme === v} title={l} aria-label={l} onClick={() => pickTheme(v)}><Icon name={ic} size={15} /></button>
            ))}
          </div>
          <div className="menu" ref={menuRef}>
            <button className="icon-btn plain" aria-label="Profil menyusi" aria-expanded={menu} onClick={() => setMenu(!menu)}><span className="avatar">{initials}</span></button>
            {menu && (
              <div className="menu-pop" role="menu">
                <div className="mh"><b>{user?.full_name}</b><div className="small muted">{user?.role_name}</div></div>
                <button className="mi" role="menuitem" onClick={() => { setPw(true); setMenu(false); }}><Icon name="key" size={16} />Parolni o'zgartirish</button>
                <button className="mi danger" role="menuitem" onClick={logout}><Icon name="logout" size={16} />Chiqish</button>
              </div>
            )}
          </div>
        </header>
        <main className="main"><Outlet /></main>
      </div>
      {pw && <ChangePassword api={api} onClose={() => setPw(false)} />}
      <Toaster />
    </div>
  );
}
