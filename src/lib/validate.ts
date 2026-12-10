/** Controles voor namen, e-mailadressen en gsm-nummers (handtekening, klantgegevens). */
export const DIAL_CODES = [['+32', '🇧🇪 +32'], ['+31', '🇳🇱 +31'], ['+33', '🇫🇷 +33'], ['+49', '🇩🇪 +49'], ['+352', '🇱🇺 +352'], ['+44', '🇬🇧 +44'], ['+34', '🇪🇸 +34'], ['+39', '🇮🇹 +39'], ['+351', '🇵🇹 +351'], ['+48', '🇵🇱 +48'], ['+40', '🇷🇴 +40'], ['+90', '🇹🇷 +90'], ['+212', '🇲🇦 +212'], ['+1', '🇺🇸 +1']] as const;

/** Voornaam en achternaam: minstens twee woorden van minstens twee letters. */
export const nameOk = (s: string) => s.trim().split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length >= 2;
export const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s.trim());

/** Gsm-nummer zonder landcode (bv. 0470 12 34 56 of 470123456) of met (+32 470 ...). Geeft het volledige nummer of null. */
export function phoneFull(local: string, dial: string): string | null {
  const s = local.trim().replace(/[\s./()-]/g, '');
  if (!s) return null;
  if (/^(\+|00)\d{8,15}$/.test(s)) return s.startsWith('00') ? `+${s.slice(2)}` : s;
  const n = s.replace(/^0/, '');
  if (!/^\d{8,11}$/.test(n)) return null;
  return `${dial}${n}`;
}
/** Splitst een bewaard nummer in landcode en de rest. */
export function splitPhone(full: string | undefined, fallback: string): [string, string] {
  const s = (full ?? '').trim();
  const code = DIAL_CODES.map(([c]) => c).sort((a, b) => b.length - a.length).find((c) => s.replace(/\s/g, '').startsWith(c));
  return code ? [code, s.replace(/\s/g, '').slice(code.length)] : [fallback, s];
}
