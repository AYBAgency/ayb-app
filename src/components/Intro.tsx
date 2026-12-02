import { useEffect, useState } from 'react';

/** Openingsanimatie bij elke start van de app: AYB, daaronder "accelerate your business". Tik om over te slaan. */
export function Intro({ onDone }: { onDone: () => void }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const a = setTimeout(() => setOut(true), quick ? 900 : 3000);
    const b = setTimeout(onDone, quick ? 1300 : 3600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);
  return (
    <div className={'intro' + (out ? ' out' : '')} onClick={() => { setOut(true); setTimeout(onDone, 400); }} role="presentation">
      <div className="intro-glow" />
      <div className="intro-mark">
        <span style={{ animationDelay: '.15s' }}>A</span>
        <span className="y" style={{ animationDelay: '.45s' }}>Y</span>
        <span style={{ animationDelay: '.75s' }}>B</span>
      </div>
      <i className="intro-line" />
      <div className="intro-tag">accelerate your business</div>
    </div>
  );
}
