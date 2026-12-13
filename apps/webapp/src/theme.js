import { tg } from './api.js';

/** Mavzu: 'auto' — Telegram'ga ergashadi, 'light' yoki 'dark' — foydalanuvchi tanlagan */
const KEY = 'farm.tg.theme';
export const THEMES = ['auto', 'light', 'dark'];

export function getTheme() {
  try { const v = localStorage.getItem(KEY); return THEMES.includes(v) ? v : 'auto'; } catch { return 'auto'; }
}

export function applyTheme() {
  const pref = getTheme();
  const dark = pref === 'auto' ? tg?.colorScheme === 'dark' : pref === 'dark';
  document.documentElement.dataset.scheme = dark ? 'dark' : 'light';
  const bg = dark ? '#000000' : '#F2F2F7';
  try { tg?.setHeaderColor?.(bg); tg?.setBackgroundColor?.(bg); tg?.setBottomBarColor?.(dark ? '#161618' : '#F9F9F9'); } catch { /* eski versiya */ }
}

export function setTheme(v) {
  try { localStorage.setItem(KEY, v); } catch { /* */ }
  applyTheme();
}
