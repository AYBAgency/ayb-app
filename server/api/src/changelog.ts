/**
 * Aanpassingen van een vakman, voor Beheer van de oprichter: wat veranderde er bij elke opslag vanuit de app.
 * Alleen korte omschrijvingen (geen wachtwoorden, geen sleutels), de laatste 60, in KV onder log:<bedrijf>.
 */
import type { Account, Customer } from '../../../src/store';

/** Het stukje KV dat hier nodig is (zo kan de app-test dit bestand ook laden). */
interface KV { get(key: string, type: 'json'): Promise<unknown>; put(key: string, value: string): Promise<void> }
interface St { account: Account; customers: Customer[] }
export interface LogLine { at: number; what: string }

const FIELDS: [keyof Account | (keyof Account)[], string][] = [
  ['company', 'bedrijfsnaam'], ['name', 'naam'], ['vat', 'btw-nummer'], [['street', 'postcode', 'city'], 'adres'], ['phone', 'telefoon'], ['email', 'e-mail'],
  ['logo', 'logo'], [['hourly', 'rates', 'labourMode'], 'arbeidsprijzen'], [['marginMaterial', 'marginLabour'], 'marges'], ['deposit', 'voorschot'], ['travel', 'verplaatsing'],
  ['deviceId', 'meettoestel'], ['suppliers', 'prijslijsten'], [['orderEmail', 'orderName', 'orderTemplate'], 'bestelmail'], ['reviewUrl', 'reviewlink'], ['books', 'facturatieprogramma'],
  ['crews', 'ploegen'], ['lang', 'taal'], [['paymentDays', 'reminderDays'], 'betaaltermijn'], [['leadDays', 'aftercareMonths', 'costHour'], 'planning'], ['trade', 'vak'],
];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function changes(old: St | null, cur: St): string[] {
  if (!old) return ['Account voor het eerst bewaard'];
  const out: string[] = [];
  const changed = FIELDS.filter(([k]) => (Array.isArray(k) ? k : [k]).some((f) => !same(old.account[f], cur.account[f]))).map(([, l]) => l);
  if (changed.length) out.push(`Instellingen gewijzigd: ${changed.join(', ')}`);
  const before = new Map(old.customers.map((c) => [c.id, c]));
  const now = new Set(cur.customers.map((c) => c.id));
  for (const c of cur.customers) {
    const o = before.get(c.id);
    if (!o) { out.push(`Nieuwe klant: ${c.name}`); continue; }
    if (!o.survey && c.survey) out.push(`Opgemeten: ${c.name}`);
    if (!o.quote && c.quote) out.push(`Offerte gemaakt: ${c.name}`);
    if (!o.quote?.signedAt && c.quote?.signedAt) out.push(`Offerte getekend: ${c.name}`);
    if (!o.job && c.job) out.push(`Werf gepland: ${c.name}`);
    if (!o.job?.doneAt && c.job?.doneAt) out.push(`Werf klaar: ${c.name}`);
    const had = new Set((o.invoices ?? []).map((i) => i.nr));
    for (const i of c.invoices ?? []) {
      if (!had.has(i.nr)) out.push(`Factuur ${i.nr} gemaakt: ${c.name}`);
      else if (i.paidAt && !o.invoices!.find((x) => x.nr === i.nr)!.paidAt) out.push(`Factuur ${i.nr} betaald: ${c.name}`);
    }
  }
  for (const o of old.customers) if (!now.has(o.id)) out.push(`Klant verwijderd: ${o.name}`);
  return out.length > 12 ? [...out.slice(0, 11), `en ${out.length - 11} andere aanpassingen`] : out;
}

export async function logChanges(kv: KV, company: string, old: St | null, cur: St, at = Date.now()) {
  const what = changes(old, cur);
  if (!what.length) return;
  const key = `log:${company}`;
  const list = (await kv.get(key, 'json') as LogLine[] | null) ?? [];
  await kv.put(key, JSON.stringify([...what.map((w) => ({ at, what: w })), ...list].slice(0, 60)));
}
export const readLog = async (kv: KV, company: string) => (await kv.get(`log:${company}`, 'json') as LogLine[] | null) ?? [];
