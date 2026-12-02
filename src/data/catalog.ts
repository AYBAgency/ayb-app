import type { TradeId } from './trades';

// Keuzes die de klant aan tafel maakt, per vak.
// De prijzen zijn VOORBEELDPRIJZEN (aankoopprijs bij de leverancier, excl. btw)
// tot de vakman de prijslijst van zijn eigen leverancier inlaadt.

export type Basis =
  | 'dak' // dakoppervlakte (hellend)
  | 'plat' // plat dak
  | 'goot' // gootlengte
  | 'ramen-m2' // oppervlakte van alle ramen
  | 'ramen' // aantal ramen
  | 'deuren' // aantal deuren
  | 'vloer' // vloeroppervlakte binnen
  | 'wanden' // wandoppervlakte binnen
  | 'tuin' // oppervlakte tuin/buiten
  | 'tuin-omtrek'; // omtrek tuin

export interface Option {
  id: string;
  label: string;
  sub?: string;
  price: number; // aankoopprijs materiaal per eenheid
  labour?: string; // id van het arbeidstarief (Account.rates)
  labourBasis?: Basis; // arbeid op een andere eenheid dan het materiaal (bv. per raam i.p.v. per m²)
  hours?: number; // uren per eenheid (als de vakman per uur rekent)
  swatch?: string; // kleurstaal
  none?: boolean; // "geen" / "niet nodig"
}

export interface Group {
  id: string;
  title: string;
  question: string;
  basis: Basis;
  options: Option[];
}

export const BASIS_UNIT: Record<Basis, string> = {
  dak: 'm²', plat: 'm²', goot: 'm', 'ramen-m2': 'm²', ramen: 'stuk', deuren: 'stuk', vloer: 'm²', wanden: 'm²', tuin: 'm²', 'tuin-omtrek': 'm',
};

