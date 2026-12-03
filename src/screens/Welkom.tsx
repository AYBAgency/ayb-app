import { useState } from 'react';
import { useStore, type Account, type Customer } from '../store';
import { call, cloudOn, owner, ApiError } from '../sync/cloud';
import { Onboarding } from './Onboarding';
import { CrewLogin } from './Remote';
import { demoAccount, demoCustomers } from '../lib/demo';

const DEMO = !!import.meta.env.VITE_DEMO;

/** Eerste scherm na de openingsanimatie: aanmelden, of een account aanmaken (de opstart), of als ploeg. */
export function Welkom({ onCrew }: { onCrew: () => void }) {
  const [mode, setMode] = useState<'login' | 'nieuw' | 'ploeg'>('login');
  const replace = useStore((s) => s.replace);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (mode === 'nieuw') return <Onboarding onBack={() => setMode('login')} />;
  if (mode === 'ploeg') return <CrewLogin onDone={onCrew} onBack={() => setMode('login')} />;

  const login = async () => {
    setErr('');
    if (!cloudOn && DEMO) { replace(demoAccount(), demoCustomers()); return; } // preview: elke login opent de demo
    if (!cloudOn) { setErr('Aanmelden kan alleen met een online account.'); return; }
    setBusy(true);
    try {
      const r = await call<{ token: string; code: string }>('/login', { body: { email, password: pass } });
      const st = await call<{ rev?: number; seen?: number; account?: Account; customers?: Customer[] }>('/state', { token: r.token });
      if (!st.account) { setErr('Dit account heeft nog geen gegevens. Kies "Account aanmaken" om te beginnen.'); setBusy(false); return; }
      owner.set({ token: r.token, code: r.code, email: email.trim().toLowerCase(), rev: st.rev ?? 0, seen: st.seen ?? 0 });
      replace(st.account, st.customers ?? []);
    } catch (e) { setErr((e as ApiError).message); setBusy(false); }
  };

  return (
    <div className="welkom">
      <section className="welkom-brand">
        <div className="welkom-mark">A<i>Y</i>B</div>
        <i className="welkom-line" />
        <div className="welkom-tag">accelerate your business</div>
        <ul>
          <li>Meten, offerte en handtekening aan de keukentafel</li>
          <li>Planning, ploeg en facturen vanzelf geregeld</li>
          <li>Gekoppeld aan uw eigen facturatieprogramma</li>
        </ul>
      </section>

      <section className="welkom-form">
        <div className="eyebrow">Welkom</div>
        <h1>Aanmelden</h1>
        {DEMO && !cloudOn && <p className="muted" style={{ margin: '-8px 0 0', fontSize: 14 }}>Dit is de demo: vul eender welk e-mailadres en wachtwoord in.</p>}
        <label className="field"><span>E-mail</span>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>Wachtwoord</span>
          <input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && email && pass && login()} /></label>
        {err && <div className="err">{err}</div>}
        <button className="btn primary" disabled={!email || !pass || busy} onClick={login}>{busy ? 'Even geduld…' : 'Inloggen'}</button>

        <div className="welkom-or"><span>Nieuw bij AYB?</span></div>
        <button className="btn" onClick={() => setMode('nieuw')}>Account aanmaken</button>

        <div className="welkom-extra">
          {cloudOn && <button className="linkbtn" onClick={() => setMode('ploeg')}>Ik werk in een ploeg</button>}
          {DEMO && <button className="linkbtn" onClick={() => replace(demoAccount(), demoCustomers())}>Demo bekijken met voorbeeldklanten</button>}
          <button className="linkbtn" onClick={() => dispatchEvent(new Event('ayb-intro'))}>Animatie opnieuw</button>
        </div>
      </section>
    </div>
  );
}
