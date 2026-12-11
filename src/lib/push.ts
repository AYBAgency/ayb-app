import { Capacitor } from '@capacitor/core';
import { call } from '../sync/cloud';

/**
 * Pushmeldingen: dit toestel bij de server aanmelden (vakman of ploeg). Alleen in de echte iPhone/iPad-app.
 * De server stuurt pas iets zodra de Apple-pushsleutel is ingesteld.
 */
let done = '';
export async function registerPush(sessionToken: string) {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'ios' || done === sessionToken) return;
  done = sessionToken;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return;
    await PushNotifications.removeAllListeners();
    await PushNotifications.addListener('registration', (t) => {
      call<{ ready?: boolean }>('/push/register', { body: { token: t.value }, token: sessionToken }).then((r) => {
        // stuurt de server zelf de ochtendmelding, dan plant de app geen tweede
        try { if (r.ready) localStorage.setItem('ayb-push-actief', '1'); else localStorage.removeItem('ayb-push-actief'); } catch { /* geen opslag */ }
      }, () => {});
    });
    await PushNotifications.addListener('pushNotificationActionPerformed', (a) => { const to = (a.notification.data as { to?: string } | undefined)?.to; if (to?.startsWith('/')) location.hash = `#${to}`; });
    await PushNotifications.register();
  } catch { done = ''; }
}
