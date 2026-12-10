import { Capacitor } from '@capacitor/core';
import type { Account, Customer } from '../store';
import { crewsOf, jobDays, midnight } from './planning';
import { t } from './ui';

const DAY = 86400000;

/** Volgende werkdag om 7:00 (vandaag als het nog geen 7 uur is). */
export function nextMorning(now = Date.now(), hour = 7) {
  let d = new Date(now); d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d = new Date(d.getTime() + DAY);
  while (d.getDay() === 0 || d.getDay() === 6) d = new Date(d.getTime() + DAY);
  return d.getTime();
}

/** Wat de vakman die dag te wachten staat: werven per ploeg, starts, opvolgingen en te late facturen. */
export function morningBrief(account: Account, customers: Customer[], at: number) {
  const day = midnight(at);
  const crews = crewsOf(account);
  const sites = customers.filter((c) => c.job && !c.job.doneAt && jobDays(c.job).includes(day));
  const starts = sites.filter((c) => midnight(c.job!.start) === day);
  const toFollow = customers.filter((c) => c.quote && !c.quote.signedAt && c.quote.createdAt < at - 7 * DAY);
  const late = customers.flatMap((c) => c.invoices ?? []).filter((i) => !i.paidAt && i.due < at);
  const lines = [
    ...sites.slice(0, 4).map((c) => `• ${crews.find((x) => x.id === c.job!.crewId)?.name ?? ''}: ${c.address}, ${c.city}${starts.includes(c) ? ` (${t('start')})` : ''}`),
    ...(sites.length > 4 ? [t('• en nog {n} werven', { n: sites.length - 4 })] : []),
    ...(toFollow.length ? [t('• {n} offertes opvolgen', { n: toFollow.length })] : []),
    ...(late.length ? [t('• {n} facturen te laat', { n: late.length })] : []),
  ];
  const title = sites.length ? t('Vandaag: {n} werven', { n: sites.length }) : t('Uw dag bij AYB');
  return { title, body: lines.length ? lines.join('\n') : t('Geen werven gepland vandaag. Tijd voor nieuwe offertes?'), empty: !lines.length };
}

/** Plant de ochtendmelding voor de vakman (alleen in de echte app). Elke keer opnieuw, met de laatste planning. */
export async function scheduleMorning(account: Account, customers: Customer[]) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: 201 }] });
    if (account.morning === false) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted' && (await LocalNotifications.requestPermissions()).display !== 'granted') return;
    const at = nextMorning();
    const b = morningBrief(account, customers, at);
    await LocalNotifications.schedule({ notifications: [{ id: 201, title: b.title, body: b.body, largeBody: b.body, schedule: { at: new Date(at), allowWhileIdle: true } }] });
  } catch { /* geen meldingen mogelijk */ }
}
