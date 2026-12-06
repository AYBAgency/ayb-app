import { useStore, euro, euro0 } from '../store';
import { overview, cheaper, MONTHS } from '../lib/stats';
import { HouseHero } from '../components/House3D';
import { t, uiLang } from '../lib/ui';
import { term } from '../lib/i18n';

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
        <HouseHero words={[t('Opmeten'), t('Offerte'), t('Getekend'), t('Gefactureerd')]} />
        <div className="lbl">{t('Dashboard')}</div>
        <h1>{t('Hoe draait')}{' '}<em>{t('uw zaak?')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 640 }}>{t('Omzet, marge, slaagkans van uw offertes en waar u goedkoper kan inkopen. Rechtstreeks uit uw offertes en prijslijsten.')}</p>
      </div>
      <div className="kpis">
        <div className="kpi"><b>{euro0(o.revenueYear)}</b><span>{t('Omzet {v}, excl. btw', { v: new Date().getFullYear() })}</span></div>
        <div className="kpi"><b>{o.signed.length ? pct(o.margin) : '–'}</b><span>{t('Marge na inkoop')}</span></div>
        <div className="kpi"><b>{o.quoted.length ? pct(o.winRate) : '–'}</b><span>{t('Getekend ({length} van {length2})', { length: o.signed.length, length2: o.quoted.length })}</span></div>
        <div className="kpi"><b>{euro0(o.openSum)}</b><span>{t('Openstaande offertes')}</span></div>
      </div>
      <div className="two">
        <div className="card">
          <div className="lbl">{t('Omzet per maand')}</div>
          <svg className="dchart" viewBox="0 0 360 160" role="img" aria-label={t('Omzet per maand')}>
            {[0, 1, 2, 3].map((i) => <line key={i} x1="0" x2="360" y1={10 + i * 35} y2={10 + i * 35} />)}
            {o.perMonth.map((v, i) => {
              const h = (v / max) * 130;
              return <g key={i}><rect x={i * 30 + 6} y={140 - h} width="18" height={Math.max(h, v ? 2 : 0)}><title>{MONTHS[i]}: {euro(v)}</title></rect>
                <text x={i * 30 + 15} y="156" textAnchor="middle">{MONTHS[i]}</text></g>;
            })}
          </svg>
          <p className="muted" style={{ margin: '8px 0 0' }}>{o.revenueYear ? t('Hoogste maand: {v}, {v2}.', { v: MONTHS[best], v2: euro(o.perMonth[best]) }) : t('Nog geen getekende offertes dit jaar.')}</p>
        </div>
        <div className="card">
          <div className="lbl">{t('Marge per onderdeel')}</div>
          {o.groupMargins.length ? o.groupMargins.map((g) => (
            <div className="hb" key={g.name}><span>{term(uiLang(), g.name)}</span><i style={{ width: `${Math.max(0, Math.min(1, g.pct / 0.5)) * 100}%` }} /><b>{pct(g.pct)}</b></div>))
            : <p className="muted">{t('Verschijnt zodra u offertes maakt.')}</p>}
          <p className="muted" style={{ margin: '8px 0 0' }}>{t('Op materiaal en arbeid samen, na inkoop bij uw leverancier.')}</p>
        </div>
        <div className="card">
          <div className="lbl">{t('Offertes')}</div>
          <div className="fun">
            <div><b>{o.quoted.length}</b><span>{t('Gemaakt')}</span><i style={{ width: '100%' }} /></div>
            <div><b>{o.signed.length}</b><span>{t('Getekend')}</span><i style={{ width: `${(o.signed.length / fmax) * 100}%` }} /></div>
            <div><b>{o.open.length}</b><span>{t('Wacht')}</span><i style={{ width: `${(o.open.length / fmax) * 100}%` }} /></div>
          </div>
          <p className="muted" style={{ margin: '8px 0 0' }}>{t('Tip: offertes met een 3D-voorbeeld en een prijs per maand worden vaker getekend.')}</p>
        </div>
        <div className="card">
          <div className="lbl">{t('Goedkoper inkopen')}</div>
          {cheap.length ? cheap.map((c) => (
            <div key={c.product} className="row" style={{ justifyContent: 'space-between', padding: '6px 0' }}>
              <div><b>{c.product}</b><div className="muted">{c.supplier}</div></div>
              <span className="goodtag">{t('{v} goedkoper', { v: pct(c.pct) })}</span>
            </div>))
            : <p className="muted">{t('Laad de prijslijsten van twee of meer leveranciers op. AYB vergelijkt dan dezelfde producten en toont waar u goedkoper kan inkopen.')}</p>}
        </div>
      </div>
    </section>
  );
}
