// Echte 3D-omgeving: het huis van de klant en de buren, gebouwd uit de hoogtekaart en de gebouwen
// van het kadaster, met de echte luchtfoto op de daken en de grond. De keuzes van de klant
// (dakbedekking, goten) worden op het echte dak gelegd.
import * as THREE from 'three';
import type { Account, Customer } from '../store';
import { CATALOG } from '../data/catalog';
import { loadSite, RADIUS, STEP, inside, type Ring, type SiteData } from './site';

export interface PreparedSite { data: SiteData; photo: THREE.Texture; avg: THREE.Color }

const prepared = new Map<SiteData, Promise<PreparedSite>>();
/** Luchtfoto omzetten naar een textuur (één keer per werf). */
export function prepare(data: SiteData): Promise<PreparedSite> {
  let p = prepared.get(data);
  if (!p) {
    p = (async () => {
      const url = URL.createObjectURL(data.ortho);
      const photo = await new THREE.TextureLoader().loadAsync(url);
      photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 8;
      const c = document.createElement('canvas'); c.width = c.height = 1;
      const g = c.getContext('2d')!; g.drawImage(photo.image as HTMLImageElement, 0, 0, 1, 1);
      const [r, gg, b] = g.getImageData(0, 0, 1, 1).data;
      return { data, photo, avg: new THREE.Color().setRGB(r / 255, gg / 255, b / 255, THREE.SRGBColorSpace) };
    })();
    prepared.set(data, p);
  }
  return p;
}

/** Omgeving voor deze klant laden (null = geen adres of geen gegevens: dan het eenvoudige model). */
export async function siteFor(c: Customer): Promise<PreparedSite | null> {
  if (c.lat == null || c.lon == null) return null;
  const d = await loadSite(c.lat, c.lon, c.country);
  return d ? prepare(d) : null;
}

/* ---------- raster ---------- */
function sampler(a: Float32Array, n: number) {
  return (x: number, y: number) => {
    const fx = Math.max(0, Math.min(n - 1.001, (x + RADIUS) / STEP - 0.5));
    const fy = Math.max(0, Math.min(n - 1.001, (RADIUS - y) / STEP - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const k = j * n + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v;
  };
}
/* ---------- texturen ---------- */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Gevelsteen: 1 textuur = 2 x 2 m. */
function facadeTex(base: [number, number, number], seed: number) {
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#cfc8bb'; g.fillRect(0, 0, 256, 256);
    const rows = 30, bh = 256 / rows, bw = 256 / 9.5;
    for (let r = 0; r < rows; r++) for (let i = -1; i < 11; i++) {
      const x = i * bw + (r % 2 ? bw / 2 : 0);
      const [h, sat, l] = base;
      g.fillStyle = `hsl(${h + (rnd() - 0.5) * 8},${sat + (rnd() - 0.5) * 12}%,${l + (rnd() - 0.5) * 9}%)`;
      g.fillRect(x + 1, r * bh + 1, bw - 2, bh - 1.6);
    }
  });
}
const FACADES: [number, number, number][] = [[14, 42, 38], [18, 38, 44], [10, 35, 32], [32, 30, 62], [28, 18, 70], [20, 8, 78]];

/** Glas: weerspiegeling van de lucht bovenaan, donker onderaan. */
function glassTex() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#9fb3c4'); gr.addColorStop(0.45, '#4d6273'); gr.addColorStop(1, '#1f2a33');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function roofTex(color: string, slate: boolean) {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    const rows = 8, cols = slate ? 6 : 5, rh = 256 / rows, w = 256 / cols;
    for (let r = 0; r < rows; r++) {
      g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(0, r * rh + rh - 5, 256, 5);
      for (let i = 0; i < cols + 1; i++) {
        const x = i * w + (r % 2 ? w / 2 : 0);
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.09})`; g.fillRect(x, r * rh, w - 3, rh - 5);
        g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + w - 3, r * rh, 3, rh - 5);
        if (!slate) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + w * 0.15, r * rh, w * 0.22, rh - 5); }
      }
    }
  });
}

/** Dakmateriaal van de klant, met de schaduwen en details (dakramen, schouwen) van de luchtfoto erover. */
function newRoofMaterial(color: string, slate: boolean, photo: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map: roofTex(color, slate), roughness: slate ? 0.55 : 0.75, metalness: 0.02 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.photo = { value: photo };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 photoUv; varying vec2 vPhotoUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPhotoUv = photoUv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D photo; varying vec2 vPhotoUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 ph = texture2D(photo, vPhotoUv).rgb;
        float lum = dot(ph, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= mix(1.0, clamp(lum / 0.32, 0.45, 1.35), 0.45);`);
  };
  return m;
}

