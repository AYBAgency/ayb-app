import { RoofFacesCard } from '../components/RoofSketch';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStore, euro, type Account, type Customer } from '../store';
import type { Ev } from '../sync/events';
import { CATALOG } from '../data/catalog';
import { quantities, totals, type QuoteLine } from '../lib/quote';
import { quoteLines } from '../lib/stats';
import { extraTotal, newId } from '../lib/werf';
import { invoiceState, ogm } from '../lib/invoice';
import { jobDays, jobEnd, midnight } from '../lib/planning';
import { dateL, LANGS, langOf, term, translator, unit, type Lang } from '../lib/i18n';
import { fmtM } from '../lib/survey';
import { SignModal } from '../components/SignModal';
import { ViewAs } from '../components/ViewAs';
import { CustomerOwnerBar } from '../components/OwnerBar';
import { AfrondingSheet } from '../components/AfrondingSheet';
import { t as tx } from '../lib/ui';

type Tab = 'status' | 'offerte' | 'aanpassen' | 'meerwerk' | 'facturen';

/** Klantenpagina: wat de klant via zijn link ziet. Geen leveranciers, geen marges. */
/** In de app van de vakman ("Bekijk als: Klant"). */
export function Portaal() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const c = useStore((s) => s.customers.find((x) => x.id === id));
  const apply = useStore((s) => s.apply);
  if (!c) return <PortaalKies />;
  return <PortaalView account={account} c={c} send={apply} preview />;
}

