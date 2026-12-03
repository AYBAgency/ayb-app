import { useState } from 'react';
import { TRADES, tradeById, type LabourRate, type TradeId, type LabourMode } from '../data/trades';
import { useStore, type Country } from '../store';
import { DeviceStep } from '../components/DeviceStep';
import { newInboxCode } from '../lib/inbox';
import { call, cloudOn, owner } from '../sync/cloud';
import { CrewLogin, OwnerLogin } from './Remote';
import { demoAccount, demoCustomers } from '../lib/demo';

const DEMO = !!import.meta.env.VITE_DEMO;

// Prijzen en percentages staan op gangbare waarden per vak; de vakman past ze later aan bij Instellingen.
const STEPS = ['Uw vak', 'Uw bedrijf', 'Meettoestel'];

export function Onboarding({ onCrew }: { onCrew?: () => void }) {
  const [other, setOther] = useState<'' | 'login' | 'crew'>('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const setAccount = useStore((s) => s.setAccount);
  const replace = useStore((s) => s.replace);
  const [step, setStep] = useState(0);
  const [trade, setTrade] = useState<TradeId | undefined>();
  const [form, setForm] = useState({ name: '', company: '', vat: '', email: '', phone: '', country: 'BE' as Country, service: '' });
  const [mode, setMode] = useState<LabourMode>('stuk');
  const [hourly, setHourly] = useState(50);
  const [rates, setRates] = useState<LabourRate[]>([]);
  const marginMaterial = 25, marginLabour = 0, deposit = 30, travel = 45;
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

  const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim());
  const canNext = [!!trade, !!form.name.trim() && !!form.company.trim() && (!cloudOn || (okEmail && pass.length >= 8)), !!deviceId][step];

  const finish = async () => {
    // met de server: meteen een online account, zodat de ploeg en de klanten kunnen meedoen
    if (cloudOn) {
      setBusy(true); setErr('');
      try {
        const r = await call<{ token: string; code: string }>('/register', { body: { email: form.email.trim(), password: pass, name: form.name.trim() } });
        owner.set({ token: r.token, code: r.code, email: form.email.trim().toLowerCase(), rev: 0, seen: 0 });
      } catch (e) {
        setBusy(false);
        if ((e as { status?: number }).status !== 0) { setErr((e as Error).message); setStep(1); return; }
        // geen internet: gewoon verder, koppelen kan later bij Account
      }
    }
    setAccount({
      ...form, trade: trade!, labourMode: mode, hourly, rates, marginMaterial, marginLabour,
      deposit, travel, deviceId, inboxCode: newInboxCode(), createdAt: Date.now(),
    });
  };

  if (other === 'login') return <OwnerLogin onBack={() => setOther('')} />;
  if (other === 'crew') return <CrewLogin onDone={() => onCrew?.()} onBack={() => setOther('')} />;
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
        {DEMO && <div style={{ display: 'grid', gap: 8, marginTop: 24 }}>
          <button className="btn primary small" onClick={() => replace(demoAccount(), demoCustomers())}>Demo bekijken met voorbeeldklanten</button>
          <span className="muted" style={{ fontSize: 12 }}>Slaat de opstart over en vult de app met een voorbeeld-dakdekker.</span>
        </div>}
        {cloudOn && <div style={{ display: 'grid', gap: 8, marginTop: 24 }}>
          <button className="btn small" onClick={() => setOther('login')}>Ik heb al een account</button>
          <button className="btn small" onClick={() => setOther('crew')}>Ik werk in een ploeg</button>
        </div>}
        <p className="muted" style={{ fontSize: 13, marginTop: 'auto' }}>
          Alles wat u hier invult, kan u later altijd aanpassen bij Instellingen.
        </p>
      </aside>

      <main>
        {step === 0 && (
          <>
            <div><div className="eyebrow">Stap 1 van 3</div><h1>Wat is uw vak?</h1>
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
            <div><div className="eyebrow">Stap 2 van 3</div><h1>Uw bedrijf</h1>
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
              {cloudOn && <label className="field"><span>Kies een wachtwoord (minstens 8 tekens)</span><input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></label>}
            </div>
            {cloudOn && <span className="muted" style={{ fontSize: 13, marginTop: -8 }}>Met uw e-mail en wachtwoord meldt u zich ook aan op een ander toestel. Uw gegevens worden veilig bewaard.</span>}
            {err && <div className="err">{err}</div>}
            <label className="field"><span>Wat doet u? (komt bovenaan uw offerte)</span><textarea className="input" value={form.service} onChange={f('service')} /></label>
          </>
        )}

        {step === 2 && t && (
          <>
            <div><div className="eyebrow">Stap 3 van 3</div><h1>Met welk toestel meet u?</h1>
              <p className="muted">Elke laser met Bluetooth werkt met AYB. Hebt u nog geen toestel? Kies de testlaser of zelf ingeven: u kan later altijd een toestel toevoegen.</p></div>
            <DeviceStep trade={t} value={deviceId} onChange={setDeviceId} />
          </>
        )}

        <div className="onb-foot">
          <button className="btn" onClick={() => setStep(step - 1)} style={{ visibility: step ? 'visible' : 'hidden' }}>Terug</button>
          {step < 2
            ? <button className="btn primary" disabled={!canNext} onClick={() => setStep(step + 1)}>Volgende</button>
            : <button className="btn primary" disabled={!canNext || busy} onClick={finish}>{busy ? 'Even geduld…' : 'Account aanmaken'}</button>}
        </div>
      </main>
    </div>
  );
}

