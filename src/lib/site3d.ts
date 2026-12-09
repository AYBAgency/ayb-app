// Echte 3D-omgeving: het huis van de klant en de buren, gebouwd uit de hoogtekaart en de gebouwen
// van het kadaster, met de echte luchtfoto op de grond en de echte dakkleuren. De keuzes van de klant
// (dakbedekking, goten, raamkleur) worden op het echte huis gelegd, zonder dat het beeld opnieuw begint.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import brickRood from '../assets/tex/baksteen-rood.jpg';
import brickBruin from '../assets/tex/baksteen-bruin.jpg';
import brickGeel from '../assets/tex/baksteen-geel.jpg';
import brickRelief from '../assets/tex/baksteen-relief.jpg';
import grassJpg from '../assets/tex/gras.jpg';
import type { Account, Customer } from '../store';
import { CATALOG } from '../data/catalog';
import { loadSite, RADIUS, STEP, inside, type Ring, type SiteData } from './site';
import type { RoofSketch } from './roofSketch';

export interface PreparedSite { data: SiteData; photo: THREE.Texture; avg: THREE.Color; px: (x: number, y: number) => [number, number, number]; looks: Looks }

/** Echte foto-texturen (baksteen, gras) en een foto van de lucht (HDRI, Poly Haven, CC0) voor licht en weerspiegeling. */
export interface Looks { bricks: THREE.Texture[]; brickBump: THREE.Texture; grass: THREE.Texture; hdr: THREE.DataTexture | null }
let looksP: Promise<Looks> | null = null;
function loadLooks(): Promise<Looks> {
  return (looksP ??= (async () => {
    const tl = new THREE.TextureLoader();
    const tex = async (url: string, srgb = true) => {
      const t = await tl.loadAsync(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const [r, b, g, bump, grass] = await Promise.all([tex(brickRood), tex(brickBruin), tex(brickGeel), tex(brickRelief, false), tex(grassJpg)]);
    let hdr: THREE.DataTexture | null = null;
    try {
      const url = (await import('@pmndrs/assets/hdri/park.exr.js')).default as string;
      hdr = await new EXRLoader().loadAsync(url); hdr.mapping = THREE.EquirectangularReflectionMapping;
    } catch { hdr = null; }
    return { bricks: [r, b, g], brickBump: bump, grass, hdr };
  })());
}

const prepared = new Map<SiteData, Promise<PreparedSite>>();
/** Luchtfoto omzetten naar een textuur (één keer per werf). */
export function prepare(data: SiteData): Promise<PreparedSite> {
  let p = prepared.get(data);
  if (!p) {
    p = (async () => {
      const url = URL.createObjectURL(data.ortho);
      const photo = await new THREE.TextureLoader().loadAsync(url);
      photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 16;
      const img = photo.image as HTMLImageElement, W = 256;
      const c = document.createElement('canvas'); c.width = c.height = W;
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, W, W);
      const d = g.getImageData(0, 0, W, W).data;
      let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      const k = d.length / 4;
      // kleur van de luchtfoto op een plek (lokale meters), 0..1
      const px = (x: number, y: number): [number, number, number] => {
        const i = Math.max(0, Math.min(W - 1, Math.floor(((x + RADIUS) / (2 * RADIUS)) * W)));
        const j = Math.max(0, Math.min(W - 1, Math.floor(((RADIUS - y) / (2 * RADIUS)) * W)));
        const o = (j * W + i) * 4; return [d[o] / 255, d[o + 1] / 255, d[o + 2] / 255];
      };
      const looks = await loadLooks();
      return { data, photo, px, looks, avg: new THREE.Color().setRGB(r / k / 255, gg / k / 255, b / k / 255, THREE.SRGBColorSpace) };
    })();
    prepared.set(data, p);
  }
  return p;
}

/** Omgeving voor deze klant laden (null = geen adres of geen gegevens: dan het eenvoudige model). */
export async function siteFor(c: Customer): Promise<PreparedSite | null> {
  if (c.lat == null || c.lon == null) return null;
  const d = await loadSite(c.lat, c.lon, c.country, c.postcode);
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

/* ---------- texturen (één keer gemaakt, gedeeld) ---------- */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function rng(seed: number) { let s = (seed * 9301 + 49297) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }

const FACADES: [number, number, number][] = [[14, 46, 36], [18, 40, 43], [9, 38, 30], [24, 30, 50], [20, 24, 58], [12, 30, 40]];

/** Dakpatroon in neutraal grijs (kleur komt uit de luchtfoto of de keuze van de klant). 1 textuur = 1,2 x 1,2 m. */
const roofCache = new Map<string, { map: THREE.Texture; bump: THREE.Texture }>();
function roofPattern(kind: 'pan' | 'lei') {
  const hit = roofCache.get(kind); if (hit) return hit;
  const S = 256, rows = kind === 'pan' ? 4 : 6, cols = kind === 'pan' ? 4 : 5, rh = S / rows, w = S / cols; const r = rng(kind === 'pan' ? 3 : 5);
  const draw = (g: CanvasRenderingContext2D, bump: boolean) => {
    g.fillStyle = bump ? '#808080' : '#d9d9d9'; g.fillRect(0, 0, S, S);
    for (let row = 0; row < rows; row++) for (let i = -1; i <= cols; i++) {
      const x = i * w + (kind === 'lei' && row % 2 ? w / 2 : 0), y = row * rh, q = r();
      if (kind === 'pan') {
        // golvende pan: licht op de bol, donker in de holte
        const gr = g.createLinearGradient(x, 0, x + w, 0);
        const lo = bump ? '#505050' : `rgb(${150 + q * 30},${150 + q * 30},${150 + q * 30})`, hi = bump ? '#f0f0f0' : `rgb(${235 + q * 20},${235 + q * 20},${235 + q * 20})`;
        gr.addColorStop(0, lo); gr.addColorStop(0.35, hi); gr.addColorStop(0.7, lo); gr.addColorStop(1, lo);
        g.fillStyle = gr; g.fillRect(x, y, w, rh);
        g.fillStyle = bump ? '#202020' : 'rgba(0,0,0,.35)'; g.fillRect(x, y + rh - 4, w, 4); // schaduwrand onder de pan erboven
      } else {
        const v = bump ? 200 : 190 + q * 50; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 1, y, w - 2, rh - 3);
        g.fillStyle = bump ? '#303030' : 'rgba(0,0,0,.4)'; g.fillRect(x, y + rh - 3, w, 3); g.fillRect(x + w - 1.5, y, 1.5, rh);
      }
    }
  };
  const out = { map: canvasTex(S, S, (g) => draw(g, false)), bump: canvasTex(S, S, (g) => draw(g, true), false) };
  roofCache.set(kind, out); return out;
}

/** Zon en lucht (zelfde zon als de schaduwen op de luchtfoto: zuidwest, ±46°). */
export const SKY = { sun: new THREE.Vector3(-28, 46, 34), fog: '#d9e2ea', bg: 0.5, env: 0.6, hdr: 0.28, hemi: 0.5, sunI: 2.9 };
const hdrCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
function hdrEnv(r: THREE.WebGLRenderer, hdr: THREE.DataTexture) {
  const hit = hdrCache.get(r); if (hit) return hit;
  const pm = new THREE.PMREMGenerator(r); const t = pm.fromEquirectangular(hdr).texture; pm.dispose();
  hdrCache.set(r, t); return t;
}
const skyCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
function skyEnv(r: THREE.WebGLRenderer) {
  const hit = skyCache.get(r); if (hit) return hit;
  const sky = new Sky(); sky.scale.setScalar(900);
  const u = sky.material.uniforms;
  u.turbidity.value = 2.4; u.rayleigh.value = 2.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(SKY.sun).normalize();
  const sc = new THREE.Scene(); sc.add(sky);
  // grond onder de horizon (anders weerspiegelen ramen een zwarte grond)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.25, 0.2) }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -5; sc.add(ground);
  const pm = new THREE.PMREMGenerator(r); const tex = pm.fromScene(sc, 0, 0.1, 2000).texture; pm.dispose();
  skyCache.set(r, tex); return tex;
}

/** Lucht: zachte blauwe gradiënt met wat nevel aan de horizon; ook gebruikt voor weerspiegelingen. */
let skyTex: THREE.Texture | null = null;
function sky() {
  if (skyTex) return skyTex;
  skyTex = canvasTex(64, 512, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, '#5f8fc4'); gr.addColorStop(0.32, '#9dbfe0'); gr.addColorStop(0.49, '#dfe8ef'); gr.addColorStop(0.52, '#c9cfc9'); gr.addColorStop(1, '#6d725f');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
  });
  skyTex.mapping = THREE.EquirectangularReflectionMapping; skyTex.wrapS = THREE.ClampToEdgeWrapping;
  return skyTex;
}

