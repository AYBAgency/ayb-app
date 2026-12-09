import { RADIUS, inside, type Ring, type SiteData } from './site';
import type { Covering, RoofFace } from './survey';

/**
 * Schets van het dak van bovenaf, uit de open overheidsdata (kadaster + hoogtekaart),
 * zodat er bij het meten al een plattegrond van het dak staat.
 *
 * Hoe: het grondplan wordt opgedeeld in rechthoekige dakdelen (een villa heeft er vaak meerdere).
 * Per deel kijken we in de hoogtekaart naar welke kant elk stukje dak afloopt (helling per vierkante meter).
 * Lopen de vlakken weg van één lijn, dan is dat de nok. Zo herkennen we zadeldak, schilddak,
 * lessenaarsdak en plat dak, en weten we hoe zeker dat is. De vakman bevestigt of draait de nok met één tik.
 * Het blijft een schatting (±0,5 m): de echte maten meet hij daarna met de laser.
 */

export type RoofKind = 'zadel' | 'schild' | 'lessenaar' | 'plat';
/** Keuze van de vakman per dakdeel: nok langs de lengteas (u) of dwars (v) van het gebouw, schilddak of plat. */
export type RidgeChoice = 'u' | 'v' | 'schild' | 'plat';
export interface RidgeAnswer { ok?: boolean; parts?: (RidgeChoice | null)[] }

export interface RoofPart {
  no: number; // 1, 2, ... (1 = grootste deel)
  rect: Ring; // hoeken van het deel (lokale meters oost, noord)
  kind: RoofKind;
  along: 'u' | 'v'; // nok langs de lengteas van het gebouw (u) of dwars (v)
  angle: number; // richting van de nok (radialen t.o.v. oost)
  ridge: [[number, number], [number, number]]; // nok als lijn (bij schilddak korter, bij lessenaar de hoge rand)
  len: number; // lengte van het dak langs de nok (m)
  span: number; // breedte dwars op de nok (m)
  mid: [number, number]; // midden van het dak
  slope: number;
  sure: boolean; // de hoogtekaart toont het duidelijk
  guess: RidgeChoice; // wat de app zelf denkt (voor "zoals voorgesteld")
  chosen: boolean; // door de vakman bevestigd of aangepast
  cells: number; // bruikbare hoogtepunten (hoe meer, hoe betrouwbaarder)
}

export interface RoofSketch {
  ring: Ring; // buitenkant van het gebouw, lokale meters (oost, noord)
  angle: number; // lengteas van het gebouw (radialen t.o.v. oost): zo ligt het huis horizontaal in de schets
  center: [number, number]; // midden van het grondplan
  long: number; // lengte van het grondplan langs `angle` (m)
  short: number; // breedte dwars daarop (m)
  slope: number; // helling van het grootste deel
  flat: boolean; // alle delen plat
  sure: boolean; // alle delen zeker
  parts: RoofPart[];
  faces: (Omit<RoofFace, 'id'> & { part?: number })[]; // voorstel van dakvlakken
}

