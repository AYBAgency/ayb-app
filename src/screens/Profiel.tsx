import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useStore, euro, type Customer } from '../store';
import { buildLines, totals } from '../lib/quote';
import { RoofFacesCard } from '../components/RoofSketch';
import { ClientLink } from '../components/ClientLink';
import { QuoteExtras, premieMail } from '../components/QuoteExtras';
import { finalInvoice, invoiceMail, KIND_LABEL } from '../lib/invoice';
import { orders } from './Offerte';
import { fmtM } from '../lib/survey';
import { LANGS, type Lang } from '../lib/i18n';
import { t as tx, uiLocale } from '../lib/ui';

type Map = 'gegevens' | 'meting' | 'offerte' | 'leverancier' | 'premies' | 'financiering';

/** Klantprofiel: alles van één klant in mappen. Na het tekenen ligt de meting vast. */
export function Profiel() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const customer = customers.find((c) => c.id === id);
  const update = useStore((s) => s.updateCustomer);
  const [params, setParams] = useSearchParams();
  if (!customer) return <div className="empty">{tx('Klant niet gevonden.')}{' '}<Link to="/klanten">{tx('Terug naar klanten')}</Link></div>;

  const signed = !!customer.quote?.signedAt;
  const lines = customer.quote ? (signed ? customer.quote.lines : buildLines(account, customer)) : [];
  const tt = customer.quote ? totals(lines, customer.quote.vat, account.deposit) : null;
  const map = (params.get('map') as Map) || 'gegevens';
  const open = (m: Map) => setParams({ map: m }, { replace: true });
  const roof = customer.survey?.roof ?? [];
  const area = roof.reduce((a, f) => a + f.width * f.length, 0);
  const invs = customer.invoices ?? [];
  const ords = signed ? orders(account, customer, lines) : [];

  const MAPS: { id: Map; label: string; sub: string; icon: string }[] = [
    { id: 'gegevens', label: tx('Gegevens'), sub: customer.phone || customer.email || tx('Vul aan'), icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0' },
    { id: 'meting', label: tx('Meting'), sub: roof.length ? tx('{n} dakvlakken · {a} m²', { n: roof.length, a: fmtM(area) }) : customer.survey?.rooms.length ? tx('{n} ruimtes', { n: customer.survey.rooms.length }) : tx('Nog niet gemeten'), icon: 'M3 17 17 3l4 4L7 21H3v-4Zm11-11 4 4' },
    { id: 'offerte', label: tx('Offerte'), sub: customer.quote ? `${customer.quote.nr} · ${signed ? tx('getekend') : tx('open')}` : tx('Nog geen'), icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6' },
    { id: 'leverancier', label: tx('Leverancier'), sub: signed ? tx('{n} bestelling(en)', { n: ords.length }) : tx('Na het tekenen'), icon: 'M3 7h11v10H3zM14 10h4l3 3v4h-7M7 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1' },
    { id: 'premies', label: tx('Premies'), sub: tx('Berekening en aanvraag'), icon: 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6' },
    { id: 'financiering', label: tx('Financiering'), sub: invs.length ? tx('{n} factuur/facturen', { n: invs.length }) : tx('Facturen en lening'), icon: 'M3 6h18v12H3zM3 10h18M7 15h3' },
  ];

  return (
    <>
      <div className="profile-head">
        <div className="profile-avatar">{initials(customer.name)}</div>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{tx('Klantprofiel')}</div>
          <h1>{customer.name}</h1>
          <span className="muted">{customer.address}, {customer.postcode} {customer.city}</span>
        </div>
        <span className={`tag st-${signed ? 'getekend' : customer.quote ? 'open' : 'concept'}`}>{signed ? tx('Getekend') : customer.quote ? tx('Offerte') : tx('Concept')}</span>
      </div>

      <div className="folders" role="tablist">
        {MAPS.map((m) => (
          <button key={m.id} role="tab" aria-selected={map === m.id} className={'folder' + (map === m.id ? ' on' : '')} onClick={() => open(m.id)}>
            <svg viewBox="0 0 24 24" aria-hidden><path d={m.icon} /></svg>
            <b>{m.label}</b><small>{m.sub}</small>
          </button>))}
      </div>

      <div className="folder-body">
        {map === 'gegevens' && <Gegevens c={customer} save={(p) => update(customer.id, p)} />}

        {map === 'meting' && (
          <div className="card" style={{ display: 'grid', gap: 14 }}>
            {roof.length > 0 ? <RoofFacesCard customer={customer} title={tx('Dakvlakken')} /> : <p className="muted" style={{ margin: 0 }}>{customer.survey?.rooms.length ? tx('{n} ruimtes gemeten.', { n: customer.survey.rooms.length }) : tx('Nog niets gemeten.')}</p>}
            {signed
              ? <p className="muted" style={{ margin: 0 }}>{tx('De offerte is getekend: de meting ligt vast en kan niet meer veranderen. Extra werk gaat via Meerwerk.')}</p>
              : <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <Link className="btn primary" to={`/klant/${customer.id}/meten`}>{roof.length || customer.survey?.rooms.length ? tx('Meting aanpassen') : tx('Beginnen met meten')}</Link>
                <Link className="btn small" to={`/klant/${customer.id}`}>{tx('Luchtfoto')}</Link>
              </div>}
          </div>)}

        {map === 'offerte' && (
          <div className="card" style={{ display: 'grid', gap: 12 }}>
            {customer.quote && tt ? <>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div><b>{tx('Offerte {nr}', { nr: customer.quote.nr })}</b><div className="muted">{euro(tt.incl)} {tx('incl. btw')}</div></div>
                {signed && <span className="tag st-getekend">{tx('Getekend op {v}', { v: new Date(customer.quote.signedAt!).toLocaleDateString(uiLocale(), { dateStyle: 'long' }) })}</span>}
              </div>
              <Link className="btn primary" to={`/klant/${customer.id}/offerte`}>{tx('Offerte openen')}</Link>
              {!signed && <><div className="lbl" style={{ margin: 0 }}>{tx('Laten tekenen op de telefoon van de klant')}</div><ClientLink account={account} c={customer} /></>}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {!signed && <Link className="btn small" to={`/klant/${customer.id}/wensen`}>{tx('Wensen aanpassen')}</Link>}
                {signed && <Link className="btn small" to={`/meerwerk?klant=${customer.id}`}>{tx('Meerwerk{v}', { v: (customer.extras ?? []).length ? ` (${customer.extras!.length})` : '' })}</Link>}
                <Link className="btn small" to={`/portaal/${customer.id}`}>{tx('Klantenpagina')}</Link>
              </div>
            </> : <>
              <p className="muted" style={{ margin: 0 }}>{tx('Nog geen offerte. Meet eerst, kies dan samen met de klant.')}</p>
              <Link className="btn primary" to={customer.survey ? `/klant/${customer.id}/wensen` : `/klant/${customer.id}/meten`}>{customer.survey ? tx('Wensen van de klant') : tx('Beginnen met meten')}</Link>
            </>}
          </div>)}

        {map === 'leverancier' && (
          <div className="card" style={{ display: 'grid', gap: 10 }}>
            {signed ? (ords.length ? ords.map((o) => (
              <a key={o.key} className="btn" href={o.href}>{tx('Mail bestelling{v} ({count})', { v: o.name ? tx(' aan {name}', { name: o.name }) : '', count: o.count })}</a>))
              : <p className="muted" style={{ margin: 0 }}>{tx('Geen materiaal om te bestellen.')}</p>)
              : <p className="muted" style={{ margin: 0 }}>{tx('De bestelling bij de leverancier staat hier klaar zodra de klant getekend heeft.')}</p>}
            {signed && <span className="muted" style={{ fontSize: 13 }}>{tx('De mail opent in uw eigen mailprogramma, klaar om te versturen.')}</span>}
          </div>)}

        {map === 'premies' && (lines.length && tt ? <>
          <QuoteExtras account={account} customer={customer} lines={lines} incl={tt.incl} part="premie" />
          {(() => { const pm = premieMail(account, customer, lines, tt.incl); return pm ? <a className="btn primary" href={pm}>{tx('Premies mailen naar de klant')}</a> : null; })()}
        </> : <div className="card muted">{tx('Premies verschijnen zodra er een offerte is.')}</div>)}

        {map === 'financiering' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="card" style={{ display: 'grid', gap: 8 }}>
              <div className="lbl" style={{ margin: 0 }}>{tx('Facturen')}</div>
              {invs.map((i) => <Link key={i.nr} className="btn small" to={`/factuur/${customer.id}/${i.nr}`}>{KIND_LABEL[i.kind]} {i.nr} · {euro(i.incl)}</Link>)}
              {!invs.length && <p className="muted" style={{ margin: 0 }}>{signed ? tx('Nog geen facturen.') : tx('De voorschotfactuur komt er vanzelf bij als de klant tekent.')}</p>}
              {invs[0] && !account.books && customer.email && <a className="btn small" href={invoiceMail(account, customer, invs[0])}>{tx('Voorschotfactuur mailen')}</a>}
              {invs[0] && account.books && <span className="muted" style={{ fontSize: 13 }}>{tx('Facturen gaan via {name}', { name: account.books.name })}</span>}
              {signed && !invs.some((i) => i.kind === 'eind') && (
                <button className="btn primary" onClick={() => update(customer.id, { invoices: [...invs, finalInvoice(account, customers, customer)] })}>{tx('Werf is af: eindfactuur maken')}</button>)}
            </div>
            {lines.length > 0 && tt && <QuoteExtras account={account} customer={customer} lines={lines} incl={tt.incl} part="financiering" />}
          </div>)}
      </div>
    </>
  );
}

function initials(n: string) { return n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'; }

function Gegevens({ c, save }: { c: Customer; save: (p: Partial<Customer>) => void }) {
  const [f, setF] = useState({ name: c.name, phone: c.phone ?? '', email: c.email ?? '', address: c.address, postcode: c.postcode, city: c.city });
  const [ok, setOk] = useState(false);
  const nav = useNavigate();
  const moved = f.address !== c.address || f.postcode !== c.postcode || f.city !== c.city;
  const changed = moved || f.name !== c.name || f.phone !== (c.phone ?? '') || f.email !== (c.email ?? '');
  const signed = !!c.quote?.signedAt;
  const store = () => {
    save({ name: f.name.trim() || c.name, phone: f.phone.trim(), email: f.email.trim(), ...(moved && !signed ? { address: f.address.trim(), postcode: f.postcode.trim(), city: f.city.trim(), lat: undefined, lon: undefined } : {}) });
    setOk(true); setTimeout(() => setOk(false), 1600);
    if (moved && !signed) nav(`/klant/${c.id}`); // nieuw adres: luchtfoto opnieuw zoeken
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="card profile-form">
      <label><span>{tx('Naam')}</span><input className="input" value={f.name} onChange={set('name')} autoComplete="name" /></label>
      <div className="grid2">
        <label><span>{tx('Telefoon')}</span><input className="input" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></label>
        <label><span>{tx('E-mail')}</span><input className="input" type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
      </div>
      <label><span>{tx('Straat en nummer')}</span><input className="input" value={f.address} onChange={set('address')} disabled={signed} /></label>
      <div className="grid2">
        <label><span>{tx('Postcode')}</span><input className="input" value={f.postcode} onChange={set('postcode')} disabled={signed} /></label>
        <label><span>{tx('Gemeente')}</span><input className="input" value={f.city} onChange={set('city')} disabled={signed} /></label>
      </div>
      <label><span>{tx('Taal van de klant')}</span>
        <select className="input" value={c.lang ?? ''} onChange={(e) => save({ lang: (e.target.value || undefined) as Lang | undefined })}>
          <option value="">{tx('Zoals de app')}</option>
          {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
        </select></label>
      <button className="btn primary" disabled={!changed} onClick={store}>{ok ? tx('Bewaard') : tx('Gegevens bewaren')}</button>
    </div>
  );
}
