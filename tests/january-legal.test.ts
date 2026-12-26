// THE INDEPENDENT LEGAL CHECKS OF THE JANUARY −20 % (4 Dec 2026: three lenses, « the law and the dates », « state, time and
// concurrency », « the visitor's side »). One test per real finding; each failed before its fix. Injected Paris days,
// synthetic price histories, the Worker over node:sqlite (scripts/d1-local.ts). Never .dev.vars, never the live D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { addDays, firstSaleDay, parisDay, parisDayEnd, parseSales, plannedProblems, plannedState, saleProblems, soldesProblem, SOLDES_WORD,
  type PlanCtx, type PlannedSale, type PriceDay, type Sale, type SaleProduct } from '../src/core/pricing.ts';
import * as pricing from '../src/core/pricing.ts';
import { salesPeriods } from '../src/config/events.ts';
import { forcedSeasonProblem, parseShopSettings, seasonEvent, seasonOpts, shopState } from '../src/core/shop-settings.ts';
import { openPaymentGate } from './seller-gate.ts';

// these tests exercise real payment: a made-up seller identity opens the go-live gate (config/legal.ts paymentGate)
openPaymentGate(); // each test file runs in its own process: nothing to undo (a root after-hook would run before the tests registered after a top-level await)

const N = 375, periods = [...salesPeriods(2026), ...salesPeriods(2027), ...salesPeriods(2028)];
const days = (from: string, n: number, o: Partial<PriceDay> = {}): PriceDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), minor: N, real: true, promo: false, ...o }));
const ck = (ids: string[], costMinor = 240, day = '2026-12-20') => Object.fromEntries(ids.map(id => [id, { day, costMinor }]));
const plan = (x: Partial<PlannedSale> = {}): PlannedSale => ({ id: 'auto-20', name: '−20 %', pct: 20, days: 14, ids: ['a'], ...x });
const prod = (hist: PriceDay[], x: Partial<SaleProduct> = {}): SaleProduct => ({ name: 'Cerises', normal: N, costMinor: 240, hist, ...x });
const sale = (x: Partial<Sale> = {}): Sale => ({ id: 'auto-20', name: '−20 %', from: '2027-01-05', to: '2027-01-18', pct: 20, ids: ['a'], ...x });

// ---------- « the law and the dates » ----------
test('L1 (blocker): a plain −20 % between 6 Jan and 2 Feb is never « soldes »: no season, no advisor wording, no forced season', async () => {
  const plain = { sales: [sale()] };
  for (const d of ['2027-01-06', '2027-01-10', '2027-01-18']) assert.notEqual(seasonEvent('auto', d, seasonOpts(plain, d)), 'sales', d);
  assert.equal(seasonEvent('auto', '2027-01-10', seasonOpts({ sales: [sale()] }, '2027-01-10')), 'newyear');
  // a real « soldes » operation: named so, inside the period, from 7 Jan (after the 08:00 opening), confirmed under L310-3
  const soldes = { sales: [sale({ name: 'Soldes d’hiver', from: '2027-01-07', to: '2027-01-20', soldesOk: '2026-12-01' })] };
  assert.equal(seasonEvent('auto', '2027-01-10', seasonOpts(soldes, '2027-01-10')), 'sales');
  assert.notEqual(seasonEvent('auto', '2027-01-10', seasonOpts({ sales: [sale({ name: 'Soldes d’hiver', from: '2027-01-07', to: '2027-01-20' })] }, '2027-01-10')), 'sales', 'without the L310-3 confirmation');
  // the advisor is never told « soldes » for a plain promotion
  const { system } = await import('../src/worker/chat.ts');
  const shop = { season: 'auto' as const, flags: {}, sales: [sale()] };
  for (const d of ['2027-01-06', '2027-01-10']) assert.doesNotMatch(system([], [], 'fr', 'FR', d, false, shop), /Current shop event: [^\n]*(?:soldes|sales)/i, d);
  assert.match(system([], [], 'fr', 'FR', '2027-01-10', false, { ...shop, sales: soldes.sales }), /legal winter sales \(soldes\)/);
  // Black Friday: never the season's end as if it were the sale's (false urgency)
  assert.doesNotMatch(system([], [], 'fr', 'FR', '2027-11-26', false, { season: 'auto', flags: {}, sales: [sale({ from: '2027-11-20', to: '2027-12-03' })] }), /until 2027-11-29/);
  // the owner cannot force the « soldes » season for a plain promotion, and a forced one never outlives a real one
  assert.match(forcedSeasonProblem('sales', '2027-01-10', [sale()]) || '', /plain promotion/);
  assert.equal(forcedSeasonProblem('sales', '2027-01-10', soldes.sales), null);
  const forced = parseShopSettings({ samplesOnShop: false, heroSeconds: 12, season: 'sales', flags: {}, sales: soldes.sales });
  assert.equal(shopState(forced, 1, undefined, 'u', '2027-01-10').season, 'sales', 'while the « soldes » run');
  assert.equal(shopState(forced, 1, undefined, 'u', '2027-01-21').season, 'auto', 'the day after: the calendar again');
  assert.equal(shopState(forced, 1).season, 'auto', 'the built pages never carry a forced « soldes » season');
});

