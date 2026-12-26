// The owner's orders of 4 Dec 2026, part A (Owner's list), as checks on a built shop (tests/fixtures/omega):
//   A1  no pause button anywhere: model panel, strip, 3D Studio (and none of their old texts in six languages)
//   A2  no favourites (Favoris) on the public site; its address goes to the shop
//   A3  no calculator in any menu or link; its address goes to the 3D Studio (301)
//   A4  the product page is simple; the garment, size and metre estimate are in the 3D Studio, one-tap add
//   A5  no garment selector on the home page
//   A6  whole metres only, 1 m to 30 m: the rule, the build's catalogue, the server's checks, old baskets
//   A7  the Blog near the top of the side menu (second entry), in six languages
//   A8  the « Tissu » families, as corrected by the owner's update of 4 Dec 2026 ~10:20 PKT (Part B, step 0)
import { withoutAllowedMarks } from '../src/core/fabric-family.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { path } from '../src/config/routes.ts';
import { CUT_MAX_CM, cutRule, maxCutCm, validCut, wholeLine, wholeMetres } from '../src/core/cut.ts';
import { parseShopSettings, shopState, validateShopSettings } from '../src/core/shop-settings.ts';
import { workshopOrder } from '../src/worker/workshop.ts';
import { join } from 'node:path';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const OUT = '.real-test/own4a';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const DICTS: Record<string, Record<string, string>> = { fr, en, es, de, it, ar };
const pages = walk(OUT).filter(f => f.endsWith('.html') && !/[\\/](admin|atelier|display|equipe)[\\/]/.test(f));
const js = walk(join(OUT, 'js')).filter(f => f.endsWith('.js') && !/admin|staff|screen|ticket|invoice/.test(f));

test('A1: no pause button and no pause text on any public page, script or dictionary', () => {
  assert.ok(pages.length > 100, `${pages.length} pages`);
  const words = /Mettre (le défilement )?en pause|Pause the slideshow|Pausar|anhalten|Pausieren|Metti in pausa|إيقاف|Reprendre le défilement|Relancer le défilement/;
  const hits = pages.filter(f => /data-play|data-mp-pause|s3-play/.test(readFileSync(f, 'utf8')) || words.test(readFileSync(f, 'utf8')));
  assert.deepEqual(hits, []);
  for (const f of js) assert.doesNotMatch(readFileSync(f, 'utf8'), /data-play|s3-play|tryon\.pause|mp\.pause/, f);
  for (const l of LANGS) assert.deepEqual(Object.keys(DICTS[l]).filter(k => /\.(pause|play|every)$/.test(k)), [], l);
});

test('A2: no favourites anywhere on the public site, and its address leads to the shop', () => {
  const words = /favori|favourite|favorito|Favorit|preferit|المفضل|data-wish|wish-btn|class="heart/i;
  assert.deepEqual(pages.filter(f => words.test(readFileSync(f, 'utf8'))), []);
  for (const f of js) assert.doesNotMatch(readFileSync(f, 'utf8'), /data-wish|linore:wish/, f);
  const redirects = read('_redirects');
  for (const l of LANGS) {
    assert.ok(!existsSync(join(OUT, path(l, 'wishlist'), 'index.html')), `${l}: no favourites page`);
    assert.ok(redirects.includes(`${path(l, 'wishlist')} ${path(l, 'fabrics')} 301`), `${l}: favourites -> shop`);
    assert.ok(redirects.includes(`${path(l, 'wishlist').replace(/\/$/, '')} ${path(l, 'fabrics')} 301`), `${l}: without the slash`);
  }
});

test('A3: the calculator is out of every menu and link, and its address is a 301 to the 3D Studio', () => {
  const redirects = read('_redirects');
  for (const l of LANGS) {
    assert.ok(!existsSync(join(OUT, path(l, 'calc'), 'index.html')), `${l}: no calculator page`);
    assert.ok(redirects.includes(`${path(l, 'calc')} ${path(l, 'studio')} 301`), `${l}: calculator -> studio`);
    const calc = path(l, 'calc');
    assert.deepEqual(pages.filter(f => readFileSync(f, 'utf8').includes(`href="${calc}`)), [], `${l}: a link to the calculator`);
  }
  assert.doesNotMatch(read('llms.txt'), /calculat/i);
});

