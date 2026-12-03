import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, snapshotOf, ApiError } from '../sync/cloud';

/** Account-pagina: online account, wat vanzelf vertrekt, en wat de server verstuurde. */
export function CloudCard() {
  const a = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateAccount);
  const [s, setS] = useState(owner.get());
  const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'new' | 'login'>('new');
  const [email, setEmail] = useState(a.email);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState<{ mail: boolean; sms: boolean } | null>(null);
  const [out, setOut] = useState<{ kind: string; to: string; subject?: string; status: string; at: number }[]>([]);
  useEffect(() => {
    if (!s) return;
    call<{ mail: boolean; sms: boolean }>('/status', { token: s.token }).then(setStatus, () => {});
    call<typeof out>('/outbox', { token: s.token }).then(setOut, () => {});
    const id = setInterval(() => setS(owner.get()), 5000); return () => clearInterval(id);
  }, [s?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cloudOn) return null;

  const connect = async () => {
    setErr('');
    try {
      const r = await call<{ token: string; code: string }>(mode === 'new' ? '/register' : '/login', { body: { email, password: pass, name: a.name } });
      const st = mode === 'login' ? await call<{ rev?: number }>('/state', { token: r.token }) : { rev: 0 };
      const sess = { token: r.token, code: r.code, email: email.trim().toLowerCase(), rev: st.rev ?? 0, seen: 0 };
      await call('/state', { method: 'PUT', body: { ...sess, ...snapshotOf(a, customers) }, token: r.token }).then((x) => { sess.rev = (x as { rev: number }).rev; });
      owner.set(sess); setS(sess); setPass('');
    } catch (e) { setErr((e as ApiError).message); }
  };
  const auto = a.auto ?? {};
  const set = (k: 'mail' | 'sms' | 'reminders', v: boolean) => update({ auto: { ...auto, [k]: v } });

  if (!s) return (
    <div className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="lbl" style={{ margin: 0 }}>Online account</div>
      <p className="muted" style={{ margin: 0 }}>Met een online account kan uw ploeg zich aanmelden, krijgt elke klant een eigen link, en vertrekken mails en sms vanzelf. Uw gegevens worden ook veilig bewaard.</p>
      <div className="seg" style={{ justifySelf: 'start' }}><button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>Nieuw account</button><button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>Ik heb al een account</button></div>
      <div className="grid2">
        <input className="input" type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" placeholder="Wachtwoord (minstens 8 tekens)" value={pass} onChange={(e) => setPass(e.target.value)} />
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn primary" style={{ justifySelf: 'start' }} disabled={!email || pass.length < 8} onClick={connect}>{mode === 'new' ? 'Online account maken' : 'Aanmelden'}</button>
    </div>
  );

  return (
    <div className="card" style={{ display: 'grid', gap: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div><div className="lbl" style={{ margin: 0 }}>Online account</div><b>{s.email}</b><div className="muted" style={{ fontSize: 13 }}>{s.savedAt ? `Laatst bewaard om ${new Date(s.savedAt).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' })}` : 'Wordt bewaard…'}</div></div>
        <div className="code-box"><span>Bedrijfscode voor uw ploeg</span><b className="mono">{s.code}</b></div>
      </div>
      <div className="lbl" style={{ margin: 0 }}>Vanzelf versturen</div>
      <label className="tog"><input type="checkbox" checked={auto.mail !== false} onChange={(e) => set('mail', e.target.checked)} /> Factuur mailen zodra ze gemaakt is (na de handtekening en als de werf af is)</label>
      <label className="tog"><input type="checkbox" checked={auto.sms !== false} onChange={(e) => set('sms', e.target.checked)} /> Sms met de startdatum zodra een werf ingepland is</label>
      <label className="tog"><input type="checkbox" checked={!!auto.reminders} onChange={(e) => set('reminders', e.target.checked)} /> Herinneringen voor late facturen elke ochtend zelf versturen</label>
      {status && (!status.mail || !status.sms) && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{!status.mail && 'Mails staan nog in testmodus. '}{!status.sms && 'Sms staat nog in testmodus. '}Ze worden bewaard maar nog niet echt verstuurd.</p>}
      {out.length > 0 && <details className="more"><summary className="muted" style={{ fontSize: 13 }}>Laatst verstuurd ({out.length})</summary>
        <div className="rl" style={{ marginTop: 8 }}>{out.slice(0, 10).map((o, i) => <div key={i} className="rr rep"><span className="tag">{o.kind}</span><div>{o.subject || o.to}<small>{o.to} · {new Date(o.at).toLocaleString('nl-BE', { dateStyle: 'short', timeStyle: 'short' })}</small></div><span className="muted" style={{ fontSize: 12 }}>{o.status}</span></div>)}</div></details>}
      <button className="btn small" style={{ justifySelf: 'start' }} onClick={async () => { await call('/logout', { method: 'POST', token: s.token }).catch(() => {}); owner.set(null); setS(null); }}>Afmelden op dit toestel</button>
    </div>
  );
}
