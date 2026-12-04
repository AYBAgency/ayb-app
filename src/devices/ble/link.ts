/**
 * De echte Bluetooth-verbinding, via @capacitor-community/bluetooth-le.
 * Werkt in de iPad- en Android-app, en in Chrome (Web Bluetooth) voor de voorbeeldversie.
 */
import { BleClient, type BleService } from '@capacitor-community/bluetooth-le';
import { ALL_SERVICES, type GattService } from './protocols';
import { openSession, type GattLink, type LaserSession } from './session';

let ready: Promise<void> | null = null;
export const initBle = () => (ready ??= BleClient.initialize({ androidNeverForLocation: true }));

const toBytes = (v: DataView) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
const toView = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

const mapServices = (s: BleService[]): GattService[] => s.map((x) => ({
  uuid: x.uuid.toLowerCase(),
  characteristics: x.characteristics.map((c) => ({
    uuid: c.uuid.toLowerCase(),
    notify: c.properties.notify, indicate: c.properties.indicate, read: c.properties.read,
    write: c.properties.write, writeWithoutResponse: c.properties.writeWithoutResponse,
  })),
}));

export function bleLink(deviceId: string): GattLink {
  return {
    getServices: async () => mapServices(await BleClient.getServices(deviceId)),
    subscribe: (s, c, cb) => BleClient.startNotifications(deviceId, s, c, (v) => cb(toBytes(v))),
    write: (s, c, d, noResp) => (noResp ? BleClient.writeWithoutResponse(deviceId, s, c, toView(d)) : BleClient.write(deviceId, s, c, toView(d))),
    read: async (s, c) => toBytes(await BleClient.read(deviceId, s, c)),
    disconnect: () => BleClient.disconnect(deviceId),
  };
}

/** Verbindt met een laser en geeft een sessie terug die metingen doorgeeft. */
export async function connectLaser(deviceId: string, name: string, onLost?: () => void): Promise<LaserSession> {
  await initBle();
  await BleClient.connect(deviceId, () => onLost?.(), { timeout: 15000 });
  try {
    return await openSession(bleLink(deviceId), name);
  } catch (e) {
    await BleClient.disconnect(deviceId).catch(() => { /* al weg */ });
    throw e;
  }
}

/**
 * Toont de lijst met Bluetooth-toestellen in de buurt (systeemvenster) en geeft de gekozen laser.
 * We tonen alle toestellen: veel merkloze lasers maken hun diensten pas na het verbinden bekend.
 */
export async function chooseLaser(): Promise<{ deviceId: string; name: string }> {
  await initBle();
  const d = await BleClient.requestDevice({ optionalServices: ALL_SERVICES });
  return { deviceId: d.deviceId, name: d.name ?? 'Bluetooth-laser' };
}
