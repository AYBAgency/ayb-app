import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { t as tx } from '../lib/ui';

/** Korte "offerte berekenen"-animatie voor de offerte verschijnt: de klant ziet wat de app allemaal voor hem doet. */
export function QuoteCalc({ onDone, premie }: { premie: boolean; onDone: () => void }) {
  const steps = [
    tx('Maten van de werf verwerken'),
    tx('Prijzen van uw leverancier ophalen'),
    tx('Arbeid en marges toepassen'),
    ...(premie ? [tx('Premies en subsidies berekenen')] : []),
    tx('Btw en voorschot berekenen'),
    tx('Offerte opmaken'),
  ];
  const STEP = 620;
  const [at, setAt] = useState(0);
  const [out, setOut] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setAt((a) => a + 1), STEP);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    // geen bedrag tonen en niet over de offerte heen vervagen: kort "klaar", dan meteen weg
    if (at === steps.length) { setOut(true); const t = setTimeout(onDone, 350); return () => clearTimeout(t); }
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = Math.min(1, at / steps.length);
  return createPortal(
    <div className={'qcalc' + (out ? ' out' : '')} role="status" aria-live="polite">
      <div className="qcalc-box">
        <svg className="qcalc-ring" viewBox="0 0 120 120" aria-hidden>
          <circle cx="60" cy="60" r="52" className="bg" />
          <circle cx="60" cy="60" r="52" className="fg" style={{ strokeDashoffset: 327 * (1 - pct) }} />
        </svg>
        <div className="eyebrow">{tx('Offerte berekenen')}</div>
        <div className="qcalc-sum mono">{Math.round(pct * 100)}%</div>
        <ul className="qcalc-steps">
          {steps.map((s, i) => (
            <li key={s} className={i < at ? 'done' : i === at ? 'now' : ''}>
              <i>{i < at ? '✓' : ''}</i><span>{s}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
