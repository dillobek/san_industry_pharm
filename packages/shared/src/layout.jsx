import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { ChangePassword, useAuth } from './auth.jsx';
import { Toaster } from './ui.jsx';

/** items: [{to, label, module?}] — module bo'lsa ruxsat tekshiriladi */
export function AppShell({ brand, items, theme = 'dark' }) {
  const { user, can, logout, api } = useAuth();
  const [pw, setPw] = useState(false);
  return (
    <div className={`shell shell-${theme}`}>
      <aside className="side">
        <div className="brand"><span className="logo-mark" aria-hidden="true">SP</span><div><b>{brand}</b><small>San Industry Pharm</small></div></div>
        <nav aria-label="Bo'limlar">
          {items.filter((i) => !i.module || can(i.module)).map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => (isActive ? 'nav active' : 'nav')}>
              <span>{i.label}</span>{i.badge ? <span className="nav-badge">{i.badge}</span> : null}
            </NavLink>
          ))}
        </nav>
        <div className="me">
          <span className="avatar">{(user?.full_name || '?').split(' ').map((s) => s[0]).join('').slice(0, 2)}</span>
          <div className="col"><b>{user?.full_name}</b><small>{user?.role_name}</small></div>
          <button className="icon-btn" aria-label="Parolni o'zgartirish" title="Parolni o'zgartirish" onClick={() => setPw(true)} style={{ fontSize: 12, fontWeight: 800 }}>***</button>
          <button className="icon-btn" aria-label="Chiqish" title="Chiqish" onClick={logout} style={{ fontSize: 12, fontWeight: 800 }}>Chiq</button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
      {pw && <ChangePassword api={api} onClose={() => setPw(false)} />}
      <Toaster />
    </div>
  );
}

export function Forbidden() {
  return <div className="card card-body">Bu bo'limga ruxsatingiz yo'q.</div>;
}
