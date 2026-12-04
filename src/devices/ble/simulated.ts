/**
 * Gesimuleerde Bluetooth-lasers. Ze gedragen zich byte voor byte zoals de echte toestellen
 * (volgens de openbare beschrijvingen), zodat we alles kunnen testen zonder laser.
 */
import { BOSCH_CHANNELS, LEICA, boschFrame, fullUuid, type GattService } from './protocols';
import type { GattLink } from './session';

export interface SimLaser {
  name: string;
  link: GattLink;
  /** De vakman drukt op de meetknop. */
  press(meters: number, angleDeg?: number): void;
  /** Wat de app naar de laser schreef. */
  written: Uint8Array[];
  connected(): boolean;
}

type Sub = (d: Uint8Array) => void;
function base(services: GattService[], onWrite?: (c: string, d: Uint8Array) => void, onRead?: (c: string) => Uint8Array) {
  const subs = new Map<string, Sub[]>();
  const written: Uint8Array[] = [];
  let open = true;
  const link: GattLink = {
    getServices: async () => services,
    subscribe: async (_s, c, cb) => { const k = fullUuid(c); subs.set(k, [...(subs.get(k) ?? []), cb]); },
    write: async (_s, c, d) => { written.push(d); onWrite?.(fullUuid(c), d); },
    read: async (_s, c) => onRead?.(fullUuid(c)) ?? new Uint8Array(),
    disconnect: async () => { open = false; },
  };
  const notify = (c: string, d: Uint8Array) => { if (open) subs.get(fullUuid(c))?.forEach((cb) => cb(d)); };
  return { link, notify, written, connected: () => open };
}

const f32 = (v: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); return b; };
const svc = (uuid: string, chars: { uuid: string; notify?: boolean; indicate?: boolean; read?: boolean; write?: boolean; writeWithoutResponse?: boolean }[]): GattService => ({ uuid, characteristics: chars });

export function simLeica(name = 'DISTO D2 1234567', unit = 0): SimLaser {
  const press = (m: number, a?: number) => {
    if (a != null) sim.notify(LEICA.inclination, f32((a * Math.PI) / 180));
    sim.notify(LEICA.distance, f32(m));
  };
  const sim = base([svc(LEICA.service, [
    { uuid: LEICA.distance, indicate: true },
    { uuid: LEICA.distanceUnit, indicate: true, read: true },
    { uuid: LEICA.inclination, indicate: true },
    { uuid: LEICA.inclinationUnit, indicate: true, read: true },
    { uuid: LEICA.command, write: true },
  ])], (c, d) => { if (c === LEICA.command && String.fromCharCode(...d) === 'g') press(2.345); },
  (c) => (c === LEICA.distanceUnit ? Uint8Array.from([unit, 0]) : new Uint8Array(2)));
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}

/** variant 0 = PLR/GLM nieuw, 1 = GLM 50 C/100 C, 2 = AdvancedDistance (FDE8). split = bericht in twee stukken. */
export function simBosch(name = 'PLR 40 C', variant = 0, split = false): SimLaser {
  const ch = BOSCH_CHANNELS[variant];
  const c = ch.listen[0];
  let synced = false;
  let counter = 0;
  const ref: { sim?: ReturnType<typeof base> } = {};
  const send = (type: number, v: number) => {
    counter++;
    const payload = [type & 0xff, type >> 8, counter & 0xff, counter >> 8, ...f32(v), 0, 0, 0, 0, 0, 0, 0, 0];
    const frame = boschFrame(0x55, payload);
    if (split) { ref.sim!.notify(c, frame.slice(0, 9)); ref.sim!.notify(c, frame.slice(9)); } else ref.sim!.notify(c, frame);
  };
  const press = (m: number, a?: number) => {
    if (!synced) return; // zonder handdruk stuurt de laser niets
    if (a != null) send(0x21, a);
    send(0x06, m);
  };
  const sim = ref.sim = base([svc(ch.service, [{ uuid: c, notify: true, indicate: variant === 1, writeWithoutResponse: true, write: variant === 1 }])], (_c, d) => {
    const hex = Array.from(d).join(',');
    if (hex === '192,85,2,1,0,26') { synced = true; sim.notify(c, Uint8Array.from([0x00, 0x10, 0x02, 0x00, 0x07])); }
    if (hex === '192,64,0,238') press(3.21);
  });
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}

export function simMileseey(name = 'Mileseey P7', feet = false): SimLaser {
  const sim = base([svc(fullUuid('ffb0'), [{ uuid: fullUuid('ffb1'), write: true }, { uuid: fullUuid('ffb2'), notify: true }])]);
  const press = (m: number) => sim.notify(fullUuid('ffb2'), new TextEncoder().encode(feet ? `${(m * 3.2808).toFixed(2)}ft` : `${m.toFixed(3)}m`));
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}

export function simStanley(name = 'TLM99s'): SimLaser {
  let value = '';
  const sim = base([svc(fullUuid('fff0'), [{ uuid: fullUuid('fff1'), read: true }])], undefined, () => new TextEncoder().encode(value));
  const press = (m: number) => {
    const mm = Math.round(m * 1000).toString(16).padStart(4, '0');
    value = `[10010002${mm.slice(2, 4)}${mm.slice(0, 2)}7f]`;
  };
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}

/**
 * Een merkloze laser met een formaat dat nergens beschreven is:
 * AA 01 <mm als u32 little-endian> <teller> 55, plus een batterijkenmerk dat "85" stuurt.
 */
export function simUnknown(name = 'LDM-X 40'): SimLaser {
  let n = 0;
  const sim = base([
    svc(fullUuid('ffe0'), [{ uuid: fullUuid('ffe1'), notify: true, writeWithoutResponse: true }]),
    svc(fullUuid('180f'), [{ uuid: fullUuid('2a19'), notify: true, read: true }]),
  ]);
  const press = (m: number) => {
    const mm = Math.round(m * 1000);
    sim.notify(fullUuid('2a19'), new TextEncoder().encode('85'));
    sim.notify(fullUuid('ffe1'), Uint8Array.from([0xaa, 0x01, mm & 0xff, (mm >> 8) & 0xff, (mm >> 16) & 0xff, mm >>> 24, n++ & 0xff, 0x55]));
  };
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}

/** Een merkloze laser die gewoon tekst stuurt, zoals veel goedkope modellen. */
export function simTextLaser(name = 'Laser 50m'): SimLaser {
  const sim = base([svc('6e400001-b5a3-f393-e0a9-e50e24dcca9e', [{ uuid: '6e400003-b5a3-f393-e0a9-e50e24dcca9e', notify: true }])]);
  const press = (m: number) => sim.notify('6e400003-b5a3-f393-e0a9-e50e24dcca9e', new TextEncoder().encode(`D: ${m.toFixed(3)}m\r\n`));
  return { name, link: sim.link, press, written: sim.written, connected: sim.connected };
}
