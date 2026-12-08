import type { DeviceAdapter, DeviceKind, Measurement, ScanResult } from './types';
import { connectDirect, currentSession, disconnectDirect } from './detect';
import { t } from '../lib/ui';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gesimuleerde laser: gedraagt zich zoals een Leica DISTO via Bluetooth. */
function simulatedLaser(): DeviceAdapter {
  let connected = false;
  return {
    id: 'sim-laser',
    kind: 'laser',
    brand: t('AYB'),
    model: t('Testlaser (simulatie)'),
    accuracy: t('± 1 mm'),
    connection: t('Bluetooth (gesimuleerd)'),
    status: 'simulatie',
    explain: t('Doet alsof er een laser verbonden is. Ideaal om de app te leren kennen zonder toestel.'),
    async connect() { await wait(900); connected = true; },
    async disconnect() { connected = false; },
    async measure(): Promise<Measurement> {
      if (!connected) throw new Error(t('Laser is niet verbonden'));
      await wait(600);
      const distance = Math.round((2.2 + Math.random() * 4.6) * 1000) / 1000;
      return { distance, angleH: Math.round(Math.random() * 3600) / 10, at: Date.now(), source: 'sim-laser' };
    },
  };
}

/**
 * Elke Bluetooth-laser met toetsenbordmodus (HID). De laser gedraagt zich als
 * een draadloos toetsenbord: bij elke meting "typt" hij het getal + Enter.
 * Werkt op iPad en Android zonder speciale koppeling met het merk.
 */
function keyboardLaser(): DeviceAdapter {
  return {
    id: 'bt-keyboard',
    kind: 'laser',
    brand: t('AYB'),
    model: t('Laser in toetsenbordmodus'),
    accuracy: t('zoals uw laser'),
    connection: t('Bluetooth, als toetsenbord'),
    status: 'beschikbaar',
    explain: t('Voor lasers met een toetsenbordmodus (HID). Koppel de laser via de Bluetooth-instellingen van de tablet; elke meting komt vanzelf in de app. Ook een goede reserve als de rechtstreekse koppeling niet lukt.'),
    async connect() {},
    async disconnect() {},
    measure: () => new Promise<Measurement>((resolve, reject) => {
      let buf = '';
      const done = (err?: Error, value?: number) => {
        window.removeEventListener('keydown', onKey, true);
        clearTimeout(timer);
        if (err) reject(err); else resolve({ distance: value!, at: Date.now(), source: 'bt-keyboard' });
      };
      const onKey = (e: KeyboardEvent) => {
        if (/^[0-9.,]$/.test(e.key)) { buf += e.key; e.preventDefault(); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && buf) {
          e.preventDefault();
          const v = parseLaserValue(buf);
          if (v == null) { buf = ''; return; }
          done(undefined, v);
        }
      };
      const timer = setTimeout(() => done(new Error(t('Geen meting ontvangen. Staat de laser in toetsenbordmodus en is hij gekoppeld?'))), 60000);
      window.addEventListener('keydown', onKey, true);
    }),
  };
}

/** "3.482" of "3,482" -> 3.482 m. Grote getallen (bv. 3482) zijn millimeter. */
export function parseLaserValue(raw: string): number | null {
  const n = parseFloat(raw.replace(',', '.'));
  if (!isFinite(n) || n <= 0) return null;
  return n > 200 ? n / 1000 : n;
}

/** Manuele invoer: de vakman typt de maat zelf in, of meet met een rolmeter. */
function manual(): DeviceAdapter {
  return {
    id: 'manual',
    kind: 'manual',
    brand: t('AYB'),
    model: t('Zelf ingeven'),
    accuracy: t('zoals uw rolmeter'),
    connection: t('Geen toestel nodig'),
    status: 'beschikbaar',
    explain: t('U typt of spreekt elke maat zelf in. Werkt altijd, ook zonder toestel.'),
    async connect() {},
    async disconnect() {},
  };
}

/**
 * Rechtstreekse Bluetooth-koppeling. Alle merken gebruiken dezelfde code: na het verbinden
 * kiest de app zelf het protocol (zie ble/protocols.ts). Een onbekend formaat leert de app
 * met één controlemeting. De kaart per merk is er zodat de vakman zijn eigen merk terugvindt.
 */
function bleLaser(id: string, brand: string, model: string, accuracy: string, explain: string, tested: string): DeviceAdapter {
  return {
    id, kind: 'laser', brand, model, accuracy,
    connection: t('Bluetooth, rechtstreeks'),
    status: 'beschikbaar',
    explain,
    tested,
    async connect() { if (!currentSession()) await connectDirect(); },
    async disconnect() { await disconnectDirect(); },
    async measure() {
      const s = currentSession();
      if (!s) throw new Error(t('De laser is niet verbonden. Druk op verbinden.'));
      if (!s.understood()) throw new Error(t('Deze laser kennen we nog niet. Leer hem eerst aan met één controlemeting.'));
      return s.measure();
    },
  };
}

/**
 * Elke 3D-scanner die een standaard bestand maakt (E57, PLY, LAS, OBJ). De app leest het bestand
 * op de tablet zelf en haalt er hoogte en muren uit (zie scan/room.ts). Niets gaat naar een server.
 */
function scanner(id: string, brand: string, model: string, accuracy: string, explain: string, tested: string): DeviceAdapter {
  return {
    id, kind: 'scan', brand, model, accuracy,
    connection: t('Bestand (E57, PLY, LAS of OBJ)'),
    status: 'beschikbaar',
    explain,
    tested,
    async connect() {},
    async disconnect() {},
    async importScan(file?: File) {
      if (!file) throw new Error(t('Kies een scanbestand.'));
      return importScanFile(file, id);
    },
  };
}

