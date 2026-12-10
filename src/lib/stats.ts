import { uiLocale } from './ui';
import type { Account, Customer } from '../store';
import { buildLines, totals, type QuoteLine } from './quote';
import { purchasePrice, suggest, tradeOptions } from './suppliers';

export const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
export const fmtDate = (t: number) => new Date(t).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

export type QuoteState = 'concept' | 'open' | 'getekend';
export const quoteState = (c: Customer): QuoteState => (!c.quote ? 'concept' : c.quote.signedAt ? 'getekend' : 'open');

/** Lijnen van een offerte: vast na handtekening, anders live uit meting en keuzes. */
export const quoteLines = (account: Account, c: Customer): QuoteLine[] => (c.quote?.signedAt ? c.quote.lines : buildLines(account, c));

/** Aankoopkost van een lijn: aankoopprijs, of terugrekenen uit de verkoopprijs. */
const cost = (l: QuoteLine, account: Account) => l.qty * (l.purchase ?? l.material / (1 + account.marginMaterial / 100));

export function overview(account: Account, customers: Customer[]) {
  const quoted = customers.filter((c) => c.quote);
  const t = (c: Customer) => totals(quoteLines(account, c), c.quote!.vat, account.deposit);
  const open = quoted.filter((c) => !c.quote!.signedAt);
  const signed = quoted.filter((c) => c.quote!.signedAt);
  const year = new Date().getFullYear();
  const perMonth = MONTHS.map(() => 0);
  for (const c of signed) {
    const d = new Date(c.quote!.signedAt!);
    if (d.getFullYear() === year) perMonth[d.getMonth()] += t(c).excl;
  }
  const lines = signed.flatMap((c) => c.quote!.lines);
  const sale = lines.reduce((a, l) => a + l.qty * (l.material + l.labour), 0);
  const margin = sale ? (sale - lines.reduce((a, l) => a + cost(l, account), 0)) / sale : 0;
  // marge per productgroep (alle offertes)
  const groups = new Map<string, { sale: number; cost: number }>();
  for (const l of quoted.flatMap((c) => quoteLines(account, c))) {
    const g = groups.get(l.group) ?? { sale: 0, cost: 0 };
    g.sale += l.qty * (l.material + l.labour); g.cost += cost(l, account);
    groups.set(l.group, g);
  }
  return {
    open, signed, quoted,
    openSum: open.reduce((a, c) => a + t(c).incl, 0),
    signedSum: signed.reduce((a, c) => a + t(c).incl, 0),
    revenueYear: perMonth.reduce((a, b) => a + b, 0),
    perMonth, margin,
    winRate: quoted.length ? signed.length / quoted.length : 0,
    groupMargins: [...groups].filter(([, g]) => g.sale > 0).map(([name, g]) => ({ name, pct: (g.sale - g.cost) / g.sale })),
    total: (c: Customer) => t(c),
  };
}

/** Per product: welke van uw leveranciers is het goedkoopst, en hoeveel scheelt dat met wat u nu gebruikt. */
export function cheaper(account: Account) {
  const suppliers = (account.suppliers ?? []).filter((s) => s.articles.length);
  const out: { product: string; supplier: string; pct: number }[] = [];
  if (suppliers.length < 2) return out;
  for (const { group, opt } of tradeOptions(account.trade)) {
    const now = purchasePrice(group.id, opt, account.priceLinks, account.suppliers);
    if (now.example) continue;
    let best: { s: string; price: number } | null = null;
    for (const s of suppliers) {
      const a = suggest(opt, s.articles);
      if (a && (!best || a.price < best.price)) best = { s: s.name, price: a.price };
    }
    if (best && best.price < now.price && best.s !== now.supplier?.name)
      out.push({ product: `${opt.label}${opt.sub ? ' · ' + opt.sub : ''}`, supplier: best.s, pct: (now.price - best.price) / now.price });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

/** Geld voor het startscherm: wat binnen is, wat openstaat en hoe lang al. */
export function money(customers: Customer[], now = Date.now()) {
  const invs = customers.flatMap((c) => (c.invoices ?? []).map((inv) => ({ c, inv })));
  const d = new Date(now), m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), y0 = new Date(d.getFullYear(), 0, 1).getTime();
  const paid = invs.filter((x) => x.inv.paidAt);
  const open = invs.filter((x) => !x.inv.paidAt);
  const late = open.filter((x) => x.inv.due < now);
  const days = (t: number) => Math.max(0, Math.floor((now - t) / 86400000));
  const sum = (l: typeof invs) => l.reduce((a, x) => a + x.inv.incl, 0);
  const oldest = open.reduce<(typeof invs)[0] | null>((a, x) => (!a || x.inv.at < a.inv.at ? x : a), null);
  return {
    month: sum(paid.filter((x) => x.inv.paidAt! >= m0)), year: sum(paid.filter((x) => x.inv.paidAt! >= y0)),
    open: sum(open), openN: open.length, late: sum(late), lateN: late.length,
    oldest: oldest ? { name: oldest.c.name, nr: oldest.inv.nr, days: days(oldest.inv.at) } : null,
    avgDays: paid.length ? Math.round(paid.reduce((a, x) => a + (x.inv.paidAt! - x.inv.at), 0) / paid.length / 86400000) : null,
  };
}
