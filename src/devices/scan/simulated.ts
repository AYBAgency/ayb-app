/**
 * Gesimuleerde 3D-scanner: maakt een puntenwolk van een verzonnen ruimte, zoals een
 * Owl of een andere lidar-scanner die zou opnemen, en schrijft ze als E57, PLY of LAS.
 * Zo testen we het inlezen en het herkennen van muren zonder echte scanner.
 */

export interface SimRoomOpts {
  /** hoekpunten van de vloer (meter), met de klok mee of tegen, rechte hoeken */
  outline: [number, number][];
  height: number;
  /** draaiing van de hele scan rond de verticale as (graden) */
  rotate?: number;
  /** welke as boven is in het bestand */
  up?: 'z' | 'y';
  /** ruis op elk punt (meter) */
  noise?: number;
  /** puntafstand (meter) */
  spacing?: number;
  /** deur in muur i: [muur, vanaf (m), breedte (m)], met de vloer van de volgende ruimte erachter */
  door?: [number, number, number];
  /** een tafel in de ruimte (verstoort de vloer) */
  table?: [number, number, number, number];
  /** verschuiving van het hele bestand (zoals bij landmeters-coördinaten) */
  offset?: [number, number, number];
}

export function simRoomCloud(o: SimRoomOpts): Float32Array {
  const sp = o.spacing ?? 0.03;
  const noise = o.noise ?? 0.003;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out: number[] = [];
  const push = (x: number, y: number, z: number) => out.push(x + (rnd() - 0.5) * 2 * noise, y + (rnd() - 0.5) * 2 * noise, z + (rnd() - 0.5) * 2 * noise);
  const poly = o.outline;
  const inside = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const t = o.table;
  for (let x = x0; x <= x1; x += sp) for (let y = y0; y <= y1; y += sp) {
    if (!inside(x, y)) continue;
    const underTable = t && x > t[0] && x < t[0] + t[2] && y > t[1] && y < t[1] + t[3];
    if (!underTable) push(x, y, 0); else push(x, y, 0.75); // tafelblad
    push(x, y, o.height);
  }
  // muren
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
    for (let s = 0; s <= len; s += sp) for (let z = 0; z <= o.height; z += sp) {
      if (o.door && o.door[0] === i && s > o.door[1] && s < o.door[1] + o.door[2] && z < 2.05) continue;
      push(a[0] + dx * s, a[1] + dy * s, z);
    }
    if (o.door && o.door[0] === i) {
      // vloer van de gang achter de deur (naar buiten, loodrecht op de muur)
      const nx = dy, ny = -dx; // buitenkant bij tegen de klok in; we testen beide kanten
      for (let s = o.door[1] - 0.5; s < o.door[1] + o.door[2] + 0.5; s += sp) for (let d = 0.12; d < 1.8; d += sp) {
        for (const sign of [1, -1]) {
          const px = a[0] + dx * s + nx * d * sign, py = a[1] + dy * s + ny * d * sign;
          if (!inside(px, py)) push(px, py, 0);
        }
      }
    }
  });
  const rot = ((o.rotate ?? 0) * Math.PI) / 180;
  const c = Math.cos(rot), s = Math.sin(rot);
  const [ox, oy, oz] = o.offset ?? [0, 0, 0];
  const f = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i] * c - out[i + 1] * s, y = out[i] * s + out[i + 1] * c, z = out[i + 2];
    // y boven: (x, z, -y) houdt het rechtshandig
    if (o.up === 'y') { f[i] = x + ox; f[i + 1] = z + oz; f[i + 2] = -y + oy; }
    else { f[i] = x + ox; f[i + 1] = y + oy; f[i + 2] = z + oz; }
  }
  return f;
}

/* ------------------------------ bestanden schrijven ------------------------------ */

