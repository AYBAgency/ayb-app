import { NavLink, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { LaserStatus } from './LaserStatus';

type Item = { to: string; label: string; icon: () => React.JSX.Element; count?: 'open' | 'late' };
const NAV: { group: string; items: Item[] }[] = [
  { group: 'Werk', items: [
    { to: '/', label: 'Start', icon: Icon.start },
    { to: '/dashboard', label: 'Dashboard', icon: Icon.dashboard },
    { to: '/klanten', label: 'Klanten', icon: Icon.klanten },
    { to: '/offertes', label: 'Offertes', icon: Icon.offertes, count: 'open' },
  ] },
  { group: 'Geld', items: [{ to: '/betalingen', label: 'Betalingen', icon: Icon.euro, count: 'late' },
    { to: '/premies', label: 'Premies', icon: Icon.premie }] },
  { group: 'Ontwerp', items: [{ to: '/maquettes', label: '3D-maquettes', icon: Icon.maquette }] },
  { group: 'Bedrijf', items: [
    { to: '/leveranciers', label: 'Leveranciers', icon: Icon.leveranciers },
    { to: '/instellingen', label: 'Instellingen', icon: Icon.instellingen },
    { to: '/account', label: 'Account', icon: Icon.account },
  ] },
];
const TABS = ['/', '/dashboard', '/klanten', '/offertes', '/account'];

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
  const account = useStore((s) => s.account)!;
  const open = useStore((s) => s.customers.filter((c) => c.quote && !c.quote.signedAt).length);
  const late = useStore((s) => s.customers.flatMap((c) => c.invoices ?? []).filter((i) => !i.paidAt && i.due < Date.now()).length);
  const online = useOnline();
  const all = NAV.flatMap((g) => g.items);
  return (
    <div className="shell">
      <aside className="side">
        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <h6>{g.group}</h6>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.to === '/'}><n.icon /><span>{n.label}</span>
                  {n.count === 'open' && open > 0 && <em className="cnt">{open}</em>}
                  {n.count === 'late' && late > 0 && <em className="cnt">{late}</em>}</NavLink>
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
            <span className={'net' + (online ? '' : ' off')}><i />{online ? 'Online' : 'Offline'}</span>
            <span className="who">{account.company} · <b>{tradeById(account.trade)?.name}</b></span>
          </div>
        </header>
        <div className="mobile-status"><LaserStatus compact /></div>
        <Outlet />
      </div>
      <nav className="tabbar">
        {all.filter((n) => TABS.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}><n.icon />{n.label}</NavLink>
        ))}
      </nav>
    </div>
  );
}
