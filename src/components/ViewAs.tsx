import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useStore } from '../store';
import { t } from '../lib/ui';

/** "Bekijk als": schakel tussen de vakman, de ploeg en de klant. */
export function ViewAs() {
  const customers = useStore((s) => s.customers);
  const { pathname } = useLocation();
  const first = customers.find((c) => c.quote?.signedAt) ?? customers.find((c) => c.quote) ?? customers[0];
  // ploeg- en klantenpagina liggen buiten het hoofdscherm: ook hier altijd bovenaan beginnen
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const role = pathname.startsWith('/ploeg') ? 'ploeg' : pathname.startsWith('/portaal') ? 'klant' : 'vakman';
  return (
    <div className="viewas">
      <span>{t('Bekijk als')}</span>
      <Link to="/" className={role === 'vakman' ? 'on' : ''}>{t('Vakman')}</Link>
      <Link to="/ploeg" className={role === 'ploeg' ? 'on' : ''}>{t('Ploeg')}</Link>
      <Link to={first ? `/portaal/${first.id}` : '/portaal'} className={role === 'klant' ? 'on' : ''}>{t('Klant')}</Link>
    </div>
  );
}
