import { useState } from 'react';
import { DateField } from '../components/DateField';
import { Link } from 'react-router-dom';
import { useStore, euro0, type Customer } from '../store';
import { costHour, fmtHM, hoursProfit, newId, shiftMinutes } from '../lib/werf';
import { crewsOf } from '../lib/planning';
import { Reports } from '../components/Reports';
import { WeekReport } from '../components/WeekReport';
import { fmtDate } from '../lib/stats';
import { t as tx, uiLocale } from '../lib/ui';

/** Uren en winst: gewerkte uren tegenover wat in de offerte staat. */
export function Uren() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const sites = customers.filter((c) => c.quote?.signedAt && (c.job || c.shifts?.length))
    .sort((a, b) => (b.job?.start ?? 0) - (a.job?.start ?? 0));
  const rows = sites.map((c) => ({ c, h: hoursProfit(account, c) }));
  const tot = rows.reduce((a, x) => ({ labour: a.labour + x.h.labour, cost: a.cost + x.h.cost, min: a.min + x.h.workedMin }), { labour: 0, cost: 0, min: 0 });
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section className="panel">
      <div>
        <div className="lbl">{tx('Uren en winst')}</div>
        <h1>{tx('Uren en')}{' '}<em>{tx('winst per werf')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{tx('De ploeg klokt in en uit op de werf. Hier ziet u meteen of een werf binnen de uren van de offerte blijft. Uurloon')}{' '}{euro0(account.hourly)}{' '}{tx('aan de klant, loonkost')}{' '}{euro0(costHour(account))}{' '}{tx('per uur (aan te passen bij')}{' '}<Link to="/instellingen">{tx('Instellingen')}</Link>).</p>
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{fmtHM(tot.min)}</b><span>{tx('Gewerkt')}</span><small>{rows.length} {rows.length === 1 ? tx('werf') : tx('werven')}</small></div>
        <div className="kpi"><b>{euro0(tot.labour)}</b><span>{tx('Arbeid in de offertes')}</span><small>{tx('excl. btw')}</small></div>
        <div className="kpi"><b className={tot.labour - tot.cost < 0 ? 'neg' : ''}>{euro0(tot.labour - tot.cost)}</b><span>{tx('Over na loonkost')}</span><small>{tx('loonkost {v}', { v: euro0(tot.cost) })}</small></div>
      </div>

      <WeekReport />

      <Reports />

      <div>
        <div className="lbl">{tx('Per werf')}</div>
        {rows.length === 0 ? <div className="empty">{tx('Nog geen geplande werven. Plan een werf in bij')}{' '}<Link to="/planning">{tx('Planning')}</Link>{tx('; de ploeg klokt dan in via "Bekijk als: Ploeg".')}</div>
          : <div className="rl">{rows.map(({ c, h }) => (
            <div key={c.id} className="uren">
              <button className="rr" onClick={() => setOpen(open === c.id ? null : c.id)}>
                <div><b>{c.name}</b><small>{c.job ? tx('start {v}{v2}', { v: fmtDate(c.job.start), v2: c.job.doneAt ? tx(' · klaar') : '' }) : tx('nog niet gepland')}</small></div>
                <div className="hm" style={{ minWidth: 200 }}>
                  <div className="ubar"><i style={{ width: `${Math.min(100, h.pct * 100)}%`, background: h.pct > 1 ? 'var(--bad)' : h.pct > 0.85 ? 'var(--warn)' : undefined }} /></div>
                  <small>{tx('{v} van {v2} u begroot', { v: fmtHM(h.workedMin), v2: Math.round(h.budgetH) })}</small>
                </div>
                <div className="num">{euro0(h.result)}<small>{h.result < 0 ? tx('verlies') : tx('over')}</small></div>
                <span className={`tag ${h.pct > 1 ? 'inv-bad' : h.pct > 0.85 ? 'st-open' : 'st-getekend'}`}>{h.pct > 1 ? tx('Over budget') : h.pct > 0.85 ? tx('Bijna op') : tx('Binnen budget')}</span>
              </button>
              {open === c.id && <Shifts c={c} />}
            </div>))}</div>}
      </div>
    </section>
  );
}

function Shifts({ c }: { c: Customer }) {
  const account = useStore((s) => s.account)!;
  const update = useStore((s) => s.updateCustomer);
  const crews = crewsOf(account);
  const [crewId, setCrew] = useState(c.job?.crewId ?? crews[0].id);
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState(8);
  const shifts = [...(c.shifts ?? [])].sort((a, b) => b.in - a.in);
  const add = () => { const start = new Date(`${day}T07:30`).getTime(); update(c.id, { shifts: [...(c.shifts ?? []), { id: newId(), crewId, in: start, out: start + hours * 3600000, pauses: [] }] }); };
  return (
    <div className="card" style={{ display: 'grid', gap: 10, margin: '6px 0 10px' }}>
      {shifts.length === 0 ? <span className="muted">{tx('Nog geen uren op deze werf.')}</span>
        : <table className="tbl"><thead><tr><th>{tx('Dag')}</th><th>{tx('Ploeg')}</th><th>{tx('In')}</th><th>{tx('Uit')}</th><th>{tx('Pauze')}</th><th className="n">{tx('Gewerkt')}</th><th /></tr></thead><tbody>
          {shifts.map((s) => {
            const t = (x?: number) => (x ? new Date(x).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) : '…');
            const pause = Math.round(s.pauses.reduce((a, p) => a + ((p.end ?? Date.now()) - p.start), 0) / 60000);
            return <tr key={s.id}><td>{fmtDate(s.in)}</td><td>{crews.find((x) => x.id === s.crewId)?.name}</td><td>{t(s.in)}</td><td>{s.out ? t(s.out) : <span className="tag st-open">{tx('Bezig')}</span>}</td><td>{tx('{pause} min', { pause })}</td><td className="n">{fmtHM(shiftMinutes(s))}</td>
              <td><button className="x" title={tx('Verwijderen')} onClick={() => update(c.id, { shifts: c.shifts!.filter((x) => x.id !== s.id) })}>✕</button></td></tr>;
          })}</tbody></table>}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 13 }}>{tx('Uren vergeten?')}</span>
        <DateField small value={day} onChange={setDay} />
        {crews.length > 1 && <select className="input sm" value={crewId} onChange={(e) => setCrew(e.target.value)}>{crews.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <input className="input sm mono" style={{ width: 70 }} type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(+e.target.value)} /><span className="muted">{tx('uur')}</span>
        <button className="btn small" onClick={add}>{tx('Toevoegen')}</button>
      </div>
    </div>
  );
}
