// Gewest van een adres. België heeft drie kaartdiensten: Vlaanderen (Digitaal Vlaanderen),
// Brussel (UrbIS) en Wallonië (SPW Géoportail). Nederland = PDOK.
import type { Country } from '../store';

export type Area = 'VL' | 'BXL' | 'WAL' | 'NL';

/** Gewest uit de postcode: 1000-1299 Brussel, 1300-1499 en 4000-7999 Wallonië, de rest Vlaanderen. */
export function areaOf(country: Country, postcode?: string | null): Area {
  if (country === 'NL') return 'NL';
  const p = parseInt(String(postcode ?? '').replace(/\D/g, '').slice(0, 4), 10);
  if (!(p >= 1000 && p <= 9999)) return 'VL';
  if (p < 1300) return 'BXL';
  if (p < 1500 || (p >= 4000 && p < 8000)) return 'WAL';
  return 'VL';
}

/** Postcode uit een adresregel ("Rue de Fer 1, 5000 Namur" -> "5000"). */
export const postcodeIn = (label: string) => label.match(/\b(\d{4})(?:\s?[A-Z]{2})?\s+\D/)?.[1];

/** Adres van de AYB-server (doorgeefluik voor kaartdiensten die de app niet rechtstreeks toelaten). */
const API = (import.meta.env?.VITE_API_URL ?? '').replace(/\/$/, '');

/** Kaartdienst ophalen: eerst rechtstreeks; weigert de dienst de app (CORS), dan via de AYB-server. */
export async function geoFetch(url: string): Promise<Response> {
  try {
    const r = await fetch(url);
    if (r.ok || !API) return r;
  } catch (e) { if (!API) throw e; }
  return fetch(`${API}/api/geo?u=${encodeURIComponent(url)}`);
}
