import type { TradeId } from '../data/trades';
import { useStore, type Account, type Customer } from '../store';
import { demoAccount, demoCustomers } from './demo';
import { setBundledSites } from './site';

/**
 * Alleen voor de oprichter (Beheer): de app bekijken zoals een vakman van een bepaalde sector hem ziet,
 * met verzonnen voorbeeldklanten. Zijn eigen gegevens worden eerst opzij gezet en daarna teruggezet;
 * zolang het voorbeeld open staat, gaat er niets naar de server (CloudSync wacht).
 */
const KEY = 'ayb-voorbeeld';
interface Saved { trade: TradeId; account: Account | null; customers: Customer[]; sub?: ReturnType<typeof useStore.getState>['sub'] }

const read = (): Saved | null => { try { const v = localStorage.getItem(KEY); return v ? JSON.parse(v) : null; } catch { return null; } };

export const previewTrade = (): TradeId | null => read()?.trade ?? null;
export const inPreview = () => !!read();

/** Voorbeeldhuizen (verzonnen wijk) in de app laden, zodat er geen echte woning op de luchtfoto komt. */
export function loadExampleSites() {
  const p = import('./demoSites').then((m) => m.loadDemoSite);
  setBundledSites(p);
  return p;
}

export async function startPreview(trade: TradeId) {
  await loadExampleSites();
  const s = useStore.getState();
  const old = read();
  const saved: Saved = old ? { ...old, trade } : { trade, account: s.account, customers: s.customers, sub: s.sub };
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { return false; }
  s.replace(demoAccount(trade), demoCustomers(trade));
  s.setSub({ plan: 'bedrijf', at: Date.now() }); // alles zichtbaar
  return true;
}

export function stopPreview() {
  const saved = read();
  if (!saved) return;
  const s = useStore.getState();
  if (saved.account) s.replace(saved.account, saved.customers); else s.reset();
  s.setSub(saved.sub);
  try { localStorage.removeItem(KEY); } catch { /* geen opslag */ }
}
