import { useEffect, useState } from 'react';
import { House3D } from './House3D';
import { t } from '../lib/ui';

const WORDS = [t('Opmeten'), t('Offerte'), t('Getekend')];

/** Openingsanimatie: een draaiend 3D-huis in goudlicht, grote woorden schuiven erachter door,
 *  daarna AYB met "accelerate your business". Tik om over te slaan. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const a = setTimeout(() => setOut(true), quick ? 900 : 5600);
    const b = setTimeout(onDone, quick ? 1300 : 6200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'intro' + (out ? ' out' : '')} onClick={() => { setOut(true); setTimeout(onDone, 400); }} role="presentation">
      <div className="intro-glow" />
      <div className="intro-words" aria-hidden="true">
        {WORDS.map((w, i) => <span key={w} style={{ animationDelay: `${0.2 + i * 1.05}s` }}>{w}</span>)}
      </div>
      <div className="intro-stage" aria-hidden="true">
        <House3D />
      </div>
      <div className="intro-final">
        <div className="intro-mark">
          <span style={{ animationDelay: '3.5s' }}>A</span>
          <span className="y" style={{ animationDelay: '3.75s' }}>Y</span>
          <span style={{ animationDelay: '4s' }}>B</span>
        </div>
        <i className="intro-line" />
        <div className="intro-tag">{t('accelerate your business')}</div>
      </div>
    </div>
  );
}
