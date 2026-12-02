import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../store';

export function Klanten() {
  const customers = useStore((s) => s.customers);
  const [q, setQ] = useState('');
  const list = customers.filter((c) => `${c.name} ${c.address} ${c.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div><div className="eyebrow">Werk</div><h1>Klanten</h1></div>
      <input className="input" style={{ maxWidth: 420 }} placeholder="Zoek op naam of adres" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0
        ? <div className="empty">{customers.length ? 'Geen klant gevonden.' : 'Nog geen klanten. Start bij een adres op het startscherm.'}</div>
        : <div className="list">{list.map((c) => (
            <Link key={c.id} to={`/klant/${c.id}`}>
              <div><b>{c.name}</b><div className="muted">{c.address}, {c.postcode} {c.city} · {c.country}</div></div>
              <div className="row"><span className="muted mono" style={{ fontSize: 12 }}>{new Date(c.createdAt).toLocaleDateString('nl-BE')}</span><span className="tag">{c.status}</span></div>
            </Link>
          ))}</div>}
    </>
  );
}
