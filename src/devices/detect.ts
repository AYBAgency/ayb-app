import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { parseLaserValue } from './registry';
import type { Measurement } from './types';
import type { LaserSession } from './ble/session';
import { learnedFor } from './ble/learn';
import { t } from '../lib/ui';

/**
 * Laser herkennen zodra hij aanstaat.
 *
 * 1. Toetsenbordmodus (elke Bluetooth-laser): een laser "typt" veel sneller dan
 *    een mens (enkele milliseconden tussen de tekens). Zodra zo'n snelle reeks
 *    cijfers + Enter binnenkomt, weet de app: er is een laser verbonden.
 * 2. Rechtstreekse Bluetooth: de laser zendt zijn naam uit (bv. "DISTO D2 1234").
 *    In de iPad/Android-app zoekt de app voortdurend, verbindt zodra de laser
 *    aangaat en kiest zelf het juiste protocol (Leica, Bosch, Mileseey, Stanley, …).
 *    Een onbekend merk leert de app met één controlemeting (zie ble/learn.ts).
 *    In de browserversie (enkel voorbeeld) kan dat beperkt.
 */

export interface KnownLaser { name: string; brand: string; adapterId: string; deviceId?: string }

/** Merken die we aan hun naam herkennen. Het protocol zelf wordt na het verbinden bepaald. */
const BRANDS: { match: RegExp; brand: string; adapterId: string }[] = [
  { match: /disto|leica/i, brand: 'Leica DISTO', adapterId: 'leica-disto' },
  { match: /\b(glm|plr|exlm|dle)\s?-?\d|^ad 50c|bosch/i, brand: 'Bosch', adapterId: 'bosch-glm' },
  { match: /stabila|^ld\s?(250|520|530)/i, brand: 'Stabila', adapterId: 'stabila-ld' },
  { match: /hilti|^pd-?(c|cs|i|38)\b/i, brand: 'Hilti', adapterId: 'hilti-pd' },
  { match: /dewalt|^dw0\d/i, brand: 'DeWalt', adapterId: 'dewalt' },
  { match: /mileseey|suaoki|hersch|^m1[23]0\b|^laser distance meter/i, brand: 'Mileseey', adapterId: 'mileseey' },
  { match: /stanley|^tlm\s?\d|^sub0001$/i, brand: 'Stanley', adapterId: 'stanley-tlm' },
  { match: /laserliner|distancemaster|huepar|uni-?t|^lm\d{2,3}b|sndway|^sw-|einhell|te-ld|w(u|ü)rth|^wdm|makita|milwaukee|ryobi|parkside|plem|geodist|metron|cosmo|condtrol|ildm|hoto|laser|ldm/i, brand: 'Bluetooth-laser', adapterId: 'bt-direct' },
];

export function recognizeByName(name: string): KnownLaser {
  const hit = BRANDS.find((b) => b.match.test(name));
  return { name, brand: hit?.brand ?? 'Bluetooth-laser', adapterId: hit?.adapterId ?? 'bt-keyboard' };
}
const looksLikeLaser = (name: string) => BRANDS.some((b) => b.match.test(name)) || !!learnedFor(name);

type Status = 'zoeken' | 'herkend';
interface LaserState {
  status: Status;
  laser: KnownLaser | null;
  last: Measurement | null;
  known: KnownLaser[];
  /** rechtstreeks verbonden via Bluetooth (niet als toetsenbord) */
  direct: boolean;
  /** de laser is verbonden maar zijn formaat is nog onbekend: leermodus nodig */
  needsLearning: boolean;
  warning: string;
  recognized: (l: KnownLaser, m?: Measurement) => void;
  lost: () => void;
}

const loadKnown = (): KnownLaser[] => { try { return JSON.parse(localStorage.getItem('ayb-lasers') || '[]'); } catch { return []; } };
const saveKnown = (k: KnownLaser[]) => { try { localStorage.setItem('ayb-lasers', JSON.stringify(k)); } catch { /* geen opslag */ } };

