import { Link, useParams } from 'react-router-dom';
import { useStore, euro } from '../store';
import { invoiceMail, invoiceState, KIND_LABEL, ogm } from '../lib/invoice';
import { signedExtras, extraTotal } from '../lib/werf';

export function Factuur() {
  const { id, nr } = useParams();
  const account = useStore((s) => s.account)!;
  const c = useStore((s) => s.customers.find((x) => x.id === id));
  const update = useStore((s) => s.updateCustomer);
  const inv = c?.invoices?.find((i) => i.nr === nr);
  if (!c || !inv || !c.quote) return <div className="empty">Factuur niet gevonden. <Link to="/betalingen">Naar betalingen</Link></div>;
  const st = invoiceState(account, inv);
  const set = (p: Partial<typeof inv>) => update(c.id, { invoices: c.invoices!.map((i) => (i.nr === inv.nr ? { ...i, ...p } : i)) });
  const fmt = (t: number) => new Date(t).toLocaleDateString('nl-BE', { dateStyle: 'long' });
  const prev = c.invoices!.filter((i) => i.kind === 'voorschot' && i.nr !== inv.nr);
  const offer = c.quote.lines.reduce((a, l) => a + l.qty * (l.material + l.labour), 0);

  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div><div className="lbl">{KIND_LABEL[inv.kind]}</div><h1>{inv.nr} <em>{c.name}</em></h1></div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className={`tag inv-${st.cls}`}>{st.label}</span>
          <a className="btn small" href={invoiceMail(account, c, inv)} onClick={() => !inv.sentAt && set({ sentAt: Date.now() })}>Mailen naar klant</a>
          <button className="btn small" onClick={() => window.print()}>Afdrukken / PDF</button>
          {!inv.paidAt
            ? <button className="btn small primary" onClick={() => set({ paidAt: Date.now() })}>Betaald</button>
            : <button className="btn small" onClick={() => set({ paidAt: undefined })}>Toch niet betaald</button>}
        </div>
      </div>
      <article className="sheet">
        <header>
          <div>
            <div className="sheet-logo">{account.company}</div>
            <div>{account.name}</div>
            {account.street && <div>{account.street}, {account.postcode} {account.city}</div>}
            {account.phone && <div>{account.phone}</div>}
            {account.email && <div>{account.email}</div>}
            {account.vat && <div>Btw {account.vat}</div>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="sheet-title">{KIND_LABEL[inv.kind]}</div>
            <div>Nr. {inv.nr}</div>
            <div>Datum: {fmt(inv.at)}</div>
            <div>Vervaldag: {fmt(inv.due)}</div>
          </div>
        </header>
        <section className="sheet-to"><div className="sheet-label">Aan</div><b>{c.name}</b><div>{c.address}</div><div>{c.postcode} {c.city}</div></section>
        <table>
          <thead><tr><th>Omschrijving</th><th className="n">Bedrag excl. btw</th></tr></thead>
          <tbody>
            {inv.kind === 'voorschot'
              ? <tr><td>Voorschot {account.deposit}% op offerte {c.quote.nr} ({euro(offer)} excl. btw), getekend op {fmt(c.quote.signedAt!)}<br /><span className="sheet-small">Werken aan {c.address}, {c.city}</span></td><td className="n">{euro(inv.excl)}</td></tr>
              : <>
                  <tr><td>Werken volgens offerte {c.quote.nr}, getekend op {fmt(c.quote.signedAt!)}<br /><span className="sheet-small">{c.address}, {c.city}</span></td><td className="n">{euro(offer)}</td></tr>
                  {signedExtras(c).map((e) => <tr key={e.id}><td>Meerwerk: {e.label} ({e.qty} {e.unit}), getekend op {fmt(e.signedAt!)}</td><td className="n">{euro(extraTotal(e))}</td></tr>)}
                  {prev.map((p) => <tr key={p.nr}><td>Min voorschotfactuur {p.nr}</td><td className="n">− {euro(p.excl)}</td></tr>)}
                </>}
          </tbody>
        </table>
        <div className="sheet-totals">
          <div><span>Totaal excl. btw</span><b>{euro(inv.excl)}</b></div>
          <div><span>Btw {inv.vat}%</span><b>{euro(inv.incl - inv.excl)}</b></div>
          <div className="grand"><span>Te betalen</span><b>{euro(inv.incl)}</b></div>
        </div>
        <div className="note-sheet">
          <div className="sheet-label">Betalen</div>
          <div>Graag te betalen voor {fmt(inv.due)}{account.iban ? <> op rekening <b>{account.iban}</b></> : ''}, met mededeling <b>{account.country === 'BE' ? ogm(inv.nr) : inv.nr}</b>.</div>
          {!account.iban && <div className="sheet-small no-print">Vul uw rekeningnummer in bij Instellingen, dan staat het op elke factuur.</div>}
        </div>
        {c.country === 'BE' && inv.vat === 6 && <p className="sheet-small">Btw-tarief 6%: renovatie van een privéwoning ouder dan 10 jaar, zoals bevestigd door de klant bij de handtekening.</p>}
      </article>
      <div className="no-print"><Link to={`/klant/${c.id}/offerte`} className="btn small">Terug naar de offerte</Link></div>
    </>
  );
}
