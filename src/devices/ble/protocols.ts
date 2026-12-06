import { t as tx } from '../../lib/ui';
/**
 * Bluetooth-protocollen van lasermeters.
 *
 * Elk merk praat op zijn eigen manier over Bluetooth Low Energy (BLE). Dit bestand
 * vertaalt de ruwe bytes naar een maat in meter. Het bevat geen Bluetooth-code zelf,
 * zodat alles getest kan worden met gesimuleerde lasers (zie simulated.ts).
 *
 * Bronnen (allemaal openbaar, door anderen op echte toestellen bevestigd):
 * - Leica DISTO: dienst 3ab10100-…, afstand als float32 in meter. Bevestigd op D110 en
 *   D810 (CaveSurvey, open source). Officieel: Leica DISTO SDK via het Leica-partnerprogramma.
 * - Bosch GLM/PLR: "MT-protocol" met frames C0 … + CRC-8 (poly 0xA6, start 0xAA).
 *   Bevestigd op PLR 30 C en AdvancedDistance 50C. Officieel: Bosch GLM/PLR App Kit.
 * - Mileseey en klonen (Hersch, Suaoki, …): dienst FFB0, tekst zoals "3.482m".
 *   Bevestigd op P7, T7, D5T, M120 (CaveSurvey).
 * - Stanley TLM99s: dienst FFF0, tekst "10010002LLHHXX" met de maat in mm.
 * - Alle andere lasers: tekst met een getal wordt herkend, en anders leert de app
 *   het formaat met één controlemeting (zie learn.ts).
 */

export interface Reading { distance?: number; angleV?: number }
export interface DecodeResult { reading?: Reading; warning?: string }
export interface Decoder { decode(charUuid: string, data: Uint8Array): DecodeResult | null }

export interface GattChar {
  uuid: string;
  notify?: boolean; indicate?: boolean; read?: boolean; write?: boolean; writeWithoutResponse?: boolean;
}
export interface GattService { uuid: string; characteristics: GattChar[] }

/** Waar de laser zijn metingen verstuurt. */
export interface Channel {
  service: string;
  /** kenmerken waarop we ons abonneren (notify/indicate) */
  listen: string[];
  /** kenmerken die we eenmaal lezen bij verbinden (bv. eenheid) */
  readOnce?: string[];
  /** kenmerk dat we regelmatig lezen als de laser zelf niets stuurt */
  poll?: string;
  /** kenmerk voor opdrachten (meten op afstand, verbinding openen) */
  command?: string;
}

export interface LaserProtocol {
  /** id van de adapter in registry.ts */
  id: string;
  brand: string;
  models: string;
  /** namen waarmee de laser zich bekend maakt */
  names: RegExp;
  channels: Channel[];
  /** bytes die na het verbinden naar het opdrachtkenmerk gaan */
  handshake?: Uint8Array[];
  /** meten vanaf de tablet (als de laser dat kent) */
  trigger?: Uint8Array;
  newDecoder(): Decoder;
  /** op welke toestellen anderen dit al bevestigd hebben */
  confirmedOn: string;
}

/** "fde8" of "0xFDE8" → volledige 128-bit UUID in kleine letters. */
export function fullUuid(u: string): string {
  const s = u.toLowerCase().replace(/^0x/, '');
  if (/^[0-9a-f]{4}$/.test(s)) return `0000${s}-0000-1000-8000-00805f9b34fb`;
  if (/^[0-9a-f]{8}$/.test(s)) return `${s}-0000-1000-8000-00805f9b34fb`;
  return s;
}
export const sameUuid = (a: string, b: string) => fullUuid(a) === fullUuid(b);

const f32 = (d: Uint8Array, o: number, le = true) => new DataView(d.buffer, d.byteOffset, d.byteLength).getFloat32(o, le);
const ascii = (d: Uint8Array) => String.fromCharCode(...Array.from(d)).replace(/[^\x20-\x7e]/g, '').trim();
export const toHex = (d: Uint8Array) => Array.from(d, (b) => b.toString(16).padStart(2, '0')).join(' ');

/** Een redelijke lasermaat: tussen 5 cm en 300 m. */
export const plausible = (m: number) => Number.isFinite(m) && m >= 0.02 && m <= 300;
const round = (m: number) => Math.round(m * 10000) / 10000;

/* ------------------------------ Leica DISTO ------------------------------ */

const leica = (short: string) => `3ab1${short}-f831-4395-b29d-570977d5bf94`;
export const LEICA = {
  service: leica('0100'),
  distance: leica('0101'),
  distanceUnit: leica('0102'),
  inclination: leica('0103'),
  inclinationUnit: leica('0104'),
  command: leica('0109'),
};

