import { describe, expect, it } from 'vitest';
import { TRADES } from '../data/trades';
import { demoAccount, demoCustomers } from './demo';
import { quantities } from './quote';

describe('voorbeeld per sector (Beheer)', () => {
  for (const tr of TRADES) {
    it(`${tr.id}: eigen vak, opmeting en een getekende offerte met lijnen`, () => {
      const a = demoAccount(tr.id); const cs = demoCustomers(tr.id);
      expect(a.trade).toBe(tr.id);
      expect(cs.length).toBeGreaterThan(3);
      const signed = cs.filter((c) => c.quote?.signedAt);
      expect(signed.length).toBeGreaterThan(0);
      for (const c of signed) expect(c.quote!.lines.length).toBeGreaterThan(0);
      const q = quantities(cs[0].survey);
      if (tr.id === 'dak') expect(q.dak).toBeGreaterThan(0); else expect(Object.values(q).some((v) => v > 0)).toBe(true);
    });
  }
});
