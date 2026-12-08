// Echte omgeving van de werf uit open overheidsdata:
// luchtfoto + hoogtekaart (laser vanuit het vliegtuig) + gebouwen uit het kadaster.
// Vlaanderen: Digitaal Vlaanderen (Ortho, DHMV II, GRB). Brussel: UrbIS (luchtfoto, gebouwen) + DHMV II
// (dekt ook Brussel). Wallonië: SPW Géoportail (ORTHO_LAST, MNS/MNT 2021-2022, PICC). Nederland: PDOK (luchtfoto, AHN4, BAG).
import proj4 from 'proj4';
import { fromArrayBuffer } from 'geotiff';
import type { Country } from '../store';
import { t as tx } from './ui';
import { areaOf, geoFetch, type Area } from './region';

proj4.defs('EPSG:31370', '+proj=lcc +lat_1=51.16666723333333 +lat_2=49.8333339 +lat_0=90 +lon_0=4.367486666666666 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs');
proj4.defs('EPSG:28992', '+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs');

/** Straal rond het adres die we ophalen (m), en rasterstap van de hoogtekaart (m). */
export const RADIUS = 60;
export const STEP = 0.5;

export type Ring = [number, number][]; // lokale meters: [oost, noord], adres = (0,0)
export interface Footprint { rings: Ring[] } // eerste ring = buitenkant, rest = binnenplaatsen
export interface SiteData {
  country: Country;
  /** Verzonnen voorbeeldwijk (enkel in de demo). */
  example?: boolean;
  n: number; // rastergrootte (n x n), rij 0 = noord
  dsm: Float32Array; // oppervlak (daken, bomen)
  dtm: Float32Array; // maaiveld
  footprints: Footprint[];
  target: number; // index van het gebouw van de klant, -1 = niet gevonden
  ortho: Blob; // luchtfoto, zelfde vlak als het raster
  year?: string;
}

const CRS: Record<Country, string> = { BE: 'EPSG:31370', NL: 'EPSG:28992' };
type Bbox = string; // "xmin,ymin,xmax,ymax" in het kaartraster van het land
const wms = (base: string) => (bb: Bbox, crs: string, w: number) => `${base}&CRS=${crs}&BBOX=${bb}&WIDTH=${w}&HEIGHT=${w}&FORMAT=image/jpeg`;
const wcs = (base: (c: 'dsm' | 'dtm') => string) => (c: 'dsm' | 'dtm', bb: Bbox, crs: string, n: number) => `${base(c)}&CRS=${crs}&BBOX=${bb}&WIDTH=${n}&HEIGHT=${n}`;
const wfs = (base: string) => (bb: Bbox, crs: string) => `${base}&srsName=${crs}&bbox=${bb},${crs}`;
const DHMV = wcs((c) => `https://geo.api.vlaanderen.be/DHMV/wcs?service=WCS&version=1.0.0&request=GetCoverage&coverage=${c === 'dsm' ? 'DHMVII_DSM_1m' : 'DHMVII_DTM_1m'}&FORMAT=GeoTIFF`);
const WAL = 'https://geoservices.wallonie.be';
export const SRC: Record<Area, {
  ortho: (bb: Bbox, crs: string, w: number) => string;
  height: (c: 'dsm' | 'dtm', bb: Bbox, crs: string, n: number) => string;
  buildings: (bb: Bbox, crs: string) => string;
  /** hoogtes mogen ontbreken (dan een gewoon dak op 6 m): de dienst geeft niet altijd ruwe hoogtes */
  optionalHeights?: boolean;
}> = {
  VL: {
    ortho: wms('https://geo.api.vlaanderen.be/OMWRGBMRVL/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES='),
    height: DHMV,
    buildings: wfs('https://geo.api.vlaanderen.be/GRB/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=GRB:GBG&outputFormat=application/json'),
  },
  BXL: {
    ortho: wms('https://geoservices-urbis.irisnet.be/geoserver/urbisgrid/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES='),
    height: DHMV, // DHMV II dekt ook het Brussels Hoofdstedelijk Gewest
    buildings: wfs('https://geoservices-urbis.irisnet.be/geoserver/urbisvector/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=urbisvector:Buildings&outputFormat=application/json'),
  },
  WAL: {
    ortho: (bb, crs, w) => `${WAL}/arcgis/rest/services/IMAGERIE/ORTHO_LAST/MapServer/export?bbox=${bb}&bboxSR=${crs.slice(5)}&imageSR=${crs.slice(5)}&size=${w},${w}&format=jpg&f=image`,
    height: (c, bb, crs, n) => `${WAL}/geoserver/inspire_el/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=EL.GridCoverage.${c === 'dsm' ? 'MNS' : 'MNT'}.2021-2022&STYLES=&FORMAT=image/geotiff&CRS=${crs}&BBOX=${bb}&WIDTH=${n}&HEIGHT=${n}`,
    buildings: (bb, crs) => `${WAL}/arcgis/rest/services/TOPOGRAPHIE/PICC_VDIFF/MapServer/11/query?where=1%3D1&geometry=${bb}&geometryType=esriGeometryEnvelope&inSR=${crs.slice(5)}&outSR=${crs.slice(5)}&spatialRel=esriSpatialRelIntersects&outFields=OBJECTID&returnGeometry=true&f=geojson`,
    optionalHeights: true,
  },
  NL: {
    ortho: wms('https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Actueel_orthoHR&STYLES='),
    height: wcs((c) => `https://service.pdok.nl/rws/ahn/wcs/v1_0?service=WCS&version=1.0.0&request=GetCoverage&coverage=${c}_05m&FORMAT=GEOTIFF`),
    buildings: wfs('https://service.pdok.nl/lv/bag/wfs/v2_0?service=WFS&version=2.0.0&request=GetFeature&typeNames=bag:pand&outputFormat=application/json'),
  },
};

