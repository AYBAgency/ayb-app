import { describe, expect, it } from 'vitest';
import { UI } from '../data/ui-dict';
import { deviceLang, t } from './ui';

describe('taal van de app', () => {
  it('kiest de taal van het toestel, anders Nederlands', () => {
    expect(deviceLang(['fr-BE'])).toBe('fr');
    expect(deviceLang(['en-US'])).toBe('en');
    expect(deviceLang(['de-DE', 'nl-BE'])).toBe('nl');
    expect(deviceLang(['de-DE'])).toBe('nl');
  });
  it('vult {namen} in', () => expect(t('Muur {v}', { v: 3 })).toBe('Muur 3'));
  it('elke vertaling heeft dezelfde {namen} als het Nederlands', () => {
    const ph = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
    for (const [nl, [fr, en]] of Object.entries(UI)) {
      expect(ph(fr), nl).toBe(ph(nl));
      expect(ph(en), nl).toBe(ph(nl));
    }
  });
});
