import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { tradeById, type TradeId } from '../data/trades';
import { call, owner, type ApiError } from '../sync/cloud';
import { PLANS } from '../lib/plans';
import { useStore } from '../store';

interface Row { email: string; name: string; company: string; phone: string; trade: string; country: string; code: string; created: number; seen?: number; crews: number; customers: number; demo?: boolean; plan?: string | null }
interface Req { id: number; naam: string; email: string; telefoon: string; bedrijf?: string; vak?: string; land?: string; bericht?: string; ref?: string; bron?: string; status: 'nieuw' | 'goedgekeurd' | 'afgewezen'; created: number; decided?: number }

/** Is dit account de oprichter van AYB? Alleen die ziet "Beheer". */
export function useFounder() {
  const [ok, setOk] = useState(false);
  const s = owner.get();
  useEffect(() => {
    if (!s) return;
    call<{ founder: boolean }>('/admin/me', { token: s.token }).then((r) => setOk(r.founder), () => setOk(false));
  }, [s?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  return ok;
}

const day = (ms?: number) => (ms ? new Date(ms).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Beheer voor de oprichter: alle vakmannen die AYB gebruiken, en een tijdelijk wachtwoord als iemand het zijne vergat. */
export function Beheer() {
  const s = owner.get();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState<Row | null>(null);
  const [made, setMade] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [oldReqs, setOldReqs] = useState(false);
  const [newDemo, setNewDemo] = useState<{ open: boolean; email: string; naam: string }>({ open: false, email: '', naam: '' });

  const load = () => {
    if (!s) return;
    call<{ accounts: Row[] }>('/admin/accounts', { token: s.token }).then((r) => setRows(r.accounts), (e: ApiError) => setErr(e.status === 403 ? 'Alleen de oprichter van AYB kan dit scherm openen.' : e.message));
    call<{ requests: Req[] }>('/admin/demo', { token: s.token }).then((r) => setReqs(r.requests), () => {});
  };
  useEffect(load, [s?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <Navigate to="/account" />;

  const reset = async (r: Row) => {
    setBusy(true);
    try { const x = await call<{ password: string }>('/admin/reset', { body: { email: r.email }, token: s.token }); setMade({ email: r.email, password: x.password }); setAsk(null); }
    catch (e) { setErr((e as ApiError).message); setAsk(null); }
    setBusy(false);
  };

  const act = async (path: string, b: object) => {
    setBusy(true); setErr('');
    try { const x = await call<{ email?: string; password?: string }>(path, { body: b, token: s.token }); if (x.password) setMade({ email: x.email!, password: x.password }); load(); return true; }
    catch (e) { setErr((e as ApiError).message); return false; }
    finally { setBusy(false); }
  };
  const open = reqs.filter((r) => r.status === 'nieuw');
  const done = reqs.filter((r) => r.status !== 'nieuw' && r.bron !== 'beheer');

  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !needle || [r.email, r.name, r.company, r.phone, r.code].some((v) => v.toLowerCase().includes(needle)));

  return (
    <>
      <div><div className="eyebrow">Oprichter</div><h1>Beheer</h1></div>
      <p className="muted" style={{ margin: 0 }}>Demo-aanvragen van de website en alle vakmannen en bedrijven die AYB gebruiken. Vergat iemand het wachtwoord, maak dan een tijdelijk wachtwoord en geef het door (bv. telefonisch). Wachtwoorden zelf kan niemand zien, ook u niet.</p>
      {err && <div className="err">{err}</div>}
      {!rows && !err && <p className="muted">Even geduld…</p>}
      {made && (
        <div className="card" style={{ display: 'grid', gap: 8, borderColor: 'var(--accent)' }}>
          <div className="lbl" style={{ margin: 0 }}>Wachtwoord voor {made.email}</div>
          <div className="mono" style={{ fontSize: 28, letterSpacing: '.08em', color: 'var(--accent)', userSelect: 'all' }}>{made.password}</div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Dit ziet u maar één keer. Geef het door (bv. telefonisch of in uw eigen mail): men meldt zich in de app aan met dit e-mailadres en wachtwoord, en kiest daarna bij Account een eigen wachtwoord.</p>
          <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => setMade(null)}>Sluiten</button>
        </div>
      )}
      {rows && <>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 6 }}>
          <div className="lbl" style={{ margin: 0 }}>Demo-aanvragen {open.length ? `(${open.length} nieuw)` : ''}</div>
          <button className="btn small" onClick={() => setNewDemo({ ...newDemo, open: !newDemo.open })}>Zelf een demo-account maken</button>
        </div>
        {newDemo.open && (
          <div className="card" style={{ display: 'grid', gap: 10 }}>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Bijvoorbeeld voor Apple of Google, die de app nakijken voor de winkel. Het account krijgt het voorbeeldbedrijf met klanten.</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input className="input" style={{ maxWidth: 220 }} placeholder="Naam" value={newDemo.naam} onChange={(e) => setNewDemo({ ...newDemo, naam: e.target.value })} />
              <input className="input" style={{ maxWidth: 280 }} type="email" placeholder="E-mailadres" value={newDemo.email} onChange={(e) => setNewDemo({ ...newDemo, email: e.target.value })} />
              <button className="btn small primary" disabled={busy || !newDemo.email} onClick={async () => { if (await act('/admin/demo/account', { email: newDemo.email, naam: newDemo.naam })) setNewDemo({ open: false, email: '', naam: '' }); }}>Maken</button>
            </div>
          </div>
        )}
        {!open.length && <p className="muted" style={{ margin: 0 }}>Geen nieuwe aanvragen. Aanvragen komen binnen via het formulier op de website.</p>}
        {!!open.length && (
          <div className="list">
            {open.map((r) => (
              <div key={r.id} style={{ alignItems: 'start' }}>
                <div style={{ display: 'grid', gap: 3 }}>
                  <b>{r.naam}{r.bedrijf ? <span className="muted" style={{ fontWeight: 400 }}> · {r.bedrijf}</span> : null}</b>
                  <span className="muted" style={{ fontSize: 13 }}>{r.email} · {r.telefoon}</span>
                  <span className="muted" style={{ fontSize: 13 }}>{[r.vak, r.land, r.ref ? `via ${r.ref}` : '', `aangevraagd ${day(r.created)}`].filter(Boolean).join(' · ')}</span>
                  {r.bericht && <span style={{ fontSize: 13 }}>“{r.bericht}”</span>}
                </div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'end' }}>
                  <button className="btn small primary" disabled={busy} onClick={() => act('/admin/demo/approve', { id: r.id })}>Goedkeuren</button>
                  <button className="btn small" disabled={busy} onClick={() => act('/admin/demo/reject', { id: r.id })}>Afwijzen</button>
                </div>
              </div>
            ))}
          </div>
        )}
        {!!done.length && <button className="linkbtn" style={{ justifySelf: 'start' }} onClick={() => setOldReqs(!oldReqs)}>{oldReqs ? 'Eerdere aanvragen verbergen' : `Eerdere aanvragen (${done.length})`}</button>}
        {oldReqs && (
          <div className="list">
            {done.map((r) => <div key={r.id}><span>{r.naam} <span className="muted">· {r.email} · {r.telefoon}</span></span><span className="muted">{r.status} {day(r.decided)}</span></div>)}
          </div>
        )}
        <div className="lbl" style={{ margin: '10px 0 0' }}>Accounts</div>
      </>}
      {rows && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 360 }} placeholder="Zoek op naam, bedrijf, e-mail of telefoon" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">{rows.length} {rows.length === 1 ? 'account' : 'accounts'}</span>
      </div>}
      {rows && (
        <div className="list">
          {shown.map((r) => (
            <div key={r.email} style={{ gridTemplateColumns: '1fr auto', alignItems: 'start' }}>
              <div style={{ display: 'grid', gap: 3 }}>
                <b>{r.demo && <span className="tag" style={{ marginRight: 6 }}>Demo</span>}{r.company || '(nog geen bedrijfsnaam)'}{r.name ? <span className="muted" style={{ fontWeight: 400 }}> · {r.name}</span> : null}</b>
                <span className="muted" style={{ fontSize: 13 }}>{r.email}{r.phone ? ` · ${r.phone}` : ''}</span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {[r.trade ? tradeById(r.trade as TradeId)?.name : '', r.country === 'BE' ? 'België' : r.country === 'NL' ? 'Nederland' : '', `${r.customers} klanten`, r.crews ? `${r.crews} ploegen` : '', `bedrijfscode ${r.code}`].filter(Boolean).join(' · ')}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>Sinds {day(r.created)} · laatst aangemeld {day(r.seen)}</span>
                <label className="row" style={{ gap: 8, fontSize: 13 }}>
                  <span className="muted">Pakket</span>
                  <select className="input" style={{ maxWidth: 220, padding: '4px 8px' }} disabled={busy} value={r.plan ?? ''} onChange={async (e) => {
                    const plan = e.target.value;
                    if (await act('/admin/plan', { email: r.email, plan }) && r.email === s.email) useStore.getState().setSub({ plan: plan || null, at: Date.now() });
                  }}>
                    <option value="">Proefperiode (alles open)</option>
                    {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name} · €{p.price}/maand</option>)}
                  </select>
                </label>
              </div>
              {ask?.email === r.email
                ? <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'end' }}>
                    <button className="btn small primary" disabled={busy} onClick={() => reset(r)}>{busy ? 'Even geduld…' : 'Ja, maak het'}</button>
                    <button className="btn small" disabled={busy} onClick={() => setAsk(null)}>Annuleren</button>
                  </div>
                : r.email !== s.email && <button className="btn small" onClick={() => { setAsk(r); setMade(null); setErr(''); }}>Tijdelijk wachtwoord</button>}
            </div>
          ))}
          {!shown.length && <div><span className="muted">Geen accounts gevonden.</span></div>}
        </div>
      )}
    </>
  );
}
