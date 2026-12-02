import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../store';

/** "Bekijk als": schakel tussen de vakman, de ploeg en de klant. */
export function ViewAs() {
  const customers = useStore((s) => s.customers);
  const { pathname } = useLocation();
  const first = customers.find((c) => c.quote?.signedAt) ?? customers.find((c) => c.quote);
  const role = pathname.startsWith('/ploeg') ? 'ploeg' : pathname.startsWith('/portaal') ? 'klant' : 'vakman';
  return (
    <div className="viewas">
      <span>Bekijk als</span>
      <Link to="/" className={role === 'vakman' ? 'on' : ''}>Vakman</Link>
      <Link to="/ploeg" className={role === 'ploeg' ? 'on' : ''}>Ploeg</Link>
      <Link to={first ? `/portaal/${first.id}` : '/portaal'} className={role === 'klant' ? 'on' : ''}>Klant</Link>
    </div>
  );
}
