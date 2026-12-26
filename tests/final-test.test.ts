// Final test, 22 Dec 2026 (memory: avenue-tissu-final-test). One test per rule the run added.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONES, FLOATERS } from '../src/client/keep-clear.ts';

test('point 1: the season timer and the advisor button do not blink down a fabric list', () => {
  const zones = ZONES.split(',').map(s => s.trim());
  // a zone that repeats on every row of a list makes a fixed corner element go out and come back on every row
  for (const z of ['.card-body', '.card', '.grid', '.card-media']) assert.ok(!zones.includes(z), `${z} is not a keep-clear zone`);
  // what a visitor taps or types in still gets the corner to itself
  for (const z of ['.mp-nav', '.buy .qty', '.buy-actions', '.filters']) assert.ok(zones.includes(z), `${z} stays a zone`);
  assert.match(FLOATERS, /\.ev-timer/);
});

// ---------- CI (22 Dec 2026): a snapshot whose lists arrived as text stops the pull with a clear message ----------
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

test('pull-real names a damaged snapshot instead of crashing on it, and writes nothing', () => {
  const dir = resolve('.real-test/final-pull'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const file = join(dir, 'copy.sqlite'), db = new DatabaseSync(file);
  db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  const ins = db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)');
  // what SQLite 3.54 stored before the seed wrapped its subqueries in json(): the list as a quoted string
  ins.run('a', 'AT-000001', '{}', '2026-12-01', JSON.stringify({ id: 'a', ref: 'AT-000001', name: 'Alpha', colours: [{ id: 'c', name: 'Rouge', images: '[]' }] }));
  db.close();
  let err = '';
  try { execFileSync(process.execPath, ['--no-warnings', 'scripts/pull-real.ts', `--sqlite=${file}`, `--out=${join(dir, 'out')}`], { stdio: 'pipe' }); } catch (e) { err = String((e as { stderr?: Buffer }).stderr || ''); }
  assert.match(err, /AT-000001[^\n]*images[^\n]*not a list/, 'the message names the fabric and what is wrong');
  assert.doesNotMatch(err, /TypeError|is not iterable/, 'no crash');
  rmSync(dir, { recursive: true, force: true });
});

// ---------- the checkout never falls back to an order request because the shop's state came late (22 Dec 2026) ----------
import { readFileSync } from 'node:fs';
import { decidePayMode } from '../src/client/pay-mode.ts';

