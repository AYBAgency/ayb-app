import { useEffect, useRef, useState } from 'react';
import { tr, type Lang } from '../lib/i18n';

/** Handtekening met vinger of pen. Geeft een afbeelding (data-URL) terug. */
export function SignaturePad({ onChange, lang = 'nl' }: { onChange: (dataUrl: string | null) => void; lang?: Lang }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio; c.height = c.offsetHeight * ratio;
    const ctx = c.getContext('2d')!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0D1B33';
  }, []);

  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => {
    drawing.current = true; ref.current!.setPointerCapture(e.pointerId);
    const ctx = ref.current!.getContext('2d')!; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = ref.current!.getContext('2d')!; const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke();
    if (empty) setEmpty(false);
  };
  const up = () => { if (!drawing.current) return; drawing.current = false; if (!empty) onChange(ref.current!.toDataURL('image/png')); };
  const clear = () => {
    const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); setEmpty(true); onChange(null);
  };

  return (
    <div className="sigpad">
      <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      {empty ? <span className="sig-hint">{tr(lang, 'Teken hier uw handtekening')}</span> : <button className="btn small" onClick={clear}>{tr(lang, 'Opnieuw')}</button>}
    </div>
  );
}
