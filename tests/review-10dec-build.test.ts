// The finisher's review of 10 Dec 2026, in a built shop (each test failed first, then the fix):
//   S1  the home panel follows the Déstockage like every other price (Owner's most-seen picture showed 3,75 € for a
//       fabric charged 3,00 €): each item knows its colourway, and one rule gives a colourway's clearance price
//   S2  the Déstockage menu entry shows only for fabrics that have a card on the shop (a fabric published after the last
//       deploy has none: the entry would lead to « nothing at the moment »)
//   S3  the phone menu lists the fabrics by material right under « Tous les tissus », under a plural heading
//   S4  family pages share a fabric's picture (og:image and twitter:image), not the brand image
//   S5  the empty Déstockage page downloads no hidden card picture at high priority
//   S6  one word for the sewing idea on the product page; the Arabic list separator « ، » in the home panel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { clearanceFor, clearanceShownFor } from '../src/core/clearance.ts';
import { familyPublicSlug } from '../src/core/fabric-family.ts';
import { path } from '../src/config/routes.ts';
import { DICTS } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const OUT = '.real-test/rev10b';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none', '--mode=production'], { stdio: 'pipe' });
test.after(() => rmSync(OUT, { recursive: true, force: true }));
const html = (p: string) => readFileSync(join(OUT, p.replace(/^\//, ''), 'index.html'), 'utf8');
const cat = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8')) as { products: { id: string; real?: boolean; variants: { id: string }[] }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const real = cat.products.filter(p => p.real);

test('S1: the home panel’s items know their colourway; one rule gives a colourway’s clearance price', () => {
  const data = JSON.parse(/<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/.exec(html('/fr/'))![1]);
  assert.ok(data.items.length > 0);
  for (const x of data.items) assert.ok(cat.products.find(p => p.id === x.id)?.variants.some(v => v.id === x.vid), `${x.id}: its colourway ${x.vid}`);
  const list = [{ id: 'a', minor: 300, was: 375 }, { id: 'b', minor: 280, colours: ['b-02'] }];
  assert.deepEqual(clearanceFor(list, 'a', 'a-01'), { minor: 300, was: 375 });
  assert.deepEqual(clearanceFor(list, 'b', 'b-02'), { minor: 280 });
  assert.equal(clearanceFor(list, 'b', 'b-01'), null, 'a colour not in it keeps its price');
  assert.equal(clearanceFor(list, 'c', 'c-01'), null);
  assert.equal(clearanceFor(undefined, 'a', 'a-01'), null);
  // the panel script reads it (no second rule in the browser)
  assert.match(readFileSync('src/client/model-panel.ts', 'utf8'), /clearanceFor\(/);
});

test('S2: the Déstockage entry counts only fabrics with a card on the shop', () => {
  const li = /<li data-dst[^>]*data-dst-ids="([^"]*)"/.exec(html('/fr/'));
  assert.ok(li, 'the top menu entry carries the fabrics that have a card');
  assert.deepEqual(li![1].split(' ').sort(), real.map(p => p.id).sort());
  const baked = new Set(real.map(p => p.id));
  assert.equal(clearanceShownFor(undefined, ['published-after-deploy'], baked), false, 'no card: no entry');
  assert.equal(clearanceShownFor(undefined, [real[0].id], baked), true);
  assert.equal(clearanceShownFor('always', [], baked), true);
  assert.equal(clearanceShownFor('never', [real[0].id], baked), false);
  assert.equal(clearanceShownFor(undefined, ['x'], undefined), true, 'an older page without the list counts every fabric');
});

test('S3: the phone menu lists the fabrics by material right under « Tous les tissus », under a plural heading', () => {
  for (const l of LANGS) {
    const d = /<div class="drawer" id="drawer"[\s\S]*?<div class="drawer-prefs">/.exec(html(`/${l}/`))![0];
    const all = d.indexOf(`>${DICTS[l]['nav.all']}</a>`), fams = d.indexOf('class="tissu-fams"'), news = d.indexOf(`>${DICTS[l]['nav.new']}</a>`);
    assert.ok(all > 0 && fams > all && news > fams, `${l}: all ${all}, families ${fams}, new ${news}`);
    const head = d.slice(all, fams).match(/<p class="mega-h">([^<]+)<\/p>/g)?.at(-1) || '';
    assert.ok(head.includes(DICTS[l]['nav.families']) && DICTS[l]['nav.families'] !== DICTS[l]['nav.tissu'], `${l}: ${head}`);
  }
  assert.equal(DICTS.fr['nav.families'], 'Nos tissus');
  assert.equal(DICTS.en['nav.families'], 'Our fabrics');
});

test('S4: a family page shares a fabric’s picture, with a twitter:image too', () => {
  for (const l of LANGS) {
    const h = html(path(l, 'fabrics', familyPublicSlug('peach', l)));
    const og = /<meta property="og:image" content="([^"]+)"/.exec(h)?.[1] || '', tw = /<meta name="twitter:image" content="([^"]+)"/.exec(h)?.[1];
    assert.ok(og.includes('/media/') && !og.includes('og-default'), `${l}: ${og}`);
    assert.equal(tw, og, `${l}: twitter:image`);
  }
});

test('S5: the empty Déstockage page loads no hidden card picture at high priority', () => {
  for (const l of LANGS) {
    const h = html(path(l, 'clearance'));
    for (const a of h.match(/<article class="[^"]*" hidden[\s\S]*?<\/article>/g) || []) assert.doesNotMatch(a, /fetchpriority="high"/, `${l}: hidden card`);
  }
});

test('S6: one word for the sewing idea on the product page; « ، » between name and colour in Arabic', () => {
  let jumps = 0;
  for (const l of LANGS) for (const p of real) {
    const h = html(`/${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${p.id}`]}/`), j = /<button type="button" class="rg-jump"[^>]*>([^<]*)<\/button>/.exec(h);
    if (!j) continue;
    jumps++;
    assert.equal(j[1], DICTS[l]['card.idea'], `${l} ${p.id}`);
  }
  assert.ok(jumps > 0, 'the fixture has product pages with a sewing idea');
  assert.match(html('/ar/'), /<span class="mp-colour">، <span data-mp-colour>/);
  assert.match(html('/fr/'), /<span class="mp-colour">, <span data-mp-colour>/);
});
