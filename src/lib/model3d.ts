// 3D-maquette van de werf, opgebouwd uit de opmeting en de keuzes van de klant.
import * as THREE from 'three';
import type { Account, Customer } from '../store';
import { roofSketch } from './roofSketch';
import { CATALOG } from '../data/catalog';
import { points, type Room } from './survey';
import { buildSite, siteFor, type PreparedSite } from './site3d';

/* ---------- textuurtjes, getekend op een canvas ---------- */
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const brick = (rep: [number, number]) => canvasTex(128, 64, (g) => {
  g.fillStyle = '#d9d2c6'; g.fillRect(0, 0, 128, 64);
  for (let r = 0; r < 8; r++) for (let i = -1; i < 4; i++) {
    const x = i * 40 + (r % 2 ? 20 : 0);
    g.fillStyle = `hsl(${12 + Math.random() * 8},${45 + Math.random() * 15}%,${36 + Math.random() * 10}%)`;
    g.fillRect(x + 1, r * 8 + 1, 38, 6);
  }
}, rep);
const tiles = (color: string, rep: [number, number], slate: boolean) => canvasTex(128, 128, (g) => {
  g.fillStyle = color; g.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++) {
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, r * 16 + 13, 128, 3);
    for (let i = 0; i < (slate ? 6 : 5); i++) {
      const w = 128 / (slate ? 6 : 5), x = i * w + (r % 2 ? w / 2 : 0);
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(x, r * 16, w - 2, 13);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + w - 2, r * 16, 2, 13);
    }
  }
}, rep);
const grass = () => canvasTex(128, 128, (g) => {
  g.fillStyle = '#4c7a37'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,60,20' : '120,170,80'},.25)`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
}, [40, 40]);
const paving = (color: string, rep: [number, number]) => canvasTex(64, 64, (g) => {
  g.fillStyle = color; g.fillRect(0, 0, 64, 64); g.strokeStyle = 'rgba(0,0,0,.25)';
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, 64); g.moveTo(0, i * 16); g.lineTo(64, i * 16); g.stroke(); }
}, rep);

/** Kleur van de gekozen optie (swatch) van een keuzegroep. */
function choice(account: Account, c: Customer, group: string) {
  const g = CATALOG[account.trade].find((x) => x.id === group);
  const o = g?.options.find((x) => x.id === c.wishes?.[group]);
  return o;
}

const mat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b;
}
function tree(x: number, z: number, s = 1) {
  const g = new THREE.Group();
  g.add(box(0.25 * s, 2 * s, 0.25 * s, mat({ color: '#5a3f2a' }), 0, s, 0));
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4 * s, 12, 10), mat({ color: '#2f5a2a' })); crown.position.y = 2.8 * s; crown.castShadow = true; g.add(crown);
  g.position.set(x, 0, z); return g;
}

export interface Model { scene: THREE.Scene; size: number; target: THREE.Vector3; kind: 'huis' | 'ruimtes' | 'echt'; view?: THREE.Vector3;
  /** Alleen bij het echte huis: keuzes van de klant toepassen zonder het beeld opnieuw te bouwen. */
  apply?: (c: Customer, nieuw: boolean) => void;
  /** Alleen bij het echte huis: lucht en weerspiegelingen met deze renderer maken. */
  setup?: (r: THREE.WebGLRenderer) => void;
  /** Alleen bij het echte huis: enkel het nieuwe dak tonen (bovenop het 3D-beeld van Google). */
  onlyRoof?: (hide?: boolean) => { now: THREE.Mesh | null; nieuw: THREE.Mesh | null } }

/** Binnenwerk (vloer, schilder) toont de ruimtes; al de rest het echte huis als er een luchtfoto is. */
export const wantsSite = (account: Account, c: Customer) => {
  const inside = (c.survey?.rooms ?? []).some((r) => r.closed && r.walls.length >= 3 && r.area === 'binnen');
  return !(account.trade !== 'dak' && inside) && c.lat != null && c.lon != null;
};

export function buildModel(account: Account, c: Customer, site?: PreparedSite | null, opts: { nieuw?: boolean } = {}): Model {
  if (site && wantsSite(account, c)) {
    const m = buildSite(account, site, account.trade === 'dak' ? roofSketch(site.data, 'pannen', c.ridge) : null);
    m.apply(c, opts.nieuw !== false);
    return { scene: m.scene, size: m.size * 1.5 + 16, target: m.target, kind: 'echt', view: m.view, apply: m.apply, setup: m.setup, onlyRoof: m.onlyRoof };
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bcd3e6');
  scene.fog = new THREE.Fog('#bcd3e6', 60, 140);
  scene.add(new THREE.HemisphereLight('#eaf2ff', '#4a5a3a', 1.1));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2); sun.position.set(18, 30, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 }); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat({ map: grass() })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const rooms = (c.survey?.rooms ?? []).filter((r) => r.closed && r.walls.length >= 3);
  const inside = rooms.filter((r) => r.area === 'binnen');
  if (account.trade !== 'dak' && inside.length) return roomsModel(account, c, scene, inside);
  return houseModel(account, c, scene, rooms.filter((r) => r.area !== 'binnen'));
}

