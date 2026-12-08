/**
 * Van puntenwolk naar ruimte: hoogte, muren en vloeroppervlakte, zonder dat de vakman iets tekent.
 *
 * 1. Welke kant is boven? De as met de dichtste vlakken onder- en bovenaan (vloer en plafond).
 * 2. Richting van de muren: de draaiing waarbij de muurpunten het scherpst op rechte lijnen vallen.
 * 3. Vloervlak als raster van 5 cm, gaatjes (meubels) dicht. Muren boven deurhoogte knippen
 *    de vloer af die door een deuropening in de volgende ruimte gezien werd.
 * 4. Omtrek van dat vlak volgen, rechte stukken samenvoegen, kleine trapjes weg.
 * 5. Elke muur op de centimeter zetten met de muurpunten zelf (niet het raster).
 *
 * Werkt voor ruimtes met rechte hoeken (ook L- en U-vormen), wat het overgrote deel is.
 * Schuine muren worden afgerond naar de dichtstbijzijnde rechte hoek: de vakman kan ze nakijken.
 */
import type { PointCloud } from './pointcloud';
import { t as tx } from '../../lib/ui';

export interface ScannedRoom {
  height: number;
  /** muren met de klok mee; turn = draai na de muur (90 = rechtsaf) */
  walls: { length: number; turn: number }[];
  floorArea: number;
  /** hoekpunten in meter (x naar rechts, y naar beneden), voor controle */
  corners: { x: number; y: number }[];
  warnings: string[];
}

const CELL = 0.05;