const TREES = false;

/* ---------- dakvorm uit de hoogtekaart ---------- */
function roofPlanes(ring: Ring, dsm: (x: number, y: number) => number, base: number): (x: number, y: number) => number {
  // Dak zoals een dakdekker het ziet: goten op één hoogte, één helling, nok en hoekkepers waar de vlakken
  // elkaar raken (schilddak). Randen waar het dak hoog tegen de muur komt, zijn topgevels (zadeldak) of
  // gemene muren met de buren. Helling en hoogtes komen uit de hoogtekaart.
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const pts: number[][] = [];
  for (let y = Math.min(...ys) + 0.25; y < Math.max(...ys); y += 0.5) for (let x = Math.min(...xs) + 0.25; x < Math.max(...xs); x += 0.5) {
    if (inside(ring, x, y) && distToEdge(ring, x, y) > 0.6) pts.push([x, y, dsm(x, y)]);
  }
  const q = (arr: number[], f: number) => { const o = arr.slice().sort((m, n) => m - n); return o[Math.min(o.length - 1, Math.max(0, Math.floor(o.length * f)))]; };
  if (pts.length < 8) { const z = pts.length ? q(pts.map((p) => p[2]), 0.5) : base + 6; return () => Math.max(base + 3, z); }
  const zs = pts.map((p) => p[2]), med = q(zs, 0.5);
  if (med - base < 1.8) return () => base + 6; // gebouw jonger dan de hoogtekaart: gewone hoogte aannemen
  const R = q(zs, 0.96);
  // hoogte vlak binnen de muur, langs elke rand
  const edges = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / (len || 1), ny = (b[0] - a[0]) / (len || 1); // binnenkant
    const prof: number[] = [];
    for (let t = 0.6; t < len - 0.6; t += 0.5) { const x = a[0] + ((b[0] - a[0]) * t) / len + nx * 0.8, y = a[1] + ((b[1] - a[1]) * t) / len + ny * 0.8; if (inside(ring, x, y)) prof.push(dsm(x, y)); }
    return { a, b, len, prof };
  });
  const allProf = edges.flatMap((e) => e.prof);
  const eave0 = allProf.length ? q(allProf, 0.15) : q(zs, 0.1);
  const flat = R - eave0 < 0.9;
  if (flat) return () => Math.max(base + 2.4, med);
  const gable = edges.map((e) => e.prof.length > 0 && Math.max(...e.prof) > eave0 + 0.7 * (R - eave0) && q(e.prof, 0.5) > eave0 + 0.35 * (R - eave0));
  let use = edges.filter((_e, i) => !gable[i] && edges[i].len > 0.3);
  if (use.length < 1) use = edges;
  const d = (x: number, y: number) => {
    let m = Infinity;
    for (const { a: [ax, ay], b: [bx, by] } of use) {
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      m = Math.min(m, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
    return m;
  };
  // z = goot + helling x afstand tot de goot; helling = mediaan over alle punten (schouwen en bomen tellen niet mee)
  const e = eave0;
  const P = pts.map(([x, y, z]) => [d(x, y), z]).filter(([u, z]) => u > 0.9 && z > e + 0.2 && z < R + 0.2);
  let s = P.length >= 6 ? q(P.map(([u, z]) => (z - e) / u), 0.5) : 0.8;
  s = Math.max(0.15, Math.min(1.7, s));
  // platte bovenkant (mansarde, breed gebouw) alleen als veel punten op die hoogte liggen; anders spitse nok
  const top = zs.filter((z) => z > R - 0.3).length / zs.length;
  const ridge = top > 0.2 ? Math.max(R, e + 0.5) : Math.max(...zs) + 0.2;
  return (x: number, y: number) => Math.max(base + 2.4, Math.min(e + s * d(x, y), ridge));
}
function distToEdge(r: Ring, x: number, y: number) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return d;
}

