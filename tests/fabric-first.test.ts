// Owner's order of 10 Dec 2026 (order 1, « Fabric first, everywhere »): the fabric's own picture (« Le tissu », the
// code-made bolt) is the big or first picture wherever a fabric is shown: the home hero and its rotation, every listing
// card, the product page, the advisor and the basket, og:image, twitter:image and the structured data. The model picture
// (« Idée couture ») moves into the small round bubble where the fabric was shown (same corner, same size); a tap, a click
// or Enter on it shows the model big, and the bubble then shows the fabric to go back. A colourway without a model shows
// its fabric and no bubble. The listing switch starts on the fabric: « Le tissu », then « Porté ».
//   FF1  the gallery order (core/design.ts galleryOf): the fabric first, the model after it, whatever the stored cover
//   FF2  the listing cards and the view switch, on every listing page in six languages
//   FF3  the home hero: the fabric big and preloaded, the model in the bubble (a button with its name), no bubble without
//        a model; the client swaps and swaps back, and never leaves the model in front for the next product
//   FF4  the product page: the fabric first, the jump to the sewing idea, og:image, twitter:image and structured data
//   FF5  the basket and the checkout summary: the fabric first, then the sewing idea
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { coverOf, galleryOf } from '../src/core/design.ts';
import type { MediaItem, ProductPublic } from '../src/core/types.ts';
import { T } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const FX = '.real-test/fabric-first-fx', OUT = '.real-test/fabric-first';
// the synthetic real catalogue, with Beta's first colourway left without its model (a fabric with no sewing idea yet)
rmSync(FX, { recursive: true, force: true }); mkdirSync(FX, { recursive: true });
cpSync('tests/fixtures/real', FX, { recursive: true });
{
  const src = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8'));
  src.designs[1].colours = src.designs[1].colours.map((c: { images: unknown[] }) => ({ ...c, images: [] }));
  writeFileSync(join(FX, 'catalogue.json'), JSON.stringify(src));
}
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${FX}`, `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');
const cat = JSON.parse(read('data/catalog.json')) as { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const alpha = cat.products.find(p => p.id === 'lsv-900001')!, beta = cat.products.find(p => p.id === 'lsv-900002')!;
const v0 = (p: ProductPublic) => p.variants.find(v => v.id === p.defaultVariant) || p.variants[0];
const photo = (p: ProductPublic) => (v0(p).media || []).find(m => m.kind === 'photo')!;
const model = (p: ProductPublic) => (v0(p).media || []).find(m => m.kind === 'idea-model');
const page = (l: string, id: string) => read(`${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${id}`]}/index.html`);
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

test('FF1: the fabric comes first in a colourway’s pictures, whatever cover was stored; the model follows it', () => {
  const m = (kind: MediaItem['kind']): MediaItem => ({ src: `/${kind}.webp`, w: 10, h: 10, kind });
  const v = { media: [m('idea-model'), m('photo'), m('idea-alt')] };
  for (const cover of ['model', 'photo', undefined] as const) assert.deepEqual(galleryOf({ cover }, v).map(x => x.kind), ['photo', 'idea-model', 'idea-alt'], `cover ${cover}`);
  // a sample's drawn swatch is its fabric: it leads too
  assert.deepEqual(galleryOf({ cover: 'model' }, { media: [m('idea-model'), m('drawing')] }).map(x => x.kind), ['drawing', 'idea-model']);
  // no fabric picture: the model is all there is
  assert.deepEqual(galleryOf({ cover: 'model' }, { media: [m('idea-model')] }).map(x => x.kind), ['idea-model']);
  assert.equal(alpha.cover, 'model', 'the stored cover is untouched (no data change)');
  assert.equal(coverOf(alpha)?.kind, 'photo');
});

test('FF2: every listing card shows the fabric big and the sewing idea second; the switch starts on « Le tissu », then « Porté »', () => {
  const pages = walk(OUT).filter(f => f.endsWith('index.html')).map(f => [f, readFileSync(f, 'utf8')] as const).filter(([, h]) => h.includes('data-list="'));
  let n = 0;
  for (const l of LANGS) for (const [f, h] of pages.filter(([f]) => f.replace(/\\/g, '/').includes(`/${l}/`))) {
    const card = /<article class="card[^"]*"[^>]*data-id="lsv-900001"[\s\S]*?<\/article>/.exec(h)?.[0];
    if (!card) continue;
    n++;
    const imgs = [...card.matchAll(/<img class="([^"]+)" src="([^"]+)"/g)].map(x => [x[1], x[2]]);
    assert.deepEqual(imgs, [['cm-cover cm-photo', photo(alpha).thumb!.src], ['cm-alt', model(alpha)!.thumb!.src]], `${f}: the fabric, then the model`);
    assert.ok(card.includes(`<span class="cm-alt-mark cm-alt-idea">${T[l]('card.idea')}</span>`), `${f}: the model keeps its « ${T[l]('card.idea')} » mark`);
    assert.ok(!card.includes('<span class="idea-mark">'), `${f}: nothing marks the fabric as a sewing idea`);
    const sw = /<div class="at-view"[^>]*>([\s\S]*?)<\/div>/.exec(h)?.[1] || '';
    assert.equal(sw, `<button type="button" data-view="fabric" aria-pressed="true">${esc(T[l]('card.photo'))}</button><button type="button" data-view="worn" aria-pressed="false">${esc(T[l]('at.worn'))}</button>`, `${f}: the switch`);
  }
  assert.ok(n >= 6 * 3, `${n} listing pages checked`);
  // the switch shows the sewing ideas with .view-worn; the fabric is the default (no class)
  const css = read('css/site.css');
  assert.match(css, /\.view-worn \.cm-track:has\(\.cm-alt:not\(\.cm-photo\)\) \.cm-cover\{display:none\}/);
  assert.doesNotMatch(css, /\.view-fabric/);
  const js = readFileSync('src/client/listing.ts', 'utf8');
  assert.match(js, /classList\.toggle\('view-worn', worn\)/);
  assert.match(js, /sessionStorage\.getItem\('linore\.cardView'\) === 'worn'/);
});

test('FF3: the home hero shows the fabric big (preloaded), the model in the bubble; no bubble without a model', () => {
  for (const l of LANGS) {
    const h = read(`${l}/index.html`);
    const items = JSON.parse(/<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/.exec(h)![1].replace(/\\u003c/g, '<'));
    const a = items.items.find((x: { id: string }) => x.id === 'lsv-900001'), b = items.items.find((x: { id: string }) => x.id === 'lsv-900002');
    assert.equal(items.list[0], 'lsv-900001');
    // the big picture is the fabric, with its own sizes, and the hero preloads it (never the model)
    assert.equal(a.img.src, photo(alpha).src, `${l}: the fabric is big`);
    assert.equal(a.kind, 'photo');
    assert.equal(a.model.img.src, model(alpha)!.src, `${l}: the model is the bubble’s`);
    // the first paint comes from the fabric's small copy, preloaded (phone first paint and LCP no slower than with the
    // model: measured, see CHANGELOG); the script brings in the full picture once the page has loaded
    const pre = /<link rel="preload" as="image" href="([^"]+)" fetchpriority="high">/.exec(h)!;
    assert.equal(pre[1], photo(alpha).thumb!.src, `${l}: the fabric is preloaded`);
    assert.ok(!h.includes(`rel="preload" as="image" href="${model(alpha)!.src}"`) && !h.includes(`rel="preload" as="image" href="${model(alpha)!.thumb!.src}"`));
    const face = /<a class="mp-face f-front"[^>]*><img src="([^"]+)" data-srcset="([^"]+)"[^>]*class="mp-fab" fetchpriority="high">/.exec(h);
    assert.equal(face?.[1], photo(alpha).thumb!.src, `${l}: the front face shows the fabric`);
    assert.ok(face![2].includes(`${photo(alpha).src} ${photo(alpha).w}w`), `${l}: and its full picture after the load`);
    // the bubble: a button in the corner, the model's small copy, « Idée couture », named for screen readers (the script
    // shows it and loads its picture after the page)
    const bubble = /<button type="button" class="mp-real mp-bubble" data-mp-bubble aria-pressed="false" aria-label="([^"]+)" hidden><img data-src="([^"]+)"[^>]*><span>([^<]+)<\/span><\/button>/.exec(h);
    assert.ok(bubble, `${l}: the bubble`);
    assert.equal(bubble![2], model(alpha)!.thumb!.src);
    assert.equal(bubble![3], esc(T[l]('card.idea')));
    assert.ok(bubble![1].startsWith(esc(T[l]('mp.ideaShow', { name: '' }).trim().replace(/[:：]$/, ''))), `${l}: ${bubble![1]}`);
    assert.ok(!h.includes('data-mp-real'), `${l}: no more link to #real`);
    // Beta's colourways have no model: its fabric, no bubble
    assert.equal(b.img.src, photo(beta).src);
    assert.equal(b.model, undefined, `${l}: no model, no bubble`);
  }
  const mp = readFileSync('src/client/model-panel.ts', 'utf8');
  assert.match(mp, /bubble\.hidden = !x\.model/, 'no bubble without a model');
  assert.match(mp, /bubble\.setAttribute\('aria-pressed', String\(onModel\)\)/, 'the bubble says whether the model is shown');
  assert.match(mp, /set\('user', onModel\)/, 'the rotation rests while the model is shown');
  assert.match(mp, /onModel = false/, 'the next product starts on its fabric');
  assert.match(mp, /key === 'Escape'/, 'Escape goes back to the fabric');
  assert.match(mp, /addEventListener\('load', afterLoad, \{ once: true \}\)/, 'the full fabric picture and the bubble after the load');
  const css = read('css/site.css');
  assert.match(css, /\.mp-face img\.mp-fab\{object-fit:contain;background:#fff\}/, 'the whole bolt shows, on white');
});

