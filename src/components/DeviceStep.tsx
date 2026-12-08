import { useState } from 'react';
import { DEVICES, KIND_LABEL } from '../devices/registry';
import { useLaser } from '../devices/detect';
import { LaserLearn } from './LaserLearn';
import type { Measurement } from '../devices/types';
import type { Trade } from '../data/trades';
import { t } from '../lib/ui';

/** Lijst van meettoestellen + testmeting. Gebruikt bij aanmelden en bij Instellingen. */
export function DeviceStep({ trade, value, onChange }: { trade: Trade; value: string; onChange: (id: string) => void }) {
  const [state, setState] = useState<'idle' | 'connecting' | 'connected' | 'measuring'>('idle');
  const [last, setLast] = useState<Measurement | null>(null);
  const [err, setErr] = useState('');
  const list = DEVICES.filter((d) => trade.devices.includes(d.kind));
  const sel = DEVICES.find((d) => d.id === value);
  const kb = value === 'bt-keyboard';
  const direct = sel?.connection === 'Bluetooth, rechtstreeks';
  const { needsLearning, warning, laser, status } = useLaser();

  const pick = (id: string) => { onChange(id); setState('idle'); setLast(null); setErr(''); };
  const connect = async () => {
    if (!sel) return;
    setErr(''); setState('connecting');
    try { await sel.connect(); setState('connected'); } catch (e) { setErr((e as Error).message); setState('idle'); }
  };
  const measure = async () => {
    if (!sel?.measure) return;
    setState('measuring');
    try { setLast(await sel.measure()); } catch (e) { setErr((e as Error).message); }
    setState('connected');
  };

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {/* uitklaplijst met alle toestellen; het gekozen toestel wordt eronder uitgelegd */}
      <select className="input dev-select" value={value} onChange={(e) => pick(e.target.value)} aria-label={t('Meettoestel')}>
        {list.map((d) => <option key={d.id} value={d.id} disabled={d.status === 'binnenkort'}>{d.brand !== 'AYB' ? `${d.brand} ${d.model}` : d.model}{d.status === 'binnenkort' ? ` (${t('binnenkort')})` : ''}</option>)}
      </select>
      {sel && (
        <div className="choice on" style={{ cursor: 'default' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="tag">{KIND_LABEL[sel.kind]}</span>
            {sel.status === 'simulatie' ? <span className="tag gold">{t('Test')}</span> : <span className="tag ok">{t('Klaar')}</span>}
          </div>
          <h3>{sel.brand !== 'AYB' ? `${sel.brand} ${sel.model}` : sel.model}</h3>
          <span className="muted" style={{ fontSize: 14 }}>{sel.explain}</span>
          <span className="mono muted" style={{ fontSize: 12 }}>{sel.accuracy} · {sel.connection}</span>
          {sel.tested && <span className="muted" style={{ fontSize: 11 }}>{sel.tested}</span>}
        </div>
      )}

      {sel?.measure && (
        <div className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 18 }}>
          <div style={{ display: 'grid', gap: 4 }}>
            <span className="eyebrow">{t('Verbinding testen')}</span>
            <span className="muted">
              {state === 'idle' && (kb ? t('Koppel uw laser via Bluetooth met deze tablet en zet hem in toetsenbordmodus.') : t('Zet uw laser aan en druk op verbinden. Kies daarna uw laser in de lijst.'))}
              {state === 'connecting' && t('Zoeken naar uw laser…')}
              {direct && state !== 'idle' && state !== 'connecting' && status === 'herkend' && laser && <><br />{t('Verbonden met')}{' '}{laser.name} ({laser.brand}).</>}
              {state === 'measuring' && kb && t('Druk nu op de meetknop van uw laser…')}
              {(state === 'connected' || (state === 'measuring' && !kb)) && (last ? t('Gemeten. Uw laser werkt met AYB.') : t('Verbonden. Druk op meten.'))}
            </span>
            {(err || warning) && <span style={{ color: 'var(--warn)' }}>{warning || err}</span>}
            {direct && err && <span className="muted" style={{ fontSize: 13 }}>{t('Lukt het niet? Kies "Laser in toetsenbordmodus" of "Zelf ingeven". Die werken altijd.')}</span>}
          </div>
          {last && <div className="measure">{last.distance.toFixed(3).replace('.', ',')} m</div>}
          {state === 'idle' || state === 'connecting'
            ? <button className="btn" disabled={state === 'connecting'} onClick={connect}>{state === 'connecting' ? t('Verbinden…') : t('Verbinden')}</button>
            : <button className="btn primary" disabled={state === 'measuring' || (direct && needsLearning)} onClick={measure}>{state === 'measuring' ? (kb || direct ? t('Druk op de knop van uw laser…') : t('Meten…')) : t('Meten')}</button>}
        </div>
      )}
      {direct && state !== 'idle' && <LaserLearn />}
    </div>
  );
}
