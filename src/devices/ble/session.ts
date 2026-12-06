/**
 * Eén verbinding met een Bluetooth-laser, los van het merk.
 *
 * 1. Diensten van de laser opvragen.
 * 2. Het passende protocol kiezen (Leica, Bosch, Mileseey, Stanley, …).
 * 3. Abonneren op de meetberichten, de "handdruk" sturen, en elke meting doorgeven.
 * 4. Onbekende laser? Dan luisteren we naar alles, herkennen we tekst met een getal,
 *    en kan de vakman de laser één keer "aanleren" (zie learn.ts).
 *
 * De Bluetooth zelf zit achter GattLink, zodat dit met gesimuleerde lasers getest kan worden.
 */
import type { Measurement } from '../types';
import { fullUuid, matchProtocol, toHex, type Channel, type Decoder, type GattService, type LaserProtocol, type Reading } from './protocols';
import { applyRecipe, bestRecipe, confirmRecipes, findRecipes, learnedFor, saveLearned, type Recipe } from './learn';
import { t as tx } from '../../lib/ui';

export interface GattLink {
  getServices(): Promise<GattService[]>;
  subscribe(service: string, char: string, cb: (d: Uint8Array) => void): Promise<void>;
  write(service: string, char: string, data: Uint8Array, withoutResponse: boolean): Promise<void>;
  read(service: string, char: string): Promise<Uint8Array>;
  disconnect(): Promise<void>;
}

export interface Packet { service: string; char: string; bytes: Uint8Array; at: number }
export type LearnResult = { status: 'klaar'; recipe: Recipe } | { status: 'nog-eens' } | { status: 'niet-gevonden' };

export interface LaserSession {
  name: string;
  protocol: LaserProtocol | null;
  /** true als de laser zijn formaat al kent (merk of aangeleerd) */
  understood(): boolean;
  /** true als de app zelf een meting kan starten */
  canTrigger: boolean;
  onReading(cb: (m: Measurement) => void): () => void;
  onWarning(cb: (w: string) => void): () => void;
  /** Start een meting (indien mogelijk) en wacht op de volgende maat. */
  measure(timeoutMs?: number): Promise<Measurement>;
  /** Leermodus: de maat die op het scherm van de laser staat, in meter. */
  learn(meters: number): LearnResult;
  packets(): Packet[];
  report(): string;
  close(): Promise<void>;
}

/** Tekst die duidelijk een maat is ("3.482", "3,482 m", "3482mm"), geen batterij of teller. */
function genericText(d: Uint8Array): number | null {
  const t = String.fromCharCode(...Array.from(d)).replace(/[^\x20-\x7e]/g, ' ').trim().toLowerCase();
  const m = t.match(/^(?:[a-z]*[:=]\s*)?(\d{1,3}[.,]\d{1,4})\s*m?$/) ?? null;
  if (m) { const v = parseFloat(m[1].replace(',', '.')); return v >= 0.02 && v <= 300 ? v : null; }
  const mm = t.match(/^(\d{2,6})\s*mm$/);
  if (mm) { const v = parseInt(mm[1], 10) / 1000; return v >= 0.02 && v <= 300 ? v : null; }
  return null;
}

