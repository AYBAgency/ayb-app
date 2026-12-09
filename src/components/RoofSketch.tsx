import { useEffect, useRef, useState } from 'react';
import { loadSite, type SiteData } from '../lib/site';
import { answerWith, roofSketch, type RidgeChoice, type RoofPart, type RoofSketch as Sketch } from '../lib/roofSketch';
import { fmtM, uid, type Covering, type RoofFace } from '../lib/survey';
import { useStore, type Customer } from '../store';
import { t as tx } from '../lib/ui';

/** Haalt de schets van het dak op (uit het geheugen van de tablet als die er al is). */
export function useRoofSketch(customer: Customer) {
  const [site, setSite] = useState<{ d: SiteData; photo: string } | null | undefined>(undefined);
  const { lat, lon, country, postcode } = customer;
  useEffect(() => {
    if (lat == null || lon == null) { setSite(null); return; }
    let stop = false, url = '';
    loadSite(lat, lon, country, postcode).then((d) => {
      if (stop) return;
      if (!d) { setSite(null); return; }
      url = URL.createObjectURL(d.ortho);
      setSite({ d, photo: url });
    }, () => { if (!stop) setSite(null); });
    return () => { stop = true; if (url) URL.revokeObjectURL(url); };
  }, [lat, lon, country, postcode]);
  // de schets volgt meteen de keuze van de vakman (nok draaien, schilddak, plat)
  const key = JSON.stringify(customer.ridge?.parts ?? []);
  const [sk, setSk] = useState<{ sketch: Sketch; photo: string } | null | undefined>(undefined);
  useEffect(() => {
    if (site === undefined) { setSk(undefined); return; }
    const s = site && roofSketch(site.d, 'pannen', customer.ridge);
    setSk(site && s ? { sketch: s, photo: site.photo } : null);
  }, [site, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return sk;
}

/** Dakvlakken uit de schets, klaar voor de meting. */
export function facesFrom(sketch: Sketch, covering: Covering): RoofFace[] {
  return sketch.faces.map(({ part, ...f }) => ({ ...f, name: part ? `${tx('Deel {v}', { v: part })} · ${tx(f.name)}` : tx(f.name), id: uid(), covering: f.covering === 'plat' ? 'plat' : covering }));
}

/** Zolang de vakman de dakvlakken uit de schets niet zelf aanpaste: mee veranderen als hij de nok draait. */
export function useAutoFaces(customer: Customer, sk: { sketch: Sketch } | null | undefined) {
  useEffect(() => {
    const sv = customer.survey;
    if (!sk || !sv?.roofAuto || customer.quote?.signedAt || !sv.roof.length) return;
    const sig = (fs: { name: string; width: number; length: number; slope: number }[]) => fs.map((f) => `${f.width}|${f.length}|${f.slope}`).join(';');
    const next = facesFrom(sk.sketch, sv.roof.find((f) => f.covering !== 'plat')?.covering ?? 'pannen');
    if (sig(next) === sig(sv.roof)) return;
    useStore.getState().updateCustomer(customer.id, { survey: { ...sv, roof: next, updatedAt: Date.now() } });
  }, [sk]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Vlakken zonder plek op de foto: als het aantal klopt met de schets, de plekken van de schets gebruiken (in volgorde). */
export function withSpots(faces: RoofFace[], sketch?: Sketch | null): RoofFace[] {
  if (!sketch) return faces;
  const free = sketch.faces.filter((f) => f.spot);
  if (faces.length !== free.length) return faces;
  return faces.map((f, i) => (f.spot ? f : { ...f, spot: free[i].spot }));
}

/** Het huis van bovenaf: echte luchtfoto, omtrek in goud en de geschatte nok.
 * Met `faces`: elk dakvlak met zijn nummer op het huis, zodat de klant ziet welk vlak welk is.
 * Met `onSpot`: tikken op de foto zet het nummer van het gekozen vlak op die plek. */
export function RoofSketchView({ sketch, photo, faces, north, numbers, active, onSpot }: {
  sketch: Sketch; photo: string; faces?: RoofFace[]; north?: boolean; numbers?: boolean; active?: string | null;
  onSpot?: (spot: [number, number]) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const { angle, center: [cx, cy], long, short, ring, flat } = sketch;
  const m = Math.max(3, short * 0.35), R = 60;
  const deg = north ? 0 : (angle * 180) / Math.PI;
  // noorden boven (luchtfoto-scherm): vierkant rond het huis
  const half = Math.max(long, short) / 2 + Math.max(6, long * 0.45);
  const vb = north ? `${cx - half} ${-cy - half} ${2 * half} ${2 * half}` : `${cx - long / 2 - m} ${-cy - short / 2 - m} ${long + 2 * m} ${short + 2 * m}`;
  const fs = Math.max(0.55, long / 22);
  // punt van de kaart (oost, noord) naar het scherm, en terug (de foto is gedraaid zodat de nok horizontaal ligt)
  const rad = (deg * Math.PI) / 180, rc = Math.cos(rad), rs = Math.sin(rad);
  const toSvg = (x: number, y: number): [number, number] => { const dx = x - cx, dy = -y + cy; return [cx + dx * rc - dy * rs, -cy + dx * rs + dy * rc]; };
  const fromSvg = (X: number, Y: number): [number, number] => { const dx = X - cx, dy = Y + cy; return [cx + dx * rc + dy * rs, -(-cy - dx * rs + dy * rc)]; };
  const tap = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSpot || !svg.current) return;
    const ctm = svg.current.getScreenCTM(); if (!ctm) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const [x, y] = fromSvg(p.x, p.y);
    onSpot([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  };
  const r = Math.max(0.7, long / 26);
  const placed = (numbers && faces ? faces.map((f, i) => ({ f, no: i + 1 })).filter((x) => x.f.spot) : []);
  return (
    <svg ref={svg} className={(north ? 'roof-focus' : 'plan roof-sketch') + (onSpot ? ' tappable' : '')} viewBox={vb} preserveAspectRatio={north ? 'xMidYMid slice' : 'xMidYMid meet'} role="img" aria-label={tx('Dak van bovenaf')} onClick={tap}>
      <defs>
        <mask id="rs-focus"><rect x={cx - 200} y={-cy - 200} width={400} height={400} fill="#fff" />
          <polygon points={ring.map(([x, y]) => `${x},${-y}`).join(' ')} fill="#000" /></mask>
      </defs>
      <g transform={`rotate(${deg} ${cx} ${-cy})`}>
        <image href={photo} x={-R} y={-R} width={2 * R} height={2 * R} preserveAspectRatio="none" />
        {/* omgeving donkerder: de focus ligt op het huis */}
        <rect x={cx - 200} y={-cy - 200} width={400} height={400} fill="rgba(5,7,12,.62)" mask="url(#rs-focus)" />
        <polygon points={ring.map(([x, y]) => `${x},${-y}`).join(' ')} fill="none" stroke="#C8A56B" strokeWidth={Math.max(0.08, long / 120)} strokeLinejoin="round" />
        {sketch.parts.length > 1 && sketch.parts.map((p) => <polygon key={'p' + p.no} points={p.rect.map(([x, y]) => `${x},${-y}`).join(' ')} fill="none" stroke="#C8A56B" strokeWidth={Math.max(0.04, long / 260)} strokeDasharray={`${long / 90} ${long / 120}`} opacity={0.55} />)}
        {sketch.parts.filter((p) => p.kind !== 'plat').map((p) => <g key={'r' + p.no}>
          <line x1={p.ridge[0][0]} y1={-p.ridge[0][1]} x2={p.ridge[1][0]} y2={-p.ridge[1][1]}
            stroke={p.sure ? '#F3F0E8' : '#E6C88E'} strokeWidth={Math.max(0.06, long / 160)} strokeDasharray={`${long / 40} ${long / 60}`} opacity={0.9} />
          {p.kind === 'schild' && p.ridge.map(([x, y], k) => { const o = k ? 1 : -1, ax = Math.cos(p.angle), ay = Math.sin(p.angle), nx = -ay, ny = ax, h = p.span / 2;
            return [1, -1].map((sg) => <line key={k + '' + sg} x1={x} y1={-y} x2={x + o * ax * h + sg * nx * h} y2={-(y + o * ay * h + sg * ny * h)} stroke="#F3F0E8" strokeWidth={Math.max(0.04, long / 220)} opacity={0.6} />); })}
        </g>)}
      </g>
      {!numbers && sketch.parts.length > 1 && sketch.parts.map((p) => { const [X, Y] = toSvg(p.mid[0], p.mid[1]); const rr = Math.max(0.6, long / 30);
        return <g key={'n' + p.no} className="rs-part"><circle cx={X} cy={Y} r={rr} fill="#0B0F17" stroke="#C8A56B" strokeWidth={rr * 0.12} opacity={0.9} />
          <text x={X} y={Y + rr * 0.36} fontSize={rr} fill="#E6C88E" textAnchor="middle" fontFamily="IBM Plex Mono" fontWeight={700}>{p.no}</text></g>; })}
      {placed.map(({ f, no }) => {
        const [X, Y] = toSvg(f.spot![0], f.spot![1]); const on = active === f.id;
        return (
          <g key={f.id} className={'rs-no' + (on ? ' on' : '')}>
            {on && <circle cx={X} cy={Y} r={r * 1.75} fill="none" stroke="#F3F0E8" strokeWidth={r * 0.14} opacity={0.9}><animate attributeName="r" values={`${r * 1.35};${r * 1.9};${r * 1.35}`} dur="1.6s" repeatCount="indefinite" /></circle>}
            <circle cx={X} cy={Y} r={r * (on ? 1.25 : 1)} fill={on ? '#E6C88E' : '#C8A56B'} stroke="#0B0F17" strokeWidth={r * 0.12} />
            <text x={X} y={Y + r * 0.38} fontSize={r * (on ? 1.15 : 1)} fill="#0B0F17" textAnchor="middle" fontFamily="IBM Plex Mono" fontWeight={700}>{no}</text>
          </g>);
      })}
      {!north && !numbers && <><text x={cx} y={-cy + short / 2 + m * 0.62} fontSize={fs} fill="#F3F0E8" textAnchor="middle" fontFamily="IBM Plex Mono">± {fmtM(long, 1)} m</text>
      <text x={cx - long / 2 - m * 0.45} y={-cy} fontSize={fs} fill="#F3F0E8" textAnchor="middle" fontFamily="IBM Plex Mono" transform={`rotate(-90 ${cx - long / 2 - m * 0.45} ${-cy})`}>± {fmtM(short, 1)} m</text>
      <text x={cx - long / 2 - m + fs * 0.5} y={-cy - short / 2 - m + fs * 1.2} fontSize={fs * 0.8} fill="#C8A56B" fontFamily="Manrope" letterSpacing=".08em">
        {faces?.length ? tx('{n} dakvlakken gemeten', { n: faces.length }) : flat ? tx('PLAT DAK · SCHATTING UIT LUCHTFOTO') : sketch.parts[0].kind === 'schild' ? tx('SCHILDDAK ± {s}° · SCHATTING UIT LUCHTFOTO', { s: sketch.slope }) : tx('ZADELDAK ± {s}° · SCHATTING UIT LUCHTFOTO', { s: sketch.slope })}
      </text></>}
    </svg>
  );
}

/** Het dak van de klant met genummerde dakvlakken en een korte lijst: voor de offerte en de klantenpagina. */
export function RoofFacesCard({ customer, title, lang }: { customer: Customer; title: string; lang?: (s: string) => string }) {
  const sk = useRoofSketch(customer);
  const faces = customer.survey?.roof ?? [];
  if (!faces.length) return null;
  const T = lang ?? tx;
  const area = (f: RoofFace) => f.width * f.length;
  return (
    <section className="roof-card">
      <div className="sheet-label">{title}</div>
      <div className="roof-card-grid">
        {sk && withSpots(faces, sk.sketch).some((f) => f.spot) && <RoofSketchView sketch={sk.sketch} photo={sk.photo} faces={withSpots(faces, sk.sketch)} numbers />}
        <ol className="roof-card-list">
          {faces.map((f, i) => (
            <li key={f.id}><span className="fno">{i + 1}</span><span>{T(f.name)}</span>
              <span className="mono">{fmtM(f.width, 2)} × {fmtM(f.length, 2)} m · {f.slope}° · {fmtM(area(f))} m²</span></li>))}
        </ol>
      </div>
    </section>
  );
}

/* ---------------- vraag na de luchtfoto: hoe staat de nok? ---------------- */

const KIND_LABEL: Record<string, string> = { zadel: 'Zadeldak', schild: 'Schilddak', lessenaar: 'Lessenaarsdak', plat: 'Plat dak' };

/** Dakvorm van bovenaf, zoals het op de luchtfoto (noorden boven) ligt: twee tinten = twee dakhelften. */
function KindIcon({ kind, angle }: { kind: 'zadel' | 'schild' | 'plat'; angle: number }) {
  const deg = (-angle * 180) / Math.PI;
  const L = '#E6C88E', D = '#8a6f43';
  return (
    <svg viewBox="-16 -16 32 32" width="44" height="44" aria-hidden className="kind-ic">
      <g transform={`rotate(${deg})`} stroke="#0B0F17" strokeWidth="0.6" strokeLinejoin="round">
        {kind === 'zadel' && <><rect x="-13" y="-8" width="26" height="8" fill={L} /><rect x="-13" y="0" width="26" height="8" fill={D} />
          <line x1="-13" y1="0" x2="13" y2="0" stroke="#F3F0E8" strokeWidth="1.4" /></>}
        {kind === 'schild' && <><path d="M-13-8H13L5 0H-5Z" fill={L} /><path d="M-13 8H13L5 0H-5Z" fill={D} /><path d="M-13-8L-5 0L-13 8Z" fill="#b39258" /><path d="M13-8L5 0L13 8Z" fill="#b39258" />
          <line x1="-5" y1="0" x2="5" y2="0" stroke="#F3F0E8" strokeWidth="1.4" /></>}
        {kind === 'plat' && <rect x="-13" y="-8" width="26" height="16" fill="#5d5a52" />}
      </g>
    </svg>
  );
}

/** Richting van de nok in woorden, zoals de vakman ze op de luchtfoto ziet (noorden boven). */
function dirWord(angle: number) {
  let d = ((angle * 180) / Math.PI) % 180; if (d < 0) d += 180;
  return d < 22.5 || d >= 157.5 ? tx('nok horizontaal') : d < 67.5 ? tx('nok schuin ↗') : d < 112.5 ? tx('nok verticaal') : tx('nok schuin ↘');
}

/** Na de luchtfoto: de app stelt per dakdeel de nok en de dakvorm voor; de vakman bevestigt of past aan met één tik. */
export function RidgeQuestion({ customer, sketch, compact }: { customer: Customer; sketch: Sketch; compact?: boolean }) {
  const update = useStore((s) => s.updateCustomer);
  const ans = customer.ridge;
  const locked = !!customer.quote?.signedAt;
  const [open, setOpen] = useState(!ans?.ok);
  useEffect(() => { if (!ans?.ok) setOpen(true); }, [ans?.ok]);
  const pick = (i: number, c: RidgeChoice) => update(customer.id, { ridge: answerWith(sketch, ans, i, c) });
  const confirm = () => { update(customer.id, { ridge: answerWith(sketch, ans, null, null, true) }); setOpen(false); };
  const multi = sketch.parts.length > 1;
  const unsure = sketch.parts.filter((p) => !p.sure).length;
  if (!open) return (
    <div className="ridge-q done">
      <span><b>{tx('Dak bevestigd')}</b> · {sketch.parts.map((p) => tx(KIND_LABEL[p.kind])).join(', ')}</span>
      {!locked && <button className="btn small" onClick={() => setOpen(true)}>{tx('Aanpassen')}</button>}
    </div>
  );
  const current = (p: RoofPart): RidgeChoice => (p.kind === 'plat' ? 'plat' : p.kind === 'schild' ? 'schild' : p.along);
  const uAngle = sketch.angle, vAngle = sketch.angle + Math.PI / 2;
  return (
    <div className={'ridge-q' + (compact ? ' compact' : '')}>
      <div>
        <div className="lbl" style={{ margin: 0 }}>{tx('Hoe staat de nok?')}</div>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          {multi ? tx('Dit dak heeft {n} delen. De app stelt per deel een vorm voor uit de hoogtekaart. Klopt het? Tik anders op de juiste vorm.', { n: sketch.parts.length })
            : tx('De app stelt dit voor uit de hoogtekaart. Klopt het? Tik anders op de juiste vorm.')}
        </p>
        {unsure > 0 && <p className="ridge-warn">{multi ? tx('Bij {n} deel/delen is de app niet zeker: kijk die zeker na.', { n: unsure }) : tx('De app is hier niet zeker: kijk dit even na op de luchtfoto.')}</p>}
      </div>
      {sketch.parts.map((p, i) => {
        const cur = current(p);
        const opts: { c: RidgeChoice; kind: 'zadel' | 'schild' | 'plat'; angle: number; label: string; sub: string }[] = [
          { c: 'u', kind: 'zadel', angle: uAngle, label: p.kind === 'lessenaar' && cur === 'u' ? tx('Lessenaarsdak') : tx('Zadeldak'), sub: dirWord(uAngle) },
          { c: 'v', kind: 'zadel', angle: vAngle, label: p.kind === 'lessenaar' && cur === 'v' ? tx('Lessenaarsdak') : tx('Zadeldak'), sub: dirWord(vAngle) },
          { c: 'schild', kind: 'schild', angle: p.along === 'u' ? uAngle : vAngle, label: tx('Schilddak'), sub: tx('4 schuine vlakken') },
          { c: 'plat', kind: 'plat', angle: uAngle, label: tx('Plat dak'), sub: tx('geen helling') },
        ];
        return (
          <div key={p.no} className="ridge-part">
            {multi && <div className="ridge-no"><i>{p.no}</i><span>{tx('Deel {v}', { v: p.no })}{!p.sure && <em> · {tx('niet zeker')}</em>}</span></div>}
            <div className="ridge-opts" role="radiogroup">
              {opts.map((o) => (
                <button key={o.c} role="radio" aria-checked={cur === o.c} disabled={locked} className={'ridge-opt' + (cur === o.c ? ' on' : '')} onClick={() => pick(i, o.c)}>
                  <KindIcon kind={o.kind} angle={o.angle} />
                  <span className="ro-t"><b>{o.label}</b><small>{cur === o.c && !p.chosen ? tx('voorstel') : o.sub}</small></span>
                </button>))}
            </div>
          </div>);
      })}
      {!locked && <button className="btn primary" onClick={confirm}>{tx('Klopt, zo is het dak')}</button>}
    </div>
  );
}
