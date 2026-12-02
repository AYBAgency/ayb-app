import { points, fmtM, type Room } from '../lib/survey';

/** Plattegrond die zich tekent terwijl je meet. */
export function PlanSvg({ room, activeWall, pending }: { room: Room; activeWall?: string; pending?: number | null }) {
  const pts = points(room.walls);
  // voorlopige muur (ingetypt maar nog niet toegevoegd)
  const heading = room.walls.reduce((a, w) => a + w.turn, 0);
  const last = pts[pts.length - 1];
  const ghost = !room.closed && pending ? {
    x: last.x + Math.cos(heading * Math.PI / 180) * pending,
    y: last.y + Math.sin(heading * Math.PI / 180) * pending,
  } : null;

  const all = ghost ? [...pts, ghost] : pts;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const minX = Math.min(...xs, 0), maxX = Math.max(...xs, 1), minY = Math.min(...ys, 0), maxY = Math.max(...ys, 1);
  const span = Math.max(maxX - minX, maxY - minY, 2);
  const pad = span * 0.18;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  const sw = span / 140; // lijndikte
  const fs = span / 26; // tekstgrootte

  return (
    <svg className="plan" viewBox={vb} preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M1 0H0V1" fill="none" stroke="rgba(255,255,255,.05)" strokeWidth={sw / 2} />
        </pattern>
      </defs>
      <rect x={minX - pad * 2} y={minY - pad * 2} width={span * 3} height={span * 3} fill="url(#grid)" />
      {room.closed && <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(200,165,107,.08)" />}
      {room.walls.map((w, i) => {
        const a = pts[i], b = pts[i + 1];
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        // label aan de buitenkant van de ruimte (links van de looprichting bij rechtsaf draaien)
        const nx = Math.sin(ang) * fs * 1.1, ny = -Math.cos(ang) * fs * 1.1;
        let deg = (ang * 180) / Math.PI;
        if (deg > 90 || deg < -90) deg += 180;
        return (
          <g key={w.id}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={w.id === activeWall ? '#C8A56B' : '#F3F0E8'}
              strokeWidth={sw * (w.id === activeWall ? 3 : 2.2)} strokeDasharray={w.auto ? `${sw * 4} ${sw * 3}` : undefined} strokeLinecap="square" />
            <text x={mx + nx} y={my + ny} fontSize={fs} fill={w.auto ? '#9EA5B0' : '#C8A56B'} textAnchor="middle" dominantBaseline="middle"
              transform={`rotate(${deg} ${mx + nx} ${my + ny})`} fontFamily="IBM Plex Mono, monospace">{fmtM(w.length)}</text>
          </g>
        );
      })}
      {room.openings.map((o) => {
        const i = room.walls.findIndex((w) => w.id === o.wallId);
        if (i < 0) return null;
        const a = pts[i], b = pts[i + 1], L = room.walls[i].length || 1;
        const t0 = Math.min(o.offset / L, 1), t1 = Math.min((o.offset + o.width) / L, 1);
        const p0 = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
        const p1 = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
        return (
          <g key={o.id}>
            <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke="#0D121B" strokeWidth={sw * 2.6} />
            <line x1={p0.x} y1={p0.y} x2={p1.x} y2={p1.y} stroke={o.kind === 'raam' ? '#6FC3EE' : '#C8A56B'} strokeWidth={sw * (o.kind === 'raam' ? 1.2 : 1.6)}
              strokeDasharray={o.kind === 'deur' ? `${sw * 2} ${sw * 1.5}` : undefined} />
          </g>
        );
      })}
      {ghost && <line x1={last.x} y1={last.y} x2={ghost.x} y2={ghost.y} stroke="#C8A56B" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 3} ${sw * 2}`} opacity={0.7} />}
      {pts.map((p, i) => (i === 0 || i < pts.length - (room.closed ? 1 : 0)) && <rect key={i} x={p.x - sw * 1.6} y={p.y - sw * 1.6} width={sw * 3.2} height={sw * 3.2} fill={i === 0 ? '#C8A56B' : '#F3F0E8'} />)}
      {!room.closed && <circle cx={last.x} cy={last.y} r={sw * 4} fill="none" stroke="#C8A56B" strokeWidth={sw} className="here" />}
    </svg>
  );
}
