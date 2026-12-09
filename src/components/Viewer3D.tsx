import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildModel, camFor, wantsSite, type Model } from '../lib/model3d';
import { siteFor, SKY, type PreparedSite } from '../lib/site3d';
import { siteSource, gridAngle } from '../lib/site';
import { GOOGLE_KEY, googleView, noGoogle3d, rememberNoGoogle3d, type GoogleView } from '../lib/google3d';
import { focusObject, focusUniforms, pedestal, type Focus } from '../lib/focus3d';
import { roofSketch } from '../lib/roofSketch';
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
  // echt 3D-beeld van Google: aan als er een sleutel is en het een echt adres is (niet de verzonnen voorbeeldwijk)
  const [google, setGoogle] = useState<'uit' | 'laden' | 'klaar'>('laden');
  const [credits, setCredits] = useState('');
  // vaste standpunten: voorkant (straatkant), achterkant, van boven
  const [view, setView] = useState<'voor' | 'achter' | 'boven'>('voor');
  const viewNow = useRef<'voor' | 'achter' | 'boven'>('voor'); viewNow.current = view;
  const goView = useRef<((v: 'voor' | 'achter' | 'boven') => void) | null>(null);
  const [hasViews, setHasViews] = useState(false);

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
  const useGoogle = isReal && !!GOOGLE_KEY && !site!.data.example && google !== 'uit' && customer.lat != null && customer.lon != null && !noGoogle3d(customer.lat, customer.lon);
  const key = JSON.stringify(isReal ? [account.trade, 'echt', useGoogle, google === 'klaar', customer.ridge?.parts ?? null] : [customer.survey, customer.wishes, account.trade, nieuw]);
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
    // het huis van de klant: midden, lange zijde en de richting van de voorkant (uit de dakvlakken of de luchtfoto)
    const sk = m.kind === 'echt' && site ? roofSketch(site.data, 'pannen', customer.ridge) : null;
    let front: THREE.Vector3 | null = null, focus: Focus | null = null;
    if (sk) {
      const roof = customer.survey?.roof ?? [];
      const fs = roof.find((f) => f.spot && /voor|front|avant/i.test(f.name))?.spot ?? roof.find((f) => f.spot)?.spot ?? sk.faces.find((f) => f.spot)?.spot;
      const [cx, cy] = sk.center;
      if (fs) { const v = new THREE.Vector3(fs[0] - cx, 0, -(fs[1] - cy)); if (v.lengthSq() > 0.01) front = v.normalize(); }
      focus = { x: m.target.x, z: m.target.z, radius: Math.max(17, Math.max(sk.long, sk.short) / 2 + 11), sharp: Math.max(sk.long, sk.short) / 2 + 1.5 };
    }
    // eerst altijd ons eigen 3D-huis op een sokkel: de klant ziet meteen iets
    let ownPed: THREE.Object3D | null = null;
    if (focus && !(useGoogle && google === 'klaar')) {
      focusObject(m.scene, focusUniforms(focus));
      ownPed = pedestal(focus); ownPed.userData.noAO = true; m.scene.add(ownPed);
      m.scene.fog = null;
    }
    // Google 3D laadt onzichtbaar op de achtergrond en neemt pas over als er echt 3D is
    let g: GoogleView | null = null, gOn = false;
    if (useGoogle && site && m.onlyRoof) {
      const roofs = m.onlyRoof(false);
      const d = site.data, h0 = d.dtm[(d.n >> 1) * d.n + (d.n >> 1)];
      const lat = customer.lat!, lon = customer.lon!;
      // grond boven de ellipsoïde ≈ hoogte boven zeeniveau + geoïde (België en Nederland: ±44 m)
      const gv: GoogleView = googleView({
        lat, lon, ground: h0 + 44, grid: gridAngle(lat, lon, customer.country),
        // Google: ruimer beeld (zoals Google Earth van op ±50 m), het huis scherp in het midden
        focus: focus ? { ...focus, radius: Math.max(34, focus.radius + 14), sharp: focus.sharp + 4 } : { x: m.target.x, z: m.target.z, radius: 40, sharp: 10 }, roofNow: roofs.now,
        camera: cam, renderer: r, phone,
        onFail: (why) => {
          console.warn('[3d] Google 3D niet beschikbaar:', why);
          if (/vlakke/.test(why)) rememberNoGoogle3d(lat, lon);
          // eigen huis blijft gewoon staan; Google opruimen buiten de laad-gebeurtenis
          if (gOn) { setGoogle('uit'); return; }
          if (g === gv) { g = null; setTimeout(() => { m.scene.remove(gv.group); gv.dispose(); }, 0); }
        },
        // er is echt 3D: opnieuw opbouwen in Google-stand (het eigen huis stond er intussen al)
        onReady: () => { if (g === gv && !gOn) setGoogle('klaar'); },
      });
      g = gv;
      m.scene.add(gv.group);
      if (google === 'klaar') {
        gOn = true; m.onlyRoof();
        if (ownPed) m.scene.remove(ownPed);
        gv.show();
        m.scene.fog = new THREE.Fog(SKY.fog, 90, 260);
      }
    }
    // echt huis: schaduw in hoeken en tegen muren (ambient occlusion), randen glad (MSAA)
    let comp: EffectComposer | null = null, ao: GTAOPass | null = null;
    // op een telefoon zonder zware nabewerking: minder geheugen, geen vastlopers
    if (m.kind === 'echt' && !phone && !g && !focus) {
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
    if (camState.current && m.kind === 'echt' && !gOn) { cam.position.copy(camState.current.pos); ctl.target.copy(camState.current.target); }
    // standpunt: voorkant, achterkant of van boven, met een korte vlucht ernaartoe
    let fly: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; t0: number } | null = null;
    const spot = (v: 'voor' | 'achter' | 'boven') => {
      if (!front || !sk) return null;
      const el2 = v === 'boven' ? 1.2 : gOn ? 0.4 : 0.52, dir = v === 'achter' ? front.clone().negate() : front.clone();
      const vf = (cam.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
      // Google 3D is van dichtbij wazig: verder weg, zodat huis en buurt als maquette in beeld staan
      const dist = gOn ? Math.max(36, (Math.max(sk.long, sk.short) / 2 + 14) / Math.tan(Math.min(vf, hf) / 2)) : Math.max(16, (Math.max(sk.long, sk.short) / 2 + 7) / Math.tan(Math.min(vf, hf) / 2));
      return m.target.clone().addScaledVector(dir, Math.cos(el2) * dist).add(new THREE.Vector3(0, Math.sin(el2) * dist, 0));
    };
    goView.current = (v) => { const to = spot(v); if (to) fly = { from: cam.position.clone(), to, tFrom: ctl.target.clone(), t0: performance.now() }; };
    if (front && (!camState.current || gOn)) { const p0 = spot(gOn ? viewNow.current : 'voor'); if (p0) cam.position.copy(p0); }
    setHasViews(!!front);
    if (focus) ctl.maxDistance = gOn ? 140 : Math.max(30, focus.radius * 2.2);
    ctl.update();
    const size = () => { const w = el.clientWidth; r.setSize(w, height); comp?.setSize(w, height); cam.aspect = w / height; cam.updateProjectionMatrix(); };
    size(); const ro = new ResizeObserver(size); ro.observe(el);
    let raf = 0, n = 0; const loop = () => {
      if (fly) { const k = Math.min(1, (performance.now() - fly.t0) / 750), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        cam.position.lerpVectors(fly.from, fly.to, e); ctl.target.lerpVectors(fly.tFrom, m.target, e); if (k >= 1) fly = null; }
      ctl.update(); if (g) { g.update(); if (++n % 60 === 0) setCredits(g.credits()); } if (comp) comp.render(); else r.render(m.scene, cam); raf = requestAnimationFrame(loop); }; loop();
    return () => {
      model.current = null;
      camState.current = { pos: cam.position.clone(), target: ctl.target.clone() };
      cancelAnimationFrame(raf); if (g) { m.scene.remove(g.group); g.dispose(); } ro.disconnect(); ctl.dispose(); ao?.dispose(); comp?.dispose(); r.dispose(); r.domElement.remove();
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
      {hasViews && site && (
        <div className="v3d-views" role="group" aria-label={t('Standpunt')}>
          {(['voor', 'achter', 'boven'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => { setView(v); goView.current?.(v); }}>
              {v === 'voor' ? t('Voorkant') : v === 'achter' ? t('Achterkant') : t('Boven')}</button>))}
        </div>
      )}
      {!hasViews && <span className="v3d-hint">{t('Sleep om te draaien · knijp om te zoomen')}</span>}
      {site && <span className="v3d-src">{useGoogle && google === 'klaar' ? (credits || 'Google') : siteSource(customer.country, site.data.example, customer.postcode)}</span>}
      {real && site === null && <span className="v3d-src">{t('Geen luchtfoto-gegevens voor dit adres: vereenvoudigd model')}</span>}
    </div>
  );
}
