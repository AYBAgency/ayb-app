import type { DeviceAdapter, DeviceKind, Measurement } from './types';
import { connectDirect, currentSession, disconnectDirect } from './detect';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Gesimuleerde laser: gedraagt zich zoals een Leica DISTO via Bluetooth. */
function simulatedLaser(): DeviceAdapter {
  let connected = false;
  return {
    id: 'sim-laser',
    kind: 'laser',
    brand: 'AYB',
    model: 'Testlaser (simulatie)',
    accuracy: '± 1 mm',
    connection: 'Bluetooth (gesimuleerd)',
    status: 'simulatie',
    explain: 'Doet alsof er een laser verbonden is. Ideaal om de app te leren kennen zonder toestel.',
    async connect() { await wait(900); connected = true; },
    async disconnect() { connected = false; },
    async measure(): Promise<Measurement> {
      if (!connected) throw new Error('Laser is niet verbonden');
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
    brand: 'AYB',
    model: 'Laser in toetsenbordmodus',
    accuracy: 'zoals uw laser',
    connection: 'Bluetooth, als toetsenbord',
    status: 'beschikbaar',
    explain: 'Voor lasers met een toetsenbordmodus (HID). Koppel de laser via de Bluetooth-instellingen van de tablet; elke meting komt vanzelf in de app. Ook een goede reserve als de rechtstreekse koppeling niet lukt.',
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
      const timer = setTimeout(() => done(new Error('Geen meting ontvangen. Staat de laser in toetsenbordmodus en is hij gekoppeld?')), 60000);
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
    brand: 'AYB',
    model: 'Zelf ingeven',
    accuracy: 'zoals uw rolmeter',
    connection: 'Geen toestel nodig',
    status: 'beschikbaar',
    explain: 'U typt of spreekt elke maat zelf in. Werkt altijd, ook zonder toestel.',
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
    connection: 'Bluetooth, rechtstreeks',
    status: 'beschikbaar',
    explain,
    tested,
    async connect() { if (!currentSession()) await connectDirect(); },
    async disconnect() { await disconnectDirect(); },
    async measure() {
      const s = currentSession();
      if (!s) throw new Error('De laser is niet verbonden. Druk op verbinden.');
      if (!s.understood()) throw new Error('Deze laser kennen we nog niet. Leer hem eerst aan met één controlemeting.');
      return s.measure();
    },
  };
}

const AUTO = 'Rechtstreeks via Bluetooth. Zet de laser aan en elke meting komt vanzelf in de app. De app herkent het formaat zelf, of leert het met één controlemeting.';

function planned(
  id: string, kind: DeviceKind, brand: string, model: string,
  accuracy: string, connection: string, explain: string,
): DeviceAdapter {
  const notYet = async () => { throw new Error(`${brand} ${model} wordt binnenkort ondersteund`); };
  return { id, kind, brand, model, accuracy, connection, status: 'binnenkort', explain, connect: notYet, disconnect: async () => {} };
}

export const DEVICES: DeviceAdapter[] = [
  bleLaser('bt-direct', 'AYB', 'Elke Bluetooth-laser, elk merk', 'zoals uw laser',
    'Kies dit als uw merk er niet tussen staat. De app verbindt rechtstreeks, herkent het formaat zelf of leert het met één controlemeting.',
    'Leermodus getest met gesimuleerde lasers'),
  keyboardLaser(),
  manual(),
  simulatedLaser(),
  bleLaser('leica-disto', 'Leica', 'DISTO D1, D2, D110, D510, D810, X3, X4, X6, S910', '± 1 mm',
    'Rechtstreeks via Bluetooth: afstand en helling, en meten vanaf de tablet. Hoeken met de DST 360-voet volgen na het Leica-partnerprogramma.',
    'Protocol door anderen bevestigd op DISTO D110 en D810'),
  bleLaser('bosch-glm', 'Bosch', 'GLM C-reeks, PLR C-reeks, AdvancedDistance 50C', '± 1,5 mm',
    'Rechtstreeks via Bluetooth: afstand en helling. Elke meting met de knop komt meteen in de app.',
    'Protocol door anderen bevestigd op PLR 30 C en AdvancedDistance 50C'),
  bleLaser('mileseey', 'Mileseey', 'P7, P9, T7, D5T, M120, M130 en klonen (Hersch, Suaoki, …)', '± 2 mm',
    'Rechtstreeks via Bluetooth. Zet Bluetooth op de laser in stand "A" (automatisch versturen) en kies meter.',
    'Protocol door anderen bevestigd op P7, T7, D5T, M120, Hersch LEM50'),
  bleLaser('stanley-tlm', 'Stanley', 'TLM99s, TLM99si, TLM165si', '± 2 mm', AUTO,
    'Protocol door anderen bevestigd op TLM99s'),
  bleLaser('stabila-ld', 'Stabila', 'LD 250 BT, LD 520, LD 530 BT', '± 1,5 mm', AUTO, 'Nog niet getest op een echt toestel'),
  bleLaser('hilti-pd', 'Hilti', 'PD-CS, PD-I, PD-38', '± 1 mm', AUTO, 'Nog niet getest op een echt toestel'),
  bleLaser('dewalt', 'DeWalt', 'DW03050, DW03101, DW03201, DW0330S', '± 1,5 mm', AUTO, 'Nog niet getest op een echt toestel'),
  bleLaser('andere-merken', 'Andere merken', 'Laserliner, Huepar, UNI-T, Sndway, Einhell, Würth, Makita, Milwaukee, Parkside, Geo-Fennel, Sola, …', 'zoals uw laser', AUTO,
    'Werkt als de laser zijn maat via Bluetooth verstuurt; anders toetsenbordmodus of zelf ingeven'),
  planned('owl-scan', 'scan', '3DMakerPro', 'Owl', '± 5 mm op 10 m', 'Bestand (E57 of PLY)',
    'Scan de volledige ruimte in één keer en laad het bestand in de app.'),
  planned('scan-file', 'scan', 'AYB', 'Scanbestand van elke scanner', 'afhankelijk van scanner', 'Bestand (E57, PLY of LAS)',
    'Werkt met de meeste 3D-scanners die een standaard bestand maken.'),
  planned('dji-drone', 'drone', 'DJI', 'Mini-reeks (onder 250 g)', '± 2 tot 5 cm', 'Wifi / afstandsbediening',
    'Vliegt automatisch over het dak. Samen met online 3D-data wordt het dak opgebouwd.'),
];

export const deviceById = (id: string | undefined) => DEVICES.find((d) => d.id === id);

export const KIND_LABEL: Record<DeviceKind, string> = {
  laser: 'Laser',
  scan: 'Scanner',
  drone: 'Drone',
  manual: 'Zelf ingeven',
};
