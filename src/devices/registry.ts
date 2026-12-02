import type { DeviceAdapter, DeviceKind, Measurement } from './types';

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
    model: 'Elke Bluetooth-laser',
    accuracy: 'zoals uw laser',
    connection: 'Bluetooth, als toetsenbord',
    status: 'beschikbaar',
    explain: 'Werkt nu al met de meeste Bluetooth-lasers. Koppel de laser met de tablet en elke meting komt vanzelf in de app.',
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

function planned(
  id: string, kind: DeviceKind, brand: string, model: string,
  accuracy: string, connection: string, explain: string,
): DeviceAdapter {
  const notYet = async () => { throw new Error(`${brand} ${model} wordt binnenkort ondersteund`); };
  return { id, kind, brand, model, accuracy, connection, status: 'binnenkort', explain, connect: notYet, disconnect: async () => {} };
}

export const DEVICES: DeviceAdapter[] = [
  keyboardLaser(),
  simulatedLaser(),
  manual(),
  // Rechtstreekse koppeling per merk: meet ook hoeken en werkt zonder toetsenbordmodus.
  planned('leica-disto', 'laser', 'Leica', 'DISTO (D1, D2, D110, D510, D810, X3, X4, X6)', '± 1 mm', 'Bluetooth',
    'Rechtstreeks gekoppeld. Met de DST 360-voet meet u ook hoeken en tekent de app de ruimte vanzelf.'),
  planned('bosch-glm', 'laser', 'Bosch', 'GLM C-reeks en PLR C-reeks', '± 1,5 mm', 'Bluetooth',
    'Rechtstreeks gekoppeld. Elke meting komt meteen in de app terecht.'),
  planned('stabila-ld', 'laser', 'Stabila', 'LD 250 BT en LD 520', '± 1,5 mm', 'Bluetooth',
    'Rechtstreeks gekoppeld. Elke meting komt meteen in de app terecht.'),
  planned('hilti-pd', 'laser', 'Hilti', 'PD-CS', '± 1 mm', 'Bluetooth',
    'Rechtstreeks gekoppeld. Elke meting komt meteen in de app terecht.'),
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
