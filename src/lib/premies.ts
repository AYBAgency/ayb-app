// Premies, energiebesparing en lening bij de offerte.
// Bedragen uit officiële bronnen (nagekeken 30 nov 2026); vóór de lancering opnieuw controleren.
import type { Customer } from '../store';
import type { TradeId } from '../data/trades';
import type { QuoteLine } from './quote';
import { t } from './ui';

export type Region = 'vl' | 'wal' | 'bru';
export interface CalcInput {
  region?: Region; incCat?: 1 | 2 | 3 | 4; nlInc?: 'laag' | 'hoog';
  cur?: string; gas?: number; heat?: 'gas' | 'wp' | 'elek'; term?: number;
}
export const calcDefaults = (c: Customer): Required<CalcInput> => ({
  region: 'vl', incCat: 3, nlInc: 'laag', cur: '', gas: c.country === 'BE' ? 17000 : 1500, heat: 'gas', term: 15, ...c.calc,
} as Required<CalcInput>);

const sum = (ls: QuoteLine[]) => ls.reduce((a, l) => a + l.qty * (l.material + l.labour), 0);
const r0 = (n: number) => Math.round(n);

export interface Premie { total: number; lines: { name: string; amount: number; note?: string }[]; notes: string[]; src: string }

export function premie(trade: TradeId, c: Customer, lines: QuoteLine[], inp: Required<CalcInput>): Premie {
  const out: Premie = { total: 0, lines: [], notes: [], src: '' };
  const add = (name: string, amount: number, note?: string) => { amount = Math.max(0, r0(amount)); out.lines.push({ name, amount, note }); out.total += amount; };
  const w = c.wishes ?? {};
  const isol = lines.filter((l) => l.group === 'Isolatie');
  const glasM2 = lines.find((l) => l.group === 'Ramen')?.qty ?? 0;
  if (c.country === 'NL') {
    out.src = t('ISDE, RVO');
    if (trade === 'dak') {
      if (!isol.length) { out.notes.push(t('Geen subsidie: er wordt geen isolatie geplaatst. Kies isolatie om ISDE te krijgen.')); return out; }
      const area = Math.min(200, Math.floor(isol[0].qty));
      if (area < 20) { out.notes.push(t('Minder dan 20 m² dakisolatie: geen ISDE.')); return out; }
      add(t('Dakisolatie {area} m² × € 16,25', { area }), area * 16.25, t('Rd minstens 3,5'));
    } else if (trade === 'ramen') {
      if (w.glas !== 'triple') { out.notes.push(t('Geen ISDE voor dit glas. Kies driedubbel glas (of HR++) voor subsidie.')); return out; }
      const a = Math.min(45, glasM2 * 0.85);
      if (a < 3) { out.notes.push(t('Minder dan 3 m² glas: geen ISDE.')); return out; }
      add(t('Driedubbel glas {v} m² × € 111', { v: a.toFixed(1).replace('.', ',') }), a * 111, t('U-waarde glas maximaal 0,7'));
    } else { out.notes.push(t('Voor dit werk bestaat geen ISDE-subsidie.')); return out; }
    out.notes.push(t('Doet de klant binnen 24 maanden nog een tweede isolatiemaatregel, dan verdubbelt dit bedrag.'));
    out.notes.push(t('Voorwaarden: uitgevoerd door een vakman, woning gebouwd voor 2019, aanvragen binnen 24 maanden na de werken.'));
    return out;
  }
  if (inp.region === 'wal') { out.src = t('SPW Wallonie'); out.notes.push(t('Wallonië: de overgangsregeling voor renovatiepremies liep af op 30 september 2026. De nieuwe bedragen zijn nog niet bekend.')); return out; }
  if (inp.region === 'bru') { out.src = t('Renolution'); out.notes.push(t('Brussel: de Renolution-bedragen voor 2025 en 2026 zijn nog niet gepubliceerd.')); return out; }
  out.src = t('Mijn VerbouwPremie, Vlaanderen');
  const pc = ({ 3: 0.35, 4: 0.5 } as Record<number, number>)[inp.incCat];
  if (!pc) { out.notes.push(t('Inkomenscategorie 1 of 2: sinds 1 maart 2026 geen premie meer voor dak, muren, ramen of vloer.')); return out; }
  const eur = (n: number) => `€ ${r0(n).toLocaleString('nl-BE')}`;
  if (trade === 'dak') {
    if (!isol.length) { out.notes.push(t('Geen premie: de premie voor het dak vraagt nieuwe isolatie (Rd minstens 4,5).')); return out; }
    const base = Math.min(11500, sum(lines.filter((l) => l.group !== 'Goten')));
    if (base < 1000) { out.notes.push(t('Factuur onder € 1.000: geen premie.')); return out; }
    const cap = inp.incCat === 4 ? 5750 : 4025;
    add(t('Dak: {v}% van {v2}', { v: pc * 100, v2: eur(base) }), Math.min(base * pc, cap), t('maximaal {v}', { v: eur(cap) }));
  } else if (trade === 'ramen') {
    const base = Math.min(11500, sum(lines.filter((l) => l.group !== 'Binnenafwerking')));
    if (base < 1000) { out.notes.push(t('Factuur onder € 1.000: geen premie.')); return out; }
    const cap = inp.incCat === 4 ? 5250 : 3675;
    add(t('Ramen en buitendeuren: {v}% van {v2}', { v: pc * 100, v2: eur(base) }), Math.min(base * pc, cap), t('maximaal {v}', { v: eur(cap) }));
  } else { out.notes.push(t('Voor dit werk bestaat geen Mijn VerbouwPremie.')); return out; }
  out.notes.push(t('Voorwaarden: eigenaar die er woont, woning aangesloten voor 2006, uitgevoerd door een aannemer. De klant vraagt de premie zelf aan via Mijn VerbouwLoket, binnen 2 jaar na de eindfactuur.'));
  return out;
}