export function roomFromCloud(pc: PointCloud): ScannedRoom {
  const warnings: string[] = [];
  const { xyz, count } = pc;

  /* 1. boven/onder */
  // E57 en LAS hebben z altijd boven; PLY en OBJ soms y (zoals in 3D-programma's), nooit x.
  // Bij twijfel kiezen we z, de gewoonte van scanners, en vragen we de vakman na te kijken.
  const z = { axis: 2, ...levels(xyz, count, 2) };
  let best = z;
  if (pc.format === 'PLY' || pc.format === 'OBJ') {
    const y = { axis: 1, ...levels(xyz, count, 1) };
    if (y.score > z.score * 1.2) best = y;
    else if (y.score > z.score * 0.85) warnings.push(tx('Kijk na of de vorm klopt: boven en onder waren niet duidelijk in deze scan.'));
  }
  const up = best.axis;
  // vlakke coördinaten (u, v) zo dat u × v = boven (rechtshandig, van bovenaf gezien)
  const [ua, va] = up === 0 ? [1, 2] : up === 1 ? [2, 0] : [0, 1];
  const floor = best.floor;
  let height = best.hasCeil ? best.ceil - floor : 0;
  if (!best.hasCeil) warnings.push(tx('Geen plafond gevonden in de scan. Vul de hoogte zelf in.'));
  if (height && (height < 1.8 || height > 8)) warnings.push(tx('De hoogte lijkt vreemd. Kijk ze na.'));

  const H = height || 2.5;
  const ceil = floor + H;
  // muurband boven de deuren: daar zijn de muren doorlopend
  const bandLo = floor + Math.min(2.12, H * 0.84);
  const bandHi = ceil - Math.min(0.08, H * 0.03);
  // muurpunten voor de richting en de fijne afstelling (boven meubelhoogte)
  const wallLo = floor + Math.min(1.0, H * 0.4);

  const wallU: number[] = [], wallV: number[] = [], bandU: number[] = [], bandV: number[] = [], floorU: number[] = [], floorV: number[] = [];
  for (let i = 0; i < count; i++) {
    const h = xyz[i * 3 + up];
    const u = xyz[i * 3 + ua], v = xyz[i * 3 + va];
    if (Math.abs(h - floor) < 0.035) { floorU.push(u); floorV.push(v); continue; }
    if (h > wallLo && h < bandHi) { wallU.push(u); wallV.push(v); }
    if (h > bandLo && h < bandHi) { bandU.push(u); bandV.push(v); }
  }
  if (floorU.length < 50 || wallU.length < 50) throw new Error(tx('In deze scan vinden we geen vloer en muren. Scan de ruimte van binnenuit.'));

  /* 2. richting van de muren */
  const angle = dominantAngle(wallU, wallV);
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const rot = (us: number[], vs: number[]) => { for (let i = 0; i < us.length; i++) { const u = us[i], v = vs[i]; us[i] = u * c - v * s; vs[i] = u * s + v * c; } };
  rot(wallU, wallV); rot(bandU, bandV); rot(floorU, floorV);

  /* 3. vloervlak als raster */
  const minU = pct(floorU, 0.001) - 0.5, maxU = pct(floorU, 0.999) + 0.5;
  const minV = pct(floorV, 0.001) - 0.5, maxV = pct(floorV, 0.999) + 0.5;
  const W = Math.ceil((maxU - minU) / CELL) + 1, Hh = Math.ceil((maxV - minV) / CELL) + 1;
  if (W * Hh > 16_000_000) throw new Error(tx('Deze scan is te groot voor één ruimte. Scan één ruimte per bestand.'));
  const cellOf = (u: number, v: number) => { const x = Math.floor((u - minU) / CELL), y = Math.floor((v - minV) / CELL); return x < 0 || y < 0 || x >= W || y >= Hh ? -1 : y * W + x; };
  let grid: Uint8Array = new Uint8Array(W * Hh);
  const hits = new Uint16Array(W * Hh);
  for (let i = 0; i < floorU.length; i++) { const k = cellOf(floorU[i], floorV[i]); if (k >= 0 && hits[k] < 65535) hits[k]++; }
  for (let k = 0; k < grid.length; k++) grid[k] = hits[k] > 0 ? 1 : 0;
  grid = close(grid, W, Hh, 4);
  grid = fillHoles(grid, W, Hh);
  const barrier = new Uint8Array(W * Hh);
  const bhits = new Uint16Array(W * Hh);
  for (let i = 0; i < bandU.length; i++) { const k = cellOf(bandU[i], bandV[i]); if (k >= 0 && bhits[k] < 65535) bhits[k]++; }
  for (let k = 0; k < barrier.length; k++) barrier[k] = bhits[k] >= 2 ? 1 : 0;
  const bar = dilate(barrier, W, Hh, 1);
  for (let k = 0; k < grid.length; k++) if (bar[k]) grid[k] = 0;
  grid = largestComponent(grid, W, Hh);
  grid = open(grid, W, Hh, 3);
  grid = largestComponent(grid, W, Hh);
  grid = fillHoles(grid, W, Hh);
  // de afgeknipte muurrand terug bij het vlak
  grid = dilate(grid, W, Hh, 1);

  /* 4. omtrek */
  let poly = trace(grid, W, Hh).map(([x, y]) => [minU + x * CELL, minV + y * CELL] as [number, number]);
  poly = simplify(poly, 0.2);
  if (poly.length < 4) throw new Error(tx('We konden de vorm van de ruimte niet bepalen uit deze scan.'));

  /* 5. muren fijn afstellen op de muurpunten */
  poly = refine(poly, wallU, wallV);

  /* naar muren met de klok mee, van bovenaf gezien (scherm: y naar beneden = -v) */
  let pts = poly.map(([u, v]) => ({ x: u, y: -v }));
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area2 += a.x * b.y - b.x * a.y; }
  if (area2 < 0) pts = pts.reverse();
  // begin bij de muur bovenaan links die naar rechts loopt
  let start = 0, bestKey = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (b.x - a.x > 0.01 && Math.abs(b.y - a.y) < 0.01) { const key = a.y * 1000 + a.x; if (key < bestKey) { bestKey = key; start = i; } }
  }
  pts = [...pts.slice(start), ...pts.slice(0, start)];
  const ox = pts[0].x, oy = pts[0].y;
  pts = pts.map((p) => ({ x: r3(p.x - ox), y: r3(p.y - oy) }));
  const walls = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length], nx = pts[(i + 2) % pts.length];
    const cross = (b.x - a.x) * (nx.y - b.y) - (b.y - a.y) * (nx.x - b.x);
    return { length: r3(Math.hypot(b.x - a.x, b.y - a.y)), turn: cross >= 0 ? 90 : -90 };
  });
  height = height ? Math.round(height * 100) / 100 : 0;
  return { height, walls, floorArea: Math.round((Math.abs(area2) / 2) * 100) / 100, corners: pts, warnings };
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

