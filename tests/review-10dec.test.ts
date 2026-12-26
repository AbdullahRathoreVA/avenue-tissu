// The finisher's review of Owner's orders of 10 Dec 2026 (fabric first, the menu by material, the Déstockage, offer names):
// each finding reproduced by a failing test first, then fixed at its root.
//   R1  the advisor: an answer with a regulated word is refused (liquidation always, soldes outside a real « soldes »
//       operation), and a fabric in Déstockage is named so on its catalogue line, in the shop's own word
//   R2  a Déstockage never raises a price: it must be below what the fabric sells at today (the Christmas price included)
//   R3  only the server's own Déstockage offer reprices a real fabric (an offer kept in a browser cannot)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { system, check } from '../src/worker/chat.ts';
import { CLEARANCE_NAMES, clearanceAsOffers, clearanceProblems, vetClearance, type ClearanceProduct } from '../src/core/clearance.ts';
import { effective } from '../src/core/offers.ts';
import type { Collection, ProductPublic } from '../src/core/types.ts';

const OUT = '.real-test/rev10';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const cat = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8')) as { products: ProductPublic[] };
const real = cat.products.filter(p => p.real);
test.after(() => rmSync(OUT, { recursive: true, force: true }));

test('R1: the advisor never uses a regulated word, and names a fabric in Déstockage with the shop’s own word', () => {
  for (const [l, a] of [['fr', 'Ce tissu est en liquidation, profitez-en.'], ['es', 'Esta tela está en liquidación.'], ['it', 'Questo tessuto è in svendita.'],
    ['de', 'Dieser Stoff ist im Räumungsverkauf.'], ['ar', 'هذا القماش ضمن تصفية المخزون.']] as const)
    assert.equal(check(a, cat.products, l).ok, false, a);
  // « soldes » only while a real « soldes » operation runs (the season engine's legal sales)
  assert.equal(check('Ce tissu fait partie des soldes.', cat.products, 'fr').ok, false);
  assert.equal(check('Ce tissu fait partie des soldes.', cat.products, 'fr', [], true).ok, true);
  assert.equal(check('Ce tissu est en liquidation.', cat.products, 'fr', [], true).ok, false, 'liquidation: never');
  // ordinary words stay allowed
  assert.equal(check('Ce tissu est très demandé, il est presque épuisé.', cat.products, 'fr').ok, true);
  // the catalogue line says the fabric is in Déstockage, in the page's own word, and that the shown price is the price paid
  const p = real[0], dst = clearanceAsOffers([{ id: p.id, minor: p.priceMinor - 10 }]);
  const priced = cat.products.map(x => x.real ? effective(x, dst, '2026-12-10') : x);
  for (const l of ['fr', 'en', 'ar'] as const) {
    const line = system(priced, [], l, 'FR', '2026-12-10').split('\n').find(x => x.startsWith(`${p.id} |`)) || '';
    assert.ok(line.includes(CLEARANCE_NAMES[l]), `${l}: ${line}`);
    assert.match(line, /price shown is the price paid/);
  }
  const other = system(priced, [], 'fr', 'FR', '2026-12-10').split('\n').find(x => x.startsWith(`${real[1].id} |`)) || '';
  assert.ok(!other.includes(CLEARANCE_NAMES.fr), 'a fabric not in Déstockage is not called so');
});

const fab = (o: Partial<ClearanceProduct> = {}): ClearanceProduct => ({ name: 'Ondes', normal: 375, costMinor: 200, colours: [{ id: 'at-000001-01', normal: 375 }], hist: [], ...o });
const confirmed = { 'at-000001': { day: '2026-12-01', costMinor: 200 } };
test('R2: a Déstockage price must be below what the fabric sells at today, Christmas price included', () => {
  const products = new Map([['at-000001', fab({ selling: 270 })]]);
  const e = { id: 'at-000001', minor: 350, since: '2026-12-10' };
  assert.match(clearanceProblems([e], undefined, { today: '2026-12-10', products, checked: confirmed }).join(' '), /Christmas price/);
  assert.deepEqual(vetClearance([e], '2026-12-10', products, confirmed), [], 'an entry saved before the Christmas price is not applied above it');
  // below the Christmas price: allowed
  assert.deepEqual(clearanceProblems([{ ...e, minor: 250 }], undefined, { today: '2026-12-10', products, checked: confirmed }), []);
  // with no Christmas price, the normal price is the bar, as before
  assert.deepEqual(clearanceProblems([e], undefined, { today: '2026-12-10', products: new Map([['at-000001', fab()]]), checked: confirmed }), []);
});

