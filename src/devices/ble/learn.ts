/**
 * Leermodus voor lasers die we nog niet kennen.
 *
 * De vakman meet één keer en typt de maat over die op het scherm van zijn laser staat.
 * De app zoekt dan in de ontvangen bytes waar die maat zit (als kommagetal, als geheel
 * getal in mm of 0,1 mm, of als tekst) en onthoudt dat "recept" voor die laser.
 * Een tweede meting bevestigt het recept. Zo werkt ook een merk dat nergens beschreven is.
 */
import { parseTextDistance, plausible } from './protocols';

export type RecipeKind = 'f32le' | 'f32be' | 'u16le' | 'u16be' | 'u24le' | 'u32le' | 'u32be' | 'text';
export interface Recipe { char: string; kind: RecipeKind; offset: number; scale: number; length?: number }

const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

function readRaw(d: Uint8Array, kind: RecipeKind, o: number): number | null {
  const v = view(d);
  const need = { f32le: 4, f32be: 4, u16le: 2, u16be: 2, u24le: 3, u32le: 4, u32be: 4, text: 0 }[kind];
  if (o + need > d.length) return null;
  switch (kind) {
    case 'f32le': return v.getFloat32(o, true);
    case 'f32be': return v.getFloat32(o, false);
    case 'u16le': return v.getUint16(o, true);
    case 'u16be': return v.getUint16(o, false);
    case 'u24le': return d[o] | (d[o + 1] << 8) | (d[o + 2] << 16);
    case 'u32le': return v.getUint32(o, true);
    case 'u32be': return v.getUint32(o, false);
    default: return null;
  }
}

/** Past een recept toe op nieuwe bytes. Geeft meter of null. */
export function applyRecipe(r: Recipe, char: string, d: Uint8Array): number | null {
  if (r.char !== char) return null;
  if (r.length && d.length !== r.length) return null;
  if (r.kind === 'text') {
    const res = parseTextDistance(String.fromCharCode(...Array.from(d)).replace(/[^\x20-\x7e]/g, ' '));
    return res?.reading?.distance ?? null;
  }
  const raw = readRaw(d, r.kind, r.offset);
  if (raw == null) return null;
  const m = Math.round(raw * r.scale * 10000) / 10000;
  return plausible(m) ? m : null;
}

const SCALES: Record<RecipeKind, number[]> = {
  f32le: [1, 0.001], f32be: [1, 0.001],
  u16le: [0.001, 0.0001, 0.01], u16be: [0.001, 0.0001, 0.01],
  u24le: [0.001, 0.0001], u32le: [0.001, 0.0001, 0.00001], u32be: [0.001, 0.0001, 0.00001],
  text: [1],
};

/** Alle recepten die uit één bericht de getoonde maat (in meter) halen. */
export function findRecipes(char: string, d: Uint8Array, meters: number): Recipe[] {
  const tol = Math.max(0.0015, meters * 0.001);
  const out: Recipe[] = [];
  const text = applyRecipe({ char, kind: 'text', offset: 0, scale: 1 }, char, d);
  if (text != null && Math.abs(text - meters) <= tol) out.push({ char, kind: 'text', offset: 0, scale: 1 });
  for (const kind of Object.keys(SCALES) as RecipeKind[]) {
    if (kind === 'text') continue;
    for (let o = 0; o < d.length; o++) {
      const raw = readRaw(d, kind, o);
      if (raw == null || !Number.isFinite(raw)) continue;
      for (const scale of SCALES[kind]) {
        if (Math.abs(raw * scale - meters) <= tol) out.push({ char, kind, offset: o, scale, length: d.length });
      }
    }
  }
  return out;
}

/** Houdt enkel de recepten over die ook bij een tweede meting kloppen. */
export function confirmRecipes(candidates: Recipe[], char: string, d: Uint8Array, meters: number): Recipe[] {
  const tol = Math.max(0.0015, meters * 0.001);
  return candidates.filter((r) => {
    const v = applyRecipe(r, char, d);
    return v != null && Math.abs(v - meters) <= tol;
  });
}

/** Voorkeur: tekst, dan kommagetal, dan millimeter, dan de rest. */
export function bestRecipe(rs: Recipe[]): Recipe | null {
  const rank = (r: Recipe) => (r.kind === 'text' ? 0 : r.kind.startsWith('f32') ? 1 : r.scale === 0.001 ? 2 : 3);
  return [...rs].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/* ---------------- Geleerde lasers bewaren op de tablet ---------------- */

export interface LearnedLaser { name: string; service: string; recipe: Recipe }
const KEY = 'ayb-laser-recepten';
export function loadLearned(): LearnedLaser[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function saveLearned(l: LearnedLaser) {
  try { localStorage.setItem(KEY, JSON.stringify([...loadLearned().filter((x) => x.name !== l.name), l])); } catch { /* geen opslag */ }
}
export const learnedFor = (name: string) => loadLearned().find((l) => l.name === name);
