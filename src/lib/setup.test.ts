import { describe, expect, it } from 'vitest';
import { setupSteps } from './setup';
import { changes } from '../../server/api/src/changelog';
import { demoAccount, demoCustomers } from './demo';
import type { Account } from '../store';

const bare = { ...demoAccount(), vat: '', logo: undefined, pricesSetAt: undefined, deviceId: 'sim-laser', suppliers: [], orderEmail: '', books: undefined, reviewUrl: '', crews: [] } as Account;

describe('startlijst', () => {
  it('toont alleen stappen uit het pakket', () => {
    const meten = setupSteps(bare, 'meten').map((s) => s.id);
    expect(meten).toEqual(['bedrijf', 'toestel']);
    const pro = setupSteps(bare, 'pro', []).map((s) => s.id);
    expect(pro).toContain('ploegen');
    expect(pro).toContain('pincodes');
    expect(setupSteps(bare, 'vakman').map((s) => s.id)).not.toContain('ploegen');
  });
  it('vinkt vanzelf af en optionele stappen kunnen overgeslagen worden', () => {
    const a = { ...bare, vat: 'BE0123456789', pricesSetAt: 1, deviceId: 'manual', setupSkip: ['logo', 'prijzen'] };
    const s = Object.fromEntries(setupSteps(a, 'vakman').map((x) => [x.id, x.done]));
    expect(s.toestel).toBe(true);
    expect(s.prijzen).toBe(true);
    expect(s.logo).toBe(true);
    expect(s.prijslijst).toBe(false);
  });
});

describe('aanpassingen voor Beheer', () => {
  it('beschrijft wat veranderde', () => {
    const cs = demoCustomers();
    const old = { account: bare, customers: cs.slice(1) };
    const cur = { account: { ...bare, vat: 'BE1', logo: 'data:x' }, customers: cs };
    const l = changes(old, cur);
    expect(l[0]).toBe('Instellingen gewijzigd: btw-nummer, logo');
    expect(l).toContain(`Nieuwe klant: ${cs[0].name}`);
    expect(changes(cur, cur)).toEqual([]);
  });
});