test('L2 (blocker): « soldes », its derivatives, its translations and look-alikes are caught; liquidation and other percentages refused', () => {
  for (const n of ['Tissus soldés', 'Prix soldés −20 %', 'Soldée', 'Soldé !', 'Solderie', 'Winterschlussverkauf', 'Solden', 'Saldo', 'Saldos de invierno', 'Rebaja', 'Ausverkauf',
    'تنزيلات', 'تخفيضات', 'Ｓoldes', 'Sоldes', 'S.O.L.D.E.S', 'So​ldes', 'Super Sale', 'Wintersale', 'SALES'])
    assert.equal(SOLDES_WORD.test(n), true, n);
  for (const n of ['−20 %', 'Promotion', 'Offre d’hiver', 'Nouvelle collection', 'Consolidé']) assert.equal(SOLDES_WORD.test(n), false, n);
  assert.ok(soldesProblem('Tissus soldés', '2026-12-01', '2026-12-10', undefined, periods), 'outside a period');
  const h = days('2027-01-01', 70), c: PlanCtx = { day: '2027-03-01', paymentLive: true, products: new Map([['a', prod(h.filter(x => x.day < '2027-03-01'))]]), checked: ck(['a']), sales: [], periods };
  assert.deepEqual(plannedState(plan({ name: 'Tissus soldés −20 %' }), c), { state: 'soldes' }, 'never starts on 1 March');
  assert.equal(plannedState(plan(), c).state, 'start');
  const pc = { today: '2026-12-04', sales: [], products: new Map([['a', {}]]), periods };
  assert.match(plannedProblems(plan({ name: 'Prix soldés' }), undefined, pc).join(' '), /legal sales periods/);
  assert.match(plannedProblems(plan({ name: 'Liquidation totale' }), undefined, pc).join(' '), /L310-1/);
  assert.match(plannedProblems(plan({ name: 'Hiver −30 %' }), undefined, pc).join(' '), /another percentage/);
  assert.match(plannedProblems(plan({ name: 'Jusqu’à −50 %' }), undefined, pc).join(' '), /up to/);
  assert.deepEqual(plannedProblems(plan({ name: 'Hiver −20 %' }), undefined, pc), [], 'its own percentage is fine');
  const ok = { today: '2027-03-15', paymentLive: true, products: new Map([['a', prod(days('2027-01-01', 73))]]), others: [], periods, checked: ck(['a']) };
  assert.deepEqual(saleProblems(sale({ name: 'Printemps', from: '2027-03-20', to: '2027-03-31' }), ok), []);
  assert.match(saleProblems(sale({ name: 'Prix soldés', from: '2027-03-20', to: '2027-03-31' }), ok).join(' '), /legal sales periods/);
  assert.match(saleProblems(sale({ name: 'Jusqu’à −50 %', from: '2027-03-20', to: '2027-03-31' }), ok).join(' '), /up to/);
});