/* ---------- geometrie ---------- */
const area = (r: Ring) => r.reduce((a, [x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; return a + x * y2 - x2 * y; }, 0) / 2;
function clean(r: Ring): Ring {
  const o = r.slice(); if (o.length > 1 && o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]) o.pop();
  return area(o) < 0 ? o.reverse() : o; // tegen de klok in
}
/** Punten toevoegen waar de rand de rasterlijnen kruist, zodat dak en muren netjes aansluiten. */
function densify(r: Ring, C: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
    out.push([ax, ay]);
    const ts: number[] = [];
    for (const [a, b] of [[ax, bx], [ay, by]]) {
      if (Math.abs(b - a) < 1e-9) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let k = Math.floor(lo / C) + 1; k * C < hi; k++) ts.push((k * C - a) / (b - a));
    }
    ts.sort((p, q) => p - q);
    for (const t of ts) if (t > 1e-6 && t < 1 - 1e-6) out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  }
  return out;
}
/** Veelhoek knippen tot één rastervak (Sutherland-Hodgman). */
function clip(poly: Ring, x0: number, y0: number, x1: number, y1: number): Ring {
  let out = poly;
  const edges: [(p: [number, number]) => boolean, (a: [number, number], b: [number, number]) => [number, number]][] = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  for (const [ins, cut] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i];
      if (ins(b)) { if (!ins(a)) out.push(cut(a, b)); out.push(b); } else if (ins(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

class Buf {
  pos: number[] = []; uv: number[] = []; uv2: number[] = [];
  geo(withUv2 = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (withUv2) g.setAttribute('photoUv', new THREE.Float32BufferAttribute(this.uv2, 2));
    g.computeVertexNormals(); return g;
  }
}
const photoUv = (x: number, y: number): [number, number] => [(x + RADIUS) / (2 * RADIUS), (y + RADIUS) / (2 * RADIUS)];

export interface SiteModel { scene: THREE.Scene; target: THREE.Vector3; view: THREE.Vector3; size: number; found: boolean }

export function buildSite(account: Account, c: Customer, ps: PreparedSite, opts: { nieuw?: boolean } = {}): SiteModel {
  const { data, photo } = ps, n = data.n;
  const dsm = sampler(data.dsm, n), dtm = sampler(data.dtm, n);
  const h0 = dtm(0, 0);
  const scene = new THREE.Scene();
  const sky = new THREE.Color('#c7d6e4');
  scene.background = sky; scene.fog = new THREE.Fog(sky, 70, 170);
  scene.add(new THREE.HemisphereLight('#f4f7ff', '#5b5a4c', 1.5));
  const sun = new THREE.DirectionalLight('#fff3df', 1.6); sun.position.set(-30, 45, 40); scene.add(sun);

  // keuzes van de klant
  const pick = (group: string) => CATALOG[account.trade].find((x) => x.id === group)?.options.find((o) => o.id === c.wishes?.[group]);
  const cov = pick('bedekking'), goot = pick('goten');
  const showNew = opts.nieuw !== false && !!cov?.swatch;

  /* ----- grond: hoogtekaart met luchtfoto (bomen en hagen krijgen volume) ----- */
  const mask = new Uint8Array(n * n), owner = new Int16Array(n * n).fill(-1);
  const fps = data.footprints.map((f) => clean(f.rings[0]));
  fps.forEach((r, bi) => {
    const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) + RADIUS) / STEP) - 2), i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + RADIUS) / STEP) + 2);
    const j0 = Math.max(0, Math.floor((RADIUS - Math.max(...ys)) / STEP) - 2), j1 = Math.min(n - 1, Math.ceil((RADIUS - Math.min(...ys)) / STEP) + 2);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = -RADIUS + (i + 0.5) * STEP, y = RADIUS - (j + 0.5) * STEP;
      if (!inside(r, x, y)) continue;
      owner[j * n + i] = bi;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < n && jj < n) mask[jj * n + ii] = 1;
      }
    }
  });
  const ownerAt = (x: number, y: number) => {
    const i = Math.floor((x + RADIUS) / STEP), j = Math.floor((RADIUS - y) / STEP);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : owner[j * n + i];
  };
  {
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = -RADIUS + (i + 0.5) * STEP, y = RADIUS - (j + 0.5) * STEP;
      const g = data.dtm[k], s = data.dsm[k];
      const edge = Math.min(i, j, n - 1 - i, n - 1 - j) < 6; // rand plat, loopt over in de verte
      const h = mask[k] || edge || s - g < 0.6 || s - g > 25 || !TREES ? g : s;
      pos.set([x, h - h0, -y], k * 3); uv.set(photoUv(x, y), k * 2);
      if (i < n - 1 && j < n - 1) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: photo })));
    // verder dan de luchtfoto: rustig vlak in de gemiddelde kleur
    let edgeMin = Infinity; for (let t = -RADIUS; t <= RADIUS; t += 2) edgeMin = Math.min(edgeMin, dtm(t, RADIUS), dtm(t, -RADIUS), dtm(RADIUS, t), dtm(-RADIUS, t));
    const farY = edgeMin - h0 - 0.08, farMat = new THREE.MeshBasicMaterial({ color: ps.avg });
    const far = new THREE.Mesh(new THREE.RingGeometry(RADIUS * 1.6, 900, 64, 1), farMat);
    far.rotation.x = -Math.PI / 2; far.position.y = farY; scene.add(far);
    const Q = RADIUS * 1.62, frame = new THREE.Shape([new THREE.Vector2(-Q, -Q), new THREE.Vector2(Q, -Q), new THREE.Vector2(Q, Q), new THREE.Vector2(-Q, Q)]);
    frame.holes.push(new THREE.Path([new THREE.Vector2(-RADIUS, -RADIUS), new THREE.Vector2(-RADIUS, RADIUS), new THREE.Vector2(RADIUS, RADIUS), new THREE.Vector2(RADIUS, -RADIUS)]));
    const corner = new THREE.Mesh(new THREE.ShapeGeometry(frame), farMat);
    corner.rotation.x = -Math.PI / 2; corner.position.y = farY; scene.add(corner);
  }

  /* ----- gebouwen ----- */
  const C = 0.5;
  const roofs = new Buf(), newRoof = new Buf(), walls: Buf[] = FACADES.map(() => new Buf());
  const frames = [new Buf(), new Buf(), new Buf()], glassB = new Buf(), sillB = new Buf(), fascia = new Buf();
  const quad = (b: Buf, px: number, py: number, dx: number, dy: number, ox: number, oy: number, off: number, hw: number, y0: number, y1: number) => {
    const ax = px - dx * hw + ox * off, ay = py - dy * hw + oy * off, bx = px + dx * hw + ox * off, by = py + dy * hw + oy * off;
    b.pos.push(ax, y0, -ay, bx, y0, -by, bx, y1, -by, ax, y0, -ay, bx, y1, -by, ax, y1, -ay);
    b.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };
  let target = new THREE.Vector3(0, 4, 0), view: THREE.Vector3 | null = null, size = 14;
  const gutters: THREE.Vector3[][] = [];
  fps.forEach((ring0, bi) => {
    if (ring0.length < 3 || Math.abs(area(ring0)) < 4) return;
    if (ring0.some(([x, y]) => Math.abs(x) > RADIUS - 0.5 || Math.abs(y) > RADIUS - 0.5)) return; // buiten de luchtfoto
    const isT = bi === data.target;
    const ring = densify(ring0, C);
    const base = Math.min(...ring.map(([x, y]) => dtm(x, y))) - h0 - 0.15;
    // binnenwaartse richting per randpunt (ring tegen de klok in: links = binnen)
    const inward = ring.map((_p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      return [-dy, dx] as [number, number];
    });
    const xs = ring0.map((p) => p[0]), ys = ring0.map((p) => p[1]);
    const fit = roofPlanes(ring0, dsm, base + h0);
    const roofH = (x: number, y: number) => fit(x, y) - h0;
    const keyOf = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
    const edgeTop = new Map<string, number>();
    ring.forEach(([x, y]) => edgeTop.set(keyOf(x, y), roofH(x, y)));

    // muren
    const wb = walls[isT ? 0 : (Math.abs(Math.round(xs[0] * 7 + ys[0] * 13)) % FACADES.length)];
    let u = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      const ta = edgeTop.get(keyOf(ax, ay))!, tb = edgeTop.get(keyOf(bx, by))!, len = Math.hypot(bx - ax, by - ay);
      const u2 = u + len;
      const A = [ax, base, -ay], B = [bx, base, -by], At = [ax, ta, -ay], Bt = [bx, tb, -by];
      wb.pos.push(...A, ...B, ...Bt, ...A, ...Bt, ...At);
      wb.uv.push(u / 2, base / 2, u2 / 2, base / 2, u2 / 2, tb / 2, u / 2, base / 2, u2 / 2, tb / 2, u / 2, ta / 2);
      u = u2;
    }
    // dakrand (boeiboord) rondom, iets uitstekend, volgt de topgevels
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      const ta = edgeTop.get(keyOf(ax, ay))!, tb = edgeTop.get(keyOf(bx, by))!;
      const [nax, nay] = inward[i], o = 0.14;
      const nb = ownerAt((ax + bx) / 2 - nax * 0.8, (ay + by) / 2 - nay * 0.8); if (nb >= 0 && nb !== bi) continue;
      const A = [ax - nax * o, ta - 0.26, -(ay - nay * o)], B = [bx - nax * o, tb - 0.26, -(by - nay * o)];
      const At = [ax - nax * o, ta + 0.04, -(ay - nay * o)], Bt = [bx - nax * o, tb + 0.04, -(by - nay * o)];
      fascia.pos.push(...A, ...B, ...Bt, ...A, ...Bt, ...At); fascia.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    // ramen: niet in gemene muren met de buren
    const fb = isT ? frames[2] : frames[bi % 5 === 0 ? 1 : 0];
    for (let i = 0; i < ring0.length; i++) {
      const [ax, ay] = ring0[i], [bx, by] = ring0[(i + 1) % ring0.length];
      const len = Math.hypot(bx - ax, by - ay); if (len < 2.6) continue;
      const dx = (bx - ax) / len, dy = (by - ay) / len, ox = dy, oy = -dx; // buitenkant
      const mx = (ax + bx) / 2, my = (ay + by) / 2, nb = ownerAt(mx + ox * 0.8, my + oy * 0.8);
      if (nb >= 0 && nb !== bi) continue;
      const count = Math.floor((len - 0.8) / 2.6); if (count < 1) continue;
      const start = (len - count * 2.6) / 2 + 1.3;
      for (let k = 0; k < count; k++) {
        const t = start + k * 2.6, px = ax + dx * t, py = ay + dy * t;
        if (ownerAt(px + ox * 0.8, py + oy * 0.8) >= 0) continue;
        const wallTop = Math.min(roofH(px - dx * 0.7, py - dy * 0.7), roofH(px + dx * 0.7, py + dy * 0.7));
        const gb = dtm(px + ox * 0.5, py + oy * 0.5) - h0;
        for (let st = 0; st < 6; st++) {
          const y0 = gb + st * 2.9 + 0.95, y1 = y0 + 1.4; if (y1 + 0.35 > wallTop) break;
          quad(fb, px, py, dx, dy, ox, oy, 0.04, 0.64, y0 - 0.08, y1 + 0.08);
          quad(glassB, px, py, dx, dy, ox, oy, 0.07, 0.53, y0, y1);
          quad(sillB, px, py, dx, dy, ox, oy, 0.09, 0.7, y0 - 0.14, y0 - 0.08);
        }
      }
    }
    // dak: per rastervak geknipt en gevuld
    const rb = isT && showNew ? newRoof : roofs;
    const x0 = Math.floor(Math.min(...xs) / C) * C, y0 = Math.floor(Math.min(...ys) / C) * C;
    for (let cy = y0; cy < Math.max(...ys); cy += C) for (let cx = x0; cx < Math.max(...xs); cx += C) {
      const corners: [number, number][] = [[cx, cy], [cx + C, cy], [cx + C, cy + C], [cx, cy + C]];
      let piece: Ring;
      if (corners.every(([x, y]) => inside(ring0, x, y)) && !ring.some(([x, y]) => x > cx && x < cx + C && y > cy && y < cy + C)) piece = corners;
      else piece = clip(ring, cx, cy, cx + C, cy + C);
      if (piece.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(piece.map(([x, y]) => new THREE.Vector2(x, y)), []);
      for (const t of tris) {
        // pannen volgen de helling: u langs de dakgoot, v naar de nok (per driehoek, zodat de nok strak blijft)
        let dx = 0, dy = 0, stretch = 1, flat = true;
        if (rb === newRoof) {
          const mx = (piece[t[0]][0] + piece[t[1]][0] + piece[t[2]][0]) / 3, my = (piece[t[0]][1] + piece[t[1]][1] + piece[t[2]][1]) / 3;
          const e = 0.05, gx = (roofH(mx + e, my) - roofH(mx - e, my)) / (2 * e), gy = (roofH(mx, my + e) - roofH(mx, my - e)) / (2 * e);
          const gl = Math.hypot(gx, gy); flat = gl < 0.15;
          if (!flat) { dx = gx / gl; dy = gy / gl; stretch = Math.sqrt(1 + gl * gl); }
        }
        for (const k of t) {
          const [x, y] = piece[k], h = roofH(x, y);
          rb.pos.push(x, h, -y); rb.uv2.push(...photoUv(x, y));
          if (rb !== newRoof) rb.uv.push(...photoUv(x, y));
          else if (flat) rb.uv.push(x / 2.4, y / 2.4);
          else rb.uv.push((-dy * x + dx * y) / 2.4, ((dx * x + dy * y) * stretch) / 2.4);
        }
      }
    }
    if (isT) {
      const cxm = xs.reduce((a, b) => a + b, 0) / xs.length, cym = ys.reduce((a, b) => a + b, 0) / ys.length;
      const tops = ring.map(([x, y]) => edgeTop.get(keyOf(x, y))!);
      const hi = Math.max(...tops), lo = Math.min(...tops);
      size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 8);
      target = new THREE.Vector3(cxm, (base + hi) / 2, -cym);
      // camera aan de straatkant: het adrespunt ligt meestal aan de voorgevel
      let dx = -cxm, dy = -cym; const dl = Math.hypot(dx, dy);
      if (dl < 0.8) { dx = 0.6; dy = -0.8; } else { dx /= dl; dy /= dl; }
      const dist = size * 1.1 + 11;
      view = new THREE.Vector3(cxm + dx * dist + dy * dist * 0.45, hi + dist * 0.5, -(cym + dy * dist - dx * dist * 0.45));
      // goudlijn rond het huis van de klant
      const line = ring0.concat([ring0[0]]).map(([x, y]) => new THREE.Vector3(x, dtm(x, y) - h0 + 0.08, -y));
      scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: '#C9A86A' })));
      // dakgoten langs de laagste dakranden
      if (goot?.swatch && hi - lo > 1.2) {
        let run: THREE.Vector3[] = [];
        const flush = () => { if (run.length > 1 && run[0].distanceTo(run[run.length - 1]) > 1.5) gutters.push(run); run = []; };
        ring.forEach(([x, y], i) => {
          if (tops[i] < lo + 0.7) {
            const [nx, ny] = inward[i];
            run.push(new THREE.Vector3(x - nx * 0.12, tops[i] - 0.1, -(y - ny * 0.12)));
          } else flush();
        });
        flush();
      }
    }
  });
  const photoMat = new THREE.MeshBasicMaterial({ map: photo, side: THREE.DoubleSide });
  if (roofs.pos.length) {
    const g = roofs.geo(); g.setAttribute('uv', new THREE.Float32BufferAttribute(roofs.uv2, 2));
    scene.add(new THREE.Mesh(g, photoMat));
  }
  if (newRoof.pos.length) {
    const slate = /lei/i.test(cov?.label ?? '');
    scene.add(new THREE.Mesh(newRoof.geo(true), newRoofMaterial(cov!.swatch!, slate, photo)));
  }
  walls.forEach((w, i) => {
    if (!w.pos.length) return;
    scene.add(new THREE.Mesh(w.geo(), new THREE.MeshLambertMaterial({ map: facadeTex(FACADES[i], i + 1), side: THREE.DoubleSide })));
  });
  const frameCol = pick('kleur')?.swatch ?? '#ecebe6';
  [['#ecebe6', frames[0]], ['#34383c', frames[1]], [frameCol, frames[2]]].forEach(([col, b]) => {
    if ((b as Buf).pos.length) scene.add(new THREE.Mesh((b as Buf).geo(), new THREE.MeshLambertMaterial({ color: col as string, side: THREE.DoubleSide })));
  });
  if (glassB.pos.length) scene.add(new THREE.Mesh(glassB.geo(), new THREE.MeshStandardMaterial({ map: glassTex(), roughness: 0.15, metalness: 0.4, side: THREE.DoubleSide })));
  if (fascia.pos.length) scene.add(new THREE.Mesh(fascia.geo(), new THREE.MeshLambertMaterial({ color: '#3b3f44', side: THREE.DoubleSide })));
  if (sillB.pos.length) scene.add(new THREE.Mesh(sillB.geo(), new THREE.MeshLambertMaterial({ color: '#8e8a83', side: THREE.DoubleSide })));
  const gm = new THREE.MeshStandardMaterial({ color: goot?.swatch ?? '#8d949b', metalness: 0.55, roughness: 0.4 });
  for (const run of gutters) {
    const curve = new THREE.CatmullRomCurve3(run, false, 'catmullrom', 0);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(4, run.length * 2), 0.09, 8, false), gm));
  }

  return { scene, target, view: view ?? new THREE.Vector3(25, 30, 35), size, found: data.target >= 0 };
}
