import { Link } from 'react-router-dom';
import { useStore, euro, euro0 } from '../store';
import { calcDefaults, premie } from '../lib/premies';
import { fmtDate } from '../lib/stats';
import { t } from '../lib/ui';

const STEPS = [t('Dossier klaar'), t('Klant bevestigt'), t('Ingediend'), t('Uitbetaald')];

export function Premies() {
  const account = useStore((s) => s.account)!;
  const customers = useStore((s) => s.customers);
  const update = useStore((s) => s.updateCustomer);
  const rows = customers.filter((c) => c.quote?.signedAt).map((c) => {
    const p = premie(account.trade, c, c.quote!.lines, calcDefaults(c));
    const end = (c.invoices ?? []).find((i) => i.kind === 'eind');
    return { c, p, end, step: c.premieStep ?? 0 };
  }).filter((r) => r.p.total > 0);
  const open = rows.filter((r) => r.step < 3);
  return (
    <section className="panel">
      <div>
        <div className="lbl">{t('Premies')}</div>
        <h1>{t('Premies van uw')}{' '}<em>{t('klanten')}</em></h1>
        <p className="muted" style={{ margin: '8px 0 0', maxWidth: 680 }}>{t('Na de eindfactuur staat het premiedossier klaar met alles wat de klant nodig heeft. De klant bevestigt zelf met itsme of DigiD; u dient nooit zelf in. Zo mist niemand zijn premie.')}</p>
      </div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="kpi"><b>{euro0(rows.reduce((a, r) => a + r.p.total, 0))}</b><span>{t('Premies voor uw klanten')}</span><small>{rows.length} {rows.length === 1 ? t('werf') : t('werven')}</small></div>
        <div className="kpi"><b>{open.length}</b><span>{t('Nog lopend')}</span></div>
        <div className="kpi"><b>{rows.filter((r) => r.step === 3).length}</b><span>{t('Uitbetaald')}</span></div>
      </div>
      {rows.length === 0
        ? <div className="empty">{t('Nog geen premies. Bij elke getekende offerte met premie verschijnt hier het dossier.')}</div>
        : <div className="rl">{rows.map(({ c, p, end, step }) => (
            <div key={c.id} className="rr prem">
              <Link to={`/klant/${c.id}/offerte`} style={{ color: 'inherit', textDecoration: 'none' }}><b>{c.name}</b><small>{p.src}</small></Link>
              <div className="hm">{end ? <>{t('Aanvragen voor')}{' '}{fmtDate(end.at + 730 * 86400000)}<small>{t('2 jaar na de eindfactuur')}</small></> : <>{t('Na de eindfactuur')}<small>{t('werf nog bezig')}</small></>}</div>
              <div className="num">{euro(p.total)}</div>
              <ol className="prstep">{STEPS.map((s, i) => (
                <li key={s} className={i <= step && (end || i === 0) ? 'done' : ''}><button onClick={() => update(c.id, { premieStep: i })} disabled={!end}>{s}</button></li>))}</ol>
            </div>))}</div>}
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>{t('Bedragen zijn schattingen volgens de regels van 30 november 2026 (Vlaanderen: Mijn VerbouwPremie; Nederland: ISDE). Wallonië en Brussel volgen zodra de nieuwe bedragen bekend zijn.')}</p>
    </section>
  );
}
