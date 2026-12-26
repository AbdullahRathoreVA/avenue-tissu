// Fix round 1, second pass (end test of 4 Dec 2026, OMEGA_END_TEST.md): what the live site still showed after the first
// pass and the theme stage, written before the fixes. 4 Dec 2026.
//  4  the buy bar was drawn on a desktop product page's first screen over the delivery total: `.buybar{display:flex}`
//     beat the `hidden` attribute, so hiding it did nothing;
//  5  the language suggestion sat over the home model panel's arrows (Arabic page, French browser);
//  1  the advisor's answer on a fabric page came with no card of that fabric;
//  7  Blog: the first one-tap add came at 50 to 70 % of the page and the lead picture was 226 px wide on a phone;
//  8  a Blog buy box added onto a fabric already in the basket without saying so;
//  9  « viscose », « privmat », « coton » found nothing; a word with no fabric was suggested; the results moved;
// 10  the open advisor on a short screen gave little room to its answer;
// 11  print guides repeated one caption for several colourways;
// 12  model pictures' alt texts did not name the garment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { ProductPublic } from '../src/core/types.ts';
import { search, suggest } from '../src/core/search.ts';

const css = readFileSync('src/styles/site.css', 'utf8').replace(/\r\n/g, '\n');

test('4: a hidden buy bar is not drawn (the attribute wins over the bar\'s display)', () => {
  assert.match(css, /\.buybar\[hidden\]\{display:none!important\}/);
});

