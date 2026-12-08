import type { Account, Customer } from '../store';
import type { QuoteLine } from './quote';
import { tradeById } from '../data/trades';
import { newInboxCode } from './inbox';

/** Voorbeeldbedrijf met klanten in elke fase, om de app te tonen zonder iets in te vullen (alleen in de demo-versie). */
export function demoAccount(): Account {
  const t = tradeById('dak')!;
  return {
    name: 'Kevin Janssens', company: 'Janssens Dakwerken', vat: 'BE 0712.345.678', email: 'info@janssens-dakwerken.be', phone: '0470 11 22 33', country: 'BE',
    service: t.serviceExample, trade: 'dak', labourMode: t.defaultMode, hourly: t.hourly, rates: t.rates.map((r) => ({ ...r })),
    marginMaterial: 25, marginLabour: 0, deposit: 30, travel: 45, deviceId: 'sim-laser', inboxCode: newInboxCode('Janssens Dakwerken'), createdAt: Date.now() - 200 * 86400000,
    street: 'Industrieweg 12', postcode: '9050', city: 'Gentbrugge', iban: 'BE68 5390 0754 7034', paymentDays: 14,
    crews: [{ id: 'p1', name: 'Ploeg 1', members: 'Tom en Yannick' }, { id: 'p2', name: 'Ploeg 2', members: 'Bart' }],
  } as Account;
}

