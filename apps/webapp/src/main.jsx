import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '@farm/shared';
import { api, tg } from './api.js';
import { I18nProvider, useT } from './i18n.js';
import '@farm/shared/styles.css';
import './app.css';
import Login from './pages/Login.jsx';
import Products from './pages/Products.jsx';
import Cart from './pages/Cart.jsx';
import Profile from './pages/Profile.jsx';
import Agent from './pages/Agent.jsx';
import Admin from './pages/Admin.jsx';

const EMPTY = { piece: {}, block: {} };

/** Savat: ikki alohida savat — donalab va ulgurji (blok). Telegram yopilsa ham saqlanadi. */
function useCart() {
  const [cart, setCart] = useState(() => {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem('farm.tg.cart')) }; } catch { return EMPTY; }
  });
  useEffect(() => { try { localStorage.setItem('farm.tg.cart', JSON.stringify(cart)); } catch { /* */ } }, [cart]);
  const set = (mode, id, qty) => setCart((c) => {
    const m = { ...c[mode] };
    if (qty > 0) m[id] = qty; else delete m[id];
    return { ...c, [mode]: m };
  });
  return {
    cart, set,
    add: (mode, id, qty = 1) => setCart((c) => ({ ...c, [mode]: { ...c[mode], [id]: (c[mode][id] || 0) + qty } })),
    clear: (mode) => setCart((c) => ({ ...c, [mode]: {} })),
    count: (mode) => Object.values(cart[mode]).reduce((s, n) => s + n, 0)
  };
}

const ICONS = {
  products: <path d="M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4" />,
  cart: <><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3h2.6l2.4 11.2a2 2 0 0 0 2 1.6h8.4a2 2 0 0 0 2-1.5L21.5 7H6" /></>,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
  agent: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  admin: <path d="M4 20V10m6 10V4m6 16v-7m4 7H2" />
};

function App() {
  const { t, setLang } = useT();
  const [user, setUser] = useState(undefined);
  const [tab, setTab] = useState(null);
  const c = useCart();

  useEffect(() => {
    tg?.ready();
    tg?.expand();
    const off = api.onUser((u) => {
      setUser(u);
      // Til tanlanmagan bo'lsa — profildagi tilni olamiz
      try { if (u?.lang && !localStorage.getItem('farm.tg.lang')) setLang(u.lang); } catch { /* */ }
    });
    (async () => {
      if (await api.refresh()) return;
      if (tg?.initData) {
        try {
          const r = await api.post('/webapp/auth', { initData: tg.initData });
          if (r.access_token) return api.setSession(r);
        } catch { /* login sahifasi */ }
      }
      setUser(null);
    })();
    return off;
  }, []); // eslint-disable-line

  if (user === undefined) return <div className="spinner" />;
  if (!user) return <Login />;

  const isAgent = user.role === 'agent';
  const isAdmin = user.role === 'super_admin' || ['edit', 'view'].includes(user.permissions?.agents);
  const tabs = [['products', t('tab_products')], ['cart', t('tab_cart')], isAgent && ['agent', t('tab_agent')], isAdmin && ['admin', t('tab_admin')], ['profile', t('tab_profile')]].filter(Boolean);
  const current = tab || (isAgent ? 'agent' : isAdmin ? 'admin' : 'products');
  const cartCount = c.count('piece') + c.count('block');

  return (
    <div className="tg-app">
      {current === 'products' && <Products c={c} goCart={() => setTab('cart')} />}
      {current === 'cart' && <Cart c={c} user={user} goProducts={() => setTab('products')} goOrders={() => setTab('profile:orders')} />}
      {current.startsWith('profile') && <Profile key={current} user={user} c={c} initial={current.split(':')[1]} goCart={() => setTab('cart')} />}
      {current === 'agent' && <Agent user={user} />}
      {current === 'admin' && <Admin />}
      <nav className="tabbar" aria-label="Bo'limlar">
        {tabs.map(([k, l]) => (
          <button key={k} className={current.split(':')[0] === k ? 'on' : ''} aria-current={current.split(':')[0] === k ? 'page' : undefined} onClick={() => setTab(k)}>
            <span className="ic">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k]}</svg>
              {k === 'cart' && cartCount > 0 && <span className="dot">{cartCount}</span>}
            </span>
            {l}
          </button>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}

const tgLang = tg?.initDataUnsafe?.user?.language_code === 'ru' ? 'ru' : 'uz';
createRoot(document.getElementById('root')).render(<I18nProvider initial={tgLang}><App /></I18nProvider>);
