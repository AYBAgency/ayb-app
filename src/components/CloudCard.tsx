import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, snapshotOf, ApiError } from '../sync/cloud';
import { t, uiLocale } from '../lib/ui';
import { checkCode, sendCode } from '../lib/verify';

/** Account-pagina: online account en bedrijfscode voor de ploeg. */
export function CloudCard() {
  const a = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const [s, setS] = useState(owner.get());
  const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'new' | 'login'>('new');
  const [email, setEmail] = useState(a.email);
  const [err, setErr] = useState('');
  const [codeFor, setCodeFor] = useState('');
  const [vcode, setVcode] = useState('');
  useEffect(() => {
    if (!s) return;
    const id = setInterval(() => setS(owner.get()), 5000); return () => clearInterval(id);
  }, [s?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cloudOn) return null;

  const asking = mode === 'new' && codeFor === email.trim().toLowerCase();
  const connect = async () => {
    setErr('');
    try {
      if (mode === 'new') {
        const m = email.trim().toLowerCase();
        if (codeFor !== m) { if (await sendCode(m)) { setCodeFor(m); setVcode(''); return; } }
        else await checkCode(m, vcode);
      }
      const r = await call<{ token: string; code: string }>(mode === 'new' ? '/register' : '/login', { body: { email, password: pass, name: a.name } });
      const st = mode === 'login' ? await call<{ rev?: number }>('/state', { token: r.token }) : { rev: 0 };
      const sess = { token: r.token, code: r.code, email: email.trim().toLowerCase(), rev: st.rev ?? 0, seen: 0 };
      await call('/state', { method: 'PUT', body: { ...sess, ...snapshotOf(a, customers) }, token: r.token }).then((x) => { sess.rev = (x as { rev: number }).rev; });
      owner.set(sess); setS(sess); setPass('');
    } catch (e) { setErr((e as ApiError).message); }
  };

  if (!s) return (
    <div className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Online account')}</div>
      <p className="muted" style={{ margin: 0 }}>{t('Met een online account kan uw ploeg zich aanmelden, krijgt elke klant een eigen link, en kan u uw facturatieprogramma koppelen. Uw gegevens worden ook veilig bewaard.')}</p>
      <div className="seg" style={{ justifySelf: 'start' }}><button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>{t('Nieuw account')}</button><button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>{t('Ik heb al een account')}</button></div>
      <div className="grid2">
        <input className="input" type="email" placeholder={t('E-mail')} value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="input" type="password" placeholder={t('Wachtwoord (minstens 8 tekens)')} value={pass} onChange={(e) => setPass(e.target.value)} />
      </div>
      {asking && <label className="field"><span>{t('We stuurden een code van 6 cijfers naar {e}. Vul ze hier in.', { e: email.trim() })}</span>
        <input className="input mono code-input" inputMode="numeric" autoComplete="one-time-code" value={vcode} onChange={(e) => setVcode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>}
      {err && <div className="err">{err}</div>}
      <button className="btn primary" style={{ justifySelf: 'start' }} disabled={!email || pass.length < 8 || (asking && vcode.length !== 6)} onClick={connect}>{mode === 'new' ? t('Online account maken') : t('Aanmelden')}</button>
    </div>
  );

  return (
    <div className="card" style={{ display: 'grid', gap: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div><div className="lbl" style={{ margin: 0 }}>{t('Online account')}</div><b>{s.email}</b><div className="muted" style={{ fontSize: 13 }}>{s.savedAt ? t('Laatst bewaard om {v}', { v: new Date(s.savedAt).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) }) : t('Wordt bewaard…')}</div></div>
        <div className="code-box"><span>{t('Bedrijfscode voor uw ploeg')}</span><b className="mono">{s.code}</b></div>
      </div>
      <button className="btn small" style={{ justifySelf: 'start' }} onClick={async () => { await call('/logout', { method: 'POST', token: s.token }).catch(() => {}); owner.set(null); setS(null); useStore.getState().reset(); }}>{t('Afmelden op dit toestel')}</button>
    </div>
  );
}
