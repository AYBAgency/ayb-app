import type { Account, Crew, Customer, Job } from '../store';
import { langOf, LOCALE, translator } from './i18n';

export const DAY = 86400000;
/** Aantal man: wat de ploeg invulde, anders het aantal namen. */
export const crewSize = (c: Crew) => c.size ?? c.members.split(/[,;&]| en /).map((x) => x.trim()).filter(Boolean).length;
export const crewsOf = (a: Account): Crew[] => (a.crews?.length ? a.crews : [{ id: 'p1', name: 'Ploeg 1', members: '' }]);
export const leadDays = (a: Account) => a.leadDays ?? 10;

export const midnight = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const isWork = (t: number) => { const g = new Date(t).getDay(); return g !== 0 && g !== 6; };
export function addWorkdays(t: number, n: number) { let d = midnight(t); while (n > 0) { d += DAY; if (isWork(d)) n--; } while (!isWork(d)) d += DAY; return d; }
/** Alle werkdagen van een werf. */
export function jobDays(j: Job): number[] { const out: number[] = []; let d = midnight(j.start); while (out.length < j.days) { if (isWork(d)) out.push(d); d += DAY; } return out; }
export const jobEnd = (j: Job) => { const d = jobDays(j); return d[d.length - 1] ?? j.start; };

/** Werkdagen geschat uit het arbeidsdeel van de offerte (ploeg van 2, 8 uur). */
export function estimateDays(a: Account, c: Customer) {
  const labour = (c.quote?.lines ?? []).reduce((s, l) => s + l.qty * l.labour, 0);
  return Math.max(1, Math.ceil(labour / ((a.hourly || 50) * 16)));
}

/** Eerste vrije startdag voor een ploeg, na de levertijd. */
export function firstFree(a: Account, customers: Customer[], crewId: string, days: number, from = Date.now()) {
  const busy = new Set(customers.filter((c) => c.job && c.job.crewId === crewId && !c.job.doneAt).flatMap((c) => jobDays(c.job!)));
  let start = addWorkdays(from, leadDays(a));
  for (let tries = 0; tries < 400; tries++) {
    const span = jobDays({ start, days, crewId });
    if (span.every((d) => !busy.has(d))) return start;
    start = addWorkdays(start, 1);
  }
  return start;
}

export function smsLink(a: Account, c: Customer, j: Job) {
  const L = langOf(a, c), T = translator(L);
  const d = new Date(j.start).toLocaleDateString(LOCALE[L], { weekday: 'long', day: 'numeric', month: 'long' });
  const body = T('Beste {n}, {c} start op {d} met de werken aan {a}. We komen {w}. Vragen? Bel {p}. Groeten, {s}', { n: c.name, c: a.company, d, a: c.address, w: j.days === 1 ? T('1 werkdag') : T('{n} werkdagen', { n: j.days }), p: a.phone || T('ons'), s: a.name });
  return `sms:${c.phone ?? ''}?&body=${encodeURIComponent(body)}`;
}

/* ---------------- weer (Open-Meteo, gratis, geen sleutel) ---------------- */
export interface Weather {
  now: { temp: number; code: number; wind: number; gust: number; rain: number };
  hours: { t: number; temp: number; code: number; pop: number; gust: number }[];
  days: { t: number; max: number; code: number; pop: number }[];
  at: number;
}
export async function fetchWeather(lat: number, lon: number): Promise<Weather> {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,precipitation&hourly=temperature_2m,weather_code,precipitation_probability,wind_gusts_10m&daily=temperature_2m_max,weather_code,precipitation_probability_max&forecast_days=16&timezone=auto`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('weer');
  const j = (await r.json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const now = Date.now();
  const hours = (j.hourly.time as string[]).map((t, i) => ({ t: Date.parse(t), temp: j.hourly.temperature_2m[i], code: j.hourly.weather_code[i], pop: j.hourly.precipitation_probability[i], gust: j.hourly.wind_gusts_10m[i] }))
    .filter((h) => h.t >= now - 3600000).slice(0, 12);
  const days = (j.daily.time as string[]).map((t, i) => ({ t: midnight(Date.parse(t)), max: j.daily.temperature_2m_max[i], code: j.daily.weather_code[i], pop: j.daily.precipitation_probability_max[i] }));
  const c = j.current;
  return { now: { temp: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m, gust: c.wind_gusts_10m, rain: c.precipitation }, hours, days, at: now };
}
export const wIcon = (code: number) => (code <= 1 ? '☀' : code <= 3 ? '⛅' : code <= 48 ? '☁' : code <= 67 || (code >= 80 && code <= 82) ? '☂' : code <= 77 ? '❄' : '⚡');
export const wText = (code: number) => (code <= 1 ? 'zonnig' : code <= 3 ? 'half bewolkt' : code <= 48 ? 'bewolkt' : code <= 67 || (code >= 80 && code <= 82) ? 'regen' : code <= 77 ? 'sneeuw' : 'onweer');