function pct(a: number[], p: number): number {
  // snelle benadering via steekproef
  const step = Math.max(1, Math.floor(a.length / 20000));
  const sample: number[] = [];
  for (let i = 0; i < a.length; i += step) sample.push(a[i]);
  sample.sort((x, y) => x - y);
  return sample[Math.min(sample.length - 1, Math.max(0, Math.floor(p * sample.length)))];
}

/** Vloer en plafond langs één as: de twee dichtste vlakken onder- en bovenaan. */
function levels(xyz: Float32Array, n: number, axis: number) {
  const vals: number[] = [];
  const step = Math.max(1, Math.floor(n / 200000));
  for (let i = 0; i < n; i += step) vals.push(xyz[i * 3 + axis]);
  const lo = pct(vals, 0.002), hi = pct(vals, 0.998);
  const B = 0.02;
  const bins = Math.max(1, Math.ceil((hi - lo) / B) + 1);
  if (bins > 5000) return { floor: lo, ceil: hi, score: 0, hasCeil: false };
  const h = new Uint32Array(bins);
  for (const v of vals) { const b = Math.floor((v - lo) / B); if (b >= 0 && b < bins) h[b]++; }
  const peak = (from: number, to: number) => { let bi = from, bc = -1; for (let b = from; b <= to; b++) if (h[b] > bc) { bc = h[b]; bi = b; } return { bi, bc }; };
  const third = Math.max(1, Math.floor(bins * 0.3));
  const f = peak(0, third), cpk = peak(bins - 1 - third, bins - 1);
  const avg = vals.length / bins;
  const at = (bi: number) => {
    let s = 0, k = 0;
    for (const v of vals) { const d = v - (lo + (bi + 0.5) * B); if (Math.abs(d) <= B * 1.5) { s += v; k++; } }
    return k ? s / k : lo + (bi + 0.5) * B;
  };
  const hasCeil = cpk.bc > avg * 4 && (cpk.bi - f.bi) * B > 1.5;
  // het sterkste vlak telt het meest (vloer); twee even sterke muren winnen zo niet van vloer + plafond
  const score = (Math.max(f.bc, cpk.bc) + 0.5 * Math.min(f.bc, cpk.bc)) / vals.length;
  return { floor: at(f.bi), ceil: hasCeil ? at(cpk.bi) : hi, score, hasCeil };
}

/** Hoek (radialen, 0..90°) waarbij de muurpunten het scherpst op lijnen vallen. */
function dominantAngle(us: number[], vs: number[]): number {
  const step = Math.max(1, Math.floor(us.length / 40000));
  const U: number[] = [], V: number[] = [];
  for (let i = 0; i < us.length; i += step) { U.push(us[i]); V.push(vs[i]); }
  const B = 0.03;
  const score = (a: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    const hu = new Map<number, number>(), hv = new Map<number, number>();
    for (let i = 0; i < U.length; i++) {
      const u = Math.floor((U[i] * c + V[i] * s) / B), v = Math.floor((-U[i] * s + V[i] * c) / B);
      hu.set(u, (hu.get(u) ?? 0) + 1); hv.set(v, (hv.get(v) ?? 0) + 1);
    }
    let t = 0;
    for (const x of hu.values()) t += x * x;
    for (const x of hv.values()) t += x * x;
    return t;
  };
  let best = 0, bs = -1;
  for (let d = 0; d < 90; d += 1) { const sc = score((d * Math.PI) / 180); if (sc > bs) { bs = sc; best = d; } }
  let fine = best;
  for (let d = best - 1; d <= best + 1; d += 0.1) { const sc = score((d * Math.PI) / 180); if (sc > bs) { bs = sc; fine = d; } }
  return (fine * Math.PI) / 180;
}

