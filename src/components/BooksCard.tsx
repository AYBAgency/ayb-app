import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, ApiError } from '../sync/cloud';
import { t, uiLocale } from '../lib/ui';
import { odooUrl, robawsKeys, singleKey } from '../lib/pasteKeys';

const ROBAWS_HELP = 'https://support.robaws.com/en/article/giving-a-user-access-to-the-api-1uwkuga/';
const readClip = async () => { try { return await navigator.clipboard.readText(); } catch { return ''; } };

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
  const [paste, setPaste] = useState('');
  const [apart, setApart] = useState(false);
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
    if (p.kind === 'key') { setForm(p); setKf({ url: '', db: '', key: '', login: p.id === 'robaws' ? '' : a.email }); setPaste(''); setApart(false); return; }
    try {
      const { url } = await call<{ url: string }>(`/books/${p.id}/start`, { method: 'POST', token: s!.token });
      window.open(url, '_blank');
      setWait(p.name);
    } catch (e) { setErr((e as ApiError).message); }
  };
  const sendKey = async (body = kf) => {
    setErr(''); setBusy(true);
    const send = form!.id === 'odoo' ? { ...body, url: odooUrl(body.url), key: singleKey(body.key) } : body;
    try { await call(`/books/${form!.id}/key`, { body: send, token: s!.token }); setForm(null); setKf({ ...kf, key: '' }); await load(); }
    catch (e) { setErr((e as ApiError).message); }
    setBusy(false);
  };
  // Robaws: alles wat de vakman plakt, wordt herkend; lukt het, dan koppelen we meteen
  const onRobawsPaste = (text: string) => {
    setPaste(text);
    const k = robawsKeys(text);
    if (!k) return;
    const body = { ...kf, login: k.key, key: k.secret };
    setKf(body);
    if (!busy) sendKey(body);
  };
  const mailSteps = () => {
    const body = [
      t('Kan jij dit even doen in Robaws? Dan koppel ik AYB aan onze facturatie.'), '',
      `1. ${t('Gebruikers > Nieuwe gebruiker "AYB", rol met klanten en verkoopfacturen, vink "API-only" aan (gratis).')}`,
      `2. ${t('Zet bij die gebruiker de API-toegang aan en klik op "Nieuwe access key".')}`,
      `3. ${t('Stuur mij de access key en de secret (ze worden maar één keer getoond).')}`, '',
      `${t('Uitleg van Robaws')}: ${ROBAWS_HELP}`,
    ].join('\n');
    window.open(`mailto:?subject=${encodeURIComponent(t('Robaws koppelen aan AYB'))}&body=${encodeURIComponent(body)}`, '_blank');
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
                <li>{t('Open Robaws en ga naar')}{' '}<i>{t('Gebruikers')}</i>{'. '}{t('Maak een gebruiker "AYB" en vink')}{' '}<i>{t('API-only')}</i>{' '}{t('aan (gratis).')}</li>
                <li>{t('Zet bij die gebruiker de API-toegang aan en klik op')}{' '}<i>{t('Nieuwe access key')}</i>.</li>
                <li>{t('Kopieer alles wat Robaws dan toont en tik hieronder op Plakken. AYB haalt er zelf de juiste stukken uit en koppelt meteen.')}</li>
              </ol>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <button className="btn small" onClick={() => window.open('https://app.robaws.com', '_blank')}>{t('Robaws openen')}</button>
                <button className="btn small" onClick={() => window.open(ROBAWS_HELP, '_blank')}>{t('Uitleg met afbeeldingen')}</button>
                <button className="btn small" onClick={mailSteps}>{t('Stuur naar wie Robaws beheert')}</button>
              </div>
              {apart ? <div className="grid2">
                <label className="field"><span>{t('Access key')}</span><input className="input mono" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value.trim() })} autoComplete="off" /></label>
                <label className="field"><span>{t('Secret')}</span><input className="input mono" value={kf.key} onChange={(e) => setKf({ ...kf, key: e.target.value.trim() })} autoComplete="off" /></label>
              </div> : <>
                <button className="btn primary" disabled={busy} onClick={async () => { const c = await readClip(); if (c) onRobawsPaste(c); }}>{t('Plakken')}</button>
                <label className="field"><span>{t('Of plak het hier zelf')}</span><textarea className="input mono" rows={3} value={paste} onChange={(e) => onRobawsPaste(e.target.value)} autoComplete="off" /></label>
                {paste && !robawsKeys(paste) && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Nog niet compleet: plak zowel de access key als de secret.')}</p>}
              </>}
              <button className="linkbtn" style={{ justifySelf: 'start' }} onClick={() => setApart(!apart)}>{apart ? t('Liever alles in één keer plakken') : t('Liever apart invullen')}</button>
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
              <label className="field"><span>{t('Adres van uw Odoo')}</span><input className="input" placeholder={t('uwbedrijf.odoo.com')} value={kf.url} onChange={(e) => setKf({ ...kf, url: e.target.value })} onBlur={() => kf.url && setKf({ ...kf, url: odooUrl(kf.url) })} /></label>
              <label className="field"><span>{t('Uw e-mail in Odoo')}</span><input className="input" type="email" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value })} /></label>
              <label className="field"><span>{t('API-sleutel')}</span><div className="row" style={{ gap: 6 }}><input className="input mono" style={{ flex: 1, minWidth: 0 }} value={kf.key} onChange={(e) => setKf({ ...kf, key: singleKey(e.target.value) })} autoComplete="off" /><button className="btn small" onClick={async () => { const c = await readClip(); if (c) setKf({ ...kf, key: singleKey(c) }); }}>{t('Plakken')}</button></div></label>
              <label className="field"><span>{t('Database (alleen als u die kent)')}</span><input className="input" value={kf.db} onChange={(e) => setKf({ ...kf, db: e.target.value })} /></label>
            </div>
            {kf.url && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => window.open(`${odooUrl(kf.url)}/web`, '_blank')}>{t('Mijn Odoo openen')}</button>}
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Odoo laat koppelen alleen toe met het abonnement "Custom", niet met "Standard" of de gratis versie.')}</p>
            </>}
            <div className="row" style={{ gap: 8 }}><button className="btn primary" disabled={(form.id === 'odoo' && !kf.url) || !kf.key || !kf.login || busy} onClick={() => sendKey()}>{busy ? t('Even geduld…') : t('Koppelen')}</button><button className="btn" onClick={() => setForm(null)}>{t('Terug')}</button></div>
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
