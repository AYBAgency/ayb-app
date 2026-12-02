import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildModel, camFor } from '../lib/model3d';
import type { Account, Customer } from '../store';

/** Draaibare 3D-maquette: slepen om te draaien, knijpen of scrollen om te zoomen. */
export function Viewer3D({ account, customer, height = 460 }: { account: Account; customer: Customer; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([customer.survey, customer.wishes, account.trade]);
  useEffect(() => {
    const el = host.current!; let r: THREE.WebGLRenderer;
    try { r = new THREE.WebGLRenderer({ antialias: true }); } catch { el.innerHTML = '<p class="muted" style="padding:20px">3D werkt niet op dit toestel.</p>'; return; }
    r.setPixelRatio(Math.min(2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(r.domElement);
    const m = buildModel(account, customer);
    const cam = camFor(m, el.clientWidth / height);
    const ctl = new OrbitControls(cam, r.domElement); ctl.target.copy(m.target); ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2.05; ctl.minDistance = 4; ctl.maxDistance = m.size * 3; ctl.update();
    const size = () => { const w = el.clientWidth; r.setSize(w, height); cam.aspect = w / height; cam.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    let raf = 0; const loop = () => { ctl.update(); r.render(m.scene, cam); raf = requestAnimationFrame(loop); }; loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); r.dispose(); r.domElement.remove();
      m.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, height]);
  return <div className="v3d" ref={host} style={{ height }}><span className="v3d-hint">Sleep om te draaien · knijp om te zoomen</span></div>;
}
