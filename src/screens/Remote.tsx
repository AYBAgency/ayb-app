import { useCallback, useEffect, useState } from 'react';
import { registerPush } from '../lib/push';
import { useStore, type Account, type Customer } from '../store';
import { applyEvent, type Ev } from '../sync/events';
import { call, crewQueue, crewSess, flushCrew, owner, ApiError } from '../sync/cloud';
import { PortaalView } from './Portaal';
import { PloegView } from './Ploeg';
import { t } from '../lib/ui';

/* ======================= klant: via zijn eigen link ======================= */
export function PublicPortal({ token }: { token: string }) {
  const [data, setData] = useState<{ account: Account; customer: Customer } | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { call<{ account: Account; customer: Customer }>(`/public/${token}`).then(setData, (e) => setErr(e.message)); }, [token]);
  const send = async (ev: Ev) => {
    if (!data) return;
    // meteen tonen, daarna bevestigd door de server
    setData({ account: data.account, customer: applyEvent({ account: data.account, customers: [data.customer] }, ev).customers[0] });
    try { setData(await call(`/public/${token}/event`, { body: ev })); } catch (e) { setErr((e as Error).message); }
  };
  if (err && !data) return <Simple title={t('Uw werf')} text={err} />;
  if (!data) return <Simple title={t('Even geduld')} text={t('Uw gegevens worden geladen…')} />;
  return <>{err && <div className="toast">{err}</div>}<PortaalView account={data.account} c={data.customer} send={send} remote /></>;
}

/* ======================= ploeg: eigen login ======================= */
export function CrewApp({ onLogout }: { onLogout: () => void }) {
  const s = crewSess.get()!;
  const [data, setData] = useState<{ account: Account; customers: Customer[] } | null>(() => { try { return JSON.parse(localStorage.getItem('ayb-crew-data') ?? 'null'); } catch { return null; } });
  const [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    try {
      await flushCrew(s.token);
      const d = await call<{ account: Account; customers: Customer[] }>('/crew/today', { token: s.token });
      // wat nog in de wachtrij zit, opnieuw toepassen
      let st = { account: d.account, customers: d.customers };
      for (const e of crewQueue.all()) st = applyEvent(st, e);
      setData(st); setOffline(false);
      try { localStorage.setItem('ayb-crew-data', JSON.stringify(st)); } catch { /* */ }
    } catch (e) { if ((e as ApiError).status === 401) { crewSess.set(null); onLogout(); } else setOffline(true); }
  }, [s.token, onLogout]);
  useEffect(() => { registerPush(s.token); }, [s.token]);
  useEffect(() => { load(); const id = setInterval(load, 60000); addEventListener('online', load); return () => { clearInterval(id); removeEventListener('online', load); }; }, [load]);
  const send = (ev: Ev) => {
    setData((d) => { const st = d && applyEvent(d, ev); try { localStorage.setItem('ayb-crew-data', JSON.stringify(st)); } catch { /* */ } return st; });
    crewQueue.push(ev); flushCrew(s.token).then((left) => setOffline(left > 0));
  };
  const logout = () => { crewSess.set(null); crewQueue.set([]); try { localStorage.removeItem('ayb-crew-data'); } catch { /* */ } onLogout(); };
  if (!data) return <Simple title={t('Even geduld')} text={offline ? t('Geen internet. Probeer het zo opnieuw.') : t('Uw werven worden geladen…')} />;
  return <>{offline && <div className="offline-bar">{t('Geen internet: alles wordt bewaard en verstuurd zodra u weer online bent.')}</div>}
    <PloegView account={data.account} customers={data.customers} send={send} crewFixed={s.crew} onLogout={logout} /></>;
}

export function CrewLogin({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const go = async () => {
    setErr('');
    try { const r = await call<{ token: string; crew: string }>('/crew/login', { body: { code: code.trim().toUpperCase(), pin } }); crewSess.set({ token: r.token, crew: r.crew, code: code.trim().toUpperCase() }); onDone(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <Simple title={t('Aanmelden als ploeg')} text={t('Uw baas geeft u de bedrijfscode en de pincode van uw ploeg.')}>
      <input className="input" placeholder={t('Bedrijfscode (bv. K7M2QX)')} value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" />
      <input className="input mono" placeholder={t('Pincode')} inputMode="numeric" type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && go()} />
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ gap: 8 }}><button className="btn" onClick={onBack}>{t('Terug')}</button><button className="btn primary" disabled={code.trim().length < 6 || pin.length < 4} onClick={go}>{t('Aanmelden')}</button></div>
    </Simple>
  );
}

/* ======================= vakman: aanmelden op een nieuw toestel ======================= */
export function OwnerLogin({ onBack }: { onBack: () => void }) {
  const replace = useStore((s) => s.replace);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const go = async () => {
    setErr('');
    try {
      const r = await call<{ token: string; code: string }>('/login', { body: { email, password: pass } });
      const st = await call<{ rev?: number; seen?: number; account?: Account; customers?: Customer[] }>('/state', { token: r.token });
      if (!st.account) { setErr(t('Dit account heeft nog geen gegevens. Maak eerst een account op uw andere toestel, of begin hier opnieuw.')); return; }
      owner.set({ token: r.token, code: r.code, email: email.trim().toLowerCase(), rev: st.rev ?? 0, seen: st.seen ?? 0 });
      replace(st.account, st.customers ?? []);
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Simple title={t('Aanmelden')} text={t('Met het e-mailadres en wachtwoord van uw AYB-account. Al uw klanten en offertes komen mee.')}>
      <input className="input" type="email" placeholder={t('E-mail')} value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="input" type="password" placeholder={t('Wachtwoord')} value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ gap: 8 }}><button className="btn" onClick={onBack}>{t('Terug')}</button><button className="btn primary" disabled={!email || pass.length < 8} onClick={go}>{t('Aanmelden')}</button></div>
    </Simple>
  );
}

function Simple({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="portal">
      <header className="portal-top"><div className="brand">A Y B</div></header>
      <main className="portal-main" style={{ maxWidth: 460 }}>
        <h1>{title}</h1>
        <p className="muted" style={{ margin: 0 }}>{text}</p>
        {children}
      </main>
    </div>
  );
}