/* ---------- woning met dak (dakwerken, ramen, tuin) ---------- */
function houseModel(account: Account, c: Customer, scene: THREE.Scene, gardens: Room[]): Model {
  const faces = (c.survey?.roof ?? []).filter((f) => f.covering !== 'plat');
  const f0 = faces[0];
  const slope = f0 ? f0.slope : 40, rad = (slope * Math.PI) / 180;
  const L = f0 ? Math.max(...faces.map((f) => f.width)) : 10;
  const run = f0 ? f0.length * Math.cos(rad) : 4.2;
  const D = Math.max(5, run * 2 - 0.6), H = 5.6, rise = Math.tan(rad) * (D / 2);
  const house = new THREE.Group();
  const wall = mat({ map: brick([L / 2.2, H / 1.1]) });
  house.add(box(L, H, D, wall, 0, H / 2, 0));
  // topgevels
  const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, rise)]);
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(tri), mat({ map: brick([D / 2.2, rise / 1.1]), side: THREE.DoubleSide }));
    g.rotation.y = Math.PI / 2; g.position.set((s * L) / 2, H, 0); g.castShadow = true; house.add(g);
  }
  // dak
  const cov = choice(account, c, 'bedekking');
  const roofColor = cov?.swatch ?? (f0?.covering === 'leien' ? '#3c4552' : '#9b3d26');
  const slate = /lei/i.test(cov?.label ?? f0?.covering ?? '');
  const slopeLen = D / 2 / Math.cos(rad) + 0.45;
  const roofMat = mat({ map: tiles(roofColor, [L / 1.4, slopeLen / 1.2], slate), roughness: 0.7 });
  for (const s of [-1, 1]) {
    const p = box(L + 0.6, 0.12, slopeLen, roofMat);
    p.rotation.x = s * rad; p.position.set(0, H + rise / 2 - 0.05, (s * D) / 4 + s * 0.1);
    house.add(p);
  }
  house.add(box(L + 0.65, 0.2, 0.25, mat({ color: roofColor }), 0, H + rise + 0.02, 0)); // nok
  house.add(box(0.7, 1.6, 0.7, wall, L * 0.28, H + rise * 0.75, -D * 0.12)); // schouw
  // goten
  const goot = choice(account, c, 'goten');
  const gootColor = goot?.swatch ?? '#8d949b';
  for (const s of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, L + 0.6, 10), mat({ color: gootColor, metalness: 0.6, roughness: 0.4 }));
    g.rotation.z = Math.PI / 2; g.position.set(0, H - 0.05, s * (D / 2 + 0.38)); house.add(g);
    house.add(box(0.1, H, 0.1, mat({ color: gootColor, metalness: 0.6 }), L / 2 - 0.2, H / 2, s * (D / 2 + 0.38)));
  }
  // ramen en deur (voorgevel z = +D/2)
  const frame = choice(account, c, 'kleur')?.swatch ?? '#f2f2ee';
  const glass = mat({ color: '#6f8ea6', metalness: 0.3, roughness: 0.1, emissive: '#1b2836' });
  const frameMat = mat({ color: frame });
  const nWin = Math.max(2, Math.floor(L / 3));
  for (let i = 0; i < nWin; i++) {
    const x = -L / 2 + (L / nWin) * (i + 0.5);
    for (const y of [1.5, 4.1]) {
      if (y === 1.5 && i === Math.floor(nWin / 2)) { house.add(box(1.05, 2.15, 0.12, frameMat, x, 1.1, D / 2 + 0.02)); house.add(box(0.85, 2, 0.14, mat({ color: '#3b2a1e' }), x, 1.05, D / 2 + 0.03)); continue; }
      house.add(box(1.3, 1.45, 0.1, frameMat, x, y, D / 2 + 0.02));
      house.add(box(1.1, 1.25, 0.12, glass, x, y, D / 2 + 0.03));
      house.add(box(1.3, 1.45, 0.1, frameMat, x, y, -D / 2 - 0.02));
      house.add(box(1.1, 1.25, 0.12, glass, x, y, -D / 2 - 0.03));
    }
  }
  scene.add(house);
  // erf: pad, oprit, haag, bomen, straat
  const front = D / 2;
  scene.add(box(1.2, 0.04, 6, mat({ map: paving('#9a968e', [2, 10]) }), 0, 0.02, front + 3));
  const drive = choice(account, c, 'verharding');
  scene.add(box(3.2, 0.04, 7, mat({ map: paving(drive?.swatch ?? '#7f7d78', [5, 11]) }), L / 2 + 2.5, 0.02, front + 3));
  scene.add(box(L + 14, 0.05, 6, mat({ color: '#3a3d42' }), 0, 0.025, front + 9));
  scene.add(box(L + 14, 0.08, 1.6, mat({ color: '#b9b4aa' }), 0, 0.04, front + 6.3));
  for (const s of [-1, 1]) scene.add(box(0.7, 1.1, 10, mat({ color: '#35562b' }), s * (L / 2 + 5.5), 0.55, 0));
  scene.add(tree(-L / 2 - 3, -D / 2 - 3, 1.1), tree(L / 2 + 4, -D / 2 - 5, 0.9), tree(-L / 2 - 6, front + 2, 0.8));
  // tuinzones uit de opmeting
  let gx = -L / 2;
  for (const g of gardens) {
    const pts = points(g.walls); const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.y)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat({ map: paving(drive?.swatch ?? '#a09a8e', [0.5, 0.5]) }));
    m.rotation.x = Math.PI / 2; m.position.set(gx, 0.03, -D / 2 - 1); m.receiveShadow = true; scene.add(m);
    gx += Math.max(...pts.map((p) => p.x)) + 1;
  }
  const size = Math.max(L, D) * 1.6 + 6;
  return { scene, size, target: new THREE.Vector3(0, H / 2, 0), kind: 'huis' };
}

