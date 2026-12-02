import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { parseLaserValue } from './registry';
import type { Measurement } from './types';

/**
 * Laser herkennen zodra hij aanstaat.
 *
 * 1. Toetsenbordmodus (elke Bluetooth-laser): een laser "typt" veel sneller dan
 *    een mens (enkele milliseconden tussen de tekens). Zodra zo'n snelle reeks
 *    cijfers + Enter binnenkomt, weet de app: er is een laser verbonden.
 * 2. Rechtstreekse Bluetooth: de laser zendt zijn naam uit (bv. "DISTO D2 1234").
 *    In de iPad/Android-app zoekt de app voortdurend en herkent de laser zodra
 *    hij aangaat. In de browserversie (enkel voorbeeld) kan dat beperkt.
 */

export interface KnownLaser { name: string; brand: string; adapterId: string }

const BRANDS: { match: RegExp; brand: string; adapterId: string }[] = [
  { match: /disto/i, brand: 'Leica DISTO', adapterId: 'leica-disto' },
  { match: /\b(glm|plr)\s?\d/i, brand: 'Bosch', adapterId: 'bosch-glm' },
  { match: /stabila|\bld\s?(250|520)/i, brand: 'Stabila', adapterId: 'stabila-ld' },
  { match: /hilti|\bpd-?c/i, brand: 'Hilti', adapterId: 'hilti-pd' },
];
export const BLE_NAME_PREFIXES = ['DISTO', 'GLM', 'Bosch', 'PLR', 'STABILA', 'LD', 'Hilti', 'PD-'];

export function recognizeByName(name: string): KnownLaser {
  const hit = BRANDS.find((b) => b.match.test(name));
  return { name, brand: hit?.brand ?? 'Bluetooth-laser', adapterId: hit?.adapterId ?? 'bt-keyboard' };
}

type Status = 'zoeken' | 'herkend';
interface LaserState {
  status: Status;
  laser: KnownLaser | null;
  last: Measurement | null;
  known: KnownLaser[];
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
  recognized: (laser, m) => {
    const known = get().known.some((k) => k.name === laser.name) ? get().known : [...get().known, laser];
    saveKnown(known);
    set({ status: 'herkend', laser, known, last: m ?? get().last });
  },
  lost: () => set({ status: 'zoeken' }),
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
      const laser = recognizeByName(name);
      if (laser.adapterId === 'bt-keyboard') return; // geen gekend lasermerk
      bleSeenAt = Date.now();
      const s = useLaser.getState();
      if (s.status !== 'herkend' || s.laser?.name !== laser.name) s.recognized(laser);
    });
    setInterval(() => {
      const s = useLaser.getState();
      if (bleSeenAt && s.status === 'herkend' && s.laser?.adapterId !== 'bt-keyboard' && Date.now() - bleSeenAt > 15000) s.lost();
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

/** Eenmalig koppelen: toont de lijst met lasers in de buurt. */
export async function pairBluetoothLaser(): Promise<KnownLaser> {
  const b = bt();
  if (!b) throw new Error('Op dit toestel koppelt u de laser via de Bluetooth-instellingen van de tablet.');
  const d = await b.requestDevice({ filters: BLE_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })) });
  const laser = recognizeByName(d.name ?? 'Bluetooth-laser');
  useLaser.getState().recognized(laser);
  void watchKnownBluetooth();
  return laser;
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
