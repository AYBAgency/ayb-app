import type { Account, Customer } from '../store';
import { euro } from './format';
import { totals, type QuoteLine } from './quote';
import { extraTotal, extrasExcl, signedExtras } from './werf';
import { dateL, langOf, translator } from './i18n';
import { t as tx } from './ui';

export type InvoiceKind = 'voorschot' | 'eind';
export interface Invoice {
  nr: string; // V-2026-001 of F-2026-001
  kind: InvoiceKind;
  at: number;
  due: number;
  excl: number;
  vat: number; // %
  incl: number;
  paidAt?: number;
  reminders: number[]; // tijdstippen van verstuurde herinneringen (max 3)
  sentAt?: number;
  via?: string; // verstuurd via het facturatieprogramma (bv. "Teamleader")
  exportedAt?: number; // naar de boekhouding gestuurd
}

const DAY = 86400000;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const KIND_LABEL: Record<InvoiceKind, string> = { voorschot: 'Voorschotfactuur', eind: 'Eindfactuur' };
export const payDays = (a: Account) => a.paymentDays ?? 14;
export const reminderDays = (a: Account): [number, number, number] => a.reminderDays ?? [7, 14, 30];

export function nextInvoiceNr(customers: Customer[], kind: InvoiceKind): string {
  const y = new Date().getFullYear();
  const p = kind === 'voorschot' ? 'V' : 'F';
  const n = customers.flatMap((c) => c.invoices ?? []).filter((i) => i.nr.startsWith(`${p}-${y}-`)).length + 1;
  return `${p}-${y}-${String(n).padStart(3, '0')}`;
}

/** Belgische gestructureerde mededeling (+++123/4567/89012+++) uit het factuurnummer. */
export function ogm(nr: string): string {
  const digits = nr.replace(/\D/g, '').slice(-10).padStart(10, '0');
  const mod = Number(BigInt(digits) % 97n) || 97;
  const d = digits + String(mod).padStart(2, '0');
  return `+++${d.slice(0, 3)}/${d.slice(3, 7)}/${d.slice(7)}+++`;
}

function make(account: Account, customers: Customer[], kind: InvoiceKind, excl: number, vat: number): Invoice {
  const at = Date.now();
  return { nr: nextInvoiceNr(customers, kind), kind, at, due: at + payDays(account) * DAY, excl: r2(excl), vat, incl: r2(excl * (1 + vat / 100)), reminders: [] };
}

/** Voorschotfactuur: het afgesproken percentage van de getekende offerte. */
export function depositInvoice(account: Account, customers: Customer[], c: Customer): Invoice {
  const t = totals(c.quote!.lines, c.quote!.vat, account.deposit);
  return make(account, customers, 'voorschot', t.excl * account.deposit / 100, c.quote!.vat);
}

/** Eindfactuur: totaal van de offerte min wat al gefactureerd werd. */
export function finalInvoice(account: Account, customers: Customer[], c: Customer): Invoice {
  const t = totals(c.quote!.lines, c.quote!.vat, account.deposit);
  const done = (c.invoices ?? []).reduce((a, i) => a + i.excl, 0);
  // getekend meerwerk komt mee op de eindfactuur
  return make(account, customers, 'eind', t.excl + extrasExcl(c) - done, c.quote!.vat);
}

export interface InvoiceState { label: string; cls: 'ok' | 'wait' | 'late' | 'bad'; daysLate: number; next?: { step: number; label: string } }
export function invoiceState(account: Account, inv: Invoice, now = Date.now()): InvoiceState {
  if (inv.paidAt) return { label: tx('Betaald'), cls: 'ok', daysLate: 0 };
  const late = Math.floor((now - inv.due) / DAY);
  if (late <= 0) return { label: tx('Nog niet vervallen'), cls: 'wait', daysLate: 0 };
  const steps = reminderDays(account);
  const sent = inv.reminders.length;
  const due = steps.filter((d) => late >= d).length; // hoeveel stappen al aan de beurt zijn
  const names = [tx('1e herinnering'), tx('2e herinnering'), tx('Aanmaning')];
  const label = sent ? names[sent - 1] : tx('Te laat');
  // volgende stap pas als ze aan de beurt is, en niet vlak na de vorige herinnering
  const gapOk = sent === 0 || now - inv.reminders[sent - 1] >= (steps[sent] - steps[sent - 1]) * DAY;
  const next = sent < 3 && due > sent && gapOk ? { step: sent, label: tx('{v} sturen', { v: names[sent] }) } : undefined;
  return { label, cls: sent >= 3 ? 'bad' : 'late', daysLate: late, next };
}

