import React from 'react';

/* Chiziqli ikonkalar (24×24, stroke = currentColor) */
const P = {
  products: <><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></>,
  cart: <><path d="M3 4h2.2l2.3 10.6a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.5L21 8H6.1" /><circle cx="9.5" cy="20" r="1.3" /><circle cx="17.5" cy="20" r="1.3" /></>,
  profile: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20.5c1.4-3.6 4.3-5.5 7.5-5.5s6.1 1.9 7.5 5.5" /></>,
  agent: <><rect x="3" y="7.5" width="18" height="12.5" rx="3" /><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3 13h18" /></>,
  orders: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" /></>,
  updown: <path d="m7 9 5-5 5 5M7 15l5 5 5-5" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  auto: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" /></>,
  home: <><path d="M4 10.5 12 4l8 6.5V20H4z" /><path d="M10 20v-5h4v5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  back: <path d="m15 6-6 6 6 6" />,
  box: <><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" /></>,
  factory: <><path d="M3 20V10l5 3V10l5 3V6l8 4v10z" /><path d="M7 17h2M12 17h2M17 17h1" /></>,
  handshake: <><path d="m11 17 2 2a1.5 1.5 0 0 0 2-2" /><path d="m14 14 2.5 2.5a1.5 1.5 0 0 0 2-2L15 11l-1.6 1.2a2 2 0 0 1-2.6-.2 1.6 1.6 0 0 1 .1-2.3L14 7.5 21 12" /><path d="M3 12 9 6.5 11 7.5M3 12l7 7" /></>,
  chat: <><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12z" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5S9.7 5.9 12 3.5z" /></>,
  phone: <path d="M5 4h3.5l1.5 4-2 1.3a10 10 0 0 0 6.7 6.7L16 14l4 1.5V19a1.5 1.5 0 0 1-1.6 1.5C10.6 20 4 13.4 3.5 5.6A1.5 1.5 0 0 1 5 4z" />,
  pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h3" /></>,
  cash: <><rect x="2.5" y="6" width="19" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9.5v5M18 9.5v5" /></>,
  bank: <><path d="M3 9.5 12 4l9 5.5M4.5 20h15M6 10.5v7M10 10.5v7M14 10.5v7M18 10.5v7" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  truck: <><path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3.3v3.2h-7" /><circle cx="6.5" cy="17.5" r="1.7" /><circle cx="17" cy="17.5" r="1.7" /></>,
  wallet: <><path d="M4 7.5h14.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2H16" /><circle cx="16.5" cy="13.5" r="1.2" /></>,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>,
  leaf: <><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14z" /><path d="M5 19 13 11" /></>,
  sparkle: <path d="M12 3.5 13.8 10l6.7 2-6.7 2L12 20.5 10.2 14l-6.7-2 6.7-2z" />,
  send: <path d="M20.5 3.5 3.5 10.5l7 3 3 7z M10.5 13.5l4-4" />
};

export function Icon({ name, size = 20, stroke = 1.9, className = '', style }) {
  return (
    <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[name]}
    </svg>
  );
}

/* Mahsulot shakli bo'yicha rasm (rasm yuklanmagan bo'lsa) */
const ART = {
  sirop: (
    <>
      <rect x="40" y="14" width="20" height="12" rx="3" fill="var(--art-c)" />
      <path d="M38 26h24v8c6 3 10 9 10 16v32a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8V50c0-7 4-13 10-16z" fill="var(--art-b)" />
      <rect x="34" y="52" width="32" height="22" rx="4" fill="#fff" opacity=".9" />
      <path d="M42 63h16M50 57v12" stroke="var(--art-c)" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  tomchi: (
    <>
      <rect x="43" y="10" width="14" height="22" rx="7" fill="var(--art-c)" />
      <rect x="40" y="30" width="20" height="8" rx="2" fill="var(--art-c)" opacity=".75" />
      <rect x="32" y="38" width="36" height="50" rx="9" fill="var(--art-b)" />
      <rect x="37" y="52" width="26" height="20" rx="4" fill="#fff" opacity=".9" />
      <path d="M50 56c3 4 5 6.5 5 9a5 5 0 0 1-10 0c0-2.5 2-5 5-9z" fill="var(--art-c)" />
    </>
  ),
  sprey: (
    <>
      <path d="M44 10h14l6 6h-6v6H44z" fill="var(--art-c)" />
      <rect x="42" y="22" width="16" height="10" rx="2" fill="var(--art-c)" opacity=".75" />
      <path d="M38 32h24a6 6 0 0 1 6 6v44a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8V38a6 6 0 0 1 6-6z" fill="var(--art-b)" />
      <rect x="37" y="48" width="26" height="24" rx="4" fill="#fff" opacity=".9" />
      <path d="M43 60c2.5-3 4.5-3 7 0s4.5 3 7 0" stroke="var(--art-c)" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="70" cy="12" r="2" fill="var(--art-c)" opacity=".6" /><circle cx="76" cy="17" r="2" fill="var(--art-c)" opacity=".4" />
    </>
  ),
  kapsula: (
    <>
      <g transform="rotate(-35 50 50)">
        <rect x="22" y="38" width="56" height="24" rx="12" fill="var(--art-b)" />
        <path d="M50 38h16a12 12 0 0 1 0 24H50z" fill="var(--art-c)" />
        <rect x="28" y="43" width="14" height="4" rx="2" fill="#fff" opacity=".7" />
      </g>
      <circle cx="74" cy="76" r="9" fill="var(--art-b)" opacity=".7" />
      <circle cx="26" cy="24" r="6" fill="var(--art-c)" opacity=".5" />
    </>
  ),
  boshqa: (
    <>
      <rect x="28" y="28" width="44" height="52" rx="10" fill="var(--art-b)" />
      <rect x="36" y="20" width="28" height="12" rx="4" fill="var(--art-c)" />
      <path d="M42 54h16M50 46v16" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </>
  )
};

export function FormArt({ form }) {
  return (
    <svg viewBox="0 0 100 100" className="art" aria-hidden="true" focusable="false">{ART[form] || ART.boshqa}</svg>
  );
}
