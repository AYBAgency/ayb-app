import { Link } from 'react-router-dom';
import { useStore, euro, euro0 } from '../store';
import { tradeById } from '../data/trades';
import { addressFor } from '../lib/inbox';
import { money, overview, quoteState, fmtDate } from '../lib/stats';
import { monday, weekReport } from '../lib/weekReport';
import { DAY } from '../lib/planning';
import { fmtHM } from '../lib/werf';
import { t } from '../lib/ui';
import { needsClosing } from '../lib/invoice';
import { todos } from '../lib/todo';
import { cloudOn, owner } from '../sync/cloud';
import { useState } from 'react';

export function Start() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const o = overview(account, customers);
  const trade = tradeById(account.trade)!;
  const hour = new Date().getHours();
  const hello = hour < 6 ? t('Goedenacht') : hour < 12 ? t('Goedemorgen') : hour < 18 ? t('Goedemiddag') : t('Goedenavond');
  const recent = [...customers].sort((a, b) => (b.quote?.createdAt ?? b.createdAt) - (a.quote?.createdAt ?? a.createdAt)).slice(0, 6);
  const jobs = customers.filter((c) => c.job && !c.job.doneAt).sort((a, b) => a.job!.start - b.job!.start);
  const toPlan = customers.filter((c) => c.quote?.signedAt && !c.job);
  // weekrapport van de ploegen: van vrijdagmiddag tot en met maandag op het startscherm
  const now = new Date(), wd = now.getDay();
  const repTime = (wd === 5 && now.getHours() >= 14) || wd === 6 || wd === 0 || wd === 1;
  const repMon = monday(wd === 1 ? Date.now() - 3 * DAY : Date.now());
  const repMin = repTime ? weekReport(account, customers, repMon).reduce((a, c) => a + c.min, 0) : 0;
  const closing = needsClosing(customers);
  const cash = money(customers);
  const todo = todos(account, customers, cloudOn && !!owner.get());
  const [all, setAll] = useState(false);
  const noPrices = !(account.suppliers ?? []).some((s) => s.articles.length);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="lbl">{t('Start')}</div>
          <h1>{hello}, <em>{account.name.split(' ')[0]}.</em></h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>{t('Klaar voor de volgende klant? Een klus start met het adres.')}</p>
        </div>
        <Link to="/nieuw" className="btn primary arrow">{t('Nieuwe klus')}</Link>
      </div>

      <div className="kpis">
        <div className="kpi"><b>{o.open.length}</b><span>{t('Open offertes')}</span><small>{t('{v} wacht op handtekening', { v: euro0(o.openSum) })}</small></div>
        <div className="kpi"><b>{o.signed.length}</b><span>{t('Getekend')}</span><small>{t('{v} incl. btw', { v: euro0(o.signedSum) })}</small></div>
        <div className="kpi"><b>{customers.length}</b><span>{t('Klanten')}</span><small>{t('{length} opgemeten', { length: customers.filter((c) => c.survey).length })}</small></div>
        <div className="kpi"><b>{customers.filter((c) => c.survey).length}</b><span>{t('3D-maquettes')}</span><small>{t('bij elke opmeting')}</small></div>
      </div>

      {(todo.open.length > 0 || todo.done.length > 0) && <section className="todo-card">
        <div className="lbl" style={{ margin: 0 }}>{t('Nog te doen')} {todo.open.length > 0 && <em className="cnt">{todo.open.length}</em>}</div>
        <ul className="todo-list">
          {(all ? todo.open : todo.open.slice(0, 6)).map((x) => <li key={x.id}><Link to={x.to}><i className="box" /><span><b>{x.text}</b>{x.sub && <small>{x.sub}</small>}</span><em>→</em></Link></li>)}
          {todo.done.slice(0, 4).map((x) => <li key={x.id} className="done"><Link to={x.to}><i className="box">✓</i><span><b>{x.text}</b>{x.sub && <small>{x.sub}</small>}</span></Link></li>)}
        </ul>
        {todo.open.length > 6 && <button className="btn small ghost" style={{ justifySelf: 'start' }} onClick={() => setAll(!all)}>{all ? t('Minder tonen') : t('Alles tonen ({n})', { n: todo.open.length })}</button>}
        {!todo.open.length && <small className="muted">{t('Alles gedaan. Goed bezig!')}</small>}
      </section>}

      <Link to="/betalingen" className="money" style={{ textDecoration: 'none', color: 'inherit' }}>
        <div className="lbl" style={{ margin: 0 }}>{t('Uw geld')}</div>
        <div className="money-grid">
          <div><span>{t('Binnen deze maand')}</span><b className="ok">{euro0(cash.month)}</b><small>{t('{v} dit jaar', { v: euro0(cash.year) })}</small></div>
          <div><span>{t('Staat open')}</span><b>{euro0(cash.open)}</b><small>{t('{n} facturen', { n: cash.openN })}{cash.oldest ? ` · ${t('oudste {d} d', { d: cash.oldest.days })}` : ''}</small></div>
          <div><span>{t('Te laat')}</span><b className={cash.lateN ? 'bad' : ''}>{euro0(cash.late)}</b><small>{cash.lateN ? t('{n} facturen over de vervaldag', { n: cash.lateN }) : t('niets te laat')}</small></div>
          <div><span>{t('Betaald na')}</span><b>{cash.avgDays == null ? '–' : t('{d} dagen', { d: cash.avgDays })}</b><small>{t('gemiddeld')}</small></div>
        </div>
        {cash.oldest && <small className="muted">{t('Langst open: {n}, factuur {nr}, {d} dagen.', { n: cash.oldest.name, nr: cash.oldest.nr, d: cash.oldest.days })} →</small>}
      </Link>

      {repMin > 0 && (
        <Link to="/uren" className="note" style={{ gap: 6, textDecoration: 'none' }}>
          <b>{t('Het weekrapport van uw ploegen staat klaar: {v} gewerkt.', { v: fmtHM(repMin) })}</b>
          <span className="muted">{t('Bekijk de uren per ploeg en per dag, na aftrek van de pauzes.')} →</span>
        </Link>
      )}

      {closing.map((c) => (
        <div key={c.id} className="note" style={{ gap: 8 }}>
          <b>{t('{n} heeft de eindfactuur betaald. Het project is afgerond.', { n: c.name })}</b>
          <span className="muted">{account.reviewUrl ? t('Stuur het afrondingsrapport met de vraag om een review.') : t('Stuur het afrondingsrapport. Tip: zet uw reviewlink bij Instellingen › Uw bedrijf.')}</span>
          <Link className="btn small primary" style={{ justifySelf: 'start' }} to={`/afronding/${c.id}`}>{t('Afrondingsrapport bekijken en mailen')}</Link>
        </div>
      ))}

      {!account.pricesSetAt && (
        <div className="note" style={{ gap: 8 }}>
          <b>{t('Uw arbeidsprijzen en percentages staan op gangbare waarden voor {v}.', { v: tradeById(account.trade)?.name.toLowerCase() })}</b>
          <span className="muted">{t('Uurloon {v}, {marginMaterial}% op materiaal, {deposit}% voorschot. Kloppen die niet, pas ze dan één keer aan bij Instellingen.', { v: euro0(account.hourly), marginMaterial: account.marginMaterial, deposit: account.deposit })}</span>
          <Link to="/instellingen" className="btn small" style={{ justifySelf: 'start' }}>{t('Prijzen nakijken')}</Link>
        </div>
      )}

      {noPrices && (
        <div className="note" style={{ gap: 8 }}>
          <b>{t('Eén keer instellen: laat uw offertes rekenen met de prijzen van uw leverancier.')}</b>
          <span className="muted">{t('Laad de prijslijst op (Excel, CSV of PDF), of stuur die mail door naar')}{' '}{account.inboxCode ? <b className="mono">{addressFor(account.inboxCode)}</b> : t('uw AYB-adres')}.</span>
          <Link to="/leveranciers" className="btn small" style={{ justifySelf: 'start' }}>{t('Prijslijst opladen')}</Link>
        </div>
      )}

      <div className="two">
        <div>
          <div className="lbl">{t('Komende werven')}</div>
          {jobs.length ? <ul className="tl">{jobs.slice(0, 4).map((c) => (
            <li key={c.id}><span>{fmtDate(c.job!.start)}</span><Link to="/planning">{c.name} · {trade.name}</Link></li>))}</ul>
            : toPlan.length ? <ul className="tl">{toPlan.slice(0, 4).map((c) => (
              <li key={c.id}><span>{t('in te plannen')}</span><Link to="/planning">{c.name} · {trade.name}</Link></li>))}</ul>
            : <p className="muted">{t('Nog geen getekende werven.')}</p>}
        </div>
        <div>
          <div className="lbl">{t('Wacht op de klant')}</div>
          {o.open.length ? <ul className="tl">{o.open.slice(0, 4).map((c) => (
            <li key={c.id}><span>{t('OF-{nr}', { nr: c.quote!.nr })}</span><Link to={`/klant/${c.id}/offerte`}>{c.name} · {euro(o.total(c).incl)}</Link></li>))}</ul>
            : <p className="muted">{t('Geen offertes die wachten.')}</p>}
        </div>
      </div>

      <div>
        <div className="lbl">{t('Recente klussen')}</div>
        {recent.length === 0
          ? <div className="empty">{t('Nog geen klanten. Tik op')}{' '}<b>{t('Nieuwe klus')}</b>{' '}{t('en vul het adres in.')}</div>
          : <div className="rl">{recent.map((c) => {
              const st = quoteState(c);
              const to = c.quote ? `/klant/${c.id}/offerte` : `/klant/${c.id}`;
              return (
                <Link key={c.id} to={to} className="rr">
                  <div><b>{c.name}</b><small>{c.quote ? t('OF-{nr}', { nr: c.quote.nr }) : c.survey ? t('opgemeten') : t('nieuw')}</small></div>
                  <div className="hm">{c.address}, {c.postcode} {c.city}<small>{trade.name}</small></div>
                  <div className="hm">{fmtDate(c.quote?.createdAt ?? c.createdAt)}</div>
                  <div className="num">{c.quote ? euro(o.total(c).incl) : ''}</div>
                  <span className={`tag st-${st}`}>{st === 'open' ? t('Verstuurd') : st === 'getekend' ? t('Getekend') : t('Concept')}</span>
                </Link>);
            })}</div>}
      </div>
    </section>
  );
}
