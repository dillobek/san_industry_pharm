import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '@farm/shared';
import { api, tg } from './api.js';
import '@farm/shared/styles.css';
import './app.css';
import Login from './pages/Login.jsx';
import Shop from './pages/Shop.jsx';
import Agent from './pages/Agent.jsx';
import Admin from './pages/Admin.jsx';


function App() {
  const [user, setUser] = useState(undefined);
  const [mode, setMode] = useState(null);

  useEffect(() => {
    tg?.ready();
    tg?.expand();
    const off = api.onUser(setUser);
    (async () => {
      // 1) Saqlangan sessiya  2) Telegram initData orqali avtomatik kirish
      if (await api.refresh()) return;
      if (tg?.initData) {
        try {
          const r = await api.post('/webapp/auth', { initData: tg.initData });
          if (r.access_token) return api.setSession(r);
        } catch { /* login sahifasi ko'rsatiladi */ }
      }
      setUser(null);
    })();
    return off;
  }, []);

  if (user === undefined) return <div className="spinner" />;
  if (!user) return <Login />;

  const isAgent = user.role === 'agent';
  const isAdmin = user.role === 'super_admin' || ['edit', 'view'].includes(user.permissions?.agents);
  const current = mode || (isAgent ? 'agent' : isAdmin ? 'admin' : 'shop');
  const modes = [isAgent && ['agent', 'Agent'], isAdmin && ['admin', 'Admin'], ['shop', 'Katalog']].filter(Boolean);

  return (
    <div className="tg-app">
      {modes.length > 1 && (
        <div className="seg" role="group" aria-label="Rejim">
          {modes.map(([k, l]) => <button key={k} aria-pressed={current === k} className={current === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}
        </div>
      )}
      {current === 'agent' && <Agent user={user} />}
      {current === 'admin' && <Admin />}
      {current === 'shop' && <Shop user={user} />}
      <Toaster />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
