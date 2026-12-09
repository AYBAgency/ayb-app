import { RADIUS, inside, type Ring, type SiteData } from './site';
import type { Covering, RoofFace } from './survey';

/**
 * Schets van het huis van bovenaf, uit de open overheidsdata (kadaster + hoogtekaart),
 * zodat er bij het meten al een plattegrond van het dak staat.
 * Het is een schatting (±0,5 m): de vakman meet de echte maten daarna met de laser.
 */
export interface RoofSketch {
  ring: Ring; // buitenkant van het gebouw, lokale meters (oost, noord)
  angle: number; // richting van de nok (radialen, t.o.v. oost); meestal de lange zijde
  long: number; // zijde langs de nok (m)
  short: number; // zijde dwars op de nok (m)
  center: [number, number];
  slope: number; // geschatte helling (graden), 0 = plat
  flat: boolean;
  faces: Omit<RoofFace, 'id'>[]; // voorstel van dakvlakken
}

/** Kleinste rechthoek rond de omtrek (draaiend over elke zijde). */
function box(ring: Ring) {
  let best = { area: Infinity, angle: 0, long: 0, short: 0, cx: 0, cy: 0 };
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    const a = Math.atan2(by - ay, bx - ax), c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of ring) { const u = x * c + y * s, v = -x * s + y * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const w = u1 - u0, h = v1 - v0, area = w * h;
    if (area < best.area - 1e-6) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      const cx = um * c - vm * s, cy = um * s + vm * c;
      best = w >= h ? { area, angle: a, long: w, short: h, cx, cy } : { area, angle: a + Math.PI / 2, long: h, short: w, cx, cy };
    }
  }
  return best;
}

/** Correlatie tussen hoogte en afstand tot de middellijn: hoe sterker het dak wegzakt, hoe negatiever. */
function drop(pts: [number, number, number][], f: (x: number, y: number) => number) {
  const n = pts.length; let sa = 0, sh = 0;
  const a = pts.map(([x, y]) => Math.abs(f(x, y)));
  for (let i = 0; i < n; i++) { sa += a[i]; sh += pts[i][2]; }
  const ma = sa / n, mh = sh / n; let c = 0, va = 0, vh = 0;
  for (let i = 0; i < n; i++) { const da = a[i] - ma, dh = pts[i][2] - mh; c += da * dh; va += da * da; vh += dh * dh; }
  return va > 0 && vh > 0 ? -c / Math.sqrt(va * vh) : 0;
}

/** Ligt de nok dwars op de lange zijde? Alleen als de hoogtekaart dat duidelijk toont. */
function ridgeAcross(pts: [number, number, number][], b: { angle: number; cx: number; cy: number }) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const along = drop(pts, (x, y) => (x - b.cx) * c + (y - b.cy) * s); // zakt weg langs de lange zijde -> nok dwars
  const across = drop(pts, (x, y) => -(x - b.cx) * s + (y - b.cy) * c); // zakt weg dwars -> nok langs de lange zijde
  return along > 0.35 && along > across + 0.15;
}

const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };

export function roofSketch(d: SiteData, covering: Covering = 'pannen'): RoofSketch | null {
  if (d.target < 0) return null;
  const ring = d.footprints[d.target]?.rings[0];
  if (!ring || ring.length < 3) return null;
  const b = box(ring);
  if (b.long < 2 || b.short < 2) return null;
  // hoogtes binnen de omtrek
  const n = d.n, cell = (2 * RADIUS) / n, hs: number[] = [], pts: [number, number, number][] = [];
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += cell) for (let x = Math.min(...xs); x <= Math.max(...xs); x += cell) {
    if (!inside(ring, x, y)) continue;
    const col = Math.floor((x + RADIUS) / cell), row = Math.floor((RADIUS - y) / cell);
    if (col < 0 || row < 0 || col >= n || row >= n) continue;
    const v = d.dsm[row * n + col] - d.dtm[row * n + col];
    if (Number.isFinite(v)) { hs.push(v); pts.push([x, y, v]); }
  }
  // Richting van de nok uit de hoogtekaart: het dak zakt weg van de nok. Bij rijhuizen (smal en diep)
  // loopt de nok vaak evenwijdig met de straat, dus langs de KORTE zijde: dan draaien we de schets.
  if (pts.length > 15 && ridgeAcross(pts, b)) {
    const [l, sh] = [b.long, b.short];
    b.angle += Math.PI / 2; b.long = sh; b.short = l;
  }
  let slope = 0, flat = true;
  if (hs.length > 8) {
    const rise = pct(hs, 0.95) - pct(hs, 0.15);
    if (rise > 0.9) { flat = false; slope = Math.round(Math.max(15, Math.min(60, (Math.atan(rise / (b.short / 2)) * 180) / Math.PI))); }
  }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  // nummer op het huis: midden van elke dakhelft (loodrecht op de nok); "voorkant" = de kant naar de straat
  // (de kant die het dichtst bij het adrespunt ligt, want dat punt staat meestal aan de straatkant)
  const px = -Math.sin(b.angle), py = Math.cos(b.angle), q = b.short / 4;
  const sA: [number, number] = [r1(b.cx + px * q), r1(b.cy + py * q)], sB: [number, number] = [r1(b.cx - px * q), r1(b.cy - py * q)];
  const [front, back] = Math.hypot(...sA) <= Math.hypot(...sB) ? [sA, sB] : [sB, sA];
  const faces: Omit<RoofFace, 'id'>[] = flat
    ? [{ name: 'Plat dak', width: r1(b.long), length: r1(b.short), slope: 0, covering: 'plat', spot: [r1(b.cx), r1(b.cy)] }]
    : [
      { name: 'Dakvlak voorkant', width: r1(b.long), length: r1(b.short / 2 / Math.cos((slope * Math.PI) / 180)), slope, covering, spot: front },
      { name: 'Dakvlak achterkant', width: r1(b.long), length: r1(b.short / 2 / Math.cos((slope * Math.PI) / 180)), slope, covering, spot: back },
    ];
  return { ring, angle: b.angle, center: [b.cx, b.cy], long: b.long, short: b.short, slope, flat, faces };
}
