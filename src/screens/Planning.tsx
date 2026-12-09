import { useEffect, useState } from 'react';

/** Aantal weken dat op het scherm past: telefoon 1, tablet rechtop 2, breed 4. Nooit zijwaarts schuiven. */
function useWeeks() {
  const n = () => (innerWidth < 700 ? 1 : innerWidth < 1100 ? 2 : 4);
  const [w, setW] = useState(n);
  useEffect(() => { const f = () => setW(n()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return w;
}
import { Link } from 'react-router-dom';
import { useStore, type Customer, type Job } from '../store';
import { addWorkdays, crewsOf, DAY, estimateDays, firstFree, jobDays, jobEnd, midnight, smsLink, wIcon } from '../lib/planning';
import { WeatherCard, useWeather } from '../components/WeatherCard';
import { finalInvoice } from '../lib/invoice';
import { tradeById } from '../data/trades';
import { fmtDate } from '../lib/stats';
import { Reports } from '../components/Reports';
import { t as tx } from '../lib/ui';

const WD = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
export const toInput = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const week = (t: number) => { const d = new Date(t); d.setDate(d.getDate() + 4 - (d.getDay() || 7)); const y = new Date(d.getFullYear(), 0, 1); return Math.ceil(((d.getTime() - y.getTime()) / DAY + 1) / 7); };

export function Planning() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const crews = crewsOf(account);
  const trade = tradeById(account.trade)!;
  const roof = account.trade === 'dak';
  const todo = customers.filter((c) => c.quote?.signedAt && !c.job);
  const jobs = customers.filter((c) => c.job && !c.job.doneAt).sort((a, b) => a.job!.start - b.job!.start);
  const next = jobs[0] ?? todo[0];
  const { w } = useWeather(next?.lat, next?.lon);

  // kalender: 4 weken vanaf maandag van deze week
  const today = midnight(Date.now());
  const mon = today - ((new Date(today).getDay() + 6) % 7) * DAY;
  const weeks = useWeeks();
  const cols: number[] = [];
  for (let d = mon; cols.length < weeks * 5; d += DAY) { const g = new Date(d).getDay(); if (g !== 0 && g !== 6) cols.push(midnight(d)); }

  const plan = (c: Customer, j: Job) => update(c.id, { job: j });
  const done = (c: Customer) => {
    const now = Date.now();
    const inv = (c.invoices ?? []).some((i) => i.kind === 'eind') ? [] : [finalInvoice(account, customers, c)];
    update(c.id, { job: { ...c.job!, doneAt: now }, invoices: [...(c.invoices ?? []), ...inv], callAt: new Date(new Date(now).setMonth(new Date(now).getMonth() + (account.aftercareMonths ?? 12))).getTime() });
  };

  return (
    <section className="panel">
      <div>
        <div className="lbl">{tx('Planning')}</div>
        <h1>{tx('Uw')}{' '}<em>{tx('planning')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{tx('Na elke handtekening staat de werf hier klaar om in te plannen: na de levertijd van uw leverancier ({v} werkdagen), bij een vrije ploeg. De klant krijgt een sms met de startdatum.', { v: account.leadDays ?? 10 })}</p>
      </div>

      {next && <WeatherCard lat={next.lat} lon={next.lon} place={`${next.address}, ${next.city}`} roof={roof} />}

      <Reports only={['vertraging', 'materiaal', 'probleem']} />

      {todo.length > 0 && (
        <div>
          <div className="lbl">{tx('In te plannen')}</div>
          <div className="rl">{todo.map((c) => <ToPlan key={c.id} c={c} onPlan={(j) => plan(c, j)} />)}</div>
        </div>
      )}

      <div className="cal">
        <table>
          <thead>
            <tr><th />{Array.from({ length: weeks }, (_, i) => i).map((i) => <th key={i} colSpan={5} className="wk">{tx('Week {v}', { v: week(cols[i * 5]) })}</th>)}</tr>
            <tr><th />{cols.map((d) => <th key={d} className={d === today ? 'today' : ''}>{WD[new Date(d).getDay()]}<small>{new Date(d).getDate()}</small></th>)}</tr>
          </thead>
          <tbody>
            {w && <tr className="wxr"><th className="crew">{tx('Weer')}</th>{cols.map((d) => { const x = w.days.find((y) => y.t === d); return <td key={d}>{x ? <><i className="wxi">{wIcon(x.code)}</i>{Math.round(x.max)}°</> : ''}</td>; })}</tr>}
            {crews.map((cr) => (
              <tr key={cr.id}>
                <th className="crew">{cr.name}<small>{cr.members}</small></th>
                {cols.map((d) => {
                  const c = jobs.find((x) => x.job!.crewId === cr.id && jobDays(x.job!).includes(d));
                  const first = c && (jobDays(c.job!)[0] === d || d === cols[0]);
                  return <td key={d} className={c ? 'pj' + (first ? ' first' : '') : ''}>{first && <Link to={`/klant/${c!.id}/offerte`}><b>{c!.name}</b><small>{trade.name}</small></Link>}</td>;
                })}
              </tr>))}
          </tbody>
        </table>
      </div>

      <div>
        <div className="lbl">{tx('Komende werven')}</div>
        {jobs.length === 0 ? <div className="empty">{tx('Nog geen geplande werven.')}</div> : <div className="rl">{jobs.map((c) => {
          const j = c.job!, cr = crews.find((x) => x.id === j.crewId);
          return (
            <div key={c.id} className="rr job">
              <Link to={`/klant/${c.id}/offerte`} style={{ color: 'inherit', textDecoration: 'none' }}><b>{c.name}</b><small>{c.address}, {c.city}</small></Link>
              <div className="hm">{fmtDate(j.start)}<small>{tx('{days} {v}, tot {v2}', { days: j.days, v: j.days === 1 ? tx('werkdag') : tx('werkdagen'), v2: fmtDate(jobEnd(j)) })}</small></div>
              <div className="hm">{cr?.name}<small>{cr?.members}</small></div>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {j.smsAt ? <span className="tag st-getekend">{tx('Sms verstuurd')}</span>
                  : <a className="btn small" href={smsLink(account, c, j)} onClick={() => update(c.id, { job: { ...j, smsAt: Date.now() } })}>{tx('Sms startdatum')}</a>}
                <button className="btn small" onClick={() => update(c.id, { job: undefined })}>{tx('Verplaatsen')}</button>
                {j.start <= Date.now() + DAY && <button className="btn small primary" onClick={() => done(c)}>{tx('Werf is af')}</button>}
              </div>
            </div>);
        })}</div>}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tx('Ploegen, levertijd en nazorg stelt u in bij')}{' '}<Link to="/instellingen">{tx('Instellingen')}</Link>{tx('. "Werf is af" maakt de eindfactuur en zet de klant op de bellijst voor onderhoud.')}</p>
    </section>
  );
}

function ToPlan({ c, onPlan }: { c: Customer; onPlan: (j: Job) => void }) {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const crews = crewsOf(account);
  const [crewId, setCrew] = useState(crews[0].id);
  const [days, setDays] = useState(() => estimateDays(account, c));
  const [start, setStart] = useState<number | null>(null);
  const proposal = start ?? firstFree(account, customers, crewId, days, Math.max(c.quote!.signedAt!, Date.now()));
  return (
    <div className="rr job">
      <div><b>{c.name}</b><small>{tx('getekend {v}', { v: fmtDate(c.quote!.signedAt!) })}</small></div>
      <label className="hm">{tx('Start')}<input className="input sm" type="date" value={toInput(proposal)} onChange={(e) => e.target.value && setStart(addWorkdays(Date.parse(e.target.value) - DAY, 1))} /></label>
      <label className="hm">{tx('Werkdagen')}<input className="input sm mono" style={{ width: 70 }} type="number" min={1} value={days} onChange={(e) => setDays(Math.max(1, +e.target.value))} /></label>
      <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {crews.length > 1 && <select className="input sm" value={crewId} onChange={(e) => { setCrew(e.target.value); setStart(null); }}>{crews.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <button className="btn small primary" onClick={() => onPlan({ start: proposal, days, crewId })}>{tx('Inplannen')}</button>
      </div>
    </div>
  );
}