export async function openSession(link: GattLink, name: string, opts: { pollMs?: number } = {}): Promise<LaserSession> {
  const services = await link.getServices();
  const hit = matchProtocol(services, name);
  const protocol = hit?.protocol ?? null;
  const channel: Channel | null = hit?.channel ?? null;
  const decoder: Decoder | null = protocol ? protocol.newDecoder() : null;
  let recipe: Recipe | null = learnedFor(name)?.recipe ?? null;

  const readers = new Set<(m: Measurement) => void>();
  const warners = new Set<(w: string) => void>();
  const log: Packet[] = [];
  let lastPoll = '';
  let timer: ReturnType<typeof setInterval> | undefined;
  let learning: { candidates: Recipe[]; after: number } | null = null;
  const source = protocol?.id ?? 'bt-direct';

  const emit = (r: Reading) => {
    if (r.distance == null) return;
    const m: Measurement = { distance: r.distance, at: Date.now(), source };
    if (r.angleV != null) m.angleV = r.angleV;
    readers.forEach((cb) => cb(m));
  };

  const handle = (service: string, char: string, bytes: Uint8Array) => {
    log.push({ service, char, bytes, at: Date.now() });
    if (log.length > 60) log.shift();
    if (decoder) {
      const res = decoder.decode(char, bytes);
      if (res?.warning) warners.forEach((cb) => cb(res.warning!));
      if (res?.reading) emit(res.reading);
      return;
    }
    if (recipe) { const v = applyRecipe(recipe, char, bytes); if (v != null) emit({ distance: v }); return; }
    const v = genericText(bytes);
    if (v != null) emit({ distance: v });
  };

  const props = (svc: string, ch: string) => services.find((s) => fullUuid(s.uuid) === fullUuid(svc))?.characteristics.find((c) => fullUuid(c.uuid) === fullUuid(ch));

  if (protocol && channel) {
    for (const ch of channel.listen) {
      const p = props(channel.service, ch);
      if (!p || !(p.notify || p.indicate)) continue;
      await link.subscribe(channel.service, ch, (d) => handle(channel.service, fullUuid(ch), d));
    }
    for (const ch of channel.readOnce ?? []) {
      if (props(channel.service, ch)?.read) {
        try { handle(channel.service, fullUuid(ch), await link.read(channel.service, ch)); } catch { /* niet leesbaar: geen probleem */ }
      }
    }
    if (channel.command && protocol.handshake) {
      const p = props(channel.service, channel.command);
      if (p) for (const h of protocol.handshake) await link.write(channel.service, channel.command, h, !!p.writeWithoutResponse && !p.write);
    }
    if (channel.poll) {
      const poll = channel.poll;
      timer = setInterval(async () => {
        try {
          const d = await link.read(channel.service, poll);
          const hex = toHex(d);
          if (hex === lastPoll) return; // zelfde maat als vorige keer
          lastPoll = hex;
          handle(channel.service, fullUuid(poll), d);
        } catch { /* even geen antwoord */ }
      }, opts.pollMs ?? 800);
    }
  } else {
    // Onbekende laser: luister naar alles wat berichten kan sturen.
    for (const s of services) {
      for (const c of s.characteristics) {
        if (!(c.notify || c.indicate)) continue;
        try { await link.subscribe(s.uuid, c.uuid, (d) => handle(fullUuid(s.uuid), fullUuid(c.uuid), d)); } catch { /* overslaan */ }
      }
    }
  }

  const commandProps = channel?.command ? props(channel.service, channel.command) : undefined;
  const canTrigger = !!(protocol?.trigger && commandProps && (commandProps.write || commandProps.writeWithoutResponse));

  const session: LaserSession = {
    name,
    protocol,
    canTrigger,
    understood: () => !!protocol || !!recipe,
    onReading(cb) { readers.add(cb); return () => readers.delete(cb); },
    onWarning(cb) { warners.add(cb); return () => warners.delete(cb); },
    measure(timeoutMs = 60000) {
      return new Promise<Measurement>((resolve, reject) => {
        const t = setTimeout(() => { off(); reject(new Error(tx('Geen meting ontvangen. Druk op de meetknop van uw laser.'))); }, timeoutMs);
        const off = session.onReading((m) => { clearTimeout(t); off(); resolve(m); });
        if (canTrigger && channel?.command) {
          void link.write(channel.service, channel.command, protocol!.trigger!, !!commandProps?.writeWithoutResponse && !commandProps?.write).catch(() => { /* dan maar met de knop */ });
        }
      });
    },
    learn(meters) {
      const recent = log.filter((p) => Date.now() - p.at < 30000 && (!learning || p.at > learning.after)).reverse();
      if (!learning) {
        const candidates = recent.flatMap((p) => findRecipes(p.char, p.bytes, meters).map((r) => ({ ...r, service: p.service })));
        if (!candidates.length) return { status: 'niet-gevonden' };
        learning = { candidates, after: recent[0].at };
        return { status: 'nog-eens' };
      }
      const left = learning.candidates.filter((r) => recent.some((p) => confirmRecipes([r], p.char, p.bytes, meters).length));
      if (!left.length) { learning = null; return { status: 'niet-gevonden' }; }
      const best = bestRecipe(left)!;
      learning = null;
      recipe = best;
      const svc = log.find((p) => p.char === best.char)?.service ?? '';
      saveLearned({ name, service: svc, recipe: best });
      return { status: 'klaar', recipe: best };
    },
    packets: () => [...log],
    report() {
      const lines = [
        `Laser: ${name}`,
        `Herkend als: ${protocol ? `${protocol.brand} (${protocol.id})` : recipe ? 'aangeleerd' : 'onbekend'}`,
        'Diensten:',
        ...services.map((s) => `  ${s.uuid}: ${s.characteristics.map((c) => `${c.uuid.slice(4, 8)}[${['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter((k) => c[k as keyof typeof c]).join(',')}]`).join(' ')}`),
        'Laatste berichten:',
        ...log.slice(-20).map((p) => `  ${new Date(p.at).toISOString().slice(11, 23)} ${p.char.slice(4, 8)}: ${toHex(p.bytes)}`),
      ];
      return lines.join('\n');
    },
    async close() {
      clearInterval(timer);
      readers.clear();
      warners.clear();
      await link.disconnect().catch(() => { /* al weg */ });
    },
  };
  return session;
}