export const useLaser = create<LaserState>((set, get) => ({
  status: 'zoeken',
  laser: null,
  last: null,
  known: loadKnown(),
  direct: false,
  needsLearning: false,
  warning: '',
  recognized: (laser, m) => {
    const old = get().known.find((k) => k.name === laser.name);
    const merged = { ...old, ...laser, deviceId: laser.deviceId ?? old?.deviceId };
    const known = [...get().known.filter((k) => k.name !== laser.name), merged];
    saveKnown(known);
    set({ status: 'herkend', laser: merged, known, last: m ?? get().last, warning: m ? '' : get().warning });
  },
  lost: () => set({ status: 'zoeken', direct: false, needsLearning: false }),
}));

/** Toetsenbordlaser: luistert in de hele app naar razendsnelle cijferreeksen. */
const FAST_MS = 35; // mensen typen trager dan ~80 ms per toets
let started = false;
export function startLaserDetection() {
  if (started || typeof window === 'undefined') return;
  started = true;
  let buf = '';
  let lastAt = 0;
  let fast = true;
  let idle: ReturnType<typeof setTimeout> | undefined;

  window.addEventListener('keydown', (e) => {
    const now = performance.now();
    const gap = now - lastAt;
    lastAt = now;
    if (/^[0-9.,]$/.test(e.key)) {
      if (buf && gap > FAST_MS) fast = false;
      if (!buf) fast = true;
      buf += e.key;
      return;
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && buf.length >= 3 && fast && gap <= FAST_MS * 2) {
      const v = parseLaserValue(buf);
      if (v != null) {
        const s = useLaser.getState();
        const laser = s.laser?.adapterId === 'bt-keyboard' || !s.laser ? { name: 'Bluetooth-laser', brand: 'Bluetooth-laser', adapterId: 'bt-keyboard' } : s.laser;
        s.recognized(laser, { distance: v, at: Date.now(), source: 'bt-keyboard' });
        clearTimeout(idle);
        idle = setTimeout(() => useLaser.getState().lost(), 10 * 60 * 1000); // na 10 min stilte: opnieuw zoeken
      }
    }
    buf = '';
  }, true);

  if (Capacitor.isNativePlatform()) void startNativeScan();
  else void watchKnownBluetooth();
}

/**
 * In de echte iPad/Android-app: de app zoekt voortdurend naar lasers in de buurt.
 * Zodra een laser aangaat en zijn naam uitzendt, wordt hij herkend. Gaat hij uit
 * (15 s niets gehoord), dan gaat het lampje terug naar "zoeken".
 */
let bleSeenAt = 0;
async function startNativeScan() {
  try {
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    await BleClient.initialize({ androidNeverForLocation: true });
    await BleClient.requestLEScan({ allowDuplicates: true }, (r) => {
      const name = r.localName ?? r.device.name;
      if (!name) return;
      const known = useLaser.getState().known.some((k) => k.deviceId === r.device.deviceId);
      if (!known && !looksLikeLaser(name)) return; // geen laser
      bleSeenAt = Date.now();
      // Laser gaat aan: meteen rechtstreeks verbinden, zodat elke meting vanzelf binnenkomt.
      if (!session && !connecting) void connectDirect(r.device.deviceId, name).catch(() => { /* toetsenbordmodus blijft werken */ });
    });
    setInterval(() => {
      const s = useLaser.getState();
      if (bleSeenAt && s.status === 'herkend' && !session && s.laser?.adapterId !== 'bt-keyboard' && Date.now() - bleSeenAt > 15000) s.lost();
    }, 5000);
  } catch {
    /* Bluetooth staat uit of geen toestemming: toetsenbordherkenning blijft werken */
  }
}

// Web Bluetooth is nog niet overal in de standaardtypes opgenomen.
interface BtDevice extends EventTarget { name?: string; watchAdvertisements?: () => Promise<void> }
interface Bt { requestDevice(o: unknown): Promise<BtDevice>; getDevices?: () => Promise<BtDevice[]> }
const bt = (): Bt | undefined => (navigator as unknown as { bluetooth?: Bt }).bluetooth;

/** Kan dit toestel zelf naar Bluetooth-lasers zoeken? (Chrome op Android; in de iPad-app via de app zelf.) */
export const canScanBluetooth = () => !!bt();

