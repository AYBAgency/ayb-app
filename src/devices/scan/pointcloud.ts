/**
 * Scanbestanden inlezen: elke 3D-scanner die een standaard bestand maakt werkt.
 *
 * - E57 (ASTM E2807): de open standaard voor laserscanners (3DMakerPro Owl, Leica BLK,
 *   Faro, Matterport-export, …). Gewone, verkleinde en gehele coördinaten, ook bolcoördinaten.
 * - PLY: tekst en binair (Owl/RayStudio, Polycam, iPhone-lidar-apps, CloudCompare, …).
 * - LAS 1.0 t/m 1.4: drones en landmeters. LAZ (gecomprimeerd) kan niet: exporteer als LAS.
 * - OBJ: enkel de hoekpunten ("v x y z").
 *
 * Grote scans worden gelijkmatig uitgedund tot maxPoints, want voor muren en hoogte is
 * één punt per paar centimeter ruim genoeg.
 */
import { t as tx } from '../../lib/ui';

export interface PointCloud {
  /** x, y, z na elkaar, in meter */
  xyz: Float32Array;
  count: number;
  format: 'E57' | 'PLY' | 'LAS' | 'OBJ';
  /** aantal punten in het bestand, voor het uitdunnen */
  total: number;
}

export const SCAN_EXTENSIONS = '.e57,.ply,.las,.obj';

export function scanError(msg: string): Error { return new Error(msg); }

/** Verzamelt punten, en dunt gelijkmatig uit als het er te veel worden. */
class Collector {
  private buf: Float32Array;
  private n = 0;
  private stride: number;
  private seen = 0;
  constructor(total: number, max: number) {
    this.stride = Math.max(1, Math.ceil(total / max));
    this.buf = new Float32Array(Math.min(total, max + 1) * 3 + 3);
  }
  add(x: number, y: number, z: number) {
    if (this.seen++ % this.stride) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (this.n * 3 + 3 > this.buf.length) { const b = new Float32Array(this.buf.length * 2); b.set(this.buf); this.buf = b; }
    this.buf[this.n * 3] = x; this.buf[this.n * 3 + 1] = y; this.buf[this.n * 3 + 2] = z;
    this.n++;
  }
  done(format: PointCloud['format'], total: number): PointCloud {
    if (this.n < 50) throw scanError(tx('Er staan te weinig punten in dit scanbestand.'));
    return { xyz: this.buf.slice(0, this.n * 3), count: this.n, format, total };
  }
}

