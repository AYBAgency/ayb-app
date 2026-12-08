import { useEffect, useState } from 'react';
import { loadSite } from '../lib/site';
import { roofSketch, type RoofSketch as Sketch } from '../lib/roofSketch';
import { fmtM, type RoofFace } from '../lib/survey';
import type { Customer } from '../store';
import { t as tx } from '../lib/ui';

/** Haalt de schets van het dak op (uit het geheugen van de tablet als die er al is). */
export function useRoofSketch(customer: Customer) {
  const [sk, setSk] = useState<{ sketch: Sketch; photo: string } | null | undefined>(undefined);
  const { lat, lon, country } = customer;
  useEffect(() => {
    if (lat == null || lon == null) { setSk(null); return; }
    let stop = false, url = '';
    loadSite(lat, lon, country).then((d) => {
      if (stop) return;
      const s = d && roofSketch(d);
      if (!d || !s) { setSk(null); return; }
      url = URL.createObjectURL(d.ortho);
      setSk({ sketch: s, photo: url });
    }, () => { if (!stop) setSk(null); });
    return () => { stop = true; if (url) URL.revokeObjectURL(url); };
  }, [lat, lon, country]);
  return sk;
}

/** Het huis van bovenaf: echte luchtfoto, omtrek in goud en de geschatte nok. */
export function RoofSketchView({ sketch, photo, faces, north }: { sketch: Sketch; photo: string; faces?: RoofFace[]; north?: boolean }) {
  const { angle, center: [cx, cy], long, short, ring, flat } = sketch;
  const m = Math.max(3, short * 0.35), R = 60;
  const deg = north ? 0 : (angle * 180) / Math.PI;
  const c = Math.cos(angle), s = Math.sin(angle);
  // noorden boven (luchtfoto-scherm): vierkant rond het huis
  const half = Math.max(long, short) / 2 + Math.max(6, long * 0.45);
  const vb = north ? `${cx - half} ${-cy - half} ${2 * half} ${2 * half}` : `${cx - long / 2 - m} ${-cy - short / 2 - m} ${long + 2 * m} ${short + 2 * m}`;
  const fs = Math.max(0.55, long / 22);
  return (
    <svg className={north ? 'roof-focus' : 'plan roof-sketch'} viewBox={vb} preserveAspectRatio={north ? 'xMidYMid slice' : 'xMidYMid meet'} role="img" aria-label={tx('Dak van bovenaf')}>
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
      {!north && <><text x={cx} y={-cy + short / 2 + m * 0.62} fontSize={fs} fill="#F3F0E8" textAnchor="middle" fontFamily="IBM Plex Mono">± {fmtM(long, 1)} m</text>
      <text x={cx - long / 2 - m * 0.45} y={-cy} fontSize={fs} fill="#F3F0E8" textAnchor="middle" fontFamily="IBM Plex Mono" transform={`rotate(-90 ${cx - long / 2 - m * 0.45} ${-cy})`}>± {fmtM(short, 1)} m</text>
      <text x={cx - long / 2 - m + fs * 0.5} y={-cy - short / 2 - m + fs * 1.2} fontSize={fs * 0.8} fill="#C8A56B" fontFamily="Manrope" letterSpacing=".08em">
        {faces?.length ? tx('{n} dakvlakken gemeten', { n: faces.length }) : flat ? tx('PLAT DAK · SCHATTING UIT LUCHTFOTO') : tx('ZADELDAK ± {s}° · SCHATTING UIT LUCHTFOTO', { s: sketch.slope })}
      </text></>}
    </svg>
  );
}
