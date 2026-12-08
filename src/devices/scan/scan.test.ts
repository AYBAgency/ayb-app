import { describe, expect, it } from 'vitest';
import { readPointCloud } from './pointcloud';
import { roomFromCloud } from './room';
import { simRoomCloud, writeE57, writeLas, writePly } from './simulated';

// L-vormige woonkamer: 6 x 4,5 m met een hoek van 2 x 1,5 m eruit, 2,62 m hoog
const L: [number, number][] = [[0, 0], [6, 0], [6, 3], [4, 3], [4, 4.5], [0, 4.5]];
const expectWalls = (walls: { length: number }[], want: number[]) => {
  expect(walls.length).toBe(want.length);
  const got = walls.map((w) => w.length).sort((a, b) => a - b);
  [...want].sort((a, b) => a - b).forEach((w, i) => expect(Math.abs(got[i] - w)).toBeLessThan(0.02));
};

describe('scanbestanden inlezen', () => {
  const cloud = simRoomCloud({ outline: [[0, 0], [4, 0], [4, 3], [0, 3]], height: 2.5, spacing: 0.1 });
  const n = cloud.length / 3;
  it('PLY binair en tekst, ook met vlakken erna', () => {
    for (const kind of ['binary_little_endian', 'ascii'] as const) {
      const pc = readPointCloud(writePly(cloud, kind, true), 'scan.ply');
      expect(pc.format).toBe('PLY');
      expect(pc.count).toBe(n);
      expect(pc.xyz[3]).toBeCloseTo(cloud[3], 3);
    }
  });
  it('LAS, en een duidelijke melding bij LAZ', () => {
    const pc = readPointCloud(writeLas(cloud));
    expect(pc.count).toBe(n);
    expect(pc.xyz[5]).toBeCloseTo(cloud[5], 2);
    expect(() => readPointCloud(writeLas(cloud, true))).toThrow(/LAZ/);
  });
  it('E57 met kommagetallen en met bitgepakte gehele getallen over meerdere pakketten', () => {
    for (const coding of ['float', 'scaled'] as const) {
      const pc = readPointCloud(writeE57([{ xyz: cloud }], coding));
      expect(pc.format).toBe('E57');
      expect(pc.count).toBe(n);
      for (const i of [0, 1, 2, 3 * 500 + 1, cloud.length - 1]) expect(pc.xyz[i]).toBeCloseTo(cloud[i], 3);
    }
  });
  it('OBJ (enkel hoekpunten)', () => {
    const obj = Array.from({ length: n }, (_, i) => `v ${cloud[i * 3]} ${cloud[i * 3 + 1]} ${cloud[i * 3 + 2]}`).join('\n');
    expect(readPointCloud(new TextEncoder().encode('# scan\n' + obj), 'scan.obj').count).toBe(n);
  });
  it('onbekend bestand: zegt welke formaten wel werken', () => {
    expect(() => readPointCloud(new TextEncoder().encode('hallo'), 'foto.jpg')).toThrow(/E57, PLY, LAS of OBJ/);
  });
  it('dunt grote scans gelijkmatig uit', () => {
    const pc = readPointCloud(writePly(cloud), 'x.ply', 1000);
    expect(pc.count).toBeLessThanOrEqual(1001);
    expect(pc.total).toBe(n);
  });
});