/** Kleinste rechthoek rond de omtrek (draaiend over elke zijde). */
function box(ring: Ring) {
  let best = { area: Infinity, angle: 0, long: 0, short: 0, cx: 0, cy: 0 };
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    if (Math.hypot(bx - ax, by - ay) < 0.3) continue;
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

const pctl = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
const r1 = (v: number) => Math.round(v * 10) / 10;

type Rect = { u0: number; u1: number; v0: number; v1: number };

/** Grondplan opdelen in rechthoekige dakdelen: telkens de grootste rechthoek die nog vrij is. */
function split(ring: Ring, f: Frame): Rect[] {
  const G = 0.5, nu = Math.ceil(f.L / G), nv = Math.ceil(f.S / G);
  const cell = new Uint8Array(nu * nv);
  let total = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const [x, y] = f.xy(-f.L / 2 + (i + 0.5) * G, -f.S / 2 + (j + 0.5) * G);
    if (inside(ring, x, y)) { cell[j * nu + i] = 1; total++; }
  }
  const out: Rect[] = [];
  // bijna een rechthoek: één deel
  if (total * G * G > 0.86 * f.L * f.S) return [{ u0: -f.L / 2, u1: f.L / 2, v0: -f.S / 2, v1: f.S / 2 }];
  const hist = new Int32Array(nu);
  for (let round = 0; round < 6; round++) {
    // grootste rechthoek van vrije vakjes (histogram-methode)
    let best = { a: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
    hist.fill(0);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) hist[i] = cell[j * nu + i] === 1 ? hist[i] + 1 : 0;
      const st: number[] = [];
      for (let i = 0; i <= nu; i++) {
        const h = i < nu ? hist[i] : 0;
        while (st.length && hist[st[st.length - 1]] >= h) {
          const top = st.pop()!, hh = hist[top], left = st.length ? st[st.length - 1] + 1 : 0, a = hh * (i - left);
          if (a > best.a) best = { a, i0: left, i1: i, j0: j - hh + 1, j1: j + 1 };
        }
        st.push(i);
      }
    }
    const area = best.a * G * G;
    const main = out.length ? (out[0].u1 - out[0].u0) * (out[0].v1 - out[0].v0) : area;
    if (area < 12 || (out.length && area < 0.15 * main)) break;
    for (let j = best.j0; j < best.j1; j++) for (let i = best.i0; i < best.i1; i++) cell[j * nu + i] = 2;
    out.push({ u0: -f.L / 2 + best.i0 * G, u1: -f.L / 2 + best.i1 * G, v0: -f.S / 2 + best.j0 * G, v1: -f.S / 2 + best.j1 * G });
  }
  if (!out.length) return [{ u0: -f.L / 2, u1: f.L / 2, v0: -f.S / 2, v1: f.S / 2 }];
  // een deel dat bijna het hele grondplan is: één deel
  if (out.length > 1 && (out[0].u1 - out[0].u0) * (out[0].v1 - out[0].v0) > 0.8 * total * G * G) return [out[0]];
  return out;
}

interface Frame { a: number; c: number; s: number; cx: number; cy: number; L: number; S: number; xy: (u: number, v: number) => [number, number]; uv: (x: number, y: number) => [number, number] }
function frame(b: ReturnType<typeof box>): Frame {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return {
    a: b.angle, c, s, cx: b.cx, cy: b.cy, L: b.long, S: b.short,
    xy: (u, v) => [b.cx + u * c - v * s, b.cy + u * s + v * c],
    uv: (x, y) => [(x - b.cx) * c + (y - b.cy) * s, -(x - b.cx) * s + (y - b.cy) * c],
  };
}

/** Hellingen in de hoogtekaart: per punt het vlak door de 5×5 omliggende hoogtes (ruis en schoorstenen vallen weg). */
function slopes(d: SiteData, ring: Ring, f: Frame, r: Rect) {
  const n = d.n, cell = (2 * RADIUS) / n, K = 2;
  const H = (row: number, col: number) => d.dsm[row * n + col] - d.dtm[row * n + col];
  const pts: { u: number; v: number; gu: number; gv: number; t: number }[] = [];
  let flat = 0, good = 0, hsum = 0;
  const corners = f.xy(r.u0, r.v0).concat(f.xy(r.u1, r.v1), f.xy(r.u0, r.v1), f.xy(r.u1, r.v0));
  const xs = [corners[0], corners[2], corners[4], corners[6]], ys = [corners[1], corners[3], corners[5], corners[7]];
  const c0 = Math.max(K, Math.floor((Math.min(...xs) + RADIUS) / cell)), c1 = Math.min(n - 1 - K, Math.ceil((Math.max(...xs) + RADIUS) / cell));
  const w0 = Math.max(K, Math.floor((RADIUS - Math.max(...ys)) / cell)), w1 = Math.min(n - 1 - K, Math.ceil((RADIUS - Math.min(...ys)) / cell));
  const m = 0.8; // rand van het gebouw overslaan (muur en grond vermengen)
  const inRect = (u: number, v: number) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1;
  for (let row = w0; row <= w1; row++) for (let col = c0; col <= c1; col++) {
    const x = -RADIUS + (col + 0.5) * cell, y = RADIUS - (row + 0.5) * cell;
    const [u, v] = f.uv(x, y);
    if (!inRect(u, v) || !inside(ring, x, y)) continue;
    if (!inside(ring, x + m, y) || !inside(ring, x - m, y) || !inside(ring, x, y + m) || !inside(ring, x, y - m)) continue;
    let sx = 0, sy = 0, sh = 0, sxx = 0, cnt = 0; const win: number[] = [];
    for (let dy = -K; dy <= K; dy++) for (let dx = -K; dx <= K; dx++) {
      const h = H(row + dy, col + dx); win.push(h);
      sx += dx * h; sy += -dy * h; sh += h; sxx += dx * dx; cnt++;
    }
    if (!win.every(Number.isFinite)) continue;
    const gx = sx / (sxx * cell), gy = sy / (sxx * cell), mean = sh / cnt;
    let res = 0, k = 0;
    for (let dy = -K; dy <= K; dy++) for (let dx = -K; dx <= K; dx++) { const p = mean + gx * dx * cell + gy * -dy * cell; res += (win[k++] - p) ** 2; }
    if (Math.sqrt(res / cnt) > 0.22) continue; // geen vlak (rand, dakkapel, boom)
    const t = Math.hypot(gx, gy);
    good++; hsum += mean;
    if (t < 0.17) { flat++; continue; }
    if (t < 0.25 || t > 2.2) continue;
    pts.push({ u, v, gu: gx * f.c + gy * f.s, gv: -gx * f.s + gy * f.c, t });
  }
  return { pts, flat, good, high: good ? hsum / good : 0 };
}

