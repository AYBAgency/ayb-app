import type { Account, Customer } from '../store';
import { euro } from './format';
import { buildLines } from './quote';
import { langOf, translator } from './i18n';
import { t as tx } from './ui';

/** Meerwerk: extra werk tijdens de werf, apart getekend door de klant. */
export interface Extra {
  id: string;
  label: string;
  qty: number;
  unit: string;
  price: number; // verkoopprijs per eenheid, excl. btw
  note?: string;
  at: number;
  from: 'vakman' | 'ploeg' | 'klant';
  signedAt?: number;
  signerName?: string;
  signature?: string;
  declinedAt?: number;
}

/** Gewerkte uren van een ploeg op een werf. */
export interface Shift {
  id: string;
  crewId: string;
  in: number;
  out?: number;
  pauses: { start: number; end?: number }[];
  byOwner?: boolean; // ingeklokt door de vakman (de ploeg was het vergeten)
}

export type ReportKind = 'probleem' | 'vertraging' | 'materiaal' | 'meerwerk' | 'info';
/** Melding van de ploeg (ingesproken of getypt). */
export interface Report { id: string; at: number; crewId: string; kind: ReportKind; text: string; doneAt?: number }

/** Aanvraag van de klant om iets te veranderen na de handtekening. */
export interface Change {
  id: string; at: number; wishes: Record<string, string>; note: string; extraId?: string; declinedAt?: number;
  before?: Record<string, string>; // keuzes van vóór de aanpassing (gezet bij het tekenen), voor de aangepaste bestelling
  orderSentAt?: number; // aangepaste bestelling naar de leverancier gemaild
}

export const REPORT_LABEL: Record<ReportKind, string> = { probleem: tx('Probleem'), vertraging: tx('Vertraging'), materiaal: tx('Materiaal'), meerwerk: tx('Meerwerk'), info: tx('Info') };

const r2 = (n: number) => Math.round(n * 100) / 100;
export const extraTotal = (e: Extra) => r2(e.qty * e.price);
export const signedExtras = (c: Customer) => (c.extras ?? []).filter((e) => e.signedAt);
export const extrasExcl = (c: Customer) => r2(signedExtras(c).reduce((a, e) => a + extraTotal(e), 0));

/** Meldingen indelen op trefwoorden; de vakman kan het nog wijzigen. */
export function classify(text: string): ReportKind {
  const t = text.toLowerCase();
  if (/meerwerk|extra|bijkomend|klant vraagt|klant wil|erbij/.test(t)) return 'meerwerk';
  if (/te laat|vertraging|later|regen|wind|storm|niet klaar|uitstel|morgen verder/.test(t)) return 'vertraging';
  if (/materiaal|bestel|tekort|te weinig|op is|ontbreekt|levering|geleverd/.test(t)) return 'materiaal';
  if (/probleem|kapot|lek|rot|schade|gebroken|gevaar|asbest|scheur/.test(t)) return 'probleem';
  return 'info';
}

/** Minuten gewerkt, pauzes afgetrokken. Een open shift telt tot nu. */
export function shiftMinutes(s: Shift, now = Date.now()): number {
  const end = s.out ?? now;
  const pause = s.pauses.reduce((a, p) => a + ((p.end ?? (s.out ? s.out : now)) - p.start), 0);
  return Math.max(0, Math.round((end - s.in - pause) / 60000));
}
export const fmtHM = (min: number) => `${Math.floor(min / 60)}u${String(min % 60).padStart(2, '0')}`;

export const costHour = (a: Account) => a.costHour ?? 42;

/** Uren en winst per werf: begroot (uit de offerte) tegenover gewerkt. */
export function hoursProfit(account: Account, c: Customer) {
  const lines = c.quote?.lines ?? [];
  const labour = r2(lines.reduce((a, l) => a + l.qty * l.labour, 0));
  const budgetH = account.hourly > 0 ? labour / account.hourly : 0;
  const workedMin = (c.shifts ?? []).reduce((a, s) => a + shiftMinutes(s), 0);
  const workedH = workedMin / 60;
  const cost = r2(workedH * costHour(account));
  return { labour, budgetH, workedH, workedMin, cost, result: r2(labour - cost), pct: budgetH ? workedH / budgetH : 0 };
}

/** Wat een wijziging van de klant ongeveer kost: alleen de gewijzigde onderdelen, oud tegenover nieuw. */
export function changeCost(account: Account, c: Customer, wishes: Record<string, string>) {
  const groups = Object.keys(wishes);
  const inG = (id: string) => groups.some((g) => id === g || id.startsWith(g + '-'));
  const sum = (ls: { id: string; qty: number; material: number; labour: number }[]) => ls.filter((l) => inG(l.id)).reduce((a, l) => a + l.qty * (l.material + l.labour), 0);
  const before = groups.reduce((a, g) => a + (c.wishes?.[g]
    ? sum(buildLines(account, { ...c, wishes: { [g]: c.wishes[g] } }))
    : sum((c.quote?.lines ?? []).filter((l) => l.id === g || l.id.startsWith(g + '-')))), 0);
  const after = sum(buildLines(account, { ...c, wishes }));
  return r2(after - before);
}

/** Mail met de meerwerkbon in de taal van de klant, klaar in het mailprogramma. */
export function extraMail(account: Account, c: Customer, e: Extra) {
  const T = translator(langOf(account, c));
  const subject = `${T(e.signedAt ? 'Meerwerk getekend' : 'Meerwerk ter goedkeuring')}: ${e.label} – ${account.company}`;
  const body = [T('Beste {n},', { n: c.name }), '',
    e.signedAt ? T('Bedankt voor uw akkoord. Dit meerwerk komt op de eindfactuur:') : T('Tijdens de werken aan {a} kwam dit extra werk naar boven:', { a: c.address }), '',
    `- ${e.label}: ${e.qty} ${e.unit} x ${euro(e.price)} = ${euro(extraTotal(e))} ${T('excl. btw')}`, ...(e.note ? [`  ${e.note}`] : []), '',
    ...(e.signedAt ? [] : [T('U kunt het goedkeuren in uw klantenpagina, of laat het ons weten.'), '']),
    T('Met vriendelijke groeten,'), account.name, account.company, account.phone ?? ''].join('\n');
  return `mailto:${c.email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Klant tekent een meerwerkbon. Hoort hij bij een aanpassing van de klant, dan gelden die keuzes voortaan. */
export function signExtra(c: Customer, id: string, signerName: string, signature: string): Partial<Customer> {
  const extras = (c.extras ?? []).map((e) => (e.id === id ? { ...e, signedAt: Date.now(), signerName, signature } : e));
  const ch = (c.changes ?? []).find((x) => x.extraId === id);
  if (!ch) return { extras };
  const before = Object.fromEntries(Object.keys(ch.wishes).map((g) => [g, c.wishes?.[g] ?? '']));
  return { extras, wishes: { ...(c.wishes ?? {}), ...ch.wishes }, changes: (c.changes ?? []).map((x) => (x.id === ch.id ? { ...x, before: x.before ?? before } : x)) };
}
export const newId = () => Math.random().toString(36).slice(2, 10);
