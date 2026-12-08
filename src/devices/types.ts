// De adapterlaag: elk meettoestel (laser, scanner, drone, manuele invoer)
// praat via dezelfde taal met de rest van de app. Zo kan later elk merk
// toegevoegd worden zonder dat de rest van de app moet veranderen.

export type DeviceKind = 'laser' | 'scan' | 'drone' | 'manual';
export type DeviceStatus = 'beschikbaar' | 'simulatie' | 'binnenkort';

/** Eén meting, in meter en graden. */
export interface Measurement {
  distance: number; // m
  angleH?: number; // horizontale hoek in graden (bv. DST 360)
  angleV?: number; // verticale hoek / helling in graden
  at: number; // tijdstip (ms)
  source: string; // device id
}

/** Een gescande ruimte of dak, als puntenwolk-bestand of lijnenschets. */
export interface ScanResult {
  points: number;
  file?: string;
  source: string;
  /** de ruimte die uit de scan gehaald werd (muren met de klok mee, hoogte, vloer) */
  room?: import('./scan/room').ScannedRoom;
}

export interface DeviceAdapter {
  id: string;
  kind: DeviceKind;
  brand: string;
  model: string;
  accuracy: string; // voor de vakman, bv. "± 1 mm"
  connection: string; // "Bluetooth", "Bestand (E57/PLY)", "Wifi"
  status: DeviceStatus;
  explain: string;
  /** Eerlijk: op welke toestellen dit al bevestigd is. */
  tested?: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Vraagt één meting. Lasers en manuele invoer ondersteunen dit. */
  measure?(): Promise<Measurement>;
  /** Importeert een volledige scan. Scanners ondersteunen dit. */
  importScan?(file?: File): Promise<ScanResult>;
}