test('L3 (major): a % the cent rounding would overstate, or a colourway priced on its own, is in no sale', () => {
  const ok = { today: '2027-03-15', paymentLive: true, products: new Map([['a', prod(days('2027-01-01', 73))]]), others: [], periods, checked: ck(['a']) };
  assert.match(saleProblems(sale({ name: 'Printemps', from: '2027-03-20', to: '2027-03-31', pct: 15 }), ok).join(' '), /reduced by less than 15 %/, '3,75 € at −15 %: 3,19 €, really −14.93 %');
  assert.equal(pricing.pctHonest(375, 20), true, '3,75 € → 3,00 €: exactly −20 %');
  const mixed = { ...ok, products: new Map([['a', prod(days('2027-01-01', 73), { mixed: true })]]) };
  assert.match(saleProblems(sale({ name: 'Printemps', from: '2027-03-20', to: '2027-03-31' }), mixed).join(' '), /colourway has its own price/);
  const c: PlanCtx = { day: '2027-03-01', paymentLive: true, products: new Map([['a', prod(days('2027-01-01', 59), { mixed: true })]]), checked: ck(['a']), sales: [], periods };
  assert.notEqual(plannedState(plan(), c).state, 'start');
});

test('L4 (major): « Confirmé par la facture » records the cost it confirmed; a cost changed afterwards must be confirmed again', async () => {
  const h = days('2027-01-01', 59), c = (cost: number): PlanCtx => ({ day: '2027-03-01', paymentLive: true, products: new Map([['a', prod(h, { costMinor: cost })]]), checked: ck(['a'], 280), sales: [], periods });
  assert.equal(plannedState(plan(), c(280)).state, 'start', 'ticked at 2,80 €');
  assert.deepEqual(plannedState(plan(), c(220)), { state: 'cost' }, 'edited to 2,20 € afterwards: out until ticked again');
  assert.deepEqual(plannedState(plan(), { ...c(280), checked: { a: '2026-12-20' } }), { state: 'cost' }, 'a bare day (the first version) records no cost');
  const { costCheckedFromForm, pricingPanel } = await import('../src/client/admin-pricing.ts');
  const ps = [{ id: 'a', costMinor: 220 }, { id: 'b', costMinor: 250 }, { id: 'c', costMinor: null }];
  assert.deepEqual(costCheckedFromForm(['a', 'b', 'c'], { a: { day: '2026-12-01', costMinor: 280 }, b: { day: '2026-12-01', costMinor: 250 } }, ps, '2026-12-05'),
    { a: { day: '2026-12-05', costMinor: 220 }, b: { day: '2026-12-01', costMinor: 250 } }, 'a new figure gets a new day; the same figure keeps its day; no cost, nothing to confirm');
  const fab = { id: 'a', ref: 'A', name: 'a', entered: 300, normal: 375, sale: 300, costMinor: 220, firstSaleDay: null, realDays: 0 };
  const html = pricingPanel({ today: '2026-12-05', markupPct: 25, salePct: 20, paymentLive: false, periods: [], sales: [], products: [fab], costChecked: { a: { day: '2026-12-01', costMinor: 280 } } } as never, true);
  assert.match(html, /name="costChecked" value="a">/, 'shown unticked'); assert.match(html, /data-reconfirm>to confirm again: the cost confirmed was €2\.80/);
  const { confirmedCosts } = await import('../src/worker/prices.ts');
  assert.deepEqual(confirmedCosts(parseShopSettings({ xmasPrice: { pct: 20, from: '2026-12-04', to: '2026-12-24', checked: { a: '2026-12-01' } } })), {}, 'the first Christmas form\'s record no longer counts (it could not be unticked)');
});