test('R3: only the server’s Déstockage reprices a real fabric', () => {
  const p = real[0];
  const forged: Collection = { id: 'my-offer', name: { fr: 'X' }, active: true, order: 1, productIds: [], nav: false, clearance: { [p.id]: { minor: 10 } } };
  assert.equal(effective(p, [forged], '2026-12-10').priceMinor, p.priceMinor, 'a stray clearance map changes nothing');
  assert.equal(effective(p, [{ ...forged, real: true }], '2026-12-10').priceMinor, p.priceMinor, 'not the Déstockage id');
  assert.equal(effective(p, clearanceAsOffers([{ id: p.id, minor: p.priceMinor - 10 }]), '2026-12-10').priceMinor, p.priceMinor - 10);
});

test('R4: the Déstockage record is written in the same transaction as the settings, with the owner’s no-cost tick', async () => {
  const { d1 } = await import('../scripts/d1-local.ts');
  const { saveSettings } = await import('../src/worker/shop.ts');
  const { clearanceLog } = await import('../src/worker/prices.ts');
  const { SHOP_SETTINGS_DDL, DEFAULT_SHOP_SETTINGS } = await import('../src/core/shop-settings.ts');
  const db = d1();
  await db.exec(SHOP_SETTINGS_DDL);
  const before = { ...DEFAULT_SHOP_SETTINGS }, after = { ...before, clearance: [{ id: 'at-000001', minor: 300, since: '2026-12-10', noCost: { day: '2026-12-10', minor: 300 } }] };
  assert.equal(await saveSettings(db, before, after, '2026-12-10T10:00:00.000Z', null), true);
  const log = await clearanceLog(db);
  assert.equal(log.length, 1);
  assert.equal(log[0].action, 'in');
  assert.deepEqual(log[0].noCost, { day: '2026-12-10', minor: 300 }, 'the tick is kept in the record');
  // a save that loses to one made meanwhile writes neither the settings nor a record row
  const out = { ...after, clearance: [] };
  assert.equal(await saveSettings(db, after, out, '2026-12-10T11:00:00.000Z', 'not-the-stored-version'), false);
  assert.equal((await clearanceLog(db)).length, 1, 'no record of a change that did not happen');
  assert.equal(await saveSettings(db, after, out, '2026-12-10T11:00:00.000Z', '2026-12-10T10:00:00.000Z'), true);
  const log2 = await clearanceLog(db);
  assert.deepEqual(log2.map(r => r.action), ['out', 'in']);
  assert.deepEqual(log2[0].noCost, { day: '2026-12-10', minor: 300 }, 'taking it out keeps the tick it had');
});

test('R5: llms.txt follows the Déstockage live: the clearance price while in it, the regular price after, never a stale base for a sale', async () => {
  const { rewriteLlms } = await import('../src/worker/llms.ts');
  const built = '- [Fraises](https://avenuetissu.com/en/fabric/strawberries/): 150 cm wide, 3.75 EUR per metre, 5 colourways\n- [Pois](https://avenuetissu.com/en/fabric/dots/): 150 cm wide, 3.75 EUR per metre, 4 colourways\n';
  const slugs = new Map([['strawberries', 'at-000001'], ['dots', 'at-000002']]);
  const inIt = rewriteLlms(built, slugs, [], { 'at-000001': { minor: 300 }, 'at-000002': { minor: 280, colours: ['at-000002-01'] } });
  assert.match(inIt, /strawberries\/\): 150 cm wide, 3\.00 EUR per metre \(Clearance; the price shown is the price paid\)/);
  assert.match(inIt, /dots\/\): 150 cm wide, 3\.75 EUR per metre \(some colours in Clearance at 2\.80 EUR per metre/);
  // taken out and later in a sale: the sale is computed from the regular price the build wrote, never from 3.00
  const later = rewriteLlms(built, slugs, [{ id: 'j', name: '−20 %', from: '2027-01-30', to: '2027-02-12', pct: 20, ids: ['at-000001'] }]);
  assert.match(later, /3\.00 EUR per metre until 2027-02-12 \(−20 % off the normal 3\.75 EUR\)/);
  assert.equal(rewriteLlms(built, slugs, []), built);
});

