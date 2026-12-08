import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { tradeById } from '../data/trades';
import type { TradeId } from '../store';
import { call, owner, type ApiError } from '../sync/cloud';

interface Row { email: string; name: string; company: string; phone: string; trade: string; country: string; code: string; created: number; seen?: number; crews: number; customers: number }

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

  useEffect(() => {
    if (!s) return;
    call<{ accounts: Row[] }>('/admin/accounts', { token: s.token }).then((r) => setRows(r.accounts), (e: ApiError) => setErr(e.status === 403 ? 'Alleen de oprichter van AYB kan dit scherm openen.' : e.message));
  }, [s?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <Navigate to="/account" />;

  const reset = async (r: Row) => {
    setBusy(true);
    try { const x = await call<{ password: string }>('/admin/reset', { body: { email: r.email }, token: s.token }); setMade({ email: r.email, password: x.password }); setAsk(null); }
    catch (e) { setErr((e as ApiError).message); setAsk(null); }
    setBusy(false);
  };

  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter((r) => !needle || [r.email, r.name, r.company, r.phone, r.code].some((v) => v.toLowerCase().includes(needle)));

  return (
    <>
      <div><div className="eyebrow">Oprichter</div><h1>Beheer</h1></div>
      <p className="muted" style={{ margin: 0 }}>Alle vakmannen en bedrijven die AYB gebruiken. Vergat iemand het wachtwoord, maak dan een tijdelijk wachtwoord en geef het door (bv. telefonisch). Wachtwoorden zelf kan niemand zien, ook u niet.</p>
      {rows && <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 360 }} placeholder="Zoek op naam, bedrijf, e-mail of telefoon" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">{rows.length} {rows.length === 1 ? 'account' : 'accounts'}</span>
      </div>}
      {err && <div className="err">{err}</div>}
      {!rows && !err && <p className="muted">Even geduld…</p>}
      {made && (
        <div className="card" style={{ display: 'grid', gap: 8, borderColor: 'var(--accent)' }}>
          <div className="lbl" style={{ margin: 0 }}>Tijdelijk wachtwoord voor {made.email}</div>
          <div className="mono" style={{ fontSize: 28, letterSpacing: '.08em', color: 'var(--accent)', userSelect: 'all' }}>{made.password}</div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Dit ziet u maar één keer. Geef het door aan de vakman: hij meldt zich ermee aan en kiest daarna bij Account een eigen wachtwoord. Hij is op zijn andere toestellen afgemeld.</p>
          <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => setMade(null)}>Sluiten</button>
        </div>
      )}
      {rows && (
        <div className="list">
          {shown.map((r) => (
            <div key={r.email} style={{ gridTemplateColumns: '1fr auto', alignItems: 'start' }}>
              <div style={{ display: 'grid', gap: 3 }}>
                <b>{r.company || '(nog geen bedrijfsnaam)'}{r.name ? <span className="muted" style={{ fontWeight: 400 }}> · {r.name}</span> : null}</b>
                <span className="muted" style={{ fontSize: 13 }}>{r.email}{r.phone ? ` · ${r.phone}` : ''}</span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {[r.trade ? tradeById(r.trade as TradeId)?.name : '', r.country === 'BE' ? 'België' : r.country === 'NL' ? 'Nederland' : '', `${r.customers} klanten`, r.crews ? `${r.crews} ploegen` : '', `bedrijfscode ${r.code}`].filter(Boolean).join(' · ')}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>Sinds {day(r.created)} · laatst aangemeld {day(r.seen)}</span>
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
