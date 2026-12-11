import { CATALOG, BASIS_UNIT, type Basis } from '../data/catalog';
import type { Account, Customer } from '../store';
import { purchasePrice } from './suppliers';
import { tradeById } from '../data/trades';
import { emptySurvey, faceArea, floorArea, perimeter, wallArea, type Survey } from './survey';

export interface QuoteLine {
  id: string;
  group: string;
  label: string;
  qty: number;
  unit: string;
  material: number; // verkoopprijs materiaal per eenheid (incl. marge)
  labour: number; // verkoopprijs arbeid per eenheid
  purchase?: number; // aankoopprijs materiaal per eenheid (voor de bestelling)
  example?: boolean; // voorbeeldprijs, nog niet van de leverancier
  supplierId?: string;
  articleCode?: string;
}

export interface Quote {
  nr: string;
  lines: QuoteLine[];
  vat: number; // 6, 9 of 21
  createdAt: number;
  signedAt?: number;
  signerName?: string;
  signature?: string; // afbeelding (data-URL)
}

/** Hoeveelheden uit de opmeting. */
export function quantities(s: Survey = emptySurvey()): Record<Basis, number> {
  const binnen = s.rooms.filter((r) => r.area === 'binnen');
  const tuin = s.rooms.filter((r) => r.area !== 'binnen');
  const openings = s.rooms.flatMap((r) => r.openings);
  const ramen = openings.filter((o) => o.kind === 'raam');
  const dakF = s.roof.filter((f) => f.covering !== 'plat');
  const q = {
    dak: s.roof.filter((f) => f.covering !== 'plat').reduce((a, f) => a + faceArea(f), 0),
    plat: s.roof.filter((f) => f.covering === 'plat').reduce((a, f) => a + faceArea(f), 0),
    goot: s.roof.filter((f) => f.covering !== 'plat').reduce((a, f) => a + f.width, 0),
    'ramen-m2': ramen.reduce((a, o) => a + o.width * o.height, 0),
    ramen: ramen.length,
    deuren: openings.filter((o) => o.kind === 'deur').length,
    vloer: binnen.reduce((a, r) => a + floorArea(r), 0),
    wanden: binnen.reduce((a, r) => a + (r.height ? wallArea(r) : 0), 0),
    tuin: tuin.reduce((a, r) => a + floorArea(r), 0),
    'tuin-omtrek': tuin.reduce((a, r) => a + (r.closed ? perimeter(r) : 0), 0),
    // nok ≈ de helft van de gootlengte (twee dakvlakken delen één nok)
    nok: dakF.reduce((a, f) => a + f.width, 0) / 2,
    plint: binnen.reduce((a, r) => a + (r.closed ? perimeter(r) : 0), 0),
    // gevel: getekende gevel (of muren met hoogte) buiten, min ramen en deuren
    gevel: Math.max(0, s.rooms.filter((r) => r.area === 'buiten').reduce((a, r) => a + (r.height ? wallArea(r) : floorArea(r) - r.openings.reduce((x, o) => x + o.width * o.height, 0)), 0)),
    post: 0,
  };
  q.post = s.roof.length || s.rooms.length ? 1 : 0;
  return q;
}

/** Arbeidstarief van de vakman; ontbreekt het (nieuwe keuze), dan het standaardtarief van het vak. */
export const rateOf = (account: Account, id: string) => account.rates.find((r) => r.id === id) ?? tradeById(account.trade)?.rates.find((r) => r.id === id);

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Stelt de offertelijnen samen: meting × keuzes × leveranciersprijs × jouw percentages. */
export function buildLines(account: Account, customer: Customer): QuoteLine[] {
  const q = quantities(customer.survey);
  const wishes = customer.wishes ?? {};
  const mm = 1 + account.marginMaterial / 100;
  const ml = 1 + account.marginLabour / 100;
  const lines: QuoteLine[] = [];
  for (const g of CATALOG[account.trade]) {
    const opt = g.options.find((o) => o.id === wishes[g.id]);
    const qty = r2(q[g.basis]);
    if (!opt || opt.none || qty <= 0) continue;
    let labour = 0;
    if (account.labourMode === 'uur') labour = (opt.hours ?? 0) * account.hourly;
    else if (opt.labour) labour = rateOf(account, opt.labour)?.price ?? 0;
    const label = opt.sub ? `${opt.label} · ${opt.sub}` : opt.label;
    const pp = purchasePrice(g.id, opt, account.priceLinks, account.suppliers);
    const buy = { purchase: pp.price, example: pp.example, supplierId: pp.supplier?.id, articleCode: pp.article?.code };
    if (opt.labourBasis && opt.labourBasis !== g.basis) {
      // materiaal per m², plaatsing per stuk: twee aparte lijnen
      lines.push({ id: g.id, group: g.title, label, qty, unit: BASIS_UNIT[g.basis], material: r2(pp.price * mm), labour: 0, ...buy });
      const lq = r2(q[opt.labourBasis]);
      const rate = opt.labour ? rateOf(account, opt.labour) : undefined;
      if (lq > 0 && labour > 0) lines.push({ id: g.id + '-plaatsing', group: g.title, label: rate?.label ?? 'Plaatsing', qty: lq, unit: BASIS_UNIT[opt.labourBasis], material: 0, labour: r2(labour * ml) });
      continue;
    }
    lines.push({
      id: g.id, group: g.title, label,
      qty, unit: BASIS_UNIT[g.basis],
      material: r2(pp.price * mm), labour: r2(labour * ml), ...(pp.price > 0 ? buy : {}),
    });
  }
  if (lines.length && account.travel > 0) {
    lines.push({ id: 'verplaatsing', group: 'Werf', label: 'Verplaatsing en werfinrichting', qty: 1, unit: 'forfait', material: 0, labour: account.travel });
  }
  return lines;
}

export function totals(lines: QuoteLine[], vat: number, depositPct: number) {
  const excl = r2(lines.reduce((a, l) => a + l.qty * (l.material + l.labour), 0));
  const btw = r2(excl * vat / 100);
  const incl = r2(excl + btw);
  return { excl, btw, incl, deposit: r2(incl * depositPct / 100) };
}

export const defaultVat = (c: Customer) => (c.country === 'BE' ? 6 : 21);

export function nextQuoteNr(customers: Customer[]): string {
  const y = new Date().getFullYear();
  const n = customers.filter((c) => c.quote?.nr.startsWith(`${y}-`)).length + 1;
  return `${y}-${String(n).padStart(3, '0')}`;
}
