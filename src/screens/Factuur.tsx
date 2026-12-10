import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore, euro } from '../store';
import { invoiceMail, invoiceState, KIND_LABEL, ogm } from '../lib/invoice';
import { signedExtras, extraTotal } from '../lib/werf';
import { dateL, langOf, term, translator, unit } from '../lib/i18n';
import { t as tx } from '../lib/ui';

export function Factuur() {
  const { id, nr } = useParams();
  const account = useStore((s) => s.account)!;
  const c = useStore((s) => s.customers.find((x) => x.id === id));
  const update = useStore((s) => s.updateCustomer);
  const nav = useNavigate();
  const inv = c?.invoices?.find((i) => i.nr === nr);
  if (!c || !inv || !c.quote) return <div className="empty">{tx('Factuur niet gevonden.')}{' '}<Link to="/betalingen">{tx('Naar betalingen')}</Link></div>;
  const st = invoiceState(account, inv);
  const set = (p: Partial<typeof inv>) => {
    const close = !!p.paidAt && inv.kind === 'eind';
    update(c.id, { invoices: c.invoices!.map((i) => (i.nr === inv.nr ? { ...i, ...p } : i)) });
    // eindfactuur betaald: meteen naar het afrondingsrapport, klaar om te mailen
    if (close) nav(`/afronding/${c.id}`);
  };
  const L = langOf(account, c), T = translator(L);
  const fmt = (t: number) => dateL(L, t);
  const kind = T(KIND_LABEL[inv.kind]);
  const xl = (l: string) => (l.startsWith('Aanpassing: ') ? `${T('Aanpassing')}: ${l.slice(12).split(', ').map((x) => term(L, x)).join(', ')}` : l);
  const prev = c.invoices!.filter((i) => i.kind === 'voorschot' && i.nr !== inv.nr);
  const offer = c.quote.lines.reduce((a, l) => a + l.qty * (l.material + l.labour), 0);

  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div><div className="lbl">{KIND_LABEL[inv.kind]}</div><h1>{inv.nr} <em>{c.name}</em></h1></div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className={`tag inv-${st.cls}`}>{st.label}</span>
          {inv.via || (account.books && !inv.sentAt)
            ? <span className="muted" style={{ fontSize: 13 }}>{inv.via ? tx('Verstuurd via {via}', { via: inv.via }) : tx('Gaat naar de klant via {name}', { name: account.books!.name })}</span>
            : <a className="btn small" href={invoiceMail(account, c, inv)} onClick={() => !inv.sentAt && set({ sentAt: Date.now() })}>{tx('Mailen naar klant')}</a>}
          <button className="btn small" onClick={() => window.print()}>{tx('Afdrukken / PDF')}</button>
          {!inv.paidAt
            ? <button className="btn small primary" onClick={() => set({ paidAt: Date.now() })}>{tx('Betaald')}</button>
            : <button className="btn small" onClick={() => set({ paidAt: undefined })}>{tx('Toch niet betaald')}</button>}
          {inv.kind === 'eind' && inv.paidAt && <Link className="btn small" to={`/afronding/${c.id}`}>{tx('Afrondingsrapport')}</Link>}
        </div>
      </div>
      <article className="sheet">
        <header>
          <div>
            {account.logo && <img className="sheet-img" src={account.logo} alt="" />}
            <div className="sheet-logo">{account.company}</div>
            <div>{account.name}</div>
            {account.street && <div>{account.street}, {account.postcode} {account.city}</div>}
            {account.phone && <div>{account.phone}</div>}
            {account.email && <div>{account.email}</div>}
            {account.vat && <div>{T('Btw')} {account.vat}</div>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="sheet-title">{kind}</div>
            <div>{T('Nr.')} {inv.nr}</div>
            <div>{T('Datum: {d}', { d: fmt(inv.at) })}</div>
            <div>{T('Vervaldag: {d}', { d: fmt(inv.due) })}</div>
          </div>
        </header>
        <section className="sheet-to"><div className="sheet-label">{T('Aan')}</div><b>{c.name}</b><div>{c.address}</div><div>{c.postcode} {c.city}</div></section>
        <table>
          <thead><tr><th>{T('Omschrijving')}</th><th className="n">{T('Bedrag excl. btw')}</th></tr></thead>
          <tbody>
            {inv.kind === 'voorschot'
              ? <tr><td>{T('Voorschot {p}% op offerte {nr} ({b} excl. btw), getekend op {d}', { p: account.deposit, nr: c.quote.nr, b: euro(offer), d: fmt(c.quote.signedAt!) })}<br /><span className="sheet-small">{T('Werken aan {a}', { a: `${c.address}, ${c.city}` })}</span></td><td className="n">{euro(inv.excl)}</td></tr>
              : <>
                  <tr><td>{T('Werken volgens offerte {nr}, getekend op {d}', { nr: c.quote.nr, d: fmt(c.quote.signedAt!) })}<br /><span className="sheet-small">{c.address}, {c.city}</span></td><td className="n">{euro(offer)}</td></tr>
                  {signedExtras(c).map((e) => <tr key={e.id}><td>{T('Meerwerk: {l} ({q}), getekend op {d}', { l: xl(e.label), q: `${e.qty} ${unit(L, e.unit)}`, d: fmt(e.signedAt!) })}</td><td className="n">{euro(extraTotal(e))}</td></tr>)}
                  {prev.map((p) => <tr key={p.nr}><td>{T('Min voorschotfactuur {nr}', { nr: p.nr })}</td><td className="n">− {euro(p.excl)}</td></tr>)}
                </>}
          </tbody>
        </table>
        <div className="sheet-totals">
          <div><span>{T('Totaal excl. btw')}</span><b>{euro(inv.excl)}</b></div>
          <div><span>{T('Btw')} {inv.vat}%</span><b>{euro(inv.incl - inv.excl)}</b></div>
          <div className="grand"><span>{T('Te betalen')}</span><b>{euro(inv.incl)}</b></div>
        </div>
        <div className="note-sheet">
          <div className="sheet-label">{T('Betalen')}</div>
          <div>{account.iban
            ? T('Graag te betalen voor {d} op rekening {i}, met mededeling {m}.', { d: fmt(inv.due), i: account.iban, m: account.country === 'BE' ? ogm(inv.nr) : inv.nr })
            : T('Graag te betalen voor {d}, met mededeling {m}.', { d: fmt(inv.due), m: account.country === 'BE' ? ogm(inv.nr) : inv.nr })}</div>
          {!account.iban && <div className="sheet-small no-print">{tx('Vul uw rekeningnummer in bij Instellingen, dan staat het op elke factuur.')}</div>}
        </div>
        {c.country === 'BE' && inv.vat === 6 && <p className="sheet-small">{T('Btw-tarief 6%: renovatie van een privéwoning ouder dan 10 jaar, zoals bevestigd door de klant bij de handtekening.')}</p>}
      </article>
      <div className="no-print"><Link to={`/klant/${c.id}/offerte`} className="btn small">{tx('Terug naar de offerte')}</Link></div>
    </>
  );
}
