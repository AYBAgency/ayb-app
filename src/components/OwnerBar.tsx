import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { crewsOf } from '../lib/planning';
import { call, cloudOn, owner } from '../sync/cloud';
import { t } from '../lib/ui';

/**
 * Balk voor de vakman bovenaan het ploegportaal: ploeg kiezen, pincode meteen wijzigen, ploeg aanpassen.
 * De ploeg zelf (met eigen login) ziet deze balk niet.
 */
export function CrewOwnerBar({ crewId, onCrew, part }: { crewId: string; onCrew: (id: string) => void; part: 'kies' | 'code' }) {
  const account = useStore((s) => s.account)!;
  const crews = crewsOf(account);
  const sess = cloudOn ? owner.get() : null;
  const [has, setHas] = useState<string[] | null>(null);
  const [fresh, setFresh] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (sess) call<{ withPin: string[] }>('/crews', { token: sess.token }).then((r) => setHas(r.withPin), () => setHas([])); }, [sess?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setFresh(''); setMsg(''); }, [crewId]);
  /** Maakt een willekeurige code van 6 cijfers, bewaart ze en toont ze één keer. */
  const make = async () => {
    if (!sess) return;
    const n = new Uint32Array(1); crypto.getRandomValues(n);
    const pin = String(100000 + (n[0] % 900000));
    setBusy(true); setMsg('');
    try { const r = await call<{ withPin: string[] }>('/crews', { method: 'PUT', body: { crews: [{ id: crewId, pin }] }, token: sess.token }); setHas(r.withPin); setFresh(pin); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  const set = has?.includes(crewId);
  if (part === 'kies') return (
    <section className="owner-bar">
      <div className="owner-row">
        <span className="lbl" style={{ margin: 0 }}>{t('Ploeg')}</span>
        <select className="input" value={crewId} onChange={(e) => onCrew(e.target.value)}>{crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      <span className="muted" style={{ fontSize: 13 }}>{t('Zo ziet de ploeg haar app. U kunt hier voor hen klokken; onderaan maakt u een nieuwe code.')}</span>
    </section>
  );
  return (
    <section className="owner-bar">
      <div className="lbl" style={{ margin: 0 }}>{t('Aanmelden voor de ploeg')}</div>
      {sess ? <>
        <div className="owner-row">
          <span className="muted" style={{ fontSize: 13 }}>{t('Aanmelden met bedrijfscode')} <b className="mono" style={{ color: 'var(--accent)' }}>{sess.code}</b> · {set ? t('pincode ingesteld') : t('nog geen pincode')}</span>
          <button className="btn small primary" disabled={busy} onClick={make}>{t('Nieuwe code maken')}</button>
        </div>
        {fresh && <div className="owner-row"><span style={{ fontSize: 14 }}>{t('Nieuwe pincode:')} <b className="mono" style={{ fontSize: 20, letterSpacing: 2, color: 'var(--accent)' }}>{fresh}</b></span><span className="muted" style={{ fontSize: 13 }}>{t('Geef deze code door aan de ploeg. De oude code werkt niet meer.')}</span></div>}
        {msg && <span className="muted" style={{ fontSize: 13 }}>{msg}</span>}
      </> : <div className="owner-row"><span className="muted" style={{ fontSize: 13 }}>{t('Pincodes voor de ploeg maakt u zodra u online aangemeld bent (Account).')}</span></div>}
    </section>
  );
}

/** Balk voor de vakman bovenaan de klantenpagina: klant kiezen. Alleen bekijken, niets aanpassen. */
export function CustomerOwnerBar({ id }: { id: string }) {
  const customers = useStore((s) => s.customers);
  const nav = useNavigate();
  return (
    <section className="owner-bar">
      <div className="owner-row">
        <span className="lbl" style={{ margin: 0 }}>{t('Klant')}</span>
        <select className="input" value={id} onChange={(e) => nav(`/portaal/${e.target.value}`)}>{customers.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.city}</option>)}</select>
      </div>
      <span className="muted" style={{ fontSize: 13 }}>{t('Alleen bekijken: zo ziet de klant zijn pagina. Knoppen werken hier niet.')}</span>
    </section>
  );
}
