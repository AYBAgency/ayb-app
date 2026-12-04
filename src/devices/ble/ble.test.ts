import { describe, expect, it, beforeEach, vi } from 'vitest';
import { BOSCH_ENABLE_SYNC, BOSCH_MEASURE, boschCrc, matchProtocol, parseTextDistance, protocolByName } from './protocols';
import { openSession } from './session';
import { simBosch, simLeica, simMileseey, simStanley, simTextLaser, simUnknown } from './simulated';
import { findRecipes, applyRecipe } from './learn';
import type { Measurement } from '../types';

// localStorage voor de leermodus
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});

const collect = (s: { onReading(cb: (m: Measurement) => void): () => void }) => { const out: Measurement[] = []; s.onReading((m) => out.push(m)); return out; };
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 3);

describe('Bosch CRC en frames', () => {
  it('maakt de gekende opdrachten na', () => {
    expect(Array.from(BOSCH_ENABLE_SYNC)).toEqual([0xc0, 0x55, 0x02, 0x01, 0x00, 0x1a]);
    expect(Array.from(BOSCH_MEASURE)).toEqual([0xc0, 0x40, 0x00, 0xee]);
  });
  it('klopt met een echte opname van een AdvancedDistance 50C', () => {
    const frame = [0xc0, 0x55, 0x10, 0x06, 0x00, 0x08, 0x00, 0xe8, 0xd9, 0x83, 0x40, 0, 0, 0, 0, 0, 0, 0, 0, 0x76];
    expect(boschCrc(frame, frame.length - 1)).toBe(0x76);
  });
});

describe('Leica DISTO', () => {
  it('geeft afstand en helling door, en meet vanaf de tablet', async () => {
    const sim = simLeica();
    const s = await openSession(sim.link, sim.name);
    expect(s.protocol?.id).toBe('leica-disto');
    expect(s.canTrigger).toBe(true);
    const got = collect(s);
    sim.press(3.482, 12.5);
    close(got[0].distance, 3.482);
    expect(got[0].angleV).toBe(12.5);
    const m = await s.measure(1000);
    close(m.distance, 2.345);
  });
  it('waarschuwt als de laser in voet staat en geeft dan geen maat door', async () => {
    const sim = simLeica('DISTO X4', 6);
    const s = await openSession(sim.link, sim.name);
    const warn: string[] = [];
    s.onWarning((w) => warn.push(w));
    const got = collect(s);
    sim.press(3);
    expect(got).toHaveLength(0);
    expect(warn[0]).toMatch(/meter/);
  });
});

describe('Bosch GLM / PLR', () => {
  for (const [variant, name] of [[0, 'PLR 40 C'], [1, 'GLM 100 C'], [2, 'AD 50C x9115']] as const) {
    it(`werkt met reeks ${variant} (${name})`, async () => {
      const sim = simBosch(name, variant);
      const s = await openSession(sim.link, sim.name);
      expect(s.protocol?.id).toBe('bosch-glm');
      expect(sim.written.map((w) => Array.from(w))).toContainEqual(Array.from(BOSCH_ENABLE_SYNC));
      const got = collect(s);
      sim.press(4.1203, 0.5);
      close(got[0].distance, 4.1203);
      expect(got[0].angleV).toBe(0.5);
      const m = await s.measure(1000);
      close(m.distance, 3.21);
    });
  }
  it('plakt berichten die in stukken toekomen terug aan elkaar', async () => {
    const sim = simBosch('GLM 50 C', 1, true);
    const s = await openSession(sim.link, sim.name);
    const got = collect(s);
    sim.press(1.514);
    sim.press(2.5);
    expect(got.map((g) => g.distance)).toEqual([1.514, 2.5]);
  });
});