export function readPointCloud(data: ArrayBuffer | Uint8Array, name = '', maxPoints = 1_500_000): PointCloud {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const head = String.fromCharCode(...bytes.subarray(0, 8));
  if (head === 'ASTM-E57') return readE57(bytes, maxPoints);
  if (head.startsWith('ply')) return readPly(bytes, maxPoints);
  if (head.startsWith('LASF')) return readLas(bytes, maxPoints);
  if (/\.obj$/i.test(name) || /^(#|v |o |mtllib|g )/m.test(new TextDecoder().decode(bytes.subarray(0, 512)))) return readObj(bytes, maxPoints);
  throw scanError(tx('Dit bestand kennen we niet. Exporteer de scan als E57, PLY, LAS of OBJ.'));
}

/* --------------------------------- PLY --------------------------------- */

const PLY_TYPES: Record<string, [number, string]> = {
  char: [1, 'Int8'], int8: [1, 'Int8'], uchar: [1, 'Uint8'], uint8: [1, 'Uint8'],
  short: [2, 'Int16'], int16: [2, 'Int16'], ushort: [2, 'Uint16'], uint16: [2, 'Uint16'],
  int: [4, 'Int32'], int32: [4, 'Int32'], uint: [4, 'Uint32'], uint32: [4, 'Uint32'],
  float: [4, 'Float32'], float32: [4, 'Float32'], double: [8, 'Float64'], float64: [8, 'Float64'],
};
type DvGet = (o: number, le: boolean) => number;
const getter = (dv: DataView, type: string): DvGet => {
  const name = `get${PLY_TYPES[type][1]}` as keyof DataView;
  const f = dv[name] as unknown as (o: number, le?: boolean) => number;
  return (o, le) => f.call(dv, o, le);
};

interface PlyProp { name: string; type: string; list?: [string, string] }
interface PlyElement { name: string; count: number; props: PlyProp[] }

function readPly(bytes: Uint8Array, max: number): PointCloud {
  const marker = 'end_header';
  let end = -1;
  for (let i = 0; i < Math.min(bytes.length, 65536); i++) {
    if (bytes[i] === 0x65 && String.fromCharCode(...bytes.subarray(i, i + marker.length)) === marker) { end = i + marker.length; break; }
  }
  if (end < 0) throw scanError(tx('Dit PLY-bestand is beschadigd.'));
  while (bytes[end] === 0x0d || bytes[end] === 0x20) end++;
  if (bytes[end] === 0x0a) end++;
  const header = new TextDecoder().decode(bytes.subarray(0, end)).split(/\r?\n/);
  let format = 'ascii';
  const elements: PlyElement[] = [];
  for (const line of header) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'format') format = w[1];
    else if (w[0] === 'element') elements.push({ name: w[1], count: parseInt(w[2], 10), props: [] });
    else if (w[0] === 'property' && elements.length) {
      const el = elements[elements.length - 1];
      if (w[1] === 'list') el.props.push({ name: w[4], type: w[3], list: [w[2], w[3]] });
      else el.props.push({ name: w[2], type: w[1] });
    }
  }
  const vi = elements.findIndex((e) => e.name === 'vertex');
  if (vi < 0) throw scanError(tx('Dit PLY-bestand bevat geen punten.'));
  const vertex = elements[vi];
  const ix = ['x', 'y', 'z'].map((k) => vertex.props.findIndex((p) => p.name === k));
  if (ix.some((i) => i < 0)) throw scanError(tx('Dit PLY-bestand bevat geen punten.'));
  const col = new Collector(vertex.count, max);

  if (format === 'ascii') {
    const text = new TextDecoder().decode(bytes.subarray(end));
    let pos = 0;
    // elementen vóór de punten overslaan (zeldzaam)
    let skip = elements.slice(0, vi).reduce((a, e) => a + e.count, 0);
    let row = 0;
    while (pos < text.length && row < vertex.count) {
      let nl = text.indexOf('\n', pos);
      if (nl < 0) nl = text.length;
      const line = text.slice(pos, nl).trim();
      pos = nl + 1;
      if (!line) continue;
      if (skip > 0) { skip--; continue; }
      const w = line.split(/\s+/);
      col.add(+w[ix[0]], +w[ix[1]], +w[ix[2]]);
      row++;
    }
    return col.done('PLY', vertex.count);
  }

  const le = format === 'binary_little_endian';
  if (!le && format !== 'binary_big_endian') throw scanError(tx('Dit PLY-bestand is beschadigd.'));
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = end;
  // elementen vóór de punten overslaan
  for (const el of elements.slice(0, vi)) {
    for (let r = 0; r < el.count; r++) o = skipRow(dv, o, el, le);
  }
  const fixed = vertex.props.every((p) => !p.list);
  const offs: number[] = [];
  let stride = 0;
  for (const p of vertex.props) { offs.push(stride); stride += p.list ? 0 : PLY_TYPES[p.type][0]; }
  const g = ix.map((i) => getter(dv, vertex.props[i].type));
  for (let r = 0; r < vertex.count; r++) {
    if (fixed) {
      if (o + stride > bytes.byteLength) break;
      col.add(g[0](o + offs[ix[0]], le), g[1](o + offs[ix[1]], le), g[2](o + offs[ix[2]], le));
      o += stride;
    } else {
      const vals: number[] = [];
      for (const p of vertex.props) {
        if (p.list) { o = skipList(dv, o, p, le); vals.push(NaN); continue; }
        vals.push(getter(dv, p.type)(o, le)); o += PLY_TYPES[p.type][0];
      }
      col.add(vals[ix[0]], vals[ix[1]], vals[ix[2]]);
    }
  }
  return col.done('PLY', vertex.count);
}

