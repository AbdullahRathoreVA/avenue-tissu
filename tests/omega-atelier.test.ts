// Project Omega, package S: the acceptance tests of the build plan that need no browser, on the Atelier fixture
// (tests/fixtures/omega: AT- numbers, a weight per metre, garment-tagged model images, delivery prices "confirmed") and
// on the same fixture with the owners' tick removed.
//   T-S4 (unit half)  the page's own pricing equals core/shipping.ts as the server uses it, on 200 random baskets
//   T-S4 (static)     no postage figure in any built page while delivery is not confirmed
//   T-S6 (static)     "Voir en": garments with a picture carry it, a ticked garment without one gets the dress form or nothing
//   T-S10 (unit)      the parcel sentence equals the weight-band arithmetic
//   T-S15             the plaque is read from the item number; a basket saved with an old id opens with the new one
//   T-S17 (static)    weights of the built pages against the budgets of the plan, section 8
//   T-S18             structured data: valid JSON, the fabric's picture first, the visible price, no material while unconfirmed
//   C1, C5            garment and weight reach the product; the `x` field keeps fixed keys only
// Written on 3 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import type { ProductPublic } from '../src/core/types.ts';
import * as A from '../src/core/atelier.ts';
import { ticketDelivery, ticketQuote, parcelBar, ladderHtml, deliveryCountry, type DeliveryWords } from '../src/core/atelier-delivery.ts';
import { basketDelivery, parcelWeight, DEFAULT_DELIVERY } from '../src/core/shipping.ts';
import { xField, X_RE } from '../src/core/xfield.ts';
import { LABELLED_EVENTS, SHOP_EVENTS, isAdEvent, metaPair } from '../src/core/tracking.ts';

const ON = '.real-test/omega', OFF = '.real-test/omega-unconfirmed', FX_OFF = '.real-test/omega-fx-unconfirmed';
const build = (real: string, out: string) => execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none'], { stdio: 'pipe' });
build('tests/fixtures/omega', ON);
// the same shop before the owners tick "delivery prices confirmed"
rmSync(FX_OFF, { recursive: true, force: true }); mkdirSync(FX_OFF, { recursive: true });
cpSync('tests/fixtures/omega', FX_OFF, { recursive: true });
writeFileSync(join(FX_OFF, 'delivery.json'), JSON.stringify({ ...JSON.parse(readFileSync('tests/fixtures/omega/delivery.json', 'utf8')), confirmed: false }));
build(FX_OFF, OFF);