function analyse(d: SiteData, ring: Ring, f: Frame, r: Rect, no: number, choice: RidgeChoice | null | undefined): { part: RoofPart; rest: Rect[] } {
  const { pts, good, high } = slopes(d, ring, f, r);
  const cosT = Math.cos((35 * Math.PI) / 180);
  const U = pts.filter((p) => Math.abs(p.gu) / p.t >= cosT); // loopt af langs de lengteas -> nok dwars
  const V = pts.filter((p) => Math.abs(p.gv) / p.t >= cosT); // loopt af dwars -> nok langs de lengteas
  const W = pts.length;
  let kind: RoofKind = 'zadel', along: 'u' | 'v' = r.u1 - r.u0 >= r.v1 - r.v0 ? 'u' : 'v', sure = false;
  if (good >= 6) {
    if (W < 8 || W < 0.2 * good) { kind = 'plat'; sure = good >= 15 && W < 0.12 * good; }
    else {
      const big = Math.max(U.length, V.length), small = Math.min(U.length, V.length);
      along = V.length >= U.length ? 'u' : 'v';
      const dom = along === 'u' ? V : U;
      const pos = dom.filter((p) => (along === 'u' ? p.gv : p.gu) > 0).length;
      const oneWay = Math.max(pos, dom.length - pos) / Math.max(1, dom.length);
      if (oneWay > 0.88 && dom.length >= 8) kind = 'lessenaar';
      else if (small >= 0.3 * big && small >= 5) kind = 'schild';
      sure = big >= 10 && big >= 0.5 * W && (kind === 'schild' ? true : big >= 2.5 * Math.max(1, small)) && W >= 0.4 * good;
    }
  }
  // geen hoogte boven de grond: nieuwbouw na de hoogtemeting (of geen data) -> niet zeker
  if (high < 2.2) sure = false;
  const guess: RidgeChoice = kind === 'plat' ? 'plat' : kind === 'schild' ? 'schild' : along;
  const chosen = !!choice;
  if (choice === 'plat') kind = 'plat';
  else if (choice === 'schild') { kind = 'schild'; }
  else if (choice === 'u' || choice === 'v') { if (choice !== along || kind === 'plat' || kind === 'schild') kind = 'zadel'; along = choice; }
  if (chosen) sure = true;
  // helling uit de vlakken die bij de nok horen
  const dom = along === 'u' ? V : U;
  const tans = dom.map((p) => p.t);
  const slope = kind === 'plat' ? 0 : Math.round(Math.max(15, Math.min(60, (Math.atan(tans.length >= 5 ? pctl(tans, 0.5) : 0.7) * 180) / Math.PI)));
  // waar ligt het dak dwars op de nok (bij een rijhuis met platte aanbouw achteraan is dat enkel het voorhuis)
  const across = (p: { u: number; v: number }) => (along === 'u' ? p.v : p.u);
  let lo = along === 'u' ? r.v0 : r.u0, hi = along === 'u' ? r.v1 : r.u1;
  if (kind !== 'plat' && dom.length >= 10 && !chosen) {
    const a = dom.map(across);
    lo = Math.max(lo, pctl(a, 0.03) - 0.8); hi = Math.min(hi, pctl(a, 0.97) + 0.8);
    if (hi - lo < 3) { lo = along === 'u' ? r.v0 : r.u0; hi = along === 'u' ? r.v1 : r.u1; }
  }
  const a0 = along === 'u' ? r.u0 : r.v0, a1 = along === 'u' ? r.u1 : r.v1;
  const len = a1 - a0, span = hi - lo;
  const midA = (a0 + a1) / 2;
  let midX = (lo + hi) / 2;
  if (kind === 'lessenaar') { // hoge rand: de kant waar de hellingen naartoe wijzen
    const up = dom.reduce((s, p) => s + (along === 'u' ? p.gv : p.gu), 0) > 0;
    midX = up ? hi : lo;
  }
  const toXY = (aa: number, xx: number) => (along === 'u' ? f.xy(aa, xx) : f.xy(xx, aa));
  const inset = kind === 'schild' ? Math.min(span / 2, len / 2) : 0;
  const ridge: [[number, number], [number, number]] = [toXY(a0 + inset, midX), toXY(a1 - inset, midX)];
  const mid = toXY(midA, (lo + hi) / 2);
  const rect: Ring = along === 'u'
    ? [f.xy(r.u0, lo), f.xy(r.u1, lo), f.xy(r.u1, hi), f.xy(r.u0, hi)]
    : [f.xy(lo, r.v0), f.xy(hi, r.v0), f.xy(hi, r.v1), f.xy(lo, r.v1)];
  // wat naast het hellende dak overblijft (bv. platte aanbouw achter een rijhuis) wordt een eigen deel
  const rest: Rect[] = [];
  const full0 = along === 'u' ? r.v0 : r.u0, full1 = along === 'u' ? r.v1 : r.u1;
  for (const [x0, x1] of [[full0, lo], [hi, full1]] as const) {
    if ((x1 - x0) * len < 8 || x1 - x0 < 2) continue;
    rest.push(along === 'u' ? { u0: r.u0, u1: r.u1, v0: x0, v1: x1 } : { u0: x0, u1: x1, v0: r.v0, v1: r.v1 });
  }
  return { part: { no, rect, kind, along, angle: f.a + (along === 'v' ? Math.PI / 2 : 0), ridge, len, span, mid, slope, sure, guess, chosen, cells: good }, rest };
}