/* ---------------------------- rasterbewerkingen ---------------------------- */

function dilate(g: Uint8Array, W: number, H: number, r: number): Uint8Array {
  // eerst horizontaal, dan verticaal (vierkant)
  const a = new Uint8Array(g.length), b = new Uint8Array(g.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x]) for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < W) a[y * W + xx] = 1; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x]) for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < H) b[yy * W + x] = 1; }
  return b;
}
const invert = (g: Uint8Array) => g.map((v) => (v ? 0 : 1));
const erode = (g: Uint8Array, W: number, H: number, r: number) => invert(dilate(invert(g), W, H, r));
const close = (g: Uint8Array, W: number, H: number, r: number) => erode(dilate(g, W, H, r), W, H, r);
const open = (g: Uint8Array, W: number, H: number, r: number) => dilate(erode(g, W, H, r), W, H, r);

function flood(g: Uint8Array, W: number, H: number, seeds: number[], val: number, mark: Int32Array, id: number): number {
  const stack = [...seeds];
  let n = 0;
  while (stack.length) {
    const k = stack.pop()!;
    if (mark[k] || g[k] !== val) continue;
    mark[k] = id; n++;
    const x = k % W, y = (k / W) | 0;
    if (x > 0) stack.push(k - 1);
    if (x < W - 1) stack.push(k + 1);
    if (y > 0) stack.push(k - W);
    if (y < H - 1) stack.push(k + W);
  }
  return n;
}

function largestComponent(g: Uint8Array, W: number, H: number): Uint8Array {
  const mark = new Int32Array(g.length);
  let id = 0, bestId = 0, bestN = 0;
  for (let k = 0; k < g.length; k++) {
    if (g[k] && !mark[k]) { const n = flood(g, W, H, [k], 1, mark, ++id); if (n > bestN) { bestN = n; bestId = id; } }
  }
  return Uint8Array.from(mark, (m) => (m === bestId && bestId ? 1 : 0));
}

function fillHoles(g: Uint8Array, W: number, H: number): Uint8Array {
  const mark = new Int32Array(g.length);
  const border: number[] = [];
  for (let x = 0; x < W; x++) border.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) border.push(y * W, y * W + W - 1);
  flood(g, W, H, border, 0, mark, 1);
  return Uint8Array.from(mark, (m) => (m ? 0 : 1));
}

