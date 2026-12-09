// Opmeting van één klant: ruimtes (plattegrond) of dakvlakken (dakwerken).
// Alle maten in meter, hoeken in graden.

export type Area = 'binnen' | 'buiten' | 'tuin';

export interface Wall {
  id: string;
  length: number;
  /** Draai na deze muur, in graden met de klok mee (90 = rechtsaf, -90 = linksaf). */
  turn: number;
  auto?: boolean; // berekend bij het sluiten
}

export interface Opening {
  id: string;
  kind: 'raam' | 'deur';
  wallId: string;
  offset: number; // afstand vanaf begin van de muur
  width: number;
  height: number;
}

export interface Room {
  id: string;
  name: string;
  area: Area;
  height: number;
  walls: Wall[];
  closed: boolean;
  openings: Opening[];
}

export type Covering = 'pannen' | 'leien' | 'plat' | 'zink';

export interface RoofFace {
  id: string;
  name: string;
  width: number; // langs de goot
  length: number; // van goot tot nok, langs de helling
  slope: number; // hellingshoek
  covering: Covering;
  /** Waar het vlak op de luchtfoto ligt (meters oost, noord t.o.v. het adres), voor het nummer op het huis. */
  spot?: [number, number];
}

export interface Survey {
  rooms: Room[];
  roof: RoofFace[];
  roofAuto?: boolean; // dakvlakken komen nog ongewijzigd uit de schets (worden mee aangepast als de nok verandert)
  updatedAt: number;
}

export const emptySurvey = (): Survey => ({ rooms: [], roof: [], updatedAt: Date.now() });
export const uid = () => Math.random().toString(36).slice(2, 10);

export interface Pt { x: number; y: number }

/** Hoekpunten van de ruimte (SVG-richting: y naar beneden, start naar rechts). */
export function points(walls: Wall[]): Pt[] {
  const pts: Pt[] = [{ x: 0, y: 0 }];
  let heading = 0;
  for (const w of walls) {
    const p = pts[pts.length - 1];
    const r = (heading * Math.PI) / 180;
    pts.push({ x: p.x + Math.cos(r) * w.length, y: p.y + Math.sin(r) * w.length });
    heading += w.turn;
  }
  return pts;
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Wat er nog ontbreekt om terug bij het begin te komen. */
export function closingGap(walls: Wall[]): number {
  const pts = points(walls);
  return dist(pts[pts.length - 1], pts[0]);
}

/** Oppervlakte (shoelace) van een gesloten ruimte. */
export function floorArea(room: Room): number {
  if (!room.closed) return 0;
  const pts = points(room.walls);
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
  return Math.abs(s) / 2;
}

export const perimeter = (room: Room) => room.walls.reduce((a, w) => a + w.length, 0);

export function wallArea(room: Room): number {
  const gross = perimeter(room) * room.height;
  const holes = room.openings.reduce((a, o) => a + o.width * o.height, 0);
  return Math.max(0, gross - holes);
}

/** Sluit de ruimte: voegt de laatste muur toe als er nog een gat is (> 2 cm). */
export function closeRoom(room: Room): Room {
  const walls = room.walls.map((w) => ({ ...w }));
  const pts = points(walls);
  const last = pts[pts.length - 1];
  const gap = dist(last, pts[0]);
  if (gap > 0.02 && walls.length) {
    // richting van het laatste punt terug naar het begin
    const need = (Math.atan2(-last.y, -last.x) * 180) / Math.PI;
    const before = walls.slice(0, -1).reduce((a, w) => a + w.turn, 0);
    walls[walls.length - 1].turn = normalize(need - before);
    const closing = normalize(0 - need); // draai terug naar de beginrichting
    walls.push({ id: uid(), length: round3(gap), turn: closing, auto: true });
  } else if (walls.length) {
    const before = walls.slice(0, -1).reduce((a, w) => a + w.turn, 0);
    walls[walls.length - 1].turn = normalize(0 - before);
  }
  return { ...room, walls, closed: true };
}

const normalize = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Werkelijke dakoppervlakte (lengte is al langs de helling gemeten). */
export const faceArea = (f: RoofFace) => f.width * f.length;
/** Horizontale projectie: wat je op de luchtfoto ziet. */
export const faceFootprint = (f: RoofFace) => f.width * f.length * Math.cos((f.slope * Math.PI) / 180);

/** "3,45" of "3.45" -> 3.45 m; "3450" -> 3,45 m (millimeter). */
export function parseMeters(raw: string): number | null {
  const n = parseFloat(raw.replace(',', '.'));
  if (!isFinite(n) || n <= 0) return null;
  return n > 200 ? n / 1000 : n;
}

export const fmtM = (n: number, d = 2) => n.toFixed(d).replace('.', ',');
