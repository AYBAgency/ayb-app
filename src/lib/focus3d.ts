// Maquette-look: enkel het huis van de klant en zijn directe omgeving, op een sokkel.
// Alles verder dan `radius` valt weg; vanaf `sharp` meter van het huis wordt het grijzer en donkerder.
import * as THREE from 'three';

export interface Focus { x: number; z: number; radius: number; sharp: number }
export type FocusUniforms = { uC: { value: THREE.Vector2 }; uR: { value: number }; uF: { value: number } };

export function focusUniforms(f: Focus): FocusUniforms {
  return { uC: { value: new THREE.Vector2(f.x, f.z) }, uR: { value: f.radius }, uF: { value: f.sharp } };
}

/** Past het materiaal aan (één keer): wegknippen buiten de straal, omgeving stiller. */
export function focusMaterial(m: THREE.Material, u: FocusUniforms) {
  if (m.userData.aybFocus) return; m.userData.aybFocus = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    if (!sh.vertexShader.includes('#include <project_vertex>') || !sh.fragmentShader.includes('#include <dithering_fragment>')) return;
    sh.vertexShader = 'varying vec3 vGW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vGW;\nuniform vec2 uC;\nuniform float uR;\nuniform float uF;\n' + sh.fragmentShader
      .replace('void main() {', 'void main() {\n  float gd = length(vGW.xz - uC);\n  if (gd > uR) discard;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  float far = smoothstep(uF, uF + 12.0, gd);
  vec3 grey = vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, grey, 0.55 * far) * mix(1.0, 0.55, far);`);
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (key ? key() : '') + '|ayb-focus';
  m.needsUpdate = true;
}

export function focusObject(o: THREE.Object3D, u: FocusUniforms, skip?: (o: THREE.Object3D) => boolean) {
  o.traverse((x) => {
    if (skip?.(x)) return;
    if (x instanceof THREE.Mesh || x instanceof THREE.Points || x instanceof THREE.Line) (Array.isArray(x.material) ? x.material : [x.material]).forEach((mm: THREE.Material) => focusMaterial(mm, u));
  });
}

/** Donkere sokkel met gouden rand onder de maquette. */
export function pedestal(f: Focus, top = -0.3) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(f.radius, f.radius + 0.6, 4, 96), new THREE.MeshStandardMaterial({ color: '#141b2a', roughness: 0.85, metalness: 0.1 }));
  base.position.set(f.x, top - 2.02, f.z); base.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(f.radius + 0.05, 0.07, 8, 160), new THREE.MeshStandardMaterial({ color: '#c8a56b', metalness: 0.8, roughness: 0.3 }));
  rim.rotation.x = Math.PI / 2; rim.position.set(f.x, top, f.z);
  g.add(base, rim);
  return g;
}
