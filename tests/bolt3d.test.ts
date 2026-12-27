// The 3D bolt on the product page (final test, 22 Dec 2026, owner's point 2): what it shows and what it may cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slidesHtml } from '../src/views/media.ts';
import { boltLook } from '../src/views/site.ts';
import { BOLT_PX_PER_CM } from '../src/client/bolt3d.ts';
import { tierOf } from '../src/client/tier.ts';
import { TILE_PX_PER_CM } from '../src/core/tryon.ts';

const L = { idea: 'Idée couture', photo: 'Le tissu', drawing: 'Dessin' };
const pic = (src: string) => ({ src, w: 1200, h: 1200 });

test('the fabric slide names the colour\'s own tile, and only that slide', () => {
  const v = { id: 'v1', colour: 'rouge', hex: '#900', media: [
    { kind: 'photo', ...pic('/m/a.webp'), tile: { src: '/m/a-tile.jpg', w: 640, h: 512 } },
    { kind: 'idea-model', ...pic('/m/a-model.webp'), garment: 'skirt' }] };
  const html = slidesHtml({ cover: 'photo' }, v as never, () => 'alt', L);
  assert.match(html, /<li class="rg-slide rg-photo" data-kind="photo"[^>]* data-tile="\/m\/a-tile\.jpg" data-tw="640" data-th="512">/);
  assert.equal((html.match(/data-tile=/g) || []).length, 1, 'the sewing idea stays a picture');
  const plain = slidesHtml({ cover: 'photo' }, { ...v, media: [{ kind: 'photo', ...pic('/m/b.webp') }] } as never, () => 'alt', L);
  assert.doesNotMatch(plain, /data-tile/, 'no tile, no 3D: the picture as before');
});

test('the tile is laid at its true size, and the cloth catches the light as its family does', () => {
  assert.equal(BOLT_PX_PER_CM, TILE_PX_PER_CM);
  assert.equal(boltLook({ family: 'velvet', material: 'velvet' }), 'velvet');
  assert.equal(boltLook({ family: 'satin', material: 'satin' }), 'satin');
  assert.equal(boltLook({ material: 'viscose' }), 'matte');
});

test('budget: nothing for Save-Data, one bolt at a time, paused off screen, lighter under load, still for reduced motion', () => {
  assert.equal(tierOf({ saveData: true }), 'still'); assert.equal(tierOf({}), 'gl');       // the rulebook of every 3D surface (tests/tier.test.ts)
  const js = readFileSync('src/client/bolt3d.ts', 'utf8'), gal = readFileSync('src/client/gallery.ts', 'utf8');
  assert.doesNotMatch(js, /^import /m, 'no library, no other module');
  assert.match(js, /IntersectionObserver/); assert.match(js, /visibilitychange/);
  assert.match(js, /Math\.min\(devicePixelRatio \|\| 1, 2\)/, 'never more than 2x');
  assert.match(js, /dpr = Math\.max\(1\.25, dpr - \.25\)/, 'steps down under load, never below 1.25');
  assert.match(js, /prefers-reduced-motion: reduce/); assert.match(js, /chain = quick;\s*\n\s*if \(reduce\) return;\s*\n\s*if \(quick\) raf = requestAnimationFrame\(frame\);/, 'one still frame for reduced motion (no next frame, no resting timer)');
  assert.match(js, /places\.set\(n, g\.getUniformLocation\(pr, n\)\)/, 'uniform places asked once, not per frame');
  assert.match(js, /new ResizeObserver\(/, 'the box is read when it changes');
  assert.match(js, /const onScroll = \(\) => \{ holdUntil = performance\.now\(\) \+ 150; if \(drag\) return; if \(raf\) \{ cancelAnimationFrame\(raf\); raf = 0; \}/, 'the bolt holds still while the page scrolls: no frame at all (a drag keeps its frames)');
  assert.match(js, /webglcontextlost/); assert.match(js, /touchAction = 'pan-y'/, 'the page still scrolls under a finger');
  assert.match(gal, /await import\('\.\/bolt3d\.ts'\)/, 'loaded only when a fabric slide is shown');
  assert.match(gal, /unbolt\(\);\s*\n\s*const cv = document\.createElement\('canvas'\)/, 'the bolt before is stopped first');
  assert.match(gal, /if \(!bolt\) \{ unbolt\(\); boltFor = li; demote\('nogl'\); return; \}/, 'no WebGL: the picture stays, for the rest of the visit');
  const css = readFileSync('src/styles/site.css', 'utf8');
  assert.match(css, /\.rg-slide\.has-3d img\{opacity:0\}/, 'the picture gives way only once the first frame is drawn');
});

test('the hint is written in the six languages', async () => {
  for (const l of ['fr', 'en', 'de', 'es', 'it', 'ar']) { const m = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>; assert.ok(m['pdp.bolt3d']?.length > 8, l); }
});