/** Dakvlakken van één deel, met een plek op de foto voor het nummer. Voorkant = de kant naar het adrespunt (straat). */
function partFaces(p: RoofPart, covering: Covering, multi: boolean): RoofSketch['faces'] {
  const cs = Math.cos((p.slope * Math.PI) / 180) || 1;
  const pr = (s: string) => ({ part: multi ? p.no : undefined, name: s });
  const [mx, my] = p.mid, nx = -Math.sin(p.angle), ny = Math.cos(p.angle), q = p.span / 4;
  if (p.kind === 'plat') return [{ ...pr('Plat dak'), width: r1(p.len), length: r1(p.span), slope: 0, covering: 'plat', spot: [r1(mx), r1(my)] }];
  if (p.kind === 'lessenaar') return [{ ...pr('Dakvlak'), width: r1(p.len), length: r1(p.span / cs), slope: p.slope, covering, spot: [r1(mx), r1(my)] }];
  const sA: [number, number] = [r1(mx + nx * q), r1(my + ny * q)], sB: [number, number] = [r1(mx - nx * q), r1(my - ny * q)];
  const [front, back] = Math.hypot(...sA) <= Math.hypot(...sB) ? [sA, sB] : [sB, sA];
  const slant = r1(p.span / 2 / cs);
  if (p.kind === 'schild') {
    const ridgeLen = Math.max(0, p.len - p.span);
    const ex = Math.cos(p.angle), ey = Math.sin(p.angle), e = p.len / 2 - Math.min(p.len, p.span) / 6;
    return [
      { ...pr('Dakvlak voorkant'), width: r1((p.len + ridgeLen) / 2), length: slant, slope: p.slope, covering, spot: front },
      { ...pr('Dakvlak achterkant'), width: r1((p.len + ridgeLen) / 2), length: slant, slope: p.slope, covering, spot: back },
      { ...pr('Dakvlak zijkant links'), width: r1(p.span / 2), length: slant, slope: p.slope, covering, spot: [r1(mx - ex * e), r1(my - ey * e)] },
      { ...pr('Dakvlak zijkant rechts'), width: r1(p.span / 2), length: slant, slope: p.slope, covering, spot: [r1(mx + ex * e), r1(my + ey * e)] },
    ];
  }
  return [
    { ...pr('Dakvlak voorkant'), width: r1(p.len), length: slant, slope: p.slope, covering, spot: front },
    { ...pr('Dakvlak achterkant'), width: r1(p.len), length: slant, slope: p.slope, covering, spot: back },
  ];
}

