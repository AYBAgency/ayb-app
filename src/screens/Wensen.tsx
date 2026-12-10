import { useEffect, useState } from 'react';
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
  // één keuze tegelijk open (undefined = vanzelf de eerste die nog gekozen moet worden)
  const [openSel, setOpen] = useState<string | null | undefined>(undefined);
  // de keuze die net openging in beeld brengen (niet bij het openen van de pagina: die begint bovenaan)
  useEffect(() => {
    if (openSel) document.getElementById(`w-${openSel}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [openSel]);
  if (!customer) return <div className="empty">{tx('Klant niet gevonden.')}{' '}<Link to="/klanten">{tx('Terug')}</Link></div>;

  const q = quantities(customer.survey);
  const groups = CATALOG[account.trade];
  const wishes = customer.wishes ?? {};
  const relevant = groups.filter((g) => q[g.basis] > 0);
  const required = relevant.filter((g) => !g.optional);
  const chosen = required.filter((g) => wishes[g.id]).length;
  const signed = !!customer.quote?.signedAt;
  const firstOpen = required.find((g) => !wishes[g.id])?.id ?? null;
  const open = openSel === undefined ? (signed ? null : firstOpen) : openSel;

  const pick = (g: string, o: string) => {
    if (signed) return;
    const next = { ...wishes, [g]: o };
    update(customer.id, { wishes: next });
    // na een keuze: dicht, en meteen door naar de volgende die nog open staat
    setOpen(required.find((x) => !next[x.id] && x.id !== g)?.id ?? null);
  };
  const sections = [...new Set(relevant.map((g) => g.section))];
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

      {sections.map((sec) => (
        <section key={sec} className="wish wish-sec">
          <div className="eyebrow">{W(sec)}</div>
          <div className="wish-list">
            {relevant.filter((g) => g.section === sec).map((g) => {
              const qty = q[g.basis];
              const cur = g.options.find((o) => o.id === wishes[g.id]);
              const isOpen = open === g.id;
              const amount = g.basis === 'post' ? '' : BASIS_UNIT[g.basis] === 'stuk' ? tx('{qty} stuks', { qty }) : `${fmtM(qty)} ${BASIS_UNIT[g.basis]}`;
              return (
                <div key={g.id} id={`w-${g.id}`} className={'wish-row' + (isOpen ? ' open' : '') + (cur ? ' done' : '')}>
                  <button className="wish-head" onClick={() => setOpen(isOpen ? null : g.id)} aria-expanded={isOpen}>
                    <span className="wish-title">
                      <b>{W(g.title)}</b>
                      {amount && <small>{amount}</small>}
                    </span>
                    <span className="wish-cur">
                      {cur?.swatch && <span className="swatch" style={{ background: cur.swatch }} />}
                      {cur ? <span>{W(cur.label)}{cur.sub ? <small> · {W(cur.sub)}</small> : null}</span>
                        : <span className="muted">{g.optional ? tx('Optioneel') : tx('Kiezen')}</span>}
                    </span>
                    <svg className="wish-chev" viewBox="0 0 24 24" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                  {isOpen && (
                    <div className="wish-body">
                      <div className="wish-q">{W(g.question)}</div>
                      <div className="wish-opts">
                        {g.options.map((o) => (
                          <button key={o.id} className={'choice' + (wishes[g.id] === o.id ? ' on' : '')} onClick={() => pick(g.id, o.id)} disabled={signed}>
                            {o.swatch && <span className="swatch" style={{ background: o.swatch }} />}
                            <b>{W(o.label)}</b>
                            {o.sub && <span className="muted" style={{ fontSize: 13 }}>{W(o.sub)}</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {relevant.length > 0 && (
        <section className="wish note-box">
          <div><div className="eyebrow">{tx('In eigen woorden')}</div><h2>{tx('Andere wensen of afspraken')}</h2></div>
          <div className="mic-field">
          <textarea className="input" style={{ minHeight: 90 }} value={customer.note ?? ''} disabled={signed}
            onChange={(e) => update(customer.id, { note: e.target.value })}
            placeholder={tx('Bv. klant wil de oude dakgoot behouden, steiger aan de achterkant, werken na de zomervakantie')} />
          {!signed && <MicButton icon label={tx('Inspreken')} onText={(t) => {
            const cur = useStore.getState().customers.find((c) => c.id === customer.id)?.note?.trim() ?? '';
            const add = t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? '' : '.');
            update(customer.id, { note: cur ? `${cur} ${add}` : add });
          }} />}
          </div>
          <span className="muted" style={{ fontSize: 13 }}>{tx('Komt op de offerte onder "Afspraken".')}</span>
        </section>
      )}

      <div className="page-next"><Link className="btn small" to={`/klant/${customer.id}/meten`}>{tx('Terug naar meten')}</Link></div>

      {relevant.length > 0 && (
        <div className="sticky-bar">
          <span>{tx('{chosen} van {length} gekozen', { chosen, length: required.length })}</span>
          <button className="btn primary" disabled={chosen < required.length} onClick={done}>
            {signed ? tx('Getekende offerte bekijken') : tx('Alles nagekeken: maak de offerte')}
          </button>
        </div>
      )}
    </>
  );
}