export const siteSource = (c: Country, example?: boolean, postcode?: string) => {
  if (example) return tx('Voorbeeldwijk: verzonnen huis, geen echte woning');
  switch (areaOf(c, postcode)) {
    case 'NL': return tx('Luchtfoto, hoogtes en gebouwen: PDOK (Beeldmateriaal NL, AHN, BAG)');
    case 'BXL': return tx('Luchtfoto en gebouwen: UrbIS (Brussel). Hoogtes: Digitaal Vlaanderen (DHMV)');
    case 'WAL': return tx('Luchtfoto, hoogtes en gebouwen: SPW Wallonië (Orthophotos, Relief, PICC)');
    default: return tx('Luchtfoto, hoogtes en gebouwen: Digitaal Vlaanderen (Orthofoto, DHMV, GRB)');
  }
};

/** Kaartdiensten geven soms even 'bezet' (503): dan nog twee keer proberen. */
async function get(url: string, what: string): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await geoFetch(url).catch((e) => { if (i >= 2) throw e; return null; });
    if (r?.ok) return r;
    if (i >= 2) throw new Error(`${what} ${r?.status ?? 'geen verbinding'}`);
    await new Promise((res) => setTimeout(res, 700 * (i + 1)));
  }
}

async function grid(url: string, n: number): Promise<Float32Array> {
  const r = await get(url, 'hoogtekaart');
  const tif = await fromArrayBuffer(await r.arrayBuffer());
  const img = await tif.getImage();
  // enkel echte hoogtes (één kanaal met kommagetallen of gehele meters), geen gekleurd kaartbeeld
  if (img.getSamplesPerPixel() !== 1 || (img.getSampleFormat() !== 3 && img.getBitsPerSample() < 16)) throw new Error('hoogtekaart zonder hoogtes');
  const [band] = await img.readRasters({ width: n, height: n, resampleMethod: 'bilinear' }) as unknown as Float32Array[];
  return Float32Array.from(band);
}
/** Lege hoogtekaart (alles onbekend): het 3D-model neemt dan een gewone hoogte aan. */
const noHeights = (n: number) => new Float32Array(n * n).fill(NaN);

/** Gaten in de hoogtekaart (onder gebouwen in AHN, water) opvullen met het gemiddelde van de buren. */
export function fill(a: Float32Array, n: number, fallback?: Float32Array) {
  const bad = (v: number) => !Number.isFinite(v) || v > 1e4 || v < -1e3;
  if (fallback) for (let i = 0; i < a.length; i++) if (bad(a[i]) && !bad(fallback[i])) a[i] = fallback[i];
  if (a.every(bad)) { a.fill(0); return; }
  for (let pass = 0; pass < 400; pass++) {
    let left = 0; const b = a.slice();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x; if (!bad(a[i])) continue;
      let s = 0, k = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
        const v = a[yy * n + xx]; if (!bad(v)) { s += v; k++; }
      }
      if (k) b[i] = s / k; else left++;
    }
    a.set(b); if (!left) break;
  }
  for (let i = 0; i < a.length; i++) if (bad(a[i])) a[i] = 0;
}

type GeoJSON = { features: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] };
function rings(g: GeoJSON, cx: number, cy: number, crs: string): Footprint[] {
  const out: Footprint[] = [];
  // sommige diensten geven altijd lengte/breedte terug (GeoJSON-standaard): dan zelf omrekenen
  const first = (g.features?.[0]?.geometry?.coordinates?.flat(3) ?? []) as number[];
  const deg = first.length >= 2 && Math.abs(first[0]) <= 180 && Math.abs(first[1]) <= 90;
  const xy = deg ? ([x, y]: number[]) => proj4('EPSG:4326', crs, [x, y]) as number[] : (p: number[]) => p;
  for (const f of g.features ?? []) {
    const polys = f.geometry?.type === 'Polygon' ? [f.geometry.coordinates as number[][][]] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates as number[][][][] : [];
    for (const p of polys) out.push({ rings: p.map((r) => r.map((q) => { const [x, y] = xy(q); return [x - cx, y - cy] as [number, number]; })) });
  }
  return out;
}