test('card payment: a slow or lost answer never turns the checkout into an order request', () => {
  // the server answered: its word decides
  assert.equal(decidePayMode({ answer: { checkout: 'live' }, production: true }), 'live');
  assert.equal(decidePayMode({ answer: { checkout: 'test' }, production: false }), 'test');
  assert.equal(decidePayMode({ answer: {}, production: true }), null, 'card payment really closed: the order request');
  assert.equal(decidePayMode({ answer: {}, production: true, forced: 'card' }), null, 'a fresh answer beats an older note');
  // no answer (the 3-second read was cancelled on a slow line): the real shop shows card payment; the server decides at the pay step
  assert.equal(decidePayMode({ answer: null, production: true }), 'live');
  assert.equal(decidePayMode({ answer: null, production: true, remembered: {} }), 'live');
  // what the server itself said at the pay step, kept for the reload
  assert.equal(decidePayMode({ answer: null, production: true, forced: 'request' }), null);
  assert.equal(decidePayMode({ answer: null, production: true, forced: 'card' }), 'live');
  // the demonstration build keeps its own checkout unless a state says otherwise
  assert.equal(decidePayMode({ answer: null, production: false }), null);
  assert.equal(decidePayMode({ answer: null, production: false, remembered: { checkout: 'test' } }), 'test');
  const js = readFileSync('src/client/pages.ts', 'utf8');
  assert.match(js, /decidePayMode\(/, 'the checkout uses the rule');
  assert.match(js, /status === 409 && j\.error === 'card'\) \{ noteMode\('card'\)/, 'the server refused a request because card payment is open: the reload opens card payment');
  assert.match(js, /status === 503 && j\.error === 'payment is not open'\) \{ noteMode\('request'\)/, 'the server says card payment is closed: the reload asks for an order request');
});

// ---------- CI audit (22 Dec 2026): two things a build without fabrics showed ----------
import { auditSite, type Facts } from '../src/core/audit.ts';

test('audit: the empty Déstockage page is kept out of search by design and is not an error; any other public noindex still is', () => {
  const page = (url: string, kind: string, robots: string): Facts => ({ url, lang: 'fr', dir: 'ltr', title: 't', desc: 'd', canonical: 'https://x' + url, robots, hreflang: [], h1: 1, imgs: 0, imgsNoAlt: 0, imgsNoSize: 0, jsonld: [], jsonldErr: 0, links: [], ogSite: 'x', words: 200, facts: false, questions: 0, dated: false, visiblePrice: null, page: kind });
  const r = auditSite([page('/fr/destockage/', 'clearance', 'noindex, nofollow'), page('/fr/tissus/', 'listing', 'noindex, nofollow'), page('/fr/', 'home', 'index, follow')], { mode: 'production', base: 'https://x', robots: '', sitemap: [], llms: true, langs: ['fr'], langStatus: {}, history: 0, perf: null } as never);
  const ids = r.issues.filter(i => i.id === 'noindex').map(i => i.url);
  assert.deepEqual(ids, ['/fr/tissus/']);
});

test('the « Nouveautés » link is written only while that page exists (a fabric marked new)', () => {
  const s = readFileSync('src/views/site.ts', 'utf8');
  assert.equal((s.match(/path\(l, 'collections', 'nouveautes'\)/g) || []).length, 1, 'one place writes the address');
  assert.match(s, /const newLi = \(c: Ctx[^\n]*c\.products\.some\(p => p\.isNew[^\n]*path\(l, 'collections', 'nouveautes'\)/, 'and only when a fabric is new');
  assert.equal((s.match(/\$\{newLi\(c\)\}/g) || []).length, 3, 'menu, drawer and footer use it');
});

// ---------- delivery (22 Dec 2026): the Paris date picks the price row everywhere; a confirmed postage is not an estimate ----------
import { DEFAULT_DELIVERY } from '../src/core/shipping.ts';

test('delivery: pages and checkout pick the price row by the Paris date, as the server does, and follow the date when it changes', async t => {
  const { checkoutOptions } = await import('../src/client/delivery-quote.ts');
  const row = (validFrom: string, priceMinor: number) => ({ id: `home-FR-30000-${validFrom}`, service: 'home' as const, zone: 'FR', maxGrams: 30000, priceMinor, validFrom });
  const cfg = { ...DEFAULT_DELIVERY, prices: [row('2026-01-01', 500), row('2027-01-01', 600)] };
  const lines = [{ unit: 'm' as const, qty: 1, gsm: 150, widthCm: 150, totalMinor: 1000, onSale: false }];
  const price = () => checkoutOptions(cfg as never, lines, 'FR', '75001', true).options.find(o => o.service === 'home')?.regularMinor;
  // 00:30 in Paris on 1 January is still 31 December in UTC
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-31T23:30:00Z') });
  assert.equal(price(), 600, 'the 2027 grid from midnight in Paris');
  t.mock.timers.setTime(Date.parse('2026-12-31T22:30:00Z'));
  assert.equal(price(), 500, 'the 2026 grid until then');
  t.mock.timers.reset();
  const src = (f: string) => readFileSync(f, 'utf8');
  for (const f of ['src/client/delivery-quote.ts', 'src/client/delivery-shop.ts', 'src/client/pages.ts', 'src/client/pdp.ts'])
    assert.doesNotMatch(src(f).replace(/now: new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/, ''), /day[^\n]{0,40}new Date\(\)\.toISOString\(\)\.slice\(0, 10\)|today = \(\) => new Date\(\)\.toISOString/, `${f} does not take the UTC date for a delivery price`);
  assert.match(src('src/worker/delivery.ts'), /day: parisDay\(\), confirmed: cfg\.confirmed/, 'the public delivery data carries the Paris date');
  const shop = src('src/client/delivery-shop.ts');
  assert.match(shop, /d\.day !== today\(\)/, 'a document kept from another day is asked again');
  assert.match(shop, /export function watchDay\(/, 'an open tab redraws its postage when the Paris date changes');
});

test('basket: a confirmed postage is shown as the amount, not as an estimate', () => {
  const js = readFileSync('src/client/pages.ts', 'utf8');
  assert.match(js, /sure = !!cfg && A\.isConfirmed\(cfg\)/);
  assert.match(js, /sure \? '' : esc\(t\('at\.estimLabel'\)\)/, 'no « Estimation » label once the prices are confirmed');
  assert.match(js, /t\(opt && !sure \? 'at\.totalEst' : 'cart\.total'\)/, '« Total », not « Total estimé »');
  assert.match(js, /sure \? '' : `<p class="note">\$\{esc\(t\('at\.estNote'\)\)\}<\/p>`/, 'no « the exact amount appears at the order step » line');
});

// ---------- honest wording (23 Dec 2026) ----------
import { materialOf } from '../src/views/site.ts';
import { newestOnly } from '../src/core/catalog.ts';

test('a fabric stated as silk without a confirmed composition is not labelled « Soie » as its material', () => {
  const c = { lang: 'fr', t: (k: string) => ({ 'mat.silk': 'Soie', 'mat.satin': 'Satin' } as Record<string, string>)[k] || k } as never;
  assert.equal(materialOf({ material: 'silk', composition: [], compositionConfirmed: false } as never, c), 'Satin');
  assert.equal(materialOf({ material: 'silk', composition: [['silk', 100]], compositionConfirmed: true } as never, c), 'Soie');
  assert.equal(materialOf({ material: 'satin' } as never, c), 'Satin');
  assert.match(readFileSync('src/views/site.ts', 'utf8'), /shownMaterial\(p\) !== p\.material \? row\('pdp\.composition', esc\(t\('pdp\.compToCome'\)\)\)/, 'and the page says its composition is being confirmed');
});

test('« Nouveau » marks the newest lot only (12 fabrics), not the whole shop', () => {
  const ps = Array.from({ length: 30 }, (_, i) => ({ id: 'p' + i, isNew: true, createdAt: `2026-12-${String(1 + (i % 20)).padStart(2, '0')}`, ref: `AT-${String(i + 1).padStart(6, '0')}` }));
  const out = newestOnly(ps as never, 12);
  assert.equal(out.filter(p => p.isNew).length, 12);
  assert.ok(out.filter(p => p.isNew).every(p => p.createdAt >= '2026-12-10'), 'the latest by date, then by number');
  assert.equal(out.length, 30);
  assert.equal(newestOnly(ps.slice(0, 5) as never, 12).filter(p => p.isNew).length, 5);
  assert.match(readFileSync('scripts/build.ts', 'utf8'), /newestOnly\(/);
});

test('the shop promises on a page only what the page shows (no weight), and a card reads « N° 10 · 9 coloris »', () => {
  for (const l of ['fr', 'en', 'de', 'es', 'it', 'ar']) assert.doesNotMatch(readFileSync(`src/i18n/${l}.ts`, 'utf8').match(/'promise\.1': [^\n]*?(?=, 'promise\.2')/)![0], /poids|weight|Gewicht|peso|الوزن/, l);
  assert.match(readFileSync('src/views/site.ts', 'utf8'), /\$\{plaque\(p, c\)\}<span class="sr"> · <\/span>\$\{esc\(c\.t\('card\.colours'/);
});

// ---------- accounts follow-ups (owner, 23 Dec 2026): profit per product, the whole accounts as one true PDF ----------
test('profit per product: invoice lines grouped by item number, metres and pieces apart, cost known or said missing', async () => {
  const { profitByProduct, productLinesOf } = await import('../src/core/ledger.ts');
  const cost = (ref: string) => ({ 'AT-000010': 400, 'AT-000020': 1500 } as Record<string, number>)[ref] ?? null;
  const lines = [
    ...productLinesOf([{ label: 'Velours uni', detail: 'Bordeaux · AT-000010-03', qty: '2,50 m', htMinor: 2000 }, { label: 'Livraison Colissimo', qty: '1', unitHtMinor: null, htMinor: 575 } as never], cost),
    ...productLinesOf([{ label: 'Velours uni', detail: 'Noir · AT-000010-01', qty: '1\u00a0000,00 m', htMinor: 500000 }, { label: 'Coupon brodé', detail: 'AT-000020-02', qty: '2', htMinor: 6000 }, { label: 'Satin', detail: 'Rose · AT-000030-01', qty: '1,00 m', htMinor: 900 }], cost),
  ];
  assert.equal(lines.length, 4, 'the delivery line is not a product');
  const rows = profitByProduct(lines), by = Object.fromEntries(rows.map(r => [r.ref, r]));
  assert.deepEqual([by['AT-000010'].cm, by['AT-000010'].salesMinor, by['AT-000010'].cogsMinor, by['AT-000010'].profitMinor, by['AT-000010'].costKnown], [100250, 502000, 401000, 101000, true]);
  assert.deepEqual([by['AT-000020'].pieces, by['AT-000020'].salesMinor, by['AT-000020'].cogsMinor, by['AT-000020'].profitMinor], [2, 6000, 3000, 3000]);
  assert.deepEqual([by['AT-000030'].costKnown, by['AT-000030'].cogsMinor, by['AT-000030'].profitMinor], [false, 0, 900], 'a missing purchase price is said, never guessed');
  assert.equal(rows[0].ref, 'AT-000010', 'the most profitable product first');
});

test('the whole accounts as one PDF: every table on A4 pages, long tables continue on the next page', async () => {
  const { tablesPdf } = await import('../src/core/accounts-pdf.ts');
  const pdf = tablesPdf('Avenue Tissu · Comptes', 'au 23/12/2026', [
    { title: 'Bénéfice', head: ['Ligne', 'Montant'], right: [1], rows: [['Ventes HT', '1 000,00 €'], ['= Bénéfice net', '250,00 €']] },
    { title: 'Écritures', head: ['Date', 'Quoi', 'Montant'], right: [2], rows: Array.from({ length: 130 }, (_, i) => [`2026-12-${String(1 + i % 28).padStart(2, '0')}`, `Écriture n° ${i + 1} « é à ç »`, '12,50 €']) },
    { title: 'Vide', head: ['A'], rows: [], empty: 'Aucune ligne.' },
  ]);
  assert.ok(pdf.startsWith('%PDF-1.'));
  const pages = (pdf.match(/\/Type \/Page\b/g) || []).length;
  assert.ok(pages >= 3, `130 rows need several pages, got ${pages}`);
  assert.ok(pdf.includes('/MediaBox [0 0 595.28 841.89]') || /MediaBox \[0 0 595\.\d+ 841\.\d+\]/.test(pdf), 'A4');
});

test('the accounts page: profit per product, a Bénéfice sheet in the Excel, a whole-accounts PDF, the four examples on the first tab', () => {
  const src = readFileSync('src/client/admin-accounts.ts', 'utf8');
  assert.match(src, /data-pdf-all/, 'one button gives the whole accounts as a PDF file');
  assert.match(src, /X\.sheet\('Bénéfice'/, 'the Excel has its Bénéfice sheet');
  assert.match(src, /X\.sheet\('Bénéfice par produit'/);
  assert.match(src, /tab === 'account' \? account\(\) \+ examplePapersHtml\(\)/, 'the four example buttons are on the first tab too');
  assert.match(readFileSync('src/client/admin-delivery.ts', 'utf8'), /\/api\/handover\/cost/, 'the hand-over page has the delivery-cost field');
  // one owner: no partner, split or share anywhere on the page
  assert.doesNotMatch(src, /partenaire|associé|\bpartner [ab]\b|50 ?%/i);
});

// 23 Dec 2026: the owner ticked « Delivery prices are confirmed » on 22 Dec; the back office keeps the tick as
// { on: true, at }, and the build's snapshot looked for { confirmed: true } only, so the built pages went on as unconfirmed.
test('the delivery tick: the build reads the tick the back office writes ({ on: true }), and the older shapes', async () => {
  const { tickOn } = await import('../src/core/shipping.ts');
  assert.equal(tickOn({ on: true, at: '2026-12-22T15:03:00.000Z' }), true);
  assert.equal(tickOn({ on: false, at: '2026-12-22T15:03:00.000Z' }), false);
  assert.equal(tickOn(true), true);
  assert.equal(tickOn({ confirmed: true }), true);
  for (const v of [null, undefined, false, {}, { on: 'true' }, 'on']) assert.equal(tickOn(v), false);
  assert.match(readFileSync('scripts/pull-real.ts', 'utf8'), /tickOn\(/);
});

// ---------- the blog (owner's item 9, 23 Dec 2026): every fabric has its own praise, written from its own facts, with its
// picture; every family is praised as a cloth. Generated at build time, so a new fabric is praised at the next build. ----------
test('the blog praises every fabric: its picture, its kind of pattern, its family’s qualities, in six languages', async () => {
  const { ensureBuilt } = await import('./dist.ts');
  ensureBuilt();
  const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { defaultVariant?: string; variants: { id: string; media?: { kind: string }[] }[] }[] };
  const on = cat.products.filter(p => p.variants.length), sold = on.length, seen: number[] = [];
  // a fabric with a real photo shows it (the sample fabrics of the demonstration build have drawings only)
  const pictured = on.filter(p => ((p.variants.find(v => v.id === p.defaultVariant) || p.variants[0]).media || []).some(m => m.kind === 'photo')).length;
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const h = readFileSync(`dist/${l}/blog/index.html`, 'utf8');
    const lines = [...h.matchAll(/<p class="j-cat">([\s\S]*?)<\/p>/g)].map(m => m[1]);
    assert.equal(lines.length, sold, `${l}: one line for each fabric on sale`);
    assert.equal(lines.filter(x => /<img [^>]*alt="[^"]{8,}"[^>]*loading="lazy"/.test(x)).length, pictured, `${l}: each fabric's own picture, with its alt text`);
    for (const line of lines) assert.match(line, /<em class="j-pat">[^<]{2,}<\/em>/, `${l}: its kind of pattern`);
    const fams = [...h.matchAll(/<h3>[^<]+<\/h3><p class="j-fam">([^<]{40,})<\/p>/g)];
    assert.ok(fams.length >= 1, `${l}: each known family is praised as a cloth`);
    seen.push(fams.length);
    assert.doesNotMatch(lines.join(' '), /undefined|\[object/);
  }
  assert.equal(new Set(seen).size, 1, `the same families are praised in every language: ${seen}`);
});

// ---------- smooth lists on phones (owner's item 2: far more 3D, smooth on phones; final test, 23 Dec 2026) ----------
// Measured on a phone profile with the processor slowed four times: every card of a 132-card list carried its own
// scroll-driven 3D rise, and the list scrolled at 8 frames a second. The rise stays; only cards near the screen carry it.
test('a fabric list keeps its 3D rise, on the cards near the screen only; the corner rule searches the page when it changes', () => {
  const css = readFileSync('src/styles/site.css', 'utf8');
  assert.match(css, /\.grid>\.card[,{]/, 'cards still rise in 3D as they enter');
  assert.match(css, /\.grid\.io>\.card:not\(\.near\)\{animation:none\}/, 'a card far from the screen carries no animation');
  assert.match(css, /\.grid\.dom-ordered>\.card\{content-visibility:auto;contain-intrinsic-size:auto \d+px\}/);
  const m = readFileSync('src/client/motion.ts', 'utf8');
  assert.match(m, /export function nearCards\(/);
  assert.match(m, /IntersectionObserver/);
  assert.match(readFileSync('src/client/site.ts', 'utf8'), /m\.nearCards\(\)/);
  const kc = readFileSync('src/client/keep-clear.ts', 'utf8');
  assert.doesNotMatch(kc.slice(kc.indexOf('const check')), /for \(const el of doc\.querySelectorAll/, 'no page-wide search inside the scroll frame');
});

test('a product page says what its kind of cloth is known for, in the visitor’s language (the same words as the blog)', async () => {
  const { ensureBuilt } = await import('./dist.ts');
  ensureBuilt();
  const { FAMILY_PRAISE } = await import('../src/core/family-praise.ts');
  const { readdirSync, existsSync } = await import('node:fs');
  for (const fam of Object.values(FAMILY_PRAISE)) assert.deepEqual(Object.keys(fam).sort(), ['ar', 'de', 'en', 'es', 'fr', 'it'], 'six languages for every family');
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) {
    const dir = readdirSync(`dist/${l}`, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => `dist/${l}/${d.name}`).find(d => readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).some(s => existsSync(`${d}/${s}/index.html`) && readFileSync(`${d}/${s}/index.html`, 'utf8').includes('data-family-praise')));
    assert.ok(dir, `${l}: at least one product page carries its family's praise`);
    const pages = readdirSync(dir!, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => `${dir}/${x.name}/index.html`).filter(f => existsSync(f)).map(f => readFileSync(f, 'utf8')).filter(h => h.includes('data-family-praise'));
    const said = Object.values(FAMILY_PRAISE).map(f => f[l]);
    for (const h of pages) {
      const m = /<p data-family-praise>([^<]+)<\/p>/.exec(h);
      assert.ok(m && said.some(s => m[1].replace(/&#39;|&rsquo;/g, '’').replace(/[\u00a0\u202f]/g, ' ') === s.replace(/[\u00a0\u202f]/g, ' ')), `${l}: ${m?.[1]}`);
    }
  }
});
