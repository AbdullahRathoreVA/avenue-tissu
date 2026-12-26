// Owner's order 3 of 10 Dec 2026, the « Déstockage », in a built shop (written before the build code):
//   DB1  empty and automatic (today): no visible menu entry, the page is a short honest page with noindex, no sitemap entry
//   DB2  fabrics in it: the entry in the top menu right after « Tissus » and in the phone menu right after « Tous les tissus »,
//        the page lists their cards at the clearance price, indexable and in the sitemap; the product page, the catalogue,
//        the structured data and the shop state carry the clearance price; a colour in it alone keeps the others' price
//   DB3  the owner's switch: never shown hides the entry and the page from search engines; always shown shows the entry
//   DB4  the six names in the menus and on the pages, and no regulated word (soldes, liquidation, rebajas…) on any built page
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLEARANCE_NAMES } from '../src/core/clearance.ts';
import { regulatedWord } from '../src/core/pricing.ts';
import { path, seg } from '../src/config/routes.ts';
import type { Lang } from '../src/core/types.ts';
import { DICTS } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const FIX = 'tests/fixtures/real', ROOT = '.real-test/dst';
const fixture = JSON.parse(readFileSync(join(FIX, 'catalogue.json'), 'utf8'));
/** A build of the fixture shop with these Déstockage facts (as scripts/pull-real.ts bakes them), in production mode. */
function build(name: string, o: { clearance?: unknown[]; menu?: 'always' | 'never' }): string {
  const real = join(ROOT, `${name}-real`), out = join(ROOT, name);
  rmSync(real, { recursive: true, force: true });
  cpSync(FIX, real, { recursive: true });
  const settings = { ...fixture.settings, ...(o.menu ? { clearanceMenu: o.menu } : {}) };
  writeFileSync(join(real, 'catalogue.json'), JSON.stringify({ ...fixture, settings, ...(o.clearance ? { clearance: o.clearance } : {}) }));
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none', '--mode=production'], { stdio: 'pipe' });
  return out;
}
const html = (out: string, p: string) => readFileSync(join(out, p.replace(/^\//, ''), 'index.html'), 'utf8');
const navOf = (h: string) => /<nav class="nav wrap"[\s\S]*?<\/nav>/.exec(h)?.[0] || '';
// the top menu's entry also lists the fabrics that have a card (finisher review of 10 Dec 2026: data-dst-ids)
const dstLi = (h: string) => /<li data-dst( hidden)?(?: data-dst-ids="[^"]*")?><a class="dst-link" href="([^"]+)">([^<]*)<\/a><\/li>/.exec(h);
const sitemap = (out: string, l: Lang) => readFileSync(join(out, `sitemap-${l}.xml`), 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const text = (h: string) => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');

const empty = build('empty', {});
const full = build('full', { clearance: [{ id: 'lsv-900001', minor: 300 }, { id: 'lsv-900002', minor: 470, colours: ['lsv-900002-02'] }] });
// finisher review of 10 Dec 2026: a crossed-out price allowed on the day of the pull (`was`) is never baked into the static
// pages, which would keep it past its 30 days until the next deploy; the browser adds it from the live shop state
const struck = build('struck', { clearance: [{ id: 'lsv-900001', minor: 300, was: 999 }] });
const never = build('never', { clearance: [{ id: 'lsv-900001', minor: 300 }], menu: 'never' });
const always = build('always', { menu: 'always' });

test('DB1: empty and automatic: no visible entry, a short honest page with noindex, no sitemap entry', () => {
  for (const l of LANGS) {
    const home = html(empty, path(l)), li = dstLi(navOf(home));
    assert.ok(li, `${l}: the entry is baked (shown live when a fabric goes in)`);
    assert.equal(li![1], ' hidden', `${l}: hidden while empty`);
    const pg = html(empty, path(l, 'clearance'));
    assert.match(pg, /<meta name="robots" content="noindex, nofollow">/, `${l}: noindex`);
    assert.match(pg, /data-dst-empty>/, `${l}: the honest « nothing at the moment » line shows`);
    assert.doesNotMatch(pg, /<article class="card[^"]*"(?![^>]*\shidden)[^>]*data-id=/, `${l}: no card shown`);
    assert.ok(!sitemap(empty, l).includes(path(l, 'clearance')), `${l}: not in the sitemap`);
  }
  const st = JSON.parse(readFileSync(join(empty, 'data/shop-state.json'), 'utf8'));
  assert.equal(st.clearance, undefined);
});

test('DB2: fabrics in it: the entry after « Tissus », the page with their cards, the clearance price everywhere', () => {
  for (const l of LANGS) {
    const home = html(full, path(l)), nav = navOf(home), li = dstLi(nav);
    assert.ok(li && !li[1], `${l}: shown`);
    assert.equal(li![2], path(l, 'clearance'));
    // right after « Tissus » in the top menu: the next top-level entry after the fabrics menu
    const afterFabrics = nav.slice(nav.indexOf('aria-controls="mega-fabrics"'));
    const tops = [...afterFabrics.matchAll(/\n<li[ >][^\n]*/g)].map(m => m[0]);
    assert.match(tops[0] || '', /data-dst/, `${l}: the first entry after Tissus`);
    // and right after « Tous les tissus » in the phone menu
    const drawer = /<div class="drawer" id="drawer"[\s\S]*?<\/ul>/.exec(home)![0];
    assert.match(drawer, new RegExp(`<li><a href="${path(l, 'fabrics')}">[^<]*</a></li><li data-dst><a`), `${l}: phone menu`);
    const pg = html(full, path(l, 'clearance'));
    assert.match(pg, /<meta name="robots" content="index, follow/, `${l}: indexable`);
    assert.ok(sitemap(full, l).includes(path(l, 'clearance')), `${l}: in the sitemap`);
    const shown = [...pg.matchAll(/<article class="card[^"]*"([^>]*)>/g)].filter(m => !/\shidden/.test(m[1]) && /data-id="/.test(m[1])).map(m => /data-id="([^"]+)"/.exec(m[1])![1]);
    assert.deepEqual(shown.sort(), ['lsv-900001', 'lsv-900002'], `${l}: the two fabrics in it`);
    assert.match(pg, /data-dst-empty hidden/, `${l}: no « nothing » line`);
    assert.match(pg, /"@type":"ItemList","numberOfItems":2/, `${l}: its list in the structured data`);
  }
  const cat = JSON.parse(readFileSync(join(full, 'data/catalog.json'), 'utf8'));
  const a = cat.products.find((p: { id: string }) => p.id === 'lsv-900001'), b = cat.products.find((p: { id: string }) => p.id === 'lsv-900002');
  // the whole fabric: 3,00 € instead of 3,75 €, no crossed-out price (the bake gave no earlier price: no 30 days)
  assert.equal(a.priceMinor, 300); assert.equal(a.compareAtMinor, undefined); assert.equal(a.clearance.regular, 375);
  // one colour alone: that colour at 4,70 €, the fabric and its other colour at 5,63 €
  assert.equal(b.priceMinor, 563); assert.equal(b.variants.find((v: { id: string }) => v.id === 'lsv-900002-02').priceMinor, 470);
  assert.equal(b.variants.find((v: { id: string }) => v.id === 'lsv-900002-01').priceMinor, undefined);
  // the product pages: the price, the label, the structured data's price
  const slug = cat.paths['fr:lsv-900001'], pdp = html(full, `/fr/${cat.fabricSeg.fr}/${slug}/`);
  assert.match(pdp, /<p class="buy-price"><bdi><span class="price" data-eur="300"/);
  assert.match(pdp, /<p class="buy-dst"><span class="badge badge-dst">Déstockage<\/span>/);
  assert.doesNotMatch(pdp, /<s class="was">/, 'no crossed-out price without the 30 days');
  assert.match(pdp, /"price":"3\.00"/);
  assert.doesNotMatch(pdp, /"price":"3\.75"/);
  const st = JSON.parse(readFileSync(join(full, 'data/shop-state.json'), 'utf8'));
  assert.deepEqual(st.clearance, [{ id: 'lsv-900001', minor: 300 }, { id: 'lsv-900002', minor: 470, colours: ['lsv-900002-02'] }]);
});

test('DB3: the owner’s switch: never shown, always shown', () => {
  for (const l of LANGS) {
    const li = dstLi(navOf(html(never, path(l))));
    assert.equal(li?.[1], ' hidden', `${l}: never shown`);
    assert.match(html(never, path(l, 'clearance')), /noindex/, `${l}: hidden from search engines too`);
    assert.ok(!sitemap(never, l).includes(path(l, 'clearance')));
    assert.ok(!dstLi(navOf(html(always, path(l))))?.[1], `${l}: always shown, even empty`);
    assert.match(html(always, path(l, 'clearance')), /noindex/, `${l}: an empty page stays out of search engines`);
    assert.ok(!sitemap(always, l).includes(path(l, 'clearance')));
  }
  // the fabric is still in Déstockage when its menu entry is hidden: its price stays
  const cat = JSON.parse(readFileSync(join(never, 'data/catalog.json'), 'utf8'));
  assert.equal(cat.products.find((p: { id: string }) => p.id === 'lsv-900001').priceMinor, 300);
});

test('DB5: the static files never outlive the Déstockage: no baked crossed-out price, llms.txt keeps the regular price', () => {
  const cat = JSON.parse(readFileSync(join(struck, 'data/catalog.json'), 'utf8'));
  const a = cat.products.find((p: { id: string }) => p.id === 'lsv-900001');
  assert.equal(a.priceMinor, 300, 'the clearance price is baked');
  assert.equal(a.compareAtMinor, undefined, 'no crossed-out price in the catalogue');
  for (const l of LANGS) assert.ok(!html(struck, `/${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:lsv-900001`]}/`).includes('9,99') && !html(struck, `/${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:lsv-900001`]}/`).includes('9.99'), `${l}: no crossed-out price on the page`);
  // llms.txt lists the regular price; the Worker writes today's clearance price over it (src/worker/llms.ts)
  const line = readFileSync(join(struck, 'llms.txt'), 'utf8').split('\n').find(x => x.includes(`/${cat.paths['en:lsv-900001']}/`)) || '';
  assert.ok(line.includes(`${(a.clearance.regular / 100).toFixed(2)} EUR per metre`), line);
});

test('DB4: the six names; no regulated word on any built page', () => {
  for (const l of LANGS) {
    assert.equal(dstLi(navOf(html(full, path(l))))![3], CLEARANCE_NAMES[l].replace(/'/g, '&#39;'), `${l}: menu name`);
    assert.match(html(full, path(l, 'clearance')), new RegExp(`<h1>${CLEARANCE_NAMES[l]}</h1>`), `${l}: page title`);
    assert.equal(regulatedWord(seg('clearance', l)), null);
  }
  // the season lines of the two legal sales periods (« Soldes d’hiver », « Rebajas de invierno »…, config/events.ts 'sales' and
  // 'summersales') are the shop's existing lawful messages, shown only on the dates of those periods: set aside, everything
  // else is scanned
  const lawful = Object.values(DICTS).flatMap(d => Object.entries(d).filter(([k]) => /^(tick|ev)\.(summer)?sales(\.|$)/.test(k)).map(([, v]) => String(v).replace(/\{[a-z]+\}/g, '')))
    .sort((a, b) => b.length - a.length);
  assert.ok(lawful.length >= 12);
  const scan = (s: string) => lawful.reduce((x, v) => x.split(v.replace(/'/g, '’')).join(' ').split(v).join(' '), s);
  // every public file a shopper, a crawler or an assistant reads: the pages with their structured data and inline state
  // (finisher review of 10 Dec 2026: the visible text alone let the Arabic name through), the data files and llms.txt
  let pages = 0, files = 0;
  for (const out of [empty, full, struck, never, always]) for (const f of walk(out).filter(x => /\.(html|json|txt)$/.test(x) && !/[\\/]admin[\\/]/.test(x))) {
    const raw = readFileSync(f, 'utf8').replace(/&#39;/g, "'").replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const m = regulatedWord(scan(f.endsWith('.html') ? raw.replace(/<[^>]+>/g, ' ') : raw));
    assert.equal(m, null, `${f}: « ${m?.word} »`);
    if (f.endsWith('.html')) pages++; else files++;
  }
  assert.ok(pages > 400 && files > 8, `${pages} pages, ${files} data files`);
  assert.ok(existsSync(join(full, 'fr', 'destockage', 'index.html')));
});

test.after(() => rmSync(ROOT, { recursive: true, force: true }));
