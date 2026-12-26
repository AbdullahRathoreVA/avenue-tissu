// The QR encoder (src/core/qr.ts) read back by an independent reader written from the standard: function patterns,
// both copies of the format bits, the version bits, every Reed-Solomon block, and the payload. When the encoder was
// written, the same codes (versions 1 to 10, levels L/M/Q/H, all eight masks, UTF-8) were also decoded by OpenCV's
// QR reader; the golden hash below pins that verified output for the TV link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qrEncode, qrSvg, formatBits, versionBits, alignmentPositions, rawModules, rsDivisor, rsRemainder, MASKS, type Ecc, type Qr } from '../src/core/qr.ts';

const ECC_OF: Record<number, Ecc> = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' };
// codewords per block and blocks, from the standard's table (versions 1 to 10), kept apart from the encoder's copy
const TABLE: Record<Ecc, [number, number][]> = {
  L: [[7, 1], [10, 1], [15, 1], [20, 1], [26, 1], [18, 2], [20, 2], [24, 2], [30, 2], [18, 4]],
  M: [[10, 1], [16, 1], [26, 1], [18, 2], [24, 2], [16, 4], [18, 4], [22, 4], [22, 5], [26, 5]],
  Q: [[13, 1], [22, 1], [18, 2], [26, 2], [18, 4], [24, 4], [18, 6], [22, 6], [20, 8], [24, 8]],
  H: [[17, 1], [28, 1], [22, 2], [16, 4], [22, 4], [28, 4], [26, 5], [26, 6], [24, 8], [28, 8]],
};

function read(q: Qr) {
  const { size, modules: m } = q, at = (x: number, y: number) => (m[y][x] ? 1 : 0);
  // finder patterns: a 7x7 ring, a 3x3 core, a light separator
  for (const [ox, oy] of [[0, 0], [size - 7, 0], [0, size - 7]]) for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
    const X = ox + x, Y = oy + y;
    if (X < 0 || Y < 0 || X >= size || Y >= size) continue;
    const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
    assert.equal(at(X, Y), d === 4 || d === 2 ? 0 : 1, `finder at ${X},${Y}`);
  }
  for (let i = 8; i < size - 8; i++) { assert.equal(at(i, 6), i % 2 ? 0 : 1, 'timing row'); assert.equal(at(6, i), i % 2 ? 0 : 1, 'timing column'); }
  assert.equal(at(8, size - 8), 1, 'dark module');
  // format bits, both copies
  const first: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const second: [number, number][] = [...Array.from({ length: 8 }, (_, i) => [size - 1 - i, 8] as [number, number]), ...Array.from({ length: 7 }, (_, i) => [8, size - 7 + i] as [number, number])];
  const bits = (pos: [number, number][]) => pos.reduce((v, [x, y], i) => v | (at(x, y) << i), 0);
  const f = bits(first);
  assert.equal(bits(second), f, 'both format copies agree');
  const data = (f ^ 0x5412) >> 10, ecc = ECC_OF[data >> 3], mask = data & 7;
  assert.equal(formatBits(ecc, mask), f, 'format bits are a valid BCH codeword');
  // version bits (7 and up), both copies
  const v = (size - 17) / 4;
  if (v >= 7) {
    let a = 0, b = 0;
    for (let i = 0; i < 18; i++) { a |= at(size - 11 + i % 3, Math.floor(i / 3)) << i; b |= at(Math.floor(i / 3), size - 11 + i % 3) << i; }
    assert.equal(a, versionBits(v)); assert.equal(b, versionBits(v));
  }
  // which modules hold data: everything except the function patterns
  const fn = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const mark = (x0: number, y0: number, w: number, h: number) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) fn[y][x] = true; };
  mark(0, 0, 9, 9); mark(size - 8, 0, 8, 9); mark(0, size - 8, 9, 8); mark(6, 0, 1, size); mark(0, 6, size, 1);
  const al = alignmentPositions(v);
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === al[al.length - 1]) || (ax === al[al.length - 1] && ay === 6)) continue; mark(ax - 2, ay - 2, 5, 5); }
  if (v >= 7) { mark(size - 11, 0, 3, 6); mark(0, size - 11, 6, 3); }
  // unmask and read the zigzag from the bottom right
  const out: number[] = [];
  let cur = 0, n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (fn[y][x]) continue;
      cur = (cur << 1) | (at(x, y) ^ (MASKS[mask](x, y) ? 1 : 0)); n++;
      if (n === 8) { out.push(cur); cur = 0; n = 0; }
    }
  }
  const total = Math.floor(rawModules(v) / 8);
  assert.ok(out.length >= total);
  const words = out.slice(0, total), [eccLen, blocks] = TABLE[ecc][v - 1];
  const shortLen = Math.floor(total / blocks), short = blocks - total % blocks, dataLens = Array.from({ length: blocks }, (_, i) => shortLen - eccLen + (i < short ? 0 : 1));
  // de-interleave: data codewords round-robin, then error correction codewords round-robin
  const parts = dataLens.map(() => [] as number[]), eccs = dataLens.map(() => [] as number[]);
  let k = 0;
  for (let i = 0; i < Math.max(...dataLens); i++) for (let b = 0; b < blocks; b++) if (i < dataLens[b]) parts[b].push(words[k++]);
  for (let i = 0; i < eccLen; i++) for (let b = 0; b < blocks; b++) eccs[b].push(words[k++]);
  const div = rsDivisor(eccLen);
  parts.forEach((p, b) => assert.deepEqual(rsRemainder(p, div), eccs[b], `block ${b} error correction`));
  // the payload: byte mode, count, bytes
  const all = parts.flat(), bit = (i: number) => (all[i >> 3] >> (7 - (i & 7))) & 1, take = (from: number, len: number) => { let r = 0; for (let i = 0; i < len; i++) r = (r << 1) | bit(from + i); return r; };
  assert.equal(take(0, 4), 0b0100, 'byte mode');
  const cc = v < 10 ? 8 : 16, count = take(4, cc), bytes = Uint8Array.from({ length: count }, (_, i) => take(4 + cc + i * 8, 8));
  return { ecc, mask, version: v, text: new TextDecoder().decode(bytes) };
}

