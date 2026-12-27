// « Ma coupe » (round 1 of 27 Dec 2026, step 5c): the piece drawn flat to scale in the close view. One scale along and across,
// a tick at each whole metre, and past 5 m the rest said in words, never drawn too small to read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lay, MAX_FLAT_CM } from '../src/core/cut-plan.ts';

test('lay(): the drawn length over the drawn width is the cut over the width, up to 5 m', () => {
  assert.equal(MAX_FLAT_CM, 500);
  for (const w of [110, 147, 150]) for (const m of [1, 3, 5, 6, 30]) {
    const cm = m * 100, p = lay(w, cm, 320, 64), shown = Math.min(cm, 500);
    assert.ok(Math.abs(p.lengthPx / p.widthPx - shown / w) / (shown / w) < .02, `${w} cm × ${m} m keeps its shape`);
    assert.ok(p.lengthPx <= 320 + 1e-9 && p.widthPx <= 64 + 1e-9, `${w} cm × ${m} m fits its box`);
    assert.equal(p.ticks.length, Math.ceil(shown / 100) - 1, `${m} m: a tick at each whole metre inside the piece`);
    p.ticks.forEach((x, i) => assert.ok(Math.abs(x - (i + 1) * 100 * p.scale) < 1e-9));
    assert.equal(p.foldedM, Math.max(0, m - 5), `${m} m: what is not drawn is said`);
    assert.equal(p.shownCm, shown);
  }
});

test('lay(): nothing odd at the edges', () => {
  const p = lay(150, 0, 320, 64);
  assert.equal(p.lengthPx, 0); assert.deepEqual(p.ticks, []); assert.equal(p.foldedM, 0);
  assert.ok(Number.isFinite(lay(0, 300, 320, 64).scale));
});
