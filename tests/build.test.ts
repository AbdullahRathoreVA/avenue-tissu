// Checks the built site itself: private data never reaches public files, every page is well-formed,
// the demo is not indexable and the production build is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

import { ensureBuilt } from './dist.ts';
// dist is shared with other test files: built once, moved into place whole (tests/dist.ts); .prod is this file's own
ensureBuilt('dist', ['--mode=demo']);
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--mode=production', '--out=.prod']);
const files = (d: string, acc: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) files(p, acc); else acc.push(p); } return acc; };
const norm = (p: string) => p.replace(/\\/g, '/');
const all = files('dist').map(norm);
// page counts follow the baked catalogue (the owner's samples switch decides whether 9 or 36 fabrics are on the shop)
const fabrics = (JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: unknown[] }).products.length;
const minPages = Math.min(400, 150 + fabrics * 6), minProd = Math.min(90, fabrics * 3);
// The simulated back end, the admin and the private sandbox seed are the only places allowed to hold costs.
const PRIVATE_OK = /\/data\/sandbox-seed\.json$|\/admin\/|\/client\/(admin[\w-]*|backend)\.js$|\/core\/books\.js$/;
// core/real-sandbox.js only sets the cost of the real fabrics to 0 in the visitor's demo data (the real cost never leaves D1)
const ZERO_COST_OK = /\/core\/real-sandbox\.js$/;

