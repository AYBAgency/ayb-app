// Echt 3D-beeld van Google (Photorealistic 3D Tiles): het echte huis van de klant, zoals in Google Earth.
// Het huis staat in het midden op een sokkel (zoals een maquette); de buurt eromheen wordt stiller en grijzer,
// zodat de focus op het huis van de klant ligt. Het nieuwe dak (keuze van de klant) wordt erop gelegd.
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { focusMaterial, focusUniforms, pedestal } from './focus3d';
import { GoogleCloudAuthPlugin, ReorientationPlugin, TileCompressionPlugin, UnloadTilesPlugin } from '3d-tiles-renderer/plugins';

/** Sleutel voor de Map Tiles API van Google (ingebakken bij het bouwen; zonder sleutel: eigen 3D-model). */
export const GOOGLE_KEY: string = (import.meta.env?.VITE_GOOGLE_MAPS_KEY as string | undefined) ?? '';

export interface GoogleView {
  group: THREE.Group;
  /** Elke frame: tegels bijladen voor deze camera. */
  update: () => void;
  /** Tekst die onder het beeld moet staan (bron en copyright). */
  credits: () => string;
  /** Google zichtbaar maken (tot dan laadt het onzichtbaar mee). */
  show: () => void;
  dispose: () => void;
}

const DEG = Math.PI / 180;

// Plekken waar Google enkel een vlakke luchtfoto heeft: onthouden, dan proberen we het daar niet telkens opnieuw.
const noKey = (lat: number, lon: number) => `ayb-g3d-nee:${lat.toFixed(4)},${lon.toFixed(4)}`;
export function noGoogle3d(lat: number, lon: number) {
  try { const t = Number(localStorage.getItem(noKey(lat, lon))); return t > 0 && Date.now() - t < 30 * 864e5; } catch { return false; }
}
/** Hoe lang Google mag laden (de controle op GitHub rendert traag zonder grafische kaart). */
function waitMs() { try { return Number(localStorage.getItem('ayb-g3d-wacht')) || 45000; } catch { return 45000; } }
export function rememberNoGoogle3d(lat: number, lon: number) { try { localStorage.setItem(noKey(lat, lon), String(Date.now())); } catch { /* geen opslag */ } }

/**
 * @param lat,lon  plek van het huis
 * @param ground   geschatte hoogte van de grond boven de ellipsoïde (m), wordt daarna verfijnd
 * @param grid     hoek tussen kaartraster en echt noorden (radialen), zodat het nieuwe dak precies past
 * @param focus    midden van het huis (x, z in de scène) en straal van de maquette
 * @param roofNow  huidig dak uit de hoogtekaart (onzichtbaar), om de hoogte af te stemmen
 */
