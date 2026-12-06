// Slim inlezen van prijslijsten van leveranciers: Excel, CSV, PDF of tekst uit een mail.
// Zoekt zelf de kolommen (code, omschrijving, prijs, eenheid, korting) of, zonder
// kolommen, de prijs op elke regel.

import type { Article } from './suppliers';
import { t as tx } from './ui';

export type Source = 'Excel' | 'CSV' | 'PDF' | 'tekst';
/** text: het begin van het bestand, om de leverancier te herkennen */
export interface ParseResult { articles: Article[]; source: Source; sheet?: string; text?: string }
const head = (rows: unknown[][]) => rows.slice(0, 25).map((r) => r.map((c) => String(c ?? '')).join(' ')).join('\n');

const PRICE_RE = /^€?\s*-?\d{1,3}(?:[.\s]\d{3})*(?:[.,]\d{1,4})?\s*€?$|^€?\s*-?\d+(?:[.,]\d{1,4})?\s*€?$/;
const UNITS = ['m²', 'm2', 'm³', 'm3', 'lm', 'm', 'st', 'stuk', 'stuks', 'pak', 'rol', 'kg', 'l', 'liter', 'zak', 'doos', 'plaat', 'set', 'pal'];

/** "1.234,56" / "1,234.56" / "1234.56" / "€ 12,5" -> getal */
export function toNumber(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  let s = String(raw ?? '').replace(/[€\s]/g, '').replace(/eur$/i, '');
  if (!s) return NaN;
  const lastComma = s.lastIndexOf(','), lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '');
  else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}

const isPrice = (c: string) => PRICE_RE.test(c.trim()) && isFinite(toNumber(c));
const isCode = (c: string) => { const t = c.trim(); return /^[A-Z0-9][A-Z0-9./_-]{1,19}$/i.test(t) && (/\d/.test(t) || /^[A-Z0-9./_-]+$/.test(t)); };
const norm = (c: unknown) => String(c ?? '').trim();

const HEAD = {
  code: ['artikelnummer', 'artikelnr', 'art.nr', 'artnr', 'code', 'referentie', 'ref', 'sku', 'ean', 'art'],
  name: ['omschrijving', 'benaming', 'productnaam', 'product', 'naam', 'description', 'artikel'],
  net: ['netto', 'nettoprijs', 'uw prijs', 'inkoopprijs', 'aankoopprijs'],
  price: ['prijs', 'price', 'tarief', 'eenheidsprijs', 'bruto', 'brutoprijs', 'adviesprijs', 'eur', '€'],
  discount: ['korting', 'disc', 'rabat', 'remise'],
  unit: ['eenheid', 'unit', 'verpakking', 'per'],
};

function findCol(head: string[], keys: string[], skip: number[] = []) {
  for (const k of keys) {
    const i = head.findIndex((h, j) => !skip.includes(j) && (h === k || h.includes(k)));
    if (i >= 0) return i;
  }
  return -1;
}

