import { useState } from 'react';
import { SignaturePad } from './SignaturePad';
import { tr, type Lang } from '../lib/i18n';
import { nameOk } from '../lib/validate';

/** Venster om iets te laten tekenen: handtekening, naam en akkoord. */
export function SignModal({ eyebrow, title, agreeText, defaultName = '', onSign, onClose, children, lang = 'nl' }: {
  lang?: Lang; eyebrow: string; title: string; agreeText: string; defaultName?: string;
  onSign: (name: string, sig: string) => void; onClose: () => void; children?: React.ReactNode;
}) {
  const [sig, setSig] = useState<string | null>(null);
  const [name, setName] = useState(defaultName);
  const [agree, setAgree] = useState(false);
  const ok = !!sig && nameOk(name) && agree;
  return (
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
        {children}
        <SignaturePad onChange={setSig} lang={lang} />
        <input className="input" placeholder={tr(lang, 'Voornaam en achternaam')} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--accent)' }} />
          <span>{agreeText}</span>
        </label>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn" onClick={onClose}>{tr(lang, 'Annuleren')}</button>
          <button className="btn primary" disabled={!ok} onClick={() => ok && onSign(name.trim(), sig!)}>{tr(lang, 'Ondertekenen')}</button>
        </div>
      </div>
    </div>
  );
}
