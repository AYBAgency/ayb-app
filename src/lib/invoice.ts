import type { Account, Customer } from '../store';
import { euro } from '../store';
import { totals, type QuoteLine } from './quote';
import { extrasExcl } from './werf';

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
  if (inv.paidAt) return { label: 'Betaald', cls: 'ok', daysLate: 0 };
  const late = Math.floor((now - inv.due) / DAY);
  if (late <= 0) return { label: 'Nog niet vervallen', cls: 'wait', daysLate: 0 };
  const steps = reminderDays(account);
  const sent = inv.reminders.length;
  const due = steps.filter((d) => late >= d).length; // hoeveel stappen al aan de beurt zijn
  const names = ['1e herinnering', '2e herinnering', 'Aanmaning'];
  const label = sent ? names[sent - 1] : 'Te laat';
  // volgende stap pas als ze aan de beurt is, en niet vlak na de vorige herinnering
  const gapOk = sent === 0 || now - inv.reminders[sent - 1] >= (steps[sent] - steps[sent - 1]) * DAY;
  const next = sent < 3 && due > sent && gapOk ? { step: sent, label: `${names[sent]} sturen` } : undefined;
  return { label, cls: sent >= 3 ? 'bad' : 'late', daysLate: late, next };
}

const fmt = (t: number) => new Date(t).toLocaleDateString('nl-BE', { dateStyle: 'long' });

/** E-mail met de factuur (of een herinnering), klaar in het mailprogramma. */
export function invoiceMail(account: Account, c: Customer, inv: Invoice, step?: number): string {
  const what = KIND_LABEL[inv.kind].toLowerCase();
  const pay = [`Bedrag: ${euro(inv.incl)} incl. btw`, `Te betalen voor: ${fmt(inv.due)}`,
    account.iban ? `Rekening: ${account.iban}` : '', `Mededeling: ${account.country === 'BE' ? ogm(inv.nr) : inv.nr}`].filter(Boolean);
  const intro = step == null
    ? [`Hierbij de ${what} ${inv.nr} voor de werken aan ${c.address}, ${c.city}.`]
    : step === 0 ? [`Wellicht is het u ontgaan: de ${what} ${inv.nr} staat nog open. Mogen we u vriendelijk vragen ze te betalen?`]
    : step === 1 ? [`Onze ${what} ${inv.nr} is nog niet betaald. Is er een probleem? Bel ons gerust${account.phone ? ` op ${account.phone}` : ''}.`]
    : [`Ondanks onze herinneringen is de ${what} ${inv.nr} nog niet betaald. Wij vragen u het bedrag binnen 14 dagen te betalen. Daarna kunnen kosten en interesten aangerekend worden.`];
  const subject = step == null ? `${KIND_LABEL[inv.kind]} ${inv.nr} – ${account.company}`
    : `${step === 2 ? 'Aanmaning' : 'Herinnering'}: ${KIND_LABEL[inv.kind].toLowerCase()} ${inv.nr}`;
  const body = [`Beste ${c.name},`, '', ...intro, '', ...pay, '', 'Met vriendelijke groeten,', account.name, account.company, account.phone ?? ''].join('\n');
  return `mailto:${c.email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Klant tekent de offerte: lijnen vastzetten en meteen de voorschotfactuur maken. */
export function signQuote(account: Account, customers: Customer[], c: Customer, lines: QuoteLine[], signerName: string, signature: string, contact: { email?: string; phone?: string } = {}): Partial<Customer> {
  const signedC: Customer = { ...c, email: contact.email ?? c.email, phone: contact.phone ?? c.phone, quote: { ...c.quote!, lines, signedAt: Date.now(), signerName, signature } };
  const inv = account.deposit > 0 ? [depositInvoice(account, customers, signedC)] : [];
  return { email: signedC.email, phone: signedC.phone, quote: signedC.quote, status: 'getekend', invoices: [...(c.invoices ?? []), ...inv] };
}
