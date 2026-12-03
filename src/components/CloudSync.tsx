import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { call, cloudOn, owner, parseHref, sendVia, snapshotOf, ApiError } from '../sync/cloud';
import type { Ev } from '../sync/events';
import { invoiceMail } from '../lib/invoice';
import { smsLink } from '../lib/planning';

/**
 * Houdt de app van de vakman gelijk met de server (alleen als hij online aangemeld is):
 * - bewaart elke wijziging (na 2 s rust) op de server;
 * - haalt elke 20 s op wat de ploeg en de klanten deden;
 * - stuurt mails en sms via de server in plaats van het eigen mailprogramma;
 * - stuurt vanzelf de voorschotfactuur na een handtekening en de sms met de startdatum na het inplannen.
 */
export function CloudSync() {
  const [toast, setToast] = useState('');
  const busy = useRef(false);
  const started = useRef(Date.now());
  const remote = useRef(false); // wijzigingen van de server: die verstuurt zelf de mails
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(''), 2600); };

  useEffect(() => {
    if (!cloudOn) return;
    let timer = 0;
    const upload = async () => {
      const s = owner.get(); const { account, customers } = useStore.getState();
      if (!s || !account || busy.current) return;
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
      if (!s) return;
      try {
        const list = await call<{ id: number; ev: Ev }[]>(`/events?since=${s.seen}`, { token: s.token });
        if (!list.length) return;
        remote.current = true;
        try { for (const x of list) useStore.getState().apply(x.ev); } finally { remote.current = false; }
        owner.set({ ...owner.get()!, seen: list[list.length - 1].id });
        say(list.length === 1 ? 'Nieuw van de ploeg of een klant' : `${list.length} nieuwe meldingen van ploeg of klanten`);
      } catch { /* geen internet: later opnieuw */ }
    };
    const unsub = useStore.subscribe(() => { clearTimeout(timer); timer = window.setTimeout(upload, 2000); });
    const poll = setInterval(pull, 20000);
    const vis = () => document.visibilityState === 'visible' && pull();
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', pull);
    pull(); upload();
    return () => { unsub(); clearInterval(poll); clearTimeout(timer); document.removeEventListener('visibilitychange', vis); removeEventListener('online', pull); };
  }, []);

  // mail- en sms-knoppen in de hele app: via de server
  useEffect(() => {
    if (!cloudOn) return;
    const onClick = async (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a') as HTMLAnchorElement | null;
      const href = a?.getAttribute('href') ?? '';
      if (!owner.get() || !/^(mailto|sms):/.test(href)) return;
      const m = parseHref(href);
      if (!m || !m.to) return; // geen adres: dan kiest de vakman zelf in zijn mailprogramma
      e.preventDefault();
      const ok = await sendVia(m.kind, m.to, m.body, m.subject);
      if (ok) say(m.kind === 'sms' ? `Sms verstuurd naar ${m.to}` : `Mail verstuurd naar ${m.to}`);
      else location.href = href;
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  // vanzelf versturen
  useEffect(() => {
    if (!cloudOn) return;
    return useStore.subscribe((s, prev) => {
      const a = s.account;
      if (!a || !owner.get() || remote.current) return;
      for (const c of s.customers) {
        const p = prev.customers.find((x) => x.id === c.id);
        if (!p) continue;
        // nieuwe factuur (na de handtekening of "werf is af")
        if (a.auto?.mail !== false && c.email) for (const inv of c.invoices ?? []) {
          if (inv.sentAt || inv.at < started.current || p.invoices?.some((x) => x.nr === inv.nr)) continue;
          const m = parseHref(invoiceMail(a, c, inv))!;
          sendVia('mail', m.to, m.body, m.subject).then((ok) => { if (ok) { useStore.getState().updateCustomer(c.id, { invoices: useStore.getState().customers.find((x) => x.id === c.id)!.invoices!.map((i) => (i.nr === inv.nr ? { ...i, sentAt: Date.now() } : i)) }); say(`Factuur ${inv.nr} gemaild naar ${c.email}`); } });
        }
        // net ingepland: sms met de startdatum
        if (a.auto?.sms !== false && c.phone && c.job && !p.job && !c.job.smsAt) {
          const m = parseHref(smsLink(a, c, c.job))!;
          sendVia('sms', m.to, m.body).then((ok) => { if (ok) { const j = useStore.getState().customers.find((x) => x.id === c.id)?.job; if (j) useStore.getState().updateCustomer(c.id, { job: { ...j, smsAt: Date.now() } }); say(`Sms met de startdatum naar ${c.name}`); } });
        }
      }
    });
  }, []);

  return toast ? <div className="toast">{toast}</div> : null;
}
