import { useEffect, useRef, useState } from 'react';
import { registerPush } from '../lib/push';
import { useStore } from '../store';
import { call, cloudOn, owner, snapshotOf, ApiError } from '../sync/cloud';
import type { Ev } from '../sync/events';
import { t as tx } from '../lib/ui';
import { inPreview } from '../lib/preview';

/**
 * Houdt de app van de vakman gelijk met de server (alleen als hij online aangemeld is):
 * - bewaart elke wijziging (na 2 s rust) op de server;
 * - haalt elke 20 s op wat de ploeg en de klanten deden, en wat het facturatieprogramma meldt (verstuurd, betaald).
 * Zelf verstuurt AYB niets: facturen en herinneringen vertrekken uit het facturatieprogramma van de vakman,
 * andere berichten uit zijn eigen mail- of sms-app.
 */
export function CloudSync() {
  const [toast, setToast] = useState('');
  const busy = useRef(false);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 6000); };

  useEffect(() => {
    if (!cloudOn) return;
    let timer = 0;
    const upload = async () => {
      const s = owner.get(); const { account, customers } = useStore.getState();
      if (!s || !account || busy.current || inPreview()) return; // voorbeeld van een sector: nooit opslaan
      busy.current = true;
      try {
        const r = await call<{ rev: number }>('/state', { method: 'PUT', body: { rev: s.rev, seen: s.seen, ...snapshotOf(account, customers) }, token: s.token });
        owner.set({ ...owner.get()!, rev: r.rev, savedAt: Date.now() });
      } catch (e) {
        if ((e as ApiError).status === 409) { // een ander toestel was sneller: het laatste woord voor dit toestel
          const r = await call<{ rev?: number }>('/state', { token: s.token }).catch(() => ({ rev: s.rev }));
          owner.set({ ...owner.get()!, rev: r.rev ?? s.rev }); timer = window.setTimeout(upload, 500);
        }
      } finally { busy.current = false; }
    };
    const pull = async () => {
      const s = owner.get();
      if (!s || inPreview()) return; // meldingen wachten tot de oprichter terug in zijn eigen account is
      try {
        const list = await call<{ id: number; ev: Ev }[]>(`/events?since=${s.seen}`, { token: s.token });
        if (!list.length) return;
        for (const x of list) useStore.getState().apply(x.ev);
        owner.set({ ...owner.get()!, seen: list[list.length - 1].id });
        say(message(list.map((x) => x.ev)));
      } catch { /* geen internet: later opnieuw */ }
    };
    const unsub = useStore.subscribe(() => { clearTimeout(timer); timer = window.setTimeout(upload, 2000); });
    const poll = setInterval(pull, 8000); // een handtekening via de klantlink staat er binnen enkele seconden
    // pakket van de vakman (wordt op de website gekozen); alleen bewaren als het veranderde
    const pkg = async () => {
      const s = owner.get();
      if (!s || inPreview()) return;
      try {
        const r = await call<{ plan: null | { id?: string }; trialEnds?: number }>('/abonnement', { token: s.token });
        const plan = r.plan?.id ?? null, old = useStore.getState().sub;
        if (!old || old.plan !== plan || old.trialEnds !== r.trialEnds) useStore.getState().setSub({ plan, trialEnds: r.trialEnds, at: Date.now() });
      } catch { /* geen internet: het laatst gekende pakket blijft */ }
    };
    const vis = () => { if (document.visibilityState === 'visible') { pull(); pkg(); } };
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', pull);
    pull(); upload(); pkg();
    { const s = owner.get(); if (s) registerPush(s.token); } // pushmeldingen op dit toestel
    return () => { unsub(); clearInterval(poll); clearTimeout(timer); document.removeEventListener('visibilitychange', vis); removeEventListener('online', pull); };
  }, []);

  // mail- en sms-knoppen in de hele app: via de server
  return toast ? <div className="toast big" role="status">{toast}</div> : null;
}

function message(evs: Ev[]) {
  const name = (cid: string) => useStore.getState().customers.find((c) => c.id === cid)?.name ?? tx('een klant');
  if (evs.length > 1) return tx('{length} nieuwe meldingen', { length: evs.length });
  const e = evs[0];
  if (e.t === 'closed') return tx('Afrondingsrapport gemaild naar {v}', { v: name(e.cid) });
  if (e.t === 'paid') return tx('{v} heeft factuur {nr} betaald', { v: name(e.cid), nr: e.nr });
  if (e.t === 'sent') return tx('Factuur {nr} verstuurd{v}', { nr: e.nr, v: e.via ? tx(' via {via}', { via: e.via }) : '' });
  if (e.t === 'sign-quote') return tx('{v} heeft de offerte getekend', { v: name(e.cid) });
  return tx('Nieuw van de ploeg of een klant');
}
