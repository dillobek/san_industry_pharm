/** Mavzu: 'system' (qurilmaga ergashadi), 'light' yoki 'dark'. <html data-theme> ga yoziladi. */
const KEY = 'farm.admin.theme';
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export const getTheme = () => {
  try { const v = localStorage.getItem(KEY); return ['light', 'dark', 'system'].includes(v) ? v : 'system'; } catch { return 'system'; }
};

export function applyTheme(pref = getTheme()) {
  const dark = pref === 'dark' || (pref === 'system' && media?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function setTheme(v) {
  try { localStorage.setItem(KEY, v); } catch { /* */ }
  applyTheme(v);
}

media?.addEventListener?.('change', () => { if (getTheme() === 'system') applyTheme('system'); });
