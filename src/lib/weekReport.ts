import type { Account, Customer } from '../store';
import { crewsOf, DAY, midnight } from './planning';
import { fmtHM, shiftMinutes, type Shift } from './werf';

/** Pauzeminuten van een prestatie. */
export function pauseMinutes(s: Shift, now = Date.now()) {
  return Math.round(s.pauses.reduce((a, p) => a + ((p.end ?? s.out ?? now) - p.start), 0) / 60000);
}
/** Maandag 00:00 van de week van t. */
export const monday = (t: number) => { const m = midnight(t); return m - ((new Date(m).getDay() + 6) % 7) * DAY; };

export interface CrewWeek { id: string; name: string; days: { d: number; min: number; pause: number; sites: string[] }[]; min: number; pause: number }
/** Uren per ploeg per dag (netto, na aftrek van pauzes), voor de week die begint op `mon`. */
export function weekReport(account: Account, customers: Customer[], mon: number, now = Date.now()): CrewWeek[] {
  return crewsOf(account).map((crew) => {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const d = mon + i * DAY;
      const list = customers.flatMap((c) => (c.shifts ?? []).filter((s) => s.crewId === crew.id && midnight(s.in) === d).map((s) => ({ c, s })));
      return { d, min: list.reduce((a, x) => a + shiftMinutes(x.s, now), 0), pause: list.reduce((a, x) => a + pauseMinutes(x.s, now), 0), sites: [...new Set(list.map((x) => x.c.address))] };
    });
    return { id: crew.id, name: crew.name, days, min: days.reduce((a, x) => a + x.min, 0), pause: days.reduce((a, x) => a + x.pause, 0) };
  });
}
/** Het weekrapport als gewone tekst (voor de mail aan de vakman zelf). */
export function weekText(rep: CrewWeek[], mon: number, locale: string, labels: { title: string; total: string; pause: string }) {
  const day = (t: number) => new Date(t).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const lines = [`${labels.title} ${day(mon)} – ${day(mon + 6 * DAY)}`, ''];
  for (const c of rep) {
    lines.push(`${c.name}: ${fmtHM(c.min)} (${labels.pause} ${fmtHM(c.pause)})`);
    for (const d of c.days) if (d.min || d.pause) lines.push(`  ${day(d.d)}: ${fmtHM(d.min)}${d.pause ? ` · ${labels.pause} ${fmtHM(d.pause)}` : ''}${d.sites.length ? ` · ${d.sites.join(', ')}` : ''}`);
    lines.push('');
  }
  lines.push(`${labels.total}: ${fmtHM(rep.reduce((a, c) => a + c.min, 0))}`);
  return lines.join('\n');
}
