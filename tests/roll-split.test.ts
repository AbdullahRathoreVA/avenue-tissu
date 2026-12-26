// The roll split of the fabric editor (owner's point 3): rolls are found lying or standing, one box per roll, near the
// seams between rolls; boxes stay inside the photo; crops are kept sharp. Made-up pixels: the nine real photos of the
// Peach rolls are private and were measured by hand (direction right on all nine, see src/core/roll-split.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cropRect, detectRolls, fitBox, rollAxis } from '../src/core/roll-split.ts';

/** `n` rolls lying one above the other: each a shaded cylinder with its own colour and a small print, dark seams between. */
function lying(n: number, w = 180, h = 320) {
  const px = new Uint8ClampedArray(w * h * 4), cols = [[230, 225, 230], [60, 70, 140], [235, 230, 220], [40, 40, 45], [200, 120, 150], [120, 180, 160]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.min(n - 1, Math.floor(y * n / h)), t = (y * n / h) % 1, shade = 0.55 + 0.45 * Math.sin(Math.PI * t), dot = (x % 17 < 4 && y % 13 < 4) ? 0.6 : 1;
    const c = cols[r % cols.length], k = 4 * (y * w + x);
    px[k] = c[0] * shade * dot; px[k + 1] = c[1] * shade * dot; px[k + 2] = c[2] * shade * dot; px[k + 3] = 255;
  }
  return { px, w, h };
}
/** The same photo turned a quarter: the rolls stand side by side. */
function standing(n: number) {
  const a = lying(n, 320, 180), w = 180, h = 320, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = 4 * (x * a.w + y), k = 4 * (y * w + x); for (let c = 0; c < 4; c++) px[k + c] = a.px[s + c]; }
  return { px, w, h };
}

test('rolls lying one above the other: rows, one box per roll, each box on its roll', () => {
  const { px, w, h } = lying(5);
  assert.equal(rollAxis(px, w, h), 'rows');
  const s = detectRolls(px, w, h, 5);
  assert.equal(s.axis, 'rows'); assert.equal(s.boxes.length, 5);
  s.boxes.forEach((b, i) => { const mid = b.y + b.h / 2; assert.ok(Math.abs(mid - (i + 0.5) / 5) < 0.06, `box ${i + 1} centred at ${mid.toFixed(2)}`); assert.ok(b.w > 0.9); });
});

test('rolls standing side by side: columns, one box per roll', () => {
  const { px, w, h } = standing(4);
  assert.equal(rollAxis(px, w, h), 'cols');
  const s = detectRolls(px, w, h, 4);
  assert.equal(s.axis, 'cols'); assert.equal(s.boxes.length, 4);
  s.boxes.forEach((b, i) => assert.ok(Math.abs(b.x + b.w / 2 - (i + 0.5) / 4) < 0.07, `box ${i + 1}`));
});

test('staff can turn the direction and the count; one roll gives one box', () => {
  const { px, w, h } = lying(5);
  assert.equal(detectRolls(px, w, h, 3, 'cols').axis, 'cols');
  assert.equal(detectRolls(px, w, h, 3, 'cols').boxes.length, 3);
  assert.equal(detectRolls(px, w, h, 1).boxes.length, 1);
  assert.equal(detectRolls(px, w, h, 40).boxes.length <= 12, true, 'at most twelve rolls');
});

test('a moved or resized box stays inside the photo; a crop is kept sharp (longest side 1600 px)', () => {
  assert.deepEqual(fitBox({ x: 0.9, y: -0.2, w: 0.3, h: 0.01 }), { x: 0.7, y: 0, w: 0.3, h: 0.04 });
  const r = cropRect({ x: 0, y: 0.2, w: 1, h: 0.2 }, 3000, 4000);
  assert.deepEqual([r.sx, r.sy, r.sw, r.sh], [0, 800, 3000, 800]);
  assert.equal(r.dw, 1600); assert.equal(r.dh, 427);
  const small = cropRect({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 800, 600);
  assert.deepEqual([small.dw, small.dh], [400, 300], 'a small photo is not enlarged');
});
