import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { t as tx } from '../lib/ui';
import { useStore } from '../store';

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
  const logo = useStore((st) => st.account?.logo);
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
        <div className="qcalc-logo" aria-hidden>
          {logo ? <img src={logo} alt="" /> : <span className="logo">A<i>Y</i>B</span>}
        </div>
        <div className="qcalc-bar" aria-hidden><i style={{ width: `${pct * 100}%` }} /></div>
        <div className="eyebrow">{tx('Offerte berekenen')}</div>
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