test('5: the language suggestion steps aside from the model panel and the buy block like the other floating things', async () => {
  const { FLOATERS } = await import('../src/client/keep-clear.ts');
  assert.ok(FLOATERS.split(',').map(s => s.trim()).includes('.suggest-lang'));
  assert.match(css, /\.suggest-lang\.off-zone\{opacity:0!important;visibility:hidden;pointer-events:none/);
});

test('1: on a fabric page the advisor\'s cards start with that fabric, even when the answer does not name it', async () => {
  const { cardIds } = await import('../src/worker/chat.ts');
  const here = { p: { id: 'at-000001' } } as never;
  assert.deepEqual(cardIds([], here, null), ['at-000001']);
  assert.deepEqual(cardIds(['at-000002', 'at-000001'], here, null), ['at-000001', 'at-000002']);
  assert.deepEqual(cardIds(['at-000002'], null, null), ['at-000002']);
  assert.deepEqual(cardIds(['at-000002'], here, 'delivery'), [], 'a delivery or returns question gets no fabric cards');
});

// ---------- 9. search ----------
const own = (n: number, name: string) => ({
  id: `at-00000${n}`, ref: `AT-00000${n}`, real: true, status: 'published', name: { fr: name, en: name, es: name, de: name, it: name, ar: name }, material: 'peachskin', type: 'peach', collection: 'Peach',
  construction: 'woven', pattern: 'floral', motif: name.toLowerCase(), composition: [], compositionConfirmed: false, widthCm: 110, gsm: 0, stretchPct: 0, opacity: '', drape: 0, sheen: 0, minCm: 100, incCm: 100, unit: 'm', priceMinor: 375,
  uses: ['dress'], seasons: [], care: [], editorial: {}, reviewed: ['fr'], isNew: false,
  variants: [{ id: `at-00000${n}-01`, sku: `AT-00000${n}-01`, colour: 'Rouge', colourName: { fr: 'Rouge', en: 'Red' }, hex: '#9B494A', stock: 'in', maxCm: 3000, totalCm: 3000 }],
}) as unknown as ProductPublic;
const shop = [own(1, 'Fraises'), own(2, 'Roses'), own(3, 'Ondes')];

test('9: the shop\'s own material words find its fabrics; a material it does not have shows its fabrics with an honest note', () => {
  // the supplier's word for the Peach fabrics is no longer understood (release check of 11 Dec 2026: no shipped file spells it)
  // typed, it reads like any word the search has no entry for (the same as with another first letter), never as the Peach
  // fabrics (23 Dec 2026: compared with that word rather than with a fibre, so the test says nothing of what the word holds)
  for (const q of ['privmat', 'privmat', 'privmat']) {
    const r = search(shop, q);
    assert.ok(!r.parsed.concepts.some(c => c.id === 'peachskin' || c.id === 'peach'), q);
    assert.deepEqual(r.parsed.concepts.map(c => c.id), search(shop, 'x' + q.slice(1)).parsed.concepts.map(c => c.id), q);
  }
  for (const q of ['peach', 'peau de pêche']) {
    const r = search(shop, q);
    assert.equal(r.matches.length, 3, q);
    assert.deepEqual(r.relaxed, [], `${q}: nothing widened`);
  }
  for (const q of ['viscose', 'satin', 'velours']) {
    const r = search(shop, q);
    assert.equal(r.matches.length, 3, `${q}: the fabrics the shop has`);
    assert.equal(r.relaxed.length, 1, `${q}: said to be widened`);
  }
  const s = search(shop, 'robe viscose');
  assert.equal(s.matches.length, 3);
});

test('9: the suggestions never offer a word that finds no fabric', () => {
  assert.ok(!suggest(shop, 'visc', 'fr').concepts.some(c => c.id === 'viscose'));
  assert.ok(!suggest(shop, 'sati', 'fr').concepts.some(c => c.id === 'satin'));
  assert.ok(!suggest(shop, 'privm', 'fr').concepts.some(c => c.id === 'peachskin'), 'the private word is never offered');
  assert.ok(suggest(shop, 'peau de p', 'fr').concepts.some(c => c.id === 'peach'), 'the shop\'s own word is');
});

test('9: the results page names a material the shop does not have and keeps its height while it loads', () => {
  const pages = readFileSync('src/client/pages.ts', 'utf8');
  assert.match(pages, /search\.noMat/);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const d = readFileSync(`src/i18n/${l}.ts`, 'utf8');
    assert.match(d, /'search\.noMat': '[^']*\{m\}[^']*\{have\}/, l);
    assert.match(d, /'mat\.peachskin': /, l);
  }
  assert.match(css, /\[data-search-results\]\{min-height:/);
});

test('10: on a short screen the open advisor keeps its room for the conversation', () => {
  const short = css.slice(css.indexOf('@media(max-height:600px){'));
  assert.match(short, /\.cg-head p\{display:none\}/);
  assert.match(short, /\.cg:has\(\.cg-log > :nth-child\(2\)\) \.cg-chips\{display:none\}/);
});

// ---------- 7, 8, 11, 12 on a built shop ----------
const OUT = '.real-test/fix1b';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const html = walk(OUT).filter(f => f.endsWith('index.html'));
const rel = (f: string) => f.slice(OUT.length).replace(/\\/g, '/');
const articles = html.filter(f => /^\/(fr|en|es|de|it|ar)\/blog\/[^/]+\/index\.html$/.test(rel(f)));

test('7: the Blog\'s lead picture fills a phone\'s width', () => {
  const render = readFileSync('src/journal/render.ts', 'utf8');
  assert.match(render, /const LEAD_SIZES = '\(min-width: 960px\) 348px, 100vw'/);
  assert.match(render, /buyBox\(f, e, \{ quick: true \}\)/);
  const jcss = readFileSync('src/journal/journal.css', 'utf8');
  assert.match(jcss, /\.j-lead \.j-arch\{max-width:none\}/);
  assert.match(jcss, /\.j-side \.j-quick\{order:2;/);
});

// the articles with their real pictures, built from the catalogue pulled from the live database (only on the owner's machine)
const REAL = existsSync('.real/catalogue.json') ? '.real-test/fix1b-real' : '';
if (REAL) execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=.real', `--out=${REAL}`, '--sample-models=none'], { stdio: 'pipe' });
const realArticles = REAL ? walk(REAL).filter(f => /[\\/](fr|en|es|de|it|ar)[\\/]blog[\\/][^\\/]+[\\/]index\.html$/.test(f)) : [];

test('7: every Blog article offers a one-tap add right under its lead picture, before the text', { skip: REAL ? false : 'no pulled catalogue on this machine' }, () => {
  assert.ok(realArticles.length >= 80, `${realArticles.length} articles`);
  let quick = 0;
  for (const f of realArticles) {
    const h = readFileSync(f, 'utf8');
    if (!h.includes('class="j-fig j-lead')) continue;
    const lead = h.indexOf('class="j-fig j-lead'), q = h.indexOf('class="j-buys j-quick');
    assert.ok(q > lead, `${f}: quick buy card after the lead picture`);
    assert.ok(q < h.indexOf('class="prose j-body"'), `${f}: before the article's text`);
    assert.match(h.slice(q, q + 8000), /<form class="j-buy-form"[^>]* data-jbuy/, f);
    quick++;
  }
  assert.ok(quick >= 80, `${quick} articles with a quick buy card`);
});

test('8: a Blog buy box says what is already in the basket and the new total after the add', () => {
  const h = readFileSync(articles.find(f => rel(f) === '/fr/blog/quel-tissu-choisir-pour-une-robe/index.html')!, 'utf8');
  assert.match(h, /data-tpl-have="Déjà dans votre panier : \{len\}"/);
  assert.match(h, /data-tpl-total="\{len\} au total dans votre panier"/);
  assert.match(h, /<p class="j-buy-have" data-jhave hidden><\/p>/);
  const js = readFileSync('src/client/journal.ts', 'utf8');
  assert.match(js, /cart\.all\(\)/);
  assert.match(js, /tplTotal/);
});

test('11: each colourway of a print has its own caption, in every language, matching its guide', async () => {
  const { CAPTIONS } = await import('../src/journal/captions.ts');
  const { PRINTS } = await import('../src/journal/prints.ts');
  for (const d of PRINTS) {
    const cw = CAPTIONS[d.key];
    assert.ok(cw && Object.keys(cw).length >= 4, `${d.key}: captions`);
    for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) {
      const caps = Object.values(cw).map(x => x[l]);
      assert.ok(caps.every(x => x && x.length > 12), `${d.key} ${l}: every caption written`);
      assert.equal(new Set(caps).size, caps.length, `${d.key} ${l}: a caption repeats`);
    }
  }
  assert.match(readFileSync('src/journal/render.ts', 'utf8'), /captionOf\(/);
});

// the guides themselves, built from the catalogue pulled from the live database (only on the owner's machine)
test('11: in every print guide built from the live catalogue, no caption repeats', { skip: REAL ? false : 'no pulled catalogue on this machine' }, () => {
  const guides = realArticles.filter(f => readFileSync(f, 'utf8').includes('class="j-cws '));
  assert.ok(guides.length >= 54, `${guides.length} guides`);
  for (const f of guides) {
    const h = readFileSync(f, 'utf8'), at = h.indexOf('class="j-cws '), sec = h.slice(at, h.indexOf('</section>', at));
    const caps = [...sec.matchAll(/<\/a><p>([^<]+)<\/p><\/li>/g)].map(m => m[1]);
    assert.ok(caps.length >= 4, `${f}: ${caps.length} captions`);
    assert.equal(new Set(caps).size, caps.length, `${f}: a caption repeats: ${caps.join(' | ')}`);
  }
});

test('12: a model picture\'s alt text names the print, the colour and the garment it shows', () => {
  const garments: Record<string, RegExp> = { fr: /: femme portant (une robe|une jupe|une blouse|un pantalon) dans ce tissu \(idée couture\)/, en: /: woman wearing (a dress|a skirt|a blouse|trousers) in this fabric \(sewing idea\)/, it: /: donna che indossa (un abito|una gonna|una camicetta|dei pantaloni) in questo tessuto \(idea di cucito\)/ };
  for (const [l, re] of Object.entries(garments)) {
    const pdp = html.find(f => new RegExp(`^/${l}/[^/]+/[^/]+/index\\.html$`).test(rel(f)) && readFileSync(f, 'utf8').includes('data-kind="idea-model"'));
    assert.ok(pdp, `${l}: a product page`);
    const alts = [...readFileSync(pdp!, 'utf8').matchAll(/<li[^>]*data-kind="idea-model"[^>]*>[\s\S]*?alt="([^"]+)"/g)].map(m => m[1]);
    assert.ok(alts.length, `${l}: model alts`);
    for (const a of alts) assert.match(a, re, `${rel(pdp!)}: ${a}`);
  }
  // the gallery's own script, which redraws the slides for another colourway, says the same
  assert.match(readFileSync('src/client/gallery.ts', 'utf8'), /altText\(/);
});
