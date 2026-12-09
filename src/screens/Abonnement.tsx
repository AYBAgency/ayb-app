import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, euro } from '../store';
import { call, owner } from '../sync/cloud';
import { t, uiLocale } from '../lib/ui';
import { PLAN_LINES, planById } from '../lib/plans';

/** Een factuur van AYB aan de vakman (komt van de website waar het abonnement betaald wordt). */
interface AybInvoice { nr: string; date: number; amount: number; url?: string; paid?: boolean }
interface Sub { plan: null | { id?: string; name: string; price: number; renews?: number }; created: number; trialEnds: number; invoices: AybInvoice[] }

const DAY = 86400000;

/**
 * Abonnement: pakket bekijken en facturen downloaden.
 * Betalen en van pakket wisselen gebeurt NIET in de app (geen aankoop in de app,
 * en de app verwijst er ook niet naar, zoals Apple vraagt).
 */
export function Abonnement() {
  const a = useStore((s) => s.account)!;
  const [sub, setSub] = useState<Sub | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    const s = owner.get();
    if (!s) return;
    call<Sub>('/abonnement', { token: s.token }).then(setSub, () => setErr(true));
  }, []);
  const created = sub?.created ?? a.createdAt ?? Date.now();
  // demo: altijd een lopende proefperiode tonen
  const trialEnds = sub?.trialEnds ?? (a.email === 'info@janssens-dakwerken.be' ? Date.now() + 9 * DAY : created + 14 * DAY);
  const left = Math.max(0, Math.ceil((trialEnds - Date.now()) / DAY));
  const date = (ms: number) => new Date(ms).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const invoices = sub?.invoices ?? [];

  return (
    <>
      <div><Link className="btn small" to="/account">{t('← Account')}</Link><h1 style={{ marginTop: 12 }}>{t('Abonnement')}</h1></div>

      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <div className="lbl" style={{ margin: 0 }}>{t('Uw pakket')}</div>
        {sub?.plan ? <>
          <h2 style={{ margin: 0 }}>{sub.plan.name}</h2>
          <span className="muted">{t('{p} per maand, excl. btw', { p: euro(sub.plan.price) })}</span>
          {sub.plan.renews && <span className="muted">{t('Wordt verlengd op {d}', { d: date(sub.plan.renews) })}</span>}
        </> : <>
          <h2 style={{ margin: 0 }}>{t('Gratis proefperiode')}</h2>
          <span className="muted">{left > 0
            ? t('Nog {n} dagen, tot {d}.', { n: left, d: date(trialEnds) })
            : t('Uw proefperiode liep af op {d}.', { d: date(trialEnds) })}</span>
        </>}
        {(() => {
          const p = planById(sub?.plan?.id);
          const lines = p ? PLAN_LINES[p.id] : null;
          return <div className="plan-lines">
            <span className="lbl" style={{ margin: 0 }}>{p ? t('Wat zit erin') : t('Tijdens de proefperiode kunt u alles gebruiken')}</span>
            {lines && <ul>{lines.map((l) => <li key={l}>{t(l)}</li>)}</ul>}
          </div>;
        })()}
        <span className="muted" style={{ fontSize: 13 }}>{t('Klant sinds {d}', { d: date(created) })}</span>
      </section>

      <section className="card" style={{ display: 'grid', gap: 10 }}>
        <div className="lbl" style={{ margin: 0 }}>{t('Facturen van AYB')}</div>
        {invoices.length === 0 && <span className="muted">{t('Nog geen facturen. Zodra uw abonnement loopt, vindt u hier elke maand uw factuur om te downloaden.')}</span>}
        {invoices.map((f) => (
          <div key={f.nr} className="row" style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <div style={{ minWidth: 0 }}><b>{f.nr}</b><div className="muted" style={{ fontSize: 13 }}>{date(f.date)} · {euro(f.amount)}{f.paid === false ? ` · ${t('nog te betalen')}` : ''}</div></div>
            {f.url?.startsWith('https://') && <a className="btn small" href={f.url} target="_blank" rel="noreferrer">{t('Downloaden (PDF)')}</a>}
          </div>
        ))}
        {err && <span className="muted" style={{ fontSize: 13 }}>{t('De facturen zijn nu niet bereikbaar. Probeer het later opnieuw.')}</span>}
      </section>
    </>
  );
}
