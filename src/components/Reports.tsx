import { Link } from 'react-router-dom';
import { useStore, type Customer } from '../store';
import { dateL, langOf, translator } from '../lib/i18n';
import { REPORT_LABEL, type Report } from '../lib/werf';
import { crewsOf, jobEnd } from '../lib/planning';
import { fmtDate } from '../lib/stats';
import { t as tx, uiLocale } from '../lib/ui';


/** Meldingen van de ploegen, met een knop die meteen het juiste doet. */
export function Reports({ only }: { only?: Report['kind'][] }) {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const crews = crewsOf(account);
  const list = customers.flatMap((c) => (c.reports ?? []).filter((r) => !r.doneAt && (!only || only.includes(r.kind))).map((r) => ({ c, r })))
    .sort((a, b) => b.r.at - a.r.at);
  if (!list.length) return null;
  const done = (c: Customer, r: Report, p: Partial<Customer> = {}) => update(c.id, { ...p, reports: c.reports!.map((x) => (x.id === r.id ? { ...x, doneAt: Date.now() } : x)) });
  const sup = account.suppliers?.[0];
  return (
    <div>
      <div className="lbl">{tx('Meldingen van de ploeg')}</div>
      <div className="rl">{list.map(({ c, r }) => {
        const j = c.job;
        const later = j ? { ...j, days: j.days + 1 } : undefined;
        const T = translator(langOf(account, c));
        const sms = later && `sms:${c.phone ?? ''}?&body=${encodeURIComponent(T('Beste {n}, door {r} lopen de werken aan {a} een dag uit. We zijn klaar op {d}. Excuses voor het ongemak. Groeten, {s}, {c}', { n: c.name, r: T(/regen|wind/i.test(r.text) ? 'het weer' : 'een vertraging'), a: c.address, d: dateL(langOf(account, c), jobEnd(later)), s: account.name, c: account.company }))}`;
        const order = `mailto:${sup?.email ?? ''}?subject=${encodeURIComponent(tx('Bijbestelling {company} – werf {address}, {city}', { company: account.company, address: c.address, city: c.city }))}&body=${encodeURIComponent([tx('Beste{v},', { v: sup ? ` ${sup.name}` : '' }), '', tx('Graag bestel ik bij voor de werf hieronder:'), '', `- ${r.text}`, '', tx('Leveradres: {address}, {postcode} {city}', { address: c.address, postcode: c.postcode, city: c.city }), '', tx('Met vriendelijke groeten,'), account.name, account.company].join('\n'))}`;
        return (
          <div key={r.id} className="rr rep">
            <span className={`tag rk-${r.kind}`}>{REPORT_LABEL[r.kind]}</span>
            <div><b>“{r.text}”</b><small>{c.name} · {crews.find((x) => x.id === r.crewId)?.name ?? tx('Ploeg')} · {fmtDate(r.at)} {new Date(r.at).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' })}</small></div>
            <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {r.kind === 'vertraging' && later && <a className="btn small primary" href={sms} onClick={() => done(c, r, { job: later })}>{tx('Planning 1 dag later + sms klant')}</a>}
              {r.kind === 'materiaal' && <a className="btn small primary" href={order} onClick={() => done(c, r)}>{tx('Bijbestellen{v}', { v: sup ? tx(' bij {name}', { name: sup.name }) : '' })}</a>}
              {r.kind === 'meerwerk' && <Link className="btn small primary" to={`/meerwerk?klant=${c.id}&tekst=${encodeURIComponent(r.text)}&melding=${r.id}`}>{tx('Meerwerkbon maken')}</Link>}
              {r.kind === 'probleem' && c.phone && <a className="btn small" href={`tel:${c.phone}`}>{tx('Klant bellen')}</a>}
              <button className="btn small" onClick={() => done(c, r)}>{tx('Gezien')}</button>
            </div>
          </div>);
      })}</div>
    </div>
  );
}
