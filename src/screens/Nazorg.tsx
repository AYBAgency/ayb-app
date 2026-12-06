import { Link } from 'react-router-dom';
import { useStore, type Customer } from '../store';
import { DAY } from '../lib/planning';
import { fmtDate } from '../lib/stats';
import { tradeById } from '../data/trades';
import { t } from '../lib/ui';

export function Nazorg() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const trade = tradeById(account.trade)!;
  const list = customers.filter((c) => c.callAt).sort((a, b) => a.callAt! - b.callAt!);
  const now = Date.now();
  const due = list.filter((c) => c.callAt! <= now + 7 * DAY);
  const later = (c: Customer, days: number) => update(c.id, { callAt: now + days * DAY });
  const row = (c: Customer) => (
    <div key={c.id} className="rr job">
      <Link to={`/klant/${c.id}/offerte`} style={{ color: 'inherit', textDecoration: 'none' }}><b>{c.name}</b><small>{c.address}, {c.city}</small></Link>
      <div className="hm">{t('Werf af op')}{' '}{fmtDate(c.job?.doneAt ?? c.createdAt)}<small>{trade.name}</small></div>
      <div className="hm">{c.callAt! <= now ? t('Nu bellen') : t('Bellen op {v}', { v: fmtDate(c.callAt!) })}<small>{c.phone || t('geen nummer')}</small></div>
      <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {c.phone && <a className="btn small primary" href={`tel:${c.phone}`}>{t('Bel')}</a>}
        <button className="btn small" onClick={() => later(c, 365)}>{t('Gebeld')}</button>
        <button className="btn small" onClick={() => later(c, 30)}>{t('Over 1 maand')}</button>
      </div>
    </div>);
  return (
    <section className="panel">
      <div>
        <div className="lbl">{t('Nazorg')}</div>
        <h1>{t('Klanten')}{' '}<em>{t('opvolgen')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{t('Als een werf af is, zet AYB de klant vanzelf op de bellijst voor onderhoud, {v} maanden later. Een telefoontje levert vaak nieuw werk en een goede review op.', { v: account.aftercareMonths ?? 12 })}</p>
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{due.length}</b><span>{t('Deze week bellen')}</span></div>
        <div className="kpi"><b>{list.length}</b><span>{t('Klanten in nazorg')}</span></div>
        <div className="kpi"><b>{customers.filter((c) => c.job?.doneAt).length}</b><span>{t('Afgewerkte werven')}</span></div>
      </div>
      <div><div className="lbl">{t('Nu bellen')}</div>{due.length ? <div className="rl">{due.map(row)}</div> : <p className="muted">{t('Niemand om te bellen deze week.')}</p>}</div>
      {list.length > due.length && <div><div className="lbl">{t('Later')}</div><div className="rl">{list.filter((c) => !due.includes(c)).map(row)}</div></div>}
    </section>
  );
}
