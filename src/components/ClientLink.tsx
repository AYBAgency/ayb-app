import { useState } from 'react';
import { useStore, type Account, type Customer } from '../store';
import { cloudOn, customerLink, owner } from '../sync/cloud';
import { langOf, translator } from '../lib/i18n';
import { t } from '../lib/ui';

/** Vaste link voor de klant: offerte tekenen, meerwerk goedkeuren, iets aanpassen, facturen. */
export function ClientLink({ account, c }: { account: Account; c: Customer }) {
  const update = useStore((s) => s.updateCustomer);
  const sent = () => { if (!c.linkSentAt) update(c.id, { linkSentAt: Date.now() }); };
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  if (!cloudOn || !owner.get()) return null;
  const T = translator(langOf(account, c));
  const text = `${T('Beste {n},', { n: c.name })}\n\n${account.company}: ${url}\n\n${T('Met vriendelijke groeten,')}\n${account.name}`;
  if (!url) return <button className="btn small" onClick={() => customerLink(c.id).then(setUrl, (e) => setErr(e.message))}>{t('Klantlink{v}', { v: err ? ` (${err})` : '' })}</button>;
  return (
    <div className="linkbox">
      {typeof navigator.share === 'function' && <button className="btn small primary" onClick={() => { sent(); navigator.share({ title: account.company, text: T('Uw offerte van {c}', { c: account.company }), url }).catch(() => {}); }}>{t('Delen')}</button>}
      <button className="btn small" onClick={() => navigator.clipboard?.writeText(url).then(() => { sent(); setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? t('Gekopieerd') : t('Kopiëren')}</button>
      {c.email && <a className="btn small" onClick={sent} href={`mailto:${c.email}?subject=${encodeURIComponent(`${account.company} – ${c.address}`)}&body=${encodeURIComponent(text)}`}>{t('Mailen')}</a>}
      {c.phone && <a className="btn small" onClick={sent} href={`sms:${c.phone}?&body=${encodeURIComponent(`${account.company}: ${url}`)}`}>{t('Sms')}</a>}
    </div>
  );
}