const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');
type Cat = { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const cat = (dir: string) => JSON.parse(read(dir, 'data/catalog.json')) as Cat;
const pagePath = (dir: string, l: string, id: string) => { const c = cat(dir); return `${l}/${c.fabricSeg[l]}/${c.paths[`${l}:${id}`]}/index.html`; };
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const WORDS: DeliveryWords = { post: 'Frais de port', total: 'Total', more: 'Encore {len} pour les mêmes frais de port', country: 'Pays de livraison', parcel: 'Le colis', upTo: 'Jusqu’à', none: 'Pas de livraison', ladderCap: 'Frais de port', services: { home: 'Domicile', relay: 'Point relais', home_signature: 'Contre signature' } };
const CONFIRMED: A.ShopDelivery = { ...DEFAULT_DELIVERY, confirmed: true }, DAY = '2026-12-03';

// ---------- contract C1 ----------
test('C1: a model image keeps its garment, the product its weight per metre; the cover stays first', () => {
  const [eps, zeta] = cat(ON).products;
  assert.equal(eps.ref, 'AT-900004'); assert.equal(eps.weightGm, 50); assert.equal(zeta.weightGm, 120);
  const v = eps.variants[0], models = A.modelImages(v);
  assert.deepEqual(models.map(m => m.garment), ['dress', 'skirt']);
  assert.equal(A.coverGarment(v), 'dress');
  assert.equal(A.coverGarment(zeta.variants[0]), undefined, 'an untagged image stays untagged');
  assert.ok(!(v.media || []).some(m => m.kind === 'photo' && m.garment), 'only model images carry a garment');
});

// ---------- T-S6 ----------
test('T-S6: "Voir en" shows a garment by its own picture, else the dress form when it can wear it, else nothing', () => {
  const [eps, zeta] = cat(ON).products;
  const views = A.garmentViews(eps, eps.variants[0], true);
  assert.deepEqual(views.map(x => [x.g, x.image ? 'image' : x.form]), [['dress', 'image'], ['skirt', 'image'], ['blouse', 'shirt']]);
  assert.deepEqual(A.garmentViews(eps, eps.variants[0], false).map(x => x.g), ['dress', 'skirt'], 'without a dress form, the blouse has no view');
  // the second colourway has only the dress: the skirt falls back to the form
  assert.deepEqual(A.garmentViews(eps, eps.variants[1], true).map(x => [x.g, x.image ? 'image' : x.form]), [['dress', 'image'], ['skirt', 'set'], ['blouse', 'shirt']]);
  // trousers ticked without a picture: the form cannot wear them, so no view; the untagged cover stands for the first garment
  assert.deepEqual(A.garmentViews(zeta, zeta.variants[0], true).map(x => [x.g, !!x.image]), [['dress', true]]);
  assert.ok(!A.garmentsOf(eps).includes('trousers'), 'a garment the owners did not tick is not offered');
});
test('T-S6 (page): the gallery slides carry their garment, the Studio’s garment row offers only ticked garments, nothing is drawn', () => {
  const h = read(ON, pagePath(ON, 'fr', 'at-900004'));
  const slides = [...h.matchAll(/<li class="rg-slide[^"]*" data-kind="([\w-]+)" data-ar="[\d.]+"(?: data-garment="(\w+)")?>/g)].map(m => [m[1], m[2] || '']);
  // the fabric first since Owner's order of 10 Dec 2026 (« fabric first, everywhere »), then the model pictures with their garment
  assert.deepEqual(slides, [['photo', ''], ['idea-model', 'dress'], ['idea-model', 'skirt']], 'the fabric first, then the model pictures with their garment');
  // Owner's list (4 Dec 2026): the garment choice left the product page for the 3D Studio's « Mon métrage »
  assert.doesNotMatch(h, /class="at-for"|name="g"/, 'no garment choice on the product page');
  assert.match(h, /<a class="btn btn-ghost btn-wide" href="\/fr\/studio-3d\/\?f=at-900004-[\w-]+" data-studio-link>/, 'one clear link to the Studio');
  const studio = read(ON, 'fr/studio-3d/index.html'), buy = JSON.parse(/<script type="application\/json" id="studio-buy">([^<]*)<\/script>/.exec(studio)![1]);
  assert.deepEqual(Object.keys(buy['at-900004'].cm), ['dress', 'skirt', 'blouse'], 'the Studio offers only the ticked garments, never trousers here');
  for (const row of Object.values(buy['at-900004'].cm) as number[][]) for (const cm of row) assert.equal(cm % 100, 0, 'whole metres');
  assert.doesNotMatch(h.slice(h.indexOf('<main'), h.indexOf('</main>')), /data-kind="drawing"|\/img\/sw\//, 'no drawn sketch on a real fabric page');
});

// ---------- T-S4 ----------
test('T-S4: 200 random baskets cost the same on the page as with the server’s own functions, to the cent', () => {
  let seed = 20261203; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const [eps, zeta] = cat(ON).products;
  for (let i = 0; i < 200; i++) {
    const n = 1 + Math.floor(rnd() * 4), country = A.DELIVERY_COUNTRIES[Math.floor(rnd() * A.DELIVERY_COUNTRIES.length)];
    const lines = Array.from({ length: n }, () => { const p = rnd() < 0.5 ? eps : zeta, qty = 50 + 10 * Math.floor(rnd() * 120); return A.parcelLine(p, qty, A.fabricMinor(p.priceMinor, qty)); });
    const subtotal = lines.reduce((s, l) => s + l.totalMinor, 0);
    const server = basketDelivery(lines, { country, postcode: '' }, DAY, CONFIRMED, true);
    const page = A.quote(lines, country, DAY, CONFIRMED);
    assert.equal(page.grams, server.grams, `basket ${i}: parcel weight`);
    assert.deepEqual(page.options.map(o => [o.service, o.priceMinor]).sort(), server.options.map(o => [o.service, o.priceMinor]).sort(), `basket ${i} to ${country}: options`);
    const t = ticketQuote({ lines, subtotalMinor: subtotal, country, cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS });
    if (server.options.length) {
      const cheapest = Math.min(...server.options.map(o => o.regularMinor));
      assert.ok(t, `basket ${i}: a ticket`);
      assert.equal(t!.option.regularMinor, cheapest, `basket ${i}: the ticket shows the cheapest service`);
      assert.equal(t!.totalMinor, subtotal + t!.option.priceMinor, `basket ${i}: total = fabric + postage`);
    } else assert.equal(t, null);
  }
});
test('T-S4: while delivery prices are not confirmed, no builder returns a figure', () => {
  const [eps] = cat(ON).products, lines = [A.parcelLine(eps, 300, 900)];
  for (const cfg of [null, undefined, DEFAULT_DELIVERY as A.ShopDelivery, { ...DEFAULT_DELIVERY, confirmed: false }, { ...DEFAULT_DELIVERY, confirmed: 'yes' as unknown as boolean }]) {
    const o = { lines, subtotalMinor: 900, country: 'FR', cfg, day: DAY, lang: 'fr' as const, words: WORDS };
    assert.equal(ticketDelivery(o), ''); assert.equal(parcelBar(o), ''); assert.equal(ticketQuote(o), null);
    assert.equal(ladderHtml(eps, 'FR', cfg, DAY, 'fr', WORDS), '');
  }
  const on = ticketDelivery({ lines, subtotalMinor: 900, country: 'FR', cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS });
  assert.match(on, /data-t-postage><bdi class="num">\d+,\d\d\s€<\/bdi>/); assert.match(on, /data-t-sum><bdi class="num">\d+,\d\d\s€<\/bdi>/);
  assert.match(ladderHtml(eps, 'FR', CONFIRMED, DAY, 'fr', WORDS), /<table class="at-ladder">/);
});
test('T-S4 (pages): home, listing and product pages carry no postage figure or total, confirmed or not (the browser draws them from the live table)', () => {
  for (const dir of [ON, OFF]) {
    for (const l of LANGS) for (const rel of [`${l}/index.html`, pagePath(dir, l, 'at-900004')]) {
      const h = read(dir, rel), main = h.slice(h.indexOf('<main'), h.indexOf('</main>'));
      assert.doesNotMatch(main, /data-t-postage|data-t-sum|class="at-ladder"|data-parcel-bar/, `${dir} ${rel}`);
    }
    assert.equal(JSON.parse(read(dir, 'data/delivery.json')).confirmed, dir === ON, `${dir}: the baked document says whether prices are confirmed`);
  }
  // what the browser needs to draw them is in the page: the parcel of the product page, the fabric of the home ladder
  const pdp = read(ON, pagePath(ON, 'fr', 'at-900004'));
  assert.match(pdp, /<div data-ticket-delivery data-parcel='\{"unit":"m","widthCm":110,"weightGm":50\}'><\/div><p class="help" data-ticket-note>/);
  assert.match(read(ON, 'fr/index.html'), /<div data-ladder='\{"unit":"m","widthCm":110,"incCm":100,"weightGm":50\}'><div class="at-ladder-box" data-ladder-table hidden><\/div><p data-ladder-text>/);
});

// ---------- T-S5 ----------
test('T-S5: the delivery country comes from the visitor’s cookie when the shop delivers there, else France; never from the language', () => {
  assert.equal(deliveryCountry(''), 'FR'); assert.equal(deliveryCountry(undefined), 'FR');
  assert.equal(deliveryCountry('a=1; linore_country=DE; b=2'), 'DE');
  assert.equal(deliveryCountry('linore_country=US'), 'FR', 'a country the shop does not deliver to');
  assert.equal(deliveryCountry('linore_lang=de'), 'FR');
  const [eps] = cat(ON).products, lines = [A.parcelLine(eps, 300, 900)];
  const fr = ticketQuote({ lines, subtotalMinor: 900, country: 'FR', cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS })!;
  const de = ticketQuote({ lines, subtotalMinor: 900, country: 'DE', cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS })!;
  assert.notEqual(fr.option.priceMinor, de.option.priceMinor, 'another country, another postage');
  assert.equal(de.totalMinor, 900 + de.option.priceMinor);
});

// ---------- T-S10 ----------
test('T-S10: "X more metres for the same postage" is the weight band’s own arithmetic', () => {
  const [eps] = cat(ON).products;
  for (const qty of [50, 100, 380, 390, 1000, 2500]) {
    const lines = [A.parcelLine(eps, qty, A.fabricMinor(eps.priceMinor, qty))], q = ticketQuote({ lines, subtotalMinor: lines[0].totalMinor, country: 'FR', cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS, extra: eps, stepCm: 10 })!;
    const weigh = (more: number) => parcelWeight(more ? [...lines, { ...A.parcelLine(eps, more, 0) }] : lines, CONFIRMED.settings).grams;
    assert.equal(q.grams, weigh(0));
    assert.ok(weigh(q.moreCm) <= q.option.maxGrams, `${qty} cm: ${q.moreCm} cm more still fits the band`);
    assert.ok(weigh(q.moreCm + 10) > q.option.maxGrams, `${qty} cm: 10 cm beyond that leaves the band`);
    const bar = parcelBar({ lines, subtotalMinor: lines[0].totalMinor, country: 'FR', cfg: CONFIRMED, day: DAY, lang: 'fr', words: WORDS, extra: eps, stepCm: 10 });
    assert.match(bar, /data-parcel-bar/); assert.doesNotMatch(bar, /offert|gratuit/i);
    if (q.moreCm >= 10) assert.ok(bar.includes(A.lenText(q.moreCm, 'fr')), 'the sentence names the same length');
  }
});

// ---------- T-S15 ----------
test('T-S15: the plaque is read from the item number; old ids open as the new ones', () => {
  assert.equal(A.plaqueNo('AT-000006'), 6); assert.equal(A.plaqueNo('LSV-000006'), 6); assert.equal(A.plaqueNo('AT-000012-03'), 12); assert.equal(A.plaqueNo('cot-prairie'), null);
  assert.equal(A.itemNo('LSV-000001-04'), 'AT-000001-04'); assert.equal(A.itemNo('AT-000001-04'), 'AT-000001-04'); assert.equal(A.itemNo(undefined), '');
  const list = read(ON, 'fr/tissus/index.html');
  const card = /<article class="card[^"]*"[^>]*data-id="at-000006"[\s\S]*?<\/article>/.exec(list)![0];
  assert.match(card, /<span class="at-plaque"><bdi class="num">N°\s6<\/bdi><\/span>/);
  const products = cat(ON).products;
  const saved = [{ productId: 'lsv-000006', variantId: 'lsv-000006-01', qty: 250 }, { productId: 'at-900004', variantId: 'at-900004-02', qty: 100 }, { productId: 'gone', variantId: 'gone-01', qty: 50 }];
  assert.deepEqual(A.migrateLines(saved, products).map(l => [l.productId, l.variantId, l.qty]), [['at-000006', 'at-000006-01', 250], ['at-900004', 'at-900004-02', 100], ['gone', 'gone-01', 50]]);
  assert.equal(A.aliasId('at-000006'), 'lsv-000006');
  // the page shows the number with the new prefix whatever the catalogue stores
  assert.match(read(ON, pagePath(ON, 'fr', 'at-000006')), /<span data-sku>AT-000006-01<\/span>/);
});

// ---------- T-S18 ----------
test('T-S18: structured data is valid, puts the fabric’s own picture first, matches the visible price and names no material', () => {
  for (const l of LANGS) {
    const h = read(ON, pagePath(ON, l, 'at-900004')), all = ld(h);
    const pg = all.find(j => j['@type'] === 'ProductGroup');
    assert.ok(pg, `${l}: a ProductGroup`);
    assert.equal(pg.productGroupID, 'AT-900004'); assert.equal(pg.variesBy, 'https://schema.org/color');
    assert.equal(pg.hasVariant.length, 2);
    assert.ok(!JSON.stringify(pg).includes('"material"'), `${l}: no material while the composition is unconfirmed`);
    assert.ok(!JSON.stringify(pg).includes('aggregateRating') && !JSON.stringify(pg).includes('"review"'), `${l}: no rating`);
    for (const v of pg.hasVariant) {
      assert.match(v.sku, /^AT-900004-0[12]$/);
      const images = [v.image].flat(), photo = cat(ON).products[0].variants.find(x => A.itemNo(x.sku) === v.sku)!.media!.find(m => m.kind === 'photo')!;
      assert.ok(String(images[0]).endsWith(photo.src), `${l} ${v.sku}: the fabric's picture is the first image`);
      const offer = v.offers; assert.equal(offer.priceCurrency, 'EUR'); assert.equal(offer.itemCondition, 'https://schema.org/NewCondition');
      assert.equal(offer.priceSpecification.valueAddedTaxIncluded, true); assert.equal(offer.priceSpecification.billingIncrement, 1); assert.equal(offer.eligibleQuantity.minValue, 1);
      assert.equal(offer.priceSpecification?.referenceQuantity?.unitCode || offer.priceSpecification?.unitCode, 'MTR');
    }
    assert.ok(all.some(j => j['@type'] === 'BreadcrumbList'), `${l}: breadcrumbs`);
    // the price in the data is the price on the page
    const shown = /class="buy-price"[\s\S]*?data-eur="(\d+)"/.exec(h)![1];
    assert.equal(Math.round(Number(pg.hasVariant[0].offers.price) * 100), Number(shown), `${l}: price`);
  }
  const home = ld(read(ON, 'fr/index.html'));
  assert.ok(home.some(j => j['@type'] === 'OnlineStore'));
  assert.ok(!ld(read(ON, 'fr/tissus/index.html')).some(j => /Product/.test(String(j['@type']))), 'no product markup on a listing');
});

// ---------- T-S17 ----------
test('T-S17: the built pages are inside the weight budgets of the plan (compressed HTML, stylesheet, fonts, eager picture count)', () => {
  const kb = (b: Buffer) => Math.round(brotliCompressSync(b).length / 102.4) / 10, gz = (b: Buffer) => Math.round(gzipSync(b).length / 102.4) / 10;
  const css = readFileSync(join(ON, 'css/site.css'));
  const fonts = walk(join(ON, 'fonts')).filter(f => f.endsWith('.woff2'));
  assert.equal(fonts.length, 2, 'two font files');
  assert.ok(fonts.reduce((s, f) => s + statSync(f).size, 0) <= 45 * 1024, 'fonts 45 KB at most');
  assert.ok(kb(css) <= 22, `stylesheet ${kb(css)} KB compressed (22 at most; gzip ${gz(css)})`);
  // the same bytes on any checkout: a Windows one (CRLF) must not add a carriage return per line to the stylesheet
  assert.ok(!css.includes('\r'), 'no carriage return in the built stylesheet');
  for (const [name, rel, max] of [['home', 'fr/index.html', 40], ['listing', 'fr/tissus/index.html', 40], ['product', pagePath(ON, 'fr', 'at-900004'), 40]] as const) {
    const h = readFileSync(join(ON, rel)), s = h.toString('utf8');
    assert.ok(kb(h) <= max, `${name}: HTML ${kb(h)} KB compressed`);
    // the first row of a listing is two cards on a phone, and either can be the largest picture: both are asked first
    assert.ok((s.match(/<img[^>]*fetchpriority="high"/g) || []).length <= (name === 'listing' ? 2 : 1), `${name}: the first picture only is asked first`);
    assert.doesNotMatch(s, /https?:\/\/(?!avenuetissu\.com|schema\.org|www\.w3\.org)[a-z0-9.-]+\//i, `${name}: no other host in the page`);
    assert.doesNotMatch(s, /<link[^>]+fonts\.g|googleapis|gstatic/);
  }
  assert.doesNotMatch(css.toString('utf8'), /font-size:\s*[\d.]+px|font:[^;}\/]*?[\d.]+px/, 'every font size in rem');
});

// ---------- contract C5 ----------
test('C5: the x field keeps fixed keys and safe values only; the shop’s own steps never reach an advertising platform', () => {
  assert.equal(xField({ g: 'dress', s: 'M', cm: 360 }), 'g=dress;s=M;cm=360');
  assert.equal(xField({ val: 1080, n: 2, cty: 'FR' }), 'val=1080;n=2;cty=FR');
  assert.equal(xField({ g: 'a b', s: '<M>' }), ''); assert.equal(xField(undefined), ''); assert.equal(xField({}), '');
  assert.equal(xField({ ...{ email: 'a@b.c' } as object, g: 'skirt' }), 'g=skirt', 'a key outside the list is dropped');
  assert.ok(X_RE.test(xField({ g: 'dress', s: 'XXL', cm: 460, val: 1380, n: 3, pos: 12, cty: 'DE', exp: 'b' })), 'at most six pairs');
  const consent = { v: 1 as const, analytics: true, marketing: true, at: '2026-12-03' };
  for (const n of SHOP_EVENTS) { assert.ok(!isAdEvent(n)); assert.equal(metaPair(n, {}, consent, { url: 'https://avenuetissu.com/fr/', id: 'ev_1', time: 0 }), null, n); }
  assert.ok(metaPair('view_item', {}, consent, { url: 'https://avenuetissu.com/fr/', id: 'ev_1', time: 0 }));
  for (const n of ['search', 'purchase', 'checkout_error_text']) assert.ok(!LABELLED_EVENTS.includes(n) || n === 'checkout_error', `${n}: no label kept`);
  // the pages send the new names only to a Worker that knows them
  const knows = /'select_garment'/.test(readFileSync('src/worker/visits.ts', 'utf8'));
  assert.equal(/<html[^>]* data-ev2[ >]/.test(read(ON, 'fr/index.html')), knows);
});

// ---------- contract C9 ----------
test('C9: every word the shop’s own code asks for exists in the six dictionaries (a missing one would show its key on the page)', async () => {
  const dict: Record<string, Record<string, unknown>> = {};
  for (const l of LANGS) dict[l] = (await import(`../src/i18n/${l}.ts`)).default;
  const files = [...readdirSync('src/client').filter(f => f.endsWith('.ts') && !/^(admin|staff|display|tv)/.test(f)).map(f => `src/client/${f}`), 'src/views/site.ts', 'src/views/media.ts', 'src/core/atelier-delivery.ts', 'src/core/atelier.ts'];
  const missing: string[] = [];
  // package A's forms plug-in (contract C4, src/client/forms.ts) carries its own six-language words (src/core/forms-i18n.ts)
  for (const f of files.filter(f => !/from '\.\.\/core\/forms-i18n\.ts'/.test(readFileSync(f, 'utf8')))) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('([a-z]\w*(?:\.[\w-]+)+)'/g)) for (const l of LANGS) if (!(m[1] in dict[l])) missing.push(`${m[1]} [${l}] in ${f}`);
  assert.deepEqual([...new Set(missing)], []);
  // the home ladder, drawn with the real words: no key on the page
  const [eps] = cat(ON).products, t = (k: string) => String(dict.fr[k] ?? k);
  const html = ladderHtml(eps, 'FR', CONFIRMED, DAY, 'fr', { ...WORDS, upTo: t('at.upTo'), ladderCap: t('at.ladderCap'), more: t('at.more'), post: t('at.t.post'), country: t('at.t.country'), parcel: t('at.parcel') });
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\b[a-z]{2,}\.[a-zA-Z.]{2,}\b/, 'no dictionary key in the ladder');
});