/** Leest een scanbestand en maakt er een ruimte van. */
export async function importScanFile(file: File, source = 'scan-file'): Promise<ScanResult> {
  const [{ readPointCloud }, { roomFromCloud }] = await Promise.all([import('./scan/pointcloud'), import('./scan/room')]);
  const pc = readPointCloud(await file.arrayBuffer(), file.name);
  return { points: pc.total, file: file.name, source, room: roomFromCloud(pc) };
}

const AUTO = t('Rechtstreeks via Bluetooth. Zet de laser aan en elke meting komt vanzelf in de app. De app herkent het formaat zelf, of leert het met één controlemeting.');

function planned(
  id: string, kind: DeviceKind, brand: string, model: string,
  accuracy: string, connection: string, explain: string,
): DeviceAdapter {
  const notYet = async () => { throw new Error(t('{brand} {model} wordt binnenkort ondersteund', { brand, model })); };
  return { id, kind, brand, model, accuracy, connection, status: 'binnenkort', explain, connect: notYet, disconnect: async () => {} };
}

export const DEVICES: DeviceAdapter[] = [
  bleLaser('bt-direct', t('AYB'), t('Elke Bluetooth-laser, elk merk'), t('zoals uw laser'),
    t('Kies dit als uw merk er niet tussen staat. De app verbindt rechtstreeks, herkent het formaat zelf of leert het met één controlemeting.'),
    t('Leermodus getest met gesimuleerde lasers')),
  keyboardLaser(),
  manual(),
  simulatedLaser(),
  bleLaser('leica-disto', t('Leica'), t('DISTO D1, D2, D110, D510, D810, X3, X4, X6, S910'), t('± 1 mm'),
    t('Rechtstreeks via Bluetooth: afstand en helling, en meten vanaf de tablet. Hoeken met de DST 360-voet volgen na het Leica-partnerprogramma.'),
    t('Protocol door anderen bevestigd op DISTO D110 en D810')),
  bleLaser('bosch-glm', t('Bosch'), t('GLM C-reeks, PLR C-reeks, AdvancedDistance 50C'), t('± 1,5 mm'),
    t('Rechtstreeks via Bluetooth: afstand en helling. Elke meting met de knop komt meteen in de app.'),
    t('Protocol door anderen bevestigd op PLR 30 C en AdvancedDistance 50C')),
  bleLaser('mileseey', t('Mileseey'), t('P7, P9, T7, D5T, M120, M130 en klonen (Hersch, Suaoki, …)'), t('± 2 mm'),
    t('Rechtstreeks via Bluetooth. Zet Bluetooth op de laser in stand "A" (automatisch versturen) en kies meter.'),
    t('Protocol door anderen bevestigd op P7, T7, D5T, M120, Hersch LEM50')),
  bleLaser('stanley-tlm', t('Stanley'), t('TLM99s, TLM99si, TLM165si'), t('± 2 mm'), AUTO,
    t('Protocol door anderen bevestigd op TLM99s')),
  bleLaser('stabila-ld', t('Stabila'), t('LD 250 BT, LD 520, LD 530 BT'), t('± 1,5 mm'), AUTO, t('Nog niet getest op een echt toestel')),
  bleLaser('hilti-pd', t('Hilti'), t('PD-CS, PD-I, PD-38'), t('± 1 mm'), AUTO, t('Nog niet getest op een echt toestel')),
  bleLaser('dewalt', t('DeWalt'), t('DW03050, DW03101, DW03201, DW0330S'), t('± 1,5 mm'), AUTO, t('Nog niet getest op een echt toestel')),
  bleLaser('andere-merken', t('Andere merken'), t('Laserliner, Huepar, UNI-T, Sndway, Einhell, Würth, Makita, Milwaukee, Parkside, Geo-Fennel, Sola, …'), t('zoals uw laser'), AUTO,
    t('Werkt als de laser zijn maat via Bluetooth verstuurt; anders toetsenbordmodus of zelf ingeven')),
  scanner('owl-scan', '3DMakerPro', t('Owl'), t('± 5 mm op 10 m'),
    t('Scan de ruimte met de Owl, exporteer in RayStudio als E57 of PLY en laad het bestand in bij Meten. De app vindt zelf de hoogte en de muren.'),
    t('Getest met gesimuleerde scans (E57, PLY); nog niet met een echte Owl')),
  scanner('scan-file', t('AYB'), t('Scanbestand van elke scanner'), t('afhankelijk van scanner'),
    t('Werkt met elke 3D-scanner of scan-app die E57, PLY, LAS of OBJ maakt (Leica BLK, Faro, Matterport, Polycam, iPhone-lidar, …). De app vindt zelf de hoogte en de muren.'),
    t('Getest met gesimuleerde scans; nog niet met echte toestellen')),
  planned('dji-drone', 'drone', t('DJI'), t('Mini 3, Mini 3 Pro, Mini 4 Pro'), t('± 2 tot 5 cm'), t('Wifi / afstandsbediening'),
    t('Vliegt automatisch over het dak. Kan enkel met drones die DJI openstelt voor andere apps: Mini 3, Mini 3 Pro en Mini 4 Pro (met de RC-N2 zonder scherm). Mini 5 Pro, Air 3 en de gewone Mavic nog niet.')),
];

export const deviceById = (id: string | undefined) => DEVICES.find((d) => d.id === id);

export const KIND_LABEL: Record<DeviceKind, string> = {
  laser: t('Laser'),
  scan: t('Scanner'),
  drone: t('Drone'),
  manual: t('Zelf ingeven'),
};
