import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from './icons';
import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { LaserStatus } from './LaserStatus';

const NAV = [
  { group: 'Werk', items: [
    { to: '/', label: 'Start', icon: Icon.start },
    { to: '/klanten', label: 'Klanten', icon: Icon.klanten },
    { to: '/offertes', label: 'Offertes', icon: Icon.offertes },
  ] },
  { group: 'Ontwerp', items: [{ to: '/maquettes', label: '3D-maquettes', icon: Icon.maquette }] },
  { group: 'Bedrijf', items: [
    { to: '/leveranciers', label: 'Leveranciers', icon: Icon.leveranciers },
    { to: '/instellingen', label: 'Instellingen', icon: Icon.instellingen },
    { to: '/account', label: 'Account', icon: Icon.account },
  ] },
];
const TABS = ['/', '/klanten', '/offertes', '/maquettes', '/account'];

export function Shell() {
  const account = useStore((s) => s.account)!;
  const all = NAV.flatMap((g) => g.items);
  return (
    <div className="shell">
      <aside className="side">
        <div className="logo">A<i>Y</i>B</div>
        <nav className="nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <h6>{g.group}</h6>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.to === '/'}><n.icon />{n.label}</NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', display: 'grid', gap: 10 }}>
        <LaserStatus />
        <div className="me" style={{ marginTop: 0 }}>
          <div className="avatar">{account.name.trim().charAt(0).toUpperCase()}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{account.company}</div>
            <div className="muted" style={{ fontSize: 12 }}>{tradeById(account.trade)?.name}</div>
          </div>
        </div>
        </div>
      </aside>
      <div className="page"><div className="mobile-status"><LaserStatus compact /></div><Outlet /></div>
      <nav className="tabbar">
        {all.filter((n) => TABS.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}><n.icon />{n.label === '3D-maquettes' ? '3D' : n.label}</NavLink>
        ))}
      </nav>
    </div>
  );
}
