import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore, type Country } from '../store';
import { suggestAddress, split, type AddressHit } from '../lib/address';
import { tradeById } from '../data/trades';
import { deviceById } from '../devices/registry';
import { euro } from '../store';
import { totals } from '../lib/quote';
import { addressFor } from '../lib/inbox';

export function Start() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const addCustomer = useStore((s) => s.addCustomer);
  const [country, setCountry] = useState<Country>(account.country);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<AddressHit | null>(null);
  const nav = useNavigate();
  const ctrl = useRef<AbortController | null>(null);
  const trade = tradeById(account.trade)!;
  const device = deviceById(account.deviceId);

  useEffect(() => {
    if (picked && picked.label === q) return;
    const id = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setHits(await suggestAddress(q, country, ctrl.current.signal));
    }, 250);
    return () => clearTimeout(id);
  }, [q, country, picked]);

  const choose = (h: AddressHit) => { setPicked(h); setQ(h.label); setHits([]); };
  const go = () => {
    const a = picked ?? split(q);
    const c = addCustomer({ name: name.trim() || 'Nieuwe klant', address: a.street, postcode: a.postcode, city: a.city, country });
    nav(`/klant/${c.id}`);
  };

  const quoted = customers.filter((c) => c.quote);
  const openQ = quoted.filter((c) => !c.quote!.signedAt).length;
  const signedQ = quoted.filter((c) => c.quote!.signedAt);
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const revenue = signedQ.filter((c) => c.quote!.signedAt! >= month.getTime())
    .reduce((a, c) => a + totals(c.quote!.lines, c.quote!.vat, account.deposit).excl, 0);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Goeiemorgen' : hour < 18 ? 'Goeiemiddag' : 'Goeienavond';

  return (
    <>
      <section className="hero">
        <div className="globe" />
        <div style={{ position: 'relative', display: 'grid', gap: 22 }}>
          <div>
            <div className="eyebrow">{hello}, {account.name.split(' ')[0]}</div>
            <h1 style={{ maxWidth: 560 }}>Waar gaan we vandaag meten?</h1>
          </div>
          <div className="seg" style={{ justifySelf: 'start' }}>
            {(['BE', 'NL'] as Country[]).map((c) => (
              <button key={c} className={country === c ? 'on' : ''} onClick={() => { setCountry(c); setHits([]); }}>{c === 'BE' ? 'België' : 'Nederland'}</button>
            ))}
          </div>
          <div className="addr">
            <input className="input" value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }}
              placeholder={country === 'BE' ? 'Straat en nummer, gemeente' : 'Straat en huisnummer, plaats'} autoFocus />
            <button className="btn primary" disabled={q.trim().length < 5} onClick={go}>Start</button>
            {hits.length > 0 && (
              <div className="sugg">{hits.map((h) => <button key={h.label} onClick={() => choose(h)}>{h.label}</button>)}</div>
            )}
          </div>
          <input className="input" style={{ maxWidth: 340 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Naam klant (mag ook later)" />
          <span className="muted" style={{ fontSize: 13 }}>
            {trade.module === '3d-dak' ? 'Na het adres zoekt AYB de luchtfoto en de hoogtedata van het dak op.' : 'Na het adres ziet u de luchtfoto en kiest u hoe u meet.'}
            {' '}Meettoestel: {device?.model ?? 'niet gekozen'}.
          </span>
        </div>
      </section>


      <div className="stats">
        <div><span className="muted">Klanten</span><b>{customers.length}</b></div>
        <div><span className="muted">Open offertes</span><b>{openQ}</b></div>
        <div><span className="muted">Getekend</span><b>{signedQ.length}</b></div>
        <div><span className="muted">Omzet deze maand</span><b>{euro(revenue)}</b></div>
      </div>

      {!(account.suppliers ?? []).some((s) => s.articles.length) && (
        <section className="card" style={{ display: 'grid', gap: 10, borderColor: 'var(--accent)' }}>
          <span className="eyebrow">Eén keer instellen</span>
          <h3>Laat uw offertes rekenen met de prijzen van uw leverancier</h3>
          <span className="muted">Laad de prijslijst op die u van uw leverancier kreeg (Excel, CSV of PDF). Of stuur die mail gewoon door naar uw eigen AYB-adres{account.inboxCode ? <>: <b className="mono">{addressFor(account.inboxCode)}</b></> : ''}.</span>
          <Link to="/leveranciers" className="btn primary" style={{ justifySelf: 'start' }}>Prijslijst opladen</Link>
        </section>
      )}

      <section style={{ display: 'grid', gap: 14 }}>
        <h2>Recent</h2>
        {customers.length === 0
          ? <div className="empty">Nog geen klanten. Vul hierboven een adres in om te starten.</div>
          : <div className="list">{customers.slice(0, 5).map((c) => (
              <Link key={c.id} to={`/klant/${c.id}`}><div><b>{c.name}</b><div className="muted">{c.address}, {c.postcode} {c.city}</div></div><span className="tag">{c.status}</span></Link>
            ))}</div>}
      </section>
    </>
  );
}
