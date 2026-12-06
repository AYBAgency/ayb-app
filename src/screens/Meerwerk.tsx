import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStore, euro, euro0, type Customer } from '../store';
import { CATALOG } from '../data/catalog';
import { changeCost, extraMail, extraTotal, newId, signExtra, type Extra } from '../lib/werf';
import { SignModal } from '../components/SignModal';
import { fmtDate } from '../lib/stats';
import { t } from '../lib/ui';

const UNITS = ['stuk', 'm²', 'm', 'uur', 'forfait'];

export function Meerwerk() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const [params, setParams] = useSearchParams();
  const sites = customers.filter((c) => c.quote?.signedAt);
  const [sign, setSign] = useState<{ c: Customer; e: Extra } | null>(null);
  const groups = CATALOG[account.trade];
  const optLabel = (g: string, o?: string) => { const gr = groups.find((x) => x.id === g); const op = gr?.options.find((x) => x.id === o); return op ? `${op.label}${op.sub ? ` ${op.sub.toLowerCase()}` : ''}` : '—'; };
  const grTitle = (g: string) => groups.find((x) => x.id === g)?.title ?? g;

  const all = sites.flatMap((c) => (c.extras ?? []).map((e) => ({ c, e }))).sort((a, b) => b.e.at - a.e.at);
  const waiting = all.filter((x) => !x.e.signedAt && !x.e.declinedAt);
  const signed = all.filter((x) => x.e.signedAt);
  const requests = sites.flatMap((c) => (c.changes ?? []).filter((ch) => !ch.extraId && !ch.declinedAt).map((ch) => ({ c, ch })));
  const crewExtra = sites.flatMap((c) => (c.reports ?? []).filter((r) => r.kind === 'meerwerk' && !r.doneAt).map((r) => ({ c, r })));

  const add = (c: Customer, e: Omit<Extra, 'id' | 'at'>, reportId?: string) => {
    const x: Extra = { ...e, id: newId(), at: Date.now() };
    update(c.id, { extras: [...(c.extras ?? []), x], ...(reportId ? { reports: c.reports!.map((r) => (r.id === reportId ? { ...r, doneAt: Date.now() } : r)) } : {}) });
    return x;
  };
  const preset = params.get('klant');

  return (
    <section className="panel">
      <div>
        <div className="lbl">{t('Meerwerk')}</div>
        <h1>{t('Meerwerk,')}{' '}<em>{t('getekend op de werf')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{t('Komt er tijdens de werken iets bij, dan maakt u hier een meerwerkbon. De klant tekent meteen op de tablet of later in zijn klantenpagina. Getekend meerwerk komt vanzelf op de eindfactuur.')}</p>
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{euro0(signed.reduce((a, x) => a + extraTotal(x.e), 0))}</b><span>{t('Getekend meerwerk')}</span><small>{t('{length} bonnen, excl. btw', { length: signed.length })}</small></div>
        <div className="kpi"><b>{waiting.length}</b><span>{t('Wacht op handtekening')}</span><small>{t('{v} excl. btw', { v: euro0(waiting.reduce((a, x) => a + extraTotal(x.e), 0)) })}</small></div>
        <div className="kpi"><b>{requests.length + crewExtra.length}</b><span>{t('Nieuwe vragen')}</span><small>{t('van klanten en ploegen')}</small></div>
      </div>

      {requests.length > 0 && (
        <div>
          <div className="lbl">{t('Aanpassingen gevraagd door de klant')}</div>
          <div className="rl">{requests.map(({ c, ch }) => {
            const est = changeCost(account, c, ch.wishes);
            return (
              <div key={ch.id} className="rr req">
                <div><b>{c.name}</b><small>{fmtDate(ch.at)} · {c.address}, {c.city}</small></div>
                <div className="hm">{Object.entries(ch.wishes).map(([g, o]) => <div key={g} style={{ fontSize: 13 }}>{grTitle(g)}: <s className="muted">{optLabel(g, c.wishes?.[g])}</s> → <b>{optLabel(g, o)}</b></div>)}
                  {ch.note && <small>“{ch.note}”</small>}</div>
                <div className="num">{est >= 0 ? '+ ' : '− '}{euro(Math.abs(est))}<small>{t('geschat, excl. btw')}</small></div>
                <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  {c.phone && <a className="btn small" href={`tel:${c.phone}`}>{t('Bellen')}</a>}
                  <button className="btn small" onClick={() => update(c.id, { changes: c.changes!.map((x) => (x.id === ch.id ? { ...x, declinedAt: Date.now() } : x)) })}>{t('Afwijzen')}</button>
                  <button className="btn small primary" onClick={() => {
                    const x: Extra = { id: newId(), at: Date.now(), from: 'klant', label: t('Aanpassing: {v}', { v: Object.keys(ch.wishes).map(grTitle).join(', ') }), qty: 1, unit: 'forfait', price: est, note: ch.note || undefined };
                    update(c.id, { extras: [...(c.extras ?? []), x], changes: c.changes!.map((y) => (y.id === ch.id ? { ...y, extraId: x.id } : y)) });
                  }}>{t('Voorstel maken')}</button>
                </div>
              </div>);
          })}</div>
          <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{t('Het voorstel gaat naar de klantenpagina. Tekent de klant, dan blijft de offerte geldig en komt het verschil op de eindfactuur.')}</p>
        </div>
      )}

      {crewExtra.length > 0 && (
        <div>
          <div className="lbl">{t('Gemeld door de ploeg')}</div>
          <div className="rl">{crewExtra.map(({ c, r }) => (
            <div key={r.id} className="rr">
              <div><b>{c.name}</b><small>{fmtDate(r.at)}</small></div>
              <div className="hm">“{r.text}”</div>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                <button className="btn small" onClick={() => update(c.id, { reports: c.reports!.map((x) => (x.id === r.id ? { ...x, doneAt: Date.now() } : x)) })}>{t('Geen meerwerk')}</button>
                <button className="btn small primary" onClick={() => setParams({ klant: c.id, tekst: r.text, melding: r.id })}>{t('Meerwerkbon maken')}</button>
              </div>
            </div>))}</div>
        </div>
      )}

      <NewExtra key={params.toString()} sites={sites} preset={preset} text={params.get('tekst') ?? ''} hourly={account.hourly}
        onAdd={(c, e, now) => { const x = add(c, e, params.get('melding') ?? undefined); setParams({}); if (now) setSign({ c: { ...c, extras: [...(c.extras ?? []), x] }, e: x }); }} />

      <div>
        <div className="lbl">{t('Alle meerwerkbonnen')}</div>
        {all.length === 0 ? <div className="empty">{t('Nog geen meerwerk.')}</div> : <div className="rl">{all.map(({ c, e }) => {
          return (
            <div key={e.id} className="rr">
              <div><b>{e.label}</b><small>{c.name} · {fmtDate(e.at)}{e.from !== 'vakman' ? t(' · gevraagd door {v}', { v: e.from === 'klant' ? t('de klant') : t('de ploeg') }) : ''}</small></div>
              <div className="hm">{e.qty} {e.unit} × {euro(e.price)}{e.note && <small>{e.note}</small>}</div>
              <div className="num">{euro(extraTotal(e))}</div>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {e.signedAt ? <span className="tag st-getekend">{t('Getekend {v}', { v: fmtDate(e.signedAt) })}</span>
                  : e.declinedAt ? <span className="tag st-concept">{t('Geweigerd')}</span>
                  : <>
                      <span className="tag st-open">{t('Wacht op klant')}</span>
                      <a className="btn small" href={extraMail(account, c, e)}>{t('Mailen')}</a>
                      <button className="btn small primary" onClick={() => setSign({ c, e })}>{t('Klant tekent nu')}</button>
                      <button className="x" title={t('Verwijderen')} onClick={() => update(c.id, { extras: c.extras!.filter((x) => x.id !== e.id) })}>✕</button>
                    </>}
              </div>
            </div>);
        })}</div>}
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Is de eindfactuur al gemaakt, dan komt nieuw meerwerk niet meer vanzelf op de factuur. Maak meerwerk dus voor u de werf afsluit in')}{' '}<Link to="/planning">{t('Planning')}</Link>.</p>

      {sign && (
        <SignModal eyebrow={t('Meerwerk · {name}', { name: sign.c.name })} title={sign.e.label} defaultName={sign.c.quote?.signerName ?? sign.c.name}
          agreeText={t('Ik ga akkoord met dit meerwerk van {v} excl. btw. Het komt op de eindfactuur.', { v: euro(extraTotal(sign.e)) })}
          onClose={() => setSign(null)}
          onSign={(name, sig) => { const c = useStore.getState().customers.find((x) => x.id === sign.c.id)!; update(c.id, signExtra(c, sign.e.id, name, sig)); setSign(null); }}>
          <div className="muted">{sign.e.qty} {sign.e.unit} × {euro(sign.e.price)} = <b style={{ color: 'var(--ink)' }}>{euro(extraTotal(sign.e))}</b>{' '}{t('excl. btw')}{sign.e.note ? ` · ${sign.e.note}` : ''}</div>
        </SignModal>
      )}
    </section>
  );
}