test('R6: analytics name what the visitor looked at: the sewing idea and the fabric are two events (fabric first since 10 Dec)', async () => {
  const { pictureEvent, SHOP_EVENTS, LABELLED_EVENTS } = await import('../src/core/tracking.ts');
  const { KINDS } = await import('../src/worker/visits.ts');
  // read after the click's own handler ran: the bubble pressed means the model is now shown
  assert.equal(pictureEvent({ bubble: 'true' }), 'view_sewing_idea');
  assert.equal(pictureEvent({ bubble: 'false' }), 'view_real_photo');
  // the product page's jump button reads « Voir le tissu » once the model is shown
  assert.equal(pictureEvent({ jumpOnIdea: true }), 'view_sewing_idea');
  assert.equal(pictureEvent({ jumpOnIdea: false }), 'view_real_photo');
  assert.equal(pictureEvent({ view: 'worn' }), 'view_sewing_idea');
  assert.equal(pictureEvent({ view: 'fabric' }), 'view_real_photo');
  assert.equal(pictureEvent({ thumbIdea: true }), 'view_sewing_idea');
  assert.equal(pictureEvent({ thumbIdea: false }), 'view_real_photo');
  assert.ok((SHOP_EVENTS as readonly string[]).includes('view_sewing_idea') && LABELLED_EVENTS.includes('view_sewing_idea'));
  assert.ok((KINDS as readonly string[]).includes('view_sewing_idea'), 'the server stores it');
  assert.match(readFileSync('src/client/admin-visitors.ts', 'utf8'), /view_sewing_idea: 'Looked at the sewing idea'/);
  const m = readFileSync('src/client/measure.ts', 'utf8');
  assert.match(m, /pictureEvent\(\{ bubble:/);
  assert.doesNotMatch(m, /\[data-mp-bubble\]\[aria-pressed="true"\]/, 'no longer counts the model as the fabric');
});

test('R7: each language’s own name for the family: the material label, single-word searches, the blog guides', async () => {
  const { parse } = await import('../src/core/search.ts');
  const { DICTS } = await import('../src/data/load.ts');
  // the material label wherever a search, a chip or the advisor names it: the family's own name in the page's language
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) assert.equal(DICTS[l]['mat.peachskin'], DICTS[l]['type.peach'], l);
  // one word of the family's name finds it, and « melocotón » is never read as cotton
  for (const q of ['melocotón', 'pêche', 'Pfirsich', 'pesca', 'خوخ', 'الخوخ', 'peach', 'piel de melocotón', 'Pfirsichhaut', 'جلد الخوخ']) {
    const ids = (parse(q) as { concepts: { id: string }[] }).concepts.map(c => c.id);
    assert.deepEqual(ids, ['peach'], `${q}: ${ids}`);
  }
  // the blog's print guides name the family in the page's language (no « Peach » outside English)
  const guide = readFileSync('src/journal/guide.ts', 'utf8');
  assert.doesNotMatch(guide, /appartient à Peach|pertenece a Peach|gehört zu Peach|appartiene a Peach|من Peach/);
});

test('R8: two test files that need the demo build at the same moment both get a whole one (fresh checkout)', async () => {
  const { spawn } = await import('node:child_process');
  const { existsSync, rmSync, readdirSync } = await import('node:fs');
  const out = '.real-test/race-dist';
  rmSync(out, { recursive: true, force: true });
  const run = () => new Promise<number>(ok => spawn(process.execPath, ['--no-warnings', '-e', `import('./tests/dist.ts').then(m => m.ensureBuilt(${JSON.stringify(out)}))`], { stdio: 'ignore' }).on('exit', c => ok(c ?? 1)));
  assert.deepEqual(await Promise.all([run(), run()]), [0, 0]);
  assert.ok(existsSync(`${out}/data/catalog.json`) && existsSync(`${out}/index.html`));
  assert.ok(!readdirSync('.real-test').some(f => f.startsWith('build-')), 'no leftover folder');
  rmSync(out, { recursive: true, force: true });
});
