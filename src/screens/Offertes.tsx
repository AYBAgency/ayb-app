import { Link } from 'react-router-dom';
import { useStore, euro } from '../store';
import { buildLines, totals } from '../lib/quote';

export function Offertes() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers).filter((c) => c.quote);
  const rows = customers.map((c) => {
    const q = c.quote!;
    const t = totals(q.signedAt ? q.lines : buildLines(account, c), q.vat, account.deposit);
    return { c, q, t };
  }).sort((a, b) => b.q.createdAt - a.q.createdAt);
  const open = rows.filter((r) => !r.q.signedAt).reduce((a, r) => a + r.t.incl, 0);
  const signed = rows.filter((r) => r.q.signedAt).reduce((a, r) => a + r.t.incl, 0);
  return (
    <>
      <div><div className="eyebrow">Werk</div><h1>Offertes</h1></div>
      <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div><span className="muted">Offertes</span><b>{rows.length}</b></div>
        <div><span className="muted">Openstaand</span><b>{euro(open)}</b></div>
        <div><span className="muted">Getekend</span><b>{euro(signed)}</b></div>
      </div>
      {rows.length === 0
        ? <div className="empty">Nog geen offertes. Meet bij een klant en kies samen de wensen.</div>
        : <div className="list">{rows.map(({ c, q, t }) => (
            <Link key={c.id} to={`/klant/${c.id}/offerte`}>
              <div><b>{q.nr} · {c.name}</b><div className="muted">{c.address}, {c.city}</div></div>
              <div className="row"><b className="mono">{euro(t.incl)}</b><span className={'tag' + (q.signedAt ? ' ok' : ' gold')}>{q.signedAt ? 'Getekend' : 'Open'}</span></div>
            </Link>
          ))}</div>}
    </>
  );
}
