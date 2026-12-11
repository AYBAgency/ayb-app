import type { Account } from '../../../src/store';
import type { Shift } from '../../../src/lib/werf';

/** Ploeg klokt in of uit (niet bij elke pauze), zodat de vakman weet dat de werf draait. */
export function shiftMsg(a: Account | undefined, name: string, sh: Shift) {
  const crew = a?.crews?.find((x) => x.id === sh.crewId)?.name ?? 'De ploeg';
  const now = Date.now(), recent = (t?: number) => !!t && now - t < 15 * 60000;
  const hm = (t: number) => new Date(t).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' });
  if (sh.out && recent(sh.out)) return { title: `${crew} is klaar`, body: `${name}: uitgeklokt om ${hm(sh.out)}.`, to: '/uren' };
  if (!sh.out && !sh.pauses.length && recent(sh.in)) return { title: `${crew} is gestart`, body: `${name}: ingeklokt om ${hm(sh.in)}.`, to: '/ploeg' };
  return null;
}
