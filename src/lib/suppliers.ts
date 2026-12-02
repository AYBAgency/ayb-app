import { CATALOG, type Option } from '../data/catalog';
import type { TradeId } from '../data/trades';
import { parseText } from './pricelist';

export interface Article { code: string; name: string; price: number; unit: string }
export interface PriceUpdate { at: number; source: string; changed: number; added: number; removed: number; avgPct: number }
export interface Supplier { id: string; name: string; email: string; articles: Article[]; importedAt?: number; history?: PriceUpdate[] }
/** Koppeling van een keuze (groep:optie) aan een artikel van een leverancier, of een eigen prijs. */
export type PriceLink = { supplierId: string; code: string } | { price: number };

export const optionKey = (group: string, option: string) => `${group}:${option}`;

/** Oude naam, blijft bestaan: tekst inlezen. */
export const parsePriceList = (text: string): Article[] => parseText(text).articles;

/** Aankoopprijs van een keuze: gekoppeld artikel, eigen prijs, of voorbeeldprijs. */
export function purchasePrice(
  group: string, opt: Option, links: Record<string, PriceLink> = {}, suppliers: Supplier[] = [],
): { price: number; example: boolean; supplier?: Supplier; article?: Article } {
  const link = links[optionKey(group, opt.id)];
  if (link && 'price' in link) return { price: link.price, example: false };
  if (link) {
    const supplier = suppliers.find((s) => s.id === link.supplierId);
    const article = supplier?.articles.find((a) => a.code === link.code);
    if (supplier && article) return { price: article.price, example: false, supplier, article };
  }
  return { price: opt.price, example: opt.price > 0 };
}

/** Eenvoudige suggestie: artikel waarvan de naam het best overeenkomt met de keuze. */
export function suggest(opt: Option, articles: Article[]): Article | undefined {
  const tokens = `${opt.label} ${opt.sub ?? ''}`.toLowerCase().split(/[^a-z0-9à-ü]+/);
  const words = tokens.filter((w) => w.length > 2 && !/^\d+$/.test(w));
  // getallen uit de productnaam (bv. "16" in "PIR 16 cm") moeten ook in het artikel staan
  const numbers = opt.label.toLowerCase().split(/[^a-z0-9]+/).filter((w) => /^\d+$/.test(w));
  let best: Article | undefined, score = 0;
  for (const a of articles) {
    const n = a.name.toLowerCase();
    if (numbers.some((d) => !new RegExp(`(^|\\D)${d}(\\D|$)`).test(n))) continue;
    const s = words.filter((w) => n.includes(w)).length + numbers.length;
    if (s > score) { score = s; best = a; }
  }
  return score >= Math.min(2, words.length + numbers.length) ? best : undefined;
}

export const tradeOptions = (trade: TradeId) =>
  CATALOG[trade].flatMap((g) => g.options.filter((o) => !o.none && o.price > 0).map((o) => ({ group: g, opt: o })));
