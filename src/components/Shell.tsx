import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { LaserStatus } from './LaserStatus';
import { ViewAs } from './ViewAs';
import { t } from '../lib/ui';
import { Gate, Lock, usePlan } from './Gate';
import { allows, featureOf } from '../lib/plans';

type Item = { to: string; label: string; icon: () => React.JSX.Element; count?: 'open' | 'late' | 'plan' | 'call' | 'extra' | 'rep' };
const NAV: { group: string; items: Item[] }[] = [
  { group: 'Werk', items: [
    { to: '/', label: 'Start', icon: Icon.start },
    { to: '/dashboard', label: 'Dashboard', icon: Icon.dashboard },
    { to: '/klanten', label: 'Klanten', icon: Icon.klanten },
    { to: '/offertes', label: 'Offertes', icon: Icon.offertes, count: 'open' },
    { to: '/planning', label: 'Planning', icon: Icon.planning, count: 'plan' },
    { to: '/meerwerk', label: 'Meerwerk', icon: Icon.meerwerk, count: 'extra' },
    { to: '/uren', label: 'Uren en winst', icon: Icon.uren, count: 'rep' },
    { to: '/ploeg', label: 'Ploegportaal', icon: Icon.klanten },
  ] },
  { group: 'Geld', items: [{ to: '/betalingen', label: 'Betalingen', icon: Icon.euro, count: 'late' },
    { to: '/premies', label: 'Premies', icon: Icon.premie },
    { to: '/boekhouding', label: 'Boekhouding', icon: Icon.boekhouding }] },
  { group: 'Ontwerp', items: [{ to: '/maquettes', label: '3D-maquettes', icon: Icon.maquette }] },
  { group: 'Klant', items: [{ to: '/portaal', label: 'Klantenpagina', icon: Icon.portaal },
    { to: '/nazorg', label: 'Nazorg', icon: Icon.nazorg, count: 'call' }] },
  { group: 'Bedrijf', items: [
    { to: '/leveranciers', label: 'Leveranciers', icon: Icon.leveranciers },
    { to: '/instellingen', label: 'Instellingen', icon: Icon.instellingen },
    { to: '/account', label: 'Account', icon: Icon.account },
  ] },
];
const TABS = ['/', '/klanten', '/offertes', '/planning', '/account'];

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);
  return on;
}

export function Shell() {
  const { pathname } = useLocation();
  // elke pagina begint bovenaan (ook na terugkeren of doorklikken)
  useEffect(() => {
    try { history.scrollRestoration = 'manual'; } catch { /* oud toestel */ }
    window.scrollTo(0, 0); document.scrollingElement?.scrollTo(0, 0);
    document.querySelectorAll('.main, main').forEach((el) => { (el as HTMLElement).scrollTop = 0; });
  }, [pathname]);
  const account = useStore((s) => s.account)!;
  const open = useStore((s) => s.customers.filter((c) => c.quote && !c.quote.signedAt).length);
  const late = useStore((s) => s.customers.flatMap((c) => c.invoices ?? []).filter((i) => !i.paidAt && i.due < Date.now()).length);
  const plan = useStore((s) => s.customers.filter((c) => c.quote?.signedAt && !c.job).length);
  const call = useStore((s) => s.customers.filter((c) => c.callAt && c.callAt <= Date.now() + 7 * 86400000).length);
  const extra = useStore((s) => s.customers.reduce((a, c) => a + (c.changes ?? []).filter((x) => !x.extraId && !x.declinedAt).length + (c.reports ?? []).filter((r) => r.kind === 'meerwerk' && !r.doneAt).length, 0));
  const rep = useStore((s) => s.customers.reduce((a, c) => a + (c.reports ?? []).filter((r) => !r.doneAt).length, 0));
  const online = useOnline();
  const all = NAV.flatMap((g) => g.items);
  const pkg = usePlan();
  const shut = (to: string) => { const f = featureOf(to); return !!f && !allows(pkg, f); };
  return (
    <div className="shell">
      <aside className="side">
        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <h6>{t(g.group)}</h6>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.to === '/'} className={shut(n.to) ? 'shut' : undefined}><n.icon /><span>{t(n.label)}</span>{shut(n.to) && <Lock />}
                  {!shut(n.to) && n.count === 'open' && open > 0 && <em className="cnt">{open}</em>}
                  {!shut(n.to) && n.count === 'late' && late > 0 && <em className="cnt">{late}</em>}
                  {!shut(n.to) && n.count === 'plan' && plan > 0 && <em className="cnt">{plan}</em>}
                  {!shut(n.to) && n.count === 'call' && call > 0 && <em className="cnt">{call}</em>}
                  {!shut(n.to) && n.count === 'extra' && extra > 0 && <em className="cnt">{extra}</em>}
                  {!shut(n.to) && n.count === 'rep' && rep > 0 && <em className="cnt">{rep}</em>}</NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', display: 'grid', gap: 10 }}>
          <LaserStatus />
        </div>
      </aside>
      <div className="page">
        <header className="topbar">
          <div className="brand">A Y B</div>
          <div className="topbar-r">
            <ViewAs />
            <span className={'net' + (online ? '' : ' off')}><i />{online ? t('Online') : t('Offline')}</span>
            <span className="who">{account.company} · <b>{tradeById(account.trade)?.name}</b></span>
          </div>
        </header>
        {/* op de telefoon alleen bij het meten: elders neemt het enkel plaats in */}
        {pathname.endsWith('/meten') && account.trade !== 'dak' && <div className="mobile-status"><LaserStatus compact /></div>}
        <div className="route" key={pathname}><Gate><Outlet /></Gate></div>
      </div>
      <nav className="tabbar">
        {all.filter((n) => TABS.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}><n.icon />{t(n.label)}</NavLink>
        ))}
      </nav>
    </div>
  );
}
