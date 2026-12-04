// Alleen in de demo-preview: de omgeving van de voorbeeldklanten zit in de app ingebakken,
// want de preview mag geen kaartdiensten bereiken. De voorbeeldklanten wonen in verzonnen wijken
// (scripts/make-example-sites.py): geen echte woning van iemand. Echte adressen: scripts/bake-demo-sites.py.
import { fill, type SiteData } from './site';
import { setBundledAerial } from './geo';

interface Baked { key: string; n: number; lo: number; dsm: string; dtm: string; footprints: SiteData['footprints']; target: number; ortho: string; aerial?: Record<string, string>; example?: boolean }
const files = import.meta.glob<Baked>('../data/demo-sites/*.json', { eager: true, import: 'default' });
const byKey = new Map(Object.values(files).map((b) => [b.key, b]));

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// luchtfoto's voor het Werf-scherm (600 m en 80 m breed)
const aerialUrls = new Map<string, string>();
setBundledAerial((p, meters) => {
  const pos = `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  const b = byKey.get(`BE:${pos}`) ?? byKey.get(`NL:${pos}`); const img = b?.aerial?.[String(meters)];
  if (!b || !img) return null;
  const k = `${pos}:${meters}`;
  if (!aerialUrls.has(k)) aerialUrls.set(k, URL.createObjectURL(new Blob([bytes(img)], { type: 'image/jpeg' })));
  return aerialUrls.get(k)!;
});
function heights(b64: string, lo: number) {
  const u = new Uint16Array(bytes(b64).buffer), f = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) f[i] = u[i] === 65535 ? NaN : lo + u[i] / 100;
  return f;
}

export async function loadDemoSite(key: string): Promise<SiteData | null> {
  const b = byKey.get(key); if (!b) return null;
  const dsm = heights(b.dsm, b.lo), dtm = heights(b.dtm, b.lo);
  fill(dtm, b.n); fill(dsm, b.n, dtm);
  return { country: b.key.startsWith('NL') ? 'NL' : 'BE', n: b.n, dsm, dtm, footprints: b.footprints, target: b.target, example: b.example,
    ortho: new Blob([bytes(b.ortho)], { type: 'image/jpeg' }) };
}