test('QR codes read back: every level, every mask, versions 1 to 10, UTF-8', () => {
  const url = 'https://linore-demo.abdullahrathore-va.workers.dev/display/K7Q4-M2XP';
  const cases: [string, Ecc, number][] = [['HELLO', 'M', -1], [url, 'L', -1], [url, 'M', -1], [url, 'Q', -1], [url, 'H', -1], ['é à ç – Avenue Tissu ✂', 'M', -1], ['x'.repeat(120), 'M', -1], ['z'.repeat(213), 'M', -1], ['b'.repeat(60), 'H', -1]];
  for (let mask = 0; mask < 8; mask++) cases.push([`${mask} ${url}`, 'M', mask]);
  const versions = new Set<number>();
  for (const [text, ecc, mask] of cases) {
    const q = qrEncode(text, ecc, mask), r = read(q);
    assert.equal(r.text, text); assert.equal(r.ecc, ecc); assert.equal(r.version, q.version);
    if (mask >= 0) assert.equal(r.mask, mask);
    versions.add(q.version);
  }
  assert.ok(versions.has(1) && versions.has(5) && versions.has(10) && [...versions].some(v => v >= 7), [...versions].join(','));
  assert.throws(() => qrEncode('y'.repeat(300)), /too long/);
});

test('QR golden: the TV link as decoded by OpenCV when the encoder was written, and its SVG', () => {
  const q = qrEncode('https://linore-demo.abdullahrathore-va.workers.dev/display/K7Q4-M2XP', 'M');
  const hash = createHash('sha256').update(q.modules.map(r => r.map(c => (c ? 1 : 0)).join('')).join('/')).digest('hex');
  assert.deepEqual([q.version, q.mask, hash], [5, 6, 'b98d439a6210ec6a609ac709ea032efc0fb0c3edd142f5e982b72e7037e47b46']);
  const svg = qrSvg('https://shop.test/display/K7Q4-M2XP', { px: 160, label: 'QR <code>' });
  assert.match(svg, /^<svg [^>]*viewBox="0 0 37 37" width="160" height="160"[^>]*aria-label="QR code"/);
  // one rectangle per run of dark modules in a row: together exactly the dark modules
  const runs = [...svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)].map(m => [Number(m[1]) - 4, Number(m[2]) - 4, Number(m[3])]);
  const q2 = qrEncode('https://shop.test/display/K7Q4-M2XP'), drawn = new Set(runs.flatMap(([x, y, n]) => Array.from({ length: n }, (_, i) => `${x + i},${y}`)));
  assert.deepEqual([...drawn].sort(), q2.modules.flatMap((r, y) => r.flatMap((c, x) => (c ? [`${x},${y}`] : []))).sort());
  assert.equal(runs.reduce((s, r) => s + r[2], 0), drawn.size, 'no module drawn twice');
});