test('L5 (major): a sale is checked again on its own first day; two sales of a fabric are never back to back', () => {
  // the owner saves a manual sale at D + 14 the day before the planned one starts on D
  const D = '2027-01-31', hist = days('2027-01-01', 30), manual = sale({ id: 'promo', name: 'Promo', from: addDays(D, 14), to: addDays(D, 27) });
  const st = plannedState(plan(), { day: D, paymentLive: true, products: new Map([['a', prod(hist)]]), checked: ck(['a']), sales: [manual], periods });
  assert.ok(st.state !== 'start', 'its fabric is in a sale less than 30 days later: the plan leaves it out');
  const started = sale({ from: D, to: addDays(D, 13) });
  assert.match(saleProblems(manual, { today: addDays(D, -1), paymentLive: true, products: new Map([['a', prod(hist.filter(x => x.day < D))]]), others: [started], periods, checked: ck(['a']) }).join(' '), /less than 30 days before or after/);
  // a manual sale saved with its 30 days, whose 30 days were broken before its first day: never applied
  const s = sale({ id: 'hiver', name: 'Hiver', from: '2027-01-25', to: '2027-02-01' }), broken = days('2026-12-15', 41).map(x => x.day === '2027-01-22' ? { ...x, minor: 300 } : x);
  const vet = (h: PriceDay[], day: string) => pricing.vetSales([s], day, new Map([['a', prod(h)]]), periods);
  assert.deepEqual(vet(days('2026-12-15', 41), '2027-01-25').map(x => x.id), ['hiver'], 'its 30 days held: applied');
  assert.deepEqual(vet(broken, '2027-01-25'), [], 'another price on 22 Jan: not applied, the normal price stays');
  assert.deepEqual(vet(broken, '2027-01-28'), [], 'nor on its later days');
  assert.deepEqual(pricing.vetSales([sale({ name: 'Tissus soldés', from: '2027-03-01', to: '2027-03-10' })], '2027-03-02', new Map([['a', prod(days('2027-01-01', 70))]]), periods), [], 'a name no longer allowed is never applied');
  // the history: a stored sale's days are promotion days whatever price_history recorded (a recording that failed half-way)
  const h = [...days('2026-12-01', 62)]; // 1 Dec to 31 Jan, all recorded as normal days
  const marked = pricing.markSaleDays(h, 'a', [sale({ from: '2027-01-31', to: '2027-01-31' })]);
  assert.equal(firstSaleDay(h, N, '2027-02-01'), '2027-02-01', 'without the mark the next day would be allowed');
  assert.equal(firstSaleDay(marked, N, '2027-02-01'), null, 'with it: no allowed day until 30 new days are recorded');
});

// ---------- the server ----------
const BASE = 'https://avenuetissu.com', TOKEN = 'owner-test-token-0123456789abcdef';
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const prices = await import('../src/worker/prices.ts');
let version = 0;
async function shopDb(settings: object, opts: { paidFrom?: string; today?: string; colourPrice?: number } = {}) {
  const db = d1(), today = opts.today || parisDay();
  await db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT, published TEXT, draft TEXT, updated TEXT)');
  await db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').bind('d0', 'AT-000001', JSON.stringify({ id: 'd00000000', ref: 'AT-000001', name: 'Cerises', priceMinor: 300, sellUnit: 'm', colours: [{ id: 'c1', priceMinor: opts.colourPrice }] }), JSON.stringify({ costMinor: 240 }), '2026-12-01').run();
  await db.exec(prices.PRICE_HISTORY_DDL);
  if (opts.paidFrom) {
    for (let d = opts.paidFrom; d < today; d = addDays(d, 1)) await db.prepare('INSERT INTO price_history VALUES (?, ?, 375, 1, 0)').bind('at-000001', d).run();
    await db.exec(prices.PAYMENT_DDL); await db.prepare('INSERT INTO payment_state VALUES (1, ?)').bind(addDays(opts.paidFrom, -1) + 'T12:00:00.000Z').run();
  }
  await db.exec('CREATE TABLE shop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT NOT NULL)');
  await db.prepare('INSERT INTO shop_settings VALUES (1, ?, ?)').bind(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, ...settings }), `2026-12-04T17:00:00.${String(version++).padStart(3, '0')}Z`).run();
  return db;
}
const stored = async (db: ReturnType<typeof d1>) => { const r = await db.prepare('SELECT json, updated FROM shop_settings WHERE id = 1').first() as { json: string; updated: string }; return { s: JSON.parse(r.json), updated: r.updated }; };