/** Bladeren: een tak vol blaadjes (doorzichtig ertussen) voor de bomen, en een dicht bladerdek voor hagen. */
let leafCache: { card: THREE.Texture; hedge: THREE.Texture; hedgeBump: THREE.Texture; bark: THREE.Texture } | null = null;
function leafTex() {
  if (leafCache) return leafCache;
  const leaf = (g: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, l: number, bump: boolean) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = bump ? `rgb(${l * 2.4},${l * 2.4},${l * 2.4})` : `hsl(${88 + (l % 7) * 3},${38 + (l % 5) * 4}%,${l}%)`;
    g.beginPath(); g.ellipse(0, 0, len, len * 0.42, 0, 0, Math.PI * 2); g.fill();
    if (!bump) { g.strokeStyle = 'rgba(20,35,10,.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-len, 0); g.lineTo(len, 0); g.stroke(); }
    g.restore();
  };
  const r = rng(17);
  const card = canvasTex(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    // twijgjes
    g.strokeStyle = 'rgba(80,65,45,.8)'; g.lineWidth = 1.5;
    for (let k = 0; k < 2; k++) { g.beginPath(); g.moveTo(128, 250); g.quadraticCurveTo(128 + (r() - 0.5) * 120, 150, 40 + r() * 176, 20 + r() * 120); g.stroke(); }
    for (let k = 0; k < 150; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 108;
      const x = 128 + Math.cos(a) * d, y = 122 + Math.sin(a) * d * 0.95;
      leaf(g, x, y, 9 + r() * 8, r() * Math.PI, 36 + Math.floor(r() * 24), false);
    }
  });
  card.wrapS = card.wrapT = THREE.ClampToEdgeWrapping;
  const dense = (bump: boolean) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = bump ? '#202020' : '#2c3f1c'; g.fillRect(0, 0, 256, 256);
    const rr = rng(23);
    for (let k = 0; k < 1400; k++) {
      const x = rr() * 256, y = rr() * 256, len = 4 + rr() * 5, ang = rr() * Math.PI, l = 22 + Math.floor(rr() * 26);
      for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) leaf(g, x + ox, y + oy, len, ang, l, bump);
    }
  };
  const hedge = canvasTex(256, 256, dense(false)), hedgeBump = canvasTex(256, 256, dense(true), false);
  const bark = canvasTex(64, 256, (g) => {
    g.fillStyle = '#4b3d31'; g.fillRect(0, 0, 64, 256);
    for (let k = 0; k < 90; k++) { const v = 40 + r() * 50; g.fillStyle = `rgba(${v},${v * 0.85},${v * 0.7},.5)`; g.fillRect(r() * 64, r() * 256, 1 + r() * 3, 10 + r() * 50); }
  });
  leafCache = { card, hedge, hedgeBump, bark }; return leafCache;
}

/** Detailtextuur voor de grond: r = grassprietjes, g = korrel, b = grove vlekken. */
let groundTex: THREE.Texture | null = null;
function groundDetail() {
  if (groundTex) return groundTex;
  const r = rng(41), S = 256;
  groundTex = canvasTex(S, S, (g) => {
    const img = g.createImageData(S, S), d = img.data;
    for (let i = 0; i < S * S; i++) { d[i * 4] = 128; d[i * 4 + 1] = 100 + r() * 60; d[i * 4 + 2] = 128; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    // sprietjes
    for (let k = 0; k < 5000; k++) {
      const x = r() * S, y = r() * S, l = 3 + r() * 6, a = -Math.PI / 2 + (r() - 0.5) * 1.2, v = Math.floor(60 + r() * 150);
      g.strokeStyle = `rgba(${v},128,128,.9)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    for (let k = 0; k < 40; k++) { const v = Math.floor(90 + r() * 80); g.fillStyle = `rgba(128,128,${v},.25)`; g.beginPath(); g.arc(r() * S, r() * S, 10 + r() * 30, 0, 7); g.fill(); }
  }, false);
  return groundTex;
}

const SUMMER = ['#7a9a45', '#6d8f3c', '#86a24e', '#7d9846', '#68873a', '#8fa957'];
/** Bomen met stam, takken en een kruin uit honderden bladtakjes, met licht van buiten naar binnen. */
function buildTrees(scene: THREE.Scene, trees: [number, number, number, number][]) {
  if (!trees.length) return;
  const lt = leafTex(), r = rng(31);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const wood: THREE.BufferGeometry[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), nrm = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const [x, y, h, g0] of trees) {
    const cr = Math.min(4.6, Math.max(1.5, h * 0.34)), cyv = g0 + h - cr * 0.95, ryv = cr * 0.88;
    const base = new THREE.Color(SUMMER[Math.floor(r() * SUMMER.length)]).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.04);
    // stam en takken
    const tr = 0.1 + h * 0.014;
    const trunk = new THREE.CylinderGeometry(tr * 0.6, tr, cyv - g0 + cr * 0.2, 8, 1, true); trunk.translate(x, g0 + (cyv - g0 + cr * 0.2) / 2, -y); wood.push(trunk);
    for (let k = 0; k < 5; k++) {
      const a = r() * Math.PI * 2, len = cr * (0.55 + r() * 0.3), y0 = cyv - cr * (0.35 - r() * 0.3);
      const dir = new THREE.Vector3(Math.cos(a), 0.7 + r() * 0.5, Math.sin(a)).normalize();
      const br = new THREE.CylinderGeometry(tr * 0.22, tr * 0.45, len, 5, 1, true); br.translate(0, len / 2, 0);
      br.applyQuaternion(q.setFromUnitVectors(up, dir)); br.translate(x, y0, -y); wood.push(br);
    }
    // kruin uit 5 à 8 bolle bladmassa's (zoals een echte boom), bladtakjes vooral aan de buitenkant
    const nCl = 5 + Math.floor(r() * 4);
    const cls = Array.from({ length: nCl }, (_v, k) => {
      const a = (k / nCl) * Math.PI * 2 + r() * 0.8, rr = k === 0 ? 0 : cr * (0.35 + r() * 0.3), up = k === 0 ? 0.35 : (r() - 0.45) * 0.8;
      return [Math.cos(a) * rr, up * ryv, Math.sin(a) * rr, cr * (0.5 + r() * 0.22)] as const;
    });
    const count = Math.round(cr * cr * 22);
    for (let k = 0; k < count; k++) {
      const [ox, oy, oz, cR] = cls[Math.floor(r() * nCl)];
      const u = r() * 2 - 1, th = r() * Math.PI * 2, rad = 0.45 + 0.55 * Math.pow(r(), 0.5), s2 = Math.sqrt(1 - u * u);
      const lx = Math.cos(th) * s2 * rad, ly = u * rad * 0.85, lz = Math.sin(th) * s2 * rad;
      const px = x + ox + lx * cR, py = cyv + oy + ly * cR, pz = -y + oz + lz * cR;
      const dx = (px - x) / cr, dyv = (py - cyv) / ryv, dz = (pz + y) / cr;
      const size = 0.7 + r() * 0.55;
      e.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI); q.setFromEuler(e);
      nrm.set(lx + dx * 0.6, ly + dyv * 0.6 + 0.3, lz + dz * 0.6).normalize();
      // licht: buiten en boven lichter, binnen en onder donkerder (eigen schaduw in de kruin)
      const outer = Math.min(1, Math.hypot(dx, dyv, dz));
      const sh = 0.38 + 0.55 * rad * outer * (0.7 + 0.3 * (dyv + 1) / 2) + (r() - 0.5) * 0.12;
      const c = base.clone().offsetHSL((r() - 0.5) * 0.025, (r() - 0.5) * 0.05, (r() - 0.5) * 0.06);
      const o = pos.length / 3;
      for (const [cx, cy2, tu, tv] of [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]]) {
        v.set(cx * size, cy2 * size, 0).applyQuaternion(q);
        pos.push(px + v.x, py + v.y, pz + v.z); nor.push(nrm.x, nrm.y, nrm.z); uv.push(tu, tv); col.push(c.r * sh, c.g * sh, c.b * sh);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const leaves = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: lt.card, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, envMapIntensity: 0.2 }));
  leaves.castShadow = true; leaves.receiveShadow = true; leaves.userData.noAO = true;
  // stammen samenvoegen
  const wp: number[] = [], wu: number[] = [];
  for (const w of wood) { const nw = w.toNonIndexed(); wp.push(...(nw.getAttribute('position').array as Float32Array)); wu.push(...(nw.getAttribute('uv').array as Float32Array)); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2)); wg.computeVertexNormals();
  const trunks = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map: lt.bark, roughness: 1, envMapIntensity: 0.3 }));
  trunks.castShadow = true; trunks.receiveShadow = true;
  scene.add(leaves, trunks);
}

/** Dakmateriaal: patroon x kleur (per hoekpunt of vast) x details en schaduwen van de luchtfoto. */
function roofMaterial(kind: 'pan' | 'lei', photo: THREE.Texture, color?: string) {
  const pat = roofPattern(kind);
  const m = new THREE.MeshStandardMaterial({ map: pat.map, bumpMap: pat.bump, bumpScale: 1.2, roughness: kind === 'lei' ? 0.55 : 0.8, metalness: 0, envMapIntensity: 0.5,
    color: color ?? '#ffffff', vertexColors: !color, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.photo = { value: photo };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 photoUv; attribute float tintLum; varying vec2 vPhotoUv; varying float vTintLum;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPhotoUv = photoUv; vTintLum = tintLum;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D photo; varying vec2 vPhotoUv; varying float vTintLum;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 ph = texture2D(photo, vPhotoUv).rgb;
        float lum = dot(ph, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= mix(1.0, clamp(lum / max(vTintLum, 0.05), 0.5, 1.4), 0.5);`);
  };
  m.customProgramCacheKey = () => 'roof-photo';
  return m;
}

/* ---------- dakvorm uit de hoogtekaart ---------- */
function roofPlanes(ring: Ring, dsm: (x: number, y: number) => number, base: number): ((x: number, y: number) => number) & { exact?: Exact } {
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
  const fn = (x: number, y: number) => Math.max(base + 2.4, Math.min(e + s * d(x, y), ridge));
  return Object.assign(fn, { exact: { edges: use.map(({ a, b }) => [a, b] as [[number, number], [number, number]]), e, s, ridge, floor: base + 2.4 } });
}
type Exact = { edges: [[number, number], [number, number]][]; e: number; s: number; ridge: number; floor: number };
const isConvex = (r: Ring) => {
  let sign = 0;
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], [cx, cy] = r[(i + 2) % r.length];
    const cr = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cr) < 0.05) continue;
    if (sign && Math.sign(cr) !== sign) return false; sign = Math.sign(cr);
  }
  return true;
};
/** Halfvlak a*x + b*y + c <= 0 uit een veelhoek knippen. */
function cutHalf(poly: Ring, a: number, b: number, c: number): Ring {
  const out: Ring = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c, fq = a * q[0] + b * q[1] + c;
    if (fp <= 0) out.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
/** Dakvlakken als veelhoeken: elk vlak hoort bij één gootrand, plus een platte strook als de nok afgeplat is. */
function roofFaces(ring: Ring, x: Exact) {
  // binnenwaartse normaal per rand (ring tegen de klok in)
  const L = x.edges.map(([[ax, ay], [bx, by]]) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1; const nx = -dy / l, ny = dx / l; return { nx, ny, c: -(nx * ax + ny * ay) }; });
  const dist = (k: number, px: number, py: number) => L[k].nx * px + L[k].ny * py + L[k].c;
  const lim = (x.ridge - x.e) / x.s;
  const faces: { poly: Ring; k: number }[] = [];
  L.forEach((li, i) => {
    let poly = ring.slice();
    for (let j = 0; j < L.length && poly.length >= 3; j++) if (j !== i) poly = cutHalf(poly, li.nx - L[j].nx, li.ny - L[j].ny, li.c - L[j].c);
    if (poly.length >= 3) poly = cutHalf(poly, li.nx, li.ny, li.c - lim);
    if (poly.length >= 3 && Math.abs(area(poly)) > 0.01) faces.push({ poly, k: i });
  });
  let cap = ring.slice();
  for (let j = 0; j < L.length && cap.length >= 3; j++) cap = cutHalf(cap, -L[j].nx, -L[j].ny, -L[j].c + lim);
  if (cap.length >= 3 && Math.abs(area(cap)) > 0.01) faces.push({ poly: cap, k: -1 });
  const h = (px: number, py: number) => { let m = Infinity; for (let k = 0; k < L.length; k++) m = Math.min(m, dist(k, px, py)); return Math.max(x.floor, Math.min(x.e + x.s * m, x.ridge)); };
  return { faces, h, L };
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

/** Huizen die (via elkaar) tegen het huis van de klant aan staan: dezelfde rij. Alleen voor gewone woningen. */
function rowOf(fps: Ring[], target: number) {
  const row = new Set<number>();
  const t = fps[target];
  if (!t || Math.abs(area(t)) > 400) return row;
  const ta = Math.abs(area(t));
  const touch = (a: Ring, b: Ring) => a.some(([x, y]) => distToEdge(b, x, y) < 0.7) || b.some(([x, y]) => distToEdge(a, x, y) < 0.7);
  let front = [target];
  for (let hop = 0; hop < 5 && front.length; hop++) {
    const next: number[] = [];
    for (const f of front) fps.forEach((r, i) => {
      if (i === target || row.has(i) || r.length < 3) return;
      const a = Math.abs(area(r));
      if (a < 15 || a > ta * 3) return; // garage of groot gebouw: geen rijhuis
      if (touch(fps[f], r)) { row.add(i); next.push(i); }
    });
    front = next;
  }
  return row;
}
/** Pan of lei volgens de kleur op de luchtfoto. */
function roofKindAt(ring: Ring, ps: PreparedSite): 'pan' | 'lei' {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]), cs: [number, number, number][] = [];
  for (let y = Math.min(...ys) + 0.5; y < Math.max(...ys); y += 0.7) for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x += 0.7) if (inside(ring, x, y) && distToEdge(ring, x, y) > 0.5) cs.push(ps.px(x, y));
  const med = (k: number) => { const v = cs.map((c) => c[k]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0.4; };
  const hsl = { h: 0, s: 0, l: 0 }; new THREE.Color().setRGB(med(0), med(1), med(2)).getHSL(hsl);
  return (hsl.h < 0.11 || hsl.h > 0.95) && hsl.s > 0.18 ? 'pan' : 'lei';
}
/** Dak van een buur in de rij: zelfde vorm, helling en nokrichting als het grootste dakdeel van de klant. */
function rowSketch(sk: RoofSketch, ring: Ring): RoofSketch | null {
  const p = sk.parts[0];
  if (!p || (p.kind !== 'zadel' && p.kind !== 'schild')) return null;
  const ux = Math.cos(p.angle), uy = Math.sin(p.angle), vx = -uy, vy = ux;
  const us = ring.map(([x, y]) => x * ux + y * uy), vs = ring.map(([x, y]) => x * vx + y * vy);
  const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const len = u1 - u0, span = v1 - v0;
  if (len < 2 || span < 3 || Math.abs(area(ring)) / (len * span) < 0.85) return null; // geen rechthoek: eigen dak houden
  const at = (u: number, v: number): [number, number] => [u * ux + v * vx, u * uy + v * vy];
  const vm = (v0 + v1) / 2;
  const part = { ...p, no: 1, kind: 'zadel' as const, rect: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], len, span,
    ridge: [at(u0, vm), at(u1, vm)] as [[number, number], [number, number]], mid: at((u0 + u1) / 2, vm), sure: true, guess: p.guess };
  return { ...sk, parts: [part] };
}