describe('Mileseey en klonen', () => {
  it('leest tekst zoals "3.482m"', async () => {
    const sim = simMileseey();
    const s = await openSession(sim.link, sim.name);
    expect(s.protocol?.id).toBe('mileseey');
    const got = collect(s);
    sim.press(3.482);
    close(got[0].distance, 3.482);
  });
  it('werkt ook met een andere naam (herkend aan de dienst)', async () => {
    const sim = simMileseey('Hersch LEM 50');
    const s = await openSession(sim.link, sim.name);
    expect(s.protocol?.id).toBe('mileseey');
  });
  it('weigert voet en waarschuwt', async () => {
    const sim = simMileseey('Mileseey T7', true);
    const s = await openSession(sim.link, sim.name);
    const warn: string[] = [];
    s.onWarning((w) => warn.push(w));
    const got = collect(s);
    sim.press(2);
    expect(got).toHaveLength(0);
    expect(warn).toHaveLength(1);
  });
});

describe('Stanley TLM', () => {
  it('leest de maat door regelmatig te vragen', async () => {
    const sim = simStanley();
    const s = await openSession(sim.link, sim.name, { pollMs: 10 });
    expect(s.protocol?.id).toBe('stanley-tlm');
    const got = collect(s);
    sim.press(5.432);
    await new Promise((r) => setTimeout(r, 60));
    expect(got).toHaveLength(1);
    close(got[0].distance, 5.432);
    await s.close();
  });
});

describe('Onbekende lasers', () => {
  it('herkent tekst met een maat, maar niet de batterij', async () => {
    const sim = simTextLaser();
    const s = await openSession(sim.link, sim.name);
    expect(s.protocol).toBeNull();
    const got = collect(s);
    sim.press(7.25);
    expect(got.map((g) => g.distance)).toEqual([7.25]);
  });
  it('leert een onbekend formaat met twee controlemetingen', async () => {
    const sim = simUnknown();
    const s = await openSession(sim.link, sim.name);
    expect(s.understood()).toBe(false);
    const got = collect(s);
    sim.press(3.482);
    expect(got).toHaveLength(0); // batterij "85" mag geen maat worden
    expect(s.learn(3.482).status).toBe('nog-eens');
    await new Promise((r) => setTimeout(r, 5));
    sim.press(1.207);
    const res = s.learn(1.207);
    expect(res.status).toBe('klaar');
    expect(s.understood()).toBe(true);
    sim.press(2.05);
    close(got[0].distance, 2.05);
    // Volgende keer onthoudt de tablet het recept voor deze laser
    const again = await openSession(simUnknown().link, sim.name);
    expect(again.understood()).toBe(true);
    expect(s.report()).toContain('aangeleerd');
  });
  it('zegt eerlijk als de maat niet in de berichten zit', async () => {
    const sim = simUnknown();
    const s = await openSession(sim.link, sim.name);
    sim.press(3.482);
    expect(s.learn(9.999).status).toBe('niet-gevonden');
  });
});

describe('Hulpjes', () => {
  it('tekst naar meter', () => {
    expect(parseTextDistance('3,482 m')?.reading?.distance).toBe(3.482);
    expect(parseTextDistance('3482mm')?.reading?.distance).toBe(3.482);
    expect(parseTextDistance('11.42ft')?.warning).toBeTruthy();
  });
  it('herkent merken aan de naam', () => {
    expect(protocolByName('DISTO D510 12345')?.id).toBe('leica-disto');
    expect(protocolByName('GLM 50-27 C')?.id).toBe('bosch-glm');
    expect(protocolByName('PLR 30 C')?.id).toBe('bosch-glm');
    expect(protocolByName('Mileseey P7')?.id).toBe('mileseey');
    expect(protocolByName('TLM99s')?.id).toBe('stanley-tlm');
    expect(protocolByName('JBL Flip 5')).toBeUndefined();
  });
  it('kiest het protocol op basis van de diensten', () => {
    expect(matchProtocol([{ uuid: '0000FFB0-0000-1000-8000-00805F9B34FB', characteristics: [] }])?.protocol.id).toBe('mileseey');
  });
  it('vindt een maat als float in big-endian', () => {
    const b = new Uint8Array(6);
    new DataView(b.buffer).setFloat32(1, 2.5, false);
    const r = findRecipes('x', b, 2.5);
    expect(r.some((x) => x.kind === 'f32be')).toBe(true);
    expect(applyRecipe(r.find((x) => x.kind === 'f32be')!, 'x', b)).toBe(2.5);
  });
});