test('L6 (major): a fabric in a running sale keeps its prices to the sale\'s last day (publish refused)', async () => {
  const today = parisDay(), db = await shopDb({ sales: [sale({ from: today, to: addDays(today, 13), ids: ['at-000001'] })] });
  const old = (await db.prepare('SELECT published FROM apparel_designs').first('published')) as string, d = JSON.parse(old);
  assert.match(await prices.pricesFrozen(db, old, { ...d, priceMinor: 340 }) || '', /stay as they are until/, 'a new entered price');
  assert.match(await prices.pricesFrozen(db, old, { ...d, colours: [{ id: 'c1', priceMinor: 240 }] }) || '', /stay as they are/, 'a colourway price');
  assert.equal(await prices.pricesFrozen(db, old, { ...d, name: 'Cerises rouges' }), null, 'other details may change');
  const free = await shopDb({ sales: [sale({ from: addDays(today, 40), to: addDays(today, 50), ids: ['at-000001'] })] });
  assert.equal(await prices.pricesFrozen(free, old, { ...d, priceMinor: 340 }), null, 'no sale running');
  assert.match(readFileSync('src/worker/designs.ts', 'utf8'), /const frozen = await pricesFrozen\(db, row\.published, doc\);\r?\n    if \(frozen\) return json\(\{ error: frozen \}, 409\);\r?\n    const changed = await rows\(db, 'UPDATE apparel_designs SET published/, 'the publish route asks before writing');
});

test('L7 (major): with 20 sales kept, the start prunes the ended ones and stays whole; parseSales never drops a running sale', async () => {
  const D = parisDay(), old = Array.from({ length: 20 }, (_, i) => sale({ id: `old-${i}`, name: `Old ${i}`, from: addDays(D, -200 + i), to: addDays(D, -200 + i), ids: ['at-000001'] }));
  const db = await shopDb({ sales: old, planned: plan({ ids: ['at-000001'] }), costChecked: ck(['at-000001']) }, { paidFrom: addDays(D, -30) });
  assert.equal(await prices.startPlanned(db, { PAYMENT_LIVE: '1' }, D), true);
  const { s } = await stored(db), back = parseShopSettings(s);
  assert.deepEqual(back.sales?.map(x => x.id), ['auto-20'], 'the ended ones pruned, the new one read back');
  const recent = Array.from({ length: 20 }, (_, i) => sale({ id: `r-${i}`, name: `R ${i}`, from: addDays(D, -10), to: addDays(D, -5), ids: ['at-000002'] }));
  const full = await shopDb({ sales: recent, planned: plan({ ids: ['at-000001'] }), costChecked: ck(['at-000001']) }, { paidFrom: addDays(D, -30) });
  assert.equal(await prices.startPlanned(full, { PAYMENT_LIVE: '1' }, D), false, 'no room: it waits');
  assert.equal((await stored(full)).s.sales.length, 20, 'nothing lost');
  const twentyOne = [...recent, sale({ id: 'run', name: 'Run', from: D, to: addDays(D, 3) })];
  assert.equal(parseSales(twentyOne)?.length, 21, 'every valid entry kept');
  assert.deepEqual(parseSales([sale(), { id: 'bad' }])?.map(x => x.id), ['auto-20'], 'one bad entry drops only itself');
});

test('L8 (minor): a save without `updated` cannot erase a sale the server started meanwhile', async () => {
  const today = parisDay(), db = await shopDb({ planned: plan({ ids: ['at-000001'] }) });
  // the server starts the sale between the rules check and the write: the write must not land
  const raw = db.prepare.bind(db);
  (db as { prepare: unknown }).prepare = (q: string) => {
    if (/^INSERT INTO shop_settings/.test(q)) raw("UPDATE shop_settings SET json = ?, updated = '2026-12-04T23:00:00.000Z' WHERE id = 1").bind(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, sales: [sale({ from: today, to: addDays(today, 13), ids: ['at-000001'] })], planned: { ...plan({ ids: ['at-000001'] }), started: { from: today, to: addDays(today, 13), out: {} } } })).run();
    return raw(q);
  };
  const r = await worker.fetch(new Request(BASE + '/api/admin/shop-settings', { method: 'PUT', headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {} }) }), { DB: db, ADMIN_TOKEN: TOKEN }, { waitUntil() {} });
  assert.equal(r.status, 409);
  (db as { prepare: unknown }).prepare = raw;
  assert.equal((await stored(db)).s.sales.length, 1, 'the started sale survives');
});

