import { Capacitor } from '@capacitor/core';
import type { Account, Customer } from '../store';
import { crewsOf, jobDays, midnight } from './planning';
import { t } from './ui';
import { setupSteps } from './setup';
import { effective } from './plans';

const DAY = 86400000;

/** Volgende werkdag op het gekozen uur (standaard 7:00; vandaag als dat uur nog moet komen). */
export function nextMorning(now = Date.now(), hour = 7) {
  let d = new Date(now); d.setHours(hour, 0, 0, 0);
  if (d.getTime() <= now) d = new Date(d.getTime() + DAY);
  while (d.getDay() === 0 || d.getDay() === 6) d = new Date(d.getTime() + DAY);
  return d.getTime();
}

/** Wat de vakman die dag te wachten staat: werven per ploeg, starts, opvolgingen en te late facturen. */
export function morningBrief(account: Account, customers: Customer[], at: number, plan?: string | null) {
  const day = midnight(at);
  const crews = crewsOf(account);
  const sites = customers.filter((c) => c.job && !c.job.doneAt && jobDays(c.job).includes(day));
  const starts = sites.filter((c) => midnight(c.job!.start) === day);
  const toFollow = customers.filter((c) => c.quote && !c.quote.signedAt && c.quote.createdAt < at - 7 * DAY);
  const late = customers.flatMap((c) => c.invoices ?? []).filter((i) => !i.paidAt && i.due < at);
  const setup = setupSteps(account, plan).filter((s) => !s.done).length;
  const lines = [
    ...sites.slice(0, 4).map((c) => `• ${crews.find((x) => x.id === c.job!.crewId)?.name ?? ''}: ${c.address}, ${c.city}${starts.includes(c) ? ` (${t('start')})` : ''}`),
    ...(sites.length > 4 ? [t('• en nog {n} werven', { n: sites.length - 4 })] : []),
    ...(toFollow.length ? [t('• {n} offertes opvolgen', { n: toFollow.length })] : []),
    ...(late.length ? [t('• {n} facturen te laat', { n: late.length })] : []),
    ...(setup ? [t('• {n} stappen om uw account in orde te zetten', { n: setup })] : []),
  ];
  const ai = effective(plan) === 'bedrijf' && (toFollow.length + late.length + setup > 0);
  if (ai) lines.push(t('Tik hier en laat de AYB-assistent alles in orde zetten.'));
  const title = sites.length ? t('Vandaag: {n} werven', { n: sites.length }) : t('Uw dag bij AYB');
  return { title, body: lines.length ? lines.join('\n') : t('Geen werven gepland vandaag. Tijd voor nieuwe offertes?'), empty: !lines.length, to: ai ? '/?assistent=1' : '/' };
}

/** Plant de ochtendmelding voor de vakman (alleen in de echte app). Elke keer opnieuw, met de laatste planning. */
let tapped = false;
export async function scheduleMorning(account: Account, customers: Customer[], plan?: string | null) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!tapped) { tapped = true; await LocalNotifications.addListener('localNotificationActionPerformed', (a) => { const to = (a.notification.extra as { to?: string } | undefined)?.to; if (to?.startsWith('/')) location.hash = `#${to}`; }); }
    await LocalNotifications.cancel({ notifications: [{ id: 201 }] });
    if (account.morning === false) return;
    try { if (localStorage.getItem('ayb-push-actief')) return; } catch { /* geen opslag */ } // de server stuurt ze
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted' && (await LocalNotifications.requestPermissions()).display !== 'granted') return;
    const at = nextMorning(Date.now(), account.morningHour ?? 7);
    const b = morningBrief(account, customers, at, plan);
    await LocalNotifications.schedule({ notifications: [{ id: 201, title: b.title, body: b.body, largeBody: b.body, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { to: b.to } }] });
  } catch { /* geen meldingen mogelijk */ }
}