/* ------------ energie ------------ */
export const CUR: Partial<Record<TradeId, [string, string, number][]>> = {
  dak: [['geen', t('Niet geïsoleerd'), 2.0], ['oud5', t('Oude isolatie 4 tot 6 cm'), 0.7], ['oud10', t('Isolatie 8 tot 12 cm'), 0.4]],
  ramen: [['enkel', 'Enkel glas', 5.0], ['oud', 'Oud dubbel glas', 2.9], ['hr', 'HR-glas', 1.8]],
};
export const HEAT = [['gas', t('Aardgas')], ['wp', t('Warmtepomp')], ['elek', t('Elektrische verwarming')]] as const;
// energieprijzen (CallMePower 29 nov 2026, Energievergelijk 1 dec 2026)
const PRICE = { BE: { gas: 0.1416, el: 0.4555 }, NL: { gas: 1.762 / 9.77, el: 0.324 } };
const KGH = 62.4; // kilograaduren per jaar (gemiddelde winter)

export interface Energy { ok: boolean; kwh: number; eur: number; why: string }
export function energy(trade: TradeId, c: Customer, lines: QuoteLine[], inp: Required<CalcInput>): Energy {
  const L = CUR[trade];
  if (!L) return { ok: false, kwh: 0, eur: 0, why: t('Bij dit werk verandert het energieverbruik niet merkbaar.') };
  const cur = L.find((x) => x[0] === inp.cur) ?? (trade === 'ramen' ? L[1] : L[0]);
  const w = c.wishes ?? {};
  let A = 0, Unew = 0, what = '';
  if (trade === 'dak') {
    const isol = lines.find((l) => l.group === 'Isolatie');
    if (!isol) return { ok: false, kwh: 0, eur: 0, why: t('Zonder nieuwe isolatie verandert het energieverbruik niet.') };
    const Rd = w.isolatie === 'pir16' ? 7.2 : 5.4;
    A = isol.qty; Unew = 1 / (Rd + 0.2); what = t('Dak van {v} m²: nu {v2} (U {v3}), straks Rd {v4}', { v: r0(A), v2: cur[1].toLowerCase(), v3: cur[2].toFixed(1).replace('.', ','), v4: Rd.toFixed(1).replace('.', ',') });
  } else {
    A = lines.find((l) => l.group === 'Ramen')?.qty ?? 0;
    if (!A) return { ok: false, kwh: 0, eur: 0, why: t('Nog geen ramen gemeten.') };
    Unew = w.glas === 'triple' ? 0.9 : 1.3; what = t('{v} m² ramen: nu {v2} (Uw {v3}), straks Uw {v4}', { v: A.toFixed(1).replace('.', ','), v2: cur[1].toLowerCase(), v3: cur[2].toFixed(1).replace('.', ','), v4: Unew.toFixed(1).replace('.', ',') });
  }
  const be = c.country === 'BE';
  const gasKwh = be ? inp.gas : inp.gas * 9.77; // NL: m³ -> kWh
  let kwh = Math.max(0, (cur[2] - Unew) * A * KGH / 0.9);
  kwh = Math.min(kwh, gasKwh * 0.4); // nooit meer dan 40% van het huidige verbruik
  const p = PRICE[c.country];
  const eur = inp.heat === 'gas' ? kwh * p.gas : inp.heat === 'wp' ? kwh * 0.9 / 3.5 * p.el : kwh * 0.9 * p.el;
  return { ok: true, kwh, eur, why: t('{what}. Begrensd op 40% van het huidige verbruik. Gerekend met de huidige energieprijs en een gemiddelde winter. Het echte verbruik hangt af van de bewoners.', { what }) };
}

