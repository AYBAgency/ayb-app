import { describe, expect, it } from 'vitest';
import { areaOf, postcodeIn } from './region';
import { SRC, siteKey } from './site';

describe('gewest', () => {
  it('kiest het gewest uit de postcode', () => {
    expect(areaOf('BE', '1000')).toBe('BXL');
    expect(areaOf('BE', '1200')).toBe('BXL');
    expect(areaOf('BE', '1300')).toBe('WAL'); // Waver
    expect(areaOf('BE', '1500')).toBe('VL'); // Halle
    expect(areaOf('BE', '4000')).toBe('WAL'); // Luik
    expect(areaOf('BE', '5000')).toBe('WAL'); // Namen
    expect(areaOf('BE', '7780')).toBe('WAL'); // Komen
    expect(areaOf('BE', '8500')).toBe('VL'); // Kortrijk
    expect(areaOf('BE', '9000')).toBe('VL'); // Gent
    expect(areaOf('BE', '')).toBe('VL');
    expect(areaOf('NL', '1012 AB')).toBe('NL');
  });
  it('vindt de postcode in een adresregel', () => {
    expect(postcodeIn('Rue de Fer 1, 5000 Namur')).toBe('5000');
    expect(postcodeIn('Wetstraat 16, 1000 Brussel')).toBe('1000');
  });
  it('bewaart Vlaamse en Nederlandse werven onder dezelfde sleutel als vroeger', () => {
    expect(siteKey(51, 3.7, 'BE')).toBe('BE:51.000000,3.700000');
    expect(siteKey(50.46, 4.86, 'BE', 'WAL')).toBe('WAL:50.460000,4.860000');
  });
  it('vraagt de juiste kaartdiensten', () => {
    const bb = '1,2,3,4';
    expect(SRC.WAL.ortho(bb, 'EPSG:31370', 1536)).toContain('ORTHO_LAST/MapServer/export?bbox=1,2,3,4&bboxSR=31370');
    expect(SRC.WAL.buildings(bb, 'EPSG:31370')).toContain('PICC_VDIFF/MapServer/11/query');
    expect(SRC.WAL.height('dsm', bb, 'EPSG:31370', 240)).toContain('EL.GridCoverage.MNS.2021-2022');
    expect(SRC.BXL.buildings(bb, 'EPSG:31370')).toContain('urbisvector:Buildings');
    expect(SRC.BXL.height('dtm', bb, 'EPSG:31370', 240)).toContain('DHMVII_DTM_1m');
    expect(SRC.VL.ortho(bb, 'EPSG:31370', 1536)).toBe('https://geo.api.vlaanderen.be/OMWRGBMRVL/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Ortho&STYLES=&CRS=EPSG:31370&BBOX=1,2,3,4&WIDTH=1536&HEIGHT=1536&FORMAT=image/jpeg');
  });
});