test('L9 (minor): the settings other routes read are never cached while a planned sale waits, nor across a Paris midnight', async () => {
  const { shopSettings, forgetShop } = await import('../src/worker/shop.ts');
  const today = parisDay(), db = await shopDb({ planned: plan({ ids: ['at-000001'] }) });
  forgetShop();
  assert.equal((await shopSettings({ DB: db } as never)).sales, undefined);
  // another isolate starts it (straight into D1)
  await db.prepare('UPDATE shop_settings SET json = ?, updated = ? WHERE id = 1').bind(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, sales: [sale({ from: today, to: addDays(today, 13), ids: ['at-000001'] })], planned: { ...plan({ ids: ['at-000001'] }), started: { from: today, to: addDays(today, 13), out: {} } } }), 'x').run();
  await db.prepare('INSERT INTO price_history VALUES (?, ?, 375, 1, 0)').bind('at-000001', addDays(today, -1)).run();
  for (let d = addDays(today, -31); d < addDays(today, -1); d = addDays(d, 1)) await db.prepare('INSERT INTO price_history VALUES (?, ?, 375, 1, 0)').bind('at-000001', d).run();
  assert.deepEqual((await shopSettings({ DB: db } as never)).sales?.map(x => x.id), ['auto-20'], 'read again at once');
  forgetShop();
});

test('L10 (minor): a running sale is applied only from its own 30 days (vettedShop), and fails closed', async () => {
  const today = parisDay(), running = sale({ from: today, to: addDays(today, 13), ids: ['at-000001'] });
  const ok = await shopDb({ sales: [running] }, { paidFrom: addDays(today, -30) });
  const r = await (await worker.fetch(new Request(BASE + '/api/shop-state'), { DB: ok, PAYMENT_LIVE: '1' }, { waitUntil() {} })).json() as { sales?: Sale[] };
  assert.deepEqual(r.sales?.map(x => x.id), ['auto-20']);
  const short = await shopDb({ sales: [running] }, { paidFrom: addDays(today, -20) });
  const r2 = await (await worker.fetch(new Request(BASE + '/api/shop-state'), { DB: short, PAYMENT_LIVE: '1' }, { waitUntil() {} })).json() as { sales?: Sale[] };
  assert.equal(r2.sales, undefined, '20 days only: no crossed-out price');
  const view = await (await worker.fetch(new Request(BASE + '/api/admin/pricing', { headers: { authorization: `Bearer ${TOKEN}` } }), { DB: short, PAYMENT_LIVE: '1', ADMIN_TOKEN: TOKEN }, { waitUntil() {} })).json() as { held?: Record<string, string[]> };
  assert.deepEqual(view.held, { 'auto-20': ['at-000001'] }, 'the owner sees which fabrics keep their normal price');
  const mixed = await shopDb({ sales: [running] }, { paidFrom: addDays(today, -30), colourPrice: 340 });
  const r3 = await (await worker.fetch(new Request(BASE + '/api/shop-state'), { DB: mixed, PAYMENT_LIVE: '1' }, { waitUntil() {} })).json() as { sales?: Sale[] };
  assert.equal(r3.sales, undefined, 'a colourway with its own price: no sale');
});

test('L11 (minor): the first day real payment is seen never counts, and a switch-off is recorded on the next request', async () => {
  const P = parisDay(), db = await shopDb({ planned: plan({ ids: ['at-000001'] }), costChecked: ck(['at-000001']) });
  const env = { PAYMENT_LIVE: '1' };
  await prices.recordPrices(db, env, undefined, P, false);
  for (let i = 1; i <= 30; i++) await prices.recordPrices(db, env, undefined, addDays(P, i), false);
  const real = await db.prepare('SELECT day, real FROM price_history ORDER BY day').all() as { results: { day: string; real: number }[] };
  assert.equal(real.results[0].real, 0, 'P (payment perhaps live only from 03:00): not a real day');
  assert.ok(real.results.slice(1).every(x => x.real === 1));
  assert.equal(await prices.startPlanned(db, env, addDays(P, 30), true), false, 'P + 30: not yet');
  const { s } = await stored(db), hist = (await db.prepare('SELECT day, minor, real, promo FROM price_history').all() as { results: { day: string; minor: number; real: number; promo: number }[] }).results.map(x => ({ ...x, real: !!x.real, promo: !!x.promo }));
  assert.deepEqual(plannedState(plan({ ids: ['at-000001'] }), { day: addDays(P, 30), paymentLive: true, products: new Map([['at-000001', prod(hist.filter(x => x.day < addDays(P, 30)))]]), checked: s.costChecked, sales: [], periods }), { state: 'until', day: addDays(P, 31) });
  // payment switched off by a deploy: the first shop-state read of the new code records today as not real at once
  const off = await shopDb({}, { paidFrom: addDays(P, -40) });
  await worker.fetch(new Request(BASE + '/api/shop-state'), { DB: off }, { waitUntil() {} });
  assert.equal(await off.prepare('SELECT real FROM price_history WHERE day = ?').bind(P).first('real'), 0);
  assert.equal(await off.prepare('SELECT COUNT(*) AS n FROM payment_state').first('n'), 0, 'the 30 days start again when it comes back');
});