/** Wat de klant ziet. send() stuurt elke actie als gebeurtenis: lokaal of naar de server (klantlink). */
export function PortaalView({ account, c, send: emit, remote, preview }: { account: Account; c: Customer; send: (ev: Ev) => void; remote?: boolean; preview?: boolean }) {
  /** preview = de vakman kijkt mee in zijn app: alleen bekijken, er wordt niets verstuurd of gewijzigd. */
  const send = (ev: Ev) => { if (!preview) emit(ev); };
  const [tab, setTab] = useState<Tab>('status');
  const [sign, setSign] = useState<'offerte' | string | null>(null);

  const lang = langOf(account, c);
  const T = translator(lang);
  const signed = !!c.quote?.signedAt;
  const lines = c.quote ? (remote ? c.quote.lines : quoteLines(account, c)) : [];
  const t = c.quote ? totals(lines, c.quote.vat, account.deposit) : null;
  const extras = c.extras ?? [];
  const xl = (l: string) => (l.startsWith('Aanpassing: ') ? `${T('Aanpassing')}: ${l.slice(12).split(', ').map((x) => term(lang, x)).join(', ')}` : l);
  const todo = extras.filter((e) => !e.signedAt && !e.declinedAt);
  const tabs: [Tab, string, number?][] = [['status', T('Overzicht')], ['offerte', T('Offerte'), c.quote && !signed ? 1 : 0]];
  if (signed && !c.job?.doneAt) tabs.push(['aanpassen', T('Iets aanpassen')]);
  if (extras.length) tabs.push(['meerwerk', T('Meerwerk'), todo.length]);
  if (c.invoices?.length) tabs.push(['facturen', T('Facturen')]);

  return (
    <div className="portal">
      <header className="portal-top">
        <div className="brand">{account.company}</div>
        {!remote && <ViewAs />}
      </header>
      <main className="portal-main">
        {!remote && <CustomerOwnerBar id={c.id} />}
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div className="lbl">{T('Uw werf')} · {c.address}, {c.city}</div>
            <h1>{T('Dag')} <em>{c.name}</em></h1>
          </div>
          <select className="input" style={{ maxWidth: 160 }} disabled={preview} value={lang} onChange={(e) => send({ t: 'lang', cid: c.id, lang: e.target.value as Lang })} aria-label={tx('Taal')}>
            {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
          </select>
        </div>
        <nav className="ptabs">{tabs.map(([k, label, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}{n ? <em className="cnt">{n}</em> : null}</button>)}</nav>

        <fieldset className="pv" disabled={preview}>
        {tab === 'status' && <Status account={account} c={c} lines={lines} lang={lang} go={setTab} send={send} preview={preview} />}

        {tab === 'offerte' && c.quote && t && (
          <div className="card" style={{ display: 'grid', gap: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div><div className="lbl" style={{ margin: 0 }}>{T('Offerte')} {c.quote.nr}</div><span className="muted">{dateL(lang, c.quote.createdAt)}</span></div>
              {signed ? <span className="tag st-getekend">{T('Getekend op {d}', { d: dateL(lang, c.quote.signedAt!) })}</span>
                : <button className="btn primary" onClick={() => setSign('offerte')}>{T('Offerte tekenen')}</button>}
            </div>
            <RoofFacesCard customer={c} title={T('Uw dak: de dakvlakken')} />
            <table className="tbl"><thead><tr><th>{T('Omschrijving')}</th><th className="n">{T('Aantal')}</th><th className="n">{T('Totaal')}</th></tr></thead><tbody>
              {lines.map((l) => <tr key={l.id}><td><small className="muted">{term(lang, l.group)}</small><br />{term(lang, l.label)}</td><td className="n">{l.unit === 'forfait' ? unit(lang, 'forfait') : `${l.unit === 'stuk' ? l.qty : fmtM(l.qty)} ${unit(lang, l.unit)}`}</td><td className="n">{euro(l.qty * (l.material + l.labour))}</td></tr>)}
            </tbody></table>
            <div className="ptot">
              <div><span>{T('Totaal excl. btw')}</span><b>{euro(t.excl)}</b></div>
              <div><span>{T('Btw')} {c.quote.vat}%</span><b>{euro(t.btw)}</b></div>
              <div className="grand"><span>{T('Totaal incl. btw')}</span><b>{euro(t.incl)}</b></div>
              {account.deposit > 0 && <div><span>{T('Voorschot bij akkoord ({p}%)', { p: account.deposit })}</span><b>{euro(t.deposit)}</b></div>}
            </div>
            {signed && c.quote.signature && <div><img src={c.quote.signature} alt="" className="sig-img" /><div className="muted">{c.quote.signerName}</div></div>}
          </div>
        )}

        {tab === 'aanpassen' && <Aanpassen account={account} c={c} lang={lang} send={send} />}

        {tab === 'meerwerk' && (
          <div className="rl">{extras.map((e) => (
            <div key={e.id} className="rr rep">
              <span className={`tag ${e.signedAt ? 'st-getekend' : e.declinedAt ? 'st-concept' : 'st-open'}`}>{e.signedAt ? T('Getekend') : e.declinedAt ? T('Geweigerd') : T('Wacht op u')}</span>
              <div><b>{xl(e.label)}</b><small>{e.qty} {unit(lang, e.unit)} × {euro(e.price)} = {euro(extraTotal(e))} {T('excl. btw')}{e.note ? ` · ${e.note}` : ''}</small></div>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                {!e.signedAt && !e.declinedAt && <>
                  <button className="btn small" onClick={() => send({ t: 'decline-extra', cid: c.id, extraId: e.id })}>{T('Liever niet')}</button>
                  <button className="btn small primary" onClick={() => setSign(e.id)}>{T('Goedkeuren en tekenen')}</button></>}
              </div>
            </div>))}</div>
        )}

        {tab === 'facturen' && (
          <div className="rl">{(c.invoices ?? []).map((i) => {
            const st = invoiceState(account, i);
            return (
              <div key={i.nr} className="rr rep">
                <span className={`tag inv-${st.cls}`}>{i.paidAt ? T('Betaald') : st.cls === 'wait' ? T('Open') : T('Vervallen')}</span>
                <div><b>{i.kind === 'voorschot' ? T('Voorschotfactuur') : T('Eindfactuur')} {i.nr}</b>
                  <small>{euro(i.incl)} {T('incl. btw')} · {T('te betalen voor {d}', { d: dateL(lang, i.due) })}{!i.paidAt && account.iban ? ` · ${account.iban} · ${account.country === 'BE' ? ogm(i.nr) : i.nr}` : ''}</small></div>
                <span />
              </div>);
          })}</div>
        )}

        </fieldset>

        {!preview && <p className="muted" style={{ fontSize: 12, margin: 0 }}>{T('Vragen? Bel {n} op {p} of mail naar {e}.', { n: account.name, p: account.phone || '–', e: account.email || '–' })}</p>}
      </main>

      {!preview && sign === 'offerte' && c.quote && t && (
        <SignModal lang={lang} eyebrow={`${T('Offerte')} ${c.quote.nr} · ${euro(t.incl)} ${T('incl. btw')}`} title={T('Handtekening voor akkoord')} defaultName={c.name}
          agreeText={T('Ik ga akkoord met deze offerte en de algemene voorwaarden, en met een voorschot van {p}% ({b}).', { p: account.deposit, b: euro(t.deposit) })}
          onClose={() => setSign(null)} onSign={(n, s) => { send({ t: 'sign-quote', cid: c.id, name: n, sig: s }); setSign(null); }} />
      )}
      {!preview && sign && sign !== 'offerte' && (() => { const e = extras.find((x) => x.id === sign)!; return (
        <SignModal lang={lang} eyebrow={T('Meerwerk')} title={xl(e.label)} defaultName={c.quote?.signerName ?? c.name}
          agreeText={T('Ik ga akkoord met dit meerwerk van {b} excl. btw. Het komt op de eindfactuur.', { b: euro(extraTotal(e)) })}
          onClose={() => setSign(null)} onSign={(n, s) => { send({ t: 'sign-extra', cid: c.id, extraId: e.id, name: n, sig: s }); setSign(null); }} />); })()}
    </div>
  );
}

function Status({ account, c, lines, lang, go, send, preview }: { account: Account; c: Customer; lines: QuoteLine[]; lang: Lang; preview?: boolean; go: (t: Tab) => void; send: (ev: Ev) => void }) {
  const T = translator(lang);
  const j = c.job, today = midnight(Date.now());
  const dep = c.invoices?.find((i) => i.kind === 'voorschot'), fin = c.invoices?.find((i) => i.kind === 'eind');
  const steps: { done: boolean; now?: boolean; t: string; s?: string; act?: () => void; actL?: string }[] = [
    { done: !!c.quote?.signedAt, now: !!c.quote && !c.quote.signedAt, t: c.quote?.signedAt ? T('Offerte getekend') : T('Offerte klaar om te tekenen'), s: c.quote?.signedAt ? dateL(lang, c.quote.signedAt) : undefined, act: c.quote && !c.quote.signedAt ? () => go('offerte') : undefined, actL: T('Bekijken en tekenen') },
    ...(dep ? [{ done: !!dep.paidAt, now: !dep.paidAt, t: T('Voorschotfactuur'), s: dep.paidAt ? T('Betaald') : T('te betalen voor {d}', { d: dateL(lang, dep.due) }) }] : []),
    { done: !!j && j.start <= today, now: !!j && j.start > today, t: j ? T('Start van de werken: {d}', { d: dateL(lang, j.start) }) : T('Startdatum volgt'), s: j ? T('{n} werkdagen, klaar rond {d}', { n: j.days, d: dateL(lang, jobEnd(j)) }) : c.quote?.signedAt ? T('U krijgt een sms met de startdatum.') : undefined },
    { done: !!j?.doneAt, now: !!j && !j.doneAt && jobDays(j).includes(today), t: j && !j.doneAt && jobDays(j).includes(today) ? T('Werken bezig') : T('Werken klaar'), s: j?.doneAt ? dateL(lang, j.doneAt) : undefined },
    { done: !!fin?.paidAt, now: !!fin && !fin.paidAt, t: T('Eindfactuur'), s: fin ? (fin.paidAt ? T('Betaald') : T('te betalen voor {d}', { d: dateL(lang, fin.due) })) : undefined },
  ];
  const n = c.notify ?? 'belangrijk';
  return (
    <>
      <ol className="ptl">{steps.map((s, i) => (
        <li key={i} className={s.done ? 'done' : s.now ? 'now' : ''}><i /><div><b>{s.t}</b>{s.s && <small>{s.s}</small>}{s.act && <button className="btn small primary" style={{ marginTop: 6 }} onClick={s.act}>{s.actL}</button>}</div></li>))}</ol>
      {fin?.paidAt && <AfrondingSheet account={account} c={c} lines={lines} lang={lang} />}
      <div className="card" style={{ display: 'grid', gap: 10 }}>
        <div className="lbl" style={{ margin: 0 }}>{T('Hoe houden we u op de hoogte?')}</div>
        <div className="seg" style={{ justifySelf: 'start', flexWrap: 'wrap' }}>
          {([['alles', T('Alles')], ['belangrijk', T('Alleen het belangrijke')], ['sms', T('Liever sms')]] as const).map(([k, l]) => <button key={k} className={n === k ? 'on' : ''} onClick={() => send({ t: 'notify', cid: c.id, notify: k })}>{l}</button>)}
        </div>
        <span className="muted" style={{ fontSize: 13 }}>{T('Belangrijk is: de offerte, de startdatum, het einde van de werken, de eindfactuur en het onderhoud na een jaar.')}</span>
      </div>
      {!preview && <div className="card row" style={{ gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div><b>{account.company}</b><div className="muted">{account.name}</div></div>
        <div className="row" style={{ gap: 8 }}>
          {account.phone && <a className="btn small" href={`tel:${account.phone}`}>{T('Bellen')}</a>}
          {account.email && <a className="btn small" href={`mailto:${account.email}`}>{T('Mailen')}</a>}
        </div>
      </div>}
    </>
  );
}

function Aanpassen({ account, c, lang, send: emit }: { account: Account; c: Customer; lang: Lang; send: (ev: Ev) => void }) {
  const T = translator(lang);
  const q = quantities(c.survey);
  const groups = CATALOG[account.trade].filter((g) => q[g.basis] > 0);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const changed = Object.fromEntries(Object.entries(pick).filter(([g, o]) => c.wishes?.[g] !== o));
  const send = () => { emit({ t: 'change', cid: c.id, change: { id: newId(), at: Date.now(), wishes: changed, note: note.trim() } }); setPick({}); setNote(''); setSent(true); };
  const past = [...(c.changes ?? [])].reverse();
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <p className="muted" style={{ margin: 0 }}>{T('Wilt u toch iets anders? Kies hieronder. {c} bekijkt het en stuurt u een voorstel met de prijs. Uw offerte blijft gewoon geldig.', { c: account.company })}</p>
      {groups.map((g) => (
        <div key={g.id} className="card" style={{ display: 'grid', gap: 8 }}>
          <div className="lbl" style={{ margin: 0 }}>{term(lang, g.title)}</div>
          <div className="wish-opts">{g.options.map((o) => {
            const cur = (pick[g.id] ?? c.wishes?.[g.id]) === o.id;
            return <button key={o.id} className={'choice' + (cur ? ' on' : '')} onClick={() => setPick({ ...pick, [g.id]: o.id })}>
              {o.swatch && <span className="swatch" style={{ background: o.swatch }} />}<b>{term(lang, o.label)}</b>{o.sub && <span className="muted" style={{ fontSize: 13 }}>{term(lang, o.sub)}</span>}
              {c.wishes?.[g.id] === o.id && <small className="muted">{T('nu gekozen')}</small>}</button>;
          })}</div>
        </div>))}
      <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={T('Iets anders? Schrijf het hier.')} />
      <button className="btn primary" style={{ justifySelf: 'start' }} disabled={!Object.keys(changed).length && !note.trim()} onClick={send}>{T('Aanvraag versturen')}</button>
      {sent && <div className="toast">{T('Verstuurd. U krijgt snel een voorstel.')}</div>}
      {past.length > 0 && <div className="rl">{past.map((ch) => (
        <div key={ch.id} className="rr rep">
          <span className={`tag ${ch.declinedAt ? 'st-concept' : ch.extraId ? 'st-getekend' : 'st-open'}`}>{ch.declinedAt ? T('Niet mogelijk') : ch.extraId ? T('Voorstel klaar') : T('In behandeling')}</span>
          <div>{Object.entries(ch.wishes).map(([g, o]) => { const gr = CATALOG[account.trade].find((x) => x.id === g); const op = gr?.options.find((x) => x.id === o); return <div key={g}>{term(lang, gr?.title ?? g)}: <b>{term(lang, op ? op.label + (op.sub ? ' · ' + op.sub : '') : o)}</b></div>; })}
            {ch.note && <small>“{ch.note}”</small>}<small>{dateL(lang, ch.at)}{ch.declinedAt ? ` · ${T('{c} belt u hierover.', { c: account.company })}` : ch.extraId ? ` · ${T('zie Meerwerk om te tekenen')}` : ''}</small></div>
          <span />
        </div>))}</div>}
    </div>
  );
}

/** Voor de vakman: kies welke klantenpagina u wil bekijken. */
function PortaalKies() {
  const all = useStore((s) => s.customers);
  const customers = all;
  return (
    <div className="portal">
      <header className="portal-top"><div className="brand">A Y B <small>{tx('Klant')}</small></div><ViewAs /></header>
      <main className="portal-main">
        <h1>{tx('Bekijk als')}{' '}<em>{tx('klant')}</em></h1>
        <p className="muted" style={{ margin: 0 }}>{tx('Elke klant krijgt een eigen link naar deze pagina, zonder app te downloaden. Kies een klant om te zien wat hij ziet.')}</p>
        {customers.length === 0 ? <div className="empty">{tx('Nog geen klanten.')}</div>
          : <div className="rl">{customers.map((c) => <Link key={c.id} to={`/portaal/${c.id}`} className="rr rep"><span className="tag">{c.quote?.signedAt ? tx('getekend') : c.quote ? tx('open') : tx('nieuw')}</span><div><b>{c.name}</b><small>{c.address}, {c.city}</small></div><span /></Link>)}</div>}
      </main>
    </div>
  );
}
