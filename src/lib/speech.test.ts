import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor-community/speech-recognition', () => ({ SpeechRecognition: {} }));
vi.stubGlobal('window', {});
const { spokenMeters, spokenDegrees, SAY } = await import('./speech');

describe('gesproken maten', () => {
  it.each([
    ['vier komma twee', 4.2], ['4,20 m', 4.2], ['vier meter twintig', 4.2], ['drie meter vijf', 3.05],
    ['420 centimeter', 4.2], ['3450 millimeter', 3.45], ['vier en een halve meter', 4.5], ['zeshonderd', 6],
  ])('Nederlands: %s', (s, v) => expect(spokenMeters(s)).toBe(v));

  it.each([
    ['quatre mètres vingt', 4.2], ['trois virgule cinq', 3.5], ['deux mètres cinquante', 2.5], ['quatre-vingt-dix centimètres', 0.9],
    ['quatre vingt dix centimètres', 0.9], ['soixante-dix centimètres', 0.7], ['septante centimètres', 0.7], ['trois cent vingt centimètres', 3.2],
    ['vingt et un centimètres', 0.21], ['deux mètres et demi', 2.5], ['4,35 m', 4.35],
  ])('Frans: %s', (s, v) => expect(spokenMeters(s)).toBe(v));

  it.each([
    ['four point two', 4.2], ['four meters twenty', 4.2], ['two and a half metres', 2.5], ['three hundred twenty centimeters', 3.2],
    ['twenty-five centimetres', 0.25], ['3.45 m', 3.45],
  ])('Engels: %s', (s, v) => expect(spokenMeters(s)).toBe(v));

  it('graden in drie talen', () => {
    expect(spokenDegrees('vijfendertig graden')).toBe(35);
    expect(spokenDegrees('trente-cinq degrés')).toBe(35);
    expect(spokenDegrees('thirty five degrees')).toBe(35);
  });

  it('opdrachten', () => {
    expect(SAY.left.test('à gauche')).toBe(true);
    expect(SAY.right.test('turn right')).toBe(true);
    expect(SAY.close.test('fermer la pièce')).toBe(true);
    expect(SAY.width.test('largeur un mètre vingt')).toBe(true);
    expect(SAY.covering.leien.test('ardoises')).toBe(true);
  });
});
