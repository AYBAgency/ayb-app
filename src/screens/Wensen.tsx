import { Link, useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store';
import { CATALOG, BASIS_UNIT } from '../data/catalog';
import { quantities, defaultVat, nextQuoteNr } from '../lib/quote';
import { fmtM } from '../lib/survey';
import { Viewer3D } from '../components/Viewer3D';
import { MicButton } from '../components/MicButton';

/** Aan tafel met de klant: stijl, kleur en details kiezen. Nog geen prijs. */
export function Wensen() {
  const { id } = useParams();
  const nav = useNavigate();
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const customer = customers.find((c) => c.id === id);
  const update = useStore((s) => s.updateCustomer);
  if (!customer) return <div className="empty">Klant niet gevonden. <Link to="/klanten">Terug</Link></div>;

  const q = quantities(customer.survey);
  const groups = CATALOG[account.trade];
  const wishes = customer.wishes ?? {};
  const relevant = groups.filter((g) => q[g.basis] > 0);
  const chosen = relevant.filter((g) => wishes[g.id]).length;
  const signed = !!customer.quote?.signedAt;

  const pick = (g: string, o: string) => { if (!signed) update(customer.id, { wishes: { ...wishes, [g]: o } }); };
  const done = () => {
    if (!customer.quote) update(customer.id, { quote: { nr: nextQuoteNr(customers), lines: [], vat: defaultVat(customer), createdAt: Date.now() }, status: 'offerte' });
    nav(`/klant/${customer.id}/offerte`);
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">Wensen van de klant · {customer.name}</div>
          <h1>Wat wil de klant?</h1>
          <span className="muted">Kies samen met de klant. De prijs komt pas als alles nagekeken is.</span>
        </div>
        <Link className="btn small" to={`/klant/${customer.id}/meten`}>Terug naar meten</Link>
      </div>

      {relevant.length === 0 && (
        <div className="empty">Er is nog niets gemeten. <Link to={`/klant/${customer.id}/meten`}>Eerst meten</Link></div>
      )}

      {relevant.length > 0 && (
        <section className="wish">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div><div className="eyebrow">3D-maquette</div><h2>Zo wordt het</h2></div>
            <span className="tag">past zich aan bij elke keuze</span>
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
              <div><div className="eyebrow">{g.title}</div><h2>{g.question}</h2></div>
              <span className="tag">{BASIS_UNIT[g.basis] === 'stuk' ? `${qty} stuks` : `${fmtM(qty)} ${BASIS_UNIT[g.basis]}`} gemeten</span>
            </div>
            <div className="wish-opts">
              {g.options.map((o) => (
                <button key={o.id} className={'choice' + (wishes[g.id] === o.id ? ' on' : '')} onClick={() => pick(g.id, o.id)} disabled={signed}>
                  {o.swatch && <span className="swatch" style={{ background: o.swatch }} />}
                  <b>{o.label}</b>
                  {o.sub && <span className="muted" style={{ fontSize: 13 }}>{o.sub}</span>}
                </button>
              ))}
            </div>
          </section>
        );
      })}

      {relevant.length > 0 && (
        <section className="wish note-box">
          <div><div className="eyebrow">In eigen woorden</div><h2>Andere wensen of afspraken</h2></div>
          <textarea className="input" style={{ minHeight: 90 }} value={customer.note ?? ''} disabled={signed}
            onChange={(e) => update(customer.id, { note: e.target.value })}
            placeholder="Bv. klant wil de oude dakgoot behouden, steiger aan de achterkant, werken na de zomervakantie" />
          {!signed && <MicButton label="Inspreken" onText={(t) => {
            const cur = useStore.getState().customers.find((c) => c.id === customer.id)?.note?.trim() ?? '';
            const add = t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
            update(customer.id, { note: cur ? `${cur} ${add}` : add });
          }} />}
          <span className="muted" style={{ fontSize: 13 }}>Komt op de offerte onder "Afspraken".</span>
        </section>
      )}

      {relevant.length > 0 && (
        <div className="sticky-bar">
          <span>{chosen} van {relevant.length} gekozen</span>
          <button className="btn primary" disabled={chosen < relevant.length} onClick={done}>
            {signed ? 'Getekende offerte bekijken' : 'Alles nagekeken: maak de offerte'}
          </button>
        </div>
      )}
    </>
  );
}
