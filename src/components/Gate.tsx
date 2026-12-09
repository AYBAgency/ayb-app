import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../store';
import { allows, featureOf, FEATURE_FROM, FEATURE_NAME, PLANS, planById, type Feature } from '../lib/plans';
import { t } from '../lib/ui';

/** Het pakket van de vakman (null = proefperiode of nog geen pakket: alles open). */
export const usePlan = () => useStore((s) => s.sub?.plan ?? null);
export const useAllows = (f: Feature) => allows(usePlan(), f);

/** Slotje naast een menu-item dat niet in het pakket zit. */
export function Lock() {
  return <svg className="lock" viewBox="0 0 16 16" width="13" height="13" aria-label={t('Niet in uw pakket')}><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
}

/**
 * Toont het scherm, of een nette uitleg als het niet in het pakket zit.
 * Bewust geen knop of link om te betalen of te upgraden (dat gebeurt buiten de app).
 */
export function Gate({ children, back = '/', bare }: { children: React.ReactNode; back?: string; bare?: boolean }) {
  const { pathname } = useLocation();
  const plan = usePlan();
  const f = featureOf(pathname);
  if (!f || allows(plan, f)) return <>{children}</>;
  const card = <Locked feature={f} plan={plan} back={back} />;
  return bare ? <div className="locked-page">{card}</div> : card;
}

export function Locked({ feature, plan, back = '/' }: { feature: Feature; plan: string | null; back?: string }) {
  const from = FEATURE_FROM[feature];
  const with_ = PLANS.slice(PLANS.findIndex((p) => p.id === from)).map((p) => p.name);
  return (
    <section className="card locked">
      <div className="locked-ic"><Lock /></div>
      <h2 style={{ margin: 0 }}>{t(FEATURE_NAME[feature])}</h2>
      <p className="muted" style={{ margin: 0 }}>{t('Dit zit niet in uw pakket {p}.', { p: planById(plan)?.name ?? '' })}</p>
      <p className="muted" style={{ margin: 0 }}>{t('Het hoort bij de pakketten {list}.', { list: with_.length > 1 ? with_.slice(0, -1).join(', ') + t(' en ') + with_[with_.length - 1] : with_[0] })}</p>
      <Link className="btn small" style={{ justifySelf: 'center' }} to={back}>{t('← Terug')}</Link>
    </section>
  );
}