export function writePly(xyz: Float32Array, kind: 'ascii' | 'binary_little_endian' = 'binary_little_endian', withFaces = false): Uint8Array {
  const n = xyz.length / 3;
  const head = `ply\nformat ${kind} 1.0\ncomment AYB test\nelement vertex ${n}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\n${withFaces ? 'element face 1\nproperty list uchar int vertex_indices\n' : ''}end_header\n`;
  if (kind === 'ascii') {
    const rows: string[] = [];
    for (let i = 0; i < n; i++) rows.push(`${xyz[i * 3].toFixed(4)} ${xyz[i * 3 + 1].toFixed(4)} ${xyz[i * 3 + 2].toFixed(4)} 200 200 200`);
    if (withFaces) rows.push('3 0 1 2');
    return new TextEncoder().encode(head + rows.join('\n') + '\n');
  }
  const h = new TextEncoder().encode(head);
  const out = new Uint8Array(h.length + n * 15 + (withFaces ? 13 : 0));
  out.set(h);
  const dv = new DataView(out.buffer);
  let o = h.length;
  for (let i = 0; i < n; i++) {
    dv.setFloat32(o, xyz[i * 3], true); dv.setFloat32(o + 4, xyz[i * 3 + 1], true); dv.setFloat32(o + 8, xyz[i * 3 + 2], true);
    out[o + 12] = out[o + 13] = out[o + 14] = 200; o += 15;
  }
  if (withFaces) { out[o] = 3; dv.setInt32(o + 1, 0, true); dv.setInt32(o + 5, 1, true); dv.setInt32(o + 9, 2, true); }
  return out;
}

export function writeLas(xyz: Float32Array, compressed = false): Uint8Array {
  const n = xyz.length / 3;
  const headerSize = 227, len = 20;
  const out = new Uint8Array(headerSize + n * len);
  const dv = new DataView(out.buffer);
  out.set(new TextEncoder().encode('LASF'));
  out[24] = 1; out[25] = 2;
  dv.setUint16(94, headerSize, true);
  dv.setUint32(96, headerSize, true);
  dv.setUint32(100, 0, true);
  out[104] = compressed ? 0x80 : 0;
  dv.setUint16(105, len, true);
  dv.setUint32(107, n, true);
  const scale = 0.001, off = [xyz[0], xyz[1], xyz[2]].map((v) => Math.round(v));
  for (let k = 0; k < 3; k++) { dv.setFloat64(131 + k * 8, scale, true); dv.setFloat64(155 + k * 8, off[k], true); }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dv.setInt32(headerSize + i * len + k * 4, Math.round((xyz[i * 3 + k] - off[k]) / scale), true);
  return out;
}

/**
 * E57 volgens ASTM E2807: pagina's van 1024 bytes met 4 bytes controlegetal, XML-beschrijving,
 * en een puntenlijst in pakketten. coding 'float' = enkele precisie, 'scaled' = gehele getallen
 * in 0,1 mm (bitgepakt), zoals veel scanners doen. Twee scans met een houding testen het samenvoegen.
 */
