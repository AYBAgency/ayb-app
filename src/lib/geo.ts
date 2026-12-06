import type { Country } from '../store';
import { t } from './ui';

export interface LatLon { lat: number; lon: number }

/** Adres -> coördinaten via de officiële adresregisters (Vlaanderen / PDOK).
 * null = adres niet gevonden; een fout (reject) = de kaartdienst is niet bereikbaar. */
export async function geocode(label: string, country: Country): Promise<LatLon | null> {
  {
    if (country === 'NL') {
      const r = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?fq=type:adres&rows=1&q=${encodeURIComponent(label)}`);
      const p: string | undefined = (await r.json()).response?.docs?.[0]?.centroide_ll;
      const m = p?.match(/POINT\(([\d.]+) ([\d.]+)\)/);
      return m ? { lon: +m[1], lat: +m[2] } : null;
    }
    const r = await fetch(`https://geo.api.vlaanderen.be/geolocation/v4/Location?q=${encodeURIComponent(label)}`);
    const l = (await r.json()).LocationResult?.[0]?.Location;
    return l ? { lat: l.Lat_WGS84, lon: l.Lon_WGS84 } : null;
  }
}

const R = 6378137;
const toMerc = ({ lat, lon }: LatLon) => ({
  x: (lon * Math.PI / 180) * R,
  y: Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * R,
});

/** Alleen in de demo: verzonnen voorbeeldwijken hebben hun eigen (berekende) luchtfoto. */
let bundledAerial: ((p: LatLon, meters: number) => string | null) | null = null;
export function setBundledAerial(f: (p: LatLon, meters: number) => string | null) { bundledAerial = f; }
export const isExample = (p: LatLon | null | undefined) => !!p && !!bundledAerial?.(p, 600);

/** Officiële luchtfoto als beeld: `meters` = breedte op de grond. */
export function aerialUrl(p: LatLon, country: Country, meters: number, px = 1024): string {
  const own = bundledAerial?.(p, meters); if (own) return own;
  const c = toMerc(p);
  const half = (meters / 2) / Math.cos(p.lat * Math.PI / 180); // mercator-correctie
  const bbox = [c.x - half, c.y - half, c.x + half, c.y + half].map((v) => v.toFixed(1)).join(',');
  const base = country === 'NL'
    ? 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?LAYERS=Actueel_orthoHR'
    : 'https://geo.api.vlaanderen.be/OMWRGBMRVL/wms?LAYERS=Ortho';
  return `${base}&SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&BBOX=${bbox}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/jpeg`;
}

export const aerialSource = (c: Country, p?: LatLon | null) => isExample(p) ? t('Voorbeeldwijk: verzonnen huis en luchtfoto') :
  c === t('NL') ? t('Luchtfoto: PDOK / Beeldmateriaal Nederland') : t('Luchtfoto: Digitaal Vlaanderen');
