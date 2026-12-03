import { Link } from 'react-router-dom';
import { useStore, euro, euro0 } from '../store';
import { invoiceMail, invoiceState, KIND_LABEL, reminderDays, type Invoice } from '../lib/invoice';
import { fmtDate } from '../lib/stats';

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
  const set = (cid: string, nr: string, p: Partial<Invoice>) => {
    const c = customers.find((x) => x.id === cid)!;
    update(cid, { invoices: c.invoices!.map((i) => (i.nr === nr ? { ...i, ...p } : i)) });
  };
  const steps = reminderDays(account);
  const setStep = (i: number, v: number) => { const n = [...steps] as [number, number, number]; n[i] = v; updateAccount({ reminderDays: n }); };

  return (
    <section className="panel">
      <div>
        <div className="lbl">Betalingen</div>
        <h1>Openstaande <em>betalingen</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>Al uw facturen. Betaalt een klant niet op tijd, dan zet AYB de juiste herinnering voor u klaar. Betalingen zelf gebeuren nooit in de app: de klant schrijft over op uw rekening.</p>
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{euro0(open.reduce((a, x) => a + x.inv.incl, 0))}</b><span>Openstaand</span><small>{open.length} facturen</small></div>
        <div className="kpi"><b>{euro0(late.reduce((a, x) => a + x.inv.incl, 0))}</b><span>Te laat</span><small>{late.length} facturen</small></div>
        <div className="kpi"><b>{avg == null ? '–' : `${avg} d`}</b><span>Gemiddeld betaald na</span><small>{paid.length} betaalde facturen</small></div>
      </div>
      {all.length === 0
        ? <div className="empty">Nog geen facturen. Na elke handtekening maakt AYB de voorschotfactuur, en als de werf af is de eindfactuur.</div>
        : <div className="rl">{all.map(({ c, inv, st }) => (
            <div key={inv.nr} className={'rr pay' + (st.cls === 'bad' ? ' hot' : '')}>
              <Link to={`/factuur/${c.id}/${inv.nr}`} style={{ color: 'inherit', textDecoration: 'none' }}><b>{c.name}</b><small>{inv.nr} · {KIND_LABEL[inv.kind]}</small></Link>
              <div className="hm">{inv.paidAt ? 'Betaald' : st.daysLate > 0 ? `${st.daysLate} ${st.daysLate === 1 ? 'dag' : 'dagen'} te laat` : `Vervalt ${fmtDate(inv.due)}`}<small>vervaldag {fmtDate(inv.due)}</small></div>
              <div className="num">{euro(inv.incl)}</div>
              <span className={`tag inv-${st.cls}`}>{st.label}</span>
              <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                {(inv.via || (account.books && !inv.sentAt)) && !inv.paidAt && <span className="muted" style={{ fontSize: 12 }}>Herinneringen via {inv.via ?? account.books!.name}</span>}
                {st.next && !inv.via && !(account.books && !inv.sentAt) && <a className="btn small" href={invoiceMail(account, c, inv, st.next.step)} onClick={() => set(c.id, inv.nr, { reminders: [...inv.reminders, Date.now()] })}>{st.next.label}</a>}
                {!inv.paidAt && <button className="btn small ghost gold" onClick={() => set(c.id, inv.nr, { paidAt: Date.now() })}>Betaald</button>}
              </div>
            </div>))}</div>}
      <div>
        <div className="lbl">Drie stappen</div>
        <div className="steps3">
          {[['Vriendelijke herinnering', 'Een vriendelijke e-mail met de factuurgegevens opnieuw.'], ['Tweede herinnering', 'Met de vraag om te bellen als er een probleem is.'], ['Aanmaning', 'Ingebrekestelling: de klant krijgt nog 14 dagen. Pas daarna mag u kosten rekenen.']].map(([t, d], i) => (
            <div key={t} className="card" style={{ display: 'grid', gap: 8 }}>
              <div className="lbl" style={{ margin: 0 }}>Stap {i + 1}</div><b>{t}</b><span className="muted">{d}</span>
              <label className="row" style={{ gap: 8 }}>na <input className="input mono" style={{ width: 80, minHeight: 40 }} type="number" min={1} value={steps[i]} onChange={(e) => setStep(i, +e.target.value)} /> dagen te laat</label>
            </div>))}
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Voor particulieren in België is de eerste herinnering gratis en heeft de klant daarna nog 14 dagen. Pas dan mag u kosten of interest rekenen.</p>
      </div>
    </section>
  );
}
