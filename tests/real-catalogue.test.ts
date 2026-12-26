// The shop built from the SYNTHETIC real catalogue (tests/fixtures/real: two published designs, nothing private, made by
// tests/fixtures/real/make.ts) next to the sample fabrics: real fabrics first, cards and pages that lead with the
// colourway's model (marked "Idée couture") with the real photo second, the unstitched-fabric notice in six languages, the
// owner's facts only, structured data, sitemap, baked media, the advisor, and the samples switch (samplesOnShop off).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { familyLead, leadFirst } from '../src/core/fabric-family.ts';
import { parisDay } from '../src/core/pricing.ts';
// the in-season family of today (release 10 Dec 2026): velours in winter and at Christmas, nothing by default otherwise
const LEAD = (season = 'auto') => { const l = familyLead(parisDay(), undefined, season === 'christmas' ? 'christmas' : null); return l.length ? { lead: l } : {}; };
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ProductPublic } from '../src/core/types.ts';
import { T } from '../src/data/load.ts';
import { search } from '../src/core/search.ts';
import { check, system } from '../src/worker/chat.ts';
import { flagged, starredFirst } from '../src/views/site.ts';
import { parseShopSettings } from '../src/core/shop-settings.ts';
import { withLive, type LiveCatalogue } from '../src/core/design.ts';

