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
  simulatedLaser(),
  manual(),
  planned('leica-disto-x6', 'laser', 'Leica', 'DISTO X6 + DST 360', '± 1 mm', 'Bluetooth',
    'Meet afstanden én hoeken. Met de DST 360-voet tekent de app de ruimte vanzelf.'),
  planned('bosch-glm', 'laser', 'Bosch', 'GLM 50-27 C / 100-25 C', '± 1,5 mm', 'Bluetooth',
    'Elke meting komt meteen in de app terecht, zonder overtypen.'),
  planned('owl-scan', 'scan', '3DMakerPro', 'Owl', '± 5 mm op 10 m', 'Bestand (E57 of PLY)',
    'Scan de volledige ruimte in één keer en laad het bestand in de app.'),
  planned('scan-file', 'scan', 'Elke scanner', 'Scanbestand inladen', 'afhankelijk van scanner', 'Bestand (E57, PLY of LAS)',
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
