import { useEffect, useState } from 'react';
import { call, type ApiError } from '../sync/cloud';

interface Amb { id: string; code: string; naam: string; bedrijf?: string; email: string; kbo?: string; btw: number; iban?: string; status: 'actief' | 'gestopt' | 'beeindigd'; created: number; klanten: number; betalend: number; saldo: number }
interface Rij { ambassadeur: string; code?: string; naam?: string; bedrijf?: string; email?: string; kbo?: string; btw?: number; iban?: string; overgedragen: number; dezeMaand: number; totaal: number; reedsBetaald: number; uitbetalen: boolean; lijnen: { bedrijfscode: string | null; basis: number; rate: number; cents: number; note: string | null }[] }

const eur = (c: number) => (c / 100).toLocaleString('nl-BE', { style: 'currency', currency: 'EUR' });
const dezeMaand = () => new Date().toISOString().slice(0, 7);
const vorigeMaand = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); };
const statusTekst = { actief: 'Actief', gestopt: 'Gestopt (commissie loopt door)', beeindigd: 'Beëindigd (zware fout)' };
const leeg = { naam: '', bedrijf: '', email: '', kbo: '', iban: '', code: '', btw: 1 };

/** Beheer > Ambassadeurs: codes uitdelen, klanten per ambassadeur, maandafrekening en uitbetalingen. */
export function BeheerAmbassadeurs({ token }: { token: string }) {
  const [list, setList] = useState<Amb[]>([]);
  const [maand, setMaand] = useState(vorigeMaand());
  const [rijen, setRijen] = useState<Rij[]>([]);
  const [nieuw, setNieuw] = useState<typeof leeg | null>(null);
  const [bet, setBet] = useState<{ bedrijfscode: string; bedrag: string; maanden: string } | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    call<{ ambassadeurs: Amb[] }>('/admin/ambassadeurs', { token }).then((r) => setList(r.ambassadeurs), (e: ApiError) => setErr(e.message));
    call<{ rijen: Rij[] }>(`/admin/ambassadeurs/afrekening?maand=${maand}`, { token }).then((r) => setRijen(r.rijen), () => setRijen([]));
  };
  useEffect(load, [token, maand]);

  const act = async (path: string, body: object, ok?: string) => {
    setBusy(true); setErr(''); setMsg('');
    try { await call(path, { body, token }); if (ok) setMsg(ok); load(); return true; }
    catch (e) { setErr((e as ApiError).message); return false; }
    finally { setBusy(false); }
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
        <div className="lbl" style={{ margin: 0 }}>Ambassadeurs ({list.length})</div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn small" onClick={() => setBet(bet ? null : { bedrijfscode: '', bedrag: '', maanden: '1' })}>Betaling met de hand boeken</button>
          <button className="btn small" onClick={() => setNieuw(nieuw ? null : { ...leeg })}>Nieuwe ambassadeur</button>
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      {msg && <p className="muted" style={{ margin: 0, color: 'var(--accent)' }}>{msg}</p>}
      {nieuw && (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Pas na de ondertekende overeenkomst. Laat de code leeg, dan maakt AYB er een (bv. JANP27).</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {(['naam', 'bedrijf', 'email', 'kbo', 'iban', 'code'] as const).map((k) => (
              <input key={k} className="input" style={{ maxWidth: 220 }} placeholder={{ naam: 'Naam', bedrijf: 'Bedrijfsnaam', email: 'E-mailadres', kbo: 'Ondernemingsnummer', iban: 'IBAN', code: 'Code (mag leeg)' }[k]} value={nieuw[k]} onChange={(e) => setNieuw({ ...nieuw, [k]: e.target.value })} />
            ))}
            <select className="input" style={{ maxWidth: 220 }} value={nieuw.btw} onChange={(e) => setNieuw({ ...nieuw, btw: +e.target.value })}>
              <option value={1}>Btw-plichtig</option>
              <option value={0}>Vrijstellingsregeling</option>
            </select>
          </div>
          <button className="btn small primary" style={{ justifySelf: 'start' }} disabled={busy || !nieuw.naam || !nieuw.email} onClick={async () => { if (await act('/admin/ambassadeurs', nieuw, 'Ambassadeur toegevoegd.')) setNieuw(null); }}>Toevoegen</button>
        </div>
      )}
      {bet && (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Alleen voor betalingen buiten de website om (bv. een overschrijving). Bedrag excl. btw, na korting. Betalingen via de website komen vanzelf binnen.</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 180 }} placeholder="Bedrijfscode" value={bet.bedrijfscode} onChange={(e) => setBet({ ...bet, bedrijfscode: e.target.value })} />
            <input className="input" style={{ maxWidth: 180 }} inputMode="decimal" placeholder="Bedrag excl. btw (€)" value={bet.bedrag} onChange={(e) => setBet({ ...bet, bedrag: e.target.value })} />
            <select className="input" style={{ maxWidth: 180 }} value={bet.maanden} onChange={(e) => setBet({ ...bet, maanden: e.target.value })}>
              <option value="1">Voor 1 maand</option>
              <option value="12">Voor 1 jaar</option>
            </select>
          </div>
          <button className="btn small primary" style={{ justifySelf: 'start' }} disabled={busy || !bet.bedrijfscode || !bet.bedrag} onClick={async () => {
            const bedrag = Math.round(parseFloat(bet.bedrag.replace(',', '.')) * 100);
            if (await act('/admin/betaling', { bedrijfscode: bet.bedrijfscode, bedrag, maanden: +bet.maanden }, 'Betaling geboekt.')) setBet(null);
          }}>Boeken</button>
        </div>
      )}
      {!list.length && <p className="muted" style={{ margin: 0 }}>Nog geen ambassadeurs.</p>}
      {!!list.length && (
        <div className="list">
          {list.map((a) => (
            <div key={a.id} style={{ alignItems: 'start' }}>
              <div style={{ display: 'grid', gap: 3 }}>
                <b>{a.naam}{a.bedrijf ? <span className="muted" style={{ fontWeight: 400 }}> · {a.bedrijf}</span> : null} <span className="tag">{a.code}</span></b>
                <span className="muted" style={{ fontSize: 13 }}>getayb.io/?ref={a.code} · {a.email}</span>
                <span className="muted" style={{ fontSize: 13 }}>{a.klanten} aangebracht · {a.betalend} betalend · openstaand {eur(a.saldo)} · {statusTekst[a.status]}</span>
              </div>
              <select className="input" style={{ maxWidth: 160 }} disabled={busy} value={a.status} onChange={(e) => act('/admin/ambassadeurs/status', { id: a.id, status: e.target.value })}>
                <option value="actief">Actief</option>
                <option value="gestopt">Gestopt</option>
                <option value="beeindigd">Beëindigd</option>
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
        <div className="lbl" style={{ margin: 0 }}>Afrekening</div>
        <input className="input" style={{ maxWidth: 180 }} type="month" max={dezeMaand()} value={maand} onChange={(e) => e.target.value && setMaand(e.target.value)} />
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Stuur elke ambassadeur vóór de 10e zijn afrekening van de vorige maand. Hij factureert dat bedrag; u betaalt vóór de 20e en drukt dan op Uitbetaald. Onder €50 schuift het door naar de volgende maand, behalve in december.</p>
      {!rijen.length && <p className="muted" style={{ margin: 0 }}>Geen commissie in deze maand.</p>}
      {!!rijen.length && (
        <div className="list">
          {rijen.map((r) => (
            <div key={r.ambassadeur} style={{ alignItems: 'start' }}>
              <div style={{ display: 'grid', gap: 3 }}>
                <b>{r.naam} <span className="muted" style={{ fontWeight: 400 }}>· {r.code}</span></b>
                {r.lijnen.map((l, i) => <span key={i} className="muted" style={{ fontSize: 13 }}>{l.note === 'terugbetaling' ? 'Terugbetaling' : 'Klant'} {l.bedrijfscode ?? ''}: {Math.round(l.rate * 100)}% van {eur(l.basis)} = {eur(l.cents)}</span>)}
                <span style={{ fontSize: 13 }}>{r.overgedragen ? `Overgedragen ${eur(r.overgedragen)} + ` : ''}deze maand {eur(r.dezeMaand)} = <b>{eur(r.totaal)}</b>{r.btw ? ' + btw' : ' (vrijstelling)'}{r.iban ? ` · ${r.iban}` : ''}</span>
              </div>
              {r.reedsBetaald
                ? <span className="muted">Uitbetaald {eur(r.reedsBetaald)}</span>
                : r.uitbetalen
                  ? <button className="btn small primary" disabled={busy} onClick={() => act('/admin/ambassadeurs/uitbetaald', { ambassadeur: r.ambassadeur, maand, bedrag: r.totaal }, 'Uitbetaling genoteerd.')}>Uitbetaald</button>
                  : <span className="muted">Schuift door</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
