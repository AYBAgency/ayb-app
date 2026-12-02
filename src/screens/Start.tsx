import { Link } from 'react-router-dom';
import { useStore, euro, euro0 } from '../store';
import { tradeById } from '../data/trades';
import { addressFor } from '../lib/inbox';
import { overview, quoteState, fmtDate } from '../lib/stats';

export function Start() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const o = overview(account, customers);
  const trade = tradeById(account.trade)!;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond';
  const recent = [...customers].sort((a, b) => (b.quote?.createdAt ?? b.createdAt) - (a.quote?.createdAt ?? a.createdAt)).slice(0, 6);
  const jobs = customers.filter((c) => c.job && !c.job.doneAt).sort((a, b) => a.job!.start - b.job!.start);
  const toPlan = customers.filter((c) => c.quote?.signedAt && !c.job);
  const noPrices = !(account.suppliers ?? []).some((s) => s.articles.length);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="lbl">Start</div>
          <h1>{hello}, <em>{account.name.split(' ')[0]}.</em></h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>Klaar voor de volgende klant? Een klus start met het adres.</p>
        </div>
        <Link to="/nieuw" className="btn primary arrow">Nieuwe klus</Link>
      </div>

      <div className="kpis">
        <div className="kpi"><b>{o.open.length}</b><span>Open offertes</span><small>{euro0(o.openSum)} wacht op handtekening</small></div>
        <div className="kpi"><b>{o.signed.length}</b><span>Getekend</span><small>{euro0(o.signedSum)} incl. btw</small></div>
        <div className="kpi"><b>{customers.length}</b><span>Klanten</span><small>{customers.filter((c) => c.survey).length} opgemeten</small></div>
        <div className="kpi"><b>{customers.filter((c) => c.survey).length}</b><span>3D-maquettes</span><small>bij elke opmeting</small></div>
      </div>

      {!account.pricesSetAt && (
        <div className="note" style={{ gap: 8 }}>
          <b>Uw arbeidsprijzen en percentages staan op gangbare waarden voor {tradeById(account.trade)?.name.toLowerCase()}.</b>
          <span className="muted">Uurloon {euro0(account.hourly)}, {account.marginMaterial}% op materiaal, {account.deposit}% voorschot. Kloppen die niet, pas ze dan één keer aan bij Instellingen.</span>
          <Link to="/instellingen" className="btn small" style={{ justifySelf: 'start' }}>Prijzen nakijken</Link>
        </div>
      )}

      {noPrices && (
        <div className="note" style={{ gap: 8 }}>
          <b>Eén keer instellen: laat uw offertes rekenen met de prijzen van uw leverancier.</b>
          <span className="muted">Laad de prijslijst op (Excel, CSV of PDF), of stuur die mail door naar {account.inboxCode ? <b className="mono">{addressFor(account.inboxCode)}</b> : 'uw AYB-adres'}.</span>
          <Link to="/leveranciers" className="btn small" style={{ justifySelf: 'start' }}>Prijslijst opladen</Link>
        </div>
      )}

      <div className="two">
        <div>
          <div className="lbl">Komende werven</div>
          {jobs.length ? <ul className="tl">{jobs.slice(0, 4).map((c) => (
            <li key={c.id}><span>{fmtDate(c.job!.start)}</span><Link to="/planning">{c.name} · {trade.name}</Link></li>))}</ul>
            : toPlan.length ? <ul className="tl">{toPlan.slice(0, 4).map((c) => (
              <li key={c.id}><span>in te plannen</span><Link to="/planning">{c.name} · {trade.name}</Link></li>))}</ul>
            : <p className="muted">Nog geen getekende werven.</p>}
        </div>
        <div>
          <div className="lbl">Wacht op de klant</div>
          {o.open.length ? <ul className="tl">{o.open.slice(0, 4).map((c) => (
            <li key={c.id}><span>OF-{c.quote!.nr}</span><Link to={`/klant/${c.id}/offerte`}>{c.name} · {euro(o.total(c).incl)}</Link></li>))}</ul>
            : <p className="muted">Geen offertes die wachten.</p>}
        </div>
      </div>

      <div>
        <div className="lbl">Recente klussen</div>
        {recent.length === 0
          ? <div className="empty">Nog geen klanten. Tik op <b>Nieuwe klus</b> en vul het adres in.</div>
          : <div className="rl">{recent.map((c) => {
              const st = quoteState(c);
              const to = c.quote ? `/klant/${c.id}/offerte` : `/klant/${c.id}`;
              return (
                <Link key={c.id} to={to} className="rr">
                  <div><b>{c.name}</b><small>{c.quote ? `OF-${c.quote.nr}` : c.survey ? 'opgemeten' : 'nieuw'}</small></div>
                  <div className="hm">{c.address}, {c.postcode} {c.city}<small>{trade.name}</small></div>
                  <div className="hm">{fmtDate(c.quote?.createdAt ?? c.createdAt)}</div>
                  <div className="num">{c.quote ? euro(o.total(c).incl) : ''}</div>
                  <span className={`tag st-${st}`}>{st === 'open' ? 'Verstuurd' : st === 'getekend' ? 'Getekend' : 'Concept'}</span>
                </Link>);
            })}</div>}
      </div>
    </section>
  );
}
