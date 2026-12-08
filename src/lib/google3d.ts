// Echt 3D-beeld van Google (Photorealistic 3D Tiles): het echte huis van de klant, zoals in Google Earth.
// Het huis staat in het midden op een sokkel (zoals een maquette); de buurt eromheen wordt stiller en grijzer,
// zodat de focus op het huis van de klant ligt. Het nieuwe dak (keuze van de klant) wordt erop gelegd.
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, ReorientationPlugin, TileCompressionPlugin, UnloadTilesPlugin } from '3d-tiles-renderer/plugins';

/** Sleutel voor de Map Tiles API van Google (ingebakken bij het bouwen; zonder sleutel: eigen 3D-model). */
export const GOOGLE_KEY: string = (import.meta.env?.VITE_GOOGLE_MAPS_KEY as string | undefined) ?? '';

export interface GoogleView {
  group: THREE.Group;
  /** Elke frame: tegels bijladen voor deze camera. */
  update: () => void;
  /** Tekst die onder het beeld moet staan (bron en copyright). */
  credits: () => string;
  dispose: () => void;
}

const DEG = Math.PI / 180;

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
  tiles.errorTarget = opts.phone ? 10 : 6;
  tiles.setCamera(camera);
  tiles.setResolutionFromRenderer(camera, renderer);

  // Google: x = west, z = noord. Scène: x = oost, -z = noord (kaartraster). Eerst 180° draaien, dan het rasterverschil.
  const group = new THREE.Group();
  const turn = new THREE.Group(); turn.rotation.y = Math.PI - opts.grid;
  turn.add(tiles.group); group.add(turn);

  // sokkel onder de maquette
  const base = new THREE.Mesh(new THREE.CylinderGeometry(focus.radius, focus.radius + 0.6, 4, 96, 1, false),
    new THREE.MeshStandardMaterial({ color: '#141b2a', roughness: 0.85, metalness: 0.1 }));
  base.position.set(focus.x, -2.35, focus.z); base.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(focus.radius + 0.05, 0.07, 8, 160), new THREE.MeshStandardMaterial({ color: '#c8a56b', metalness: 0.8, roughness: 0.3 }));
  rim.rotation.x = Math.PI / 2; rim.position.set(focus.x, -0.32, focus.z);
  group.add(base, rim);

  // maquette: buiten de straal niets; verder dan het huis stiller (donkerder en grijzer)
  const uniforms = { uC: { value: new THREE.Vector2(focus.x, focus.z) }, uR: { value: focus.radius }, uF: { value: focus.sharp } };
  const patch = (m: THREE.Material) => {
    if (m.userData.aybFocus) return; m.userData.aybFocus = true;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = 'varying vec3 vGW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vGW;\nuniform vec2 uC;\nuniform float uR;\nuniform float uF;\n' + sh.fragmentShader
        .replace('void main() {', 'void main() {\n  float gd = length(vGW.xz - uC);\n  if (gd > uR) discard;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  float far = smoothstep(uF, uF + 16.0, gd);
  vec3 grey = vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, grey, 0.45 * far) * mix(1.0, 0.62, far);`);
    };
    m.customProgramCacheKey = () => 'ayb-focus';
    m.needsUpdate = true;
  };
  const onModel = (e: { scene: THREE.Object3D }) => {
    e.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.receiveShadow = true; (Array.isArray(o.material) ? o.material : [o.material]).forEach(patch); } });
  };
  tiles.addEventListener('load-model', onModel as never);

  let failed = false;
  const fail = (why: string) => { if (failed) return; failed = true; opts.onFail(why); };
  tiles.addEventListener('load-error', ((e: { tile: unknown; error: Error }) => { if (!e.tile) fail(String(e.error?.message ?? e.error)); }) as never);

  // hoogte afstemmen: het echte dak (Google) en het dak uit de hoogtekaart op dezelfde punten vergelijken
  const ray = new THREE.Raycaster();
  let tries = 0, misses = 0, ready = false;
  const align = () => {
    if (failed || tries > 6) return;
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
    if (diffs.length) {
      diffs.sort((a, b) => a - b);
      const d = diffs[diffs.length >> 1];
      if (Math.abs(d) > 0.03) turn.position.y -= d;
    }
    if (!ready) { ready = true; opts.onReady?.(); }
  };
  tiles.addEventListener('tiles-load-end', align as never);

  return {
    group,
    update: () => { camera.updateMatrixWorld(); tiles.setResolutionFromRenderer(camera, renderer); tiles.update(); },
    credits: () => {
      const a = tiles.getAttributions().filter((x) => x.type === 'string').map((x) => String(x.value));
      return ['Google', ...a].join(' · ');
    },
    dispose: () => {
      tiles.removeEventListener('load-model', onModel as never);
      tiles.dispose();
      base.geometry.dispose(); (base.material as THREE.Material).dispose();
      rim.geometry.dispose(); (rim.material as THREE.Material).dispose();
    },
  };
}
