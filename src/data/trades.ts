import { t as tx } from '../lib/ui';
// Vakgebieden. Elke vakman krijgt enkel de module van zijn eigen vak.
export type TradeId = 'dak' | 'ramen' | 'afwerking' | 'tuin';
export type LabourMode = 'uur' | 'stuk';

export interface LabourRate {
  id: string;
  label: string;
  unit: string; // 'uur', 'm²', 'stuk', 'm'
  price: number; // excl. btw
}

export interface Trade {
  id: TradeId;
  name: string;
  short: string;
  module: '3d-dak' | 'plattegrond';
  description: string;
  serviceExample: string;
  defaultMode: LabourMode;
  hourly: number;
  rates: LabourRate[];
  devices: string[]; // aanbevolen meettoestel-types
}

export const TRADES: Trade[] = [
  {
    id: 'dak',
    name: tx('Dakwerken'),
    short: tx('Dakdekker'),
    module: '3d-dak',
    description: tx('3D-dak uit online hoogtedata en drone, met automatische materiaallijst.'),
    serviceExample: tx('Hellende daken: pannen, leien, isolatie, goten en dakramen.'),
    defaultMode: 'stuk',
    hourly: 55,
    rates: [
      { id: 'pannen', label: 'Pannen leggen', unit: 'm²', price: 38 },
      { id: 'isolatie', label: 'Dakisolatie plaatsen', unit: 'm²', price: 24 },
      { id: 'goot', label: 'Zinken goot plaatsen', unit: 'm', price: 62 },
      { id: 'afbraak', label: 'Oude dakbedekking afbreken', unit: 'm²', price: 12 },
      { id: 'plat', label: 'Plat dak afwerken', unit: 'm²', price: 34 },
      { id: 'zink', label: 'Zinken dak plaatsen', unit: 'm²', price: 55 },
      { id: 'dakraam', label: 'Dakraam plaatsen', unit: 'stuk', price: 280 },
    ],
    devices: ['drone', 'laser', 'manual'],
  },
  {
    id: 'ramen',
    name: tx('Ramen en deuren'),
    short: tx('Schrijnwerker'),
    module: 'plattegrond',
    description: tx('Plattegrond van binnen en buiten, elk raam en elke deur op maat.'),
    serviceExample: tx('PVC, aluminium en houten ramen en deuren, plaatsing en afwerking.'),
    defaultMode: 'stuk',
    hourly: 52,
    rates: [
      { id: 'raam', label: 'Raam plaatsen', unit: 'stuk', price: 180 },
      { id: 'deur', label: 'Buitendeur plaatsen', unit: 'stuk', price: 320 },
      { id: 'afwerking', label: 'Binnenafwerking per raam', unit: 'stuk', price: 95 },
      { id: 'afvoer', label: 'Oude ramen afvoeren', unit: 'stuk', price: 35 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
  {
    id: 'afwerking',
    name: tx('Afwerking'),
    short: tx('Afwerker'),
    module: 'plattegrond',
    description: tx('Plattegrond van elke ruimte voor vloeren, wanden en plafonds.'),
    serviceExample: tx('Vloeren, tegels, pleisterwerk, schilderwerk en gyproc.'),
    defaultMode: 'uur',
    hourly: 48,
    rates: [
      { id: 'vloer', label: 'Vloer leggen', unit: 'm²', price: 28 },
      { id: 'tegels', label: 'Tegelwerk', unit: 'm²', price: 45 },
      { id: 'pleister', label: 'Pleisterwerk', unit: 'm²', price: 22 },
      { id: 'schilder', label: 'Schilderwerk', unit: 'm²', price: 14 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
  {
    id: 'tuin',
    name: tx('Tuinaanleg'),
    short: tx('Hovenier'),
    module: 'plattegrond',
    description: tx('Plattegrond van de tuin met terras, paden en beplanting.'),
    serviceExample: tx('Terrassen, opritten, gazon, beplanting en afsluitingen.'),
    defaultMode: 'uur',
    hourly: 45,
    rates: [
      { id: 'terras', label: 'Terras aanleggen', unit: 'm²', price: 65 },
      { id: 'gazon', label: 'Gazon aanleggen', unit: 'm²', price: 9 },
      { id: 'haag', label: 'Haag planten', unit: 'm', price: 18 },
      { id: 'afsluiting', label: 'Afsluiting plaatsen', unit: 'm', price: 42 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
];

export const tradeById = (id: TradeId | undefined) => TRADES.find((t) => t.id === id);