test('L12 (minor): every price change is kept in an append-only log; a recording after a change is retried', async () => {
  const db = await shopDb({});
  await prices.recordPrices(db, { PAYMENT_LIVE: '1' }, undefined, '2027-01-10', false, 'job');
  await prices.recordPrices(db, { PAYMENT_LIVE: '1' }, undefined, '2027-01-10', false, 'job');
  await db.prepare("UPDATE apparel_designs SET published = json_set(published, '$.priceMinor', 240)").run();
  await prices.recordPrices(db, { PAYMENT_LIVE: '1' }, undefined, '2027-01-10', false, 'publish');
  const log = (await db.prepare('SELECT minor, source FROM price_log ORDER BY rowid').all() as { results: { minor: number; source: string }[] }).results;
  assert.deepEqual(log.map(x => [x.minor, x.source]), [[375, 'job'], [300, 'publish']], 'two prices the same day both kept');
  assert.equal(await db.prepare("SELECT real FROM price_history WHERE day = '2027-01-10'").first('real'), 0, 'and the day voided');
  for (const f of ['src/worker/designs.ts', 'src/worker/shop.ts']) assert.doesNotMatch(readFileSync(f, 'utf8'), /recordPrices\([^)]*\)\.catch\(\(\) => 0\)/, `${f}: no silent recording after a change`);
});

// ---------- « the visitor's side » ----------
test('L13 (major): the advisor never denies or promises a future price, sale or promotion', async () => {
  const { check } = await import('../src/worker/chat.ts');
  const said = 'Nous n’avons pas de soldes ni de promotion prévue en janvier ; les prix affichés dans le catalogue restent les mêmes.';
  assert.deepEqual(check(said, [], 'fr'), { ok: false, why: 'future price' }, 'the live reply of 4 Dec 2026');
  for (const t of ['We have no sale planned in January.', 'Prices will stay the same.', 'Keine Rabattaktion geplant.', 'No hay rebajas previstas.', 'Non ci sono saldi previsti a gennaio.', 'لا توجد تخفيضات مخطط لها', 'Il y aura des soldes en janvier.'])
    assert.equal(check(t, [], 'fr').ok, false, t);
  assert.equal(check('Je ne peux pas annoncer les prix à venir ; le prix qui s’applique est celui affiché au moment de la commande.', [], 'fr').ok, true);
});

test('L14 (minor): the browser applies a sale by the Paris day, never after its Paris end; llms.txt is never cached past midnight', async () => {
  const src = readFileSync('src/client/sale-now.ts', 'utf8');
  assert.match(src, /day = parisDay\(\)/); assert.doesNotMatch(src, /localDay/);
  assert.match(src, /Date\.now\(\) <= Date\.parse\(parisDayEnd\(x\.to\)\)/);
  const { llms } = await import('../src/worker/llms.ts');
  const today = parisDay(), db = await shopDb({ sales: [sale({ from: today, to: addDays(today, 13), ids: ['at-000001'] })] }, { paidFrom: addDays(today, -30) });
  const assets = { fetch: async (r: Request) => new URL(r.url).pathname === '/llms.txt' ? new Response('- [Cerises](https://avenuetissu.com/en/fabric/cherries/): 110 cm wide, 3.75 EUR per metre, 5 colourways\n') : new Response(JSON.stringify({ paths: { 'en:at-000001': 'cherries' } })) };
  const res = await llms(new Request(BASE + '/llms.txt'), { DB: db, ASSETS: assets, PAYMENT_LIVE: '1' } as never);
  assert.match(await res.text(), /3\.00 EUR per metre until/);
  const age = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1]);
  assert.ok(age <= 300 && age <= Math.ceil((Date.parse(parisDayEnd(today)) - Date.now()) / 1000), String(age));
});
