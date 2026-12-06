import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, euro } from '../store';
import { totals } from '../lib/quote';
import { tradeById } from '../data/trades';
import { fmtDate, quoteLines } from '../lib/stats';
import { t as tx } from '../lib/ui';

const FILTERS = [['alle', tx('Alle')], ['open', tx('Verstuurd')], ['getekend', tx('Getekend')]] as const;

export function Offertes() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers).filter((c) => c.quote);
  const [f, setF] = useState<(typeof FILTERS)[number][0]>('alle');
  const trade = tradeById(account.trade)!;
  const rows = customers.map((c) => ({ c, q: c.quote!, t: totals(quoteLines(account, c), c.quote!.vat, account.deposit), st: c.quote!.signedAt ? 'getekend' : 'open' }))
    .sort((a, b) => b.q.createdAt - a.q.createdAt);
  const count = (k: string) => (k === 'alle' ? rows.length : rows.filter((r) => r.st === k).length);
  const shown = rows.filter((r) => f === 'alle' || r.st === f);
  return (
    <section className="panel">
      <div>
        <div className="lbl">{tx('Offertes')}</div>
        <h1>{tx('Uw')}{' '}<em>{tx('offertes')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0' }}>{tx('Elke offerte die u bij een klant maakte. Tik erop om ze te openen, te laten tekenen of te printen.')}</p>
      </div>
      <div className="chips">{FILTERS.map(([k, l]) => (
        <button key={k} className={'chip pill' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{l} · {count(k)}</button>))}</div>
      {shown.length === 0
        ? <div className="empty">{rows.length ? tx('Geen offertes in deze lijst.') : tx('Nog geen offertes. Meet bij een klant en kies samen de wensen.')}</div>
        : <div className="rl">{shown.map(({ c, q, t, st }) => (
            <Link key={c.id} to={`/klant/${c.id}/offerte`} className="rr">
              <div><b>{c.name}</b><small>{tx('OF-{nr}', { nr: q.nr })}</small></div>
              <div className="hm">{c.address}, {c.postcode} {c.city}<small>{trade.name}</small></div>
              <div className="hm">{fmtDate(q.createdAt)}</div>
              <div className="num">{euro(t.incl)}</div>
              <span className={`tag st-${st}`}>{st === 'getekend' ? tx('Getekend') : tx('Verstuurd')}</span>
            </Link>))}</div>}
    </section>
  );
}
