import { useEffect, useRef, useState } from 'react';
import { loadSite } from '../lib/site';
import { roofSketch, type RoofSketch as Sketch } from '../lib/roofSketch';
import { fmtM, type RoofFace } from '../lib/survey';
import type { Customer } from '../store';
import { t as tx } from '../lib/ui';

/** Haalt de schets van het dak op (uit het geheugen van de tablet als die er al is). */
export function useRoofSketch(customer: Customer) {
  const [sk, setSk] = useState<{ sketch: Sketch; photo: string } | null | undefined>(undefined);
  const { lat, lon, country, postcode } = customer;
  useEffect(() => {
    if (lat == null || lon == null) { setSk(null); return; }
    let stop = false, url = '';
    loadSite(lat, lon, country, postcode).then((d) => {
      if (stop) return;
      const s = d && roofSketch(d);
      if (!d || !s) { setSk(null); return; }
      url = URL.createObjectURL(d.ortho);
      setSk({ sketch: s, photo: url });
    }, () => { if (!stop) setSk(null); });
    return () => { stop = true; if (url) URL.revokeObjectURL(url); };
  }, [lat, lon, country, postcode]);
  return sk;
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
  const c = Math.cos(angle), s = Math.sin(angle);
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
        {!flat && <line x1={cx - (long / 2) * c} y1={-cy + (long / 2) * s} x2={cx + (long / 2) * c} y2={-cy - (long / 2) * s}
          stroke="#F3F0E8" strokeWidth={Math.max(0.06, long / 160)} strokeDasharray={`${long / 40} ${long / 60}`} opacity={0.85} />}
      </g>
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
        {faces?.length ? tx('{n} dakvlakken gemeten', { n: faces.length }) : flat ? tx('PLAT DAK · SCHATTING UIT LUCHTFOTO') : tx('ZADELDAK ± {s}° · SCHATTING UIT LUCHTFOTO', { s: sketch.slope })}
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
