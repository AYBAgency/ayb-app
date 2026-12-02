import { useState } from 'react';
import { TRADES, tradeById, type LabourRate, type TradeId, type LabourMode } from '../data/trades';
import { useStore, type Country } from '../store';
import { DeviceStep } from '../components/DeviceStep';
import { newInboxCode } from '../lib/inbox';

const STEPS = ['Uw vak', 'Uw bedrijf', 'Prijzen', 'Meettoestel'];

export function Onboarding() {
  const setAccount = useStore((s) => s.setAccount);
  const [step, setStep] = useState(0);
  const [trade, setTrade] = useState<TradeId | undefined>();
  const [form, setForm] = useState({ name: '', company: '', vat: '', email: '', phone: '', country: 'BE' as Country, service: '' });
  const [mode, setMode] = useState<LabourMode>('stuk');
  const [hourly, setHourly] = useState(50);
  const [rates, setRates] = useState<LabourRate[]>([]);
  const [marginMaterial, setMM] = useState(25);
  const [marginLabour, setML] = useState(0);
  const [deposit, setDeposit] = useState(30);
  const [travel, setTravel] = useState(45);
  const [deviceId, setDeviceId] = useState('sim-laser');

  const t = tradeById(trade);
  const pickTrade = (id: TradeId) => {
    const tr = tradeById(id)!;
    setTrade(id);
    setMode(tr.defaultMode);
    setHourly(tr.hourly);
    setRates(tr.rates.map((r) => ({ ...r })));
    setForm((f) => ({ ...f, service: f.service || tr.serviceExample }));
  };
  const f = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const canNext = [!!trade, !!form.name.trim() && !!form.company.trim(), hourly > 0, !!deviceId][step];

  const finish = () => {
    setAccount({
      ...form, trade: trade!, labourMode: mode, hourly, rates, marginMaterial, marginLabour,
      deposit, travel, deviceId, inboxCode: newInboxCode(), createdAt: Date.now(),
    });
  };

  return (
    <div className="onb">
      <aside>
        <div className="logo">A<i>Y</i>B</div>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <b>{i < step ? '✓' : i + 1}</b><span>{s}</span>
            </li>
          ))}
        </ol>
        <p className="muted" style={{ fontSize: 13, marginTop: 'auto' }}>
          Alles wat u hier invult, kan u later altijd aanpassen bij Instellingen.
        </p>
      </aside>

      <main>
        {step === 0 && (
          <>
            <div><div className="eyebrow">Stap 1 van 4</div><h1>Wat is uw vak?</h1>
              <p className="muted">U krijgt enkel wat u nodig hebt. Een dakdekker ziet een 3D-dak, de andere vakken een plattegrond.</p></div>
            <div className="grid2">
              {TRADES.map((tr) => (
                <button key={tr.id} className={'choice' + (trade === tr.id ? ' on' : '')} onClick={() => pickTrade(tr.id)}>
                  <span className="tag gold">{tr.module === '3d-dak' ? '3D-dak' : 'Plattegrond'}</span>
                  <h3>{tr.name}</h3>
                  <span className="muted">{tr.description}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div><div className="eyebrow">Stap 2 van 4</div><h1>Uw bedrijf</h1>
              <p className="muted">Dit komt op uw offertes en facturen.</p></div>
            <div className="grid2">
              <label className="field"><span>Uw naam</span><input className="input" value={form.name} onChange={f('name')} placeholder="Jan Peeters" /></label>
              <label className="field"><span>Bedrijfsnaam</span><input className="input" value={form.company} onChange={f('company')} placeholder={`Peeters ${t?.name ?? ''}`} /></label>
              <label className="field"><span>{form.country === 'BE' ? 'Ondernemingsnummer' : 'KvK- of btw-nummer'}</span>
                <input className="input" value={form.vat} onChange={f('vat')} placeholder={form.country === 'BE' ? 'BE 0123.456.789' : 'NL123456789B01'} /></label>
              <label className="field"><span>Land</span>
                <div className="seg">{(['BE', 'NL'] as Country[]).map((c) => (
                  <button key={c} className={form.country === c ? 'on' : ''} onClick={() => setForm({ ...form, country: c })}>{c === 'BE' ? 'België' : 'Nederland'}</button>))}
                </div></label>
              <label className="field"><span>E-mail</span><input className="input" type="email" value={form.email} onChange={f('email')} /></label>
              <label className="field"><span>Telefoon</span><input className="input" type="tel" value={form.phone} onChange={f('phone')} /></label>
            </div>
            <label className="field"><span>Wat doet u? (komt bovenaan uw offerte)</span><textarea className="input" value={form.service} onChange={f('service')} /></label>
          </>
        )}

        {step === 2 && t && (
          <>
            <div><div className="eyebrow">Stap 3 van 4</div><h1>Uw prijzen</h1>
              <p className="muted">We vulden alvast gangbare prijzen in voor {t.name.toLowerCase()}. Pas aan naar uw eigen prijzen. Alles excl. btw.</p></div>
            <div className="card" style={{ display: 'grid', gap: 18 }}>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <h3>Hoe rekent u uw werk aan?</h3>
                <div className="seg">
                  <button className={mode === 'stuk' ? 'on' : ''} onClick={() => setMode('stuk')}>Per stuk / m²</button>
                  <button className={mode === 'uur' ? 'on' : ''} onClick={() => setMode('uur')}>Per uur</button>
                </div>
              </div>
              <div className="rate" style={{ borderTop: '1px solid var(--line)' }}>
                <span>Uurloon</span>
                <input className="input mono" type="number" value={hourly} onChange={(e) => setHourly(+e.target.value)} />
                <span className="muted">€ / uur</span>
              </div>
              {mode === 'stuk' && rates.map((r, i) => (
                <div className="rate" key={r.id}>
                  <span>{r.label}</span>
                  <input className="input mono" type="number" value={r.price}
                    onChange={(e) => setRates(rates.map((x, j) => (j === i ? { ...x, price: +e.target.value } : x)))} />
                  <span className="muted">€ / {r.unit}</span>
                </div>
              ))}
            </div>
            <div className="card" style={{ display: 'grid', gap: 20 }}>
              <h3>Uw percentages</h3>
              <Pct label="Winst op materiaal (bovenop de prijs van uw leverancier)" value={marginMaterial} set={setMM} max={60} />
              <span className="muted" style={{ fontSize: 13, marginTop: -10 }}>De prijzen van uw leverancier zelf laadt u straks in één keer op: u krijgt daarvoor ook een eigen AYB-mailadres.</span>
              <Pct label="Toeslag op arbeid" value={marginLabour} set={setML} max={40} />
              <Pct label="Voorschot bij handtekening" value={deposit} set={setDeposit} max={60} step={5} />
              <div className="rate" style={{ borderBottom: 0 }}>
                <span>Vaste verplaatsingskost per werf</span>
                <input className="input mono" type="number" value={travel} onChange={(e) => setTravel(+e.target.value)} />
                <span className="muted">€</span>
              </div>
            </div>
          </>
        )}

        {step === 3 && t && (
          <>
            <div><div className="eyebrow">Stap 4 van 4</div><h1>Met welk toestel meet u?</h1>
              <p className="muted">Elke laser met Bluetooth werkt met AYB. Hebt u nog geen toestel? Kies de testlaser of zelf ingeven: u kan later altijd een toestel toevoegen.</p></div>
            <DeviceStep trade={t} value={deviceId} onChange={setDeviceId} />
          </>
        )}

        <div className="onb-foot">
          <button className="btn" onClick={() => setStep(step - 1)} style={{ visibility: step ? 'visible' : 'hidden' }}>Terug</button>
          {step < 3
            ? <button className="btn primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Volgende</button>
            : <button className="btn primary" disabled={!canNext} onClick={finish}>Account aanmaken</button>}
        </div>
      </main>
    </div>
  );
}

function Pct({ label, value, set, max, step = 1 }: { label: string; value: number; set: (n: number) => void; max: number; step?: number }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="pct">
        <input type="range" min={0} max={max} step={step} value={value} onChange={(e) => set(+e.target.value)} />
        <b className="mono" style={{ minWidth: 48, textAlign: 'right' }}>{value}%</b>
      </div>
    </label>
  );
}
