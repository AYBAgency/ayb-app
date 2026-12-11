import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
import { signQuote } from '../lib/invoice';
import { DIAL_CODES, emailOk, nameOk, phoneFull, splitPhone } from '../lib/validate';
import { t as tx, uiLocale } from '../lib/ui';
import { signedExtras, type Change } from '../lib/werf';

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
  const [[dial0, gsm0]] = useState(() => splitPhone(customer?.phone, account.country === 'NL' ? '+31' : '+32'));
  const [gsm, setGsm] = useState(gsm0);
  const [dial, setDial] = useState(dial0);
  const [tried, setTried] = useState(false);
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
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
    const phone = phoneFull(gsm, dial);
    if (!sig || !agree || !nameOk(signer) || !emailOk(mail) || !phone) { setTried(true); return; }
    // voorschotfactuur wordt meteen aangemaakt
    const p = signQuote(account, customers, customer, lines, signer.trim(), sig, { email: mail.trim(), phone });
    // bestelling bij de leverancier meteen klaarzetten: de mail opent in het mailprogramma van de vakman (één tik op verzenden)
    const ords = orders(account, { ...customer, ...p } as Customer, lines);
    update(customer.id, { ...p, ...(ords.length ? { orderedAt: Date.now() } : {}) });
    setSigning(false);
    // daarna het klantprofiel: startdatum kiezen (komt ook op de klantenpagina)
    nav(`/klant/${customer.id}/profiel?map=start`);
    const pm = mail.trim() ? premieMail(account, { ...customer, email: mail.trim() }, lines, t.incl) : null;
    const first = ords[0]?.href ?? pm;
    if (first) setTimeout(() => { location.href = first; }, 700);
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
            {account.logo && <img className="sheet-img" src={account.logo} alt="" />}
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
        {!signed && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{tx('Bij het tekenen gaat de klant akkoord met een voorschot van {p}% ({b}). Dat percentage stelt u zelf in bij', { p: account.deposit, b: euro(t.deposit) })}{' '}<Link to="/instellingen?sectie=facturatie">{tx('Account › Facturatie')}</Link>.</p>}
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
        <div className="card no-print" style={{ borderColor: 'var(--ok)', display: 'grid', gap: 12, marginTop: 18 }}>
          <span className="eyebrow" style={{ color: 'var(--ok)' }}>{tx('Getekend op {v}', { v: new Date(quote.signedAt!).toLocaleString(uiLocale(), { dateStyle: 'long', timeStyle: 'short' }) })}</span>
          <p className="muted" style={{ margin: 0 }}>{tx('Facturen, bestelling bij de leverancier en premies staan in het klantprofiel.')}</p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary" to={`/klant/${customer.id}/profiel?map=start`}>{tx('Naar het klantprofiel')}</Link>
            {pMail && <a className="btn small" href={pMail}>{tx('Premies mailen naar de klant')}</a>}
          </div>
        </div>
      )}

      {calc && !signed && <QuoteCalc premie={prem > 0} onDone={() => setParams({}, { replace: true })} />}

      {signing && (
        <div className="modal" onClick={(e) => e.target === e.currentTarget && setSigning(false)}>
          <div className="modal-box">
            <div className="eyebrow">{T('Offerte')} {quote.nr} · {euro(t.incl)} {T('incl. btw')}</div>
            <h2>{T('Handtekening voor akkoord')}</h2>
            <SignaturePad onChange={setSig} lang={L} />
            <label className="field"><span>{T('Voornaam en achternaam')}</span>
              <input className={'input' + (tried && !nameOk(signer) ? ' bad' : '')} autoComplete="name" value={signer} onChange={(e) => setSigner(e.target.value)} />
              {tried && !nameOk(signer) && <small className="err-line">{tx('Vul de voornaam en de achternaam in.')}</small>}</label>
            <label className="field"><span>{tx('E-mail klant (voor de factuur)')}</span>
              <input className={'input' + (tried && !emailOk(mail) ? ' bad' : '')} type="email" inputMode="email" autoComplete="email" value={mail} onChange={(e) => setMail(e.target.value)} />
              {tried && !emailOk(mail) && <small className="err-line">{tx('Dit e-mailadres klopt niet.')}</small>}</label>
            <label className="field"><span>{tx('Gsm klant (voor de startdatum)')}</span>
              <div className="phone-row">
                <select className="input" aria-label={tx('Landcode')} value={dial} onChange={(e) => setDial(e.target.value)}>{DIAL_CODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <input className={'input' + (tried && !phoneFull(gsm, dial) ? ' bad' : '')} type="tel" inputMode="tel" autoComplete="tel-national" value={gsm} onChange={(e) => setGsm(e.target.value)} placeholder={dial === '+31' ? '6 12345678' : '470 12 34 56'} />
              </div>
              {tried && !phoneFull(gsm, dial) && <small className="err-line">{tx('Dit gsm-nummer klopt niet.')}</small>}</label>
            <label className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--accent)' }} />
              <span>{T('Ik ga akkoord met deze offerte en de algemene voorwaarden, en met een voorschot van {p}% ({b}).', { p: account.deposit, b: euro(t.deposit) })}</span>
            </label>
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setSigning(false)}>{T('Annuleren')}</button>
              <button className="btn primary" disabled={!sig || !agree} onClick={sign}>{T('Ondertekenen')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Standaard bestelmail; de vakman past dit sjabloon aan bij Leveranciers. */
export const ORDER_TEMPLATE = () => [
  tx('Beste {leverancier},'), '', tx('Graag bestel ik het volgende voor offerte {offerte}:'), '', '{producten}', '',
  tx('Leveradres: {leveradres}'), tx('Klant: {klant}'), tx('Gewenste levering: {startdatum}'), '',
  tx('Graag een bevestiging met de levertermijn.'), '', tx('Met vriendelijke groeten,'), '{handtekening}',
].join('\n');

/** Bestelling per leverancier als e-mail, klaar in het mailprogramma, met het adres van de leverancier in "Aan". */
export function orders(account: Account, customer: Customer, lines: QuoteLine[]) {
  const mat = lines.filter((l) => (l.purchase ?? 0) > 0);
  const bySupplier = new Map<string, QuoteLine[]>();
  for (const l of mat) {
    // product zonder gekoppelde prijslijst: naar de vaste leverancier
    const k = l.supplierId && account.suppliers?.some((x) => x.id === l.supplierId && x.email) ? l.supplierId : '';
    bySupplier.set(k, [...(bySupplier.get(k) ?? []), l]);
  }
  return [...bySupplier.entries()].map(([sid, ls]) => {
    const s = account.suppliers?.find((x) => x.id === sid);
    const name = s?.name ?? account.orderName ?? '';
    const to = s?.email || account.orderEmail || '';
    const sign = [...new Set([account.name, account.company].filter(Boolean))].concat(account.phone ? [account.phone] : []).join('\n');
    const vars: Record<string, string> = {
      leverancier: name, offerte: customer.quote!.nr, klant: customer.name, bedrijf: account.company, naam: account.name, telefoon: account.phone ?? '',
      leveradres: `${customer.address}, ${customer.postcode} ${customer.city}`,
      startdatum: customer.job ? new Date(customer.job.start).toLocaleDateString(LOCALE.nl, { day: 'numeric', month: 'long', year: 'numeric' }) : tx('volgt nog'),
      producten: ls.map(prodLine).join('\n'),
      handtekening: sign,
    };
    const fill = (t: string) => t.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/^(Beste) ,/m, '$1,');
    const subject = tx('Bestelling {company} – werf {address}, {city} (offerte {nr})', { company: account.company, address: customer.address, city: customer.city, nr: customer.quote!.nr });
    const body = fill(account.orderTemplate?.trim() || ORDER_TEMPLATE());
    return { key: sid || 'vast', name: name || undefined, to, count: ls.length, href: `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
  });
}

const prodLine = (l: QuoteLine) => `- ${l.unit === 'stuk' ? l.qty : l.qty.toFixed(2).replace('.', ',')} ${l.unit}  ${l.label}${l.articleCode ? tx('  (art. {articleCode})', { articleCode: l.articleCode }) : ''}`;

/** Aanpassingen van de klant die getekend zijn (de nieuwe keuzes gelden). */
export const signedChanges = (c: Customer) => {
  const ok = new Set(signedExtras(c).map((e) => e.id));
  return (c.changes ?? []).filter((ch) => ch.extraId && ok.has(ch.extraId));
};

/**
 * Aangepaste bestelling na een getekende aanpassing van de klant: per leverancier wat vervalt en wat in de plaats komt,
 * als e-mail klaar in het mailprogramma.
 */
export function changeOrders(account: Account, customer: Customer, ch: Change) {
  const groups = Object.keys(ch.wishes);
  const inG = (id: string) => groups.some((g) => id === g || id.startsWith(g + '-'));
  const mat = (ls: QuoteLine[]) => ls.filter((l) => inG(l.id) && ((l.purchase ?? 0) > 0 || l.material > 0));
  // eerste aanpassing aan deze onderdelen: wat in de getekende offerte stond; anders de keuzes van vlak ervoor
  const earlier = signedChanges(customer).filter((x) => x.at < ch.at && Object.keys(x.wishes).some((g) => groups.includes(g)));
  const fromQuote = earlier.length ? [] : mat(customer.quote?.lines ?? []);
  const oldL = fromQuote.length ? fromQuote : mat(buildLines(account, { ...customer, wishes: { ...(customer.wishes ?? {}), ...(ch.before ?? {}) } }));
  const newL = mat(buildLines(account, { ...customer, wishes: { ...(customer.wishes ?? {}), ...ch.wishes } }));
  const key = (l: QuoteLine) => (l.supplierId && account.suppliers?.some((x) => x.id === l.supplierId && x.email) ? l.supplierId : '');
  const same = (a: QuoteLine, b: QuoteLine) => a.id === b.id && a.label === b.label && Math.abs(a.qty - b.qty) < 0.005;
  const gone = oldL.filter((l) => !newL.some((n) => same(l, n)));
  const added = newL.filter((l) => !oldL.some((o) => same(l, o)));
  const sids = [...new Set([...gone, ...added].map(key))];
  const sign = [...new Set([account.name, account.company].filter(Boolean))].concat(account.phone ? [account.phone] : []).join('\n');
  return sids.map((sid) => {
    const s = account.suppliers?.find((x) => x.id === sid);
    const name = s?.name ?? account.orderName ?? '';
    const to = s?.email || account.orderEmail || '';
    const g = gone.filter((l) => key(l) === sid), a = added.filter((l) => key(l) === sid);
    const nr = customer.quote?.nr ?? '';
    const subject = tx('Aangepaste bestelling {company} – werf {address}, {city} (offerte {nr})', { company: account.company, address: customer.address, city: customer.city, nr });
    const body = [name ? tx('Beste {leverancier},', { leverancier: name }) : tx('Beste,'), '',
      tx('Onze klant heeft de werken aan {a} aangepast. Graag passen we de bestelling voor offerte {nr} aan.', { a: `${customer.address}, ${customer.postcode} ${customer.city}`, nr }), '',
      ...(g.length ? [tx('Vervalt:'), ...g.map(prodLine), ''] : []),
      ...(a.length ? [g.length ? tx('In de plaats:') : tx('Erbij:'), ...a.map(prodLine), ''] : []),
      tx('Graag een bevestiging met de levertermijn.'), '', tx('Met vriendelijke groeten,'), sign].join('\n');
    return { key: sid || 'vast', name: name || undefined, to, count: g.length + a.length, href: `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
  });
}