function skipList(dv: DataView, o: number, p: PlyProp, le: boolean): number {
  const n = getter(dv, p.list![0])(o, le);
  return o + PLY_TYPES[p.list![0]][0] + n * PLY_TYPES[p.list![1]][0];
}
function skipRow(dv: DataView, o: number, el: PlyElement, le: boolean): number {
  for (const p of el.props) o = p.list ? skipList(dv, o, p, le) : o + PLY_TYPES[p.type][0];
  return o;
}

/* --------------------------------- LAS --------------------------------- */

function readLas(bytes: Uint8Array, max: number): PointCloud {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minor = bytes[25];
  const offset = dv.getUint32(96, true);
  const fmt = bytes[104];
  if (fmt & 0xc0) throw scanError(tx('Dit is een gecomprimeerd LAZ-bestand. Exporteer de scan als LAS, E57 of PLY.'));
  const len = dv.getUint16(105, true);
  let count = dv.getUint32(107, true);
  if (minor >= 4 && dv.byteLength >= 255) {
    const big = Number(dv.getBigUint64(247, true));
    if (big > 0) count = big;
  }
  const [sx, sy, sz, ox, oy, oz] = [131, 139, 147, 155, 163, 171].map((p) => dv.getFloat64(p, true));
  count = Math.min(count, Math.floor((bytes.byteLength - offset) / len));
  const col = new Collector(count, max);
  for (let i = 0, o = offset; i < count; i++, o += len) {
    col.add(dv.getInt32(o, true) * sx + ox, dv.getInt32(o + 4, true) * sy + oy, dv.getInt32(o + 8, true) * sz + oz);
  }
  return col.done('LAS', count);
}

/* --------------------------------- OBJ --------------------------------- */

function readObj(bytes: Uint8Array, max: number): PointCloud {
  const text = new TextDecoder().decode(bytes);
  const re = /^v\s+(\S+)\s+(\S+)\s+(\S+)/gm;
  const total = (text.match(/^v\s/gm) ?? []).length;
  const col = new Collector(total, max);
  for (let m = re.exec(text); m; m = re.exec(text)) col.add(+m[1], +m[2], +m[3]);
  return col.done('OBJ', total);
}

/* --------------------------------- E57 --------------------------------- */

interface XNode { name: string; attrs: Record<string, string>; children: XNode[]; text: string }