function NewExtra({ sites, preset, text, hourly, onAdd }: { sites: Customer[]; preset: string | null; text: string; hourly: number;
  onAdd: (c: Customer, e: Omit<Extra, 'id' | 'at'>, signNow: boolean) => void }) {
  const [cid, setCid] = useState(preset ?? sites.find((c) => c.job && !c.job.doneAt)?.id ?? sites[0]?.id ?? '');
  const [label, setLabel] = useState(text);
  const [qty, setQty] = useState(1);
  const [unit, setUnit] = useState('stuk');
  const [price, setPrice] = useState(0);
  const c = sites.find((x) => x.id === cid);
  if (!sites.length) return <div className="empty">{t('Meerwerk maakt u zodra een klant getekend heeft.')}</div>;
  const ok = !!c && label.trim().length > 2 && qty > 0;
  const go = (now: boolean) => ok && onAdd(c!, { label: label.trim(), qty, unit, price, from: preset ? 'ploeg' : 'vakman' }, now);
  return (
    <div className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="lbl" style={{ margin: 0 }}>{t('Nieuwe meerwerkbon')}</div>
      <div className="grid2">
        <label className="field"><span>{t('Werf')}</span><select className="input" value={cid} onChange={(e) => setCid(e.target.value)}>{sites.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.address}</option>)}</select></label>
        <label className="field"><span>{t('Wat komt erbij?')}</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t('Bv. rotte panlat vervangen')} /></label>
      </div>
      <div className="grid3">
        <label className="field"><span>{t('Aantal')}</span><input className="input mono" type="number" min={0} step="any" value={qty} onChange={(e) => setQty(+e.target.value)} /></label>
        <label className="field"><span>{t('Eenheid')}</span><select className="input" value={unit} onChange={(e) => { setUnit(e.target.value); if (e.target.value === 'uur' && !price) setPrice(hourly); }}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
        <label className="field"><span>{t('Prijs per eenheid excl. btw (€)')}</span><input className="input mono" type="number" min={0} step="any" value={price} onChange={(e) => setPrice(+e.target.value)} /></label>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span className="muted">{t('Totaal')}{' '}<b style={{ color: 'var(--ink)' }}>{euro(Math.round(qty * price * 100) / 100)}</b>{' '}{t('excl. btw')}</span>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn small" disabled={!ok} onClick={() => go(false)}>{t('Klaarzetten voor de klant')}</button>
          <button className="btn small primary" disabled={!ok} onClick={() => go(true)}>{t('Klant tekent nu')}</button>
        </div>
      </div>
    </div>
  );
}