export function googleView(opts: {
  lat: number; lon: number; ground: number; grid: number;
  focus: { x: number; z: number; radius: number; sharp: number };
  roofNow: THREE.Mesh | null;
  camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; phone: boolean;
  onFail: (why: string) => void; onReady?: () => void;
}): GoogleView {
  const { focus, roofNow, camera, renderer } = opts;
  const tiles = new TilesRenderer();
  tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: GOOGLE_KEY, autoRefreshToken: true }));
  tiles.registerPlugin(new TileCompressionPlugin());
  tiles.registerPlugin(new UnloadTilesPlugin());
  tiles.registerPlugin(new ReorientationPlugin({ lat: opts.lat * DEG, lon: opts.lon * DEG, height: opts.ground }));
  tiles.errorTarget = opts.phone ? 6 : 4;
  try { const et = Number(localStorage.getItem('ayb-g3d-et')); if (et > 0) tiles.errorTarget = et; } catch { /* geen opslag */ }
  tiles.setCamera(camera);
  tiles.setResolutionFromRenderer(camera, renderer);

  // Google: x = west, z = noord. Scène: x = oost, -z = noord (kaartraster). Eerst 180° draaien, dan het rasterverschil.
  const group = new THREE.Group();
  const turn = new THREE.Group(); turn.rotation.y = Math.PI - opts.grid;
  turn.add(tiles.group); group.add(turn);

  const ped = pedestal(focus); group.add(ped); ped.visible = false;
  let shown = false;
  const uniforms = focusUniforms(focus);
  const onModel = (e: { scene: THREE.Object3D }) => {
    e.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.receiveShadow = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm: THREE.Material) => {
      focusMaterial(mm, uniforms);
      // verborgen = wel tekenen (laden, naar de grafische kaart), maar niets zichtbaar op het scherm
      mm.colorWrite = shown; mm.depthWrite = shown;
    }); } });
  };
  tiles.addEventListener('load-model', onModel as never);

  let failed = false;
  const fail = (why: string) => { if (failed) return; failed = true; opts.onFail(why); };
  tiles.addEventListener('load-error', ((e: { tile: unknown; error: Error }) => { if (!e.tile) fail(String(e.error?.message ?? e.error)); }) as never);

  // hoogte afstemmen: het echte dak (Google) en het dak uit de hoogtekaart op dezelfde punten vergelijken
  const ray = new THREE.Raycaster();
  let tries = 0, misses = 0, ready = false, relief = 0;
  const align = () => {
    if (failed || (ready && tries > 6)) return;
    const pts: [number, number][] = [];
    if (roofNow) {
      roofNow.geometry.computeBoundingBox();
      const b = roofNow.geometry.boundingBox!;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, dx = (b.max.x - b.min.x) * 0.22, dz = (b.max.z - b.min.z) * 0.22;
      pts.push([cx, cz], [cx - dx, cz], [cx + dx, cz], [cx, cz - dz], [cx, cz + dz]);
    } else pts.push([focus.x, focus.z]);
    const diffs: number[] = [];
    let hitG = 0;
    group.updateMatrixWorld(true);
    for (const [x, z] of pts) {
      ray.set(new THREE.Vector3(x, 2000, z), new THREE.Vector3(0, -1, 0));
      const g = ray.intersectObject(tiles.group, true)[0];
      if (!g) continue; hitG++;
      if (roofNow) { const s = ray.intersectObject(roofNow, false)[0]; if (s) diffs.push(g.point.y - s.point.y); }
      else diffs.push(g.point.y - 6);
    }
    if (!hitG) { if (++misses > 4) fail('geen 3D-beeld op deze plek'); return; }
    tries++;
    // Op plekken zonder echte 3D-opname geeft Google enkel een vlakke luchtfoto (ziet er 2D uit).
    // Dan liever ons eigen 3D-model: het huis moet duidelijk boven de grond eromheen uitsteken.
    const hy = (x: number, z: number) => { ray.set(new THREE.Vector3(x, 2000, z), new THREE.Vector3(0, -1, 0)); return ray.intersectObject(tiles.group, true)[0]?.point.y; };
    const top = Math.max(...pts.map(([x, z]) => hy(x, z) ?? -1e9));
    const ring: number[] = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, rr = Math.min(focus.radius - 2, focus.sharp + 10); const y = hy(focus.x + Math.cos(a) * rr, focus.z + Math.sin(a) * rr); if (y != null) ring.push(y); }
    if (ring.length) { ring.sort((a, b) => a - b); relief = Math.max(relief, top - ring[Math.floor(ring.length * 0.2)]); }
    let minErr = Infinity, maxDepth = 0;
    tiles.visibleTiles.forEach((t: { geometricError?: number; __depth?: number }) => { minErr = Math.min(minErr, t.geometricError ?? Infinity); maxDepth = Math.max(maxDepth, t.__depth ?? 0); });
    console.info(`[3d] Google reliëf ${relief.toFixed(1)} m top ${top.toFixed(1)} ring ${ring.map((r) => r.toFixed(1)).join('/')} (poging ${tries}, ${tiles.visibleTiles.size} tegels, fijnste ${minErr.toFixed(2)} m, diepte ${maxDepth})`);
    if (diffs.length) {
      diffs.sort((a, b) => a - b);
      const d = diffs[diffs.length >> 1];
      if (Math.abs(d) > 0.03) turn.position.y -= d;
    }
    let force = false; try { force = !!localStorage.getItem('ayb-g3d-force'); } catch { /* */ }
    if (relief < 2.5 && !force) { if (tries >= 2) fail('enkel een vlakke luchtfoto (geen 3D-opname)'); return; }
    if (!ready) { ready = true; console.info('[3d] Google 3D klaar'); opts.onReady?.(); }
  };
  tiles.addEventListener('tiles-load-end', align as never);
  // te lang geen bruikbaar 3D-beeld: eigen 3D-model tonen
  const slow = setTimeout(() => { let force = false; try { force = !!localStorage.getItem('ayb-g3d-force'); } catch { /* */ } if (!ready && !force) { console.info('[3d] Google stand', JSON.stringify((tiles as unknown as { stats: unknown }).stats), tries, misses, relief.toFixed(1)); fail(tries > 0 && relief < 2.5 ? 'enkel een vlakke luchtfoto (geen 3D-opname)' : 'te traag'); } }, waitMs());

  return {
    group,
    update: () => { camera.updateMatrixWorld(); tiles.setResolutionFromRenderer(camera, renderer); tiles.update(); },
    show: () => {
      shown = true; ped.visible = true;
      tiles.group.traverse((o) => { if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm: THREE.Material) => { mm.colorWrite = true; mm.depthWrite = true; }); });
    },
    credits: () => {
      const a = tiles.getAttributions().filter((x) => x.type === 'string').map((x) => String(x.value));
      return ['Google', ...a].join(' · ');
    },
    dispose: () => {
      clearTimeout(slow);
      tiles.removeEventListener('load-model', onModel as never);
      tiles.dispose();
      ped.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    },
  };
}
