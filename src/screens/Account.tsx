import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { CloudCard } from '../components/CloudCard';
import { call, owner } from '../sync/cloud';
import { t } from '../lib/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFounder } from './Beheer';
import { SECTIONS } from './Instellingen';
import type { ApiError } from '../sync/cloud';

const DEMO_EMAIL = 'info@janssens-dakwerken.be';

export function Account() {
  const a = useStore((s) => s.account)!;
  const reset = useStore((s) => s.reset);
  const rows: [string, string][] = [
    [t('Naam'), a.name], [t('Bedrijf'), a.company], [a.country === 'BE' ? t('Ondernemingsnummer') : t('KvK / btw'), a.vat || '—'],
    [t('E-mail'), a.email || '—'], [t('Telefoon'), a.phone || '—'], [t('Land'), a.country === 'BE' ? t('België') : t('Nederland')],
    [t('Vak'), tradeById(a.trade)?.name ?? ''],
  ];
  return (
    <>
      <div><div className="eyebrow">{t('Bedrijf')}</div><h1>{t('Account')}</h1></div>
      {/* oprichter: beheer bovenaan, meteen zichtbaar */}
      <FounderLink />
      {!owner.get() && !import.meta.env.VITE_DEMO && <div className="card" style={{ borderColor: 'var(--warn)' }}><b>{t('Niet online aangemeld')}</b><div className="muted" style={{ fontSize: 13 }}>{t('Dit toestel werkt nu zonder online account. Meld u hieronder aan bij "Online account" met uw e-mailadres en wachtwoord.')}</div></div>}
      <div className="list">{rows.map(([k, v]) => <div key={k}><span className="muted">{k}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span></div>)}</div>
      <div className="lbl">{t('Alles aanpassen')}</div>
      <div className="settings-menu">
        {SECTIONS.map((x) => (
          <Link key={x.id} className="settings-tile" to={x.to ?? `/instellingen?sectie=${x.id}`}>
            <b>{x.label}</b><small>{x.sub}</small><i aria-hidden>›</i>
          </Link>))}
      </div>
      <CloudCard />
      {owner.get() && <PasswordCard />}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {/* afmelden: uw gegevens blijven online bewaard; in de demo terug naar het aanmeldscherm */}
        {(owner.get() || import.meta.env.VITE_DEMO) && <button className="btn primary" onClick={async () => { const s = owner.get(); if (s) { await call('/logout', { method: 'POST', token: s.token }).catch(() => {}); owner.set(null); } reset(); }}>{t('Afmelden')}</button>}
        {!owner.get() && <button className="btn" onClick={reset}>{a.email === DEMO_EMAIL ? t('Demo verlaten') : t('Opnieuw beginnen (alles wissen)')}</button>}
      </div>
    </>
  );
}

/** Alleen voor de oprichter van AYB: naar het beheer van alle accounts. */
function FounderLink() {
  const founder = useFounder();
  if (!founder) return null;
  return (
    <div className="card row" style={{ gap: 12, justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <div><div className="lbl" style={{ margin: 0 }}>Beheer (oprichter)</div><span className="muted" style={{ fontSize: 13 }}>Alle vakmannen die AYB gebruiken, en hulp bij een vergeten wachtwoord.</span></div>
      <Link className="btn primary" to="/beheer">Beheer openen</Link>
    </div>
  );
}

/** Eigen wachtwoord wijzigen (ook na een tijdelijk wachtwoord van AYB). */
function PasswordCard() {
  const [open, setOpen] = useState(false);
  const [old, setOld] = useState('');
  const [nw, setNw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg('');
    try { await call('/password', { body: { old, new: nw }, token: owner.get()!.token }); setOld(''); setNw(''); setOpen(false); setMsg(t('Uw wachtwoord is gewijzigd.')); }
    catch (e) { setMsg((e as ApiError).message); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Wachtwoord')}</div>
      {!open && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => { setOpen(true); setMsg(''); }}>{t('Wachtwoord wijzigen')}</button>}
      {open && <>
        <label className="field"><span>{t('Huidig wachtwoord')}</span><input className="input" type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></label>
        <label className="field"><span>{t('Nieuw wachtwoord (minstens 8 tekens)')}</span><input className="input" type="password" autoComplete="new-password" value={nw} onChange={(e) => setNw(e.target.value)} /></label>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn small primary" disabled={!old || nw.length < 8 || busy} onClick={save}>{busy ? t('Even geduld…') : t('Bewaren')}</button>
          <button className="btn small" onClick={() => setOpen(false)}>{t('Annuleren')}</button>
        </div>
      </>}
      {msg && <span className="muted">{msg}</span>}
    </div>
  );
}