/** Dak uit de bevestigde schets: per dakdeel een zadel-, schild-, lessenaars- of plat dak met echte vlakken.
 * Goothoogte en nokhoogte komen uit de hoogtekaart; de vorm en de richting van de nok uit de schets. */
function sketchRoof(sk: RoofSketch, ring: Ring, dsm: (x: number, y: number) => number, base: number) {
  const q = (arr: number[], f: number) => { const o = arr.slice().sort((m, n) => m - n); return o[Math.min(o.length - 1, Math.max(0, Math.floor(o.length * f)))]; };
  const parts = sk.parts.map((p) => {
    const r = p.rect, zs: number[] = [];
    const xs = r.map((v) => v[0]), ys = r.map((v) => v[1]);
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) {
      if (inRect(r, x, y, -0.6) && inside(ring, x, y)) zs.push(dsm(x, y));
    }
    const known = zs.length >= 4 && q(zs, 0.5) - base > 1.8; // anders: gebouw jonger dan de hoogtekaart
    const tan = Math.tan((p.slope * Math.PI) / 180);
    const edgeLen = (i: number) => Math.hypot(r[(i + 1) % 4][0] - r[i][0], r[(i + 1) % 4][1] - r[i][1]);
    // randen evenwijdig met de nok zijn goten
    const par = [0, 1, 2, 3].filter((i) => { const a = r[i], b = r[(i + 1) % 4]; return Math.abs(Math.cos(Math.atan2(b[1] - a[1], b[0] - a[0]) - p.angle)) > 0.7; });
    let edges: number[] = [], rise = 0;
    if (p.kind === 'zadel') { edges = par; rise = tan * (p.span / 2); }
    else if (p.kind === 'schild') { edges = [0, 1, 2, 3]; rise = tan * (Math.min(p.span, p.len) / 2); }
    else if (p.kind === 'lessenaar') {
      const [m0, m1] = p.ridge, rx = (m0[0] + m1[0]) / 2, ry = (m0[1] + m1[1]) / 2;
      const far = par.map((i) => { const a = r[i], b = r[(i + 1) % 4]; return { i, d: distToEdge([a, b], rx, ry) }; }).sort((a, b) => b.d - a.d)[0];
      edges = far ? [far.i] : par.slice(0, 1); rise = tan * p.span;
    }
    let e: number;
    if (!known) e = base + 5.6;
    else if (p.kind === 'plat') e = Math.max(base + 2.4, q(zs, 0.5));
    else e = Math.max(base + 2.4, q(zs, 0.96) - rise);
    const x: Exact = { edges: edges.filter((i) => edgeLen(i) > 0.2).map((i) => [r[i], r[(i + 1) % 4]] as [[number, number], [number, number]]), e, s: Math.max(0.05, tan), ridge: e + rise, floor: base + 2.4 };
    return { rect: r, x, f: roofFaces(r, x) };
  });
  const partAt = (x: number, y: number) => parts.find((pr) => inRect(pr.rect, x, y, 0.05));
  const h = (x: number, y: number) => {
    const pr = partAt(x, y);
    if (pr) return pr.f.h(x, y);
    // rest van het grondplan: plat, op de goothoogte van het dichtste deel
    let best = parts[0], bd = Infinity;
    for (const pp of parts) { const d = distToEdge(pp.rect, x, y); if (d < bd) { bd = d; best = pp; } }
    return best ? best.x.e : base + 5.6;
  };
  return { parts, h, partAt };
}
/** Punt binnen een (tegen de klok in) rechthoek, met marge (negatief = strenger). */
function inRect(r: Ring, x: number, y: number, m: number) {
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, by - ay) || 1;
    if ((-(by - ay) * (x - ax) + (bx - ax) * (y - ay)) / l < -m) return false;
  }
  return true;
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
  pos: number[] = []; uv: number[] = []; uv2: number[] = []; col: number[] = []; tl: number[] = [];
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.uv2.length) g.setAttribute('photoUv', new THREE.Float32BufferAttribute(this.uv2, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.tl.length) g.setAttribute('tintLum', new THREE.Float32BufferAttribute(this.tl, 1));
    g.computeVertexNormals(); return g;
  }
  quad(a: number[], b: number[], c: number[], d: number[], uv: number[] = [0, 0, 1, 0, 1, 1, 0, 1]) {
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5], uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]);
  }
}
const photoUv = (x: number, y: number): [number, number] => [(x + RADIUS) / (2 * RADIUS), (y + RADIUS) / (2 * RADIUS)];
const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const lumLin = ([r, g, b]: number[]) => 0.299 * r + 0.587 * g + 0.114 * b;

