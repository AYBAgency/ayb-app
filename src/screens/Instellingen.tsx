import { useState } from 'react';
import { useStore, euro } from '../store';
import { tradeById } from '../data/trades';
import { DeviceStep } from '../components/DeviceStep';

export function Instellingen() {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const trade = tradeById(account.trade)!;
  const [saved, setSaved] = useState(false);
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 1400); };
  const num = (k: 'hourly' | 'marginMaterial' | 'marginLabour' | 'deposit' | 'travel') =>
    (e: React.ChangeEvent<HTMLInputElement>) => { update({ [k]: +e.target.value }); flash(); };

  return (
    <>
      <div><div className="eyebrow">Bedrijf</div><h1>Instellingen</h1></div>
      <section className="card" style={{ display: 'grid', gap: 16 }}>
        <h3>Prijzen en percentages</h3>
        <div className="grid3">
          <label className="field"><span>Uurloon (€)</span><input className="input mono" type="number" value={account.hourly} onChange={num('hourly')} /></label>
          <label className="field"><span>Winst op materiaal (%)</span><input className="input mono" type="number" value={account.marginMaterial} onChange={num('marginMaterial')} /></label>
          <label className="field"><span>Toeslag op arbeid (%)</span><input className="input mono" type="number" value={account.marginLabour} onChange={num('marginLabour')} /></label>
          <label className="field"><span>Voorschot (%)</span><input className="input mono" type="number" value={account.deposit} onChange={num('deposit')} /></label>
          <label className="field"><span>Verplaatsing (€)</span><input className="input mono" type="number" value={account.travel} onChange={num('travel')} /></label>
          <label className="field"><span>Rekenwijze</span>
            <div className="seg">
              <button className={account.labourMode === 'stuk' ? 'on' : ''} onClick={() => { update({ labourMode: 'stuk' }); flash(); }}>Per stuk</button>
              <button className={account.labourMode === 'uur' ? 'on' : ''} onClick={() => { update({ labourMode: 'uur' }); flash(); }}>Per uur</button>
            </div></label>
        </div>
        {account.labourMode === 'stuk' && (
          <div>{account.rates.map((r, i) => (
            <div className="rate" key={r.id}>
              <span>{r.label}</span>
              <input className="input mono" type="number" value={r.price}
                onChange={(e) => { update({ rates: account.rates.map((x, j) => (j === i ? { ...x, price: +e.target.value } : x)) }); flash(); }} />
              <span className="muted">€ / {r.unit}</span>
            </div>))}
          </div>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Voorbeeld: materiaal van {euro(1000)} bij uw leverancier komt op de offerte als {euro(1000 * (1 + account.marginMaterial / 100))}.
        </p>
      </section>
      <section style={{ display: 'grid', gap: 14 }}>
        <h2>Meettoestel</h2>
        <DeviceStep trade={trade} value={account.deviceId} onChange={(id) => { update({ deviceId: id }); flash(); }} />
      </section>
      {saved && <div className="toast">Opgeslagen</div>}
    </>
  );
}
