import type { Account, Customer } from '../store';
import type { Ev } from './events';
import { quoteLines } from '../lib/stats';

/** Adres van de AYB-server. Leeg = de app werkt zoals voorheen, alleen op dit toestel. */
export const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const cloudOn = !!API;

/* ---------- opslag van de login (per toestel) ---------- */
export interface OwnerSession { token: string; code: string; email: string; rev: number; seen: number; savedAt?: number }
export interface CrewSession { token: string; crew: string; code: string }
const read = <T>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : null; } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* geen opslag */ } };
export const owner = { get: () => read<OwnerSession>('ayb-cloud'), set: (s: OwnerSession | null) => write('ayb-cloud', s) };
export const crewSess = { get: () => read<CrewSession>('ayb-crew'), set: (s: CrewSession | null) => write('ayb-crew', s) };

export class ApiError extends Error { status: number; constructor(msg: string, status: number) { super(msg); this.status = status; } }
export async function call<T>(path: string, opt: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const r = await fetch(`${API}/api${path}`, {
    method: opt.method ?? (opt.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: `Bearer ${opt.token}` } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined,
  }).catch(() => { throw new ApiError('Geen verbinding met de server.', 0); });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError((data as { error?: string }).error ?? `Fout ${r.status}`, r.status);
  return data as T;
}

/** Wat naar de server gaat: alles, met de prijzen van open offertes al uitgerekend (voor de klantlink). */
export function snapshotOf(account: Account, customers: Customer[]) {
  return { account, customers: customers.map((c) => (c.quote && !c.quote.signedAt ? { ...c, quote: { ...c.quote, lines: quoteLines(account, c) } } : c)) };
}

export const linkUrl = (token: string) => `${API}/#/k/${token}`;
export async function customerLink(customer: string) {
  const s = owner.get();
  if (!s) throw new ApiError('Niet aangemeld.', 401);
  const { token } = await call<{ token: string }>('/link', { body: { customer }, token: s.token });
  return linkUrl(token);
}

/** Mail of sms via de server. Geeft false als dat niet lukt (dan opent de app het eigen mail- of sms-programma). */
export async function sendVia(kind: 'mail' | 'sms', to: string, body: string, subject?: string) {
  const s = owner.get();
  if (!s || !to) return false;
  try { await call('/send', { body: { kind, to, subject, body }, token: s.token }); return true; } catch { return false; }
}
export function parseHref(href: string): { kind: 'mail' | 'sms'; to: string; subject: string; body: string } | null {
  const m = href.match(/^(mailto|sms):([^?]*)\??(.*)$/);
  if (!m) return null;
  const p = new URLSearchParams(m[3].replace(/^&/, ''));
  return { kind: m[1] === 'sms' ? 'sms' : 'mail', to: decodeURIComponent(m[2]), subject: p.get('subject') ?? '', body: p.get('body') ?? '' };
}

/* ---------- ploeg: wachtrij voor als er geen internet is ---------- */
const QK = 'ayb-crew-queue';
export const crewQueue = { all: () => read<Ev[]>(QK) ?? [], push: (e: Ev) => write(QK, [...(read<Ev[]>(QK) ?? []), e]), set: (l: Ev[]) => write(QK, l) };
export async function flushCrew(token: string) {
  const q = crewQueue.all();
  const left: Ev[] = [];
  for (const e of q) { try { await call('/crew/event', { body: e, token }); } catch (err) { if ((err as ApiError).status === 0) left.push(e); } }
  crewQueue.set(left);
  return left.length;
}