export function roofSketch(d: SiteData, covering: Covering = 'pannen', answer?: RidgeAnswer | null): RoofSketch | null {
  if (d.target < 0) return null;
  const ring = d.footprints[d.target]?.rings[0];
  if (!ring || ring.length < 3) return null;
  const b = box(ring);
  if (b.long < 2 || b.short < 2) return null;
  const f = frame(b);
  const rects = split(ring, f);
  const parts: RoofPart[] = [], extra: Rect[] = [], rs: Rect[] = [];
  rects.forEach((r) => { const a = analyse(d, ring, f, r, parts.length + 1, answer?.parts?.[parts.length]); parts.push(a.part); rs.push(r); extra.push(...a.rest); });
  for (const r of extra) { if (parts.length >= 8) break; parts.push(analyse(d, ring, f, r, parts.length + 1, answer?.parts?.[parts.length]).part); rs.push(r); }
  // een klein deel zonder duidelijke hoogtes dat in het verlengde van een zeker zadeldak ligt: die nok loopt door
  parts.forEach((p, i) => {
    const r = rs[i];
    if (p.sure || p.chosen || p.cells >= 25) return;
    const nb = parts.find((q, j) => {
      if (j === i || !q.sure || q.kind === 'plat' || q.len * q.span < p.len * p.span) return false;
      const o = rs[j], ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
      return q.along === 'u'
        ? (Math.abs(o.u1 - r.u0) < 0.6 || Math.abs(r.u1 - o.u0) < 0.6) && ov(o.v0, o.v1, r.v0, r.v1) > 1.5
        : (Math.abs(o.v1 - r.v0) < 0.6 || Math.abs(r.v1 - o.v0) < 0.6) && ov(o.u0, o.u1, r.u0, r.u1) > 1.5;
    });
    if (!nb) return;
    const np = analyse(d, ring, f, r, p.no, nb.along).part;
    parts[i] = { ...np, kind: nb.kind === 'lessenaar' ? 'lessenaar' : 'zadel', slope: nb.slope, guess: nb.along, chosen: false, sure: false };
  });
  const multi = parts.length > 1;
  const faces = parts.flatMap((p) => partFaces(p, covering, multi));
  const main = parts[0];
  return {
    ring, angle: b.angle, center: [b.cx, b.cy], long: b.long, short: b.short,
    slope: main.slope, flat: parts.every((p) => p.kind === 'plat'), sure: parts.every((p) => p.sure), parts, faces,
  };
}

/** Keuze van de vakman bewaren: alle delen vastleggen zoals ze nu staan, één deel aangepast. */
export function answerWith(sk: RoofSketch, prev: RidgeAnswer | undefined, part: number | null, choice: RidgeChoice | null, ok = false): RidgeAnswer {
  const parts = sk.parts.map((_p, i) => (i === part ? choice : prev?.parts?.[i] ?? null));
  return { ok: ok || !!prev?.ok, parts };
}