/** Kleine XML-lezer: genoeg voor de E57-beschrijving (geen DOM nodig, werkt ook in tests). */
export function parseXml(xml: string): XNode {
  const root: XNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const top = stack[stack.length - 1];
    if (m[1] != null) { top.text += m[1]; continue; }
    if (m[6] != null) { top.text += m[6]; continue; }
    if (!m[3]) continue;
    if (m[2] === '/') { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    for (const a of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
    const node: XNode = { name: m[3], attrs, children: [], text: '' };
    top.children.push(node);
    if (!m[5]) stack.push(node);
  }
  return root;
}
const child = (n: XNode | undefined, name: string) => n?.children.find((c) => c.name === name);
const num = (n: XNode | undefined, d = 0) => (n && n.text.trim() !== '' ? parseFloat(n.text) : d);

interface Field { name: string; type: 'Float' | 'ScaledInteger' | 'Integer'; double: boolean; min: number; max: number; scale: number; offset: number; bits: number }

function readE57(bytes: Uint8Array, max: number): PointCloud {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u64 = (o: number) => Number(dv.getBigUint64(o, true));
  const xmlOffset = u64(24);
  const xmlLength = u64(32);
  const pageSize = u64(40) || 1024;
  const usable = pageSize - 4; // laatste 4 bytes van elke pagina zijn een controlegetal
  const toPhysical = (physStart: number, logical: number) => {
    // physStart ligt zelf op een pagina; logisch adres binnen de pagina-inhoud
    const page = Math.floor(physStart / pageSize);
    const within = physStart % pageSize;
    const l = within + logical;
    return (page + Math.floor(l / usable)) * pageSize + (l % usable);
  };
  /** Leest n logische bytes vanaf een fysiek adres, zonder de controlegetallen. */
  const readLogical = (phys: number, n: number) => {
    const out = new Uint8Array(n);
    let got = 0;
    let p = phys;
    while (got < n) {
      const pageEnd = Math.floor(p / pageSize) * pageSize + usable;
      const take = Math.min(n - got, pageEnd - p);
      if (p + take > bytes.length) throw scanError(tx('Dit E57-bestand is onvolledig.'));
      out.set(bytes.subarray(p, p + take), got);
      got += take;
      p += take;
      if (p === pageEnd) p += 4;
    }
    return out;
  };

  const xml = new TextDecoder().decode(readLogical(xmlOffset, xmlLength));
  const root = child(parseXml(xml), 'e57Root');
  const scans = child(root, 'data3D')?.children ?? [];
  if (!scans.length) throw scanError(tx('Dit E57-bestand bevat geen scans.'));

  const total = scans.reduce((a, s) => a + parseInt(child(s, 'points')?.attrs.recordCount ?? '0', 10), 0);
  const col = new Collector(total, max);

  for (const scan of scans) {
    const pts = child(scan, 'points');
    if (!pts) continue;
    const records = parseInt(pts.attrs.recordCount ?? '0', 10);
    const proto = child(pts, 'prototype');
    if (!proto || !records) continue;
    const fields: Field[] = proto.children.map((c) => {
      const type = c.attrs.type as Field['type'];
      const min = parseFloat(c.attrs.minimum ?? '0');
      const maxV = parseFloat(c.attrs.maximum ?? '0');
      const bits = type === 'Float' ? (c.attrs.precision === 'single' ? 32 : 64) : maxV > min ? Math.ceil(Math.log2(maxV - min + 1)) : 0;
      return { name: c.name, type, double: c.attrs.precision !== 'single', min, max: maxV, scale: parseFloat(c.attrs.scale ?? '1'), offset: parseFloat(c.attrs.offset ?? '0'), bits };
    });
    const want = ['cartesianX', 'cartesianY', 'cartesianZ'];
    const sph = ['sphericalRange', 'sphericalAzimuth', 'sphericalElevation'];
    const cart = want.every((k) => fields.some((f) => f.name === k));
    const keys = cart ? want : sph;
    if (!keys.every((k) => fields.some((f) => f.name === k))) continue;
    const invalid = fields.findIndex((f) => f.name === (cart ? 'cartesianInvalidState' : 'sphericalInvalidState'));

    // houding van de scanner (draaiing + verplaatsing): meerdere scans vallen zo samen
    const pose = child(scan, 'pose');
    const rot = child(pose, 'rotation');
    const tr = child(pose, 'translation');
    const [qw, qx, qy, qz] = rot ? ['w', 'x', 'y', 'z'].map((k) => num(child(rot, k), k === 'w' ? 1 : 0)) : [1, 0, 0, 0];
    const [tx_, ty, tz] = tr ? ['x', 'y', 'z'].map((k) => num(child(tr, k))) : [0, 0, 0];
    const R = [
      1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw),
      2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw),
      2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy),
    ];

    // binaire sectie van de puntenlijst
    const secPhys = parseInt(pts.attrs.fileOffset ?? '0', 10);
    const sec = readLogical(secPhys, 32);
    const sdv = new DataView(sec.buffer);
    if (sec[0] !== 1) throw scanError(tx('Dit E57-bestand is beschadigd.'));
    let packetPhys = Number(sdv.getBigUint64(16, true));

    const cols: number[][] = fields.map(() => []);
    // per bytestroom: bits die nog niet tot een volledige waarde leiden
    const carry = fields.map(() => ({ bytes: [] as number[], bitPos: 0 }));
    let guard = 0;
    while (cols[0].length < records && guard++ < 10_000_000) {
      const head = readLogical(packetPhys, 6);
      const type = head[0];
      const len = (head[2] | (head[3] << 8)) + 1;
      if (type !== 1) { packetPhys = toPhysical(packetPhys, len); continue; } // index of leeg pakket
      const packet = readLogical(packetPhys, len);
      const pdv = new DataView(packet.buffer);
      const streams = pdv.getUint16(4, true);
      let o = 6 + streams * 2;
      for (let s = 0; s < streams && s < fields.length; s++) {
        const n = pdv.getUint16(6 + s * 2, true);
        decodeStream(fields[s], packet.subarray(o, o + n), cols[s], carry[s], records);
        o += n;
      }
      packetPhys = toPhysical(packetPhys, len);
      if (packetPhys >= bytes.length) break;
    }

    const at = keys.map((k) => fields.findIndex((f) => f.name === k));
    const n = Math.min(...at.map((i) => cols[i].length));
    for (let i = 0; i < n; i++) {
      if (invalid >= 0 && cols[invalid][i] && cols[invalid][i] !== 0) { col.add(NaN, 0, 0); continue; }
      let x: number, y: number, z: number;
      if (cart) { x = cols[at[0]][i]; y = cols[at[1]][i]; z = cols[at[2]][i]; }
      else {
        const r = cols[at[0]][i], az = cols[at[1]][i], el = cols[at[2]][i];
        x = r * Math.cos(el) * Math.cos(az); y = r * Math.cos(el) * Math.sin(az); z = r * Math.sin(el);
      }
      col.add(R[0] * x + R[1] * y + R[2] * z + tx_, R[3] * x + R[4] * y + R[5] * z + ty, R[6] * x + R[7] * y + R[8] * z + tz);
    }
  }
  return col.done('E57', total);
}