export const CATALOG: Record<TradeId, Group[]> = {
  dak: [
    { id: 'bedekking', title: 'Dakbedekking', question: 'Welke dakbedekking wil de klant?', basis: 'dak', options: [
      { id: 'pan-rood', label: 'Keramische pan', sub: 'Natuurrood', price: 28, labour: 'pannen', hours: 0.45, swatch: '#9b3d26' },
      { id: 'pan-antraciet', label: 'Keramische pan', sub: 'Antraciet mat', price: 31, labour: 'pannen', hours: 0.45, swatch: '#2f3133' },
      { id: 'betonpan', label: 'Betonpan', sub: 'Antraciet', price: 19, labour: 'pannen', hours: 0.4, swatch: '#3b3d40' },
      { id: 'natuurleien', label: 'Natuurleien', sub: 'Blauwgrijs', price: 48, labour: 'pannen', hours: 0.8, swatch: '#3c4552' },
      { id: 'kunstleien', label: 'Kunstleien', sub: 'Zwart', price: 26, labour: 'pannen', hours: 0.6, swatch: '#1f2125' },
    ] },
    { id: 'onderdak', title: 'Onderdak', question: 'Nieuw dampopen onderdak?', basis: 'dak', options: [
      { id: 'folie', label: 'Dampopen folie', sub: 'Aanbevolen bij nieuwe bedekking', price: 4.5, hours: 0.08 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'isolatie', title: 'Isolatie', question: 'Wordt het dak geïsoleerd?', basis: 'dak', options: [
      { id: 'pir12', label: 'PIR 12 cm', sub: 'Rd ≈ 5,4', price: 24, labour: 'isolatie', hours: 0.3 },
      { id: 'pir16', label: 'PIR 16 cm', sub: 'Rd ≈ 7,2 · premie mogelijk', price: 31, labour: 'isolatie', hours: 0.32 },
      { id: 'geen', label: 'Geen isolatie', price: 0, none: true },
    ] },
    { id: 'plat', title: 'Plat dak', question: 'Afwerking van het platte dak?', basis: 'plat', options: [
      { id: 'epdm', label: 'EPDM', sub: 'Rubber, 1 stuk', price: 22, labour: 'pannen', hours: 0.35 },
      { id: 'roofing', label: 'Roofing', sub: '2 lagen', price: 18, labour: 'pannen', hours: 0.4 },
      { id: 'geen', label: 'Niet van toepassing', price: 0, none: true },
    ] },
    { id: 'goten', title: 'Goten', question: 'Welke goten?', basis: 'goot', options: [
      { id: 'zink', label: 'Zink', sub: 'Natuurzink', price: 38, labour: 'goot', hours: 0.5, swatch: '#8d949b' },
      { id: 'pvc', label: 'PVC', sub: 'Grijs', price: 14, labour: 'goot', hours: 0.35, swatch: '#6b7075' },
      { id: 'geen', label: 'Bestaande goten blijven', price: 0, none: true },
    ] },
    { id: 'afbraak', title: 'Afbraak', question: 'Oude dakbedekking afbreken en afvoeren?', basis: 'dak', options: [
      { id: 'ja', label: 'Ja, afbreken en afvoeren', sub: 'Incl. container', price: 3, labour: 'afbraak', hours: 0.2 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
  ],
  ramen: [
    { id: 'materiaal', title: 'Ramen', question: 'Welk materiaal voor de ramen?', basis: 'ramen-m2', options: [
      { id: 'pvc', label: 'PVC', sub: 'Onderhoudsvrij', price: 320, labour: 'raam', hours: 1.2, labourBasis: 'ramen' },
      { id: 'alu', label: 'Aluminium', sub: 'Slanke profielen', price: 520, labour: 'raam', hours: 1.4, labourBasis: 'ramen' },
      { id: 'hout', label: 'Hout', sub: 'Meranti, gelakt', price: 610, labour: 'raam', hours: 1.6, labourBasis: 'ramen' },
    ] },
    { id: 'glas', title: 'Beglazing', question: 'Welk glas?', basis: 'ramen-m2', options: [
      { id: 'dubbel', label: 'Dubbel glas', sub: 'U = 1,0', price: 0, none: true },
      { id: 'triple', label: 'Driedubbel glas', sub: 'U = 0,6 · premie mogelijk', price: 85 },
      { id: 'veilig', label: 'Veiligheidsglas', sub: 'Gelaagd, inbraakwerend', price: 60 },
    ] },
    { id: 'kleur', title: 'Kleur', question: 'Welke kleur?', basis: 'ramen-m2', options: [
      { id: 'wit', label: 'Wit', price: 0, none: true, swatch: '#f2f2ee' },
      { id: 'antraciet', label: 'Antraciet', sub: 'RAL 7016', price: 28, swatch: '#383e42' },
      { id: 'zwart', label: 'Zwart', sub: 'RAL 9005', price: 32, swatch: '#141414' },
      { id: 'creme', label: 'Crème', sub: 'RAL 9001', price: 28, swatch: '#e8e1cf' },
    ] },
    { id: 'deur', title: 'Buitendeuren', question: 'Welke buitendeur?', basis: 'deuren', options: [
      { id: 'pvc', label: 'PVC-deur', price: 1450, labour: 'deur', hours: 4 },
      { id: 'alu', label: 'Aluminium deur', price: 2650, labour: 'deur', hours: 4.5 },
      { id: 'hout', label: 'Houten deur', price: 2900, labour: 'deur', hours: 5 },
    ] },
    { id: 'afwerking', title: 'Binnenafwerking', question: 'Binnenkant mee afwerken?', basis: 'ramen', options: [
      { id: 'ja', label: 'Ja, met tabletten en kader', price: 45, labour: 'afwerking', hours: 1.5 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
    { id: 'afvoer', title: 'Oude ramen', question: 'Oude ramen uitbreken en afvoeren?', basis: 'ramen', options: [
      { id: 'ja', label: 'Ja, uitbreken en afvoeren', price: 0, labour: 'afvoer', hours: 0.75 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
  ],
  afwerking: [
    { id: 'vloer', title: 'Vloer', question: 'Welke vloer?', basis: 'vloer', options: [
      { id: 'laminaat', label: 'Laminaat', sub: 'Eikdecor', price: 18, labour: 'vloer', hours: 0.35, swatch: '#b08a5a' },
      { id: 'pvc', label: 'PVC-klikvloer', sub: 'Waterbestendig', price: 29, labour: 'vloer', hours: 0.35, swatch: '#9c8468' },
      { id: 'parket', label: 'Parket eik', sub: 'Geolied', price: 58, labour: 'vloer', hours: 0.6, swatch: '#c49a63' },
      { id: 'tegels', label: 'Tegels 60×60', sub: 'Keramisch', price: 35, labour: 'tegels', hours: 0.8, swatch: '#b9b5ad' },
      { id: 'geen', label: 'Geen nieuwe vloer', price: 0, none: true },
    ] },
    { id: 'wanden', title: 'Wanden', question: 'Wat gebeurt er met de wanden?', basis: 'wanden', options: [
      { id: 'schilderen', label: 'Schilderen', sub: '2 lagen', price: 3, labour: 'schilder', hours: 0.25 },
      { id: 'pleisteren', label: 'Pleisteren', sub: 'Klaar om te schilderen', price: 6, labour: 'pleister', hours: 0.35 },
      { id: 'geen', label: 'Niets', price: 0, none: true },
    ] },
  ],
  tuin: [
    { id: 'verharding', title: 'Terras en paden', question: 'Welke verharding?', basis: 'tuin', options: [
      { id: 'keramisch', label: 'Keramische terrastegels', sub: '60×60, 2 cm', price: 55, labour: 'terras', hours: 0.9, swatch: '#8f8a80' },
      { id: 'klinkers', label: 'Betonklinkers', sub: 'Antraciet', price: 28, labour: 'terras', hours: 0.7, swatch: '#4a4c4f' },
      { id: 'vlonder', label: 'Houten vlonder', sub: 'Hardhout', price: 68, labour: 'terras', hours: 1, swatch: '#7b5a3c' },
      { id: 'gazon', label: 'Gazon', sub: 'Graszoden', price: 6, labour: 'gazon', hours: 0.1, swatch: '#4f7a3a' },
    ] },
    { id: 'afsluiting', title: 'Afsluiting', question: 'Afsluiting rondom?', basis: 'tuin-omtrek', options: [
      { id: 'draad', label: 'Draadafsluiting', sub: 'Groen, 1,5 m', price: 12, labour: 'afsluiting', hours: 0.25 },
      { id: 'schutting', label: 'Houten schutting', sub: '1,8 m', price: 45, labour: 'afsluiting', hours: 0.6 },
      { id: 'haag', label: 'Haag', sub: 'Haagbeuk', price: 9, labour: 'haag', hours: 0.2 },
      { id: 'geen', label: 'Geen', price: 0, none: true },
    ] },
  ],
};
