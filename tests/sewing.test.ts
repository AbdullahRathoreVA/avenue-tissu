// « Make sewing ideas » (core/sewing.ts): the browser's recolouring must give the shop's own pictures (private tools
// models-1217/render2.py). Parity: on 9 cases (3 looks or more, every base), 220 pixels each, the TypeScript result is within
// ΔE2000 1 of Python's. The bases and Python's samples are private media (peach/models/plain-bases/web): the parity part runs
// where they are, and says it skipped elsewhere. The rest runs everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { SEWING_BASES, LOOKS, chipFromPhoto, companionColour, de2000, hexRgb, labHex, labLin, lin, linLab, lookOfFamily, parseBase, render, rgbHex, srgb, toRGBA, IVORY, type Look, type RGB } from '../src/core/sewing.ts';

const WEB = 'D:/projects/linore-private-media/peach/models/plain-bases/web/';

test('colour maths: CIEDE2000 reference pairs (Sharma 2005) and round trips', () => {
  const pairs: [RGB, RGB, number][] = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
  ];
  for (const [a, b, d] of pairs) assert.ok(Math.abs(de2000(a, b) - d) < 1e-3, `${a} ${b}: ${de2000(a, b)} vs ${d}`);
  for (const h of ['#000000', '#FFFFFF', '#1C2541', '#D4C21A', '#F2EEE5']) {
    assert.equal(rgbHex(linLab(labHex(h)).map(srgb) as RGB), h);
    assert.ok(Math.abs(srgb(lin(hexRgb(h)[0])) - hexRgb(h)[0]) < 1e-9);
  }
});

test('the look follows the family, and every base offers the looks it can carry', () => {
  assert.equal(lookOfFamily('velours'), 'velvet'); assert.equal(lookOfFamily('Velvet'), 'velvet');
  assert.equal(lookOfFamily('satin'), 'satin'); assert.equal(lookOfFamily('popeline'), 'poplin'); assert.equal(lookOfFamily('viscose'), 'matte');
  assert.ok(SEWING_BASES.every(b => b.looks.every(l => LOOKS.includes(l))));
  assert.ok(!SEWING_BASES.find(b => b.id === 'shirt3')!.looks.includes('velvet'), 'no velvet shirt (it never reached its colour)');
  assert.deepEqual(SEWING_BASES.map(b => b.garment), ['skirt', 'blouse', 'trousers', 'trousers', 'camisole']);
  // poplin makes only a camisole, a shameez (Abdullah, 18 Dec 2026): no other garment is painted in it
  assert.deepEqual(SEWING_BASES.filter(b => b.looks.includes('poplin')).map(b => b.id), ['cami3']);
});

test('the companion is ivory, or its own beige next to a colour about as light as ivory', () => {
  assert.equal(companionColour('#1C2541', '#E9DCC6'), IVORY);
  assert.equal(companionColour('#F8F5F4', '#E9DCC6'), '#E9DCC6');
});

test('the chip from a photo: the median of the centre, glare and shadow trimmed', () => {
  const w = 40, h = 40, px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { px.set([120, 30, 45, 255], 4 * i); }
  for (let i = 0; i < 60; i++) px.set([255, 255, 255, 255], 4 * (20 * w + 10 + i % 20));   // glare in the centre
  for (let i = 0; i < 40; i++) px.set([0, 0, 0, 255], 4 * (24 * w + 12 + i % 16));        // a shadow
  assert.ok(de2000(labHex(chipFromPhoto(px, w, h)), labHex('#781E2D')) < 1.5);
});

test('a base file is read as written, and a wrong file is refused', () => {
  assert.throws(() => parseBase(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])));
  const head = new TextEncoder().encode(JSON.stringify({ id: 't', garment: 'skirt', w: 2, h: 1, plate: { off: 9, len: 2 },
    layers: [{ role: 'product', x: 1, y: 0, w: 1, h: 1, A: { off: 0, len: 1 }, s: { off: 1, len: 2 }, mid: { off: 3, len: 1 }, hSatin: { off: 4, len: 1 }, hVelvet: { off: 5, len: 1 } }] }));
  const blobs = new Uint8Array([255, 0x00, 0x40, 1, 7, 9, 0, 0, 0, 0xff, 0xd8]);
  const raw = new Uint8Array([...new TextEncoder().encode('ATSB'), 1, head.length, 0, 0, 0, ...head, ...blobs]);
  const b = parseBase(raw);
  assert.equal(b.layers[0].s[0], 16384); assert.deepEqual([...b.plate], [0xff, 0xd8]); assert.equal(b.layers[0].hVelvet![0], 9);
  // one pixel of shade 1 on a black frame: the solved colour lands on the chip
  const out = render(b, new Float32Array(6), '#7B1E2B', 'poplin'), got = labLin([out[3], out[4], out[5]]);
  assert.ok(de2000(got, labHex('#7B1E2B')) < 0.5);
  assert.deepEqual([...toRGBA(new Float32Array([0, 0, 0, 1, 1, 1]))], [0, 0, 0, 255, 255, 255, 255, 255]);
});

test('parity with the shop\'s pictures: within ΔE2000 1 of Python on every sample', { skip: existsSync(WEB + 'parity.json') ? false : 'private bases not on this computer' }, () => {
  const cases = JSON.parse(readFileSync(WEB + 'parity.json', 'utf8')) as { base: string; hex: string; look: Look; px: number[][] }[];
  assert.ok(cases.length >= 9 && new Set(cases.map(c => c.look)).size >= 3 && new Set(cases.map(c => c.base)).size === SEWING_BASES.length);
  let worst = 0;
  for (const c of cases) {
    const b = parseBase(new Uint8Array(gunzipSync(readFileSync(WEB + c.base + '.atsb.gz'))));
    const plate = new Float32Array(b.w * b.h * 3);   // the background matters only at soft edges: Python's own value there
    for (const [x, y, , , , pr, pg, pb] of c.px) plate.set([pr, pg, pb], 3 * (y * b.w + x));
    const out = render(b, plate, c.hex, c.look);
    for (const [x, y, r, g, bl] of c.px) {
      const o = 3 * (y * b.w + x), d = de2000(labLin([out[o], out[o + 1], out[o + 2]]), labLin([r, g, bl]));
      worst = Math.max(worst, d);
      assert.ok(d < 1, `${c.base} ${c.hex} ${c.look} at ${x},${y}: ΔE ${d.toFixed(3)}`);
    }
  }
  assert.ok(worst < 1);
});
