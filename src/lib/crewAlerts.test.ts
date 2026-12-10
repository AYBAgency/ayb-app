import { describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
import { crewAlerts } from './crewAlerts';
import type { Weather } from './planning';

const now = Date.UTC(2026, 11, 11, 8);
const h = (i: number, p: Partial<Weather['hours'][0]> = {}) => ({ t: now + i * 3600000, temp: 8, code: 3, pop: 10, gust: 20, ...p });
const w = (hours: Weather['hours']): Weather => ({ now: { temp: 8, code: 3, wind: 10, gust: 20, rain: 0 }, hours, days: [], at: now });

describe('crewAlerts', () => {
  it('regen: dakdekker een uur op voorhand en nog eens als het begint', () => {
    const a = crewAlerts(w([h(0), h(1), h(2, { pop: 80 })]), 'dak', 'Kerkstraat 1', now);
    expect(a.map((x) => x.id)).toEqual([102, 106]);
    expect(a[0].at).toBe(now + 2 * 3600000 - 60 * 60000);
    expect(a[1].at).toBe(now + 2 * 3600000);
  });
  it('regen: ramen een halfuur op voorhand', () => {
    const a = crewAlerts(w([h(0), h(2, { pop: 80 })]), 'ramen', 'x', now);
    expect(a[0].at).toBe(now + 2 * 3600000 - 30 * 60000);
  });
  it('afwerking (binnen) krijgt geen regenmelding, wel vorst', () => {
    const a = crewAlerts(w([h(0, { pop: 90 }), h(3, { temp: 0 })]), 'afwerking', 'x', now);
    expect(a.map((x) => x.kind)).toEqual(['vorst']);
  });
  it('rukwind: dakdekker vanaf 50, ramen vanaf 60', () => {
    const hrs = [h(0), h(1, { gust: 55 })];
    expect(crewAlerts(w(hrs), 'dak', 'x', now).some((x) => x.kind === 'wind')).toBe(true);
    expect(crewAlerts(w(hrs), 'ramen', 'x', now).some((x) => x.kind === 'wind')).toBe(false);
  });
  it('nooit in het verleden gepland', () => {
    const a = crewAlerts(w([h(0, { pop: 90 })]), 'tuin', 'x', now);
    expect(a[0].at).toBeGreaterThan(now);
  });
});
