import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useStore } from '../store';
import { AfrondingSheet } from '../components/AfrondingSheet';
import { completionMail } from '../lib/invoice';
import { quoteLines } from '../lib/stats';
import { langOf } from '../lib/i18n';
import { cloudOn, customerLink, owner } from '../sync/cloud';
import { t, uiLocale } from '../lib/ui';

/** Afrondingsrapport in de app van de vakman: bekijken, als PDF bewaren en naar de klant mailen. */
export function Afronding() {
  const { id } = useParams();
  const account = useStore((s) => s.account)!;
  const c = useStore((s) => s.customers.find((x) => x.id === id));
  const update = useStore((s) => s.updateCustomer);
  const [busy, setBusy] = useState(false);
  if (!c) return <div className="empty">{t('Klant niet gevonden.')}</div>;
  const lines = c.quote ? quoteLines(account, c) : [];
  /** Mail met de link naar het rapport op de pagina van de klant (als de cloud aan staat), in het eigen mailprogramma. */
  const mail = async () => {
    setBusy(true);
    let url: string | undefined;
    if (cloudOn && owner.get()) { try { url = await customerLink(c.id); } catch { /* zonder link */ } }
    setBusy(false);
    if (!c.closedMailAt) update(c.id, { closedMailAt: Date.now() });
    location.href = completionMail(account, c, url);
  };
  return (
    <>
      <div className="row no-print" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div><div className="lbl">{t('Project afgerond')}</div><h1>{t('Afrondingsrapport')} <em>{c.name}</em></h1></div>
      </div>
      <p className="note no-print" style={{ margin: 0 }}>{c.closedMailTo
        ? t('Automatisch gemaild naar {e} op {d}.', { e: c.closedMailTo, d: new Date(c.closedMailAt!).toLocaleString(uiLocale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })
        : cloudOn && c.email ? t('Dit rapport gaat automatisch naar {e} zodra de betaling bewaard is (enkele seconden).', { e: c.email })
        : t('Mail dit rapport zelf naar de klant met de knop hieronder.')}</p>
      <AfrondingSheet account={account} c={c} lines={lines} lang={langOf(account, c)} />
      <div className="row no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={busy} onClick={mail}>{c.closedMailAt ? t('Zelf nog eens mailen') : t('Zelf mailen naar klant')}</button>
        <button className="btn" onClick={() => window.print()}>{t('Afdrukken / PDF')}</button>
        <Link className="btn ghost" to={`/klant/${c.id}/profiel`}>{t('Naar de klant')}</Link>
      </div>
      {!account.reviewUrl && <p className="muted no-print" style={{ fontSize: 13, margin: 0 }}>{t('Tip: zet uw reviewlink bij Instellingen › Uw bedrijf, dan staat er een reviewknop in het rapport.')}</p>}
      {!account.logo && <p className="muted no-print" style={{ fontSize: 13, margin: 0 }}>{t('Tip: zet uw logo bij Instellingen › Uw bedrijf, dan staat het bovenaan het rapport.')}</p>}
    </>
  );
}
