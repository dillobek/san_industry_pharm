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
import Orders from './pages/Orders.jsx';
import { Icon } from './icons.jsx';

/** Telegram yorug'/qorong'i mavzusi */
function applyScheme() {
  const dark = tg?.colorScheme ? tg.colorScheme === 'dark' : false;
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
  try { tg?.setHeaderColor?.(dark ? '#0D1411' : '#F2F4F1'); tg?.setBackgroundColor?.(dark ? '#0D1411' : '#F2F4F1'); } catch { /* eski versiya */ }
}
applyScheme();
tg?.onEvent?.('themeChanged', applyScheme);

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

  const tabs = [['products', t('tab_products')], ['cart', t('tab_cart')], ['orders', t('tab_orders')], ['profile', t('tab_profile')]];
  const current = tab || 'products';
  const cartCount = c.count('piece') + c.count('block');

  return (
    <div className="tg-app">
      {current === 'products' && <Products c={c} goCart={() => setTab('cart')} goBigOrder={() => setTab('profile:big')} />}
      {current === 'cart' && <Cart c={c} user={user} goProducts={() => setTab('products')} goOrders={() => setTab('orders')} />}
      {current === 'orders' && <Orders goProducts={() => setTab('products')} />}
      {current.startsWith('profile') && <Profile key={current} user={user} initial={current.split(':')[1]} goProducts={() => setTab('products')} />}
      <nav className="tabbar" aria-label="Bo'limlar">
        {tabs.map(([k, l]) => (
          <button key={k} className={current.split(':')[0] === k ? 'on' : ''} aria-current={current.split(':')[0] === k ? 'page' : undefined} onClick={() => setTab(k)}>
            <span className="ic">
              <Icon name={k} size={22} stroke={current.split(':')[0] === k ? 2.2 : 1.8} />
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
