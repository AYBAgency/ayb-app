import { Link } from 'react-router-dom';
import { Ring, useSetup } from '../screens/Instellen';
import { t } from '../lib/ui';

/** Startscherm: alleen hoeveel procent van het account klaar is en wat de volgende stap is. Verdwijnt als alles klaar is. */
export function SetupCard() {
  const { pct, next } = useSetup();
  if (!next) return null;
  return (
    <section className="todo-card setup-card">
      <div className="setup-top">
        <Ring pct={pct} size={60} />
        <div>
          <b>{t('Uw account is voor {p}% klaar', { p: pct })}</b>
          <small className="muted">{t('Volgende stap: {s}', { s: t(next.text) })}</small>
        </div>
      </div>
      <Link className="btn primary" to={`/instellen?stap=${next.id}`}>{t('Verder instellen')}</Link>
    </section>
  );
}