/** Tabel (rijen met cellen) -> artikels. */
export function parseRows(rowsIn: unknown[][]): Article[] {
  const rows = rowsIn.map((r) => r.map(norm)).filter((r) => r.some((c) => c));
  if (!rows.length) return [];

  // 1. kopregel zoeken in de eerste 20 rijen
  let hi = -1;
  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const h = rows[i].map((c) => c.toLowerCase());
    const hits = [HEAD.name, HEAD.price, HEAD.net, HEAD.code].filter((ks) => findCol(h, ks) >= 0).length;
    if (hits >= 2 && !rows[i].some(isPrice)) { hi = i; break; }
  }

  let iCode = -1, iName = -1, iPrice = -1, iDisc = -1, iUnit = -1;
  const body = rows.slice(hi + 1);
  const width = Math.max(...rows.map((r) => r.length));

  if (hi >= 0) {
    const h = rows[hi].map((c) => c.toLowerCase());
    iName = findCol(h, HEAD.name);
    iCode = findCol(h, HEAD.code, [iName]);
    iPrice = findCol(h, HEAD.net);
    if (iPrice < 0) { iPrice = findCol(h, HEAD.price, [iName, iCode]); iDisc = findCol(h, HEAD.discount); }
    iUnit = findCol(h, HEAD.unit, [iName, iCode, iPrice]);
  }

  // 2. aanvullen op basis van de inhoud van de kolommen
  const col = (j: number) => body.map((r) => r[j] ?? '').filter((c) => c);
  const ratio = (j: number, f: (c: string) => boolean) => { const c = col(j); return c.length ? c.filter(f).length / c.length : 0; };
  if (iPrice < 0) {
    let best = 0;
    for (let j = 0; j < width; j++) {
      const r = ratio(j, (c) => isPrice(c) && /[.,]\d{2}$/.test(c));
      if (r >= best && r > 0.5) { best = r; iPrice = j; } // bij gelijkspel: meest rechtse (meestal nettoprijs)
    }
    if (iPrice < 0) for (let j = width - 1; j >= 0; j--) if (ratio(j, isPrice) > 0.6) { iPrice = j; break; }
  }
  if (iName < 0) {
    let best = 0;
    for (let j = 0; j < width; j++) {
      if (j === iPrice) continue;
      const c = col(j); const avg = c.reduce((a, x) => a + (/[a-z]/i.test(x) ? x.length : 0), 0) / (c.length || 1);
      if (avg > best) { best = avg; iName = j; }
    }
  }
  if (iCode < 0) for (let j = 0; j < width; j++) if (j !== iName && j !== iPrice && ratio(j, isCode) > 0.6) { iCode = j; break; }
  if (iUnit < 0) for (let j = 0; j < width; j++) if (![iName, iPrice, iCode].includes(j) && ratio(j, (c) => UNITS.includes(c.toLowerCase().replace(/^per\s*/, ''))) > 0.6) { iUnit = j; break; }
  if (iName < 0 || iPrice < 0) return [];

  const out: Article[] = [];
  for (const r of body) {
    const name = r[iName];
    let price = toNumber(r[iPrice]);
    if (!name || !isFinite(price) || price <= 0 || /^(totaal|subtotaal|btw)/i.test(name)) continue;
    if (iDisc >= 0) { const d = toNumber(String(r[iDisc]).replace('%', '')); if (isFinite(d) && d > 0 && d < 100) price = price * (1 - d / 100); }
    out.push({ code: (iCode >= 0 && r[iCode]) || name, name, price: Math.round(price * 100) / 100, unit: iUnit >= 0 ? r[iUnit] : '' });
  }
  return out;
}

/** Losse tekst (PDF zonder kolommen, of de tekst van een mail): prijs per regel zoeken. */
export function parseLines(text: string): Article[] {
  const out: Article[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 6) continue;
    const m = line.match(/^(.*?)(?:€\s*)?(\d{1,3}(?:[.\s]\d{3})*,\d{2}|\d+[.,]\d{2})\s*(?:€|eur)?\s*(?:(?:\/|per)?\s*(m²|m2|m³|lm|m|st|stuk|stuks|pak|rol|kg|l|zak|doos))?\s*$/i);
    if (!m) continue;
    let name = m[1].replace(/[€:\-–]+\s*$/, '').trim();
    let unit = m[3] ?? '';
    const um = name.match(/\s(?:per\s)?(m²|m2|lm|st|stuk|pak|rol|kg|zak|doos)$/i);
    if (!unit && um) { unit = um[1]; name = name.slice(0, -um[0].length).trim(); }
    let code = '';
    const first = name.split(' ')[0];
    if (isCode(first) && /[\d-]/.test(first) && name.split(' ').length > 1) { code = first; name = name.slice(first.length).trim(); }
    if (!/[a-z]{3}/i.test(name) || /^(totaal|subtotaal|btw|pagina)/i.test(name)) continue;
    out.push({ code: code || name, name, price: toNumber(m[2]), unit });
  }
  return out;
}

