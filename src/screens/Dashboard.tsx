import { useStore, euro, euro0 } from '../store';
import { overview, cheaper, MONTHS } from '../lib/stats';
import { HouseHero } from '../components/House3D';

const pct = (n: number) => `${(n * 100).toFixed(1).replace('.', ',').replace(',0', '')}%`;

export function Dashboard() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const o = overview(account, customers);
  const max = Math.max(...o.perMonth, 1);
  const best = o.perMonth.indexOf(Math.max(...o.perMonth));
  const cheap = cheaper(account).slice(0, 5);
  const fmax = Math.max(o.quoted.length, 1);

  return (
    <section className="panel">
      <div className="dash-head">
        <HouseHero words={['Opmeten', 'Offerte', 'Getekend', 'Gefactureerd']} />
        <div className="lbl">Dashboard</div>
        <h1>Hoe draait <em>uw zaak?</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 640 }}>Omzet, marge, slaagkans van uw offertes en waar u goedkoper kan inkopen. Rechtstreeks uit uw offertes en prijslijsten.</p>
      </div>
      <div className="kpis">
        <div className="kpi"><b>{euro0(o.revenueYear)}</b><span>Omzet {new Date().getFullYear()}, excl. btw</span></div>
        <div className="kpi"><b>{o.signed.length ? pct(o.margin) : '–'}</b><span>Marge na inkoop</span></div>
        <div className="kpi"><b>{o.quoted.length ? pct(o.winRate) : '–'}</b><span>Getekend ({o.signed.length} van {o.quoted.length})</span></div>
        <div className="kpi"><b>{euro0(o.openSum)}</b><span>Openstaande offertes</span></div>
      </div>
      <div className="two">
        <div className="card">
          <div className="lbl">Omzet per maand</div>
          <svg className="dchart" viewBox="0 0 360 160" role="img" aria-label="Omzet per maand">
            {[0, 1, 2, 3].map((i) => <line key={i} x1="0" x2="360" y1={10 + i * 35} y2={10 + i * 35} />)}
            {o.perMonth.map((v, i) => {
              const h = (v / max) * 130;
              return <g key={i}><rect x={i * 30 + 6} y={140 - h} width="18" height={Math.max(h, v ? 2 : 0)}><title>{MONTHS[i]}: {euro(v)}</title></rect>
                <text x={i * 30 + 15} y="156" textAnchor="middle">{MONTHS[i]}</text></g>;
            })}
          </svg>
          <p className="muted" style={{ margin: '8px 0 0' }}>{o.revenueYear ? `Hoogste maand: ${MONTHS[best]}, ${euro(o.perMonth[best])}.` : 'Nog geen getekende offertes dit jaar.'}</p>
        </div>
        <div className="card">
          <div className="lbl">Marge per onderdeel</div>
          {o.groupMargins.length ? o.groupMargins.map((g) => (
            <div className="hb" key={g.name}><span>{g.name}</span><i style={{ width: `${Math.max(0, Math.min(1, g.pct / 0.5)) * 100}%` }} /><b>{pct(g.pct)}</b></div>))
            : <p className="muted">Verschijnt zodra u offertes maakt.</p>}
          <p className="muted" style={{ margin: '8px 0 0' }}>Op materiaal en arbeid samen, na inkoop bij uw leverancier.</p>
        </div>
        <div className="card">
          <div className="lbl">Offertes</div>
          <div className="fun">
            <div><b>{o.quoted.length}</b><span>Gemaakt</span><i style={{ width: '100%' }} /></div>
            <div><b>{o.signed.length}</b><span>Getekend</span><i style={{ width: `${(o.signed.length / fmax) * 100}%` }} /></div>
            <div><b>{o.open.length}</b><span>Wacht</span><i style={{ width: `${(o.open.length / fmax) * 100}%` }} /></div>
          </div>
          <p className="muted" style={{ margin: '8px 0 0' }}>Tip: offertes met een 3D-voorbeeld en een prijs per maand worden vaker getekend.</p>
        </div>
        <div className="card">
          <div className="lbl">Goedkoper inkopen</div>
          {cheap.length ? cheap.map((c) => (
            <div key={c.product} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
              <div><b>{c.product}</b><div className="muted">{c.supplier}</div></div>
              <span className="goodtag">{pct(c.pct)} goedkoper</span>
            </div>))
            : <p className="muted">Laad de prijslijsten van twee of meer leveranciers op. AYB vergelijkt dan dezelfde producten en toont waar u goedkoper kan inkopen.</p>}
        </div>
      </div>
    </section>
  );
}
