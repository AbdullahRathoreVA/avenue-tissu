// A small QR Code encoder (ISO/IEC 18004), zero dependencies: byte mode, versions 1 to 10, error correction L, M, Q
// or H, the eight masks scored by the standard penalty rules. Enough for a web address of up to 213 bytes at level M,
// for example the TV display link in the back office. Pure and synchronous, so the tests can read every module back.
// The matrix is checked by tests/qr.test.ts (format bits, Reed-Solomon blocks, the payload read back) and was decoded
// with OpenCV's QR reader when it was written.

export type Ecc = 'L' | 'M' | 'Q' | 'H';
export type Qr = { version: number; size: number; ecc: Ecc; mask: number; modules: boolean[][] };

const ECC_BITS: Record<Ecc, number> = { L: 1, M: 0, Q: 3, H: 2 };
// error correction codewords per block and number of blocks, versions 1 to 10 (index 0 unused)
const ECC_PER_BLOCK: Record<Ecc, number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18], M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24], H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
};
const BLOCKS: Record<Ecc, number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4], M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8], H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
};
export const MAX_VERSION = 10;

/** Modules available for data and error correction (everything but the function patterns). */
export function rawModules(v: number) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
}
export const dataCodewords = (v: number, e: Ecc) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[e][v] * BLOCKS[e][v];
export function alignmentPositions(v: number) {
  if (v === 1) return [];
  const a = Math.floor(v / 7) + 2, size = v * 4 + 17, step = Math.ceil((v * 4 + 4) / (a * 2 - 2)) * 2, out = [6];
  for (let p = size - 7; out.length < a; p -= step) out.splice(1, 0, p);
  return out;
}

// ---------- Reed-Solomon over GF(256), polynomial 0x11D ----------
export function gfMul(x: number, y: number) {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
export function rsDivisor(degree: number) {
  const r = new Array<number>(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    root = gfMul(root, 2);
  }
  return r;
}
export function rsRemainder(data: number[], divisor: number[]) {
  const r = divisor.map(() => 0);
  for (const b of data) {
    const f = b ^ (r.shift() as number);
    r.push(0);
    divisor.forEach((c, i) => { r[i] ^= gfMul(c, f); });
  }
  return r;
}

/** The 15 format bits (error correction level and mask, BCH protected, masked with 0x5412). */
export function formatBits(e: Ecc, mask: number) {
  const data = (ECC_BITS[e] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
/** The 18 version bits (versions 7 and up). */
export function versionBits(v: number) {
  let rem = v;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (v << 12) | rem;
}
const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0;

export const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

/** The data codewords for `bytes` in byte mode at version v (mode, count, data, terminator, padding). */
export function encodeData(bytes: Uint8Array, v: number, e: Ecc) {
  const bits: number[] = [];
  const put = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const cap = dataCodewords(v, e) * 8;
  if (bits.length > cap) throw new Error('too long');
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; out.length < cap / 8; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

/** Split into blocks, add each block's error correction, interleave. */
export function addEcc(data: number[], v: number, e: Ecc) {
  const n = BLOCKS[e][v], eccLen = ECC_PER_BLOCK[e][v], raw = Math.floor(rawModules(v) / 8);
  const short = n - raw % n, shortLen = Math.floor(raw / n), div = rsDivisor(eccLen), blocks: number[][] = [];
  for (let i = 0, k = 0; i < n; i++) {
    const d = data.slice(k, k + shortLen - eccLen + (i < short ? 0 : 1));
    k += d.length;
    const ecc = rsRemainder(d, div);
    if (i < short) d.push(0);
    blocks.push(d.concat(ecc));
  }
  const out: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - eccLen || j >= short) out.push(b[i]); });
  return out;
}

/** Penalty points of a finished matrix (rules 1 to 4); the mask with the fewest wins. */
export function penalty(m: boolean[][]) {
  const size = m.length;
  let p = 0, dark = 0;
  const line = (get: (i: number) => boolean) => {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) run++;
      else { if (run >= 5) p += 3 + run - 5; run = 1; }
    }
    // a finder-like 1:1:3:1:1 pattern with four light modules on one side
    for (let i = 0; i + 10 < size; i++) {
      const s = Array.from({ length: 11 }, (_, k) => get(i + k) ? 1 : 0).join('');
      if (s === '10111010000' || s === '00001011101') p += 40;
    }
  };
  for (let y = 0; y < size; y++) line(x => m[y][x]);
  for (let x = 0; x < size; x++) line(y => m[y][x]);
  for (let y = 0; y + 1 < size; y++) for (let x = 0; x + 1 < size; x++) {
    const c = m[y][x];
    if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
  }
  for (const row of m) for (const c of row) if (c) dark++;
  const total = size * size;
  p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return p;
}

/** Encode text (UTF-8) as a QR Code at the smallest version that fits. */
export function qrEncode(text: string, ecc: Ecc = 'M', forceMask = -1): Qr {
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  while (v <= MAX_VERSION && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataCodewords(v, ecc) * 8) v++;
  if (v > MAX_VERSION) throw new Error('text too long for a QR code up to version 10');
  const size = v * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean) => { modules[y][x] = dark; fn[y][x] = true; };
  // timing, finders (with their separators), alignment patterns
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  }
  const al = alignmentPositions(v), last = al.length - 1;
  al.forEach((ay, i) => al.forEach((ax, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const drawFormat = (mask: number) => {
    const b = formatBits(ecc, mask);
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
    set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  if (v >= 7) {
    const b = versionBits(v);
    for (let i = 0; i < 18; i++) { const a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); }
  }
  // data and error correction, in the zigzag order from the bottom right corner
  const words = addEcc(encodeData(bytes, v, ecc), v, ecc);
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!fn[y][x] && k < words.length * 8) { modules[y][x] = bit(words[k >>> 3], 7 - (k & 7)); k++; }
    }
  }
  const masked = (mask: number) => {
    const m = modules.map(r => r.slice()), f = MASKS[mask];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
    return m;
  };
  let best = forceMask, bestScore = Infinity;
  if (best < 0) for (let mask = 0; mask < 8; mask++) {
    drawFormat(mask);
    const s = penalty(masked(mask));
    if (s < bestScore) { bestScore = s; best = mask; }
  }
  drawFormat(best);
  return { version: v, size, ecc, mask: best, modules: masked(best) };
}

/** An SVG drawing of the code, dark modules on a light square with the standard four-module quiet zone. */
export function qrSvg(text: string, o: { ecc?: Ecc; px?: number; dark?: string; light?: string; label?: string } = {}) {
  const q = qrEncode(text, o.ecc || 'M'), n = q.size + 8;
  // one rectangle per run of dark modules in a row keeps the drawing small
  let d = '';
  q.modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let n = 1;
      while (x + n < row.length && row[x + n]) n++;
      d += `M${x + 4} ${y + 4}h${n}v1h-${n}z`;
      x += n - 1;
    }
  });
  const px = o.px || n * 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="${(o.label || 'QR code').replace(/[<>&"]/g, '')}"><rect width="${n}" height="${n}" fill="${o.light || '#fff'}"/><path fill="${o.dark || '#000'}" d="${d}"/></svg>`;
}
