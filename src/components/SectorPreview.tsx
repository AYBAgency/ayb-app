import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { TRADES, tradeById, type TradeId } from '../data/trades';
import { inPreview, startPreview, stopPreview } from '../lib/preview';
import { useStore } from '../store';

/** In Beheer: kies een sector en bekijk de app zoals een vakman van dat vak hem ziet (met verzonnen voorbeeldklanten). */
export function SectorPicker() {
  const nav = useNavigate();
  const [busy, setBusy] = useState<TradeId | null>(null);
  const go = async (id: TradeId) => { setBusy(id); if (await startPreview(id)) nav('/'); setBusy(null); };
  return (
    <div className="card sector-pick">
      <div className="lbl" style={{ margin: 0 }}>De app per sector bekijken</div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Zo ziet een vakman van dat vak de app: meten, wat wil de klant, offerte, planning, ploeg en klantportaal. Met verzonnen voorbeeldklanten, nooit de gegevens of rekeningen van echte vakmannen. Uw eigen account blijft ongewijzigd en komt terug als u stopt.</p>
      <div className="sector-grid">
        {TRADES.map((tr) => <button key={tr.id} className="btn small" disabled={!!busy} onClick={() => go(tr.id)}>{busy === tr.id ? 'Even geduld…' : tr.name}</button>)}
      </div>
    </div>
  );
}

/** Balk bovenaan zolang de oprichter een sector bekijkt: wisselen van sector of rol, en terug naar zijn eigen account. */
export function PreviewBar() {
  const trade = useStore((s) => s.account?.trade);
  const customers = useStore((s) => s.customers);
  const nav = useNavigate();
  const { pathname } = useLocation();
  if (!inPreview() || !trade) return null;
  const first = customers.find((c) => c.quote?.signedAt) ?? customers[0];
  const role = pathname.startsWith('/ploeg') ? 'ploeg' : pathname.startsWith('/portaal') ? 'klant' : 'vakman';
  return (
    <div className="preview-bar" role="status">
      <span className="pv-title">Voorbeeld · <b>{tradeById(trade)?.name}</b></span>
      <button className="pv-stop" onClick={() => { stopPreview(); nav('/beheer'); }}>Stoppen</button>
      <select className="pv-select" aria-label="Andere sector" value={trade} onChange={async (e) => { await startPreview(e.target.value as TradeId); nav('/'); }}>
        {TRADES.map((tr) => <option key={tr.id} value={tr.id}>{tr.name}</option>)}
      </select>
      <span className="pv-roles">
        <Link to="/" className={role === 'vakman' ? 'on' : ''}>Vakman</Link>
        <Link to="/ploeg" className={role === 'ploeg' ? 'on' : ''}>Ploeg</Link>
        <Link to={first ? `/portaal/${first.id}` : '/portaal'} className={role === 'klant' ? 'on' : ''}>Klant</Link>
      </span>
    </div>
  );
}
