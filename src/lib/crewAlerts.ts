import { Capacitor } from '@capacitor/core';
import type { Weather } from './planning';
import { t } from './ui';

/** Een melding voor de ploeg: wanneer, wat en waarom. */
export interface CrewAlert { id: number; at: number; title: string; body: string; kind: 'regen' | 'wind' | 'vorst' | 'hitte' | 'onweer' }

/** Dakdekkers en tuin krijgen regen een uur op voorhand (afdekken duurt langer), anderen een halfuur. */
const RAIN_AHEAD: Record<string, number> = { dak: 60, tuin: 60, gevel: 60, grond: 60, zonwering: 60, aannemer: 60 };

/** Buitenwerk per vak: daken, ramen en deuren, tuin. Afwerking is binnenwerk: alleen vorst (droogtijden, gevels) en onweer. */
const OUTDOOR: Record<string, boolean> = { dak: true, ramen: true, tuin: true, afwerking: false, aannemer: true, renovatie: false, gevel: true, grond: true, schilder: true, vloer: false, zonwering: true };
// km/u: stellingen en grote panelen vanaf 50, grote ramen en ladders vanaf 60, kraan en graafmachine vanaf 70
const GUST: Record<string, number> = { dak: 50, ramen: 60, tuin: 70, afwerking: 999, aannemer: 60, renovatie: 999, gevel: 50, grond: 70, schilder: 60, vloer: 999, zonwering: 50 };

/**
 * Welke weermeldingen telt voor deze ploeg (per vak), voor de komende uren.
 * Elke melding komt 30 minuten op voorhand, of meteen als het al bijna zover is.
 */
export function crewAlerts(w: Weather, trade: string, place: string, now = Date.now()): CrewAlert[] {
  const out: CrewAlert[] = [];
  const before = (t0: number, min = 30) => Math.max(now + 5000, t0 - min * 60000);
  const hr = (t0: number) => `${new Date(t0).getHours()}:00`;
  const outdoor = OUTDOOR[trade] ?? true;
  const fut = w.hours.filter((h) => h.t > now - 30 * 60000);
  const storm = fut.find((h) => h.code >= 95);
  if (storm) out.push({ id: 101, kind: 'onweer', at: before(storm.t), title: t('Onweer op komst'), body: t('Rond {h} onweer bij {p}. Kom van het dak en de stellingen en berg elektrisch gereedschap op.', { h: hr(storm.t), p: place }) });
  const rain = fut.find((h) => h.pop >= 60);
  if (outdoor && rain && !(storm && storm.t <= rain.t)) {
    const ahead = RAIN_AHEAD[trade] ?? 30;
    const when = ahead === 60 ? t('Over een uur') : t('Over een halfuur');
    out.push({ id: 102, kind: 'regen', at: before(rain.t, ahead), title: t('Regen rond {h}', { h: hr(rain.t) }), body: trade === 'dak'
      ? t('{w} kans op regen bij {p}. Dek het open dak en de isolatie af.', { w: when, p: place })
      : trade === 'ramen' ? t('{w} kans op regen bij {p}. Sluit open gevelopeningen af en zet de kit niet in de regen.', { w: when, p: place })
      : trade === 'gevel' || trade === 'schilder' ? t('{w} kans op regen bij {p}. Geen verf, crepi of voegen meer aanbrengen en vers werk afdekken.', { w: when, p: place })
      : trade === 'zonwering' ? t('{w} kans op regen bij {p}. Elektrische aansluitingen droog houden en glas niet op een natte ondergrond plaatsen.', { w: when, p: place })
      : trade === 'grond' ? t('{w} kans op regen bij {p}. Sleuven en putten beveiligen tegen instorten en de werf modderveilig maken.', { w: when, p: place })
      : t('{w} kans op regen bij {p}. Dek vers beton, voegen en zand af.', { w: when, p: place }) });
    if (rain.t > now) out.push({ id: 106, kind: 'regen', at: rain.t, title: t('Het begint te regenen'), body: t('Nu regen verwacht bij {p}. Alles afgedekt?', { p: place }) });
  }
  const gust = fut.find((h) => h.gust >= (GUST[trade] ?? 999));
  if (gust) out.push({ id: 103, kind: 'wind', at: before(gust.t), title: t('Rukwind rond {h}', { h: hr(gust.t) }), body: trade === 'dak'
    ? t('Rukwind tot {g} km/u. Niet op het dak werken en losse platen en folie vastleggen.', { g: Math.round(gust.gust) })
    : t('Rukwind tot {g} km/u. Opgelet met grote ramen, panelen en ladders.', { g: Math.round(gust.gust) }) });
  const frost = fut.find((h) => h.temp <= 1);
  if (frost) out.push({ id: 104, kind: 'vorst', at: before(frost.t), title: t('Vorst rond {h}', { h: hr(frost.t) }), body: trade === 'dak'
    ? t('Rond {h} {v}°. Gladde pannen en ladders: pas op.', { h: hr(frost.t), v: Math.round(frost.temp) })
    : ['afwerking', 'renovatie', 'vloer', 'schilder', 'gevel'].includes(trade) ? t('Rond {h} {v}°. Geen pleister, chape of verf aan koude gevels of in onverwarmde ruimtes.', { h: hr(frost.t), v: Math.round(frost.temp) })
    : t('Rond {h} {v}°. Geen beton, mortel of kit verwerken onder 5°.', { h: hr(frost.t), v: Math.round(frost.temp) }) });
  const heat = fut.find((h) => h.temp >= 30);
  if (outdoor && heat) out.push({ id: 105, kind: 'hitte', at: before(heat.t), title: t('Hitte rond {h}', { h: hr(heat.t) }), body: t('{v}° verwacht. Drink genoeg, las pauzes in de schaduw in en vermijd het middaguur op het dak.', { v: Math.round(heat.temp) }) });
  return out.sort((a, b) => a.at - b.at);
}

/** Plant de meldingen op de telefoon van de ploeg (ook als de app dicht is). Werkt alleen in de echte app. */
export async function scheduleCrewAlerts(alerts: CrewAlert[]) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted' && (await LocalNotifications.requestPermissions()).display !== 'granted') return;
    await LocalNotifications.cancel({ notifications: [101, 102, 103, 104, 105, 106].map((id) => ({ id })) });
    if (alerts.length) await LocalNotifications.schedule({ notifications: alerts.map((a) => ({ id: a.id, title: a.title, body: a.body, schedule: { at: new Date(a.at), allowWhileIdle: true } })) });
  } catch { /* geen meldingen mogelijk */ }
}
