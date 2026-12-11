import { describe, expect, it } from 'vitest';
import { demoAccount, demoCustomers } from './demo';
import type { Customer } from '../store';
import { CATALOG } from '../data/catalog';
import { signExtra, type Extra } from './werf';
import { changeOrders, signedChanges } from '../screens/Offerte';
import { invoiceText } from './invoice';

describe('aanpassing van de klant naar de leverancier', () => {
  it('maakt een aangepaste bestelling met wat vervalt en wat in de plaats komt', () => {
    const a = demoAccount();
    a.orderEmail = 'best@lev.be';
    const c0 = demoCustomers().find((c) => c.quote?.signedAt && c.wishes && Object.keys(c.wishes).length)!;
    const g = CATALOG[a.trade].find((x) => c0.wishes?.[x.id] && x.options.length > 1)!;
    const other = g.options.find((o) => o.id !== c0.wishes![g.id])!.id;
    const ex: Extra = { id: 'x1', at: Date.now(), from: 'klant', label: 'Aanpassing', qty: 1, unit: 'forfait', price: 100 };
    let c: Customer = { ...c0, extras: [ex], changes: [{ id: 'ch1', at: Date.now(), wishes: { [g.id]: other }, note: '', extraId: 'x1' }] };
    c = { ...c, ...signExtra(c, 'x1', 'Klant', 'sig') };
    expect(c.wishes![g.id]).toBe(other);
    expect(signedChanges(c)[0].before).toEqual({ [g.id]: c0.wishes![g.id] });
    const co = changeOrders(a, c, signedChanges(c)[0]);
    const body = co.map((o) => decodeURIComponent(o.href)).join('\n');
    expect(body).toMatch(/Vervalt:[\s\S]*In de plaats:/);
    expect(co.length).toBeGreaterThan(0);
  });
  it('herinneringstekst voor de server', () => {
    const a = demoAccount(); const c = demoCustomers().find((x) => x.invoices?.length)!;
    const t = invoiceText(a, c, c.invoices![0], 0);
    expect(t.subject).toMatch(/Herinnering/);
  });
});
