import { describe, expect, it } from 'vitest';
import { shiftMsg } from '../../server/api/src/alerts';
import { nextMorning } from './morning';

describe('meldingen voor de vakman', () => {
  const a = { crews: [{ id: 'p1', name: 'Ploeg Noord', members: '' }] } as never;
  it('ploeg klokt in en uit, pauzes geven geen melding', () => {
    const now = Date.now();
    expect(shiftMsg(a, 'Els', { id: 's', crewId: 'p1', in: now, pauses: [] })?.title).toBe('Ploeg Noord is gestart');
    expect(shiftMsg(a, 'Els', { id: 's', crewId: 'p1', in: now - 3600000, pauses: [{ start: now }] })).toBeNull();
    expect(shiftMsg(a, 'Els', { id: 's', crewId: 'p1', in: now - 8 * 3600000, out: now, pauses: [] })?.title).toBe('Ploeg Noord is klaar');
  });
  it('ochtendmelding op het gekozen uur', () => {
    const mon = new Date(2026, 11, 14, 5, 0).getTime();
    expect(new Date(nextMorning(mon, 6)).getHours()).toBe(6);
    expect(new Date(nextMorning(mon, 9)).getDate()).toBe(14);
  });
});