describe('ruimte uit een scan', () => {
  it('rechthoekige kamer: hoogte, 4 muren en oppervlakte', () => {
    const pc = readPointCloud(writePly(simRoomCloud({ outline: [[0, 0], [4.2, 0], [4.2, 3.35], [0, 3.35]], height: 2.55 })));
    const r = roomFromCloud(pc);
    expect(r.height).toBeCloseTo(2.55, 1);
    expectWalls(r.walls, [4.2, 3.35, 4.2, 3.35]);
    expect(Math.abs(r.floorArea - 4.2 * 3.35)).toBeLessThan(0.15);
    expect(r.walls.every((w) => Math.abs(w.turn) === 90)).toBe(true);
  });

  it('E57 met deur, tafel en scheef gescand', () => {
    const xyz = simRoomCloud({ outline: L, height: 2.62, rotate: -37, door: [4, 1.2, 0.9], table: [0.5, 2.5, 1.6, 0.9] });
    const r = roomFromCloud(readPointCloud(writeE57([{ xyz }])));
    expect(r.height).toBeCloseTo(2.62, 1);
    expectWalls(r.walls, [6, 3, 2, 1.5, 4, 4.5]);
  });

  it('L-vorm, scheef gescand, y boven, met deur naar de gang en een tafel', () => {
    const xyz = simRoomCloud({ outline: L, height: 2.62, rotate: 23, up: 'y', door: [0, 1, 0.9], table: [1, 1.5, 1.6, 0.9] });
    const r = roomFromCloud(readPointCloud(writePly(xyz)));
    expect(r.height).toBeCloseTo(2.62, 1);
    expectWalls(r.walls, [6, 3, 2, 1.5, 4, 4.5]);
    expect(r.warnings).toEqual([]);
    expect(Math.abs(r.floorArea - (6 * 4.5 - 2 * 1.5))).toBeLessThan(0.3);
    // rechtsaf telt 5 keer, linksaf 1 keer (de binnenhoek)
    expect(r.walls.filter((w) => w.turn === 90).length).toBe(5);
    expect(r.walls.filter((w) => w.turn === -90).length).toBe(1);
  });

  it('niet gespiegeld: van bovenaf gezien, met de klok mee vanaf linksboven', () => {
    // L van bovenaf (noorden boven): linksboven (0; 4,5) → 4 m oost → 1,5 m zuid → linksaf 2 m oost → 3 m zuid → 6 m west → 4,5 m noord
    for (const up of ['z', 'y'] as const) {
      const r = roomFromCloud(readPointCloud(writePly(simRoomCloud({ outline: L, height: 2.5, up }))));
      const seq = r.walls.map((w) => `${Math.round(w.length * 10) / 10}${w.turn > 0 ? 'R' : 'L'}`);
      // de plattegrond mag een kwartslag gedraaid zijn, maar de volgorde en richting blijven
      const want = ['4R', '1.5L', '2R', '3R', '6R', '4.5R'];
      const i = (seq.indexOf('1.5L') - 1 + seq.length) % seq.length;
      expect([...seq.slice(i), ...seq.slice(0, i)]).toEqual(want);
    }
  });

  it('twee scans met een houding vallen samen tot één ruimte (landmeterscoördinaten)', () => {
    const all = simRoomCloud({ outline: [[0, 0], [5, 0], [5, 3.6], [0, 3.6]], height: 2.7, offset: [152000.5, 212000.25, 14.3] });
    const half = Math.floor(all.length / 6) * 3;
    const a = all.slice(0, half);
    // tweede helft: verschoven opgeslagen, de houding zet ze terug
    const b = all.slice(half).map((v, i) => (i % 3 === 0 ? v - 2 : v));
    const pc = readPointCloud(writeE57([{ xyz: a }, { xyz: b, pose: { q: [1, 0, 0, 0], t: [2, 0, 0] } }], 'float'));
    // float32 verliest precisie bij grote coördinaten: binnen 3 cm blijft het bruikbaar
    const r = roomFromCloud(pc);
    expectWalls(r.walls, [5, 3.6, 5, 3.6].map((x) => x));
  });

  it('buitenkant zonder plafond: muren wel, hoogte vragen', () => {
    const xyz = simRoomCloud({ outline: [[0, 0], [4, 0], [4, 3], [0, 3]], height: 2.5 });
    // plafond eruit
    const keep: number[] = [];
    for (let i = 0; i < xyz.length; i += 3) if (xyz[i + 2] < 2.45) keep.push(xyz[i], xyz[i + 1], xyz[i + 2]);
    const r = roomFromCloud(readPointCloud(writePly(Float32Array.from(keep))));
    expect(r.height).toBe(0);
    expect(r.warnings.join()).toMatch(/plafond/);
    expectWalls(r.walls, [4, 3, 4, 3]);
  });
});

import { droneSupport } from '../drones';
describe('drones', () => {
  it('weet per DJI-model of AYB automatisch mag vliegen', () => {
    expect(droneSupport('DJI Mini 4 Pro')?.support).toBe('automatisch');
    expect(droneSupport('DJI Mini 5 Pro')?.support).toBe('enkel-fotos');
    expect(droneSupport('Mini 3 Pro')?.model).toBe('Mini 3 Pro');
    expect(droneSupport('Mavic 3T')?.support).toBe('automatisch');
    expect(droneSupport('Mavic 3 Pro')?.support).toBe('enkel-fotos');
    expect(droneSupport('Air 3S')?.support).toBe('enkel-fotos');
    expect(droneSupport('Skydio X10')).toBeUndefined();
  });
});
