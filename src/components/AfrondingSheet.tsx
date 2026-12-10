import { euro, type Account, type Customer } from '../store';
import type { QuoteLine } from '../lib/quote';
import { KIND_LABEL } from '../lib/invoice';
import { jobEnd } from '../lib/planning';
import { signedExtras } from '../lib/werf';
import { fmtM } from '../lib/survey';
import { dateL, term, translator, unit, type Lang } from '../lib/i18n';

/**
 * Afrondingsrapport: na betaling van de eindfactuur. Net als een rapport, met het logo van de vakman bovenaan
 * en onderaan klein "powered by AYB". Zelfde blad in de app van de vakman en op de pagina van de klant.
 */
export function AfrondingSheet({ account, c, lines, lang }: { account: Account; c: Customer; lines: QuoteLine[]; lang: Lang }) {
  const T = translator(lang);
  const fmt = (t: number) => dateL(lang, t);
  const fin = c.invoices?.find((i) => i.kind === 'eind');
  const done = c.job?.doneAt ?? fin?.at;
  const work = lines.filter((l) => l.id !== 'verplaatsing');
  const extras = signedExtras(c);
  const paid = (c.invoices ?? []).filter((i) => i.paidAt);
  const review = account.reviewUrl && /^https:\/\//.test(account.reviewUrl) ? account.reviewUrl : '';
  return (
    <article className="sheet afr">
      <header>
        <div>
          {account.logo ? <img className="sheet-img afr-logo" src={account.logo} alt={account.company} /> : <div className="sheet-logo">{account.company}</div>}
          {account.logo && <b>{account.company}</b>}
          <div className="sheet-small">{[account.street && `${account.street}, ${account.postcode} ${account.city}`, account.phone, account.email].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="sheet-title">{T('Afrondingsrapport')}</div>
          {fin?.paidAt && <div>{fmt(fin.paidAt)}</div>}
        </div>
      </header>

      <section className="sheet-to"><div className="sheet-label">{T('Voor')}</div><b>{c.name}</b><div>{c.address}</div><div>{c.postcode} {c.city}</div></section>

      <div className="afr-done"><span>✓</span><div><b>{T('Project afgerond')}</b><p className="sheet-intro">{T('Wij hebben uw betaling van de eindfactuur goed ontvangen. Daarmee is het project aan {a} volledig afgerond.', { a: `${c.address}, ${c.city}` })}</p></div></div>

      <div className="afr-facts">
        {c.quote?.signedAt && <div><span className="sheet-label">{T('Offerte')}</span><b>{c.quote.nr}</b><small>{T('getekend op {d}', { d: fmt(c.quote.signedAt) })}</small></div>}
        {c.job && <div><span className="sheet-label">{T('Uitvoering')}</span><b>{fmt(c.job.start)}</b><small>{T('tot {d}', { d: fmt(done ?? jobEnd(c.job)) })}</small></div>}
        <div><span className="sheet-label">{T('Betaald')}</span><b>{euro(paid.reduce((a, i) => a + i.incl, 0))}</b><small>{T('incl. btw')}</small></div>
      </div>

      {work.length > 0 && <>
        <div className="sheet-label">{T('Uitgevoerde werken')}</div>
        <table>
          <tbody>
            {work.map((l) => <tr key={l.id}><td>{term(lang, l.label)}<br /><span className="sheet-small">{term(lang, l.group)}</span></td><td className="n">{l.unit === 'forfait' ? T('forfait') : `${l.unit === 'stuk' ? l.qty : fmtM(l.qty)} ${unit(lang, l.unit)}`}</td></tr>)}
            {extras.map((e) => <tr key={e.id}><td>{T('Meerwerk')}: {e.label}</td><td className="n">{e.qty} {unit(lang, e.unit)}</td></tr>)}
          </tbody>
        </table>
      </>}

      {paid.length > 0 && <>
        <div className="sheet-label">{T('Facturen')}</div>
        <table>
          <tbody>{paid.map((i) => <tr key={i.nr}><td>{T(KIND_LABEL[i.kind])} {i.nr}<br /><span className="sheet-small">{T('Betaald')} · {fmt(i.paidAt!)}</span></td><td className="n">{euro(i.incl)}</td></tr>)}</tbody>
        </table>
      </>}

      <div className="afr-thanks">
        <p className="sheet-intro">{T('Hartelijk dank voor uw vertrouwen. Het was fijn om voor u te werken.')}</p>
        {review && <>
          <p className="sheet-intro">{T('Bent u tevreden? Dan helpt u ons enorm met een korte review:')}</p>
          <a className="afr-review" href={review} target="_blank" rel="noreferrer">★★★★★ {T('Review achterlaten voor {c}', { c: account.company })}</a>
        </>}
        <p className="sheet-small">{T('Heeft u later nog vragen, bel of mail ons gerust.')}</p>
        <div><b>{account.name}</b><div className="sheet-small">{account.company}</div></div>
      </div>

      <footer className="afr-foot"><span>powered by <b>AYB</b></span></footer>
    </article>
  );
}
