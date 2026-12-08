import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import earthUrl from '../assets/tex/aarde.jpg';
import cloudUrl from '../assets/tex/wolken.png';

/**
 * Echte draaiende aardbol (satellietbeeld van de aarde).
 * Zonder doel draait hij rustig rond. Met een doel (lat/lon) draait hij naar dat adres
 * en zoomt hij in; daarna roept hij onDone, en neemt de luchtfoto het over.
 */
export function Globe({ target, onDone, className, still }: { target?: { lat: number; lon: number } | null; onDone?: () => void; className?: string; still?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const goal = useRef(target ?? null);
  const done = useRef(onDone);
  goal.current = target ?? null;
  done.current = onDone;

  useEffect(() => {
    const el = box.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return; } // geen WebGL: niets tonen
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
    const FAR = 3.9, NEAR = 1.4;
    camera.position.set(0, 0, FAR);

    const tl = new THREE.TextureLoader();
    const map = tl.load(earthUrl); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const globe = new THREE.Group();
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.MeshPhongMaterial({ map, shininess: 18, specular: new THREE.Color(0x223344) }));
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, 96, 64), new THREE.MeshLambertMaterial({ map: tl.load(cloudUrl), transparent: true, opacity: 0.55, depthWrite: false }));
    globe.add(earth, clouds);
    // dunne blauwe atmosfeer langs de rand
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 48), new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vN; void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(0.35,0.6,1.0,1.0) * i; }',
    }));
    scene.add(globe, glow);
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-2, 1.4, 3); scene.add(sun);

    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);

    // start: Europa in beeld, licht gekanteld
    globe.rotation.set(0.5, -Math.PI / 2 - 0.08, 0);
    let fly: null | { t0: number; ry0: number; rx0: number; ry1: number; rx1: number } = null;
    let finished = false;
    const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const g = goal.current;
      if (!g || still) {
        if (!still) globe.rotation.y += dt * 0.35;
        else globe.rotation.y += dt * 0.05;
        clouds.rotation.y += dt * 0.02;
      } else if (!fly) {
        // naar het adres draaien: kortste weg plus één extra toer
        const ry1raw = -Math.PI / 2 - (g.lon * Math.PI) / 180;
        const cur = globe.rotation.y;
        let ry1 = ry1raw + Math.round((cur - ry1raw) / (2 * Math.PI)) * 2 * Math.PI;
        if (ry1 - cur < Math.PI) ry1 += 2 * Math.PI;
        fly = { t0: now, ry0: cur, rx0: globe.rotation.x, ry1, rx1: (g.lat * Math.PI) / 180 };
      }
      if (fly) {
        const turn = Math.min(1, (now - fly.t0) / 2200);
        const e = ease(turn);
        globe.rotation.y = fly.ry0 + (fly.ry1 - fly.ry0) * e;
        globe.rotation.x = fly.rx0 + (fly.rx1 - fly.rx0) * e;
        const zoom = Math.min(1, Math.max(0, (now - fly.t0 - 1300) / 1500));
        camera.position.z = FAR + (NEAR - FAR) * ease(zoom);
        clouds.material.opacity = 0.55 * (1 - zoom);
        if (zoom >= 1 && !finished) { finished = true; done.current?.(); }
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mat = m.material as THREE.Material & { map?: THREE.Texture }; if (mat) { mat.map?.dispose(); mat.dispose(); } });
      renderer.dispose(); renderer.domElement.remove();
    };
  }, [still]);

  return <div ref={box} className={'globe3d' + (className ? ' ' + className : '')} aria-hidden />;
}
