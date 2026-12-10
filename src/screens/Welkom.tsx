import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useStore, type Account, type Customer } from '../store';
import { call, cloudOn, owner, ApiError } from '../sync/cloud';
import { Onboarding } from './Onboarding';
import { CrewLogin } from './Remote';
import { LangPicker } from '../components/LangPicker';
import { demoAccount, demoCustomers } from '../lib/demo';
import { t } from '../lib/ui';
import { bioInfo, bioLogin, bioSaved, offerBiometric } from '../lib/biometric';

const DEMO = !!import.meta.env.VITE_DEMO;
/** Apple-regel 3.1.1: in de iPhone/iPad-app geen account met proefperiode aanmaken (betalen gebeurt op getayb.io). Alleen inloggen. */
const SIGNUP_IN_APP = Capacitor.getPlatform() !== 'ios';

/** Eerste scherm na de openingsanimatie: aanmelden, of een account aanmaken (de opstart), of als ploeg. */
export function Welkom({ onCrew }: { onCrew: () => void }) {
  // na het kiezen van een taal bij "Account aanmaken" laadt de app opnieuw: dan daar verder
  const [back] = useState(() => { try { const m = sessionStorage.getItem('ayb-welkom') ?? ''; sessionStorage.removeItem('ayb-welkom'); return m; } catch { return ''; } });
  const [mode, setMode] = useState<'login' | 'nieuw' | 'afmaken' | 'ploeg'>(() =>
    back === 'nieuw' && SIGNUP_IN_APP ? 'nieuw' : back.startsWith('afmaken:') && owner.get() ? 'afmaken' : 'login');
  const replace = useStore((s) => s.replace);
  const [email, setEmail] = useState(() => (back.startsWith('afmaken:') ? back.slice(8) : ''));
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState('');
  const tried = useRef(false);
  useEffect(() => {
    if (!cloudOn) return;
    void (async () => {
      const info = await bioInfo();
      if (!info.available || !(await bioSaved())) return;
      setBio(info.label);
      if (!tried.current && mode === 'login') { tried.current = true; void withBio(info.label); } // meteen vragen bij het openen
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  const withBio = async (label: string) => {
    const c = await bioLogin(label);
    if (c) { setEmail(c.email); await login(c.email, c.pass, true); }
  };
  const login = async (em = email, pw = pass, viaBio = false) => {
    setErr('');
    if (!cloudOn && DEMO) { replace(demoAccount(), demoCustomers()); return; } // preview: elke login opent de demo
    if (!cloudOn) { setErr(t('Aanmelden kan alleen met een online account.')); return; }
    setBusy(true);
    try {
      const r = await call<{ token: string; code: string }>('/login', { body: { email: em, password: pw } });
      const st = await call<{ rev?: number; seen?: number; account?: Account; customers?: Customer[] }>('/state', { token: r.token });
      owner.set({ token: r.token, code: r.code, email: em.trim().toLowerCase(), rev: st.rev ?? 0, seen: st.seen ?? 0 });
      if (!viaBio) await offerBiometric(em.trim().toLowerCase(), pw);
      // account zonder gegevens (bv. aangemaakt op de website): meteen het bedrijf invullen
      if (!st.account) { setEmail(em.trim().toLowerCase()); setBusy(false); setMode('afmaken'); return; }
      replace(st.account, st.customers ?? []);
    } catch (e) { setErr(viaBio && (e as ApiError).status === 401 ? t('Uw wachtwoord is gewijzigd. Log één keer in met uw wachtwoord.') : (e as ApiError).message); setBusy(false); }
  };

  if (mode === 'nieuw') return <Onboarding onBack={() => setMode('login')} />;
  if (mode === 'afmaken') return <Onboarding signedIn={email} onBack={() => { owner.set(null); setMode('login'); }} />;
  if (mode === 'ploeg') return <CrewLogin onDone={onCrew} onBack={() => setMode('login')} />;

  return (
    <div className="welkom">
      <section className="welkom-brand">
        <div className="welkom-mark">A<i>Y</i>B</div>
        <i className="welkom-line" />
        <div className="welkom-tag">{t('accelerate your business')}</div>
        <ul>
          <li>{t('Meten, offerte en handtekening aan de keukentafel')}</li>
          <li>{t('Planning, ploeg en facturen vanzelf geregeld')}</li>
          <li>{t('Gekoppeld aan uw eigen facturatieprogramma')}</li>
        </ul>
      </section>

      <section className="welkom-form">
        <div className="welkom-lang"><LangPicker short /></div>
        <div className="eyebrow">{t('Welkom')}</div>
        <h1>{t('Aanmelden')}</h1>
        {DEMO && !cloudOn && <p className="muted" style={{ margin: '-8px 0 0', fontSize: 14 }}>{t('Dit is de demo: vul eender welk e-mailadres en wachtwoord in.')}</p>}
        <label className="field"><span>{t('E-mail')}</span>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>{t('Wachtwoord')}</span>
          <input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && email && pass && login()} /></label>
        {err && <div className="err">{err}</div>}
        <button className="btn primary" disabled={!email || !pass || busy} onClick={() => login()}>{busy ? t('Even geduld…') : t('Inloggen')}</button>
        {bio && <button className="btn" disabled={busy} onClick={() => withBio(bio)}>{t('Inloggen met {b}', { b: bio })}</button>}

        <div className="welkom-or"><span>{t('Nieuw bij AYB?')}</span></div>
        {SIGNUP_IN_APP
          ? <button className="btn" onClick={() => setMode('nieuw')}>{t('Account aanmaken')}</button>
          : <p className="muted" style={{ margin: 0, fontSize: 14, textAlign: 'center' }}>{t('Nog geen account? Alles over AYB vindt u op')}{' '}
              {/* bewust naar de gewone website, niet rechtstreeks naar een betaalpagina (regels van Apple) */}
              <a className="linkbtn" href="https://getayb.io" target="_blank" rel="noopener noreferrer">getayb.io</a></p>}

        <div className="welkom-extra">
          {cloudOn && <button className="linkbtn" onClick={() => setMode('ploeg')}>{t('Ik werk in een ploeg')}</button>}
          {/* alleen in de demo-versie; in de echte app krijgt men een demo-account na goedkeuring in Beheer */}
          {DEMO && <button className="linkbtn" onClick={() => { owner.set(null); replace(demoAccount(), demoCustomers()); }}>{t('Demo bekijken met voorbeeldklanten')}</button>}
          <button className="linkbtn" onClick={() => dispatchEvent(new Event('ayb-intro'))}>{t('Animatie opnieuw')}</button>
        </div>
      </section>
    </div>
  );
}
