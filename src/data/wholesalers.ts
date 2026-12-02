import type { TradeId } from './trades';
import type { Country } from '../store';

/** Gekende groothandels en fabrikanten, om snel te kiezen en de leverancier in een prijslijst te herkennen. */
export interface Wholesaler { name: string; countries: Country[]; trades: TradeId[] | 'all'; alias?: string[] }

export const WHOLESALERS: Wholesaler[] = [
  { name: 'BigMat', countries: ['BE'], trades: 'all' },
  { name: 'Gedimat', countries: ['BE'], trades: 'all' },
  { name: 'Deschacht', countries: ['BE'], trades: ['dak', 'afwerking', 'tuin'] },
  { name: 'Wienerberger', countries: ['BE', 'NL'], trades: ['dak', 'tuin'], alias: ['koramic'] },
  { name: 'Eternit', countries: ['BE', 'NL'], trades: ['dak'] },
  { name: 'Velux', countries: ['BE', 'NL'], trades: ['dak', 'ramen'] },
  { name: 'Deceuninck', countries: ['BE', 'NL'], trades: ['ramen'] },
  { name: 'Reynaers', countries: ['BE', 'NL'], trades: ['ramen'] },
  { name: 'Schüco', countries: ['BE', 'NL'], trades: ['ramen'], alias: ['schuco'] },
  { name: 'Aliplast', countries: ['BE'], trades: ['ramen'] },
  { name: 'Van Marcke', countries: ['BE'], trades: ['afwerking'] },
  { name: 'Facq', countries: ['BE'], trades: ['afwerking'] },
  { name: 'Stiho', countries: ['NL'], trades: 'all' },
  { name: 'PontMeyer', countries: ['NL'], trades: 'all', alias: ['pont meyer'] },
  { name: 'BMN', countries: ['NL'], trades: 'all' },
  { name: 'Raab Karcher', countries: ['NL'], trades: 'all' },
  { name: 'Bouwmaat', countries: ['NL'], trades: 'all' },
  { name: 'Dakpunt', countries: ['NL'], trades: ['dak'] },
  { name: 'Jongeneel', countries: ['NL'], trades: ['dak', 'ramen', 'afwerking'] },
];

export const wholesalersFor = (country: Country, trade: TradeId) =>
  WHOLESALERS.filter((w) => w.countries.includes(country) && (w.trades === 'all' || w.trades.includes(trade)));

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const has = (hay: string, name: string) => new RegExp(`(^|[^a-z0-9])${words(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(hay);

/** Leverancier zoeken in de tekst van een prijslijst of mail: eerst uw eigen leveranciers, dan gekende namen. */
export function detectSupplier(text: string, own: { id: string; name: string; email?: string }[]): { id?: string; name: string } | null {
  const hay = words(text);
  for (const s of own) {
    const domain = s.email?.split('@')[1];
    if (has(hay, s.name) || (domain && hay.includes(words(domain)))) return { id: s.id, name: s.name };
  }
  for (const w of WHOLESALERS) if ([w.name, ...(w.alias ?? [])].some((n) => has(hay, n))) return { name: w.name };
  return null;
}