const ON = '.real-test/site', OFF = '.real-test/nosamples';
const build = (out: string, ...extra: string[]) => execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${out}`, '--sample-models=none', ...extra], { stdio: 'pipe' });
build(ON); build(OFF, '--samples=off');
const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');
type Cat = { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string>; samplesOnShop: boolean };
const cat = (dir: string) => JSON.parse(read(dir, 'data/catalog.json')) as Cat;
const page = (dir: string, l: string, id: string) => { const c = cat(dir); return `${l}/${c.fabricSeg[l]}/${c.paths[`${l}:${id}`]}/index.html`; };
const cards = (html: string) => [...html.matchAll(/<article class="card[^"]*"[^>]*data-id="([^"]+)"[\s\S]*?<\/article>/g)].map(m => ({ id: m[1], html: m[0] }));
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;

test('real fabrics come first in every listing, the samples follow with a Sample badge', () => {
  const list = cards(read(ON, 'fr/tissus/index.html'));
  assert.deepEqual(list.slice(0, 2).map(c => c.id), ['lsv-900001', 'lsv-900002']);
  assert.ok(list.length > 25);
  assert.ok(list.slice(0, 2).every(c => !c.html.includes('badge-sample')));
  assert.ok(list.slice(2).every(c => c.html.includes('<span class="badge badge-sample"') && c.html.includes('>Exemple</span>') && c.html.includes('data-sample="1"')));
  assert.deepEqual(cat(ON).products.slice(0, 2).map(p => p.id), ['lsv-900001', 'lsv-900002']);
  // a listing by use or by pattern puts them first too
  const dress = cards(read(ON, `fr/projets/${readdirSync(join(ON, 'fr/projets')).find(d => /robe/.test(d))}/index.html`));
  assert.deepEqual(dress.slice(0, 2).map(c => c.id), ['lsv-900001', 'lsv-900002']);
});

// Owner's order of 10 Dec 2026 (« fabric first, everywhere »): every card leads with the fabric, its sewing idea second
// (tests/fabric-first.test.ts); the stored cover ('model' for Alpha, 'photo' for Beta) no longer changes the order.
test('cards lead with the fabric (whole, on white) and keep the sewing idea second, marked "Idée couture", sized and lazy', () => {
  const [alpha, beta, third] = cards(read(ON, 'fr/tissus/index.html'));
  const imgs = (h: string) => [...h.matchAll(/<img class="([^"]+)" src="([^"]+)"( srcset="[^"]+" sizes="[^"]+")? alt="" width="(\d+)" height="(\d+)" ([^>]*)>/g)].map(m => ({ cls: m[1], src: m[2], srcset: !!m[3], w: +m[4], h: +m[5], rest: m[6] }));
  for (const c of [alpha, beta]) {
    const a = imgs(c.html);
    assert.equal(a.length, 2);
    assert.match(a[0].cls, /cm-cover cm-photo/);
    assert.match(a[0].src, /^\/media\/[0-9a-f-]{36}-thumb\.png$/, 'the fabric thumbnail');
    assert.ok(a[0].srcset && a[0].w > 0 && a[0].h > 0);
    assert.equal(a[1].cls, 'cm-alt');
    assert.ok(c.html.includes('<span class="cm-alt-mark cm-alt-idea">Idée couture</span>'), 'the sewing idea keeps its mark');
    assert.doesNotMatch(c.html, /<span class="idea-mark">/);
  }
  // the first cards of a listing load at once, the others lazily
  assert.match(imgs(alpha.html)[0].rest, /fetchpriority="high"/);
  assert.match(imgs(third.html)[0]?.rest || 'loading="lazy"', /loading="lazy"/);
});

test('the product page: the fabric first then the sewing idea (Owner, 10 Dec 2026), the notice near the price in six languages, owner’s facts only', () => {
  for (const l of LANGS) {
    const h = read(ON, page(ON, l, 'lsv-900001'));
    const slides = [...h.matchAll(/<li class="rg-slide[^"]*" data-kind="([^"]+)"[^>]*>/g)].map(m => m[1]);
    assert.deepEqual(slides, ['photo', 'idea-model'], l);
    const notice = /<p class="cut-notice" data-cut-notice>[\s\S]*?<span>([^<]+)<\/span><\/p>/.exec(h)?.[1] || '';
    const expect = T[l]('pdp.cutNotice', { min: 'X', inc: 'Y' }).split('X')[0].replace(/'/g, '&#39;');
    assert.ok(notice.startsWith(expect), `${l}: ${notice}`);
    assert.ok(h.indexOf('class="buy-price"') < h.indexOf('data-cut-notice') && h.indexOf('data-cut-notice') < h.indexOf('data-buy'), `${l}: notice right under the price`);
    assert.match(h, new RegExp(`<span class="idea-mark">${T[l]('card.idea')}</span>`), l);
    assert.match(h, l === 'ar' ? /<html lang="ar" dir="rtl"/ : /dir="ltr"/);
  }
  const fr = read(ON, page(ON, 'fr', 'lsv-900001'));
  // a fact, or nothing (Atelier): the material as the owners stated it, no placeholder row for percentages they have not confirmed
  assert.doesNotMatch(fr, /Pourcentages des fibres en cours de vérification/);
  // the facts and the buying area of a real fabric (the related strip below may show samples with their own facts)
  const own = fr.slice(fr.indexOf('<section class="buy">'), fr.indexOf('<section class="about">'));
  assert.ok(own.length > 500);
  assert.doesNotMatch(own, /\d\s?%|g\/m²|Entretien|Origine|Grammage|Extensible/);
  // « Privmat » is never public (owner's rule, 5 Dec 2026): no material row; the family names the fabric, and the
  // description says the composition is being confirmed (tests/private-material.test.ts)
  assert.doesNotMatch(fr, /<th scope="row">Matière<\/th>/);
  assert.match(fr, /<p class="about-made" data-made-of>Composition : en cours de confirmation auprès du fournisseur<\/p>/);
  assert.match(fr, /<th scope="row">Largeur<\/th><td>110 cm<\/td>/);
});

test('the product picture is big and nothing sits on it: one 4:5 frame, buttons in the bar under it, a full-screen viewer', () => {
  for (const l of LANGS) {
    const h = read(ON, page(ON, l, 'lsv-900001'));
    // one 4:5 frame for every picture, set in the stylesheet, never a shape per picture (owner, 12 Dec 2026)
    const stage = /<div class="rg-stage">()([\s\S]*?)<\/div>\n<div class="rg-bar">([\s\S]*?)<\/div><\/div>/.exec(h);
    assert.ok(stage, `${l}: stage then bar`);
    // on the picture: the slides, their small label and the arrows only
    assert.doesNotMatch(stage![2], /rg-jump|rg-zoom|tryon-open|data-3d-link/, l);
    assert.match(stage![3], /class="rg-jump"/, `${l}: fabric / inspiration button under the picture`);
    assert.match(stage![3], new RegExp(`class="rg-zoom" data-rg-zoom aria-haspopup="dialog"[^>]*><svg[^]*?</svg><span>${T[l]('pdp.zoom')}</span>`), `${l}: full-screen button`);
    // each slide carries its frame shape and the copy the viewer opens
    let seen = 0;
    for (const m of h.matchAll(/<li class="rg-slide[^"]*" data-kind="[^"]+" data-ar="([\d.]+)"><img src="([^"]+)"[^>]*data-full="([^"]+)" data-fw="(\d+)" data-fh="(\d+)"/g)) {
      assert.ok(Number(m[1]) >= 0.75 && Number(m[1]) <= 4 / 3, `${l}: slide frame ${m[1]}`);
      assert.equal(m[3], m[2], `${l}: without a zoom copy the viewer opens the page picture`);
      seen++;
    }
    assert.equal(seen, 2, `${l}: both slides carry their frame and viewer copy`);
    assert.match(h, new RegExp(`<span class="real-mark">${T[l]('card.photo')}</span>`), `${l}: the fabric picture is named`);
  }
  assert.equal(T.fr('card.photo'), 'Le tissu'); assert.equal(T.en('card.photo'), 'The fabric');
});
test('frame shapes and the viewer copy: a model 4:5 and a product photo 1:1 show whole, a roll strip fills its frame', async () => {
  const { frameRatio, fullOf, dotsHtml } = await import('../src/views/media.ts');
  assert.equal(frameRatio({ w: 768, h: 960 }), 0.8);
  assert.equal(frameRatio({ w: 1200, h: 1200 }), 1);
  assert.equal(frameRatio({ w: 106, h: 540 }), 0.75);
  assert.equal(frameRatio({ w: 720, h: 206 }), 1.333);
  const m = { src: '/media/a.webp', w: 1200, h: 1200, kind: 'photo' as const };
  assert.deepEqual(fullOf(m), { src: '/media/a.webp', w: 1200, h: 1200 });
  assert.deepEqual(fullOf({ ...m, zoom: { src: '/media/a-zoom.webp', w: 2000, h: 2000 } }), { src: '/media/a-zoom.webp', w: 2000, h: 2000 });
  const v = { media: [m, { ...m, kind: 'idea-model' as const }] } as never;
  assert.equal(dotsHtml({ cover: 'model' }, v), '<i class="on"></i><i></i>');
  assert.equal(dotsHtml({ cover: 'model' }, { media: [m] } as never), '');
});
test('product data for real fabrics: model and real photo, EUR offers, each colour’s price and availability', () => {
  const h = read(ON, page(ON, 'en', 'lsv-900002'));
  const pg = ld(h).find(j => j['@type'] === 'ProductGroup');
  assert.ok(pg);
  assert.equal(pg.productGroupID, 'AT-900002', 'the item number as the shop shows it (contract C7)');
  for (const v of pg.hasVariant) {
    assert.equal(v.offers.priceCurrency, 'EUR');
    assert.ok(v.image.every((u: string) => /^https:\/\/[^/]+\/media\/[0-9a-f-]{36}\.png$/.test(u)), v.image.join(' '));
  }
  assert.equal(pg.hasVariant[0].image.length, 2, 'real photo and model image');
  assert.equal(pg.hasVariant[1].offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(pg.hasVariant[0].offers.availability, 'https://schema.org/InStock');
  assert.doesNotMatch(String(pg.material), /%/);
  // Alpha's blue colourway has its own price, shown in its offer
  const a = ld(read(ON, page(ON, 'en', 'lsv-900001'))).find(j => j['@type'] === 'ProductGroup');
  // the owner's pricing rule (4 Dec 2026): the shop sells at the entered price + 25 %, to the cent (3,00 → 3,75; 3,50 → 4,38)
  assert.deepEqual(a.hasVariant.map((v: { offers: { price: string } }) => v.offers.price), ['3.75', '4.38']);
  assert.match(h, /<meta property="og:image" content="https:\/\/[^"]+\/media\/[0-9a-f-]{36}\.png">/);
});

test('sitemaps list the real product pages with every language and their pictures; media are baked immutable', () => {
  const sm = read(ON, 'sitemap-fr.xml'), path = '/' + page(ON, 'fr', 'lsv-900001').replace(/index\.html$/, '');
  const entry = sm.split('<url>').find(u => u.includes(`${path}</loc>`)) || '';
  assert.ok(entry, 'real product page in the sitemap');
  for (const l of [...LANGS, 'x-default']) assert.match(entry, new RegExp(`hreflang="${l}"`));
  assert.match(entry, /<image:loc>https:\/\/[^<]+\/media\/[0-9a-f-]{36}\.png<\/image:loc>/);
  const media = readdirSync(join(ON, 'media'));
  for (const f of readdirSync('tests/fixtures/real/media')) assert.ok(media.includes(f), f);
  assert.match(read(ON, '_headers'), /\/media\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);
  const ids = (h: string) => [...h.matchAll(/src="(\/media\/[^"]+)"/g)].map(m => m[1]);
  for (const src of ids(read(ON, 'fr/tissus/index.html'))) assert.ok(existsSync(join(ON, src)), src);
});

test('the public files carry no private field; the owner’s switches are baked as the shop reads them live', () => {
  for (const f of ['data/catalog.json', 'data/shop-state.json']) assert.doesNotMatch(read(ON, f), /costMinor|designNo|colourNo|supplierId/);
  assert.equal(cat(ON).samplesOnShop, true);
  assert.deepEqual(JSON.parse(read(ON, 'data/shop-state.json')), { v: 1, samplesOnShop: true, heroSeconds: 10, season: 'auto', star: ['lsv-900001'], panel: ['lsv-900001', 'lsv-900002'], ...LEAD() });
});

test('search and the advisor put the real fabrics first and never invent their facts', () => {
  const ps = cat(ON).products.filter(p => p.status === 'published');
  // equally good matches: the real fabric leads; an unknown weight is never "light", an unknown fibre never "natural"
  assert.equal(search(ps, 'tissu fruits robe').matches[0].product.id, 'lsv-900001');
  assert.ok(!search(ps, 'tissu léger naturel').matches.slice(0, 8).some(m => m.product.real));
  assert.equal(search(ps, 'bleu essai').matches[0].variantId, 'lsv-900001-02', 'a colour name opens that colourway');
  const prompt = system(ps, [], 'fr', 'FR', '2026-12-02');
  const lines = prompt.split('\n').filter(x => /^[a-z0-9-]+ \| /.test(x));
  assert.deepEqual(lines.slice(0, 2).map(x => x.split(' | ')[0]), ['lsv-900001', 'lsv-900002']);
  assert.match(lines[0], /OUR OWN FABRIC \| Alpha \(essai\) \| composition being confirmed by the supplier, quality "Peach"/, 'the private material is never given to the advisor');
  assert.match(lines[0], /seasons: spring, summer \| colours: 2: "Rouge essai"; "Bleu essai \(€4\.38 per metre\)"/, 'the advisor quotes the shop price (entered + 25 %)');
  assert.doesNotMatch(lines[0], /%/);
  assert.match(lines[2], /\| sample fabric \|/);
  assert.match(prompt, /never state a fibre composition, weight, stretch, care instructions or origin/);
  const ok = check('Le bleu essai est à 4,38 € le mètre. [[lsv-900001]]', ps, 'fr'); // the shop price (entered 3,50 € + 25 %)
  assert.ok(ok.ok && ok.ids[0] === 'lsv-900001');
});

test('samples switched off: no sample page, card, sitemap entry, search entry or advisor line', () => {
  const c = cat(OFF);
  assert.equal(c.samplesOnShop, false);
  assert.deepEqual(c.products.map(p => p.id), ['lsv-900001', 'lsv-900002']);
  assert.ok(!existsSync(join(OFF, 'fr/tissu/crepe-de-viscose-ondine/index.html')));
  assert.ok(existsSync(join(OFF, page(OFF, 'fr', 'lsv-900001'))));
  assert.deepEqual(cards(read(OFF, 'fr/tissus/index.html')).map(x => x.id), ['lsv-900001', 'lsv-900002']);
  const locs = LANGS.flatMap(l => [...read(OFF, `sitemap-${l}.xml`).matchAll(/<loc>[^<]+\/(?:tissu|fabric|tela|stoff|tessuto)\/([^/<]+)\/<\/loc>/g)].map(m => m[1]));
  assert.ok(locs.length >= 2 * 6 && locs.every(s => /alpha|beta|ألفا|بيتا/.test(decodeURIComponent(s))), locs.join(' '));
  assert.equal(JSON.parse(read(OFF, 'data/shop-state.json')).samplesOnShop, false);
  assert.doesNotMatch(system(c.products, [], 'fr', null, '2026-12-02'), /sample fabric|example fabric/);
  // every product link and picture on the home page and the listing still exists
  for (const f of ['fr/index.html', 'fr/tissus/index.html', 'en/index.html']) {
    const h = read(OFF, f);
    for (const [, href] of h.matchAll(/href="(\/[a-z]{2}\/(?:tissu|fabric)\/[^"?#]+\/)"/g)) assert.ok(existsSync(join(OFF, href, 'index.html')), `${f} -> ${href}`);
    for (const [, src] of h.matchAll(/src="(\/(?:img|media)\/[^"]+)"/g)) assert.ok(existsSync(join(OFF, src)), `${f} -> ${src}`);
  }
});

test('the owner’s star and model-panel flags: starred products lead the main places, the panel list keeps shop order', () => {
  const products = cat(ON).products, shop = parseShopSettings({ flags: { 'lsv-900002': { star: true }, 'cot-prairie': { panel: true }, 'lsv-900001': { panel: true }, 'no-such-id': { star: true } } });
  assert.deepEqual(starredFirst(products, { shop }).slice(0, 3).map(p => p.id), ['lsv-900002', 'lsv-900001', products[2].id]);
  assert.deepEqual(flagged({ products, shop }, 'panel').map(p => p.id), ['lsv-900001', 'cot-prairie']);
  assert.deepEqual(flagged({ products, shop: undefined }, 'star'), []);
  // the fixture's own flags (star on Alpha) are baked: Alpha leads the home picks and the all-fabrics listing
  assert.equal(cards(read(ON, 'fr/index.html'))[0].id, 'lsv-900001');
});

test('the live overlay: a design published after the bake joins after the real fabrics, a withdrawn one leaves, nothing before a newer version', () => {
  const c = cat(ON) as Cat & { realVersion: number }, live = JSON.parse(readFileSync('tests/fixtures/real/live.json', 'utf8')) as LiveCatalogue;
  assert.equal(c.realVersion, 1);
  const r = withLive(c.products, c.realVersion, live, '2026-12-02');
  assert.deepEqual(r.added.map(p => p.id), ['lsv-900003']);
  assert.deepEqual(r.products.slice(0, 3).map(p => p.id), ['lsv-900001', 'lsv-900002', 'lsv-900003']);
  assert.equal(r.products.length, c.products.length + 1);
  // its pictures come from the Worker (no baked file yet), the fabric first (Owner, 10 Dec 2026)
  assert.match(r.added[0].variants[0].media![0].src, /^\/api\/design-photos\/[0-9a-f-]{36}$/);
  assert.equal(r.added[0].variants[0].media![0].kind, 'photo');
  const without = withLive(c.products, c.realVersion, { version: 3, designs: live.designs.filter(d => d.ref !== 'LSV-900002') });
  assert.deepEqual(without.gone, ['lsv-900002']);
  assert.ok(!without.products.some(p => p.id === 'lsv-900002') && without.products.some(p => p.sample));
  assert.equal(withLive(c.products, 2, live).products, c.products, 'a live version that is not newer changes nothing');
  assert.equal(withLive(c.products, 1, null).products, c.products);
  // the listing pages say which list they are, so a new design joins only the lists it belongs to
  assert.match(read(ON, 'fr/tissus/index.html'), /<div class="results" data-list="all">/);
});
