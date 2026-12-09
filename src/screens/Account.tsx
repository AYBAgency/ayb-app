import { useStore } from '../store';
import { CloudCard } from '../components/CloudCard';
import { API, call, owner } from '../sync/cloud';
import { t } from '../lib/ui';
import { useEffect, useState } from 'react';
import { bioInfo, bioOff, bioSave, bioSaved, bioUpdate } from '../lib/biometric';
import { Link } from 'react-router-dom';
import { useFounder } from './Beheer';
import { SECTIONS } from './Instellingen';
import type { ApiError } from '../sync/cloud';
import { Lock, usePlan } from '../components/Gate';
import { allows, featureOf } from '../lib/plans';

const DEMO_EMAIL = 'info@janssens-dakwerken.be';

export function Account() {
  const a = useStore((s) => s.account)!;
  const reset = useStore((s) => s.reset);
  const plan = usePlan();
  const shut = (to?: string) => { const f = to ? featureOf(to) : null; return !!f && !allows(plan, f); };
  return (
    <>
      <div><div className="eyebrow">{t('Bedrijf')}</div><h1>{t('Account')}</h1></div>
      {/* oprichter: beheer bovenaan, meteen zichtbaar */}
      <FounderLink />
      {!owner.get() && !import.meta.env.VITE_DEMO && <div className="card" style={{ borderColor: 'var(--warn)' }}><b>{t('Niet online aangemeld')}</b><div className="muted" style={{ fontSize: 13 }}>{t('Dit toestel werkt nu zonder online account. Meld u hieronder aan bij "Online account" met uw e-mailadres en wachtwoord.')}</div></div>}
      <div className="settings-menu">
        {SECTIONS.map((x) => (
          <Link key={x.id} className="settings-tile" to={x.to ?? `/instellingen?sectie=${x.id}`}>
            <b>{x.label}{shut(x.to) && <> <Lock /></>}</b><small>{x.sub}</small><i aria-hidden>›</i>
          </Link>))}
      </div>
      <CloudCard />
      {owner.get() && <BioCard />}
      {owner.get() && <PasswordCard />}
      {owner.get() && <DeleteCard onDone={reset} />}
      {API && <div className="row" style={{ gap: 16, flexWrap: 'wrap', fontSize: 14 }}>
        <a className="linkbtn" href={`${API}/privacy`} target="_blank" rel="noopener noreferrer">{t('Privacybeleid')}</a>
        <a className="linkbtn" href={`${API}/support`} target="_blank" rel="noopener noreferrer">{t('Hulp en contact')}</a>
      </div>}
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

/** Inloggen met Face ID / Touch ID aan- of uitzetten (alleen in de app op een toestel dat het kan). */
function BioCard() {
  const [label, setLabel] = useState('');
  const [on, setOn] = useState(false);
  const [pass, setPass] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void (async () => { const i = await bioInfo(); if (i.available) { setLabel(i.label); setOn(await bioSaved()); } })(); }, []);
  if (!label) return null;
  const enable = async () => {
    const s = owner.get()!; setBusy(true); setMsg('');
    try {
      await call('/login', { body: { email: s.email, password: pass } }); // wachtwoord nakijken
      if (await bioSave(s.email, pass, label)) { setOn(true); setPass(''); } else setMsg(t('{b} werd niet bevestigd.', { b: label }));
    } catch (e) { setMsg((e as ApiError).message); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Inloggen met {b}', { b: label })}</div>
      {on ? <>
        <span className="muted">{t('Staat aan. U logt in zonder wachtwoord te typen.')}</span>
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={async () => { await bioOff(); setOn(false); }}>{t('Uitzetten')}</button>
      </> : <>
        <span className="muted">{t('Vul één keer uw wachtwoord in. Daarna logt u in met {b}.', { b: label })}</span>
        <input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} aria-label={t('Wachtwoord')} />
        <button className="btn small primary" style={{ justifySelf: 'start' }} disabled={pass.length < 8 || busy} onClick={enable}>{busy ? t('Even geduld…') : t('Aanzetten')}</button>
      </>}
      {msg && <span className="muted">{msg}</span>}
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
    try { await call('/password', { body: { old, new: nw }, token: owner.get()!.token }); await bioUpdate(owner.get()!.email, nw); setOld(''); setNw(''); setOpen(false); setMsg(t('Uw wachtwoord is gewijzigd.')); }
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

/** Account volledig verwijderen (Apple 5.1.1(v), Google Play): alles van het bedrijf wordt online gewist, niet enkel afgemeld. */
function DeleteCard({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState('');
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    const s = owner.get(); if (!s) return;
    setBusy(true); setMsg('');
    try {
      await call('/account', { method: 'DELETE', body: { password: pass }, token: s.token });
      await bioOff().catch(() => {});
      owner.set(null);
      onDone();
    } catch (e) { setMsg((e as ApiError).message); setBusy(false); }
  };
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Account verwijderen')}</div>
      {!open && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => { setOpen(true); setMsg(''); }}>{t('Account verwijderen')}</button>}
      {open && <>
        <span className="muted" style={{ fontSize: 14 }}>{t('Uw account, uw klanten, offertes, planning en ploegen worden definitief gewist. Dit kan niet ongedaan gemaakt worden. Facturen in uw eigen facturatieprogramma blijven daar bewaard.')}</span>
        <label className="field"><span>{t('Wachtwoord')}</span><input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
        <label className="row" style={{ gap: 8, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />{t('Ik begrijp dat alles definitief gewist wordt.')}</label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn small" style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }} disabled={!pass || !sure || busy} onClick={go}>{busy ? t('Even geduld…') : t('Definitief verwijderen')}</button>
          <button className="btn small" onClick={() => { setOpen(false); setPass(''); setSure(false); }}>{t('Annuleren')}</button>
        </div>
      </>}
      {msg && <span className="muted">{msg}</span>}
    </div>
  );
}
