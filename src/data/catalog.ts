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
  | 'tuin-omtrek' // omtrek tuin
  | 'nok' // noklengte (geschat uit de dakvlakken)
  | 'plint' // omtrek van de ruimtes binnen (plinten)
  | 'post'; // één keer per werf (forfait), bv. dakraam of steiger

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
  /** Kopje waaronder de keuze staat (bv. "Onder de pannen"). */
  section: string;
  /** Extra keuze: hoeft niet gekozen te worden (dan "niet nodig"). */
  optional?: boolean;
  options: Option[];
}

export const BASIS_UNIT: Record<Basis, string> = {
  dak: 'm²', plat: 'm²', goot: 'm', 'ramen-m2': 'm²', ramen: 'stuk', deuren: 'stuk', vloer: 'm²', wanden: 'm²', tuin: 'm²', 'tuin-omtrek': 'm', nok: 'm', plint: 'm', post: 'forfait',
};

export const CATALOG: Record<TradeId, Group[]> = {
  dak: [
    { id: 'bedekking', section: 'Het dak', title: 'Dakbedekking', question: 'Welke dakbedekking wil de klant?', basis: 'dak', options: [
      { id: 'pan-rood', label: 'Keramische pan', sub: 'Natuurrood', price: 28, labour: 'pannen', hours: 0.45, swatch: '#9b3d26' },
      { id: 'pan-antraciet', label: 'Keramische pan', sub: 'Antraciet mat', price: 31, labour: 'pannen', hours: 0.45, swatch: '#2f3133' },
      { id: 'pan-zwart', label: 'Keramische pan', sub: 'Zwart verglaasd', price: 36, labour: 'pannen', hours: 0.45, swatch: '#151618' },
      { id: 'betonpan', label: 'Betonpan', sub: 'Antraciet', price: 19, labour: 'pannen', hours: 0.4, swatch: '#3b3d40' },
      { id: 'betonpan-rood', label: 'Betonpan', sub: 'Rood', price: 18, labour: 'pannen', hours: 0.4, swatch: '#8a3a28' },
      { id: 'natuurleien', label: 'Natuurleien', sub: 'Blauwgrijs', price: 48, labour: 'pannen', hours: 0.8, swatch: '#3c4552' },
      { id: 'kunstleien', label: 'Kunstleien', sub: 'Zwart', price: 26, labour: 'pannen', hours: 0.6, swatch: '#1f2125' },
      { id: 'zink-fels', label: 'Zink staande naad', sub: 'Voorverweerd grijs', price: 72, labour: 'zink', hours: 1, swatch: '#7d848a' },
      { id: 'zonnepan', label: 'Indak-zonnepanelen', sub: 'Zwart, met pannen errond', price: 165, labour: 'pannen', hours: 0.9, swatch: '#10141c' },
    ] },
    { id: 'plat', section: 'Het dak', title: 'Plat dak', question: 'Afwerking van het platte dak?', basis: 'plat', options: [
      { id: 'epdm', label: 'EPDM', sub: 'Rubber, 1 stuk', price: 22, labour: 'plat', hours: 0.35 },
      { id: 'roofing', label: 'Roofing', sub: '2 lagen', price: 18, labour: 'plat', hours: 0.4 },
      { id: 'pvc-baan', label: 'PVC-dakbaan', sub: 'Gelast, lichtgrijs', price: 24, labour: 'plat', hours: 0.4 },
      { id: 'vloeibaar', label: 'Vloeibare dakbedekking', sub: 'Polyurethaan, naadloos', price: 34, labour: 'plat', hours: 0.3 },
      { id: 'groendak', label: 'Groendak', sub: 'Sedum op EPDM', price: 62, labour: 'plat', hours: 0.55 },
      { id: 'geen', label: 'Niet van toepassing', price: 0, none: true },
    ] },
    { id: 'onderdak', section: 'Onder de pannen', title: 'Onderdak', question: 'Nieuw dampopen onderdak?', basis: 'dak', options: [
      { id: 'folie', label: 'Dampopen folie', sub: 'Aanbevolen bij nieuwe bedekking', price: 4.5, hours: 0.08 },
      { id: 'folie-plus', label: 'Dampopen folie', sub: 'Versterkt, UV-bestendig', price: 7, hours: 0.08 },
      { id: 'houtvezel', label: 'Houtvezelplaat', sub: 'Onderdak dat ook isoleert', price: 19, hours: 0.15 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'isolatie', section: 'Onder de pannen', title: 'Isolatie', question: 'Wordt het dak geïsoleerd?', basis: 'dak', options: [
      { id: 'pir12', label: 'PIR 12 cm', sub: 'Rd ≈ 5,4', price: 24, labour: 'isolatie', hours: 0.3 },
      { id: 'pir16', label: 'PIR 16 cm', sub: 'Rd ≈ 7,2 · premie mogelijk', price: 31, labour: 'isolatie', hours: 0.32 },
      { id: 'sarking', label: 'Sarking PIR 14 cm', sub: 'Op de kepers · premie mogelijk', price: 38, labour: 'isolatie', hours: 0.4 },
      { id: 'glaswol', label: 'Glaswol 18 cm', sub: 'Tussen de kepers · premie mogelijk', price: 12, labour: 'isolatie', hours: 0.3 },
      { id: 'rotswol', label: 'Rotswol 18 cm', sub: 'Brandwerend · premie mogelijk', price: 15, labour: 'isolatie', hours: 0.3 },
      { id: 'houtvezel-iso', label: 'Houtvezel 20 cm', sub: 'Ecologisch, koel in de zomer', price: 29, labour: 'isolatie', hours: 0.35 },
      { id: 'cellulose', label: 'Cellulose', sub: 'Ingeblazen, ecologisch', price: 16, labour: 'isolatie', hours: 0.2 },
      { id: 'pur', label: 'PUR gespoten', sub: 'Naadloos, van binnenuit', price: 22, labour: 'isolatie', hours: 0.15 },
      { id: 'geen', label: 'Geen isolatie', price: 0, none: true },
    ] },
    { id: 'dampscherm', section: 'Onder de pannen', title: 'Dampscherm', question: 'Dampscherm aan de binnenkant?', basis: 'dak', optional: true, options: [
      { id: 'dampscherm', label: 'Dampremmende folie', sub: 'Standaard', price: 1.8, hours: 0.06 },
      { id: 'klimaat', label: 'Klimaatfolie', sub: 'Vochtvariabel', price: 3.5, hours: 0.06 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'latten', section: 'Onder de pannen', title: 'Tengels en panlatten', question: 'Tengels en panlatten vernieuwen?', basis: 'dak', optional: true, options: [
      { id: 'nieuw', label: 'Nieuwe tengels en panlatten', sub: 'Behandeld hout', price: 6, labour: 'pannen', hours: 0.1 },
      { id: 'geen', label: 'Bestaande blijven', price: 0, none: true },
    ] },
    { id: 'goten', section: 'Goten en afvoer', title: 'Goten', question: 'Welke goten?', basis: 'goot', options: [
      { id: 'zink', label: 'Zink', sub: 'Natuurzink', price: 38, labour: 'goot', hours: 0.5, swatch: '#8d949b' },
      { id: 'zink-bak', label: 'Zinken bakgoot', sub: 'Ingewerkt in de dakrand', price: 64, labour: 'goot', hours: 0.8, swatch: '#7f868c' },
      { id: 'koper', label: 'Koper', sub: 'Verkleurt naar bruin', price: 92, labour: 'goot', hours: 0.55, swatch: '#b0703f' },
      { id: 'alu', label: 'Aluminium', sub: 'Antraciet gelakt', price: 34, labour: 'goot', hours: 0.4, swatch: '#3a3d41' },
      { id: 'pvc', label: 'PVC', sub: 'Grijs', price: 14, labour: 'goot', hours: 0.35, swatch: '#6b7075' },
      { id: 'geen', label: 'Bestaande goten blijven', price: 0, none: true },
    ] },
    { id: 'afvoer', section: 'Goten en afvoer', title: 'Regenpijpen', question: 'Nieuwe regenpijpen?', basis: 'post', optional: true, options: [
      { id: 'zink', label: 'Zinken regenpijpen', sub: '2 stuks met bochten', price: 210, labour: 'goot', hours: 2 },
      { id: 'alu', label: 'Aluminium regenpijpen', sub: '2 stuks, antraciet', price: 190, labour: 'goot', hours: 2 },
      { id: 'pvc', label: 'PVC-regenpijpen', sub: '2 stuks, grijs', price: 70, labour: 'goot', hours: 1.5 },
      { id: 'geen', label: 'Bestaande blijven', price: 0, none: true },
    ] },
    { id: 'boeiboord', section: 'Afwerking', title: 'Dakranden en boeiboorden', question: 'Hoe worden de dakranden afgewerkt?', basis: 'goot', optional: true, options: [
      { id: 'trespa', label: 'Trespa of Rockpanel', sub: 'Onderhoudsvrij', price: 42, labour: 'goot', hours: 0.5 },
      { id: 'pvc', label: 'PVC-boeiboord', sub: 'Wit of antraciet', price: 24, labour: 'goot', hours: 0.4 },
      { id: 'hout', label: 'Hout', sub: 'Geschilderd', price: 20, labour: 'goot', hours: 0.6 },
      { id: 'zink', label: 'Zinken afdekking', price: 36, labour: 'goot', hours: 0.5 },
      { id: 'geen', label: 'Bestaande blijven', price: 0, none: true },
    ] },
    { id: 'nok', section: 'Afwerking', title: 'Nok', question: 'Hoe wordt de nok afgewerkt?', basis: 'nok', optional: true, options: [
      { id: 'droog', label: 'Droge nok', sub: 'Geventileerd, zonder mortel', price: 22, labour: 'pannen', hours: 0.4 },
      { id: 'mortel', label: 'Nokpannen in mortel', sub: 'Klassiek', price: 16, labour: 'pannen', hours: 0.5 },
      { id: 'geen', label: 'Bestaande blijft', price: 0, none: true },
    ] },
    { id: 'dakraam', section: 'Afwerking', title: 'Dakramen', question: 'Dakramen plaatsen?', basis: 'post', optional: true, options: [
      { id: '1', label: '1 dakraam', sub: 'Tuimelraam, 78×118', price: 690, labour: 'dakraam', hours: 4 },
      { id: '2', label: '2 dakramen', sub: 'Tuimelraam, 78×118', price: 1380, labour: 'dakraam', hours: 8 },
      { id: '1-elek', label: '1 dakraam elektrisch', sub: 'Met regensensor', price: 1290, labour: 'dakraam', hours: 5 },
      { id: 'geen', label: 'Geen dakramen', price: 0, none: true },
    ] },
    { id: 'lood', section: 'Afwerking', title: 'Schoorsteen en aansluitingen', question: 'Schoorsteen en aansluitingen?', basis: 'post', optional: true, options: [
      { id: 'lood', label: 'Nieuwe loketten in lood', sub: 'Rond schoorsteen en muren', price: 380, labour: 'pannen', hours: 4 },
      { id: 'weg', label: 'Schoorsteen afbreken', sub: 'Tot onder het dak', price: 150, labour: 'afbraak', hours: 6 },
      { id: 'geen', label: 'Niets aan doen', price: 0, none: true },
    ] },
    { id: 'afbraak', section: 'Werf', title: 'Afbraak', question: 'Oude dakbedekking afbreken en afvoeren?', basis: 'dak', options: [
      { id: 'ja', label: 'Ja, afbreken en afvoeren', sub: 'Incl. container', price: 3, labour: 'afbraak', hours: 0.2 },
      { id: 'asbest', label: 'Asbest verwijderen', sub: 'Golfplaten of leien, erkend afgevoerd', price: 14, labour: 'afbraak', hours: 0.35 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
    { id: 'steiger', section: 'Werf', title: 'Steiger', question: 'Steiger of hoogwerker nodig?', basis: 'post', optional: true, options: [
      { id: 'steiger', label: 'Gevelsteiger', sub: 'Met valbeveiliging', price: 950, hours: 6 },
      { id: 'hoogwerker', label: 'Hoogwerker', sub: 'Per dag', price: 320 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
  ],
  ramen: [
    { id: 'materiaal', section: 'Ramen', title: 'Ramen', question: 'Welk materiaal voor de ramen?', basis: 'ramen-m2', options: [
      { id: 'pvc', label: 'PVC', sub: 'Onderhoudsvrij', price: 320, labour: 'raam', hours: 1.2, labourBasis: 'ramen' },
      { id: 'alu', label: 'Aluminium', sub: 'Slanke profielen', price: 520, labour: 'raam', hours: 1.4, labourBasis: 'ramen' },
      { id: 'hout', label: 'Hout', sub: 'Meranti, gelakt', price: 610, labour: 'raam', hours: 1.6, labourBasis: 'ramen' },
      { id: 'hout-alu', label: 'Hout-aluminium', sub: 'Hout binnen, alu buiten', price: 720, labour: 'raam', hours: 1.6, labourBasis: 'ramen' },
    ] },
    { id: 'glas', section: 'Ramen', title: 'Beglazing', question: 'Welk glas?', basis: 'ramen-m2', options: [
      { id: 'dubbel', label: 'Dubbel glas', sub: 'U = 1,0', price: 0, none: true },
      { id: 'triple', label: 'Driedubbel glas', sub: 'U = 0,6 · premie mogelijk', price: 85 },
      { id: 'veilig', label: 'Veiligheidsglas', sub: 'Gelaagd, inbraakwerend', price: 60 },
      { id: 'zon', label: 'Zonwerend glas', sub: 'Houdt de warmte buiten', price: 45 },
      { id: 'akoestisch', label: 'Akoestisch glas', sub: 'Minder straatlawaai', price: 70 },
      { id: 'mat', label: 'Mat glas', sub: 'Voor badkamer en toilet', price: 30 },
    ] },
    { id: 'kleur', section: 'Ramen', title: 'Kleur', question: 'Welke kleur?', basis: 'ramen-m2', options: [
      { id: 'wit', label: 'Wit', price: 0, none: true, swatch: '#f2f2ee' },
      { id: 'antraciet', label: 'Antraciet', sub: 'RAL 7016', price: 28, swatch: '#383e42' },
      { id: 'zwart', label: 'Zwart', sub: 'RAL 9005', price: 32, swatch: '#141414' },
      { id: 'creme', label: 'Crème', sub: 'RAL 9001', price: 28, swatch: '#e8e1cf' },
      { id: 'kwarts', label: 'Kwartsgrijs', sub: 'RAL 7039', price: 28, swatch: '#6c6960' },
      { id: 'eik', label: 'Houtlook eik', sub: 'Folie', price: 40, swatch: '#9a6b3f' },
      { id: 'tweekleur', label: 'Binnen wit, buiten antraciet', price: 35, swatch: '#383e42' },
    ] },
    { id: 'opening', section: 'Bediening', title: 'Opendraaien', question: 'Hoe gaan de ramen open?', basis: 'ramen', optional: true, options: [
      { id: 'draaikip', label: 'Draai-kip', sub: 'Open en op kiepstand', price: 0, none: true },
      { id: 'vast', label: 'Vast raam', sub: 'Gaat niet open', price: 0, none: true },
      { id: 'schuif', label: 'Schuifraam', sub: 'Hef-schuif', price: 420 },
    ] },
    { id: 'rooster', section: 'Bediening', title: 'Ventilatie', question: 'Ventilatierooster in de ramen?', basis: 'ramen', optional: true, options: [
      { id: 'ja', label: 'Ventilatierooster', sub: 'Verplicht bij renovatie in Vlaanderen', price: 65, hours: 0.2 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'zonwering', section: 'Bediening', title: 'Rolluiken en zonwering', question: 'Rolluik of zonwering?', basis: 'ramen', optional: true, options: [
      { id: 'rolluik-elek', label: 'Rolluik elektrisch', sub: 'Aluminium lamellen', price: 540, labour: 'raam', hours: 1.5 },
      { id: 'rolluik', label: 'Rolluik met band', price: 320, labour: 'raam', hours: 1.2 },
      { id: 'screen', label: 'Screen', sub: 'Zonwerend doek, elektrisch', price: 610, labour: 'raam', hours: 1.5 },
      { id: 'hor', label: 'Vliegenraam', sub: 'Op maat', price: 85, hours: 0.3 },
      { id: 'geen', label: 'Geen', price: 0, none: true },
    ] },
    { id: 'deur', section: 'Deuren', title: 'Buitendeuren', question: 'Welke buitendeur?', basis: 'deuren', options: [
      { id: 'pvc', label: 'PVC-deur', price: 1450, labour: 'deur', hours: 4 },
      { id: 'alu', label: 'Aluminium deur', price: 2650, labour: 'deur', hours: 4.5 },
      { id: 'hout', label: 'Houten deur', price: 2900, labour: 'deur', hours: 5 },
      { id: 'pivot', label: 'Pivoterende voordeur', sub: 'Aluminium, design', price: 4900, labour: 'deur', hours: 6 },
    ] },
    { id: 'slot', section: 'Deuren', title: 'Slot', question: 'Welk slot op de deur?', basis: 'deuren', optional: true, options: [
      { id: 'standaard', label: 'Meerpuntsluiting', sub: 'Standaard, veiligheidscilinder', price: 0, none: true },
      { id: 'vinger', label: 'Vingerscan', sub: 'Openen met de vinger', price: 690 },
      { id: 'smart', label: 'Slim slot', sub: 'Openen met de gsm', price: 540 },
    ] },
    { id: 'afwerking', section: 'Afwerking', title: 'Binnenafwerking', question: 'Binnenkant mee afwerken?', basis: 'ramen', options: [
      { id: 'ja', label: 'Ja, met tabletten en kader', price: 45, labour: 'afwerking', hours: 1.5 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
    { id: 'dorpel', section: 'Afwerking', title: 'Vensterbanken', question: 'Nieuwe vensterbanken buiten?', basis: 'ramen', optional: true, options: [
      { id: 'arduin', label: 'Blauwe hardsteen', sub: 'Arduin', price: 120, hours: 0.6 },
      { id: 'alu', label: 'Aluminium', sub: 'In de kleur van het raam', price: 55, hours: 0.4 },
      { id: 'geen', label: 'Bestaande blijven', price: 0, none: true },
    ] },
    { id: 'afvoer', section: 'Werf', title: 'Oude ramen', question: 'Oude ramen uitbreken en afvoeren?', basis: 'ramen', options: [
      { id: 'ja', label: 'Ja, uitbreken en afvoeren', price: 0, labour: 'afvoer', hours: 0.75 },
      { id: 'nee', label: 'Nee', price: 0, none: true },
    ] },
  ],
  afwerking: [
    { id: 'vloer', section: 'Vloeren', title: 'Vloer', question: 'Welke vloer?', basis: 'vloer', options: [
      { id: 'laminaat', label: 'Laminaat', sub: 'Eikdecor', price: 18, labour: 'vloer', hours: 0.35, swatch: '#b08a5a' },
      { id: 'pvc', label: 'PVC-klikvloer', sub: 'Waterbestendig', price: 29, labour: 'vloer', hours: 0.35, swatch: '#9c8468' },
      { id: 'pvc-lijm', label: 'PVC lijmvloer', sub: 'Stil, ook in visgraat', price: 34, labour: 'vloer', hours: 0.5, swatch: '#8f7559' },
      { id: 'parket', label: 'Parket eik', sub: 'Geolied', price: 58, labour: 'vloer', hours: 0.6, swatch: '#c49a63' },
      { id: 'tegels', label: 'Tegels 60×60', sub: 'Keramisch', price: 35, labour: 'tegels', hours: 0.8, swatch: '#b9b5ad' },
      { id: 'tegels-groot', label: 'Tegels 120×120', sub: 'Groot formaat', price: 62, labour: 'tegels', hours: 1, swatch: '#cfcac1' },
      { id: 'gietvloer', label: 'Gietvloer', sub: 'Naadloos', price: 75, labour: 'tegels', hours: 0.6, swatch: '#a8a6a1' },
      { id: 'tapijt', label: 'Tapijt', sub: 'Slaapkamer', price: 22, labour: 'vloer', hours: 0.25, swatch: '#7d7a76' },
      { id: 'geen', label: 'Geen nieuwe vloer', price: 0, none: true },
    ] },
    { id: 'ondervloer', section: 'Vloeren', title: 'Ondergrond', question: 'Wat moet er onder de vloer gebeuren?', basis: 'vloer', optional: true, options: [
      { id: 'akoestisch', label: 'Akoestische ondervloer', price: 4, hours: 0.05 },
      { id: 'egaliseren', label: 'Egaliseren', sub: 'Vlakke ondergrond', price: 8, labour: 'tegels', hours: 0.15 },
      { id: 'beide', label: 'Egaliseren en ondervloer', price: 12, labour: 'tegels', hours: 0.2 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'plinten', section: 'Vloeren', title: 'Plinten', question: 'Welke plinten?', basis: 'plint', optional: true, options: [
      { id: 'mdf', label: 'MDF wit', sub: 'Gelakt', price: 6, labour: 'vloer', hours: 0.08 },
      { id: 'hout', label: 'Hout', sub: 'In de kleur van de vloer', price: 9, labour: 'vloer', hours: 0.1 },
      { id: 'tegel', label: 'Tegelplint', price: 8, labour: 'tegels', hours: 0.12 },
      { id: 'geen', label: 'Geen plinten', price: 0, none: true },
    ] },
    { id: 'wanden', section: 'Wanden en plafonds', title: 'Wanden', question: 'Wat gebeurt er met de wanden?', basis: 'wanden', options: [
      { id: 'schilderen', label: 'Schilderen', sub: '2 lagen', price: 3, labour: 'schilder', hours: 0.25 },
      { id: 'pleisteren', label: 'Pleisteren', sub: 'Klaar om te schilderen', price: 6, labour: 'pleister', hours: 0.35 },
      { id: 'beide', label: 'Pleisteren en schilderen', price: 9, labour: 'pleister', hours: 0.55 },
      { id: 'gyproc', label: 'Gyproc voorzetwand', sub: 'Gladde nieuwe wand', price: 14, labour: 'pleister', hours: 0.5 },
      { id: 'behang', label: 'Behangen', sub: 'Vliesbehang', price: 7, labour: 'schilder', hours: 0.3 },
      { id: 'wandtegels', label: 'Wandtegels', sub: 'Badkamer of keuken', price: 32, labour: 'tegels', hours: 0.9 },
      { id: 'geen', label: 'Niets', price: 0, none: true },
    ] },
    { id: 'kleur', section: 'Wanden en plafonds', title: 'Kleur', question: 'Welke kleur op de muren?', basis: 'wanden', optional: true, options: [
      { id: 'wit', label: 'Wit', price: 0, none: true, swatch: '#f4f3ef' },
      { id: 'gebroken', label: 'Gebroken wit', price: 0.5, swatch: '#ece6d9' },
      { id: 'grijs', label: 'Lichtgrijs', price: 0.5, swatch: '#c9c8c3' },
      { id: 'beige', label: 'Zachtbeige', price: 0.5, swatch: '#d9cbb4' },
      { id: 'groen', label: 'Saliegroen', price: 0.8, swatch: '#a7b29a' },
      { id: 'accent', label: 'Donkere accentmuur', sub: 'Antraciet of blauw', price: 1, swatch: '#2e3a47' },
    ] },
    { id: 'plafond', section: 'Wanden en plafonds', title: 'Plafond', question: 'Wat gebeurt er met het plafond?', basis: 'vloer', optional: true, options: [
      { id: 'schilderen', label: 'Schilderen', sub: '2 lagen, wit', price: 3, labour: 'schilder', hours: 0.3 },
      { id: 'pleisteren', label: 'Pleisteren', price: 7, labour: 'pleister', hours: 0.45 },
      { id: 'verlaagd', label: 'Verlaagd plafond', sub: 'Gyproc, klaar voor spots', price: 18, labour: 'pleister', hours: 0.6 },
      { id: 'geen', label: 'Niets', price: 0, none: true },
    ] },
  ],
  tuin: [
    { id: 'verharding', section: 'Terras en paden', title: 'Terras en paden', question: 'Welke verharding?', basis: 'tuin', options: [
      { id: 'keramisch', label: 'Keramische terrastegels', sub: '60×60, 2 cm', price: 55, labour: 'terras', hours: 0.9, swatch: '#8f8a80' },
      { id: 'klinkers', label: 'Betonklinkers', sub: 'Antraciet', price: 28, labour: 'terras', hours: 0.7, swatch: '#4a4c4f' },
      { id: 'natuursteen', label: 'Natuursteen', sub: 'Blauwe hardsteen', price: 85, labour: 'terras', hours: 1.1, swatch: '#5c6468' },
      { id: 'kasseien', label: 'Gebakken klinkers', sub: 'Rood-bruin', price: 38, labour: 'terras', hours: 0.8, swatch: '#7c4a37' },
      { id: 'grind', label: 'Grind', sub: 'In grindplaten', price: 22, labour: 'terras', hours: 0.3, swatch: '#b7ad9b' },
      { id: 'vlonder', label: 'Houten vlonder', sub: 'Hardhout', price: 68, labour: 'terras', hours: 1, swatch: '#7b5a3c' },
      { id: 'composiet', label: 'Composiet vlonder', sub: 'Onderhoudsarm', price: 79, labour: 'terras', hours: 1, swatch: '#5e5148' },
      { id: 'gazon', label: 'Gazon', sub: 'Graszoden', price: 6, labour: 'gazon', hours: 0.1, swatch: '#4f7a3a' },
    ] },
    { id: 'onderbouw', section: 'Terras en paden', title: 'Fundering', question: 'Fundering onder de verharding?', basis: 'tuin', optional: true, options: [
      { id: 'steenslag', label: 'Steenslag en stabilisé', sub: 'Standaard', price: 12, labour: 'terras', hours: 0.2 },
      { id: 'beton', label: 'Betonplaat', sub: 'Voor oprit', price: 28, labour: 'terras', hours: 0.35 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
    { id: 'beplanting', section: 'Groen', title: 'Beplanting', question: 'Beplanting?', basis: 'tuin-omtrek', optional: true, options: [
      { id: 'borders', label: 'Borders met vaste planten', price: 18, labour: 'haag', hours: 0.3, swatch: '#5d7f43' },
      { id: 'bomen', label: 'Bomen en heesters', price: 24, labour: 'haag', hours: 0.3, swatch: '#3f6533' },
      { id: 'geen', label: 'Geen', price: 0, none: true },
    ] },
    { id: 'afsluiting', section: 'Afsluiting', title: 'Afsluiting', question: 'Afsluiting rondom?', basis: 'tuin-omtrek', options: [
      { id: 'draad', label: 'Draadafsluiting', sub: 'Groen, 1,5 m', price: 12, labour: 'afsluiting', hours: 0.25 },
      { id: 'paneel', label: 'Draadpanelen', sub: 'Antraciet, 1,8 m', price: 28, labour: 'afsluiting', hours: 0.35 },
      { id: 'schutting', label: 'Houten schutting', sub: '1,8 m', price: 45, labour: 'afsluiting', hours: 0.6 },
      { id: 'beton', label: 'Betonschutting', sub: 'Houtlook', price: 58, labour: 'afsluiting', hours: 0.7 },
      { id: 'haag', label: 'Haag', sub: 'Haagbeuk', price: 9, labour: 'haag', hours: 0.2 },
      { id: 'geen', label: 'Geen', price: 0, none: true },
    ] },
    { id: 'poort', section: 'Afsluiting', title: 'Poort', question: 'Een poort erbij?', basis: 'post', optional: true, options: [
      { id: 'tuinpoort', label: 'Tuinpoort', sub: '1 m breed', price: 420, labour: 'afsluiting', hours: 3 },
      { id: 'oprit', label: 'Opritpoort', sub: 'Dubbel, 4 m', price: 1650, labour: 'afsluiting', hours: 6 },
      { id: 'elek', label: 'Elektrische schuifpoort', price: 3900, labour: 'afsluiting', hours: 10 },
      { id: 'geen', label: 'Geen poort', price: 0, none: true },
    ] },
    { id: 'extra', section: 'Extra', title: 'Verlichting en water', question: 'Verlichting of afwatering?', basis: 'post', optional: true, options: [
      { id: 'licht', label: 'Tuinverlichting', sub: '6 spots met kabel', price: 480, hours: 5 },
      { id: 'drainage', label: 'Drainage', sub: 'Tegen natte plekken', price: 350, hours: 6 },
      { id: 'beide', label: 'Verlichting en drainage', price: 830, hours: 11 },
      { id: 'geen', label: 'Niet nodig', price: 0, none: true },
    ] },
  ],
};
