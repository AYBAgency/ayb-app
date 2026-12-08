import type { Country } from '../store';
import { t } from './ui';
import { areaOf, geoFetch, postcodeIn } from './region';

export interface LatLon { lat: number; lon: number }

/** Adres -> coördinaten via de officiële adresregisters (Vlaanderen en Brussel / Wallonië / PDOK).
 * null = adres niet gevonden; een fout (reject) = de kaartdienst is niet bereikbaar. */
export async function geocode(label: string, country: Country): Promise<LatLon | null> {
  {
    if (country === 'NL') {
      const r = await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?fq=type:adres&rows=1&q=${encodeURIComponent(label)}`);
      const p: string | undefined = (await r.json()).response?.docs?.[0]?.centroide_ll;
      const m = p?.match(/POINT\(([\d.]+) ([\d.]+)\)/);
      return m ? { lon: +m[1], lat: +m[2] } : null;
    }
    // Wallonië: eigen adresregister (ICAR); Vlaanderen en Brussel: Digitaal Vlaanderen. Telkens het andere als reserve.
    const order = areaOf(country, postcodeIn(label)) === 'WAL' ? [wallonia, flanders] : [flanders, wallonia];
    let err: unknown = null;
    for (const f of order) {
      try { const p = await f(label); if (p) return p; } catch (e) { err = e; }
    }
    if (err) throw err;
    return null;
  }
}

async function flanders(label: string): Promise<LatLon | null> {
  const r = await fetch(`https://geo.api.vlaanderen.be/geolocation/v4/Location?q=${encodeURIComponent(label)}`);
  const l = (await r.json()).LocationResult?.[0]?.Location;
  return l ? { lat: l.Lat_WGS84, lon: l.Lon_WGS84 } : null;
}

type Geom = { geometry?: { coordinates?: number[] } };
async function wallonia(label: string): Promise<LatLon | null> {
  const r = await geoFetch(`https://geoservices.wallonie.be/geocodeWS/geocode?address=${encodeURIComponent(label)}&crs=EPSG:4326`);
  if (!r.ok) throw new Error(`adres ${r.status}`);
  const c: { house?: Geom; street?: Geom } | undefined = (await r.json()).candidates?.[0];
  const xy = c?.house?.geometry?.coordinates ?? c?.street?.geometry?.coordinates;
  if (!xy || xy.length < 2) return null;
  // lengte ligt in België tussen 2,5 en 6,5; breedte tussen 49,5 en 51,5
  return xy[0] > 40 ? { lat: xy[0], lon: xy[1] } : { lat: xy[1], lon: xy[0] };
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
export function aerialUrl(p: LatLon, country: Country, meters: number, px = 1024, postcode?: string): string {
  const own = bundledAerial?.(p, meters); if (own) return own;
  const c = toMerc(p);
  const half = (meters / 2) / Math.cos(p.lat * Math.PI / 180); // mercator-correctie
  const bbox = [c.x - half, c.y - half, c.x + half, c.y + half].map((v) => v.toFixed(1)).join(',');
  const area = areaOf(country, postcode);
  if (area === 'WAL') return `https://geoservices.wallonie.be/arcgis/rest/services/IMAGERIE/ORTHO_LAST/MapServer/export?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${px},${px}&format=jpg&f=image`;
  const base = area === 'NL'
    ? 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?LAYERS=Actueel_orthoHR'
    : area === 'BXL' ? 'https://geoservices-urbis.irisnet.be/geoserver/urbisgrid/ows?LAYERS=Ortho'
    : 'https://geo.api.vlaanderen.be/OMWRGBMRVL/wms?LAYERS=Ortho';
  return `${base}&SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&BBOX=${bbox}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/jpeg`;
}

export const aerialSource = (c: Country, p?: LatLon | null, postcode?: string) => {
  if (isExample(p)) return t('Voorbeeldwijk: verzonnen huis en luchtfoto');
  switch (areaOf(c, postcode)) {
    case 'NL': return t('Luchtfoto: PDOK / Beeldmateriaal Nederland');
    case 'BXL': return t('Luchtfoto: UrbIS (Brussel)');
    case 'WAL': return t('Luchtfoto: SPW Wallonië');
    default: return t('Luchtfoto: Digitaal Vlaanderen');
  }
};
