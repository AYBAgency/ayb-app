import type { Country } from '../store';

export interface AddressHit { label: string; street: string; postcode: string; city: string }

// Officiële, gratis adresdiensten: Vlaanderen (BE) en PDOK (NL).
// Lukt het niet (geen internet), dan typt de vakman het adres gewoon volledig in.
export async function suggestAddress(q: string, country: Country, signal?: AbortSignal): Promise<AddressHit[]> {
  if (q.trim().length < 4) return [];
  try {
    if (country === 'NL') {
      const r = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/suggest?fq=type:adres&rows=5&q=${encodeURIComponent(q)}`, { signal });
      const j = await r.json();
      return (j.response?.docs ?? []).map((d: { weergavenaam: string }) => split(d.weergavenaam));
    }
    const r = await fetch(`https://geo.api.vlaanderen.be/geolocation/v4/Suggestion?c=5&q=${encodeURIComponent(q)}`, { signal });
    const j = await r.json();
    return (j.SuggestionResult ?? []).map((s: string) => split(s));
  } catch {
    return [];
  }
}

/** "Kerkstraat 12, 9000 Gent" -> delen */
export function split(label: string): AddressHit {
  const [street, rest = ''] = label.split(',').map((s) => s.trim());
  const m = rest.match(/^(\d{4}(?:\s?[A-Z]{2})?)\s+(.*)$/);
  return { label, street, postcode: m?.[1] ?? '', city: m?.[2] ?? rest };
}