export function writeE57(scans: { xyz: Float32Array; pose?: { q: [number, number, number, number]; t: [number, number, number] } }[], coding: 'float' | 'scaled' = 'scaled'): Uint8Array {
  const PAGE = 1024, USE = 1020;
  const logical: number[] = new Array(48).fill(0); // kop vullen we op het einde in
  const physOf = (l: number) => Math.floor(l / USE) * PAGE + (l % USE);
  const align4 = () => { while (logical.length % 4) logical.push(0); };
  const le = (v: number, bytes: number) => { for (let i = 0; i < bytes; i++) logical.push(Number((BigInt(Math.round(v)) >> BigInt(8 * i)) & 0xffn)); };

  const xmlScans: string[] = [];
  for (const [si, scan] of scans.entries()) {
    const n = scan.xyz.length / 3;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], scan.xyz[i * 3 + k]); mx[k] = Math.max(mx[k], scan.xyz[i * 3 + k]); }
    const scale = 0.0001;
    mn = mn.map((v) => Math.floor(v / scale) - 1); mx = mx.map((v) => Math.ceil(v / scale) + 1);
    const bits = mn.map((v, k) => Math.ceil(Math.log2(mx[k] - v + 1)));
    align4();
    const sectionStart = logical.length;
    const sectionPhys = physOf(sectionStart);
    // sectiekop (32 bytes): id 1, 7 leeg, logische lengte, fysieke start data, index
    logical.push(1, 0, 0, 0, 0, 0, 0, 0);
    const lenAt = logical.length; le(0, 8);
    const dataAt = logical.length; le(0, 8);
    le(0, 8);
    // eerst een leeg pakket (type 2) zoals sommige schrijvers doen
    const dataStart = logical.length;
    logical.push(2, 0, 3, 0);
    // stromen opbouwen per as
    const streams: number[][] = [0, 1, 2].map(() => []);
    if (coding === 'float') {
      const b = new Uint8Array(4); const dv = new DataView(b.buffer);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { dv.setFloat32(0, scan.xyz[i * 3 + k], true); streams[k].push(...b); }
    } else {
      for (let k = 0; k < 3; k++) {
        let acc = 0n, nb = 0n;
        for (let i = 0; i < n; i++) {
          const raw = BigInt(Math.round(scan.xyz[i * 3 + k] / scale) - mn[k]);
          acc |= raw << nb; nb += BigInt(bits[k]);
          while (nb >= 8n) { streams[k].push(Number(acc & 0xffn)); acc >>= 8n; nb -= 8n; }
        }
        if (nb > 0n) streams[k].push(Number(acc & 0xffn));
      }
    }
    // in pakketten van hoogstens ~2000 bytes per stroom, zodat waarden over pakketten heen lopen
    const CH = 1999;
    const pos = [0, 0, 0];
    while (pos.some((p, k) => p < streams[k].length)) {
      const parts = streams.map((s, k) => s.slice(pos[k], pos[k] + CH));
      parts.forEach((p, k) => { pos[k] += p.length; });
      let size = 6 + 6 + parts.reduce((a, p) => a + p.length, 0);
      while (size % 4) size++;
      logical.push(1, 0); le(size - 1, 2); le(3, 2);
      parts.forEach((p) => le(p.length, 2));
      parts.forEach((p) => logical.push(...p));
      while ((logical.length - dataStart) % 4) logical.push(0);
    }
    const sectionLen = logical.length - sectionStart;
    const put = (at: number, v: number) => { for (let i = 0; i < 8; i++) logical[at + i] = Number((BigInt(v) >> BigInt(8 * i)) & 0xffn); };
    put(lenAt, sectionLen); put(dataAt, physOf(dataStart));
    const field = (name: string, k: number) => coding === 'float'
      ? `<${name} type="Float" precision="single" minimum="-1e6" maximum="1e6"/>`
      : `<${name} type="ScaledInteger" minimum="${mn[k]}" maximum="${mx[k]}" scale="${scale}" offset="0"/>`;
    const pose = scan.pose ? `<pose type="Structure"><rotation type="Structure"><w type="Float">${scan.pose.q[0]}</w><x type="Float">${scan.pose.q[1]}</x><y type="Float">${scan.pose.q[2]}</y><z type="Float">${scan.pose.q[3]}</z></rotation><translation type="Structure"><x type="Float">${scan.pose.t[0]}</x><y type="Float">${scan.pose.t[1]}</y><z type="Float">${scan.pose.t[2]}</z></translation></pose>` : '';
    xmlScans.push(`<vectorChild type="Structure"><guid type="String"><![CDATA[scan-${si}]]></guid>${pose}<points type="CompressedVector" fileOffset="${sectionPhys}" recordCount="${n}"><prototype type="Structure">${field('cartesianX', 0)}${field('cartesianY', 1)}${field('cartesianZ', 2)}</prototype><codecs type="Vector" allowHeterogeneousChildren="1"></codecs></points></vectorChild>`);
  }
  align4();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<e57Root type="Structure" xmlns="http://www.astm.org/COMMIT/E57/2010-e57-v1.0"><formatName type="String"><![CDATA[ASTM E57 3D Imaging Data File]]></formatName><data3D type="Vector" allowHeterogeneousChildren="1">${xmlScans.join('')}</data3D><images2D type="Vector" allowHeterogeneousChildren="1"/></e57Root>`;
  const xmlStart = logical.length;
  const xmlBytes = new TextEncoder().encode(xml);
  logical.push(...xmlBytes);
  // kop
  const head: number[] = [];
  head.push(...new TextEncoder().encode('ASTM-E57'));
  const le2 = (v: number, b: number) => { for (let i = 0; i < b; i++) head.push(Number((BigInt(v) >> BigInt(8 * i)) & 0xffn)); };
  const pages = Math.ceil(logical.length / USE);
  le2(1, 4); le2(0, 4); le2(pages * PAGE, 8); le2(physOf(xmlStart), 8); le2(xmlBytes.length, 8); le2(PAGE, 8);
  head.forEach((b, i) => { logical[i] = b; });
  // in pagina's zetten (controlegetal laten we 0; de lezer controleert het niet)
  const out = new Uint8Array(pages * PAGE);
  for (let p = 0; p < pages; p++) out.set(logical.slice(p * USE, (p + 1) * USE), p * PAGE);
  return out;
}
