import { describe, expect, it } from 'vitest';
import { odooUrl, robawsKeys, singleKey } from './pasteKeys';

describe('robawsKeys', () => {
  it('leest een Authorization-header', () => {
    const h = `Authorization: Basic ${btoa('AK123456:sEcReT987654')}`;
    expect(robawsKeys(h)).toEqual({ key: 'AK123456', secret: 'sEcReT987654' });
  });
  it('leest key:secret en twee regels', () => {
    expect(robawsKeys('AK123456:sEcReT987654')).toEqual({ key: 'AK123456', secret: 'sEcReT987654' });
    expect(robawsKeys('AK123456\nsEcReT987654')).toEqual({ key: 'AK123456', secret: 'sEcReT987654' });
  });
  it('leest gelabelde tekst', () => {
    expect(robawsKeys('Access key: AK123456\nSecret: sEcReT987654')).toEqual({ key: 'AK123456', secret: 'sEcReT987654' });
    expect(robawsKeys('Username AK123456 Password sEcReT987654')).toEqual({ key: 'AK123456', secret: 'sEcReT987654' });
  });
  it('geeft null bij één stuk', () => { expect(robawsKeys('AK123456')).toBeNull(); });
});

describe('odoo', () => {
  it('maakt het adres netjes', () => {
    expect(odooUrl('mijnbedrijf')).toBe('https://mijnbedrijf.odoo.com');
    expect(odooUrl('mijnbedrijf.odoo.com/odoo/action-123')).toBe('https://mijnbedrijf.odoo.com');
    expect(odooUrl('https://erp.firma.be/web#x')).toBe('https://erp.firma.be');
  });
  it('haalt de sleutel uit plaktekst', () => {
    expect(singleKey('  Sleutel: 0123456789abcdef0123456789abcdef01234567 ')).toBe('0123456789abcdef0123456789abcdef01234567');
  });
});
