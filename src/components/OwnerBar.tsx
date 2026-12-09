import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../store';
import { crewsOf } from '../lib/planning';
import { call, cloudOn, owner } from '../sync/cloud';
import { t } from '../lib/ui';

/**
 * Balk voor de vakman bovenaan het ploegportaal: ploeg kiezen, pincode meteen wijzigen, ploeg aanpassen.
 * De ploeg zelf (met eigen login) ziet deze balk niet.
 */
export function CrewOwnerBar({ crewId, onCrew }: { crewId: string; onCrew: (id: string) => void }) {
  const account = useStore((s) => s.account)!;
  const crews = crewsOf(account);
  const sess = cloudOn ? owner.get() : null;
  const [pin, setPin] = useState('');
  const [has, setHas] = useState<string[] | null>(null);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { if (sess) call<{ withPin: string[] }>('/crews', { token: sess.token }).then((r) => setHas(r.withPin), () => setHas([])); }, [sess?.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPin(''); setMsg(''); setOpen(false); }, [crewId]);
  const save = async () => {
    if (!sess) return;
    try { const r = await call<{ withPin: string[] }>('/crews', { method: 'PUT', body: { crews: [{ id: crewId, pin }] }, token: sess.token }); setHas(r.withPin); setPin(''); setOpen(false); setMsg(t('Nieuwe pincode bewaard.')); }
    catch (e) { setMsg((e as Error).message); }
  };
  const set = has?.includes(crewId);
  return (
    <section className="owner-bar">
      <div className="owner-row">
        <span className="lbl" style={{ margin: 0 }}>{t('Ploeg')}</span>
        <select className="input" value={crewId} onChange={(e) => onCrew(e.target.value)}>{crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <Link className="btn small" to="/instellingen?sectie=ploegen">{t('Ploegen aanpassen')}</Link>
      </div>
      {sess ? <div className="owner-row">
        <span className="muted" style={{ fontSize: 13 }}>{t('Aanmelden met bedrijfscode')} <b className="mono" style={{ color: 'var(--accent)' }}>{sess.code}</b> · {set ? t('pincode ingesteld') : t('nog geen pincode')}</span>
        {open
          ? <span className="owner-row" style={{ gap: 6 }}>
              <input className="input mono" style={{ width: 130 }} inputMode="numeric" autoFocus placeholder={t('4 tot 8 cijfers')} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} />
              <button className="btn small primary" disabled={pin.length < 4} onClick={save}>{t('Bewaren')}</button>
              <button className="btn small" onClick={() => { setOpen(false); setPin(''); }}>{t('Annuleren')}</button>
            </span>
          : <button className="btn small" onClick={() => { setOpen(true); setMsg(''); }}>{set ? t('Pincode wijzigen') : t('Pincode instellen')}</button>}
        {msg && <span className="muted" style={{ fontSize: 13 }}>{msg}</span>}
      </div> : <div className="owner-row"><span className="muted" style={{ fontSize: 13 }}>{t('Pincodes voor de ploeg stelt u in zodra u online aangemeld bent (Account).')}</span></div>}
    </section>
  );
}

/** Balk voor de vakman bovenaan de klantenpagina: klant kiezen en meteen naar zijn gegevens, offerte of planning. */
export function CustomerOwnerBar({ id }: { id: string }) {
  const customers = useStore((s) => s.customers);
  const nav = useNavigate();
  const c = customers.find((x) => x.id === id);
  return (
    <section className="owner-bar">
      <div className="owner-row">
        <span className="lbl" style={{ margin: 0 }}>{t('Klant')}</span>
        <select className="input" value={id} onChange={(e) => nav(`/portaal/${e.target.value}`)}>{customers.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.city}</option>)}</select>
      </div>
      <div className="owner-row">
        <Link className="btn small" to={`/klant/${id}/profiel`}>{t('Gegevens aanpassen')}</Link>
        {c && !c.quote?.signedAt && <Link className="btn small" to={`/klant/${id}/wensen`}>{t('Wensen en offerte aanpassen')}</Link>}
        {c?.quote?.signedAt && <Link className="btn small" to={`/klant/${id}/profiel?map=start`}>{t('Startdatum aanpassen')}</Link>}
      </div>
      <span className="muted" style={{ fontSize: 13 }}>{t('Wat u aanpast, ziet de klant meteen op zijn pagina.')}</span>
    </section>
  );
}
