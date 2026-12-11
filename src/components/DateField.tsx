import { t, uiLocale } from '../lib/ui';

/**
 * Datumveld dat er overal hetzelfde uitziet: de datum voluit in de taal van de app ("vrijdag 30 april 2027"),
 * netjes in het midden van het vak. Tikken opent de gewone datumkiezer van de iPhone of iPad.
 */
export function DateField({ value, onChange, min, small }: { value: string; onChange: (v: string) => void; min?: string; small?: boolean }) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : null;
  const text = d ? d.toLocaleDateString(uiLocale(), small ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : t('Kies een dag');
  return (
    <span className={'input date-field' + (small ? ' sm' : '')}>
      <span className="df-text">{text}</span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" /></svg>
      <input type="date" value={value} min={min} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label={text} />
    </span>
  );
}
