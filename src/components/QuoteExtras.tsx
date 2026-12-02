import { useStore, euro, euro0, type Account, type Customer } from '../store';
import type { QuoteLine } from '../lib/quote';
import { calcDefaults, CUR, energy, HEAT, loan, premie, type CalcInput } from '../lib/premies';

/** Premie, besparing en lening per maand onder de offerte. */
export function QuoteExtras({ account, customer, lines, incl }: { account: Account; customer: Customer; lines: QuoteLine[]; incl: number }) {
  const update = useStore((s) => s.updateCustomer);
  const inp = calcDefaults(customer);
  const set = (p: Partial<CalcInput>) => update(customer.id, { calc: { ...customer.calc, ...p } });
  const be = customer.country === 'BE';
  const pr = premie(account.trade, customer, lines, inp);
  const en = energy(account.trade, customer, lines, inp);
  const net = Math.max(0, incl - pr.total);
  const ln = loan(customer, net, inp);
  const saveM = en.ok ? en.eur / 12 : 0;
  const cur = CUR[account.trade];
  if (!lines.length) return null;
  return (
    <div className="extras no-print">
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div><div className="lbl">Premies en subsidies</div><b style={{ fontSize: 18 }}>Geschatte premie: {euro(pr.total)}</b></div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {be && <select className="input sm" value={inp.region} onChange={(e) => set({ region: e.target.value as CalcInput['region'] })}>
              <option value="vl">Vlaanderen</option><option value="wal">Wallonië</option><option value="bru">Brussel</option></select>}
            {be ? <select className="input sm" value={inp.incCat} onChange={(e) => set({ incCat: +e.target.value as 1 })}>
              {[1, 2, 3, 4].map((v) => <option key={v} value={v}>Inkomen categorie {v}{v === 4 ? ' (laagste)' : ''}</option>)}</select>
              : <select className="input sm" value={inp.nlInc} onChange={(e) => set({ nlInc: e.target.value as 'laag' })}>
                <option value="laag">Inkomen tot € 60.000</option><option value="hoog">Inkomen boven € 60.000</option></select>}
          </div>
        </div>
        {pr.lines.length > 0 && <table className="mini" style={{ marginTop: 10 }}><tbody>
          {pr.lines.map((l) => <tr key={l.name}><td>{l.name}{l.note && <div className="muted">{l.note}</div>}</td><td className="n mono">{euro(l.amount)}</td></tr>)}
          <tr><td><b>Kost voor de klant na premie</b></td><td className="n mono"><b>{euro(net)}</b></td></tr>
        </tbody></table>}
        {pr.notes.map((n) => <p key={n} className="muted" style={{ margin: '8px 0 0', fontSize: 14 }}>{n}</p>)}
        {pr.src && <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>Bron: {pr.src}. Een schatting, niet afgetrokken van de factuur: de klant vraagt de premie zelf aan na de werken.</p>}
      </div>

      <div className="card">
        <div className="lbl">Wat bespaart dit werk?</div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          {cur && <label className="row" style={{ gap: 6 }}>Nu <select className="input sm" value={inp.cur || (account.trade === 'ramen' ? cur[1][0] : cur[0][0])} onChange={(e) => set({ cur: e.target.value })}>
            {cur.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
          <label className="row" style={{ gap: 6 }}>Gasverbruik nu <input className="input sm mono" style={{ width: 110 }} type="number" step={100} value={inp.gas} onChange={(e) => set({ gas: +e.target.value })} /> {be ? 'kWh' : 'm³'} per jaar</label>
          <label className="row" style={{ gap: 6 }}>Verwarming <select className="input sm" value={inp.heat} onChange={(e) => set({ heat: e.target.value as 'gas' })}>
            {HEAT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        {en.ok ? <>
          <div className="egrid">
            <div><b>{euro0(en.eur)}</b><span>Besparing per jaar</span></div>
            <div><b>{euro0(saveM)}</b><span>Besparing per maand</span></div>
            <div><b>{Math.round(en.kwh).toLocaleString('nl-BE')}</b><span>kWh minder per jaar</span></div>
            <div><b>{en.eur > 0 ? (net / en.eur > 40 ? '40+' : Math.round(net / en.eur)) + ' jaar' : '–'}</b><span>Terugverdientijd{pr.total ? ' na premie' : ''}</span></div>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>{en.why}</p>
        </> : <p className="muted" style={{ margin: 0 }}>{en.why}</p>}
      </div>

      <div className="card">
        <div className="lbl">Financiering{ln.name ? `: ${ln.name}` : ''}</div>
        {ln.none ? <p className="muted" style={{ margin: 0 }}>{ln.why}</p> : <>
          <div className="egrid gold">
            <div><b>{euro0(ln.m!)}</b><span>Per maand, {ln.term} jaar</span></div>
            <div><b>{String(ln.rate).replace('.', ',')}%</b><span>Rente</span></div>
            {saveM > 0 && <><div><b>{euro0(saveM)}</b><span>Besparing per maand</span></div>
              <div><b>{saveM - ln.m! >= 0 ? '+' : '−'}{euro0(Math.abs(saveM - ln.m!))}</b><span>Netto per maand</span></div></>}
          </div>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <label className="row" style={{ gap: 6 }}>Looptijd <select className="input sm" value={ln.term} onChange={(e) => set({ term: +e.target.value })}>
              {ln.terms!.map((t) => <option key={t} value={t}>{t} jaar</option>)}</select></label>
            <span className="muted">Lening {euro0(ln.P!)}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>{ln.why} Bron: {ln.src}.</p>
        </>}
      </div>
    </div>
  );
}
