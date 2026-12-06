import { useState } from 'react';
import { currentSession, useLaser } from '../devices/detect';
import { parseLaserValue } from '../devices/registry';
import { t } from '../lib/ui';

/**
 * Leermodus voor een laser die we nog niet kennen:
 * meet iets, typ de maat over die op het scherm van de laser staat, en nog eens.
 */
export function LaserLearn() {
  const { needsLearning, laser } = useLaser();
  const [value, setValue] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const s = currentSession();
  if (!s || !needsLearning) return null;

  const teach = () => {
    const m = parseLaserValue(value);
    if (m == null) { setMsg(t('Typ de maat zoals ze op de laser staat, bv. 3,482.')); return; }
    const r = s.learn(m);
    setValue('');
    if (r.status === 'nog-eens') { setStep(2); setMsg(t('Gevonden. Meet nu iets anders, om zeker te zijn.')); }
    else if (r.status === 'klaar') { setMsg(''); useLaser.setState({ needsLearning: false }); }
    else { setStep(1); setMsg(t('Die maat zat niet in wat de laser stuurde. Staat de laser op meter, en hebt u net gemeten? Probeer opnieuw, of gebruik de toetsenbordmodus.')); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(s.report()); setCopied(true); } catch { setMsg(s.report()); }
  };

  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <span className="eyebrow">{t('{v} aanleren', { v: laser?.name ?? t('Uw laser') })}</span>
      <span className="muted">
        {step === 1
          ? t('Deze laser kennen we nog niet. Druk op de meetknop van uw laser en typ hieronder de maat die op zijn scherm staat.')
          : t('Nog één keer: meet iets anders en typ de nieuwe maat.')}
      </span>
      <div className="row" style={{ gap: 10 }}>
        <input inputMode="decimal" placeholder={t('bv. 3,482')} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && teach()} />
        <button className="btn primary" onClick={teach}>{t('Aanleren')}</button>
      </div>
      {msg && <span style={{ color: 'var(--warn)', whiteSpace: 'pre-wrap' }}>{msg}</span>}
      <button className="btn small" onClick={copy}>{copied ? t('Gekopieerd') : t('Gegevens voor AYB-support kopiëren')}</button>
    </div>
  );
}
