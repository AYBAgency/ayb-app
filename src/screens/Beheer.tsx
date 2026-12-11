import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { tradeById, type TradeId } from '../data/trades';
import { call, owner, type ApiError } from '../sync/cloud';
import { PLANS } from '../lib/plans';
import { useStore } from '../store';
import { SectorPicker } from '../components/SectorPreview';

interface Row { email: string; name: string; company: string; phone: string; trade: string; country: string; code: string; created: number; seen?: number; crews: number; customers: number; demo?: boolean; plan?: string | null; setup?: { done: number; total: number } }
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
  const [prof, setProf] = useState<string | null>(null);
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
      {rows && <SectorPicker />}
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
        <Kpis rows={rows} />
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
                <span className="muted" style={{ fontSize: 12 }}>Sinds {day(r.created)} · laatst aangemeld {day(r.seen)}{r.setup ? ` · startlijst ${r.setup.done}/${r.setup.total}` : ''}</span>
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
                <button className="linkbtn" style={{ justifySelf: 'start', fontSize: 13 }} onClick={() => setProf(prof === r.email ? null : r.email)}>{prof === r.email ? 'Profiel sluiten' : 'Profiel bekijken'}</button>
                {prof === r.email && <Profiel email={r.email} token={s.token} />}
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

/** Cijfers bovenaan: hoeveel vakmannen, per pakket, actief, nieuw. Demo-accounts tellen apart. */
function Kpis({ rows }: { rows: Row[] }) {
  const real = rows.filter((r) => !r.demo);
  const now = Date.now(), m = new Date(); m.setDate(1); m.setHours(0, 0, 0, 0);
  const per = (id: string) => real.filter((r) => (r.plan ?? '') === id).length;
  const k: [string, number, string][] = [
    ['Vakmannen', real.length, `${rows.length - real.length} demo-accounts`],
    ['Actief', real.filter((r) => r.seen && now - r.seen < 7 * 86400000).length, 'laatste 7 dagen aangemeld'],
    ['Nieuw', real.filter((r) => r.created >= m.getTime()).length, 'deze maand'],
    ['Account in orde', real.filter((r) => r.setup && r.setup.done === r.setup.total).length, 'startlijst helemaal klaar'],
  ];
  return (
    <>
      <div className="kpis">{k.map(([l, v, sub]) => <div key={l} className="kpi"><b>{v}</b><span>{l}</span><small>{sub}</small></div>)}</div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="tag">Proefperiode {per('')}</span>
        {PLANS.map((p) => <span key={p.id} className="tag">{p.name} {per(p.id)}</span>)}
        <span className="tag">Omzet €{real.reduce((a, r) => a + (PLANS.find((p) => p.id === r.plan)?.price ?? 0), 0)}/maand</span>
      </div>
    </>
  );
}

interface Detail {
  email: string; code: string; created: number; plan: string | null; seen: number | null; devices: number;
  profile: null | { name: string; company: string; vat: string; email: string; phone: string; address: string; trade: string; country: string; lang: string; logo: boolean; reviewUrl: string; books: string; device: string;
    hourly: number; marginMaterial: number; marginLabour: number; deposit: number; paymentDays: number; suppliers: number; articles: number; orderEmail: string; crews: { name: string; members: string; size: number | null; pin: boolean }[] };
  stats: { customers: number; measured: number; quotes: number; signed: number; jobs: number; done: number; invoiced: number; paid: number; open: number; late: number };
  setup: { id: string; text: string; done: boolean }[];
  log: { at: number; what: string }[];
  events: { t: string; who: string; at: number; name: string }[];
}
const EV: Record<string, string> = { 'sign-quote': 'Klant tekende de offerte', 'sign-extra': 'Klant tekende meerwerk', 'decline-extra': 'Klant weigerde meerwerk', change: 'Klant vroeg een wijziging',
  notify: 'Klant koos meldingen', lang: 'Klant koos een taal', shift: 'Ploeg klokte in of uit', report: 'Ploeg stuurde een melding', reminder: 'Herinnering verstuurd', sent: 'Factuur verstuurd',
  paid: 'Factuur betaald', crew: 'Ploeg paste haar samenstelling aan', closed: 'Afrondingsrapport gemaild' };
