import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store';
import { CATALOG, BASIS_UNIT } from '../data/catalog';
import { quantities, defaultVat, nextQuoteNr } from '../lib/quote';
import { fmtM } from '../lib/survey';
import { Viewer3D } from '../components/Viewer3D';
import { MicButton } from '../components/MicButton';
import { t as tx, uiLang } from '../lib/ui';
import { term } from '../lib/i18n';

/** Keuzes uit de catalogus in de taal van de app. */
const W = (s: string) => { const x = term(uiLang(), s); return x !== s ? x : tx(s); };

/** Aan tafel met de klant: stijl, kleur en details kiezen. Nog geen prijs. */
export function Wensen() {
  const { id } = useParams();
  const nav = useNavigate();
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const customer = customers.find((c) => c.id === id);
  const update = useStore((s) => s.updateCustomer);
  if (!customer) return <div className="empty">{tx('Klant niet gevonden.')}{' '}<Link to="/klanten">{tx('Terug')}</Link></div>;

  const q = quantities(customer.survey);
  const groups = CATALOG[account.trade];
  const wishes = customer.wishes ?? {};
  const relevant = groups.filter((g) => q[g.basis] > 0);
  const chosen = relevant.filter((g) => wishes[g.id]).length;
  const signed = !!customer.quote?.signedAt;

  const pick = (g: string, o: string) => { if (!signed) update(customer.id, { wishes: { ...wishes, [g]: o } }); };
  const done = () => {
    if (!customer.quote) update(customer.id, { quote: { nr: nextQuoteNr(customers), lines: [], vat: defaultVat(customer), createdAt: Date.now() }, status: 'offerte' });
    nav(`/klant/${customer.id}/offerte${signed ? '' : '?bereken=1'}`);
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{tx('Wensen van de klant · {name}', { name: customer.name })}</div>
          <h1>{tx('Wat wil de klant?')}</h1>
          <span className="muted">{tx('Kies samen met de klant. De prijs komt pas als alles nagekeken is.')}</span>
        </div>
      </div>

      {relevant.length === 0 && (
        <div className="empty">{tx('Er is nog niets gemeten.')}{' '}<Link to={`/klant/${customer.id}/meten`}>{tx('Eerst meten')}</Link></div>
      )}

      {relevant.length > 0 && (
        <section className="wish">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div><div className="eyebrow">{tx('3D-maquette')}</div><h2>{tx('Zo wordt het')}</h2></div>
            <span className="tag">{tx('past zich aan bij elke keuze')}</span>
          </div>
          <Viewer3D account={account} customer={customer} height={340} />
        </section>
      )}

      {groups.map((g) => {
        const qty = q[g.basis];
        if (qty <= 0) return null;
        return (
          <section key={g.id} className="wish">
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div><div className="eyebrow">{W(g.title)}</div><h2>{W(g.question)}</h2></div>
              <span className="tag">{tx('{v} gemeten', { v: BASIS_UNIT[g.basis] === 'stuk' ? tx('{qty} stuks', { qty }) : `${fmtM(qty)} ${BASIS_UNIT[g.basis]}` })}</span>
            </div>
            <div className="wish-opts">
              {g.options.map((o) => (
                <button key={o.id} className={'choice' + (wishes[g.id] === o.id ? ' on' : '')} onClick={() => pick(g.id, o.id)} disabled={signed}>
                  {o.swatch && <span className="swatch" style={{ background: o.swatch }} />}
                  <b>{W(o.label)}</b>
                  {o.sub && <span className="muted" style={{ fontSize: 13 }}>{W(o.sub)}</span>}
                </button>
              ))}
            </div>
          </section>
        );
      })}

      {relevant.length > 0 && (
        <section className="wish note-box">
          <div><div className="eyebrow">{tx('In eigen woorden')}</div><h2>{tx('Andere wensen of afspraken')}</h2></div>
          <textarea className="input" style={{ minHeight: 90 }} value={customer.note ?? ''} disabled={signed}
            onChange={(e) => update(customer.id, { note: e.target.value })}
            placeholder={tx('Bv. klant wil de oude dakgoot behouden, steiger aan de achterkant, werken na de zomervakantie')} />
          {!signed && <MicButton label={tx('Inspreken')} onText={(t) => {
            const cur = useStore.getState().customers.find((c) => c.id === customer.id)?.note?.trim() ?? '';
            const add = t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
            update(customer.id, { note: cur ? `${cur} ${add}` : add });
          }} />}
          <span className="muted" style={{ fontSize: 13 }}>{tx('Komt op de offerte onder "Afspraken".')}</span>
        </section>
      )}

      <div className="page-next"><Link className="btn small" to={`/klant/${customer.id}/meten`}>{tx('Terug naar meten')}</Link></div>

      {relevant.length > 0 && (
        <div className="sticky-bar">
          <span>{tx('{chosen} van {length} gekozen', { chosen, length: relevant.length })}</span>
          <button className="btn primary" disabled={chosen < relevant.length} onClick={done}>
            {signed ? tx('Getekende offerte bekijken') : tx('Alles nagekeken: maak de offerte')}
          </button>
        </div>
      )}
    </>
  );
}