/** Gekende lasers opnieuw herkennen zodra ze aangaan, zonder iets aan te klikken. */
async function watchKnownBluetooth() {
  const b = bt();
  if (!b?.getDevices) return;
  try {
    for (const d of await b.getDevices()) {
      if (!d.watchAdvertisements) continue;
      d.addEventListener('advertisementreceived', () => useLaser.getState().recognized(recognizeByName(d.name ?? 'Bluetooth-laser')));
      await d.watchAdvertisements();
    }
  } catch { /* niet ondersteund: geen probleem */ }
}

/** Eenmalig koppelen: toont de lijst met Bluetooth-toestellen in de buurt en verbindt rechtstreeks. */
export async function pairBluetoothLaser(): Promise<KnownLaser> {
  if (!Capacitor.isNativePlatform() && !bt()) throw new Error(t('Op dit toestel koppelt u de laser via de Bluetooth-instellingen van de tablet (toetsenbordmodus).'));
  await connectDirect();
  return useLaser.getState().laser!;
}

/* ------------------- Rechtstreekse Bluetooth-verbinding ------------------- */

let session: LaserSession | null = null;
let connecting = false;
/** De laser die nu rechtstreeks verbonden is (voor meten op afstand, leermodus en diagnose). */
export const currentSession = () => session;

/**
 * Verbindt rechtstreeks met een Bluetooth-laser van elk merk.
 * Zonder deviceId toont de tablet eerst de lijst met toestellen in de buurt.
 */
export async function connectDirect(deviceId?: string, name?: string): Promise<LaserSession> {
  if (connecting) throw new Error(t('Even geduld, de laser wordt al verbonden.'));
  connecting = true;
  try {
    const { chooseLaser, connectLaser } = await import('./ble/link');
    if (!deviceId) ({ deviceId, name } = await chooseLaser());
    await disconnectDirect();
    const laserName = name ?? 'Bluetooth-laser';
    const s = await connectLaser(deviceId, laserName, () => {
      if (session === s) { session = null; useLaser.getState().lost(); }
    });
    session = s;
    const base = recognizeByName(laserName);
    const laser: KnownLaser = {
      name: laserName,
      brand: s.protocol ? (base.brand !== 'Bluetooth-laser' ? base.brand : s.protocol.brand) : base.brand,
      adapterId: s.protocol?.id ?? (base.adapterId === 'bt-keyboard' ? 'bt-direct' : base.adapterId),
      deviceId,
    };
    useLaser.getState().recognized(laser);
    useLaser.setState({ direct: true, needsLearning: !s.understood(), warning: '' });
    s.onReading((m) => { useLaser.setState({ needsLearning: false }); useLaser.getState().recognized(laser, m); });
    s.onWarning((w) => useLaser.setState({ warning: w }));
    return s;
  } catch (e) {
    throw new Error(dutchBleError(e));
  } finally {
    connecting = false;
  }
}

/** Foutmeldingen van Bluetooth in gewone taal. */
export function dutchBleError(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/not available|not supported|unsupported/i.test(m)) return t('Deze browser kan geen Bluetooth gebruiken. In de AYB-app op de tablet werkt het wel.');
  if (/cancel|NotFoundError|no device selected/i.test(m)) return t('Geen laser gekozen. Zet de laser aan en probeer opnieuw.');
  if (/disabled|powered off|not enabled|turned off/i.test(m)) return t('Zet Bluetooth aan op de tablet.');
  if (/permission|denied|unauthori/i.test(m)) return t('AYB mag Bluetooth nog niet gebruiken. Geef toestemming in de instellingen van de tablet.');
  if (/timeout|timed out/i.test(m)) return t('Kon niet verbinden. Staat de laser aan en ligt hij dichtbij?');
  return m || t('Verbinden lukte niet.');
}

export async function disconnectDirect() {
  const s = session;
  session = null;
  if (s) await s.close();
}

/** Laat een scherm weten wanneer er een nieuwe lasermeting binnenkomt. */
export function onLaserReading(cb: (m: Measurement) => void): () => void {
  return useLaser.subscribe((s, prev) => {
    if (s.last && s.last.at !== prev.last?.at) cb(s.last);
  });
}

/** Meting van de testlaser (simulatie) in de app laten binnenkomen zoals een echte. */
export function pushReading(m: Measurement, name = 'Testlaser') {
  useLaser.getState().recognized({ name, brand: name, adapterId: m.source }, m);
}