const when = (ms: number) => new Date(ms).toLocaleString('nl-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const eur = (n: number) => `€${n.toLocaleString('nl-BE')}`;

/** Profiel van één vakman, alleen lezen: gegevens, cijfers, startlijst en wat er recent veranderde. */
function Profiel({ email, token }: { email: string; token: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { call<Detail>(`/admin/account?email=${encodeURIComponent(email)}`, { token }).then(setD, (e: ApiError) => setErr(e.message)); }, [email, token]);
  if (err) return <div className="err">{err}</div>;
  if (!d) return <p className="muted" style={{ margin: 0 }}>Even geduld…</p>;
  const p = d.profile, st = d.stats;
  const line = (l: string, v: React.ReactNode) => <div className="prof-row"><span className="muted">{l}</span><span>{v || '—'}</span></div>;
  const feed = [...d.log.map((x) => ({ at: x.at, what: x.what, who: 'vakman' })), ...d.events.map((x) => ({ at: x.at, what: `${EV[x.t] ?? x.t}${x.name ? `: ${x.name}` : ''}`, who: x.who }))]
    .sort((a, b) => b.at - a.at).slice(0, 25);
  return (
    <div className="prof">
      <div className="lbl" style={{ margin: 0 }}>Gegevens</div>
      {p ? <div className="prof-grid">
        {line('Bedrijf', p.company)}{line('Naam', p.name)}{line('Btw', p.vat)}{line('E-mail', p.email)}{line('Telefoon', p.phone)}{line('Adres', p.address)}
        {line('Vak', tradeById(p.trade as TradeId)?.name ?? p.trade)}{line('Taal klanten', p.lang.toUpperCase())}{line('Logo', p.logo ? 'ja' : 'nee')}{line('Reviewlink', p.reviewUrl)}
        {line('Facturatieprogramma', p.books)}{line('Meettoestel', p.device)}{line('Uurloon', eur(p.hourly))}{line('Marges', `${p.marginMaterial}% materiaal · ${p.marginLabour}% arbeid`)}
        {line('Voorschot', `${p.deposit}%`)}{line('Betaaltermijn', `${p.paymentDays} dagen`)}{line('Prijslijsten', `${p.suppliers} (${p.articles} artikels)`)}{line('Bestelmail', p.orderEmail)}
        {line('Ploegen', p.crews.map((c) => `${c.name}${c.size ? ` (${c.size} man)` : ''}${c.pin ? ' · pincode' : ''}`).join(', '))}
        {line('Toestellen aangemeld', d.devices)}
      </div> : <p className="muted" style={{ margin: 0 }}>Nog geen gegevens bewaard (nooit online gegaan).</p>}
      <div className="lbl" style={{ margin: '8px 0 0' }}>Cijfers</div>
      <div className="prof-grid">
        {line('Klanten', `${st.customers} (${st.measured} opgemeten)`)}{line('Offertes', `${st.quotes} (${st.signed} getekend)`)}{line('Werven', `${st.jobs} bezig · ${st.done} klaar`)}
        {line('Gefactureerd', eur(st.invoiced))}{line('Betaald', eur(st.paid))}{line('Staat open', `${eur(st.open)}${st.late ? ` · ${st.late} te laat` : ''}`)}
      </div>
      {!!d.setup.length && <>
        <div className="lbl" style={{ margin: '8px 0 0' }}>Startlijst ({d.setup.filter((x) => x.done).length}/{d.setup.length})</div>
        <ul className="prof-setup">{d.setup.map((x) => <li key={x.id} className={x.done ? 'done' : ''}>{x.done ? '✓' : '○'} {x.text}</li>)}</ul>
      </>}
      <div className="lbl" style={{ margin: '8px 0 0' }}>Aanpassingen</div>
      {feed.length ? <ul className="prof-feed">{feed.map((x, i) => <li key={i}><span className="muted">{when(x.at)}</span><span>{x.what}</span><span className="muted">{x.who}</span></li>)}</ul>
        : <p className="muted" style={{ margin: 0 }}>Nog geen aanpassingen.</p>}
    </div>
  );
}