function splitDelimited(text: string): string[][] {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const sample = lines.slice(0, 20).join('\n');
  const sep = sample.includes('\t') ? '\t' : (sample.match(/;/g)?.length ?? 0) >= (sample.match(/,/g)?.length ?? 0) / 2 ? ';' : ',';
  return lines.map((l) => {
    const cells: string[] = []; let cur = '', q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
}

/** Tekst die als tabel geplakt werd, of losse regels. */
export function parseText(text: string): ParseResult {
  const table = parseRows(splitDelimited(text));
  const lines = parseLines(text);
  return { articles: table.length >= lines.length * 0.6 && table.length ? table : lines, source: /[\t;]/.test(text) ? 'CSV' : 'tekst', text: text.slice(0, 3000) };
}

async function pdfRows(data: ArrayBuffer): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist');
  // zonder aparte worker (werkt in de app en in één los bestand)
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs');
  (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const rows: string[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as { str: string; transform: number[]; width: number }[]).filter((i) => i.str?.trim());
    const byY = new Map<number, typeof items>();
    for (const it of items) {
      const y = Math.round(it.transform[5] / 3) * 3;
      byY.set(y, [...(byY.get(y) ?? []), it]);
    }
    for (const y of [...byY.keys()].sort((a, b) => b - a)) {
      const its = byY.get(y)!.sort((a, b) => a.transform[4] - b.transform[4]);
      const cells: string[] = []; let lastEnd = -Infinity;
      for (const it of its) {
        const x = it.transform[4];
        if (cells.length && x - lastEnd < 8) cells[cells.length - 1] += (x - lastEnd > 1.5 ? ' ' : '') + it.str;
        else cells.push(it.str);
        lastEnd = x + it.width;
      }
      rows.push(cells.map((c) => c.trim()));
    }
  }
  return rows;
}

/** Elk bestand: .xlsx, .csv/.txt, .pdf */
export async function parseFile(name: string, data: ArrayBuffer): Promise<ParseResult> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'xlsx' || ext === 'xlsm') {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets = await readXlsxFile(new Blob([data]));
    let best: ParseResult = { articles: [], source: 'Excel' };
    for (const s of sheets) {
      const articles = parseRows(s.data as unknown[][]);
      if (articles.length > best.articles.length) best = { articles, source: 'Excel', sheet: s.sheet, text: head(s.data as unknown[][]) };
    }
    return best;
  }
  if (ext === 'xls') throw new Error(tx('Oud Excel-formaat (.xls). Bewaar het bestand in Excel als .xlsx en probeer opnieuw.'));
  if (ext === 'pdf') {
    const rows = await pdfRows(data);
    const table = parseRows(rows);
    const lines = parseLines(rows.map((r) => r.join(' ')).join('\n'));
    return { articles: table.length >= lines.length * 0.6 && table.length ? table : lines, source: 'PDF', text: head(rows) };
  }
  return parseText(new TextDecoder().decode(data));
}

/* ---------------------- vergelijken met de vorige lijst ---------------------- */

export interface PriceChange { article: Article; old: number; pct: number }
export interface Diff { changed: PriceChange[]; added: Article[]; removed: Article[]; same: number; avgPct: number }

const key = (a: Article) => (a.code && a.code !== a.name ? `c:${a.code.toLowerCase()}` : `n:${a.name.toLowerCase().replace(/\s+/g, ' ')}`);

export function compareLists(oldList: Article[], newList: Article[]): Diff {
  const old = new Map(oldList.map((a) => [key(a), a]));
  const seen = new Set<string>();
  const changed: PriceChange[] = []; const added: Article[] = []; let same = 0;
  for (const a of newList) {
    const k = key(a); seen.add(k);
    const o = old.get(k);
    if (!o) added.push(a);
    else if (Math.abs(o.price - a.price) >= 0.005) changed.push({ article: a, old: o.price, pct: ((a.price - o.price) / o.price) * 100 });
    else same++;
  }
  const removed = oldList.filter((a) => !seen.has(key(a)));
  const avgPct = changed.length ? changed.reduce((s, c) => s + c.pct, 0) / changed.length : 0;
  changed.sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct));
  return { changed, added, removed, same, avgPct };
}
