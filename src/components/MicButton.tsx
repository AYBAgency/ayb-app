import { useEffect, useRef, useState } from 'react';
import { canDictate, dictate, micMuted, onDictationReady, setMicMuted, type Dictation } from '../lib/speech';
import { t as tx } from '../lib/ui';

/**
 * Microfoon. Tik, spreek, en de tekst komt binnen via onText.
 * Met `auto` luistert hij vanzelf zolang het scherm open is (bij het meten),
 * tot de vakman hem uitzet. Dat onthoudt de app.
 */
export function MicButton({ onText, onPartial, label = tx('Inspreken'), small, auto, icon }: {
  onText: (text: string) => void; onPartial?: (text: string) => void; label?: string; small?: boolean; auto?: boolean;
  /** Alleen een microfoontje, binnen in het tekstvak (zoals op het toetsenbord). */
  icon?: boolean;
}) {
  const [readyTick, ready] = useState(0);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState('');
  const [muted, setMuted] = useState(() => !!auto && micMuted());
  const cur = useRef<Dictation | null>(null);
  const alive = useRef(true);
  const keep = useRef(false); // opnieuw starten na elke zin
  const fails = useRef(0);
  const cb = useRef({ onText, onPartial });
  useEffect(() => { cb.current = { onText, onPartial }; });
  useEffect(() => onDictationReady(() => ready((x) => x + 1)), []);

  const start = () => {
    if (cur.current) return;
    setErr('');
    setOn(true);
    cur.current = dictate({
      onPartial: (t) => cb.current.onPartial?.(t),
      onFinal: (t) => { fails.current = 0; if (t.trim()) cb.current.onText(t.trim()); },
      onEnd: (e) => {
        cur.current = null;
        if (!alive.current) return;
        if (e === 'geweigerd') { keep.current = false; setOn(false); setErr(tx('Geen toegang tot de microfoon. Zet die aan in de instellingen van de tablet, onder AYB.')); return; }
        if (e && e !== 'mislukt') keep.current = false;
        if (e && ++fails.current >= 3) keep.current = false; // bv. eerst een tik nodig
        if (!keep.current) { setOn(false); return; }
        // blijft luisteren: de knop blijft rustig op "luistert" staan, geen geknipper
        setTimeout(() => { if (alive.current && keep.current) start(); }, e ? 2000 : 300);
      },
    });
  };
  const stop = () => { keep.current = false; cur.current?.stop(); };

  // vanzelf luisteren bij het meten
  useEffect(() => {
    alive.current = true;
    if (auto && !muted && canDictate()) { keep.current = true; start(); }
    return () => { alive.current = false; keep.current = false; cur.current?.stop(); cur.current = null; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, muted, readyTick]);

  if (!canDictate()) return null;

  if (auto) {
    const click = () => {
      if (muted) { setMicMuted(false); setMuted(false); keep.current = true; start(); return; }
      if (!on) { fails.current = 0; keep.current = true; start(); return; } // bv. de preview vraagt eerst een tik
      setMicMuted(true); setMuted(true); stop();
    };
    return (
      <span className="mic-wrap">
        <button type="button" className={'btn mic' + (small ? ' small' : '') + (on ? ' on' : '')} onClick={click} aria-label={label}>
          {on ? <span className="mic-live"><i className="mic-dot" />{tx('Luistert · tik om uit te zetten')}</span>
            : muted ? tx('🔇 Microfoon uit · tik om aan te zetten') : `🎤 ${label}`}
        </button>
        {err && <span className="mic-err">{err}</span>}
      </span>
    );
  }

  const click = () => { if (on) stop(); else start(); };
  if (icon) return (
    <>
      <button type="button" className={'mic-icon' + (on ? ' on' : '')} onClick={click} aria-label={on ? tx('Stoppen') : label} title={label}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
      </button>
      {err && <span className="mic-err">{err}</span>}
    </>
  );
  return (
    <span className="mic-wrap">
      <button type="button" className={'btn mic' + (small ? ' small' : '') + (on ? ' on' : '')} onClick={click} aria-label={label} title={label}>
        {on ? tx('Luistert… tik om te stoppen') : `🎤 ${label}`}
      </button>
      {err && <span className="mic-err">{err}</span>}
    </span>
  );
}
