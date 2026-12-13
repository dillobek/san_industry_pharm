import React from 'react';

const P = {
  home: <><path d="M3.5 10.5 12 4l8.5 6.5" /><path d="M5.5 9v10.5h13V9" /><path d="M10 19.5v-5h4v5" /></>,
  orders: <><rect x="5" y="3.5" width="14" height="17" rx="2.5" /><path d="M9 8.5h6M9 12h6M9 15.5h3.5" /></>,
  leads: <><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" /></>,
  chat: <><path d="M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.3A7.5 7.5 0 1 1 20 11.5z" /></>,
  pharmacy: <><path d="M4 20V8l8-4.5L20 8v12" /><path d="M12 10v6M9 13h6" /><path d="M3 20h18" /></>,
  megaphone: <><path d="M4 10v4h3l7 4.5v-13L7 10z" /><path d="M17.5 9a4 4 0 0 1 0 6" /></>,
  invoice: <><path d="M6 3.5h9l3.5 3.5v13.5H6z" /><path d="M14.5 3.5V7.5h4M9 12h6M9 15.5h6" /></>,
  agents: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2" /><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.6c1.6.7 2.6 2.3 3 4.9" /></>,
  ledger: <><path d="M4 7h16M4 12h16M4 17h10" /><path d="m17 15 2.5 2.5L17 20" /></>,
  wallet: <><rect x="3.5" y="6" width="17" height="13" rx="2.5" /><path d="M3.5 9.5h17M16 14h1.5" /><path d="M6 6 15 3.5 16 6" /></>,
  box: <><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" /></>,
  flask: <><path d="M9.5 3.5h5M10.5 3.5v5.5L5 18.5a1.5 1.5 0 0 0 1.3 2.2h11.4a1.5 1.5 0 0 0 1.3-2.2L13.5 9V3.5" /><path d="M7.5 15h9" /></>,
  factory: <><path d="M3.5 20V10l5 3V10l5 3V6h7v14z" /><path d="M3.5 20h17M16.5 9.5h1M16.5 13h1M16.5 16.5h1" /></>,
  warehouse: <><path d="M3.5 9 12 4.5 20.5 9v11h-17z" /><path d="M7.5 20v-7h9v7M7.5 16.5h9" /></>,
  shield: <><path d="M12 3.5 19 6v5.5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  truck: <><path d="M3.5 6.5h10v10h-10zM13.5 10h4l3 3.5v3h-7" /><circle cx="7.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  bot: <><rect x="4.5" y="8" width="15" height="11" rx="3" /><path d="M12 4.5V8M9 13h.01M15 13h.01M9.5 16h5" /><path d="M2.5 12.5v2.5M21.5 12.5v2.5" /></>,
  send: <><path d="M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z" /></>,
  team: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" /></>,
  users: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" /><path d="M17 3.5l1.5 1.5L21 2.5" /></>,
  chart: <><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  right: <path d="m9 6 6 6-6 6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  panel: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9 4.5v15" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  monitor: <><rect x="3" y="4.5" width="18" height="12" rx="2" /><path d="M9 20h6M12 16.5V20" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2" /></>,
  logout: <><path d="M14 4.5H6.5v15H14" /><path d="M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  arrowIn: <><path d="M12 4v13M6.5 11.5 12 17l5.5-5.5" /><path d="M5 20h14" /></>,
  arrowOut: <><path d="M12 17V4M6.5 9.5 12 4l5.5 5.5" /><path d="M5 20h14" /></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m20.5 16-5-5-9 8.5" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />
};

export function Icon({ name, size = 18, stroke = 1.8, className, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>{P[name] || null}</svg>
  );
}
