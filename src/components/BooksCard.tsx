import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, ApiError } from '../sync/cloud';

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
    if (p.kind === 'key') { setForm(p); return; }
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
      <div className="lbl" style={{ margin: 0 }}>Uw facturatieprogramma</div>
      {!s ? <p className="muted" style={{ margin: 0 }}>Maak eerst een online account bij Account. Daarna koppelt u hier uw facturatieprogramma.</p>
        : c ? <>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div><b>Gekoppeld met {c.name}</b><div className="muted" style={{ fontSize: 13 }}>Sinds {new Date(c.since).toLocaleDateString('nl-BE')} · {c.sent} facturen verstuurd · {c.paid} betaald</div></div>
            <span className="tag ok">Actief</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Elke nieuwe factuur (voorschot na de handtekening, eindfactuur als de werf af is) komt in {c.name} en wordt van daaruit naar de klant gestuurd. De herinneringen stelt u in {c.name} zelf in. AYB ziet vanzelf wanneer er betaald is.</p>
          {c.error && <div className="err">Laatste poging lukte niet: {c.error}</div>}
          <div className="row" style={{ gap: 8 }}><button className="btn small" onClick={sync}>Nu nakijken</button><button className="btn small" onClick={stop}>Ontkoppelen</button></div>
        </>
        : <>
          <p className="muted" style={{ margin: 0 }}>Koppel het programma waarmee u nu factureert. Dan maakt AYB de facturen daarin aan, en vertrekken de factuur en de herinneringen uit uw eigen programma, met uw eigen naam en nummering.</p>
          {form ? <div style={{ display: 'grid', gap: 10 }}>
            <b>{form.name} koppelen</b>
            <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
              <li>Open Odoo en klik rechtsboven op uw naam, dan <i>Mijn profiel</i> (of <i>Voorkeuren</i>).</li>
              <li>Tabblad <i>Accountbeveiliging</i>, knop <i>Nieuwe API-sleutel</i>. Geef als naam "AYB" en kies de langste duur.</li>
              <li>Kopieer de sleutel en plak ze hieronder.</li>
            </ol>
            <div className="grid2">
              <label className="field"><span>Adres van uw Odoo</span><input className="input" placeholder="uwbedrijf.odoo.com" value={kf.url} onChange={(e) => setKf({ ...kf, url: e.target.value })} /></label>
              <label className="field"><span>Uw e-mail in Odoo</span><input className="input" type="email" value={kf.login} onChange={(e) => setKf({ ...kf, login: e.target.value })} /></label>
              <label className="field"><span>API-sleutel</span><input className="input mono" value={kf.key} onChange={(e) => setKf({ ...kf, key: e.target.value })} autoComplete="off" /></label>
              <label className="field"><span>Database (alleen als u die kent)</span><input className="input" value={kf.db} onChange={(e) => setKf({ ...kf, db: e.target.value })} /></label>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>Odoo laat koppelen alleen toe met het abonnement "Custom", niet met "Standard" of de gratis versie.</p>
            <div className="row" style={{ gap: 8 }}><button className="btn primary" disabled={!kf.url || !kf.key || !kf.login || busy} onClick={sendKey}>{busy ? 'Even geduld…' : 'Koppelen'}</button><button className="btn" onClick={() => setForm(null)}>Terug</button></div>
          </div>
          : <div className="grid2">{list.map((p) => (
            <button key={p.id} className="choice" disabled={!p.ready || !!wait} onClick={() => start(p)}>
              <h3 style={{ margin: 0 }}>{p.name}</h3>
              <span className="muted">{p.countries.map((x) => (x === 'BE' ? 'België' : 'Nederland')).join(' en ')}{p.ready ? '' : ' · binnenkort'}</span>
            </button>))}
          </div>}
          {wait && <p className="muted" style={{ margin: 0 }}>Meld u aan in {wait} in het venster dat net openging en geef AYB toegang. Dit scherm ziet vanzelf wanneer het gelukt is.</p>}
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Zonder koppeling maakt AYB de factuur en verstuurt u ze zelf vanuit uw mailprogramma.</p>
        </>}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
