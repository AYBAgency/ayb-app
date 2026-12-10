import type { Account, Customer } from '../store';
import type { Change, Report, Shift } from '../lib/werf';
import type { Lang } from '../lib/i18n';
import type { QuoteLine } from '../lib/quote';
import { signQuote } from '../lib/invoice';
import { signExtra } from '../lib/werf';

/**
 * Wat de ploeg en de klant doen, als gebeurtenis. Dezelfde code past ze toe in de app (zonder internet)
 * en op de server (via de klantlink of de ploeglogin). De vakman-app haalt ze op en verwerkt ze.
 */
export type Ev =
  | { t: 'sign-quote'; cid: string; name: string; sig: string; email?: string; phone?: string }
  | { t: 'sign-extra'; cid: string; extraId: string; name: string; sig: string }
  | { t: 'decline-extra'; cid: string; extraId: string }
  | { t: 'change'; cid: string; change: Change }
  | { t: 'notify'; cid: string; notify: 'alles' | 'belangrijk' | 'sms' }
  | { t: 'lang'; cid: string; lang: Lang }
  | { t: 'shift'; cid: string; shift: Shift }
  | { t: 'report'; cid: string; report: Report }
  | { t: 'reminder'; cid: string; nr: string; at: number }
  | { t: 'sent'; cid: string; nr: string; at: number; via?: string }
  | { t: 'paid'; cid: string; nr: string; at: number }
  | { t: 'crew'; cid: string; crewId: string; members: string; size?: number } // de ploeg vult zelf in wie erin zit
  | { t: 'closed'; cid: string; at: number; to: string }; // afrondingsrapport automatisch gemaild (server, via Resend)

export interface State { account: Account; customers: Customer[] }
export type LinesFor = (a: Account, c: Customer) => QuoteLine[];
const signedLines: LinesFor = (_a, c) => c.quote?.lines ?? [];

/** Eén gebeurtenis toepassen. Wat niet (meer) kan, wordt stil genegeerd: zo is twee keer toepassen onschadelijk. */
export function applyEvent(s: State, ev: Ev, linesFor: LinesFor = signedLines): State {
  if (ev.t === 'crew') {
    const all = s.account.crews?.length ? s.account.crews : [{ id: 'p1', name: 'Ploeg 1', members: '' }];
    if (!all.some((x) => x.id === ev.crewId)) return s;
    const size = ev.size && ev.size > 0 && ev.size < 100 ? Math.round(ev.size) : undefined;
    return { ...s, account: { ...s.account, crews: all.map((x) => (x.id === ev.crewId ? { ...x, members: ev.members.slice(0, 300), size } : x)) } };
  }
  const c = s.customers.find((x) => x.id === ev.cid);
  if (!c) return s;
  const patch = (p: Partial<Customer>): State => ({ ...s, customers: s.customers.map((x) => (x.id === c.id ? { ...x, ...p } : x)) });
  switch (ev.t) {
    case 'sign-quote':
      if (!c.quote || c.quote.signedAt) return s;
      return patch(signQuote(s.account, s.customers, c, linesFor(s.account, c), ev.name, ev.sig, { email: ev.email, phone: ev.phone }));
    case 'sign-extra': {
      const e = c.extras?.find((x) => x.id === ev.extraId);
      if (!e || e.signedAt || e.declinedAt) return s;
      return patch(signExtra(c, ev.extraId, ev.name, ev.sig));
    }
    case 'decline-extra':
      return patch({ extras: (c.extras ?? []).map((x) => (x.id === ev.extraId && !x.signedAt ? { ...x, declinedAt: x.declinedAt ?? Date.now() } : x)) });
    case 'change':
      return (c.changes ?? []).some((x) => x.id === ev.change.id) ? s : patch({ changes: [...(c.changes ?? []), ev.change] });
    case 'notify': return patch({ notify: ev.notify });
    case 'lang': return patch({ lang: ev.lang });
    case 'shift': {
      const list = c.shifts ?? [];
      return patch({ shifts: list.some((x) => x.id === ev.shift.id) ? list.map((x) => (x.id === ev.shift.id ? ev.shift : x)) : [...list, ev.shift] });
    }
    case 'report':
      return (c.reports ?? []).some((x) => x.id === ev.report.id) ? s : patch({ reports: [...(c.reports ?? []), ev.report] });
    case 'reminder':
      return patch({ invoices: (c.invoices ?? []).map((i) => (i.nr === ev.nr && !i.reminders.includes(ev.at) ? { ...i, reminders: [...i.reminders, ev.at] } : i)) });
    case 'sent':
      return patch({ invoices: (c.invoices ?? []).map((i) => (i.nr === ev.nr ? { ...i, sentAt: i.sentAt ?? ev.at, via: ev.via ?? i.via } : i)) });
    case 'paid':
      return patch({ invoices: (c.invoices ?? []).map((i) => (i.nr === ev.nr ? { ...i, paidAt: i.paidAt ?? ev.at } : i)) });
    case 'closed':
      return patch({ closedMailAt: c.closedMailAt ?? ev.at, closedMailTo: ev.to });
  }
}

/* ---------- wat de klant en de ploeg te zien krijgen: nooit leveranciers, aankoopprijzen of marges ---------- */

/** Bedrijfsgegevens die de klant of de ploeg mag zien. */
export function publicAccount(a: Account): Account {
  return {
    name: a.name, company: a.company, vat: a.vat, email: a.email, phone: a.phone, country: a.country, trade: a.trade,
    street: a.street, postcode: a.postcode, city: a.city, iban: a.iban, deposit: a.deposit, paymentDays: a.paymentDays,
    reminderDays: a.reminderDays, lang: a.lang, reviewUrl: a.reviewUrl, crews: a.crews?.map((c) => ({ id: c.id, name: c.name, members: c.members, size: c.size })),
    // niet zichtbaar maar nodig om de app te laten werken
    service: a.service, labourMode: a.labourMode, hourly: 0, rates: [], marginMaterial: 0, marginLabour: 0, travel: 0, deviceId: '', createdAt: a.createdAt,
  };
}
const cleanLines = (ls: QuoteLine[] = []) => ls.map((x) => {
  const l = { ...x };
  delete l.purchase; delete l.supplierId; delete l.articleCode; delete l.example;
  return l;
});

/** De klant via zijn link. */
export function publicCustomer(c: Customer): Customer {
  return { ...c, quote: c.quote && { ...c.quote, lines: cleanLines(c.quote.lines) }, reports: undefined, shifts: undefined };
}

/** De ploeg: alleen de eigen werven, zonder prijzen. */
export function crewCustomer(c: Customer): Customer {
  return {
    id: c.id, name: c.name, address: c.address, postcode: c.postcode, city: c.city, country: c.country, lat: c.lat, lon: c.lon,
    phone: c.phone, job: c.job, createdAt: c.createdAt, status: c.status, shifts: c.shifts, reports: c.reports,
    quote: c.quote && { ...c.quote, signature: undefined, lines: cleanLines(c.quote.lines).map((l) => ({ ...l, material: 0, labour: 0 })) },
  };
}