/* ---------- ruimtes zonder plafond (vloer, schilder, ramen binnen) ---------- */
function roomsModel(account: Account, c: Customer, scene: THREE.Scene, rooms: Room[]): Model {
  const floor = choice(account, c, 'vloer');
  const walls = choice(account, c, 'wanden');
  const wallMat = mat({ color: walls?.id === 'schilderen' ? '#ece6da' : '#f4f1ea', side: THREE.DoubleSide });
  const floorMat = mat({ map: paving(floor?.swatch ?? '#c2b8a6', [1, 1]) });
  const glass = mat({ color: '#88a8c0', metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.7 });
  let ox = 0, maxD = 0, maxH = 0;
  for (const r of rooms) {
    const pts = points(r.walls), minX = Math.min(...pts.map((p) => p.x)), minY = Math.min(...pts.map((p) => p.y));
    const P = pts.map((p) => ({ x: p.x - minX + ox, z: p.y - minY }));
    const h = r.height || 2.6; maxH = Math.max(maxH, h);
    const shape = new THREE.Shape(P.map((p) => new THREE.Vector2(p.x, p.z)));
    const fl = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMat); fl.rotation.x = Math.PI / 2; fl.position.y = 0.02; fl.receiveShadow = true; scene.add(fl);
    r.walls.forEach((w, i) => {
      const a = P[i], b = P[(i + 1) % P.length]; const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 0.01) return;
      const ang = Math.atan2(b.z - a.z, b.x - a.x);
      const seg = box(len, h, 0.15, wallMat, (a.x + b.x) / 2, h / 2, (a.z + b.z) / 2); seg.rotation.y = -ang; scene.add(seg);
      for (const o of r.openings.filter((x) => x.wallId === w.id)) {
        const t = (o.offset + o.width / 2) / len, cx = a.x + (b.x - a.x) * t, cz = a.z + (b.z - a.z) * t;
        const y = o.kind === 'deur' ? o.height / 2 : 0.9 + o.height / 2;
        const g = box(o.width, o.height, 0.2, o.kind === 'deur' ? mat({ color: '#7a5a3a' }) : glass, cx, y, cz); g.rotation.y = -ang; scene.add(g);
      }
    });
    const w = Math.max(...P.map((p) => p.x)) - ox; ox += w + 0.4; maxD = Math.max(maxD, Math.max(...P.map((p) => p.z)));
  }
  scene.background = new THREE.Color('#d8e3ec');
  const size = Math.max(ox, maxD) * 1.4 + 4;
  return { scene, size, target: new THREE.Vector3(ox / 2, maxH / 3, maxD / 2), kind: 'ruimtes' };
}

export function camFor(m: Model, aspect: number) {
  const cam = new THREE.PerspectiveCamera(40, aspect, 0.1, 2000);
  if (m.view) {
    // het huis van de klant vult het beeld, ook op een smalle telefoon (rechtop)
    const dir = m.view.clone().sub(m.target).normalize();
    const vf = (cam.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    const need = m.size * 0.5 + 1.5;
    const dist = Math.max(8, need / Math.tan(Math.min(vf, hf) / 2));
    cam.position.copy(m.target).addScaledVector(dir, dist);
    cam.lookAt(m.target); return cam;
  }
  const d = m.size * (m.kind === 'huis' ? 1.05 : 1.2);
  cam.position.set(m.target.x + d * 0.75, d * (m.kind === 'huis' ? 0.62 : 1.05), m.target.z + d * 0.95);
  cam.lookAt(m.target); return cam;
}

/** Eén gedeelde renderer voor de kleine voorbeelden (anders raakt de tablet zijn WebGL kwijt). */
let thumbR: THREE.WebGLRenderer | null = null;
export async function thumbnail(account: Account, c: Customer, w = 480, h = 300): Promise<string | null> {
  try {
    const site = wantsSite(account, c) ? await siteFor(c) : null;
    thumbR ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    thumbR.setSize(w, h, false); thumbR.shadowMap.enabled = true;
    thumbR.toneMapping = THREE.ACESFilmicToneMapping;
    const m = buildModel(account, c, site); m.setup?.(thumbR);
    thumbR.render(m.scene, camFor(m, w / h));
    const url = thumbR.domElement.toDataURL('image/jpeg', 0.85);
    m.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    return url;
  } catch { return null; }
}
