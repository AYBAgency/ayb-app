import { UI } from '../data/ui-dict';

/**
 * Taal van de app zelf (wat de vakman ziet): Nederlands, Frans of Engels.
 * Staat los van de taal van elke klant (offerte, factuur, klantenpagina: zie i18n.ts).
 * Eerste keer: de taal van het toestel, anders Nederlands.
 */
export type UiLang = 'nl' | 'fr' | 'en';
export const UI_LANGS: Record<UiLang, string> = { nl: 'Nederlands', fr: 'Français', en: 'English' };
export const UI_LOCALE: Record<UiLang, string> = { nl: 'nl-BE', fr: 'fr-BE', en: 'en-GB' };
/** Taal voor de spraakherkenning. */
export const SPEECH_LOCALE: Record<UiLang, string> = { nl: 'nl-BE', fr: 'fr-BE', en: 'en-GB' };

const KEY = 'ayb-taal';

export function deviceLang(langs: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]): UiLang {
  for (const l of langs) {
    const c = (l || '').slice(0, 2).toLowerCase();
    if (c === 'nl' || c === 'fr' || c === 'en') return c;
  }
  return 'nl';
}

function load(): UiLang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'nl' || v === 'fr' || v === 'en') return v;
  } catch { /* geen opslag */ }
  if (import.meta.env?.MODE === 'test') return 'nl'; // tests lopen in het Nederlands
  return deviceLang();
}

let current: UiLang = load();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export const uiLang = () => current;
export const uiLocale = () => UI_LOCALE[current];
/** Gekozen door de gebruiker (of nog de taal van het toestel)? */
export const uiLangChosen = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };

/**
 * Wissel de taal van de app. Waar het toestel de keuze kan bewaren, laadt de app opnieuw,
 * zodat echt alles in de nieuwe taal staat. Anders tekent de app zich opnieuw (event 'ayb-taal').
 */
export function setUiLang(l: UiLang) {
  let saved = false;
  try { localStorage.setItem(KEY, l); saved = localStorage.getItem(KEY) === l; } catch { /* geen opslag */ }
  if (l === current) return;
  current = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  if (saved) {
    try { sessionStorage.setItem('ayb-taal-wissel', '1'); } catch { /* geen opslag */ }
    location.reload();
  } else dispatchEvent(new Event('ayb-taal'));
}

/** Net van taal gewisseld (dan geen openingsanimatie en, in de demo, niet opnieuw beginnen). */
export function justSwitchedLang(): boolean {
  try {
    const v = sessionStorage.getItem('ayb-taal-wissel');
    sessionStorage.removeItem('ayb-taal-wissel');
    return v === '1';
  } catch { return false; }
}

/**
 * Vertaal een Nederlandse tekst van de app naar de gekozen taal; {naam} wordt ingevuld.
 * Wat (nog) niet vertaald is, blijft Nederlands.
 */
export function t(nl: string, vars?: Record<string, string | number | null | undefined>): string {
  const s = current === 'nl' ? nl : UI[nl]?.[current === 'fr' ? 0 : 1] ?? nl;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k] ?? '') : m)) : s;
}
