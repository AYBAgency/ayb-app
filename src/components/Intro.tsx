import { useEffect, useState } from 'react';
import { t } from '../lib/ui';

/** Openingsanimatie: AYB in goudlicht met "accelerate your business". Tik om over te slaan. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const a = setTimeout(() => setOut(true), quick ? 900 : 5400);
    const b = setTimeout(onDone, quick ? 1300 : 6000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'intro' + (out ? ' out' : '')} onClick={() => { setOut(true); setTimeout(onDone, 400); }} role="presentation">
      <div className="intro-glow" />
      <div className="intro-final">
        <div className="intro-mark">
          <span style={{ animationDelay: '.3s' }}>A</span>
          <span className="y" style={{ animationDelay: '.8s' }}>Y</span>
          <span style={{ animationDelay: '1.3s' }}>B</span>
        </div>
        <i className="intro-line" />
        <div className="intro-tag">{t('accelerate your business')}</div>
      </div>
    </div>
  );
}