test('FF4: the product page leads with the fabric; og:image, twitter:image and the structured data name the fabric first', () => {
  for (const l of LANGS) {
    const h = page(l, 'lsv-900001');
    assert.deepEqual([...h.matchAll(/<li class="rg-slide[^"]*" data-kind="([^"]+)"/g)].map(m => m[1]), ['photo', 'idea-model'], l);
    assert.ok(h.includes(`<button type="button" class="rg-jump" data-go="1" data-fabric="${esc(T[l]('pdp.gal.fabric'))}" data-style="${esc(T[l]('card.idea'))}">${esc(T[l]('card.idea'))}</button>`), `${l}: the jump leads to the sewing idea, named as everywhere else (finisher review)`);
    const og = /<meta property="og:image" content="([^"]+)"/.exec(h)?.[1] || '';
    assert.ok(og.endsWith(photo(alpha).src), `${l}: og:image ${og}`);
    const tw = /<meta name="twitter:image" content="([^"]+)"/.exec(h)?.[1];
    if (tw) assert.ok(tw.endsWith(photo(alpha).src), `${l}: twitter:image`);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(x => x['@type'] === 'ProductGroup' || x['@type'] === 'Product');
    assert.ok(ld.image[0].endsWith(photo(alpha).src), `${l}: structured data`);
    alpha.variants.forEach((v, i) => { const ph = (v.media || []).find(m => m.kind === 'photo'); if (ph && ld.hasVariant?.[i]) assert.ok(ld.hasVariant[i].image[0].endsWith(ph.src), `${l}: colourway ${i + 1}`); });
    // the note under the gallery speaks of the fabric shown first
    assert.ok(h.includes(`data-rg-note>${esc(T[l]('pdp.photoNote'))}</p>`), `${l}: the note is the fabric’s`);
  }
  // the sample pages too: their drawn fabric leads
  const s = cat.products.find(p => p.sample && (v0(p).media || []).some(m => m.kind === 'idea-model'));
  if (s) assert.deepEqual([...page('fr', s.id).matchAll(/data-kind="([^"]+)"/g)].map(m => m[1])[0], (v0(s).media || []).some(m => m.kind === 'photo') ? 'photo' : 'drawing');
});

test('FF5: the basket line and the checkout summary show the fabric first, then the sewing idea', () => {
  const src = readFileSync('src/client/pages.ts', 'utf8');
  const line = /const pics = `<a class="at-line-pics"[^\n]*/.exec(src)![0];
  assert.ok(line.indexOf('lp-fabric') > 0 && line.indexOf('lp-fabric') < line.indexOf('lp-model'), 'the fabric first in the basket');
  // the advisor’s cards and the search suggestions show the fabric
  assert.match(readFileSync('src/client/concierge-ui.ts', 'utf8'), /lineThumb\(v\)/);
  const media = readFileSync('src/views/media.ts', 'utf8');
  assert.match(media, /export function coverThumb[\s\S]*?galleryOf\(p, v\)\[0\]/);
});