export function inside(r: Ring, x: number, y: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distToRing(r: Ring, x: number, y: number) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return d;
}

/** Het gebouw van de klant: waar het adrespunt in ligt, anders het dichtstbijzijnde (max 20 m). */
function findTarget(fp: Footprint[]) {
  let best = -1, bd = 20;
  fp.forEach((f, i) => {
    const d = inside(f.rings[0], 0, 0) ? 0 : distToRing(f.rings[0], 0, 0);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/* ---------- bewaren op het toestel, zodat het ook zonder internet werkt (aan tafel bij de klant) ---------- */
const DB = 'ayb-site', STORE = 'sites';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbGet(key: string): Promise<SiteData | undefined> {
  try {
    const d = await db();
    return await new Promise((res) => { const q = d.transaction(STORE).objectStore(STORE).get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); });
  } catch { return undefined; }
}
async function idbPut(key: string, v: SiteData) {
  try { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).put(v, key); } catch { /* geen opslag: dan telkens opnieuw ophalen */ }
}

const mem = new Map<string, Promise<SiteData | null>>();
export const siteKey = (lat: number, lon: number, c: Country, area: Area = areaOf(c)) =>
  `${area === 'BXL' || area === 'WAL' ? area : c}:${lat.toFixed(6)},${lon.toFixed(6)}`;

/** Voorbeeldgegevens die in de demo meegeleverd worden (de preview mag geen kaartdiensten bereiken). */
let bundled: Promise<(key: string) => Promise<SiteData | null>> | null = null;
export function setBundledSites(f: Promise<(key: string) => Promise<SiteData | null>>) { bundled = f; }

/** Haalt de omgeving rond het adres op (of uit het geheugen van het toestel). null = niet beschikbaar. */
export function loadSite(lat: number, lon: number, country: Country, postcode?: string): Promise<SiteData | null> {
  const area = areaOf(country, postcode);
  const key = siteKey(lat, lon, country, area);
  let p = mem.get(key);
  if (!p) {
    p = (async () => {
      const b = bundled && await (await bundled)(key); if (b) return b;
      const cached = await idbGet(key); if (cached) return cached;
      const s = await fetchSite(lat, lon, country, area);
      await idbPut(key, s);
      return s;
    })().catch((e) => { console.warn('[site]', e); mem.delete(key); return null; });
    mem.set(key, p);
  }
  return p;
}

export async function fetchSite(lat: number, lon: number, country: Country, area: Area = areaOf(country)): Promise<SiteData> {
  const [cx, cy] = proj4('EPSG:4326', CRS[country], [lon, lat]);
  const bb = [cx - RADIUS, cy - RADIUS, cx + RADIUS, cy + RADIUS].map((v) => v.toFixed(2)).join(',');
  const n = Math.round((2 * RADIUS) / STEP);
  const s = SRC[area], crs = CRS[country];
  const height = (c: 'dsm' | 'dtm') => {
    const g = grid(s.height(c, bb, crs, n), n);
    return s.optionalHeights ? g.catch((e) => { console.warn('[site] geen hoogtes', e); return noHeights(n); }) : g;
  };
  const [dsm, dtm, fpJson, ortho] = await Promise.all([
    height('dsm'),
    height('dtm'),
    get(s.buildings(bb, crs), 'gebouwen').then((r) => r.json() as Promise<GeoJSON>),
    get(s.ortho(bb, crs, 1536), 'luchtfoto').then((r) => r.blob()),
  ]);
  fill(dtm, n); fill(dsm, n, dtm);
  const footprints = rings(fpJson, cx, cy, crs).filter((f) => f.rings[0]?.length >= 4);
  return { country, n, dsm, dtm, footprints, target: findTarget(footprints), ortho };
}

/** Hoek (radialen) tussen het noorden van het kaartraster (Lambert 72 / RD) en het echte noorden op deze plek.
 * Positief = het echte noorden wijst op de kaart iets naar het oosten. */
export function gridAngle(lat: number, lon: number, country: Country): number {
  const [x0, y0] = proj4('EPSG:4326', CRS[country], [lon, lat]);
  const [x1, y1] = proj4('EPSG:4326', CRS[country], [lon, lat + 0.001]);
  return Math.atan2(x1 - x0, y1 - y0);
}
