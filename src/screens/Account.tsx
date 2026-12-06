import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { CloudCard } from '../components/CloudCard';
import { call, owner } from '../sync/cloud';
import { t } from '../lib/ui';

export function Account() {
  const a = useStore((s) => s.account)!;
  const reset = useStore((s) => s.reset);
  const rows: [string, string][] = [
    [t('Naam'), a.name], [t('Bedrijf'), a.company], [a.country === 'BE' ? t('Ondernemingsnummer') : t('KvK / btw'), a.vat || '—'],
    [t('E-mail'), a.email || '—'], [t('Telefoon'), a.phone || '—'], [t('Land'), a.country === 'BE' ? t('België') : t('Nederland')],
    [t('Vak'), tradeById(a.trade)?.name ?? ''], [t('Wat u doet'), a.service],
  ];
  return (
    <>
      <div><div className="eyebrow">{t('Bedrijf')}</div><h1>{t('Account')}</h1></div>
      <div className="list">{rows.map(([k, v]) => <div key={k}><span className="muted">{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>)}</div>
      <CloudCard />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {/* afmelden: uw gegevens blijven online bewaard; in de demo terug naar het aanmeldscherm */}
        {(owner.get() || import.meta.env.VITE_DEMO) && <button className="btn primary" onClick={async () => { const s = owner.get(); if (s) { await call('/logout', { method: 'POST', token: s.token }).catch(() => {}); owner.set(null); } reset(); }}>{t('Afmelden')}</button>}
        {!owner.get() && <button className="btn" onClick={reset}>{t('Opnieuw beginnen (alles wissen)')}</button>}
      </div>
    </>
  );
}
