// CRM endi yagona admin panelning bir qismi (Savdo va CRM bo'limi). Eski /crm/ havolalari o'sha bo'limlarga yo'naltiriladi.
const MAP = { '': '/leads', orders: '/sales', chats: '/chats', pharmacies: '/pharmacies', campaigns: '/campaigns' };
const rest = window.location.pathname.slice(import.meta.env.BASE_URL.length).replace(/\/+$/, '');
const target = import.meta.env.VITE_ADMIN_URL || '';
window.location.replace(`${target}${MAP[rest] || '/leads'}${window.location.search}`);
