import { Link, useNavigate } from 'react-router-dom';
import { useStore, euro, euro0 } from '../store';
import { invoiceMail, invoiceState, KIND_LABEL, reminderDays, type Invoice } from '../lib/invoice';
import { fmtDate } from '../lib/stats';
import { t as tx } from '../lib/ui';
import { allows } from '../lib/plans';
import { usePlan } from '../components/Gate';

export function Betalingen() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const updateAccount = useStore((s) => s.updateAccount);
  const all = customers.flatMap((c) => (c.invoices ?? []).map((inv) => ({ c, inv, st: invoiceState(account, inv) })));
  const order = { bad: 0, late: 1, wait: 2, ok: 3 } as const;
  all.sort((a, b) => order[a.st.cls] - order[b.st.cls] || b.st.daysLate - a.st.daysLate || b.inv.at - a.inv.at);
  const open = all.filter((x) => !x.inv.paidAt);
  const late = open.filter((x) => x.st.daysLate > 0);
  const paid = all.filter((x) => x.inv.paidAt);
  const avg = paid.length ? Math.round(paid.reduce((a, x) => a + (x.inv.paidAt! - x.inv.at) / 86400000, 0) / paid.length) : null;
  const nav = useNavigate();
  const plan = usePlan();
  const canAuto = allows(plan, 'opvolgen');
  const auto = canAuto && !account.books && account.autoRemind !== false;
  const set = (cid: string, nr: string, p: Partial<Invoice>) => {
    const c = customers.find((x) => x.id === cid)!;
    const inv = c.invoices!.find((i) => i.nr === nr)!;
    const close = !!p.paidAt && inv.kind === 'eind';
    update(cid, { invoices: c.invoices!.map((i) => (i.nr === nr ? { ...i, ...p } : i)) });
    // eindfactuur betaald: meteen naar het afrondingsrapport, klaar om te mailen
    if (close) nav(`/afronding/${c.id}`);
  };
  const steps = reminderDays(account);
  const setStep = (i: number, v: number) => { const n = [...steps] as [number, number, number]; n[i] = v; updateAccount({ reminderDays: n }); };

  return (
    <section className="panel">
      <div>
        <div className="lbl">{tx('Betalingen')}</div>
        <h1>{tx('Openstaande')}{' '}<em>{tx('betalingen')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{tx('Al uw facturen. Betaalt een klant niet op tijd, dan zet AYB de juiste herinnering voor u klaar. Betalingen zelf gebeuren nooit in de app: de klant schrijft over op uw rekening.')}</p>
      </div>
      <div className={'auto-card' + (auto ? ' on' : '')}>
        <div>
          <b>{account.books ? tx('Herinneringen via {v}', { v: account.books.name }) : canAuto ? tx('Automatisch opvolgen') : tx('Zelf opvolgen')}</b>
          <small className="muted">{account.books ? tx('Uw facturatieprogramma stuurt de herinneringen. AYB toont hier wat open staat.')
            : !canAuto ? tx('Vanaf het pakket Pro stuurt AYB de herinneringen zelf. Nu zet AYB ze voor u klaar in uw mailprogramma.')
            : auto ? tx('AYB stuurt de herinneringen zelf, in de taal van de klant, op de dagen hieronder. Antwoorden komen in uw eigen mailbox en u krijgt een melding.')
            : tx('Uit: AYB zet de herinneringen klaar en u verstuurt ze zelf.')}</small>
        </div>
        {canAuto && !account.books && <label className="switch"><input type="checkbox" checked={account.autoRemind !== false} onChange={(e) => updateAccount({ autoRemind: e.target.checked })} /><i /></label>}
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{euro0(open.reduce((a, x) => a + x.inv.incl, 0))}</b><span>{tx('Openstaand')}</span><small>{tx('{length} facturen', { length: open.length })}</small></div>
        <div className="kpi"><b>{euro0(late.reduce((a, x) => a + x.inv.incl, 0))}</b><span>{tx('Te laat')}</span><small>{tx('{length} facturen', { length: late.length })}</small></div>
        <div className="kpi"><b>{avg == null ? '–' : `${avg} d`}</b><span>{tx('Gemiddeld betaald na')}</span><small>{tx('{length} betaalde facturen', { length: paid.length })}</small></div>
      </div>
      {all.length === 0
        ? <div className="empty">{tx('Nog geen facturen. Na elke handtekening maakt AYB de voorschotfactuur, en als de werf af is de eindfactuur.')}</div>
        : <div className="rl">{all.map(({ c, inv, st }) => (
            <div key={inv.nr} className={'rr pay' + (st.cls === 'bad' ? ' hot' : '')}>
              <Link to={`/factuur/${c.id}/${inv.nr}`} style={{ color: 'inherit', textDecoration: 'none' }}><b>{c.name}</b><small>{inv.nr} · {KIND_LABEL[inv.kind]}</small></Link>
              <div className="hm">{inv.paidAt ? tx('Betaald') : st.daysLate > 0 ? tx('{daysLate} {v} te laat', { daysLate: st.daysLate, v: st.daysLate === 1 ? tx('dag') : tx('dagen') }) : tx('Vervalt {v}', { v: fmtDate(inv.due) })}<small>{tx('vervaldag {v}', { v: fmtDate(inv.due) })}</small></div>
              <div className="num">{euro(inv.incl)}</div>
              <span className={`tag inv-${st.cls}`}>{st.label}</span>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                {(inv.via || (account.books && !inv.sentAt)) && !inv.paidAt && <span className="muted" style={{ fontSize: 12 }}>{tx('Herinneringen via {v}', { v: inv.via ?? account.books!.name })}</span>}
                {st.next && auto && !inv.via && <span className="muted" style={{ fontSize: 12 }}>{tx('AYB stuurt de {v} vanzelf', { v: [tx('1e herinnering'), tx('2e herinnering'), tx('aanmaning')][st.next.step] })}</span>}
                {st.next && !auto && !inv.via && !(account.books && !inv.sentAt) && <a className="btn small" href={invoiceMail(account, c, inv, st.next.step)} onClick={() => set(c.id, inv.nr, { reminders: [...inv.reminders, Date.now()] })}>{st.next.label}</a>}
                {!inv.paidAt && <button className="btn small ghost gold" onClick={() => set(c.id, inv.nr, { paidAt: Date.now() })}>{tx('Betaald')}</button>}
              </div>
            </div>))}</div>}
      <div>
        <div className="lbl">{tx('Drie stappen')}</div>
        <div className="steps3">
          {[[tx('Vriendelijke herinnering'), tx('Een vriendelijke e-mail met de factuurgegevens opnieuw.')], [tx('Tweede herinnering'), tx('Met de vraag om te bellen als er een probleem is.')], [tx('Aanmaning'), tx('Ingebrekestelling: de klant krijgt nog 14 dagen. Pas daarna mag u kosten rekenen.')]].map(([t, d], i) => (
            <div key={t} className="card" style={{ display: 'grid', gap: 8 }}>
              <div className="lbl" style={{ margin: 0 }}>{tx('Stap {v}', { v: i + 1 })}</div><b>{t}</b><span className="muted">{d}</span>
              <label className="row" style={{ gap: 8 }}>{tx('na')}{' '}<input className="input mono" style={{ width: 80, minHeight: 40 }} type="number" min={1} value={steps[i]} onChange={(e) => setStep(i, +e.target.value)} />{' '}{tx('dagen te laat')}</label>
            </div>))}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>{tx('Voor particulieren in België is de eerste herinnering gratis en heeft de klant daarna nog 14 dagen. Pas dan mag u kosten of interest rekenen.')}</p>
      </div>
    </section>
  );
}