/** Onderwerp en tekst van de factuurmail (of een herinnering), in de taal van de klant. Ook de server gebruikt dit. */
export function invoiceText(account: Account, c: Customer, inv: Invoice, step?: number): { subject: string; body: string[] } {
  const L = langOf(account, c), T = translator(L);
  const fmt = (t: number) => dateL(L, t);
  const w = T(inv.kind === 'voorschot' ? 'voorschotfactuur' : 'eindfactuur');
  const v = { w, nr: inv.nr };
  const pay = [T('Bedrag: {b} incl. btw', { b: euro(inv.incl) }), T('Te betalen voor: {d}', { d: fmt(inv.due) }),
    account.iban ? T('Rekening: {i}', { i: account.iban }) : '', T('Mededeling: {m}', { m: account.country === 'BE' ? ogm(inv.nr) : inv.nr })].filter(Boolean);
  const intro = step == null ? T('Hierbij de {w} {nr} voor de werken aan {a}.', { ...v, a: `${c.address}, ${c.city}` })
    : step === 0 ? T('Wellicht is het u ontgaan: de {w} {nr} staat nog open. Mogen we u vriendelijk vragen ze te betalen?', v)
    : step === 1 ? T('Onze {w} {nr} is nog niet betaald. Is er een probleem? Bel ons gerust{p}.', { ...v, p: account.phone ? T(' op {p}', { p: account.phone }) : '' })
    : T('Ondanks onze herinneringen is de {w} {nr} nog niet betaald. Wij vragen u het bedrag binnen 14 dagen te betalen. Daarna kunnen kosten en interesten aangerekend worden.', v);
  const kind = T(KIND_LABEL[inv.kind]);
  const subject = step == null ? `${kind} ${inv.nr} – ${account.company}` : `${T(step === 2 ? 'Aanmaning' : 'Herinnering')}: ${w} ${inv.nr}`;
  const body = [T('Beste {n},', { n: c.name }), '', intro, '', ...pay, '', T('Met vriendelijke groeten,'), account.name, account.company, account.phone ?? ''];
  return { subject, body };
}

/** E-mail met de factuur (of een herinnering) in de taal van de klant, klaar in het mailprogramma. */
export function invoiceMail(account: Account, c: Customer, inv: Invoice, step?: number): string {
  const { subject, body } = invoiceText(account, c, inv, step);
  return `mailto:${c.email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.join('\n'))}`;
}

/** Eindfactuur betaald: project afgerond. Bedankmail met de vraag om een review, in de taal van de klant. */
export function completionMail(account: Account, c: Customer, url?: string): string {
  const T = translator(langOf(account, c));
  const subject = T('Uw project is afgerond – {c}', { c: account.company });
  const body = [T('Beste {n},', { n: c.name }), '',
    T('Wij hebben uw betaling van de eindfactuur goed ontvangen. Daarmee is het project aan {a} volledig afgerond.', { a: `${c.address}, ${c.city}` }),
    T('Hartelijk dank voor uw vertrouwen. Het was fijn om voor u te werken.'), '',
    ...(url ? [T('Uw afrondingsrapport met een overzicht van de werken en facturen:'), url, ''] : []),
    ...(account.reviewUrl ? [T('Bent u tevreden? Dan helpt u ons enorm met een korte review:'), account.reviewUrl, ''] : []),
    T('Heeft u later nog vragen, bel of mail ons gerust.'), '',
    T('Met vriendelijke groeten,'), account.name, account.company, account.phone ?? ''].join('\n');
  return `mailto:${c.email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Klanten met een betaalde eindfactuur die nog geen afrondingsmail kregen. */
export const needsClosing = (customers: Customer[], now = Date.now()) => customers.filter((c) => !c.closedMailAt && c.invoices?.some((i) => i.kind === 'eind' && i.paidAt && now - i.paidAt < 30 * 86400000));

/** Klant tekent de offerte: lijnen vastzetten en meteen de voorschotfactuur maken. */
export function signQuote(account: Account, customers: Customer[], c: Customer, lines: QuoteLine[], signerName: string, signature: string, contact: { email?: string; phone?: string } = {}): Partial<Customer> {
  const signedC: Customer = { ...c, email: contact.email ?? c.email, phone: contact.phone ?? c.phone, quote: { ...c.quote!, lines, signedAt: Date.now(), signerName, signature } };
  const inv = account.deposit > 0 ? [depositInvoice(account, customers, signedC)] : [];
  return { email: signedC.email, phone: signedC.phone, quote: signedC.quote, status: 'getekend', invoices: [...(c.invoices ?? []), ...inv] };
}

/** De regels van een factuur, zoals ze naar het facturatieprogramma gaan (bedragen excl. btw). */
export function invoiceRows(account: Account, c: Customer, inv: Invoice): { description: string; amount: number }[] {
  const site = `${c.address}, ${c.city}`;
  if (inv.kind === 'voorschot' || !c.quote) return [{ description: `Voorschot ${account.deposit}% op offerte ${c.quote?.nr ?? ''} – werken aan ${site}`, amount: inv.excl }];
  const offer = totals(c.quote.lines, c.quote.vat, account.deposit).excl;
  const prev = (c.invoices ?? []).filter((i) => i.nr !== inv.nr && i.at <= inv.at);
  const rows = [
    { description: `Werken volgens offerte ${c.quote.nr} – ${site}`, amount: offer },
    ...signedExtras(c).map((e) => ({ description: `Meerwerk: ${e.label} (${e.qty} ${e.unit})`, amount: extraTotal(e) })),
    ...prev.map((i) => ({ description: `Min ${i.kind === 'voorschot' ? 'voorschotfactuur' : 'factuur'} ${i.nr}`, amount: -i.excl })),
  ];
  // afronding: de som moet precies het factuurbedrag zijn
  const diff = Math.round((inv.excl - rows.reduce((a, r) => a + r.amount, 0)) * 100) / 100;
  if (diff) rows[0] = { ...rows[0], amount: Math.round((rows[0].amount + diff) * 100) / 100 };
  return rows;
}
