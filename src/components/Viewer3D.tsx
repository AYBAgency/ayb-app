import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildModel, camFor, wantsSite, type Model } from '../lib/model3d';
import { siteFor, type PreparedSite } from '../lib/site3d';
import { siteSource } from '../lib/site';
import type { Account, Customer } from '../store';
import { t } from '../lib/ui';

/** Draaibare 3D-maquette: slepen om te draaien, knijpen of scrollen om te zoomen.
 * Met een adres: het echte huis en de straat, uit de luchtfoto en de hoogtekaart van de overheid. */
export function Viewer3D({ account, customer, height = 460 }: { account: Account; customer: Customer; height?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const real = wantsSite(account, customer);
  const [site, setSite] = useState<PreparedSite | null | undefined>(real ? undefined : null);
  const [nieuw, setNieuw] = useState(true);
  const camState = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    if (!real) { setSite(null); return; }
    let stop = false; setSite(undefined);
    siteFor(customer).then((s) => { if (!stop) setSite(s); });
    return () => { stop = true; };
  }, [real, customer.lat, customer.lon, customer.country]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasRoofChoice = !!customer.wishes?.bedekking;
  // Het echte huis wordt één keer gebouwd; een andere kleur of "Nu / Nieuw dak" past enkel de materialen aan,
  // zodat het beeld (en de camera) gewoon doorloopt. Het eenvoudige model bouwt opnieuw bij elke keuze.
  const isReal = !!site && real;
  const key = JSON.stringify(isReal ? [account.trade, 'echt'] : [customer.survey, customer.wishes, account.trade, nieuw]);
  const model = useRef<Model | null>(null);
  const latest = useRef({ customer, nieuw }); latest.current = { customer, nieuw };
  useEffect(() => {
    if (site === undefined) return;
    const el = host.current!; let r: THREE.WebGLRenderer;
    try { r = new THREE.WebGLRenderer({ antialias: true }); } catch { el.insertAdjacentHTML('beforeend', t('<p class="muted" style="padding:20px">3D werkt niet op dit toestel.</p>')); return; }
    const phone = Math.min(screen.width, screen.height) < 600;
    r.setPixelRatio(Math.min(phone ? 1.5 : 2, devicePixelRatio)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    el.appendChild(r.domElement);
    const m = buildModel(account, latest.current.customer, site, { nieuw: latest.current.nieuw }); model.current = m;
    m.setup?.(r);
    const cam = camFor(m, el.clientWidth / height);
    // echt huis: schaduw in hoeken en tegen muren (ambient occlusion), randen glad (MSAA)
    let comp: EffectComposer | null = null, ao: GTAOPass | null = null;
    // op een telefoon zonder zware nabewerking: minder geheugen, geen vastlopers
    if (m.kind === 'echt' && !phone) {
      try {
        comp = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
        comp.addPass(new RenderPass(m.scene, cam));
        ao = new GTAOPass(m.scene, cam, 1, 1);
        ao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1.4, thickness: 1.5, scale: 1.25, samples: 12 });
        ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
        // bladeren (doorzichtig tussen de blaadjes) niet meetellen
        const hide = ao.overrideVisibility.bind(ao);
        ao.overrideVisibility = () => { hide(); m.scene.traverse((o) => { if (o.userData.noAO) o.visible = false; }); };
        comp.addPass(ao); comp.addPass(new OutputPass());
      } catch (e) { console.warn('[3d] zonder nabewerking', e); comp = null; }
    }
    const ctl = new OrbitControls(cam, r.domElement); ctl.target.copy(m.target); ctl.enableDamping = true;
    ctl.maxPolarAngle = m.kind === 'echt' ? Math.PI / 2.25 : Math.PI / 2.05; ctl.minDistance = 4; ctl.maxDistance = m.kind === 'echt' ? 75 : m.size * 3;
    if (camState.current && m.kind === 'echt') { cam.position.copy(camState.current.pos); ctl.target.copy(camState.current.target); }
    ctl.update();
    const size = () => { const w = el.clientWidth; r.setSize(w, height); comp?.setSize(w, height); cam.aspect = w / height; cam.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    let raf = 0; const loop = () => { ctl.update(); if (comp) comp.render(); else r.render(m.scene, cam); raf = requestAnimationFrame(loop); }; loop();
    return () => {
      model.current = null;
      camState.current = { pos: cam.position.clone(), target: ctl.target.clone() };
      cancelAnimationFrame(raf); ro.disconnect(); ctl.dispose(); ao?.dispose(); comp?.dispose(); r.dispose(); r.domElement.remove();
      m.scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Line) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, height, site]);

  // keuzes van de klant op het echte huis leggen, zonder opnieuw te beginnen
  const wishKey = JSON.stringify(customer.wishes ?? {});
  useEffect(() => { model.current?.apply?.(customer, nieuw); }, [wishKey, nieuw]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="v3d" ref={host} style={{ height }}>
      {site === undefined && <div className="v3d-load"><div className="globe-mini" /><span>{t('Luchtfoto en hoogtes van het huis ophalen…')}</span></div>}
      {site && hasRoofChoice && (
        <div className="v3d-toggle" role="group" aria-label={t('Dak tonen')}>
          <button className={!nieuw ? 'on' : ''} onClick={() => setNieuw(false)}>{t('Nu')}</button>
          <button className={nieuw ? 'on' : ''} onClick={() => setNieuw(true)}>{t('Nieuw dak')}</button>
        </div>
      )}
      <span className="v3d-hint">{t('Sleep om te draaien · knijp om te zoomen')}</span>
      {site && <span className="v3d-src">{siteSource(customer.country, site.data.example)}</span>}
      {real && site === null && <span className="v3d-src">{t('Geen luchtfoto-gegevens voor dit adres: vereenvoudigd model')}</span>}
    </div>
  );
}