/* ------------ lening ------------ */
export interface Loan { none?: boolean; why: string; name?: string; rate?: number; term?: number; terms?: number[]; P?: number; m?: number; src?: string }
const annuity = (P: number, rate: number, years: number) => { const n = years * 12, r = rate / 100 / 12; return r === 0 ? P / n : P * r / (1 - Math.pow(1 + r, -n)); };
export function loan(c: Customer, amount: number, inp: Required<CalcInput>): Loan {
  const be = c.country === 'BE';
  if (be && inp.region !== 'vl') return { none: true, why: inp.region === 'wal' ? t('Wallonië heeft een eigen renovatielening (Rénopack). Voorwaarden nog niet nagekeken.') : t('Brussel heeft een eigen groene lening. Voorwaarden nog niet nagekeken.') };
  if (be) {
    const rate = ({ 1: null, 2: 1.5, 3: 0.5, 4: 0 } as Record<number, number | null>)[inp.incCat];
    if (rate == null) return { none: true, why: t('Inkomenscategorie 1 heeft geen toegang tot Mijn VerbouwLening.') };
    const terms = [10, 15, 20, 25], term = terms.includes(inp.term) ? inp.term : 15, P = Math.max(4000, Math.min(60000, amount));
    return { name: t('Mijn VerbouwLening'), rate, term, terms, P, m: annuity(P, rate, term), src: t('Vlaanderen.be, 7 jan 2026'),
      why: t('Inkomenscategorie {incCat}: {v}% rente, tot € 60.000 en maximaal 25 jaar. Via het Energiehuis. De klant vraagt de lening zelf aan, AYB levert de offerte die daarvoor nodig is.', { incCat: inp.incCat, v: String(rate).replace('.', ',') }) };
  }
  const rate = inp.nlInc === 'laag' ? 0 : 4.57;
  const terms = [7, 10, 15, 20], term = terms.includes(inp.term) ? inp.term : 15, P = Math.max(1000, Math.min(29000, amount));
  return { name: t('Energiebespaarlening (Warmtefonds)'), rate, term, terms, P, m: annuity(P, rate, term), src: t('Warmtefonds / Consumentenbond, 19 nov 2026'),
    why: inp.nlInc === 'laag' ? t('Huishoudinkomen tot € 60.000: 0% rente. Tot € 29.000, vaste rente, geen afsluitkosten.') : t('Huishoudinkomen boven € 60.000: rond 4,6% rente (nakijken op warmtefonds.nl).') };
}
