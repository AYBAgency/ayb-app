import { useStore } from '../store';
import { tradeById } from '../data/trades';
import { CloudCard } from '../components/CloudCard';

export function Account() {
  const a = useStore((s) => s.account)!;
  const reset = useStore((s) => s.reset);
  const rows: [string, string][] = [
    ['Naam', a.name], ['Bedrijf', a.company], [a.country === 'BE' ? 'Ondernemingsnummer' : 'KvK / btw', a.vat || '—'],
    ['E-mail', a.email || '—'], ['Telefoon', a.phone || '—'], ['Land', a.country === 'BE' ? 'België' : 'Nederland'],
    ['Vak', tradeById(a.trade)?.name ?? ''], ['Wat u doet', a.service],
  ];
  return (
    <>
      <div><div className="eyebrow">Bedrijf</div><h1>Account</h1></div>
      <div className="list">{rows.map(([k, v]) => <div key={k}><span className="muted">{k}</span><span style={{ textAlign: 'right' }}>{v}</span></div>)}</div>
      <CloudCard />
      <div><button className="btn" onClick={reset}>Opnieuw beginnen (alles wissen)</button></div>
    </>
  );
}
