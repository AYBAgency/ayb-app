import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, type Country, type Customer } from '../store';
import { suggestAddress, split, type AddressHit } from '../lib/address';
import { tradeById } from '../data/trades';
import { deviceById } from '../devices/registry';

export function Start() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const addCustomer = useStore((s) => s.addCustomer);
  const [country, setCountry] = useState<Country>(account.country);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<AddressHit[]>([]);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<AddressHit | null>(null);
  const [created, setCreated] = useState<Customer | null>(null);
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
    setCreated(c); setQ(''); setName(''); setPicked(null);
  };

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

      {created && (
        <div className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', borderColor: 'var(--accent)' }}>
          <div>
            <span className="eyebrow">Klant aangemaakt</span>
            <h3>{created.name} · {created.address}, {created.postcode} {created.city}</h3>
            <span className="muted">Volgende bouwstap: luchtfoto, {trade.module === '3d-dak' ? '3D-dak' : 'plattegrond'} en meten.</span>
          </div>
          <Link className="btn" to="/klanten">Naar klanten</Link>
        </div>
      )}

      <div className="stats">
        <div><span className="muted">Klanten</span><b>{customers.length}</b></div>
        <div><span className="muted">Open offertes</span><b>0</b></div>
        <div><span className="muted">Getekend</span><b>0</b></div>
        <div><span className="muted">Omzet deze maand</span><b>€ 0</b></div>
      </div>

      <section style={{ display: 'grid', gap: 14 }}>
        <h2>Recent</h2>
        {customers.length === 0
          ? <div className="empty">Nog geen klanten. Vul hierboven een adres in om te starten.</div>
          : <div className="list">{customers.slice(0, 5).map((c) => (
              <div key={c.id}><div><b>{c.name}</b><div className="muted">{c.address}, {c.postcode} {c.city}</div></div><span className="tag">{c.status}</span></div>
            ))}</div>}
      </section>
    </>
  );
}
