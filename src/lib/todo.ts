import type { Account, Customer } from '../store';
import { quoteLines } from './stats';
import { changeOrders, orders, signedChanges } from '../screens/Offerte';
import { t } from './ui';

export interface Todo { id: string; text: string; sub?: string; to: string; doneAt?: number }
const DAY = 86400000;

/**
 * Wat de vakman nog moet doen, en wat hij de laatste dagen al deed (afgevinkt).
 * Alles komt uit de gegevens zelf: zodra iets gedaan is, vinkt het vanzelf af.
 */
export function todos(account: Account, customers: Customer[], cloud: boolean, now = Date.now(), autoRemind = false) {
  const open: Todo[] = [], done: Todo[] = [];
  const recent = (at?: number) => !!at && now - at < 3 * DAY;
  for (const c of customers) {
    const p = `/klant/${c.id}/profiel`;
    const q = c.quote;
    if (q && !q.signedAt && now - q.createdAt > 7 * DAY) open.push({ id: `volg-${c.id}`, text: t('Offerte opvolgen'), sub: t('{n} · {d} dagen geleden verstuurd', { n: c.name, d: Math.floor((now - q.createdAt) / DAY) }), to: `/klant/${c.id}/offerte` });
    if (!q?.signedAt) continue;
    const fresh = now - q.signedAt < 45 * DAY; // oudere werven niet meer opnieuw bovenhalen
    if (cloud) {
      if (!c.linkSentAt && !c.job?.doneAt && fresh) open.push({ id: `link-${c.id}`, text: t('Klantenpagina sturen'), sub: c.name, to: `/klant/${c.id}/offerte` });
      else if (recent(c.linkSentAt)) done.push({ id: `link-${c.id}`, text: t('Klantenpagina gestuurd'), sub: c.name, to: `/klant/${c.id}/offerte`, doneAt: c.linkSentAt });
    }
    const ords = orders(account, c, quoteLines(account, c));
    const orderDone = c.orderSentAt ?? (c.orderedAt && ords.every((o) => o.to) ? c.orderedAt : undefined);
    if (ords.length && !orderDone && !c.job?.doneAt && fresh) open.push({ id: `best-${c.id}`, text: t('Bestelling naar de leverancier mailen'), sub: c.name, to: `${p}?map=leverancier` });
    else if (recent(orderDone)) done.push({ id: `best-${c.id}`, text: t('Bestelling gemaild'), sub: c.name, to: `${p}?map=leverancier`, doneAt: orderDone });
    for (const ch of signedChanges(c)) {
      if (!ch.orderSentAt && !c.job?.doneAt && changeOrders(account, c, ch).length) open.push({ id: `chord-${ch.id}`, text: t('Aangepaste bestelling mailen'), sub: c.name, to: `${p}?map=leverancier` });
      else if (recent(ch.orderSentAt)) done.push({ id: `chord-${ch.id}`, text: t('Aangepaste bestelling gemaild'), sub: c.name, to: `${p}?map=leverancier`, doneAt: ch.orderSentAt });
    }
    if (!c.job && fresh) open.push({ id: `start-${c.id}`, text: t('Startdatum kiezen'), sub: c.name, to: `${p}?map=start` });
    const dep = c.invoices?.find((i) => i.kind === 'voorschot');
    if (dep && !dep.sentAt && !dep.paidAt && !dep.via && !account.books) open.push({ id: `vf-${c.id}`, text: t('Voorschotfactuur mailen'), sub: `${c.name} · ${dep.nr}`, to: `/factuur/${c.id}/${dep.nr}` });
    else if (dep && recent(dep.sentAt)) done.push({ id: `vf-${c.id}`, text: t('Voorschotfactuur verstuurd'), sub: c.name, to: `/factuur/${c.id}/${dep.nr}`, doneAt: dep.sentAt });
    if (c.job?.doneAt && !c.invoices?.some((i) => i.kind === 'eind')) open.push({ id: `ef-${c.id}`, text: t('Eindfactuur maken'), sub: c.name, to: `${p}?map=facturen` });
    for (const i of c.invoices ?? []) if (!i.paidAt && i.due < now && !(autoRemind && !i.via)) open.push({ id: `late-${i.nr}`, text: t('Herinnering sturen'), sub: t('{n} · {nr} · {d} dagen te laat', { n: c.name, nr: i.nr, d: Math.floor((now - i.due) / DAY) }), to: '/betalingen' });
    if (recent(c.closedMailAt)) done.push({ id: `afr-${c.id}`, text: t('Afrondingsrapport gemaild'), sub: c.name, to: `/afronding/${c.id}`, doneAt: c.closedMailAt });
  }
  return { open, done: done.sort((a, b) => b.doneAt! - a.doneAt!) };
}
