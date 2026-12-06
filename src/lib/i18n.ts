import type { Account, Customer } from '../store';
import { DICT } from '../data/dict';
import { TERMS } from '../data/terms';
import { uiLang } from './ui';

/** Talen voor alles wat de klant ziet: offerte, factuur, klantenpagina, mails en sms. */
export type Lang = 'nl' | 'fr' | 'en' | 'de';
export const LANGS: Record<Lang, string> = { nl: 'Nederlands', fr: 'Français', en: 'English', de: 'Deutsch' };
export const LOCALE: Record<Lang, string> = { nl: 'nl-BE', fr: 'fr-BE', en: 'en-GB', de: 'de-BE' };
const IDX: Record<Exclude<Lang, 'nl'>, number> = { fr: 0, en: 1, de: 2 };

export const langOf = (a: Account | null | undefined, c?: Customer | null): Lang => c?.lang ?? a?.lang ?? uiLang();

/** Vertaal een Nederlandse zin; {naam} wordt ingevuld. Onbekend blijft Nederlands. */
export function tr(lang: Lang, nl: string, vars: Record<string, string | number> = {}): string {
  const s = lang === 'nl' ? nl : DICT[nl]?.[IDX[lang]] ?? nl;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}
export const translator = (lang: Lang) => (nl: string, vars?: Record<string, string | number>) => tr(lang, nl, vars);

/** Producten en keuzes uit de catalogus ("Keramische pan · Natuurrood"). */
export function term(lang: Lang, nl: string): string {
  if (lang === 'nl') return nl;
  return nl.split(' · ').map((p) => TERMS[p]?.[IDX[lang]] ?? p).join(' · ');
}
const UNITS: Record<string, [string, string, string]> = { stuk: ['pièce', 'pc', 'Stk.'], forfait: ['forfait', 'lump sum', 'pauschal'], uur: ['heure', 'hour', 'Std.'] };
export const unit = (lang: Lang, u: string) => (lang === 'nl' ? u : UNITS[u]?.[IDX[lang]] ?? u);

export const dateL = (lang: Lang, t: number, style: 'long' | 'short' = 'long') => new Date(t).toLocaleDateString(LOCALE[lang], { dateStyle: style });