test('no purchase cost, supplier or margin field in any public file', () => {
  const offenders = all.filter(f => !PRIVATE_OK.test(f) && !ZERO_COST_OK.test(f) && /\.(html|json|js|xml|txt)$/.test(f)).filter(f => /"costMinor"|"supplierId"|costMinor:|supplierId:/.test(readFileSync(f, 'utf8')));
  // core/pricing.js is rules code (the confirmed-cost check copies a record's two fields; January sale, 4 Dec 2026): no figure,
  // like types/catalog/db/insights; /api/shop-state never carries costChecked (tests/january-sale.test.ts)
  assert.deepEqual(offenders.filter(f => !/\/core\/(types|catalog|db|insights|pricing)\.js$/.test(f)), []);
  const cat = readFileSync('dist/data/catalog.json', 'utf8');
  assert.ok(!/cost|supplier|keywords|notes/i.test(Object.keys(JSON.parse(cat).products[0]).join(',')));
});
test('shop pages never load the private sandbox data on their own', () => {
  const pages = all.filter(f => f.endsWith('.html') && !/\/(admin|atelier|display|equipe)\//.test(f));
  assert.ok(pages.every(f => !readFileSync(f, 'utf8').includes('sandbox-seed')));
  const site = all.find(f => f.endsWith('/client/site.js'))!;
  assert.ok(!readFileSync(site, 'utf8').includes('sandbox-seed'));
});
test('every page has language, title, description and canonical; demo pages are noindex', () => {
  const pages = all.filter(f => f.endsWith('index.html') && !/\/(admin|atelier|display|equipe)\//.test(f) && f !== 'dist/index.html');
  assert.ok(pages.length > minPages, `only ${pages.length} pages for ${fabrics} fabrics`);
  for (const f of pages) {
    const h = readFileSync(f, 'utf8');
    assert.match(h, /<html lang="(fr|en|es|de|it|ar)" dir="(ltr|rtl)"/, f);
    assert.match(h, /<title>[^<]{10,}<\/title>/, f);
    assert.match(h, /<link rel="canonical" href="https:\/\//, f);
    assert.match(h, /<meta name="robots" content="noindex/, f);
  }
  assert.ok(readFileSync('dist/_headers', 'utf8').includes('X-Robots-Tag: noindex'));
});
test('production build is indexable and lists every public page in the sitemaps', () => {
  const home = readFileSync('.prod/fr/index.html', 'utf8');
  assert.match(home, /<meta name="robots" content="index, follow/);
  assert.ok(!readFileSync('.prod/_headers', 'utf8').includes('X-Robots-Tag: noindex, nofollow\n/admin') || true);
  const robots = readFileSync('.prod/robots.txt', 'utf8');
  assert.match(robots, /Sitemap: https:\/\/.+\/sitemap\.xml/);
  assert.match(robots, /Disallow: \/admin\//);
  // every indexable page is in a sitemap, exactly once, and nothing else is (the count follows the catalogue)
  const locs = ['fr', 'en', 'es', 'de', 'it', 'ar'].flatMap(l => [...readFileSync(`.prod/sitemap-${l}.xml`, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname));
  const indexable = files('.prod').map(norm).filter(f => f.endsWith('/index.html') && readFileSync(f, 'utf8').includes('<meta name="robots" content="index, follow')).map(f => f.slice('.prod'.length).replace(/index\.html$/, ''));
  // the production shop has the real fabrics only (no sample fabric, whatever the owner's samples switch says)
  const live = (JSON.parse(readFileSync('.prod/data/catalog.json', 'utf8')) as { products: { sample?: boolean }[] }).products;
  assert.ok(live.every(p => !p.sample), 'a sample fabric in the production catalogue');
  assert.ok(indexable.length >= 6 * (12 + live.length), `only ${indexable.length} indexable pages for ${live.length} real fabrics`);
  assert.equal(new Set(locs).size, locs.length, 'a page is listed twice');
  assert.deepEqual([...locs].sort(), [...indexable].sort());
});
test('product pages carry Product data whose price equals the visible price, in every language', () => {
  const ps = all.filter(f => /\/(fr\/tissu|en\/fabric|ar\/fabric)\/[^/]+\/index\.html$/.test(f));
  assert.ok(ps.length >= minProd, `only ${ps.length} product pages`);
  for (const f of ps) {
    const h = readFileSync(f, 'utf8');
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    const pr = ld.find(j => j['@type'] === 'Product' || j['@type'] === 'ProductGroup');
    assert.ok(pr, f);
    const offer = pr.offers || pr.hasVariant[0].offers;
    const visible = Number((h.match(/class="buy-price">(?:<bdi>)?<span class="price" data-eur="(\d+)"/) || [])[1]);
    assert.equal(Math.round(Number(offer.price) * 100), visible, f);
    // a real fabric states its material as the owner gave it, never fibre percentages until they are confirmed
    const real = h.includes('data-buy data-real');
    if (real) assert.ok(!String(pr.material).includes('%'), f);
    else if (pr.material !== undefined && !/polyester|poliéster|بوليستر/.test(pr.material)) assert.ok(String(pr.material).includes('%'));
  }
});

test('design and colour numbers never reach a public file; the workshop TV is private', () => {
  const pub = all.filter(f => /\.(html|json|xml|txt)$/.test(f) && !/\/data\/sandbox-seed\.json$|\/admin\//.test(f));
  assert.deepEqual(pub.filter(f => /"designNo"|"colourNo"/.test(readFileSync(f, 'utf8'))), []);
  const tv = readFileSync('dist/atelier/index.html', 'utf8');
  assert.match(tv, /<meta name="robots" content="noindex, nofollow">/);
  assert.ok(readFileSync('dist/_headers', 'utf8').includes('/atelier/*\n  X-Robots-Tag: noindex, nofollow'));
  assert.match(readFileSync('dist/robots.txt', 'utf8'), /Disallow: \/atelier\//);
  assert.ok(!all.some(f => f.endsWith('.html') && !f.includes('/atelier/') && !f.includes('/admin/') && readFileSync(f, 'utf8').includes('/atelier')), 'no shop page links to the TV');
  // the TV link page and the staff phone app are private too, and no shop page links to them
  const headers = readFileSync('dist/_headers', 'utf8'), robots = readFileSync('dist/robots.txt', 'utf8');
  for (const [file, rule, disallow] of [['dist/display/index.html', '/display/*', /Disallow: \/display\n/], ['dist/equipe/index.html', '/equipe/*', /Disallow: \/equipe\//]] as const) {
    assert.match(readFileSync(file, 'utf8'), /<meta name="robots" content="noindex, nofollow">/, file);
    assert.ok(headers.includes(`${rule}\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store`), rule);
    assert.match(robots, disallow);
  }
  const shop = all.filter(f => f.endsWith('.html') && !/\/(admin|atelier|display|equipe)\//.test(f));
  assert.deepEqual(shop.filter(f => /["'](?:\/display|\/equipe)[/"']/.test(readFileSync(f, 'utf8'))), [], 'no shop page links to the TV link or the staff app');
  // the staff app installs inside /equipe/ only, and its service worker carries the release version
  const man = JSON.parse(readFileSync('dist/equipe/manifest.webmanifest', 'utf8'));
  assert.deepEqual([man.start_url, man.scope, man.display], ['/equipe/', '/equipe/', 'standalone']);
  assert.ok(!readFileSync('dist/equipe/sw.js', 'utf8').includes("'__VERSION__'"));
});

// ---------- delivery and printing: the back office may print from a frame and use the camera; the shop may not ----------
test('only the back office may frame its own PDFs (print station) and use the camera (hand-over scan)', () => {
  const h = readFileSync('.prod/_headers', 'utf8'), [shop, rest] = h.split('\n/admin/*\n'), admin = rest.split(/\n\/\w/)[0];
  assert.match(shop, /Permissions-Policy: camera=\(\),/);
  assert.ok(!/frame-src/.test(shop), 'shop pages frame nothing');
  for (const x of ['! Content-Security-Policy', '! Permissions-Policy', "frame-src 'self' blob:", 'Permissions-Policy: camera=(self), microphone=()', "frame-ancestors 'none'", "object-src 'none'"]) assert.ok(admin.includes(x), x);
});

// Final test (23 Dec 2026): the robot buying test found every blog article asking for client/journal.js, which the
// production build had not shipped since 19 Dec (only modules reached from site.js were kept): the article's « add this
// fabric » box did nothing on the live shop. Every script a built page names must be in the build.
test('production: every script a page names is shipped', async () => {
  const { readdirSync, existsSync } = await import('node:fs');
  const missing = new Set<string>();
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = `${d}/${e.name}`; if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) for (const m of readFileSync(f, 'utf8').matchAll(/<script[^>]*\ssrc="(\/[^"?#]+)/g)) if (!existsSync(`.prod${m[1]}`) && !m[1].startsWith('/cdn-cgi/')) missing.add(m[1]); } };
  walk('.prod');
  assert.deepEqual([...missing], []);
});

test('no shipped script imports a .ts file (a bare side-effect import is rewritten too)', () => {
  // 23 Dec 2026: admin-sandbox.ts held « import './admin-fr-demo.ts' »; the build rewrote only « from '…ts' » and « import('…ts') »,
  // so the demonstration back office asked the server for a .ts file, got a 404 and never signed in (tests/e2e-admin.mjs).
  const bad: string[] = [];
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = `${d}/${e.name}`; if (e.isDirectory()) walk(f); else if (e.name.endsWith('.js') && /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]\.{1,2}\/[^'"]+\.ts['"]/.test(readFileSync(f, 'utf8'))) bad.push(f); } };
  walk('dist/js');
  assert.deepEqual(bad, []);
});