export function demoCustomers(): Customer[] {
  const now = Date.now(), d = 86400000;
  const t0 = new Date(); t0.setHours(0, 0, 0, 0); const today = t0.getTime();
  let n = 0;
  const id = () => `demo-${++n}`;
  const L = (group: string, label: string, qty: number, unit: string, material: number, labour: number, purchase: number): QuoteLine => ({ id: id(), group, label, qty, unit, material, labour, purchase });
  const roof = (w: number, l: number, covering: string) => ({ rooms: [], roof: [{ id: id(), width: w, length: l, slope: 35, covering }, { id: id(), width: w, length: l, slope: 35, covering }], updatedAt: now });
  const base = (name: string, address: string, postcode: string, city: string, lat: number, lon: number, days: number) =>
    ({ id: id(), name, address, postcode, city, country: 'BE' as const, lat, lon, phone: '0470 12 34 56', email: `${name.split(' ')[0].toLowerCase()}@voorbeeld.be`, createdAt: now - days * d });
  const excl = (ls: QuoteLine[]) => ls.reduce((a, l) => a + l.qty * (l.material + l.labour), 0) + 45;
  const inv = (nr: string, kind: 'voorschot' | 'eind', at: number, amount: number, extra: object = {}) => ({ nr, kind, at, due: at + 14 * d, excl: Math.round(amount * 100) / 100, vat: 6, incl: Math.round(amount * 106) / 100, reminders: [], sentAt: at, ...extra });

  const elsLines = [L('Dakbedekking', 'Natuurleien · Blauwgrijs', 90, 'm²', 52, 34, 41.6), L('Goten', 'Zinken goot', 22, 'm', 45, 18, 36), L('Isolatie', 'PIR 16 cm', 90, 'm²', 37.5, 12, 30)];
  const wimLines = [L('Dakbedekking', 'Keramische pan · Natuurrood', 140, 'm²', 36.75, 28, 29.4)];
  const anLines = [L('Goten', 'Zinken goot', 30, 'm', 45, 18, 36), L('Dakbedekking', 'Natuurleien', 60, 'm²', 52, 34, 41.6)];

  // Alle voorbeeldklanten wonen in een verzonnen wijk (scripts/make-example-sites.py): geen echte woning van iemand.
  return [
    // open offerte, wensen gekozen: zo ziet u wensen, 3D en de offerte live
    { ...base('Jan Peeters', 'Kastanjelaan 12', '3700', 'Tongeren', 50.781200, 5.452400, 2), survey: roof(10, 6, 'pannen'), wishes: { bedekking: 'pan-rood', isolatie: 'pir16' },
      quote: { nr: '2026-008', vat: 6, createdAt: now - 2 * d, lines: [] } },
    // getekend, ploeg is vandaag aan het werk, meerwerk wacht op de klant
    { ...base('Els Maes', 'Beukenhof 4', '3700', 'Tongeren', 50.784600, 5.471800, 25), survey: roof(9, 5, 'leien'), wishes: { bedekking: 'natuurleien' },
      quote: { nr: '2026-007', vat: 6, createdAt: now - 25 * d, lines: elsLines, signedAt: now - 15 * d, signerName: 'Els Maes' },
      invoices: [inv('V-2026-002', 'voorschot', now - 15 * d, excl(elsLines) * 0.3, { paidAt: now - 9 * d })],
      job: { start: today, days: 3, crewId: 'p1', smsAt: now - 5 * d },
      shifts: [{ id: id(), crewId: 'p1', in: today + 7.5 * 3600000, pauses: [{ start: today + 10 * 3600000, end: today + 10.25 * 3600000 }] }],
      reports: [{ id: id(), at: today + 9 * 3600000, crewId: 'p1', kind: 'meerwerk' as const, text: 'Twee panlatten zijn rot, die moeten vervangen worden' }],
      extras: [{ id: id(), label: 'Rotte panlatten vervangen', qty: 2, unit: 'stuk', price: 85, at: today + 9.5 * 3600000, from: 'ploeg' as const }] },
    // klaar, eindfactuur te laat: herinnering klaar om te sturen
    { ...base('Wim De Smet', 'Eikenlaan 27', '3700', 'Tongeren', 50.775300, 5.446900, 70), survey: roof(12, 6, 'pannen'),
      quote: { nr: '2026-006', vat: 6, createdAt: now - 70 * d, lines: wimLines, signedAt: now - 60 * d, signerName: 'Wim De Smet' },
      invoices: [inv('V-2026-001', 'voorschot', now - 60 * d, excl(wimLines) * 0.3, { paidAt: now - 55 * d }), inv('F-2026-001', 'eind', now - 30 * d, excl(wimLines) * 0.7)],
      job: { start: now - 35 * d, days: 3, crewId: 'p2', smsAt: now - 45 * d, doneAt: now - 31 * d } },
    // open offerte, nog te meten
    { ...base('Sofie Willems', 'Dorpstraat 8', '9090', 'Melle', 51.0, 3.8, 1) },
    // lang geleden klaar en betaald: komt op de nazorglijst
    { ...base('An Vermeulen', 'Lindedreef 9', '9820', 'Merelbeke', 50.962400, 3.744100, 400), survey: roof(8, 5, 'leien'),
      quote: { nr: '2025-031', vat: 6, createdAt: now - 400 * d, lines: anLines, signedAt: now - 390 * d, signerName: 'An Vermeulen' },
      invoices: [inv('V-2025-014', 'voorschot', now - 390 * d, excl(anLines) * 0.3, { paidAt: now - 385 * d }), inv('F-2025-014', 'eind', now - 360 * d, excl(anLines) * 0.7, { paidAt: now - 350 * d })],
      job: { start: now - 370 * d, days: 2, crewId: 'p1', doneAt: now - 365 * d }, callAt: now - 2 * d },
    // getekend en ingepland binnen twee weken
    { ...base('Pieter Claes', 'Populierstraat 15', '9000', 'Gent', 51.031900, 3.732600, 12), survey: roof(11, 7, 'pannen'), wishes: { bedekking: 'pan-rood' },
      quote: { nr: '2026-009', vat: 6, createdAt: now - 12 * d, lines: wimLines.map((l) => ({ ...l, id: id(), qty: 154 })), signedAt: now - 4 * d, signerName: 'Pieter Claes' },
      invoices: [inv('V-2026-003', 'voorschot', now - 4 * d, excl(wimLines) * 1.1 * 0.3)],
      job: { start: today + 8 * d, days: 4, crewId: 'p2' } },
  ] as Customer[];
}
