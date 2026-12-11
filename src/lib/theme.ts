import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

/**
 * Licht of donker. Standaard volgt de app de instelling van het toestel; bij Account › Weergave kiest de vakman zelf.
 * Bewaard per toestel (zoals de taal). Licht leest beter buiten in de zon.
 */
export type Theme = 'auto' | 'licht' | 'donker';
const KEY = 'ayb-thema';
const mq = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

export const getTheme = (): Theme => {
  try { const v = localStorage.getItem(KEY); return v === 'licht' || v === 'donker' ? v : 'auto'; } catch { return 'auto'; }
};
export const isDark = (t = getTheme()) => t === 'donker' || (t === 'auto' && (mq()?.matches ?? true));

export function applyTheme() {
  const dark = isDark();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#080B12' : '#F6F3EC');
  // klok en batterij bovenaan leesbaar houden
  if (Capacitor.isNativePlatform()) StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
}
export function setTheme(t: Theme) {
  try { if (t === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* geen opslag */ }
  applyTheme();
  dispatchEvent(new Event('ayb-thema'));
}
export function initTheme() {
  applyTheme();
  mq()?.addEventListener?.('change', applyTheme);
}