/** Volgt de buitenrand van het vlak (rasterhoeken), met de klok mee in rastercoördinaten. */
function trace(g: Uint8Array, W: number, H: number): [number, number][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] === 1;
  // randstukken: van hoek naar hoek, met het vlak rechts (in rastercoördinaten)
  const next = new Map<string, [number, number][]>();
  const add = (a: [number, number], b: [number, number]) => { const k = `${a[0]},${a[1]}`; next.set(k, [...(next.get(k) ?? []), b]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) add([x, y], [x + 1, y]);
    if (!at(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
    if (!at(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
    if (!at(x - 1, y)) add([x, y + 1], [x, y]);
  }
  // beginpunt: bovenste-linkse hoek
  let start: [number, number] | null = null;
  for (let y = 0; y < H && !start; y++) for (let x = 0; x < W; x++) if (at(x, y)) { start = [x, y]; break; }
  if (!start) return [];
  const out: [number, number][] = [start];
  let cur = start, prevDir: [number, number] = [1, 0];
  for (let guard = 0; guard < W * H * 4; guard++) {
    const opts = next.get(`${cur[0]},${cur[1]}`) ?? [];
    if (!opts.length) break;
    // bij twee mogelijkheden (diagonale hoek): rechtsaf nemen houdt het vlak bij elkaar
    let pick = opts[0];
    if (opts.length > 1) {
      const right: [number, number] = [-prevDir[1], prevDir[0]];
      pick = opts.find((o) => o[0] - cur[0] === right[0] && o[1] - cur[1] === right[1]) ?? opts[0];
    }
    next.set(`${cur[0]},${cur[1]}`, opts.filter((o) => o !== pick));
    prevDir = [pick[0] - cur[0], pick[1] - cur[1]];
    cur = pick;
    if (cur[0] === start[0] && cur[1] === start[1]) break;
    out.push(cur);
  }
  return out;
}

type P = [number, number];
const horiz = (a: P, b: P) => Math.abs(a[1] - b[1]) < 1e-9;

/** Rechte stukken samenvoegen en trapjes korter dan minLen wegwerken. */
function simplify(poly: P[], minLen: number): P[] {
  const merge = (p: P[]) => {
    const out: P[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const coll = (horiz(a, b) && horiz(b, c)) || (!horiz(a, b) && !horiz(b, c));
      if (!coll) out.push(b);
    }
    return out;
  };
  let p = merge(poly);
  for (let guard = 0; guard < 1000 && p.length > 4; guard++) {
    // kortste stuk zoeken
    let si = -1, sl = minLen;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; const l = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); if (l < sl) { sl = l; si = i; } }
    if (si < 0) break;
    const n = p.length;
    const i0 = (si - 1 + n) % n, i1 = si, i2 = (si + 1) % n, i3 = (si + 2) % n;
    const a = p[i0], b = p[i1], c = p[i2], d = p[i3];
    const len = (x: P, y: P) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]);
    // de buren van het korte stuk op één lijn leggen (die van het langste buurstuk)
    const keepFirst = len(a, b) >= len(c, d);
    const isH = horiz(a, b);
    const q = p.map((x) => [...x] as P);
    // het kortere buurstuk schuift mee naar de lijn van het langere (beide uiteinden, zodat alles recht blijft)
    const k = isH ? 1 : 0;
    if (keepFirst) { q[i2][k] = b[k]; q[i3][k] = b[k]; } else { q[i0][k] = c[k]; q[i1][k] = c[k]; }
    p = merge(dedupe(merge(dedupe(q))));
  }
  return p;
}
function dedupe(p: P[]): P[] {
  const out: P[] = [];
  for (const x of p) { const l = out[out.length - 1]; if (!l || Math.abs(l[0] - x[0]) > 1e-9 || Math.abs(l[1] - x[1]) > 1e-9) out.push(x); }
  while (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) < 1e-9 && Math.abs(out[0][1] - out[out.length - 1][1]) < 1e-9) out.pop();
  return out;
}

/** Zet elke muur op de plek waar de muurpunten echt liggen (op de centimeter). */
function refine(poly: P[], U: number[], V: number[]): P[] {
  const n = poly.length;
  const coord: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const isH = horiz(a, b);
    const along = isH ? [Math.min(a[0], b[0]) + 0.1, Math.max(a[0], b[0]) - 0.1] : [Math.min(a[1], b[1]) + 0.1, Math.max(a[1], b[1]) - 0.1];
    const c0 = isH ? a[1] : a[0];
    const bins = new Map<number, number[]>();
    for (let k = 0; k < U.length; k++) {
      const al = isH ? U[k] : V[k], cr = isH ? V[k] : U[k];
      if (al < along[0] || al > along[1] || Math.abs(cr - c0) > 0.2) continue;
      const bk = Math.round(cr / 0.01);
      const arr = bins.get(bk); if (arr) arr.push(cr); else bins.set(bk, [cr]);
    }
    let best: number[] | null = null, bc = 0;
    for (const [bk, arr] of bins) {
      const near = (bins.get(bk - 1)?.length ?? 0) + arr.length + (bins.get(bk + 1)?.length ?? 0);
      if (near > bc) { bc = near; best = [...(bins.get(bk - 1) ?? []), ...arr, ...(bins.get(bk + 1) ?? [])]; }
    }
    coord.push(best && best.length >= 20 ? best.reduce((s, x) => s + x, 0) / best.length : c0);
  }
  // nieuwe hoekpunten: snijpunt van de vorige en de volgende muur
  return poly.map((_, i) => {
    const prev = (i - 1 + n) % n;
    const a = poly[prev], b = poly[i];
    const prevH = horiz(a, b);
    return prevH ? [coord[i], coord[prev]] as P : [coord[prev], coord[i]] as P;
  });
}
