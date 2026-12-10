import { useState } from 'react';
import { useStore } from '../store';
import { DAY } from '../lib/planning';
import { fmtHM } from '../lib/werf';
import { monday, weekReport, weekText } from '../lib/weekReport';
import { t, uiLocale } from '../lib/ui';

/** Weekrapport van de ploegen voor de vakman: netto uren per dag, pauzes, werven. */
export function WeekReport() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  // vanaf vrijdagmiddag tot maandag toont het meteen de week die (bijna) voorbij is
  const [mon, setMon] = useState(() => monday(Date.now()));
  const rep = weekReport(account, customers, mon);
  const day = (x: number) => new Date(x).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
  const total = rep.reduce((a, c) => a + c.min, 0);
  const mail = account.email ? `mailto:${encodeURIComponent(account.email)}?subject=${encodeURIComponent(t('Weekrapport ploegen {d}', { d: day(mon) }))}&body=${encodeURIComponent(weekText(rep, mon, uiLocale(), { title: t('Weekrapport ploegen'), total: t('Totaal'), pause: t('pauze') }))}` : null;
  return (
    <div className="card week-rep" id="week">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div><div className="lbl" style={{ margin: 0 }}>{t('Weekrapport ploegen')}</div><b>{day(mon)} – {day(mon + 6 * DAY)}</b></div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn small" onClick={() => setMon(mon - 7 * DAY)} aria-label={t('Vorige week')}>‹</button>
          <button className="btn small" disabled={mon >= monday(Date.now())} onClick={() => setMon(mon + 7 * DAY)} aria-label={t('Volgende week')}>›</button>
        </div>
      </div>
      {rep.map((c) => (
        <div key={c.id} className="wr-crew">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{c.name}</b><span className="mono">{fmtHM(c.min)} <small className="muted">· {t('pauze')} {fmtHM(c.pause)}</small></span></div>
          <div className="wr-days">{c.days.map((d) => (
            <div key={d.d} className={d.min ? 'on' : ''} title={d.sites.join(', ')}><span>{new Date(d.d).toLocaleDateString(uiLocale(), { weekday: 'short' })}</span><b>{d.min ? fmtHM(d.min) : '–'}</b>{d.pause ? <small>{t('pauze')} {fmtHM(d.pause)}</small> : null}</div>))}</div>
        </div>))}
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span><span className="muted">{t('Totaal gewerkt')}</span> <b className="mono">{fmtHM(total)}</b></span>
        {mail && <a className="btn small" href={mail}>{t('Rapport naar mijn mail')}</a>}
      </div>
    </div>
  );
}