function decodeStream(f: Field, data: Uint8Array, out: number[], carry: { bytes: number[]; bitPos: number }, records: number) {
  if (f.type === 'Float') {
    const size = f.double ? 8 : 4;
    const all = carry.bytes.length ? Uint8Array.from([...carry.bytes, ...data]) : data;
    const dv = new DataView(all.buffer, all.byteOffset, all.byteLength);
    let o = 0;
    for (; o + size <= all.length && out.length < records; o += size) out.push(f.double ? dv.getFloat64(o, true) : dv.getFloat32(o, true));
    carry.bytes = Array.from(all.subarray(o));
    return;
  }
  const toValue = (raw: number) => { const v = raw + f.min; return f.type === 'ScaledInteger' ? v * f.scale + f.offset : v; };
  if (f.bits === 0) { while (out.length < records) out.push(toValue(0)); return; }
  // bits na elkaar, kleinste bit eerst
  const all = carry.bytes.length ? Uint8Array.from([...carry.bytes, ...data]) : data;
  let bit = carry.bitPos;
  const totalBits = all.length * 8;
  while (bit + f.bits <= totalBits && out.length < records) {
    let raw = 0;
    let mul = 1;
    for (let b = 0; b < f.bits; b++) {
      const p = bit + b;
      if (all[p >> 3] & (1 << (p & 7))) raw += mul;
      mul *= 2;
    }
    out.push(toValue(raw));
    bit += f.bits;
  }
  const keepFrom = bit >> 3;
  carry.bytes = Array.from(all.subarray(keepFrom));
  carry.bitPos = bit - keepFrom * 8;
}
