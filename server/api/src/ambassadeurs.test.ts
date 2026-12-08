import { describe, expect, it } from 'vitest';
import { afrekening, commissie, maakCode, maandVan, plusMaanden, REGELS } from './ambassadeurs';

const d = (s: string) => Date.parse(s);
const actief = { status: 'actief' as const };

describe('commissie per betaling', () => {
  it('30% in de eerste 24 maanden, daarna 10%', () => {
    const eerste = d('2027-01-15T10:00:00Z');
    expect(commissie({ soort: 'abonnement', netto: 49900, betaaldOp: eerste, eersteBetaling: null, betaaldTot: null, ambassadeur: actief })).toEqual({ voet: 0.3, bedrag: 14970 });
    expect(commissie({ soort: 'abonnement', netto: 49900, betaaldOp: d('2028-12-15T10:00:00Z'), eersteBetaling: eerste, betaaldTot: d('2028-12-15T10:00:00Z'), ambassadeur: actief }).voet).toBe(0.3);
    expect(commissie({ soort: 'abonnement', netto: 49900, betaaldOp: d('2029-01-15T10:00:00Z'), eersteBetaling: eerste, betaaldTot: d('2029-01-15T10:00:00Z'), ambassadeur: actief })).toEqual({ voet: 0.1, bedrag: 4990 });
  });
  it('jaarbetaling: 30% op het betaalde jaarbedrag', () => {
    // €899 x 9 betaalde maanden (3 maanden gratis)
    expect(commissie({ soort: 'abonnement', netto: 899 * 9 * 100, betaaldOp: d('2027-03-01'), eersteBetaling: null, betaaldTot: null, ambassadeur: actief }).bedrag).toBe(242730);
  });
  it('geen commissie op hardware of eenmalige diensten', () => {
    expect(commissie({ soort: 'andere', netto: 10000, betaaldOp: d('2027-03-01'), eersteBetaling: null, betaaldTot: null, ambassadeur: actief }).bedrag).toBe(0);
  });
  it('gestopte ambassadeur blijft commissie krijgen, beëindigde (zware fout) niet', () => {
    const v = { soort: 'abonnement' as const, netto: 20000, betaaldOp: d('2027-06-01'), eersteBetaling: d('2027-01-01'), betaaldTot: d('2027-06-01') };
    expect(commissie({ ...v, ambassadeur: { status: 'gestopt', einde: d('2027-04-01') } }).bedrag).toBe(6000);
    expect(commissie({ ...v, ambassadeur: { status: 'beeindigd', einde: d('2027-04-01') } }).bedrag).toBe(0);
  });
  it('klant die langer dan 12 maanden weg was, is niet meer gekoppeld', () => {
    const v = { soort: 'abonnement' as const, netto: 20000, eersteBetaling: d('2027-01-01'), betaaldTot: d('2027-02-01'), ambassadeur: actief };
    expect(commissie({ ...v, betaaldOp: d('2028-01-15') }).bedrag).toBe(6000);
    expect(commissie({ ...v, betaaldOp: d('2028-03-01') }).bedrag).toBe(0);
  });
});

describe('maandafrekening', () => {
  it('onder €50 schuift door, daarna uitbetalen', () => {
    const lijnen = [{ ambassadeur: 'a', maand: '2027-01', bedrag: 3000 }, { ambassadeur: 'a', maand: '2027-02', bedrag: 3000 }];
    expect(afrekening(lijnen, [], '2027-01')[0]).toMatchObject({ totaal: 3000, uitbetalen: false });
    expect(afrekening(lijnen, [], '2027-02')[0]).toMatchObject({ overgedragen: 3000, dezeMaand: 3000, totaal: 6000, uitbetalen: true });
    const na = afrekening([...lijnen, { ambassadeur: 'a', maand: '2027-03', bedrag: 1000 }], [{ ambassadeur: 'a', maand: '2027-02', bedrag: 6000 }], '2027-03')[0];
    expect(na).toMatchObject({ overgedragen: 0, totaal: 1000, uitbetalen: false });
  });
  it('in december wordt elk positief saldo uitbetaald', () => {
    expect(afrekening([{ ambassadeur: 'a', maand: '2027-12', bedrag: 1200 }], [], '2027-12')[0].uitbetalen).toBe(true);
  });
  it('terugbetaling wordt verrekend', () => {
    const r = afrekening([{ ambassadeur: 'a', maand: '2027-01', bedrag: 14970 }, { ambassadeur: 'a', maand: '2027-02', bedrag: -14970 }, { ambassadeur: 'a', maand: '2027-02', bedrag: 6000 }], [], '2027-02')[0];
    expect(r).toMatchObject({ overgedragen: 14970, dezeMaand: -8970, totaal: 6000 });
  });
});

describe('hulpjes', () => {
  it('maand in Belgische tijd', () => { expect(maandVan(d('2026-12-31T23:30:00Z'))).toBe('2027-01'); });
  it('plusMaanden', () => { expect(new Date(plusMaanden(d('2027-01-15T00:00:00Z'), REGELS.startMaanden)).toISOString().slice(0, 10)).toBe('2029-01-15'); });
  it('code uit naam', () => { expect(maakCode('Jan Peeters', () => 0.5)).toBe('JANP55'); expect(maakCode('Émile', () => 0)).toBe('EMIL10'); });
});