function leicaDecoder(): Decoder {
  let metric = true;
  let angle: { v: number; at: number } | null = null;
  return {
    decode(c, d) {
      const u = fullUuid(c);
      if (u === LEICA.distanceUnit && d.length >= 2) {
        // 0 t/m 3 zijn meter-weergaven (m, mm, …). Andere codes zijn voet/inch.
        metric = d[0] + d[1] * 256 <= 3;
        return metric ? null : { warning: tx('Zet uw DISTO op meter (m) in het menu van de laser.') };
      }
      if (u === LEICA.inclination && d.length >= 4) {
        const rad = f32(d, 0);
        if (Number.isFinite(rad)) angle = { v: Math.round((rad * 180) / Math.PI * 10) / 10, at: Date.now() };
        return null;
      }
      if (u === LEICA.distance && d.length >= 4) {
        if (!metric) return { warning: tx('Zet uw DISTO op meter (m) in het menu van de laser.') };
        const m = f32(d, 0);
        if (!plausible(m)) return null;
        const reading: Reading = { distance: round(m) };
        if (angle && Date.now() - angle.at < 2000) reading.angleV = angle.v;
        return { reading };
      }
      return null;
    },
  };
}

export const LEICA_PROTOCOL: LaserProtocol = {
  id: 'leica-disto',
  brand: 'Leica',
  models: 'DISTO D1, D2, D110, D510, D810, X3, X4, X6, S910 en Stabila LD 520 (zelfde techniek)',
  names: /disto|leica/i,
  channels: [{
    service: LEICA.service,
    listen: [LEICA.distance, LEICA.inclination, LEICA.distanceUnit],
    readOnce: [LEICA.distanceUnit],
    command: LEICA.command,
  }],
  trigger: new TextEncoder().encode('g'),
  newDecoder: leicaDecoder,
  confirmedOn: 'DISTO D110, D810',
};

/* ------------------------------ Bosch GLM/PLR ------------------------------ */

/** CRC-8 van Bosch: veelterm 0xA6, beginwaarde 0xAA. */
export function boschCrc(bytes: ArrayLike<number>, end = bytes.length): number {
  let c = 0xaa;
  for (let i = 0; i < end; i++) {
    c ^= bytes[i];
    for (let b = 0; b < 8; b++) c = c & 0x80 ? ((c << 1) ^ 0xa6) & 0xff : (c << 1) & 0xff;
  }
  return c;
}
export function boschFrame(cmd: number, payload: number[]): Uint8Array {
  const body = [0xc0, cmd, payload.length, ...payload];
  return Uint8Array.from([...body, boschCrc(body)]);
}
/** Elke meting met de knop op de laser meteen doorsturen. */
export const BOSCH_ENABLE_SYNC = boschFrame(0x55, [0x01, 0x00]); // C0 55 02 01 00 1A
/** Meten vanaf de tablet (oud seriële opdracht C0 40 00 EE; zelfde CRC, dus zelfde familie). */
export const BOSCH_MEASURE = boschFrame(0x40, []);

export const BOSCH_CHANNELS: Channel[] = [
  // PLR 30 C / 40 C / 50 C, GLM 50-27 C, … (nieuwere reeks)
  { service: '00005301-0000-0041-5253-534f46540000', listen: ['00004301-0000-0041-5253-534f46540000'], command: '00004301-0000-0041-5253-534f46540000' },
  // GLM 50 C, GLM 100 C (oudere reeks)
  { service: '02a6c0d0-0451-4000-b000-fb3210111989', listen: ['02a6c0d1-0451-4000-b000-fb3210111989'], command: '02a6c0d1-0451-4000-b000-fb3210111989' },
  // AdvancedDistance 50C en andere toestellen met de Bosch-dienst FDE8
  { service: fullUuid('fde8'), listen: ['02a6c0d2-0451-4000-b000-fb3210111989'], command: '02a6c0d2-0451-4000-b000-fb3210111989' },
];

function boschDecoder(): Decoder {
  let buf: number[] = [];
  const seen = new Map<number, number>();
  let angle: { v: number; at: number } | null = null;
  return {
    decode(_c, d) {
      buf.push(...d);
      const acc: Reading = {};
      // Frames kunnen over meerdere berichten verdeeld zijn: zoek C0, lengte, CRC.
      for (;;) {
        const start = buf.indexOf(0xc0);
        if (start < 0) { buf = []; break; }
        if (start > 0) buf = buf.slice(start);
        if (buf.length < 4) break;
        const total = 4 + buf[2];
        if (buf.length < total) break;
        const frame = Uint8Array.from(buf.slice(0, total));
        if (boschCrc(frame, total - 1) !== frame[total - 1]) { buf = buf.slice(1); continue; }
        buf = buf.slice(total);
        if (frame[1] !== 0x55 || frame[2] < 8) continue;
        const type = frame[3] | (frame[4] << 8);
        const counter = frame[5] | (frame[6] << 8);
        const value = f32(frame, 7);
        if (seen.get(type) === counter) continue; // dubbel bericht
        seen.set(type, counter);
        if (type === 0x0021 && Number.isFinite(value)) angle = { v: Math.round(value * 10) / 10, at: Date.now() };
        else if (type === 0x0006 && plausible(value)) {
          acc.distance = round(value);
          if (angle && Date.now() - angle.at < 2000) acc.angleV = angle.v;
        }
      }
      return acc.distance != null ? { reading: acc } : null;
    },
  };
}

