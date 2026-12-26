// Fix round 6 (5 Dec 2026, checkers' problem 9): the Tissus drop-down and the phone menu's « Tissu » list were baked at
// each deploy and nothing in the browser updated them, while the cards follow the live catalogue (client/live-catalogue.ts).
// They now follow the same live data as the cards, the first time a menu opens. Since Owner's order of 10 Dec 2026 the
// menus list each family once with 2 or 3 small pictures of its fabrics (tests/menu-fabric-only.test.ts M2), so:
//   L1  the plan (core/menu-live.ts famPicsPlan): a withdrawn fabric's picture leaves its family, the family fills up again
//       to three from its other live fabrics in number order, a fabric moved to another family moves; a family left
//       without fabrics hides; a family the menus do not list yet waits for the next deploy
//   L2  the baked entries carry what the overlay reads (the family on its entry, the fabric on each picture); a picture the
//       overlay adds is the build's own markup (views/site.ts tissuPic)
//   L3  the wiring: both menus, on first opening, from the live catalogue only when it is newer than this build; and the
//       listing cards take a new name too, so cards and menus keep matching
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { famPicsPlan, type MenuItem } from '../src/core/menu-live.ts';
import { tissuPic } from '../src/views/site.ts';
import { path } from '../src/config/routes.ts';
import type { ProductPublic } from '../src/core/types.ts';

const I = (id: string, n: number | null, name = id, fam = 'peach'): MenuItem => ({ id, fam, n, name });

test('L1: the plan: a withdrawn fabric leaves its family’s pictures, the family fills up to three by number, an empty one hides', () => {
  const baked = [{ fam: 'peach', ids: ['at-000001', 'at-000002', 'at-000004'] }];
  const now = [I('at-000001', 1), I('at-000002', 2), I('at-000004', 4), I('at-000009', 9)];
  // nothing withdrawn: nothing to do (three pictures already, a fourth fabric does not change them)
  assert.deepEqual(famPicsPlan(baked, now), []);
  // N° 2 withdrawn, N° 3 published: the family keeps its order and fills up with the lowest number it does not show
  assert.deepEqual(famPicsPlan(baked, [I('at-000001', 1), I('at-000004', 4), I('at-000009', 9), I('at-000003', 3), I('design-ab12cd34', null)]), [{ fam: 'peach', ids: ['at-000001', 'at-000004', 'at-000003'] }]);
  // a family with room takes a new fabric at once
  assert.deepEqual(famPicsPlan([{ fam: 'peach', ids: ['at-000001'] }], [I('at-000001', 1), I('at-000007', 7)]), [{ fam: 'peach', ids: ['at-000001', 'at-000007'] }]);
  // a fabric moved to another family the menus list: it leaves one and joins the other
  assert.deepEqual(famPicsPlan([...baked, { fam: 'lin', ids: ['at-000007'] }], [I('at-000001', 1), I('at-000002', 2, 'Ondes', 'lin'), I('at-000004', 4), I('at-000007', 7, 'Lin', 'lin')]),
    [{ fam: 'peach', ids: ['at-000001', 'at-000004'] }, { fam: 'lin', ids: ['at-000007', 'at-000002'] }]);
  // a family the menus do not list yet waits for the next deploy (its fabrics are in All fabrics at once)
  assert.deepEqual(famPicsPlan(baked, [...now, I('at-000010', 10, 'Viscose', 'viscose')]), []);
  // every fabric withdrawn: the family has no picture left and hides (client/live-catalogue.ts)
  assert.deepEqual(famPicsPlan(baked, []), [{ fam: 'peach', ids: [] }]);
});

const OUT = '.real-test/menulive';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const cat = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8')) as { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> };

test('L2: the baked entries carry the family and each picture’s fabric; a picture the overlay adds is the build’s own markup', () => {
  const real = cat.products.filter(p => p.real);
  assert.ok(real.length >= 2);
  for (const l of ['fr', 'ar'] as const) {
    const h = readFileSync(join(OUT, l, 'index.html'), 'utf8');
    const blocks = h.split('<div class="tissu" data-tissu>').slice(1);
    assert.equal(blocks.length, 2, `${l}: the drop-down and the phone menu`);
    for (const b of blocks) {
      assert.match(b, /<li class="tissu-fam" data-fam="peach">/, `${l}: the family entry says its family`);
      for (const p of real.slice(0, 3)) assert.ok(b.includes(tissuPic(p)), `${l}: ${p.id}’s picture is tissuPic’s markup`);
      assert.match(tissuPic(real[0]), new RegExp(`^<span class="tissu-pic" data-id="${real[0].id}"><img `), 'the picture says its fabric');
    }
  }
  // a sample fabric (not in the live catalogue) never carries an id the overlay would remove
  assert.doesNotMatch(tissuPic({ ...cat.products[0], real: false, sample: true } as ProductPublic), /data-id/);
});

test('L3: both menus follow the live catalogue the first time one opens; a card keeps its baked name', () => {
  const lc = readFileSync('src/client/live-catalogue.ts', 'utf8').replace(/\r\n/g, '\n');
  assert.match(lc, /export async function overlayMenus\(/);
  assert.match(lc, /const live = await newerLive\(\);\n\s+if \(!live\) return false;[\s\S]*famPicsPlan\(/, 'only when the live catalogue is newer than this build');
  assert.match(lc, /\.tissu-pic\[data-id\]/);
  assert.match(lc, /tissuPic\(/, 'a new picture is the build’s own markup');
  assert.match(lc, /\.hidden = !(?:x|a)\.ids\.length/, 'a family left without fabrics hides');
  // fixer round, 10 Dec 2026: a baked fabric's card keeps its baked name until the next deploy, like its page, the basket and the bill
  assert.doesNotMatch(lc, /\.card-title a/, 'a renamed fabric’s card keeps the name its page shows');
  const site = readFileSync('src/client/site.ts', 'utf8');
  assert.match(site, /const liveMenus = \(\) => \{ if \(menusLive\) return; menusLive = true; leadMenus\(\); void import\('\.\/live-catalogue\.ts'\)\.then\(m => m\.overlayMenus\(\)\)/);
  assert.match(site, /const show = \(on: boolean\) => \{ if \(on\) liveMenus\(\);/, 'the drop-down');
  assert.match(site, /const set = \(on: boolean\) => \{ if \(on\) liveMenus\(\);/, 'the phone menu');
  assert.equal(path('fr', 'fabric'), '/fr/tissu/', 'a new fabric opens in the product shell, like its card');
});
