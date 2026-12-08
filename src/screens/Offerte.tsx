import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { QuoteCalc } from '../components/QuoteCalc';
import { RoofFacesCard } from '../components/RoofSketch';
import { useStore, euro } from '../store';
import { buildLines, totals, type QuoteLine } from '../lib/quote';
import type { Account, Customer } from '../store';
import { fmtM } from '../lib/survey';
import { SignaturePad } from '../components/SignaturePad';
import { premieMail } from '../components/QuoteExtras';
import { ClientLink } from '../components/ClientLink';
import { dateL, LANGS, LOCALE, langOf, term, translator, unit, type Lang } from '../lib/i18n';
import { calcDefaults, premie } from '../lib/premies';
import { signQuote, finalInvoice, invoiceMail, KIND_LABEL } from '../lib/invoice';
import { t as tx, uiLocale } from '../lib/ui';

export function Offerte() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const customer = useStore((s) => s.customers.find((c) => c.id === id));
  const update = useStore((s) => s.updateCustomer);
  const customers = useStore((s) => s.customers);
  const [signing, setSigning] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  const [signer, setSigner] = useState('');
  const [agree, setAgree] = useState(false);
  const [mail, setMail] = useState(customer?.email ?? '');
  const [gsm, setGsm] = useState(customer?.phone ?? '');
  const [params, setParams] = useSearchParams();
  const calc = params.get('bereken') === '1';
  if (!customer?.quote) return <div className="empty">{tx('Nog geen offerte.')}{' '}<Link to={`/klant/${id}/wensen`}>{tx('Wensen kiezen')}</Link></div>;

  const quote = customer.quote;
  const signed = !!quote.signedAt;
  const lines = signed ? quote.lines : buildLines(account, customer);
  const t = totals(lines, quote.vat, account.deposit);
  const prem = premie(account.trade, customer, lines, calcDefaults(customer)).total;
  const pMail = signed ? premieMail(account, customer, lines, t.incl) : null;
  const vatOptions = customer.country === 'BE' ? [6, 21] : [21, 9];
  const L = langOf(account, customer), T = translator(L);

  const sign = () => {
    if (!sig || !signer.trim() || !agree) return;
    // voorschotfactuur wordt meteen aangemaakt
    update(customer.id, signQuote(account, customers, customer, lines, signer.trim(), sig, { email: mail.trim(), phone: gsm.trim() }));
    setSigning(false);
    // meteen de mail met de premies klaarzetten in het mailprogramma van de vakman (één tik op verzenden)
    const pm = mail.trim() ? premieMail(account, { ...customer, email: mail.trim() }, lines, t.incl) : null;
    if (pm) setTimeout(() => { location.href = pm; }, 600);
  };

  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{tx('Offerte {nr}', { nr: quote.nr })}</div>
          <h1>{customer.name}</h1>
        </div>
      </div>
      <article className="sheet">
        <header>
          <div>
            <div className="sheet-logo">{account.company}</div>
            <div>{account.name}{account.phone && ` · ${account.phone}`}</div>
            {account.email && <div>{account.email}</div>}
            {account.vat && <div>{account.vat}</div>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="sheet-title">{T('Offerte')}</div>
            <div>{T('Nr.')} {quote.nr}</div>
            <div>{dateL(L, quote.createdAt)}</div>
            <div>{T('Geldig 30 dagen')}</div>
          </div>
        </header>
        <section className="sheet-to">
          <div className="sheet-label">{T('Voor')}</div>
          <b>{customer.name}</b>
          <div>{customer.address}</div>
          <div>{customer.postcode} {customer.city}</div>
        </section>

        <RoofFacesCard customer={customer} title={T('Uw dak: de dakvlakken')} />

        {customer.note?.trim() && <p className="sheet-note"><b>{T('Afspraken')}:</b> {customer.note}</p>}

        <table>
          <thead><tr><th>{T('Omschrijving')}</th><th className="n">{T('Aantal')}</th><th className="n">{T('Materiaal')}</th><th className="n">{T('Arbeid')}</th><th className="n">{T('Totaal')}</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td><span className="sheet-label">{term(L, l.group)}</span><br />{term(L, l.label)}</td>
                <td className="n">{l.unit === 'forfait' ? unit(L, 'forfait') : `${l.unit === 'stuk' ? l.qty : fmtM(l.qty)} ${unit(L, l.unit)}`}</td>
                <td className="n">{l.material ? euro(l.material) : '—'}</td>
                <td className="n">{l.labour ? euro(l.labour) : '—'}</td>
                <td className="n"><b>{euro(l.qty * (l.material + l.labour))}</b></td>
              </tr>
            ))}
            {!lines.length && <tr><td colSpan={5} className="muted">{tx('Nog geen keuzes gemaakt.')}</td></tr>}
          </tbody>
        </table>

        <div className="sheet-totals">
          <div><span>{T('Totaal excl. btw')}</span><b>{euro(t.excl)}</b></div>
          <div>
            <span>{T('Btw')} {signed ? `${quote.vat}%` : (
              <select className="vat no-print-inline" value={quote.vat} onChange={(e) => update(customer.id, { quote: { ...quote, vat: +e.target.value } })}>
                {vatOptions.map((v) => <option key={v} value={v}>{v}%</option>)}
              </select>
            )}</span><b>{euro(t.btw)}</b>
          </div>
          <div className="grand"><span>{T('Totaal incl. btw')}</span><b>{euro(t.incl)}</b></div>
          <div><span>{T('Voorschot bij akkoord ({p}%)', { p: account.deposit })}</span><b>{euro(t.deposit)}</b></div>
          {prem > 0 && <div><span>{T('Geschatte premie (vraagt u zelf aan)')}</span><b>− {euro(prem)}</b></div>}
          {prem > 0 && <div><span>{T('Kost na premie')}</span><b>{euro(Math.max(0, t.incl - prem))}</b></div>}
        </div>
        {customer.country === 'BE' && quote.vat === 6 && <p className="sheet-small">{T('6% btw: renovatie van een woning ouder dan 10 jaar, privégebruik. De klant bevestigt dit met zijn handtekening.')}</p>}

        <footer>
          <div>
            <div className="sheet-label">{T('Akkoord klant')}</div>
            {signed
              ? <><img src={quote.signature} alt={tx('Handtekening')} className="sig-img" /><div>{quote.signerName} · {new Date(quote.signedAt!).toLocaleDateString(LOCALE[L])}</div></>
              : <div className="sig-line" />}
          </div>
          {lines.some((l) => l.example) && <div className="sheet-small no-print">{tx('Let op: sommige prijzen zijn nog voorbeeldprijzen. Koppel ze bij Leveranciers.')}</div>}
        </footer>
      </article>
      <div className="quote-actions no-print">
        {!signed && <button className="btn primary big" disabled={!lines.length} onClick={() => setSigning(true)}>{tx('Laten tekenen')}</button>}
        <div className="quote-actions-row">
          <ClientLink account={account} c={customer} />
          <button className="btn small" onClick={() => window.print()}>{tx('Afdrukken / PDF')}</button>
          {!signed && <Link className="btn small" to={`/klant/${customer.id}/wensen`}>{tx('Wensen aanpassen')}</Link>}
          <label className="quote-lang"><span className="muted">{tx('Taal')}</span>
            <select className="input sm" value={L} onChange={(e) => update(customer.id, { lang: e.target.value as Lang })} title={tx('Taal van de offerte')}>
              {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
            </select>
          </label>
        </div>
      </div>

      {signed && (
        <div className="card no-print" style={{ borderColor: 'var(--ok)', display: 'grid', gap: 12 }}>
          <span className="eyebrow" style={{ color: 'var(--ok)' }}>{tx('Getekend op {v}', { v: new Date(quote.signedAt!).toLocaleString(uiLocale(), { dateStyle: 'long', timeStyle: 'short' }) })}</span>
          <div className="grid3">
            <div><b>{tx('Facturen')}</b>
              <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                {(customer.invoices ?? []).map((i) => (
                  <Link key={i.nr} className="btn small" to={`/factuur/${customer.id}/${i.nr}`}>{KIND_LABEL[i.kind]} {i.nr} · {euro(i.incl)}</Link>))}
                {!(customer.invoices ?? []).some((i) => i.kind === 'eind') && (
                  <button className="btn small primary" onClick={() => {
                    const inv = finalInvoice(account, customers, customer);
                    update(customer.id, { invoices: [...(customer.invoices ?? []), inv] });
                  }}>{tx('Werf is af: eindfactuur maken')}</button>)}
              </div></div>
            <div><b>{tx('Bestelling leverancier')}</b>
              <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>{orders(account, customer, lines).map((o) => (
                <a key={o.key} className="btn small" href={o.href}>{tx('Mail bestelling{v} ({count})', { v: o.name ? tx(' aan {name}', { name: o.name }) : '', count: o.count })}</a>))}</div></div>
            <div><b>{tx('Klant')}</b><div className="muted">{customer.email || tx('geen e-mail')}{customer.phone ? ` · ${customer.phone}` : ''}</div>
              {pMail && <a className="btn small primary" style={{ marginTop: 6 }} href={pMail}>{tx('Premies mailen naar de klant')}</a>}
              {(customer.invoices ?? [])[0] && account.books && <span className="muted" style={{ fontSize: 13, marginTop: 6 }}>{tx('Voorschotfactuur gaat via {name}', { name: account.books.name })}</span>}
              {(customer.invoices ?? [])[0] && !account.books && <a className="btn small" style={{ marginTop: 6 }} href={invoiceMail(account, customer, customer.invoices![0])}>{tx('Voorschotfactuur mailen')}</a>}
              <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <Link className="btn small" to={`/meerwerk?klant=${customer.id}`}>{tx('Meerwerk{v}', { v: (customer.extras ?? []).length ? ` (${customer.extras!.length})` : '' })}</Link>
                <Link className="btn small" to={`/portaal/${customer.id}`}>{tx('Klantenpagina')}</Link>
              </div></div>
          </div>
          <span className="muted" style={{ fontSize: 12 }}>{tx('Mails openen in uw mailprogramma, klaar om te versturen. Een factuur printen of als PDF bewaren doet u op de factuur zelf.')}</span>
        </div>
      )}

      {calc && !signed && <QuoteCalc total={t.incl} premie={prem > 0} onDone={() => setParams({}, { replace: true })} />}

      {signing && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setSigning(false)}>
          <div className="modal-box">
            <div className="eyebrow">{T('Offerte')} {quote.nr} · {euro(t.incl)} {T('incl. btw')}</div>
            <h2>{T('Handtekening voor akkoord')}</h2>
            <SignaturePad onChange={setSig} lang={L} />
            <input className="input" placeholder={T('Naam')} value={signer} onChange={(e) => setSigner(e.target.value)} />
            <div className="grid2">
              <input className="input" type="email" placeholder={tx('E-mail klant (voor de factuur)')} value={mail} onChange={(e) => setMail(e.target.value)} />
              <input className="input" type="tel" placeholder={tx('Gsm klant (voor de startdatum)')} value={gsm} onChange={(e) => setGsm(e.target.value)} />
            </div>
            <label className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--accent)' }} />
              <span>{T('Ik ga akkoord met deze offerte en de algemene voorwaarden, en met een voorschot van {p}% ({b}).', { p: account.deposit, b: euro(t.deposit) })}</span>
            </label>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setSigning(false)}>{T('Annuleren')}</button>
              <button className="btn primary" disabled={!sig || !signer.trim() || !agree} onClick={sign}>{T('Ondertekenen')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Bestelling per leverancier als e-mail, klaar in het mailprogramma. */
function orders(account: Account, customer: Customer, lines: QuoteLine[]) {
  const mat = lines.filter((l) => (l.purchase ?? 0) > 0);
  const bySupplier = new Map<string, QuoteLine[]>();
  for (const l of mat) { const k = l.supplierId ?? ''; bySupplier.set(k, [...(bySupplier.get(k) ?? []), l]); }
  return [...bySupplier.entries()].map(([sid, ls]) => {
    const s = account.suppliers?.find((x) => x.id === sid);
    const subject = tx('Bestelling {company} – werf {address}, {city} (offerte {nr})', { company: account.company, address: customer.address, city: customer.city, nr: customer.quote!.nr });
    const body = [
      tx('Beste{v},', { v: s ? ` ${s.name}` : '' }), '', tx('Graag bestel ik het volgende:'), '',
      ...ls.map((l) => `- ${l.unit === 'stuk' ? l.qty : l.qty.toFixed(2).replace('.', ',')} ${l.unit}  ${l.label}${l.articleCode ? tx('  (art. {articleCode})', { articleCode: l.articleCode }) : ''}`),
      '', tx('Leveradres: {address}, {postcode} {city}', { address: customer.address, postcode: customer.postcode, city: customer.city }), tx('Graag een bevestiging met de levertermijn.'), '',
      tx('Met vriendelijke groeten,'), account.name, account.company, account.phone ?? '',
    ].join('\n');
    return { key: sid || 'geen', name: s?.name, count: ls.length, href: `mailto:${s?.email ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
  });
}
