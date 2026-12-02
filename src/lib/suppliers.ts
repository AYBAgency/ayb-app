import { CATALOG, type Option } from '../data/catalog';
import type { TradeId } from '../data/trades';

export interface Article { code: string; name: string; price: number; unit: string }
export interface Supplier { id: string; name: string; email: string; articles: Article[]; importedAt?: number }
/** Koppeling van een keuze (groep:optie) aan een artikel van een leverancier, of een eigen prijs. */
export type PriceLink = { supplierId: string; code: string } | { price: number };

export const optionKey = (group: string, option: string) => `${group}:${option}`;

/**
 * Leest een prijslijst: CSV (; of ,) of rechtstreeks geplakt uit Excel (tab).
 * Zoekt zelf de kolommen voor code, omschrijving, prijs en eenheid.
 */
export function parsePriceList(text: string): Article[] {
  const rows = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!rows.length) return [];
  const sep = rows[0].includes('\t') ? '\t' : rows[0].split(';').length >= rows[0].split(',').length ? ';' : ',';
  const split = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
  const head = split(rows[0]).map((h) => h.toLowerCase());
  const find = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  let iCode = find('code', 'artikel', 'art', 'ref', 'sku');
  let iName = find('omschrijving', 'naam', 'product', 'description', 'benaming');
  let iPrice = find('prijs', 'price', 'netto', 'tarief', 'eur');
  let iUnit = find('eenheid', 'unit', 'per');
  const hasHeader = iName >= 0 || iPrice >= 0;
  if (!hasHeader) { iCode = 0; iName = 1; iPrice = 2; iUnit = 3; }
  if (iName < 0) iName = iCode === 0 ? 1 : 0;
  if (iPrice < 0) iPrice = head.length - 1;
  const out: Article[] = [];
  for (const line of rows.slice(hasHeader ? 1 : 0)) {
    const c = split(line);
    const raw = (c[iPrice] ?? '').replace(/[€\s]/g, '');
    // 1.234,56 -> 1234.56 ; 1234.56 blijft
    const price = parseFloat(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
    if (!c[iName] || !isFinite(price)) continue;
    out.push({ code: c[iCode] || c[iName], name: c[iName], price, unit: (iUnit >= 0 && c[iUnit]) || '' });
  }
  return out;
}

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
