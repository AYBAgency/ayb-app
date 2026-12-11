import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, ApiError } from '../sync/cloud';
import { t, uiLocale } from '../lib/ui';

interface Provider { id: string; name: string; countries: string[]; kind: 'oauth' | 'key'; ready: boolean }
interface Books { providers: Provider[]; connected?: { id: string; name: string; since: number; error?: string; sent: number; paid: number } }

/**
 * Instellingen: het eigen facturatieprogramma koppelen. Daarna maakt AYB de factuur daarin aan,
 * het programma verstuurt ze (en de herinneringen) en AYB ziet wanneer er betaald is.
 */
export function BooksCard() {
  const a = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateAccount);
  const [b, setB] = useState<Books | null>(null);
  const [err, setErr] = useState('');
  const [wait, setWait] = useState('');
  const [form, setForm] = useState<Provider | null>(null);
  const [kf, setKf] = useState({ url: '', login: a.email, key: '', db: '' });
  const [busy, setBusy] = useState(false);
  const s = owner.get();

  const load = async () => {
    if (!s) return;
    try {
      const r = await call<Books>('/books', { token: s.token });
      setB(r);
      const now = r.connected ? { id: r.connected.id, name: r.connected.name } : undefined;
      if (now?.id !== a.books?.id) update({ books: now });
      return r;
    } catch (e) { setErr((e as ApiError).message); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // na het koppelen in het venster van het programma: even nakijken tot het gelukt is
  useEffect(() => {
    if (!wait) return;
    let n = 0;
    const id = setInterval(async () => { const r = await load(); if (r?.connected || ++n > 60) { clearInterval(id); setWait(''); } }, 3000);
    return () => clearInterval(id);
  }, [wait]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cloudOn) return null;

  const start = async (p: Provider) => {
    setErr('');
    if (p.kind === 'key') { setForm(p); setKf({ url: '', db: '', key: '', login: p.id === 'robaws' ? '' : a.email }); return; }
    try {
      const { url } = await call<{ url: string }>(`/books/${p.id}/start`, { method: 'POST', token: s!.token });
      window.open(url, '_blank');
      setWait(p.name);
    } catch (e) { setErr((e as ApiError).message); }
  };
  const sendKey = async () => {
    setErr(''); setBusy(true);
    try { await call(`/books/${form!.id}/key`, { body: kf, token: s!.token }); setForm(null); setKf({ ...kf, key: '' }); await load(); }
    catch (e) { setErr((e as ApiError).message); }
    setBusy(false);
  };
  const stop = async () => { await call('/books', { method: 'DELETE', token: s!.token }).catch(() => {}); update({ books: undefined }); load(); };
  const sync = async () => { await call('/books/sync', { method: 'POST', token: s!.token }).catch((e) => setErr((e as ApiError).message)); load(); };

  const c = b?.connected;
  const list = (b?.providers ?? []).filter((p) => p.countries.includes(a.country)).concat((b?.providers ?? []).filter((p) => !p.countries.includes(a.country)));
  return (
    <div className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Uw facturatieprogramma')}</div>
      {!s ? <p className="muted" style={{ margin: 0 }}>{t('Maak eerst een online account bij Account. Daarna koppelt u hier uw facturatieprogramma.')}</p>
        : c ? <>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div><b>{t('Gekoppeld met {name}', { name: c.name })}</b><div className="muted" style={{ fontSize: 13 }}>{t('Sinds {v} · {sent} facturen verstuurd · {paid} betaald', { v: new Date(c.since).toLocaleDateString(uiLocale()), sent: c.sent, paid: c.paid })}</div></div>
            <span className="tag ok">{t('Actief')}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Elke nieuwe factuur (voorschot na de handtekening, eindfactuur als de werf af is) komt in {name} en wordt van daaruit naar de klant gestuurd. De herinneringen stelt u in {name} zelf in. AYB ziet vanzelf wanneer er betaald is.', { name: c.name })}</p>
          {c.error && <div className="err">{t('Laatste poging lukte niet: {error}', { error: c.error })}</div>}
          <div className="row" style={{ gap: 8 }}><button className="btn small" onClick={sync}>{t('Nu nakijken')}</button><button className="btn small" onClick={stop}>{t('Ontkoppelen')}</button></div>
        </>
        : <>
          <p className="muted" style={{ margin: 0 }}>{t('Koppel het programma waarmee u nu factureert. Dan maakt AYB de facturen daarin aan, en vertrekken de factuur en de herinneringen uit uw eigen programma, met uw eigen naam en nummering.')}</p>
          {form ? <div style={{ display: 'grid', gap: 10 }}>
            <b>{t('{name} koppelen', { name: form.name })}</b>
            {form.id === 'robaws' ? <>
              <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
                <li>{t('Maak in Robaws een nieuwe gebruiker "AYB" met een rol die klanten en verkoopfacturen mag beheren, en vink')}{' '}<i>{t('API-only')}</i>{' '}{t('aan (zo een gebruiker is gratis).')}</li>
                <li>{t('Open het profiel van die gebruiker, zet de API-toegang aan en klik op')}{' '}<i>{t('Nieuwe access key')}</i>.</li>
                <li>{t('Kopieer de access key en de secret (die ziet u maar één keer) en plak ze hieronder.')}</li>
              </ol>
              <div className="grid2">
                <label className="field"><span>{t('Access key')}</span><input className="input mono" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value })} autoComplete="off" /></label>
                <label className="field"><span>{t('Secret')}</span><input className="input mono" value={kf.key} onChange={(e) => setKf({ ...kf, key: e.target.value })} autoComplete="off" /></label>
              </div>
            </> : form.id === 'octopus' ? <>
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>{t('Meld u aan met uw Octopus-login. Tip: maak in Octopus een aparte gebruiker voor AYB, dan kan u die later gewoon uitschakelen. Uw wachtwoord wordt versleuteld bewaard.')}</p>
              <div className="grid2">
                <label className="field"><span>{t('E-mail in Octopus')}</span><input className="input" type="email" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value })} /></label>
                <label className="field"><span>{t('Wachtwoord')}</span><input className="input" type="password" value={kf.key} onChange={(e) => setKf({ ...kf, key: e.target.value })} autoComplete="off" /></label>
                <label className="field"><span>{t('Dossiernummer (alleen als u er meer dan één hebt)')}</span><input className="input" value={kf.db} onChange={(e) => setKf({ ...kf, db: e.target.value })} /></label>
              </div>
            </> : <>
            <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
              <li>{t('Open Odoo en klik rechtsboven op uw naam, dan')}{' '}<i>{t('Mijn profiel')}</i>{' '}{t('(of')}{' '}<i>{t('Voorkeuren')}</i>).</li>
              <li>{t('Tabblad')}{' '}<i>{t('Accountbeveiliging')}</i>{t(', knop')}{' '}<i>{t('Nieuwe API-sleutel')}</i>{t('. Geef als naam "AYB" en kies de langste duur.')}</li>
              <li>{t('Kopieer de sleutel en plak ze hieronder.')}</li>
            </ol>
            <div className="grid2">
              <label className="field"><span>{t('Adres van uw Odoo')}</span><input className="input" placeholder={t('uwbedrijf.odoo.com')} value={kf.url} onChange={(e) => setKf({ ...kf, url: e.target.value })} /></label>
              <label className="field"><span>{t('Uw e-mail in Odoo')}</span><input className="input" type="email" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value })} /></label>
              <label className="field"><span>{t('API-sleutel')}</span><input className="input mono" value={kf.key} onChange={(e) => setKf({ ...kf, key: e.target.value })} autoComplete="off" /></label>
              <label className="field"><span>{t('Database (alleen als u die kent)')}</span><input className="input" value={kf.db} onChange={(e) => setKf({ ...kf, db: e.target.value })} /></label>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Odoo laat koppelen alleen toe met het abonnement "Custom", niet met "Standard" of de gratis versie.')}</p>
            </>}
            <div className="row" style={{ gap: 8 }}><button className="btn primary" disabled={(form.id === 'odoo' && !kf.url) || !kf.key || !kf.login || busy} onClick={sendKey}>{busy ? t('Even geduld…') : t('Koppelen')}</button><button className="btn" onClick={() => setForm(null)}>{t('Terug')}</button></div>
          </div>
          : <div className="grid2">{list.map((p) => (
            <button key={p.id} className="choice" disabled={!p.ready || !!wait} onClick={() => start(p)}>
              <h3 style={{ margin: 0 }}>{p.name}</h3>
              <span className="muted">{p.countries.map((x) => (x === 'BE' ? t('België') : t('Nederland'))).join(t(' en '))}{p.ready ? '' : t(' · binnenkort')}</span>
            </button>))}
          </div>}
          {wait && <p className="muted" style={{ margin: 0 }}>{t('Meld u aan in {wait} in het venster dat net openging en geef AYB toegang. Dit scherm ziet vanzelf wanneer het gelukt is.', { wait })}</p>}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Zonder koppeling maakt AYB de factuur en verstuurt u ze zelf vanuit uw mailprogramma.')}</p>
        </>}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