export const BOSCH_PROTOCOL: LaserProtocol = {
  id: 'bosch-glm',
  brand: 'Bosch',
  models: 'GLM C-reeks (50 C, 50-27 C, 100 C, 100-25 C, 120 C, 150 C, 165-27 C, 400 C), PLR 30 C, 40 C, 50 C, AdvancedDistance 50C',
  names: /\b(glm|plr|ad|exlm|dle)\s?-?\d|bosch/i,
  channels: BOSCH_CHANNELS,
  handshake: [BOSCH_ENABLE_SYNC],
  trigger: BOSCH_MEASURE,
  newDecoder: boschDecoder,
  confirmedOn: 'PLR 30 C, AdvancedDistance 50C',
};

/* ------------------------- Mileseey en klonen ------------------------- */

/** Tekst zoals "3.482m", "3,482 m" of "3482mm" → meter. Voet/inch → waarschuwing. */
export function parseTextDistance(text: string): DecodeResult | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/(ft|in|'|")\s*$/.test(t)) return { warning: tx('Zet de laser op meter (m) in plaats van voet of inch.') };
  const m = t.match(/(-?\d+(?:[.,]\d+)?)\s*(mm|cm|m)?\s*$/);
  if (!m) return null;
  let v = parseFloat(m[1].replace(',', '.'));
  if (m[2] === 'mm' || (!m[2] && !/[.,]/.test(m[1]) && v > 300)) v /= 1000;
  else if (m[2] === 'cm') v /= 100;
  return plausible(v) ? { reading: { distance: round(v) } } : null;
}

export const MILESEEY_PROTOCOL: LaserProtocol = {
  id: 'mileseey',
  brand: 'Mileseey en klonen',
  models: 'Mileseey P7, P9, T7, D5T, M120, M130, R2B, DT20 (oud), Hersch LEM, Suaoki en vele andere merkloze lasers',
  names: /mileseey|^m1[23]0\b|suaoki|hersch|^laser distance meter|^d5t|^p[79]\b|^t7\b/i,
  channels: [{ service: fullUuid('ffb0'), listen: [fullUuid('ffb2')] }],
  newDecoder: () => ({ decode: (_c, d) => parseTextDistance(ascii(d)) }),
  confirmedOn: 'Mileseey P7, T7, D5T, M120, Hersch LEM50, Suaoki P7',
};

/* ------------------------------ Stanley ------------------------------ */

export const STANLEY_PROTOCOL: LaserProtocol = {
  id: 'stanley-tlm',
  brand: 'Stanley',
  models: 'TLM99s, TLM99si, TLM165si',
  names: /tlm\s?\d|^sub0001$|stanley/i,
  // De laser stuurt zelf niets: de app leest elke seconde het kenmerk uit.
  channels: [{ service: fullUuid('fff0'), listen: [], poll: fullUuid('fff1') }],
  newDecoder: () => ({
    decode(_c, d) {
      const s = ascii(d).replace(/^\[|\]$/g, '');
      if (!s.startsWith('10010002') || s.length !== 14) return null;
      const hex = s.slice(8, 12);
      const mm = parseInt(hex.slice(2, 4) + hex.slice(0, 2), 16);
      const m = mm / 1000;
      return plausible(m) ? { reading: { distance: m } } : null;
    },
  }),
  confirmedOn: 'TLM99s',
};

export const PROTOCOLS: LaserProtocol[] = [LEICA_PROTOCOL, BOSCH_PROTOCOL, MILESEEY_PROTOCOL, STANLEY_PROTOCOL];

/** Alle diensten die we moeten mogen openen (Web Bluetooth vraagt die vooraf). */
export const ALL_SERVICES = Array.from(new Set([
  ...PROTOCOLS.flatMap((p) => p.channels.map((c) => c.service)),
  // veelgebruikte seriële BLE-modules in merkloze lasers (voor de leermodus)
  fullUuid('ffe0'), fullUuid('fff0'), fullUuid('ffb0'), fullUuid('fee0'),
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip
  '0000180a-0000-1000-8000-00805f9b34fb', // toestelinfo
]));

/** Welk protocol past bij de diensten die de laser aanbiedt? De naam beslist bij twijfel. */
export function matchProtocol(services: GattService[], name = ''): { protocol: LaserProtocol; channel: Channel } | null {
  const have = new Set(services.map((s) => fullUuid(s.uuid)));
  const hits: { protocol: LaserProtocol; channel: Channel }[] = [];
  for (const protocol of PROTOCOLS) for (const channel of protocol.channels) if (have.has(fullUuid(channel.service))) hits.push({ protocol, channel });
  return hits.find((h) => h.protocol.names.test(name)) ?? hits[0] ?? null;
}

/** Herkent een laser aan zijn naam (bij het zoeken, nog voor het verbinden). */
export function protocolByName(name: string): LaserProtocol | undefined {
  return PROTOCOLS.find((p) => p.names.test(name));
}