test('A7: the Blog is the second entry of the side menu, right under all fabrics', () => {
  const label = { fr: 'Blog', en: 'Blog', es: 'Blog', de: 'Blog', it: 'Blog', ar: 'المدونة' };
  for (const l of LANGS) {
    const drawer = /<div class="drawer" id="drawer"[\s\S]*?<\/ul>/.exec(read(`${l}/index.html`))![0];
    const items = [...drawer.matchAll(/<li><a[^>]*>([\s\S]*?)<\/a><\/li>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
    assert.equal(items[1], label[l], `${l}: ${items.join(' | ')}`);
  }
});

test('A4: the product page is simple; the garment, the size and the metres are in the 3D Studio, added in one tap', () => {
  const cat = JSON.parse(read('data/catalog.json')) as { products: { id: string; real?: boolean; unit: string }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
  const real = cat.products.filter(p => p.real && p.unit === 'm');
  assert.ok(real.length > 0);
  for (const l of LANGS) for (const p of real) {
    const h = read(`${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${p.id}`]}/index.html`), main = h.slice(h.indexOf('<main'), h.indexOf('</main>'));
    assert.doesNotMatch(main, /class="at-for"|name="g"|name="size"|data-tape|data-max|data-g-tag/, `${l} ${p.id}: no garment, size, tape or « plus grande coupe » on the product page`);
    assert.match(main, /<input id="qty" name="qty" inputmode="numeric" pattern="\[0-9\]\*" value="1"/, `${l} ${p.id}: 1 m on arrival, whole metres`);
    assert.equal((main.match(/data-studio-link/g) || []).length, 1, `${l} ${p.id}: one clear link to the 3D Studio`);
    assert.ok(main.includes(`href="${path(l, 'studio')}?f=${p.id}-`), `${l} ${p.id}: the link opens the Studio on this fabric`);
  }
  const studio = read('fr/studio-3d/index.html');
  assert.match(studio, /<section class="s3-buy" data-s3-buy aria-labelledby="s3-buy-h" data-cutmax="3000" hidden><\/section>/);
  const buy = JSON.parse(/<script type="application\/json" id="studio-buy">([^<]*)<\/script>/.exec(studio)![1]) as Record<string, { w: number; cm: Record<string, number[]>; v: Record<string, { max: number }> }>;
  for (const p of real) {
    assert.ok(buy[p.id], `${p.id} in the Studio's « Mon métrage »`);
    for (const row of Object.values(buy[p.id].cm)) { assert.equal(row.length, 5, 'S to XXL'); for (const cm of row) assert.ok(cm >= 100 && cm % 100 === 0, `${p.id}: ${cm} cm is whole metres`); }
    for (const v of Object.values(buy[p.id].v)) assert.ok(v.max <= 3000);
  }
  const js3 = walk(join(OUT, 'js')).filter(f => /studio/.test(f)).map(f => readFileSync(f, 'utf8')).join('');
  assert.match(js3, /data-s3-add/, 'the one-tap add is in the Studio script');
  for (const l of LANGS) for (const k of ['st.buyH', 'st.add', 'st.round', 'st.capped', 'cart.whole']) assert.ok(DICTS[l][k], `${l} ${k}`);
});

test('A5: the home page has no garment selector (« Je couds »)', () => {
  for (const l of LANGS) {
    const h = read(`${l}/index.html`);
    assert.doesNotMatch(h, /data-sewbox|name="sew-g"|class="wrap at-sew"/, l);
    assert.ok(!h.includes(`id="sew-h">${DICTS[l]['at.sew']}`), l);
  }
});

test('A6: whole metres from 1 m to 30 m: the rule, the setting, the catalogue of the build and the server', () => {
  // rounded up: a garment that takes 1,90 m is sold 2 m; 50 cm becomes 1 m; never above 30 m or the stock
  assert.deepEqual([wholeMetres(190), wholeMetres(50), wholeMetres(200), wholeMetres(201), wholeMetres(4500), wholeMetres(250, 220), wholeMetres(300, 80)], [200, 100, 200, 300, 3000, 200, 0]);
  assert.deepEqual([100, 3000, 150, 180, 0, 3100, 2000.5].map(q => validCut(q)), [true, true, false, false, false, false, false]);
  assert.equal(validCut(2000, maxCutCm(12)), false);
  // the owners' setting: 1 to 30 whole metres, absent means 30
  assert.equal(maxCutCm(undefined), CUT_MAX_CM); assert.equal(maxCutCm(12), 1200); assert.equal(maxCutCm(40), CUT_MAX_CM);
  assert.equal(parseShopSettings({ maxMetres: 12 }).maxMetres, 12); assert.equal(parseShopSettings({ maxMetres: 31 }).maxMetres, undefined);
  assert.equal(shopState(parseShopSettings({ maxMetres: 12 })).maxMetres, 12);
  assert.equal(validateShopSettings({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, maxMetres: 0 }).ok, false);
  assert.equal(validateShopSettings({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, maxMetres: 20 }).ok, true);
  // an older basket: 1,80 m becomes 2 m, and says so
  assert.deepEqual(wholeLine({ qty: 180 }, 'm'), { line: { qty: 200 }, changed: true });
  assert.deepEqual(wholeLine({ qty: 3 }, 'piece'), { line: { qty: 3 }, changed: false });
  assert.deepEqual(wholeLine({ qty: 5000 }, 'm'), { line: { qty: 3000 }, changed: true });
  // every fabric by the metre in the build: 1 m minimum, 1 m steps, no colourway above 30 m
  const cat = JSON.parse(read('data/catalog.json')) as { products: { unit: string; minCm: number; incCm: number; variants: { maxCm: number; totalCm: number }[] }[] };
  const m = cat.products.filter(p => p.unit === 'm');
  assert.ok(m.length > 0);
  for (const p of m) { assert.equal(p.minCm, 100); assert.equal(p.incCm, 100); for (const v of p.variants) assert.ok(v.maxCm <= 3000 && v.totalCm <= 3000); }
  assert.deepEqual(cutRule({ unit: 'm', incCm: 10, minCm: 50, variants: [{ maxCm: 4000, totalCm: 4000 }] }, 1200), { unit: 'm', incCm: 100, minCm: 100, variants: [{ maxCm: 1200, totalCm: 1200 }] });
  // the server takes whole metres only
  const p = { id: 'x', status: 'published', unit: 'm', incCm: 100, minCm: 100, name: { fr: 'Peach' }, material: 'privmat', variants: [] } as never;
  const v = { id: 'x-01', sku: 'AT-000001-01', colour: 'rose', hex: '#E7B7B0', maxCm: 3000, totalCm: 3000, stock: 'in' } as never;
  const by = new Map([['x-01', { p, v }]]) as never;
  const order = (q: number) => workshopOrder({ method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'A', last: 'B', lines: [{ v: 'x-01', q }] }, by);
  assert.ok(order(200)); assert.ok(order(3000));
  assert.equal(order(180), null); assert.equal(order(50), null); assert.equal(order(3100), null);
  // the words follow: no « 10 cm » step, no 0,5 m cut, no « Plus grande coupe » on any public page, and llms.txt says whole metres
  const old = /coupés? au 10 cm près|par tranches de 10 cm|dès 0,5 m|dès 50 cm|cut to the nearest 10 cm|in 10 cm steps|from 0\.5 m|Plus grande coupe d’un seul tenant|Longest single piece available|par pas de 100 cm|in steps of 100 cm/;
  const stale = pages.filter(f => old.test(readFileSync(f, 'utf8')));
  assert.deepEqual(stale, []);
  assert.match(read('llms.txt'), /cut in whole metres: from 1 m to 30 m per colour/);
});

test('A8 / Step 0: Owner’s eight families in the admin; the public names; the current prints are « Peach »', async () => {
  const { FABRIC_FAMILIES, familyKey, fabricFamily, familyAdminName, familyPublicName, familyPublicSlug, publicFamiliesIn, familyNamesError, parseFamilyNames } = await import('../src/core/fabric-family.ts');
  // the owner's update of 4 Dec 2026 (~10:20 PKT): exactly these eight, in this order, nothing else; Owner's new fabrics of
  // 18 Dec 2026 add Jacquard, Broderie anglaise and Crépon after Satin (tests/new-fabrics-1218.test.ts)
  assert.deepEqual(FABRIC_FAMILIES.map(f => f.admin), ['Fibrane peach', 'Coton dra', 'Velour', 'Viscose', 'Poplin', 'Satin', 'Jacquard', 'Broderie anglaise', 'Crépon (crinkle)', 'Valentino', 'Johara']);
  assert.equal(familyKey('Fibrane peach'), 'peach');
  assert.equal(familyKey('Fibranne peach'), 'peach');
  // the Part A key leads to the Peach line: on the server and in the build only (release check of 11 Dec 2026, no shipped
  // file knows the word: src/worker/private-material.ts)
  const { shopFamilyKey, familyNamesProblem, publicFamilyNames } = await import('../src/worker/private-material.ts');
  assert.equal(shopFamilyKey('Privmat'), 'peach', 'the Part A key leads to the Peach line');
  assert.equal(shopFamilyKey('Velvet'), 'velours');
  assert.equal(familyKey('Velvet'), 'velours');
  assert.equal(familyKey('Velour'), 'velours');
  assert.equal(familyKey('Poplin'), 'popeline');
  for (const t of ['Johara', 'jouhara', 'Jawhara']) assert.equal(familyKey(t), 'family-8', t);
  assert.equal(familyKey('Valentino'), 'family-7');
  assert.equal(familyKey('Ma soie'), 'ma-soie');
  assert.equal(fabricFamily({ type: 'peach', material: 'privmat' }), 'peach', 'the nine prints are the Peach line');
  assert.equal(fabricFamily({ material: 'privmat' }), '');
  assert.equal(familyAdminName('peach'), 'Fibrane peach');
  // public names (FAMILIES.md section 1)
  const PUB: Record<string, string[]> = { // Owner, 10 Dec 2026: each language its own name for Peach (the address keeps « peach »)
    peach: ['Peau de pêche', 'Peach skin', 'Piel de melocotón', 'Pfirsichhaut', 'Pelle di pesca', 'جلد الخوخ'], velours: ['Velours', 'Velvet', 'Terciopelo', 'Samt', 'Velluto', 'مخمل'], viscose: ['Viscose', 'Viscose', 'Viscosa', 'Viskose', 'Viscosa', 'فسكوز'], popeline: ['Popeline', 'Poplin', 'Popelín', 'Popeline', 'Popeline', 'بوبلين'], satin: ['Satin', 'Satin', 'Raso', 'Satin', 'Raso', 'ساتان'] };
  for (const [k, names] of Object.entries(PUB)) LANGS.forEach((l, i) => assert.equal(familyPublicName(k, l), names[i], `${k} ${l}`));
  for (const k of ['coton-dra', 'family-7', 'family-8']) for (const l of LANGS) { assert.equal(familyPublicName(k, l), '', `${k} has no public name`); assert.equal(familyPublicSlug(k, l), ''); }
  assert.equal(familyPublicSlug('peach', 'fr'), 'peach');
  assert.equal(familyPublicSlug('velours', 'en'), 'velvet');
  assert.deepEqual(publicFamiliesIn([{ type: 'peach' }, { family: 'family-8' }, { family: 'velours' }, { family: 'coton-dra' }, { family: 'family-7' }]).map(f => f.key), ['peach', 'velours'], 'hidden families never public');
  // the owner gives a public name: it shows; a mark never does
  const own = { 'family-8': { fr: 'Satin rayé', en: 'Striped satin' } };
  assert.equal(familyPublicName('family-8', 'fr', own), 'Satin rayé');
  assert.equal(familyPublicName('family-8', 'de', own), 'Satin rayé', 'a language left empty shows the French');
  assert.equal(familyPublicSlug('family-8', 'fr', own), 'satin-raye');
  assert.equal(familyPublicSlug('family-8', 'ar', own), 'striped-satin');
  assert.deepEqual(publicFamiliesIn([{ family: 'family-8' }], own).map(f => f.key), ['family-8']);
  for (const bad of ['Privmat', 'Priv-mat', 'privma']) {
    assert.ok(familyNamesProblem({ 'family-7': { fr: bad } }), `the server refuses « ${bad} »`);
    assert.equal(publicFamilyNames({ 'family-7': { fr: bad }, 'family-8': { fr: 'Satin rayé' } })?.['family-7'], undefined, `the build drops « ${bad} »`);
  }
  assert.equal(familyNamesProblem({ 'family-8': { fr: 'Satin rayé' } }), null);
  for (const bad of ['Valentino', 'Satin Johara', 'Jouhara', 'فالنتينو']) {
    assert.ok(familyNamesError({ 'family-7': { fr: bad } }), bad);
    assert.equal(familyPublicName('family-7', 'fr', { 'family-7': { fr: bad } }), '', bad);
    assert.equal(parseFamilyNames({ 'family-7': { fr: bad } }), undefined, bad);
    assert.equal(familyPublicName('ma-soie', 'fr', undefined, bad), '', `a staff family typed « ${bad} » stays off the shop`);
  }
  assert.equal(familyNamesError(own), null);
  assert.ok(validateShopSettings({ ...parseShopSettings(null), families: own }).ok, 'the owner’s names are a shop setting');
  assert.ok(!validateShopSettings({ ...parseShopSettings(null), families: { 'family-7': { fr: 'Valentino' } } }).ok);
  assert.deepEqual(parseShopSettings({ families: own }).families, own);
  assert.deepEqual(Object.keys(shopState(parseShopSettings({ families: own }), 1, () => true)).includes('families'), false, 'never in the public shop state');

  const TISSU = { fr: 'Tissu', en: 'Fabric', es: 'Tejido', de: 'Stoff', it: 'Tessuto', ar: 'قماش' };
  const cat = JSON.parse(read('data/catalog.json')) as { products: { id: string; real?: boolean }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
  const real = cat.products.filter(p => p.real);
  const redirects = read('_redirects');
  for (const l of LANGS) {
    assert.equal(DICTS[l]['nav.tissu'], TISSU[l], l);
    assert.equal(DICTS[l]['nav.materials'], undefined, `${l}: « Matières » is gone`);
    const h = read(`${l}/index.html`), href = path(l, 'fabrics', 'peach');
    // since Owner's order of 10 Dec 2026 each family is one entry with small pictures of its fabrics
    // (tests/menu-fabric-only.test.ts M2): in the header's drop-down and in the side menu, under « Tissu »
    const PEACH = PUB.peach[LANGS.indexOf(l)];
    const menus = [...h.matchAll(/<li class="tissu-fam" data-fam="[^"]+"><a href="([^"]+)">[\s\S]*?<span class="tissu-fname">([^<]*)<\/span><\/a><\/li>/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(menus, [[href, PEACH], [href, PEACH]], `${l}: only Peach has products, in the header menu and in the side menu`);
    // the side menu's heading is plural since the finisher review of 10 Dec 2026 (« Nos tissus », right under all fabrics)
    assert.ok(h.includes(`<p class="mega-h">${DICTS[l]['nav.families']}</p><div class="tissu" data-tissu>`), `${l}: the side menu's « ${DICTS[l]['nav.families']} » list`);
    const page = read(`${href.slice(1)}index.html`);
    assert.match(page, /data-list="family:peach"/);
    assert.ok(new RegExp(`<h1[^>]*>${PEACH}</h1>`).test(page), `${l}: the Peach page is titled « ${PEACH} »`);
    for (const p of real) assert.ok(page.includes(`data-id="${p.id}"`), `${l}: ${p.id} in Peach`);
    for (const p of real) {
      const pp = read(`${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${p.id}`]}/index.html`);
      assert.ok(pp.includes(`<a href="${href}" data-family-link>${PEACH}</a>`), `${l} ${p.id}: the product names its family`);
      assert.match(pp, /<p class="about-made" data-made-of>[^<]+<\/p>/, `${l} ${p.id}: the description starts with what the fabric is made of`);
    }
    // every Part A family address leads to the Peach page (301), and no page is left there
    const { OLD_FAMILY_SLUGS } = await import('../src/core/fabric-family.ts');
    for (const old of OLD_FAMILY_SLUGS[l]) {
      const from = path(l, 'fabrics', old);
      assert.ok(redirects.includes(`\n${from} ${href} 301\n`), `${l}: ${from} → ${href}`);
      assert.ok(redirects.includes(`\n${from.replace(/\/$/, '')} ${href} 301\n`), `${l}: ${from} without its slash`);
      assert.ok(!existsSync(join(OUT, from.slice(1), 'index.html')), `${l}: no page left at ${from}`);
    }
  }
  // no family menu, family page, structured data, search word or text names Privmat, Valentino, Johara or Jouhara
  const pub = walk(OUT).filter(f => /\.(html|json|xml|txt)$/.test(f) && !/[\\/](admin|atelier|equipe|display|js)[\\/]/.test(f));
  // (Owner's own « Soie Armani » is the one exception: Abdullah, 18 Dec 2026; src/core/fabric-family.ts ALLOWED_MARK_NAMES)
  const marks = pub.filter(f => /valentino|j[oa]u?w?hara|armani|فالنتينو|جوهر|[أا]رماني/i.test(withoutAllowedMarks(readFileSync(f, 'utf8'))));
  assert.deepEqual(marks, [], 'no public file names a registered fabric mark');
  const polyFamily = pub.filter(f => /data-list="family:privmat"|>Privmat<\/a><\/li>|"name":"Privmat"/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(polyFamily, [], 'no « Privmat » family on the shop');
});

test('A8: a product appears in its family by itself; staff may add a family; the praise is honest; many photos at once', async () => {
  const { publicDesign, designToProduct, bakedMediaUrl, emptyDesign } = await import('../src/core/design.ts');
  const { praiseOk } = await import('../src/worker/praise.ts');
  const { MAX_COLOURS } = await import('../src/worker/designs.ts');
  const fx = JSON.parse(readFileSync('tests/fixtures/omega/catalogue.json', 'utf8')) as { designs: Parameters<typeof designToProduct>[0][] };
  const d0 = fx.designs[0];
  assert.equal(designToProduct(d0, bakedMediaUrl)!.family, undefined, 'no family chosen: the public family comes from the material');
  assert.equal(designToProduct({ ...d0, family: 'Velours' }, bakedMediaUrl)!.family, 'velours');
  const own = designToProduct({ ...d0, family: 'Ma soie' }, bakedMediaUrl)!;
  assert.equal(own.family, 'ma-soie'); assert.equal(own.familyName, 'Ma soie');
  const rec = { id: '00000000-0000-4000-8000-000000000001', reference: 'AT-000001', updated: '', published: true, draft: { ...emptyDesign(), family: 'johara' } };
  assert.equal(publicDesign(rec, []).family, 'family-8', 'the family travels with the published design, as its neutral key');
  assert.ok(praiseOk('Un tissu doux et facile à coudre, agréable à porter au quotidien.', ''));
  assert.ok(!praiseOk('Un privmat doux et facile à coudre, agréable à porter au quotidien.', ''), '« Privmat » is never public (5 Dec 2026)');
  assert.ok(praiseOk('Une laize de 150 cm, pratique pour une robe ample.', '150'));
  for (const bad of ['Un tissu fabriqué en Italie, doux et fluide.', 'Certifié OEKO-TEX, ce coton est très agréable.', 'Un poids de 120 g/m² idéal pour les robes.', 'Le meilleur tissu pour vos robes d’été.', 'Une laize de 150 cm, pratique pour une robe ample.', 'Texte rédigé par IA pour ce tissu doux.', 'نسيج خفيف صنع في تركيا للفساتين.'])
    assert.ok(!praiseOk(bad, ''), bad);
  assert.equal(MAX_COLOURS, 80, '60 to 70 photos fit in one product');
  const adminJs = walk(join(OUT, 'js')).filter(f => /admin/.test(f)).map(f => readFileSync(f, 'utf8')).join('');
  assert.match(adminJs, /name="many" type="file" multiple/, 'one picker takes many photos at once');
  assert.match(adminJs, /name="familyPick" required/, 'the family comes first');
  assert.match(adminJs, /\/praise/, 'the AI draft of the praise');
});
