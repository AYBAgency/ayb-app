import { t as tx } from '../lib/ui';
// Vakgebieden. Elke vakman krijgt enkel de module van zijn eigen vak.
export type TradeId = 'aannemer' | 'renovatie' | 'dak' | 'gevel' | 'ramen' | 'grond' | 'schilder' | 'tuin' | 'vloer' | 'zonwering' | 'afwerking';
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
  /** Waar het meten standaard begint (binnen, gevel of tuin). */
  area?: 'binnen' | 'buiten' | 'tuin';
}

export const TRADES: Trade[] = [
  {
    id: 'aannemer',
    name: tx('Totaalaannemer'),
    short: tx('Aannemer'),
    module: 'plattegrond',
    description: tx('Plattegrond van het hele huis, alle werken in één offerte.'),
    serviceExample: tx('Nieuwbouw en verbouwing: ruwbouw, technieken, ramen en afwerking.'),
    defaultMode: 'stuk',
    hourly: 52,
    rates: [
      { id: 'strip', label: 'Afbraak en strippen', unit: 'm²', price: 18 },
      { id: 'chape', label: 'Chape en vloeropbouw', unit: 'm²', price: 22 },
      { id: 'elek', label: 'Elektriciteit', unit: 'm²', price: 25 },
      { id: 'raam', label: 'Raam plaatsen', unit: 'stuk', price: 180 },
      { id: 'tegels', label: 'Tegelwerk', unit: 'm²', price: 45 },
      { id: 'vloer', label: 'Vloer leggen', unit: 'm²', price: 28 },
      { id: 'pleister', label: 'Pleisterwerk', unit: 'm²', price: 22 },
      { id: 'techniek', label: 'Technieken plaatsen', unit: 'stuk', price: 900 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
  {
    id: 'renovatie',
    name: tx('Renovatie'),
    short: tx('Renovatie'),
    module: 'plattegrond',
    description: tx('Plattegrond van elke ruimte om bestaande woningen te vernieuwen.'),
    serviceExample: tx('Strippen, isoleren, badkamers, keukens, vloeren en wanden.'),
    defaultMode: 'uur',
    hourly: 48,
    rates: [
      { id: 'strip', label: 'Afbraak en strippen', unit: 'm²', price: 18 },
      { id: 'isolatie', label: 'Binnenisolatie', unit: 'm²', price: 26 },
      { id: 'pleister', label: 'Pleisterwerk', unit: 'm²', price: 22 },
      { id: 'tegels', label: 'Tegelwerk', unit: 'm²', price: 45 },
      { id: 'vloer', label: 'Vloer leggen', unit: 'm²', price: 28 },
      { id: 'elek', label: 'Elektriciteit', unit: 'm²', price: 25 },
      { id: 'deur', label: 'Binnendeur plaatsen', unit: 'stuk', price: 140 },
      { id: 'techniek', label: 'Badkamer of keuken plaatsen', unit: 'stuk', price: 1800 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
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
    id: 'gevel',
    area: 'buiten',
    name: tx('Gevelwerken'),
    short: tx('Gevelwerker'),
    module: 'plattegrond',
    description: tx('Elke gevel op maat, met ramen en deuren eruit gerekend.'),
    serviceExample: tx('Gevelisolatie, crepi, steenstrips, gevelbekleding, reinigen en voegen.'),
    defaultMode: 'stuk',
    hourly: 50,
    rates: [
      { id: 'reinig', label: 'Gevel reinigen', unit: 'm²', price: 12 },
      { id: 'voegen', label: 'Voegwerk', unit: 'm²', price: 35 },
      { id: 'crepi', label: 'Crepi of sierpleister', unit: 'm²', price: 42 },
      { id: 'bekleding', label: 'Gevelbekleding plaatsen', unit: 'm²', price: 55 },
      { id: 'isolatie', label: 'Gevelisolatie plaatsen', unit: 'm²', price: 48 },
      { id: 'dorpel', label: 'Dorpel plaatsen', unit: 'stuk', price: 65 },
    ],
    devices: ['laser', 'manual'],
  },
  {
    id: 'ramen',
    name: tx('Schrijnwerk: ramen en deuren'),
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
    id: 'grond',
    area: 'tuin',
    name: tx('Grond- en afbraakwerken'),
    short: tx('Grondwerker'),
    module: 'plattegrond',
    description: tx('Plattegrond van het terrein: uitgraven, afbreken, afvoeren en riolering.'),
    serviceExample: tx('Uitgraven, slopen, asbest, nivelleren, riolering en drainage.'),
    defaultMode: 'stuk',
    hourly: 58,
    rates: [
      { id: 'graaf', label: 'Uitgraven', unit: 'm²', price: 9 },
      { id: 'sloop', label: 'Afbreken', unit: 'm²', price: 24 },
      { id: 'afvoer', label: 'Grond afvoeren', unit: 'm²', price: 6 },
      { id: 'aanvul', label: 'Aanvullen en nivelleren', unit: 'm²', price: 5 },
      { id: 'riool', label: 'Riolering leggen', unit: 'm', price: 38 },
    ],
    devices: ['laser', 'manual'],
  },
  {
    id: 'schilder',
    name: tx('Schilderwerken'),
    short: tx('Schilder'),
    module: 'plattegrond',
    description: tx('Plattegrond van elke ruimte: wanden, plafonds, ramen en deuren.'),
    serviceExample: tx('Binnen- en buitenschilderwerk, lakwerk, behang en gevelverf.'),
    defaultMode: 'stuk',
    hourly: 46,
    rates: [
      { id: 'binnen', label: 'Schilderwerk binnen', unit: 'm²', price: 14 },
      { id: 'buiten', label: 'Schilderwerk buiten', unit: 'm²', price: 22 },
      { id: 'lak', label: 'Lakwerk per raam of deur', unit: 'stuk', price: 85 },
      { id: 'behang', label: 'Behangen', unit: 'm²', price: 16 },
      { id: 'voorbereid', label: 'Voorbereiding (plamuren, schuren)', unit: 'm²', price: 8 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
  {
    id: 'tuin',
    area: 'tuin',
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
  {
    id: 'vloer',
    name: tx('Vloerwerken'),
    short: tx('Vloerder'),
    module: 'plattegrond',
    description: tx('Plattegrond van elke ruimte met de exacte vloeroppervlakte en plinten.'),
    serviceExample: tx('Tegels, parket, PVC, gietvloeren, chape en vloerverwarming.'),
    defaultMode: 'stuk',
    hourly: 48,
    rates: [
      { id: 'vloer', label: 'Vloer leggen', unit: 'm²', price: 28 },
      { id: 'tegels', label: 'Tegelwerk', unit: 'm²', price: 45 },
      { id: 'giet', label: 'Gietvloer', unit: 'm²', price: 40 },
      { id: 'chape', label: 'Chape', unit: 'm²', price: 20 },
      { id: 'schuren', label: 'Parket schuren', unit: 'm²', price: 18 },
    ],
    devices: ['laser', 'scan', 'manual'],
  },
  {
    id: 'zonwering',
    area: 'buiten',
    name: tx("Zonwering, veranda's en overkappingen"),
    short: tx('Zonwering'),
    module: 'plattegrond',
    description: tx('Ramen en terras op maat voor screens, rolluiken, zonnetenten en veranda\'s.'),
    serviceExample: tx("Screens, rolluiken, knikarmschermen, terrasoverkappingen en veranda's."),
    defaultMode: 'stuk',
    hourly: 52,
    rates: [
      { id: 'screen', label: 'Screen of rolluik plaatsen', unit: 'stuk', price: 150 },
      { id: 'zonnetent', label: 'Zonnetent plaatsen', unit: 'stuk', price: 320 },
      { id: 'overkapping', label: 'Terrasoverkapping plaatsen', unit: 'm²', price: 70 },
      { id: 'veranda', label: 'Veranda plaatsen', unit: 'm²', price: 110 },
    ],
    devices: ['laser', 'manual'],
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
];

export const tradeById = (id: TradeId | undefined) => TRADES.find((t) => t.id === id);
