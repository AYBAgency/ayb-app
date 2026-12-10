import { describe, expect, it } from 'vitest';
import { emailOk, nameOk, phoneFull, splitPhone } from './validate';
describe('validate', () => {
  it('naam', () => { expect(nameOk('A')).toBe(false); expect(nameOk('Jan Peeters')).toBe(true); expect(nameOk('Jo Ö')).toBe(false); expect(nameOk('Anne-Marie De Smet')).toBe(true); });
  it('email', () => { expect(emailOk('a')).toBe(false); expect(emailOk('jan@voorbeeld.be')).toBe(true); expect(emailOk('jan@x')).toBe(false); });
  it('gsm', () => {
    expect(phoneFull('06', '+31')).toBe(null);
    expect(phoneFull('0470 12 34 56', '+32')).toBe('+32470123456');
    expect(phoneFull('6 12345678', '+31')).toBe('+31612345678');
    expect(phoneFull('+32 470 12 34 56', '+31')).toBe('+32470123456');
    expect(splitPhone('+32470123456', '+31')).toEqual(['+32', '470123456']);
  });
});