export interface SiteModel {
  scene: THREE.Scene; target: THREE.Vector3; view: THREE.Vector3; size: number; found: boolean;
  /** Keuzes van de klant toepassen zonder iets opnieuw te bouwen (camera en beeld lopen door). */
  apply: (c: Customer, nieuw: boolean) => void;
  /** Lucht en weerspiegelingen maken met deze renderer (eenmalig). */
  setup: (r: THREE.WebGLRenderer) => void;
  /** Enkel het nieuwe dak van de klant tonen (op het echte 3D-beeld van Google). Het huidige dak blijft
   * onzichtbaar bestaan om de hoogte af te stemmen. Geeft het huidige en het nieuwe dak terug. */
  onlyRoof: (hide?: boolean) => { now: THREE.Mesh | null; nieuw: THREE.Mesh | null };
}

export function buildSite(account: Account, ps: PreparedSite, sk?: RoofSketch | null): SiteModel {
  const { data, photo } = ps, n = data.n;
  const dsm = sampler(data.dsm, n), dtm = sampler(data.dtm, n);
  const h0 = dtm(0, 0);
  const scene = new THREE.Scene();
  // lucht en licht: tot de renderer de echte lucht maakt (setup), een eenvoudige verloop-lucht
  const skyT = sky();
  scene.background = skyT; scene.environment = skyT;
  scene.fog = new THREE.Fog(SKY.fog, 55, 150); // verder weg vervaagt: de focus ligt op het huis
  const hemi = new THREE.HemisphereLight('#eef4ff', '#6b6655', 1.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3e2', 2.1); sun.position.copy(SKY.sun);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 160 });
  scene.add(sun);

  /* ----- welke rastervakken horen bij welk gebouw ----- */
  const mask = new Uint8Array(n * n), owner = new Int16Array(n * n).fill(-1);
  const fps = data.footprints.map((f) => clean(f.rings[0]));
  fps.forEach((r, bi) => {
    const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) + RADIUS) / STEP) - 4), i1 = Math.min(n - 1, Math.ceil((Math.max(...xs) + RADIUS) / STEP) + 4);
    const j0 = Math.max(0, Math.floor((RADIUS - Math.max(...ys)) / STEP) - 4), j1 = Math.min(n - 1, Math.ceil((RADIUS - Math.min(...ys)) / STEP) + 4);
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

  /* ----- grond: luchtfoto op het maaiveld, iets donkerder tegen de muren (zoals in het echt) ----- */
  {
    // afstand tot het dichtste gebouw in rastervakken (tot 4 m)
    const dist = new Float32Array(n * n).fill(99);
    for (let k = 0; k < n * n; k++) if (owner[k] >= 0) dist[k] = 0;
    for (let pass = 0; pass < 8; pass++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; let d = dist[k];
      if (i > 0) d = Math.min(d, dist[k - 1] + 1); if (i < n - 1) d = Math.min(d, dist[k + 1] + 1);
      if (j > 0) d = Math.min(d, dist[k - n] + 1); if (j < n - 1) d = Math.min(d, dist[k + n] + 1);
      dist[k] = d;
    }
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), col = new Float32Array(n * n * 3), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = -RADIUS + (i + 0.5) * STEP, y = RADIUS - (j + 0.5) * STEP;
      pos.set([x, data.dtm[k] - h0, -y], k * 3);
      // vlak naast een muur toont de luchtfoto nog de dakrand: daar de grond van iets verder gebruiken
      let su = x, sv = y;
      if (dist[k] <= 2) {
        let bd = Infinity;
        for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n || dist[jj * n + ii] < 3) continue;
          const dd = di * di + dj * dj; if (dd < bd) { bd = dd; su = x + di * STEP; sv = y - dj * STEP; }
        }
      }
      uv.set(photoUv(su, sv), k * 2);
      const d = dist[k] * STEP, ao = d <= 0 ? 0.7 : 1 - 0.3 * Math.exp(-d / 0.9);
      col.set([ao, ao, ao], k * 3);
      if (i < n - 1 && j < n - 1) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const gm = new THREE.MeshBasicMaterial({ map: photo, vertexColors: true });
    // van dichtbij: grassprietjes en korrel in asfalt en klinkers (de luchtfoto is ±9 cm per pixel)
    const det = groundDetail(), grass = ps.looks.grass;
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.detail = { value: det }; sh.uniforms.grass = { value: grass };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D detail; uniform sampler2D grass;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 dd = texture2D(detail, vMapUv * 80.0).rgb, d2 = texture2D(detail, vMapUv * 23.0 + 0.37).rgb;
          float green = smoothstep(0.0, 0.06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.92);
          // gras: echte grasfoto (2,5 m), in de helderheid en kleur van de luchtfoto, twee schalen tegen herhaling
          vec3 g1 = texture2D(grass, vMapUv * 48.0).rgb, g2 = texture2D(grass, vMapUv * 13.0 + 0.21).rgb;
          vec3 gt = mix(g1, g2, 0.35);
          float la = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), lt = dot(gt, vec3(0.3, 0.59, 0.11));
          vec3 lawn = mix(diffuseColor.rgb * (lt / 0.38), gt * (la / 0.38), 0.25) * (0.88 + 0.24 * d2.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, lawn, green * 0.9);
          diffuseColor.rgb *= mix(1.0, 0.82 + 0.36 * dd.g, 1.0 - green);`);
    };
    gm.customProgramCacheKey = () => 'ground-grass';
    scene.add(new THREE.Mesh(g, gm));
    // schaduwen van huizen en bomen op de grond
    const shadow = new THREE.Mesh(g, new THREE.ShadowMaterial({ opacity: 0.32 }));
    shadow.receiveShadow = true; shadow.position.y = 0.02; scene.add(shadow);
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

  /* ----- bomen: waar de hoogtekaart iets hoogs toont buiten de gebouwen ----- */
  {
    const trees: [number, number, number][] = [];
    const ndsm = (x: number, y: number) => dsm(x, y) - dtm(x, y);
    for (let y = -RADIUS + 3; y < RADIUS - 3; y += 1.5) for (let x = -RADIUS + 3; x < RADIUS - 3; x += 1.5) {
      const h = ndsm(x, y); if (h < 3.5 || h > 30) continue;
      const i = Math.floor((x + RADIUS) / STEP), j = Math.floor((RADIUS - y) / STEP); if (mask[j * n + i]) continue;
      let top = true; for (const [dx, dy] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.5, 1.5], [-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5]]) if (ndsm(x + dx, y + dy) > h) top = false;
      if (top && trees.every(([tx, ty]) => Math.hypot(tx - x, ty - y) > 3.5)) trees.push([x, y, h]);
    }
    buildTrees(scene, trees.slice(0, 110).map(([x, y, h]) => [x, y, h, dtm(x, y) - h0]));
  }

  /* ----- hagen: smalle, lage groene stroken op de hoogtekaart (niet bij gebouwen of bomen) ----- */
  {
    const hedge = new Uint8Array(n * n), hh = new Float32Array(n * n);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i; if (mask[k]) continue;
      const h = data.dsm[k] - data.dtm[k]; if (h < 0.7 || h > 2.6) continue;
      const x = -RADIUS + (i + 0.5) * STEP, y = RADIUS - (j + 0.5) * STEP, [pr, pg, pb] = ps.px(x, y);
      if (!(pg >= pr * 0.98 && pg >= pb)) continue; // groen op de luchtfoto (geen auto of tuinhuis)
      // geen deel van een boomkruin: rondom niet veel hoger
      let tall = false; for (const [di, dj] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (data.dsm[(j + dj) * n + i + di] - data.dtm[(j + dj) * n + i + di] > 3.2) tall = true;
      if (tall) continue;
      hedge[k] = 1; hh[k] = Math.min(2.2, h);
    }
    // enkel lange stroken houden (een haag), geen losse struiken of ruis in de hoogtekaart
    { const seen = new Uint8Array(n * n);
      for (let k0 = 0; k0 < n * n; k0++) {
        if (!hedge[k0] || seen[k0]) continue;
        const comp: number[] = [k0]; seen[k0] = 1;
        for (let q = 0; q < comp.length; q++) { const k = comp[q]; for (const nk of [k + 1, k - 1, k + n, k - n]) if (nk >= 0 && nk < n * n && hedge[nk] && !seen[nk]) { seen[nk] = 1; comp.push(nk); } }
        const is = comp.map((k) => k % n), js = comp.map((k) => Math.floor(k / n));
        const len = Math.max(Math.max(...is) - Math.min(...is), Math.max(...js) - Math.min(...js)) * STEP;
        if (comp.length < 10 || len < 4 || comp.length * STEP * STEP > len * 1.6) for (const k of comp) hedge[k] = 0;
      } }
    const b = new Buf(); const r = rng(5);
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const k = j * n + i; if (!hedge[k]) continue;
      const x = -RADIUS + i * STEP, y = RADIUS - j * STEP, z0 = data.dtm[k] - h0, z1 = z0 + hh[k] * (0.92 + r() * 0.12);
      const X0 = x, X1 = x + STEP, Y0 = y - STEP, Y1 = y;
      b.quad([X0, z1, -Y1], [X1, z1, -Y1], [X1, z1, -Y0], [X0, z1, -Y0], [X0 / 1.5, Y1 / 1.5, X1 / 1.5, Y1 / 1.5, X1 / 1.5, Y0 / 1.5, X0 / 1.5, Y0 / 1.5]);
      const side = (nk: number, a: number[], c: number[], u0: number, u1: number) => { if (!hedge[nk]) b.quad([a[0], z0, -a[1]], [c[0], z0, -c[1]], [c[0], z1, -c[1]], [a[0], z1, -a[1]], [u0, z0 / 1.5, u1, z0 / 1.5, u1, z1 / 1.5, u0, z1 / 1.5]); };
      side(k + n, [X0, Y0], [X1, Y0], X0 / 1.5, X1 / 1.5); side(k - n, [X1, Y1], [X0, Y1], X1 / 1.5, X0 / 1.5);
      side(k - 1, [X0, Y1], [X0, Y0], Y1 / 1.5, Y0 / 1.5); side(k + 1, [X1, Y0], [X1, Y1], Y0 / 1.5, Y1 / 1.5);
    }
    if (b.pos.length) {
      const lt = leafTex();
      const m = new THREE.Mesh(b.geo(), new THREE.MeshStandardMaterial({ map: lt.hedge, bumpMap: lt.hedgeBump, bumpScale: 3, color: '#7d9a58', roughness: 0.9, envMapIntensity: 0.4, side: THREE.DoubleSide }));
      m.castShadow = m.receiveShadow = true; scene.add(m);
    }
  }

  /* ----- gebouwen ----- */
  const C = 0.5;
  const roofPan = new Buf(), roofLei = new Buf(), roofFlat = new Buf(), tNow = new Buf(), tNew = new Buf();
  let tNowKind: 'pan' | 'lei' = 'pan';
  const walls: Buf[] = FACADES.map(() => new Buf()), plinth = new Buf();
  const frames = [new Buf(), new Buf()], tFrame = new Buf(), glassB = new Buf(), stone = new Buf(), fascia = new Buf(), door = new Buf();
  /** Vlak evenwijdig aan de muur: px,py = midden, (dx,dy) = langs de muur, (ox,oy) = naar buiten. */
  const facePt = (px: number, py: number, dx: number, dy: number, ox: number, oy: number, along: number, out: number, h: number) => [px + dx * along + ox * out, h, -(py + dy * along + oy * out)];
  const panel = (b: Buf, px: number, py: number, dx: number, dy: number, ox: number, oy: number, off: number, a0: number, a1: number, y0: number, y1: number) =>
    b.quad(facePt(px, py, dx, dy, ox, oy, a0, off, y0), facePt(px, py, dx, dy, ox, oy, a1, off, y0), facePt(px, py, dx, dy, ox, oy, a1, off, y1), facePt(px, py, dx, dy, ox, oy, a0, off, y1));
  /** Dagkant: vlak loodrecht op de muur, van off0 naar off1. */
  const reveal = (b: Buf, px: number, py: number, dx: number, dy: number, ox: number, oy: number, along: number, off0: number, off1: number, y0: number, y1: number) =>
    b.quad(facePt(px, py, dx, dy, ox, oy, along, off0, y0), facePt(px, py, dx, dy, ox, oy, along, off1, y0), facePt(px, py, dx, dy, ox, oy, along, off1, y1), facePt(px, py, dx, dy, ox, oy, along, off0, y1));
  const sill = (b: Buf, px: number, py: number, dx: number, dy: number, ox: number, oy: number, a0: number, a1: number, off0: number, off1: number, y: number) =>
    b.quad(facePt(px, py, dx, dy, ox, oy, a0, off0, y), facePt(px, py, dx, dy, ox, oy, a1, off0, y), facePt(px, py, dx, dy, ox, oy, a1, off1, y), facePt(px, py, dx, dy, ox, oy, a0, off1, y));

  /** Raam: kader met diepte, glas achteraan, roede in het midden, blauwe hardsteen dorpel en latei. */
  const windowAt = (fb: Buf, px: number, py: number, dx: number, dy: number, ox: number, oy: number, y0: number, y1: number, hw: number) => {
    const F = 0.07; // kaderbreedte
    // dagkanten (muurdikte die je ziet)
    reveal(stone, px, py, dx, dy, ox, oy, -hw, 0.0, -0.001, y0, y1);
    // kader rondom, iets voor het glas
    panel(fb, px, py, dx, dy, ox, oy, 0.035, -hw, -hw + F, y0, y1); panel(fb, px, py, dx, dy, ox, oy, 0.035, hw - F, hw, y0, y1);
    panel(fb, px, py, dx, dy, ox, oy, 0.035, -hw, hw, y0, y0 + F); panel(fb, px, py, dx, dy, ox, oy, 0.035, -hw, hw, y1 - F, y1);
    reveal(fb, px, py, dx, dy, ox, oy, -hw + F, 0.035, 0.0, y0 + F, y1 - F); reveal(fb, px, py, dx, dy, ox, oy, hw - F, 0.0, 0.035, y0 + F, y1 - F);
    sill(fb, px, py, dx, dy, ox, oy, -hw + F, hw - F, 0.0, 0.035, y1 - F); sill(fb, px, py, dx, dy, ox, oy, hw - F, -hw + F, 0.035, 0.0, y0 + F);
    // roede: verticaal in het midden, horizontaal op 2/3
    panel(fb, px, py, dx, dy, ox, oy, 0.03, -0.03, 0.03, y0 + F, y1 - F);
    const ym = y0 + (y1 - y0) * 0.66; panel(fb, px, py, dx, dy, ox, oy, 0.03, -hw + F, hw - F, ym - 0.025, ym + 0.025);
    // glas
    glassB.quad(facePt(px, py, dx, dy, ox, oy, -hw + F, 0.005, y0 + F), facePt(px, py, dx, dy, ox, oy, hw - F, 0.005, y0 + F), facePt(px, py, dx, dy, ox, oy, hw - F, 0.005, y1 - F), facePt(px, py, dx, dy, ox, oy, -hw + F, 0.005, y1 - F));
    // dorpel (uitstekend, met bovenkant) en latei
    panel(stone, px, py, dx, dy, ox, oy, 0.09, -hw - 0.06, hw + 0.06, y0 - 0.09, y0 - 0.01);
    sill(stone, px, py, dx, dy, ox, oy, -hw - 0.06, hw + 0.06, 0.09, 0.0, y0 - 0.01);
    panel(stone, px, py, dx, dy, ox, oy, 0.015, -hw - 0.1, hw + 0.1, y1 + 0.01, y1 + 0.17);
  };

  let target = new THREE.Vector3(0, 4, 0), view: THREE.Vector3 | null = null, size = 14;
  const gutterMeshes: THREE.Mesh[] = [];
  const gutterMat = new THREE.MeshStandardMaterial({ color: '#8d949b', metalness: 0.7, roughness: 0.35 });
  const nbGutterMat = [gutterMat.clone(), new THREE.MeshStandardMaterial({ color: '#3b3f43', metalness: 0.2, roughness: 0.5 })];
  // rijhuizen: de buren in dezelfde rij krijgen dezelfde gevel, dezelfde dakpan en hetzelfde dak als het huis van de klant
  const row = rowOf(fps, data.target);
  const rowKind = data.target >= 0 && fps[data.target] ? roofKindAt(fps[data.target], ps) : 'pan';
  fps.forEach((ring0, bi) => {
    if (ring0.length < 3 || Math.abs(area(ring0)) < 4) return;
    const inRow = row.has(bi);
    if (ring0.some(([x, y]) => Math.abs(x) > RADIUS - 0.5 || Math.abs(y) > RADIUS - 0.5)) return; // buiten de luchtfoto
    const isT = bi === data.target;
    const ring = densify(ring0, C);
    const base = Math.min(...ring.map(([x, y]) => dtm(x, y))) - h0 - 0.15;
    const inward = ring.map((_p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      return [-dy, dx] as [number, number];
    });
    const xs = ring0.map((p) => p[0]), ys = ring0.map((p) => p[1]);
    const fit = roofPlanes(ring0, dsm, base + h0);
    // rechthoekig of bol grondplan: dakvlakken als echte vlakken (rechte nok en kepers); anders per rastervak
    const fx = fit.exact && isConvex(ring0) && fit.exact.edges.length <= 8 ? fit.exact : null;
    const ex = fx ? roofFaces(clean(ring0), fx) : null;
    // huis van de klant: het dak zoals bevestigd bij de luchtfoto (dakdelen, nok, schild, plat)
    const rsk = !isT && inRow && sk ? rowSketch(sk, ring0) : null;
    const sr = isT && sk ? sketchRoof(sk, ring0, dsm, base + h0) : rsk ? sketchRoof(rsk, ring0, dsm, base + h0) : null;
    const roofH = (x: number, y: number) => (sr ? sr.h(x, y) : ex ? ex.h(x, y) : fit(x, y)) - h0;
    const keyOf = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
    const edgeTop = new Map<string, number>();
    ring.forEach(([x, y]) => edgeTop.set(keyOf(x, y), roofH(x, y)));
    const fi = isT || inRow ? 0 : (Math.abs(Math.round(xs[0] * 7 + ys[0] * 13)) % FACADES.length);

    // echte dakkleur: mediaan van de luchtfoto binnen het grondplan
    const cs: [number, number, number][] = [];
    for (let y = Math.min(...ys) + 0.5; y < Math.max(...ys); y += 0.7) for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x += 0.7) if (inside(ring0, x, y) && distToEdge(ring0, x, y) > 0.5) cs.push(ps.px(x, y));
    const med = (k: number) => { const v = cs.map((c) => c[k]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0.4; };
    const tint = [toLin(med(0)), toLin(med(1)), toLin(med(2))];
    const hsl = { h: 0, s: 0, l: 0 }; new THREE.Color().setRGB(med(0), med(1), med(2)).getHSL(hsl);
    const kind: 'pan' | 'lei' = inRow ? rowKind : (hsl.h < 0.11 || hsl.h > 0.95) && hsl.s > 0.18 ? 'pan' : 'lei';
    const tl = lumLin(tint);

    // muren met plint
    const wb = walls[fi];
    let u = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      const ta = edgeTop.get(keyOf(ax, ay))!, tb = edgeTop.get(keyOf(bx, by))!, len = Math.hypot(bx - ax, by - ay), u2 = u + len;
      const pb = base + 0.15 + 0.45;
      wb.quad([ax, pb, -ay], [bx, pb, -by], [bx, tb, -by], [ax, ta, -ay], [u / 2, pb / 2, u2 / 2, pb / 2, u2 / 2, tb / 2, u / 2, ta / 2]);
      const [nx, ny] = inward[i];
      plinth.quad([ax - nx * 0.02, base, -(ay - ny * 0.02)], [bx - nx * 0.02, base, -(by - ny * 0.02)], [bx - nx * 0.02, pb, -(by - ny * 0.02)], [ax - nx * 0.02, pb, -(ay - ny * 0.02)], [u, 0, u2, 0, u2, 0.45, u, 0.45]);
      u = u2;
    }
    // dakrand (boeiboord) rondom, iets uitstekend, volgt de topgevels
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
      const ta = edgeTop.get(keyOf(ax, ay))!, tb = edgeTop.get(keyOf(bx, by))!;
      const [nax, nay] = inward[i], o = 0.16;
      const nb = ownerAt((ax + bx) / 2 - nax * 0.8, (ay + by) / 2 - nay * 0.8); if (nb >= 0 && nb !== bi) continue;
      fascia.quad([ax - nax * o, ta - 0.24, -(ay - nay * o)], [bx - nax * o, tb - 0.24, -(by - nay * o)], [bx - nax * o, tb + 0.05, -(by - nay * o)], [ax - nax * o, ta + 0.05, -(ay - nay * o)]);
      fascia.quad([ax - nax * o, ta - 0.24, -(ay - nay * o)], [ax, ta - 0.24, -ay], [bx, tb - 0.24, -by], [bx - nax * o, tb - 0.24, -(by - nay * o)]); // onderkant
    }
    // ramen (niet in gemene muren), voordeur bij het huis van de klant aan de straatkant
    const fb = isT ? tFrame : frames[inRow || bi % 5 !== 0 ? 0 : 1];
    // voorgevel = de vrije gevel met het meeste open zicht (straat, gracht), daar komen de deur en de camera
    let doorEdge = -1, frontX = 0, frontY = -1;
    if (isT) {
      let best = -1;
      ring0.forEach(([ax, ay], i) => {
        const [bx, by] = ring0[(i + 1) % ring0.length], len = Math.hypot(bx - ax, by - ay); if (len < 2.5) return;
        const ox = (by - ay) / len, oy = -(bx - ax) / len, mx = (ax + bx) / 2, my = (ay + by) / 2;
        let open = 0; for (let k = 1; k <= 30; k++) { const x = mx + ox * k, y = my + oy * k, o = ownerAt(x, y); if ((o >= 0 && o !== bi) || (k > 1 && o < 0 && dsm(x, y) - dtm(x, y) > 2.5)) break; open = k; }
        const score = open * Math.min(len, 8) - distToEdge([[ax, ay], [bx, by]], 0, 0) * 0.5;
        if (open >= 3 && score > best) { best = score; doorEdge = i; frontX = ox; frontY = oy; }
      });
    }
    for (let i = 0; i < ring0.length; i++) {
      const [ax, ay] = ring0[i], [bx, by] = ring0[(i + 1) % ring0.length];
      const len = Math.hypot(bx - ax, by - ay); if (len < 2.6) continue;
      const dx = (bx - ax) / len, dy = (by - ay) / len, ox = dy, oy = -dx; // buitenkant
      const nb = ownerAt((ax + bx) / 2 + ox * 0.8, (ay + by) / 2 + oy * 0.8);
      if (nb >= 0 && nb !== bi) continue;
      const count = Math.floor((len - 0.8) / 2.6); if (count < 1) continue;
      const start = (len - count * 2.6) / 2 + 1.3;
      const doorK = i === doorEdge ? Math.floor(count / 2) : -1;
      for (let k = 0; k < count; k++) {
        const t = start + k * 2.6, px = ax + dx * t, py = ay + dy * t;
        if (ownerAt(px + ox * 0.8, py + oy * 0.8) >= 0) continue;
        const wallTop = Math.min(roofH(px - dx * 0.75, py - dy * 0.75), roofH(px + dx * 0.75, py + dy * 0.75));
        const gb = dtm(px + ox * 0.5, py + oy * 0.5) - h0;
        for (let st = 0; st < 6; st++) {
          if (st === 0 && k === doorK) {
            // voordeur met bovenlicht en blauwe hardsteen trede
            const y1 = gb + 2.25; if (y1 + 0.3 > wallTop) break;
            panel(fb, px, py, dx, dy, ox, oy, 0.035, -0.55, 0.55, gb + 0.15, y1);
            panel(door, px, py, dx, dy, ox, oy, 0.04, -0.47, 0.47, gb + 0.18, y1 - 0.42);
            glassB.quad(facePt(px, py, dx, dy, ox, oy, -0.47, 0.04, y1 - 0.36), facePt(px, py, dx, dy, ox, oy, 0.47, 0.04, y1 - 0.36), facePt(px, py, dx, dy, ox, oy, 0.47, 0.04, y1 - 0.07), facePt(px, py, dx, dy, ox, oy, -0.47, 0.04, y1 - 0.07));
            panel(stone, px, py, dx, dy, ox, oy, 0.35, -0.7, 0.7, gb, gb + 0.16); sill(stone, px, py, dx, dy, ox, oy, -0.7, 0.7, 0.35, 0.0, gb + 0.16);
            panel(stone, px, py, dx, dy, ox, oy, 0.015, -0.65, 0.65, y1 + 0.01, y1 + 0.17);
            continue;
          }
          const y0 = gb + st * 2.9 + 0.95, y1 = y0 + 1.45; if (y1 + 0.35 > wallTop) break;
          windowAt(fb, px, py, dx, dy, ox, oy, y0, y1, 0.62);
        }
      }
    }
    // dak: per rastervak geknipt en gevuld; pannen volgen de helling
    const steepest = { g: 0 };
    const pushRoof = (b: Buf, x: number, y: number, h: number, uvx: number, uvy: number) => { b.pos.push(x, h, -y); b.uv.push(uvx, uvy); b.uv2.push(...photoUv(x, y)); b.col.push(...tint); b.tl.push(tl); };
    if (sr) {
      for (const pr of sr.parts) {
        const stretch = Math.sqrt(1 + pr.x.s ** 2);
        for (const { poly, k } of pr.f.faces) {
          const L = k < 0 ? null : pr.f.L[k], flat = !L;
          const dx = L ? L.nx : 0, dy = L ? L.ny : 1;
          if (!flat) steepest.g = Math.max(steepest.g, pr.x.s);
          for (let t = 1; t < poly.length - 1; t++) for (const [x, y] of [poly[0], poly[t], poly[t + 1]]) {
            const h = pr.f.h(x, y) - h0;
            const uu = flat ? x / 1.2 : (-dy * x + dx * y) / 1.2, vv = flat ? y / 1.2 : ((dx * x + dy * y) * stretch) / 1.2;
            if (isT) { pushRoof(tNow, x, y, h, uu, vv); pushRoof(tNew, x, y, h, uu, vv); }
            else if (flat) pushRoof(roofFlat, x, y, h, ...photoUv(x, y));
            else pushRoof(kind === 'pan' ? roofPan : roofLei, x, y, h, uu, vv);
          }
        }
        // binnenmuurtjes waar een dakdeel tegen een ander deel aankomt (topgevel boven het lagere dak)
        for (let i = 0; i < 4; i++) {
          const a = pr.rect[i], b = pr.rect[(i + 1) % 4], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
          if (distToEdge(ring0, mx, my) < 0.3) continue;
          const N = 10, bot = pr.x.e - h0 - 0.02;
          for (let j = 0; j < N; j++) {
            const p0: [number, number] = [a[0] + ((b[0] - a[0]) * j) / N, a[1] + ((b[1] - a[1]) * j) / N], p1: [number, number] = [a[0] + ((b[0] - a[0]) * (j + 1)) / N, a[1] + ((b[1] - a[1]) * (j + 1)) / N];
            const t0 = pr.f.h(...p0) - h0, t1 = pr.f.h(...p1) - h0;
            if (Math.max(t0, t1) - bot < 0.08) continue;
            walls[fi].quad([p0[0], bot, -p0[1]], [p1[0], bot, -p1[1]], [p1[0], t1, -p1[1]], [p0[0], t0, -p0[1]], [j / 2, bot / 2, (j + 1) / 2, bot / 2, (j + 1) / 2, t1 / 2, j / 2, t0 / 2]);
            walls[fi].quad([p1[0], bot, -p1[1]], [p0[0], bot, -p0[1]], [p0[0], t0, -p0[1]], [p1[0], t1, -p1[1]], [j / 2, bot / 2, (j + 1) / 2, bot / 2, (j + 1) / 2, t1 / 2, j / 2, t0 / 2]);
          }
        }
      }
    }
    if (ex && fx && !sr) for (const { poly, k } of ex.faces) {
      const flat = k < 0, L = flat ? null : ex.L[k];
      const dx = L ? L.nx : 0, dy = L ? L.ny : 1, stretch = L ? Math.sqrt(1 + fx.s ** 2) : 1;
      if (!flat) steepest.g = Math.max(steepest.g, fx.s);
      for (let t = 1; t < poly.length - 1; t++) for (const [x, y] of [poly[0], poly[t], poly[t + 1]]) {
        const h = roofH(x, y);
        const uu = flat ? x / 1.2 : (-dy * x + dx * y) / 1.2, vv = flat ? y / 1.2 : ((dx * x + dy * y) * stretch) / 1.2;
        if (isT) { pushRoof(tNow, x, y, h, uu, vv); pushRoof(tNew, x, y, h, uu, vv); }
        else if (flat && fx.ridge - fx.e < 0.3) pushRoof(roofFlat, x, y, h, ...photoUv(x, y));
        else pushRoof(kind === 'pan' ? roofPan : roofLei, x, y, h, uu, vv);
      }
    }
    const x0 = Math.floor(Math.min(...xs) / C) * C, y0 = Math.floor(Math.min(...ys) / C) * C;
    if (!ex || sr) for (let cy = y0; cy < Math.max(...ys); cy += C) for (let cx = x0; cx < Math.max(...xs); cx += C) {
      const corners: [number, number][] = [[cx, cy], [cx + C, cy], [cx + C, cy + C], [cx, cy + C]];
      let piece: Ring;
      if (corners.every(([x, y]) => inside(ring0, x, y)) && !ring.some(([x, y]) => x > cx && x < cx + C && y > cy && y < cy + C)) piece = corners;
      else piece = clip(ring, cx, cy, cx + C, cy + C);
      if (piece.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(piece.map(([x, y]) => new THREE.Vector2(x, y)), []);
      for (const t of tris) {
        const mx = (piece[t[0]][0] + piece[t[1]][0] + piece[t[2]][0]) / 3, my = (piece[t[0]][1] + piece[t[1]][1] + piece[t[2]][1]) / 3;
        if (sr && sr.partAt(mx, my)) continue; // dakdelen zijn al getekend; enkel de rest (plat) opvullen
        const e = 0.05, gx = (roofH(mx + e, my) - roofH(mx - e, my)) / (2 * e), gy = (roofH(mx, my + e) - roofH(mx, my - e)) / (2 * e);
        const gl = Math.hypot(gx, gy), flat = gl < 0.15; steepest.g = Math.max(steepest.g, gl);
        const dx = flat ? 0 : gx / gl, dy = flat ? 1 : gy / gl, stretch = Math.sqrt(1 + gl * gl);
        for (const k of t) {
          const [x, y] = piece[k], h = roofH(x, y);
          const uu = flat ? x / 1.2 : (-dy * x + dx * y) / 1.2, vv = flat ? y / 1.2 : ((dx * x + dy * y) * stretch) / 1.2;
          if (isT) { pushRoof(tNow, x, y, h, uu, vv); pushRoof(tNew, x, y, h, uu, vv); }
          else if (flat) pushRoof(roofFlat, x, y, h, ...photoUv(x, y));
          else pushRoof(kind === 'pan' ? roofPan : roofLei, x, y, h, uu, vv);
        }
      }
    }
    if (isT) {
      tNowKind = kind;
      const cxm = xs.reduce((a, b) => a + b, 0) / xs.length, cym = ys.reduce((a, b) => a + b, 0) / ys.length;
      const tops = ring.map(([x, y]) => edgeTop.get(keyOf(x, y))!);
      const hi = Math.max(...tops);
      size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 8);
      target = new THREE.Vector3(cxm, (base + hi) / 2, -cym);
      // camera aan de straatkant: het adrespunt ligt meestal aan de voorgevel
      let dx = frontX, dy = frontY;
      if (doorEdge < 0) { dx = -cxm; dy = -cym; const dl = Math.hypot(dx, dy); if (dl < 0.8) { dx = 0.6; dy = -0.8; } else { dx /= dl; dy /= dl; } }
      const dist = size * 1.25 + 16;
      // van de mogelijke standpunten (schuin links, recht, schuin rechts) het standpunt met het vrijste zicht
      const aims = ring0.filter((_p, i) => i % Math.max(1, Math.floor(ring0.length / 8)) === 0).map(([x, y]) => new THREE.Vector3(x, base + 1.5, -y)).concat([target]);
      const blocked = (v: THREE.Vector3) => {
        let b = 0;
        for (const a of aims) for (let t = 0.04; t < 0.96; t += 0.02) {
          const x = a.x + (v.x - a.x) * t, y = -(a.z + (v.z - a.z) * t), h = a.y + (v.y - a.y) * t;
          if (Math.abs(x) < RADIUS && Math.abs(y) < RADIUS && ownerAt(x, y) !== bi && dsm(x, y) - h0 > h) b++;
        }
        return b;
      };
      const views = [0.45, -0.45, 0.2, -0.2, 0].map((s) => new THREE.Vector3(cxm + dx * dist + dy * dist * s, hi + dist * 0.32, -(cym + dy * dist - dx * dist * s)));
      view = views.reduce((a, v) => (blocked(v) < blocked(a) ? v : a));
      // goudlijn rond het huis van de klant
      const line = ring0.concat([ring0[0]]).map(([x, y]) => new THREE.Vector3(x, dtm(x, y) - h0 + 0.08, -y));
      scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(line), new THREE.LineBasicMaterial({ color: '#C9A86A' })));
    }
    // dakgoten met regenpijpen langs de lage dakranden (niet tegen de buren)
    {
      const tops = ring.map(([x, y]) => edgeTop.get(keyOf(x, y))!);
      const hi = Math.max(...tops), lo = Math.min(...tops);
      if (hi - lo > 1.2) {
        const mat = isT || inRow ? gutterMat : nbGutterMat[bi % 2];
        let run: THREE.Vector3[] = [], grounds: number[] = [];
        const flush = () => {
          if (run.length > 1 && run[0].distanceTo(run[run.length - 1]) > 1.5) {
            const gm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run, false, 'catmullrom', 0), Math.max(4, run.length * 2), 0.075, 8, false), mat);
            gm.castShadow = true; scene.add(gm); if (isT) gutterMeshes.push(gm);
            // regenpijp aan één uiteinde, tegen de muur naar beneden
            const end = run[run.length - 1], gz = grounds[grounds.length - 1];
            const len = end.y - gz; if (len > 1) {
              const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 8), mat);
              pipe.position.set(end.x, gz + len / 2, end.z); pipe.castShadow = true; scene.add(pipe); if (isT) gutterMeshes.push(pipe);
            }
          }
          run = []; grounds = [];
        };
        // begin bij een hoge hoek, zodat een goot niet in twee stukken valt
        const st = tops.indexOf(hi);
        for (let q = 0; q <= ring.length; q++) {
          const i = (st + q) % ring.length, [x, y] = ring[i], [nx, ny] = inward[i];
          const nb = ownerAt(x - nx * 0.8, y - ny * 0.8);
          if (tops[i] < lo + 0.7 && !(nb >= 0 && nb !== bi)) { run.push(new THREE.Vector3(x - nx * 0.24, tops[i] - 0.1, -(y - ny * 0.24))); grounds.push(dtm(x - nx * 0.3, y - ny * 0.3) - h0); } else flush();
        }
        flush();
      }
      // schoorsteen (enkel in de verzonnen voorbeeldwijk: bij echte huizen weten we niet waar hij staat)
      if (data.example && hi - lo > 2 && (isT || bi % 3 === 0)) {
        let best: [number, number] = [0, 0], bh = -Infinity;
        const cxm = xs.reduce((p, q) => p + q, 0) / xs.length, cym = ys.reduce((p, q) => p + q, 0) / ys.length;
        for (let y = Math.min(...ys) + 1; y < Math.max(...ys) - 1; y += 0.25) for (let x = Math.min(...xs) + 1; x < Math.max(...xs) - 1; x += 0.25) {
          if (!inside(ring0, x, y)) continue;
          const v = roofH(x, y) * 10 + Math.hypot(x - cxm, y - cym) * 0.3; // op de nok, naar het uiteinde toe
          if (v > bh && roofH(x, y) > hi - 0.4 && distToEdge(ring0, x, y) > 1.4) { bh = v; best = [x, y]; }
        }
        if (bh > -Infinity) {
          const [x, y] = best, ch = roofH(x, y), w = 0.36, top = ch + 1.0, bot = ch - 1.2;
          const wb2 = walls[fi];
          for (const [ax, ay, bx, by] of [[-w, -w, w, -w], [w, -w, w, w], [w, w, -w, w], [-w, w, -w, -w]])
            wb2.quad([x + ax, bot, -(y + ay)], [x + bx, bot, -(y + by)], [x + bx, top, -(y + by)], [x + ax, top, -(y + ay)], [0, bot / 2, 0.36, bot / 2, 0.36, top / 2, 0, top / 2]);
          const c = w + 0.06;
          stone.quad([x - c, top + 0.08, -(y - c)], [x + c, top + 0.08, -(y - c)], [x + c, top + 0.08, -(y + c)], [x - c, top + 0.08, -(y + c)]);
          for (const [ax, ay, bx, by] of [[-c, -c, c, -c], [c, -c, c, c], [c, c, -c, c], [-c, c, -c, -c]])
            stone.quad([x + ax, top, -(y + ay)], [x + bx, top, -(y + by)], [x + bx, top + 0.08, -(y + by)], [x + ax, top + 0.08, -(y + ay)]);
        }
      }
    }
  });

  const add = (b: Buf, m: THREE.Material, shadow = true) => {
    if (!b.pos.length) return null;
    const mesh = new THREE.Mesh(b.geo(), m); mesh.castShadow = shadow; mesh.receiveShadow = false; scene.add(mesh); return mesh;
  };
  add(roofPan, roofMaterial('pan', photo)); add(roofLei, roofMaterial('lei', photo));
  add(roofFlat, new THREE.MeshBasicMaterial({ map: photo, side: THREE.DoubleSide }));
  // gevels: echte baksteenfoto (rood, bruin, geel), met een lichte tint per huis
  const TINTS = ['#ffffff', '#ffffff', '#f4efe6', '#e9ddd6', '#ddd3cc', '#efe8dc'];
  walls.forEach((w, i) => add(w, new THREE.MeshStandardMaterial({ map: ps.looks.bricks[i % 3], color: TINTS[i], bumpMap: ps.looks.brickBump, bumpScale: 2.2, roughness: 0.93, envMapIntensity: 0.3, side: THREE.DoubleSide })));
  add(plinth, new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: 0.9, envMapIntensity: 0.3, side: THREE.DoubleSide }));
  add(frames[0], new THREE.MeshStandardMaterial({ color: '#efeee9', roughness: 0.5, envMapIntensity: 0.6, side: THREE.DoubleSide }), false);
  add(frames[1], new THREE.MeshStandardMaterial({ color: '#33373b', roughness: 0.5, envMapIntensity: 0.6, side: THREE.DoubleSide }), false);
  const tFrameMat = new THREE.MeshStandardMaterial({ color: '#efeee9', roughness: 0.45, envMapIntensity: 0.6, side: THREE.DoubleSide });
  add(tFrame, tFrameMat, false);
  add(glassB, new THREE.MeshStandardMaterial({ color: '#6f8291', roughness: 0.05, metalness: 0.8, envMapIntensity: 1.7, side: THREE.DoubleSide }), false);
  add(stone, new THREE.MeshStandardMaterial({ color: '#5d6367', roughness: 0.7, envMapIntensity: 0.4, side: THREE.DoubleSide }), false);
  add(fascia, new THREE.MeshStandardMaterial({ color: '#2f3337', roughness: 0.6, envMapIntensity: 0.5, side: THREE.DoubleSide }));
  add(door, new THREE.MeshStandardMaterial({ color: '#3a2a1f', roughness: 0.6, envMapIntensity: 0.5, side: THREE.DoubleSide }), false);

  // dak van de klant: zoals nu (kleur uit de luchtfoto) of nieuw (keuze van de klant)
  const nowMesh = add(tNow, roofMaterial(tNowKind, photo));
  let newMat = roofMaterial('pan', photo, '#9b3d26');
  const newMesh = add(tNew, newMat);
  let lastKind = '';
  let roofOnly = false;
  const onlyRoof = (hide = true) => {
    if (!hide) return { now: nowMesh, nieuw: newMesh };
    roofOnly = true;
    scene.traverse((o) => { if ((o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points || o instanceof THREE.InstancedMesh) && o !== newMesh) o.visible = false; });
    // het nieuwe dak een tikje hoger, zodat het echte dak er niet door piept
    if (newMesh) { newMesh.position.y = 0.22; newMesh.castShadow = false; }
    return { now: nowMesh, nieuw: newMesh };
  };

  const apply = (c: Customer, nieuw: boolean) => {
    const pick = (group: string) => CATALOG[account.trade].find((x) => x.id === group)?.options.find((o) => o.id === c.wishes?.[group]);
    const cov = pick('bedekking'), goot = pick('goten'), kleur = pick('kleur');
    const showNew = nieuw && !!cov?.swatch;
    if (newMesh && cov?.swatch) {
      const kind = /lei/i.test(cov.label) ? 'lei' : 'pan';
      if (kind !== lastKind) { newMat.dispose(); newMat = roofMaterial(kind, photo, cov.swatch); newMesh.material = newMat; lastKind = kind; }
      newMat.color.set(cov.swatch);
    }
    if (newMesh) newMesh.visible = showNew;
    if (nowMesh) nowMesh.visible = !showNew && !roofOnly;
    // bestaande goten in zink; een nieuwe keuze toont meteen de nieuwe kleur
    gutterMat.color.set(goot?.swatch ?? '#8d949b'); gutterMat.metalness = goot?.id === 'pvc' ? 0.1 : 0.7;
    tFrameMat.color.set(kleur?.swatch ?? '#efeee9');
  };

  /** Met de renderer erbij: echte lucht (zon, nevel aan de horizon) als achtergrond en als weerspiegeling. */
  const setup = (r: THREE.WebGLRenderer) => {
    const env = skyEnv(r);
    scene.background = env; scene.backgroundIntensity = SKY.bg; scene.backgroundBlurriness = 0.02;
    // licht en weerspiegeling uit een echte luchtfoto (HDRI van een park), anders uit de berekende lucht
    const hdr = ps.looks.hdr ? hdrEnv(r, ps.looks.hdr) : null;
    scene.environment = hdr ?? env; scene.environmentIntensity = hdr ? SKY.hdr : SKY.env;
    hemi.intensity = SKY.hemi; sun.intensity = SKY.sunI;
  };

  return { scene, target, view: view ?? new THREE.Vector3(25, 30, 35), size, found: data.target >= 0, apply, setup, onlyRoof };
}
