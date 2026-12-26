// THE JANUARY −20 % THAT STARTS BY ITSELF (owner, 4 Dec 2026 ~21:40 PKT, « January do the 2 and 3 »; point 5 of the block at
// the top of 00-OWNER-UPDATE-2026-12-02.md): an injected clock (explicit Paris days) and synthetic price histories.
// - the pure rule (core/pricing.ts plannedState, plannedProblems, soldesProblem);
// - the server (worker/prices.ts startPlanned, worker/shop.ts) over node:sqlite (scripts/d1-local.ts): it starts once,
//   from the daily job, a price recording or any shop-state read, and a concurrent admin save neither loses it nor starts it twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import { addDays, parisDay, plannedProblems, plannedShapeError, plannedState, saleMinor, soldesProblem, SALE_MAX_DAYS, type PlanCtx, type PlannedSale, type PriceDay, type SaleProduct } from '../src/core/pricing.ts';
import { salesPeriods } from '../src/config/events.ts';
import { shopState, validateShopSettings, parseShopSettings } from '../src/core/shop-settings.ts';
import { openPaymentGate } from './seller-gate.ts';

// these tests exercise real payment: a made-up seller identity opens the go-live gate (config/legal.ts paymentGate)
openPaymentGate(); // each test file runs in its own process: nothing to undo (a root after-hook would run before the tests registered after a top-level await)

const N = 375, periods = [...salesPeriods(2027)];
const days = (from: string, n: number, o: Partial<PriceDay> = {}): PriceDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), minor: N, real: true, promo: false, ...o }));
const plan = (x: Partial<PlannedSale> = {}): PlannedSale => ({ id: 'janvier', name: '−20 %', pct: 20, days: 14, ids: ['a', 'b'], ...x });
const prods = (h: Record<string, PriceDay[]>, cost: Record<string, number | null> = {}): ReadonlyMap<string, SaleProduct> =>
  new Map(Object.entries(h).map(([id, hist]) => [id, { name: id.toUpperCase(), normal: N, costMinor: id in cost ? cost[id] : 240, hist }]));
const P = '2027-01-01'; // the first day of real payment
/** « Confirmé par la facture » records the cost it confirmed (legal check of 4 Dec 2026) */
const ck = (ids: string[], costMinor = 240, day = '2026-12-20') => Object.fromEntries(ids.map(id => [id, { day, costMinor }]));
const ctx = (day: string, x: Partial<PlanCtx> = {}): PlanCtx => ({ day, paymentLive: true, products: prods({ a: days(P, 60), b: days(P, 60) }), checked: ck(['a', 'b']), sales: [], periods, ...x });
/** the history as recorded up to the day before `day` (the daily job writes each day once it has begun) */
const upTo = (h: PriceDay[], day: string) => h.filter(x => x.day < day);
const ctxOn = (day: string, h: Record<string, PriceDay[]>, x: Partial<PlanCtx> = {}) => ctx(day, { products: prods(Object.fromEntries(Object.entries(h).map(([k, v]) => [k, upTo(v, day)]))), ...x });

test('J1: payment not live → it never starts; payment live from day P → it starts on P + 30, never on P + 29', () => {
  for (let i = 0; i < 90; i++) assert.equal(plannedState(plan(), ctx(addDays(P, i), { paymentLive: false })).state, 'payment', 'no real payment: never');
  // demonstration days (real: false) never count, however many
  const demo = { a: days('2026-10-01', 150, { real: false }), b: days('2026-10-01', 150, { real: false }) };
  assert.notEqual(plannedState(plan(), ctxOn('2027-02-15', demo)).state, 'start', 'demonstration days never count');
  const h = { a: days(P, 60), b: days(P, 60) };
  const s29 = plannedState(plan(), ctxOn(addDays(P, 29), h));
  assert.deepEqual(s29, { state: 'until', day: addDays(P, 30) }, 'P + 29: waits until P + 30');
  const s30 = plannedState(plan(), ctxOn(addDays(P, 30), h));
  assert.equal(s30.state, 'start');
  if (s30.state === 'start') {
    assert.deepEqual(s30.sale, { id: 'janvier', name: '−20 %', from: '2027-01-31', to: '2027-02-13', pct: 20, ids: ['a', 'b'] }, 'from D to D + 14 − 1');
    assert.equal(saleMinor(N, 20), 300, '3,75 € → 3,00 €');
  }
});

test('J2: a missing day, a demonstration day, another price or a promotion restarts the 30 days', () => {
  const D = addDays(P, 40), at = (i: number, o: Partial<PriceDay> | null) => { const h = days(P, 60); const x = h.findIndex(d => d.day === addDays(P, i)); if (o) h[x] = { ...h[x], ...o }; else h.splice(x, 1); return h; };
  for (const [why, o] of [['missing', null], ['demonstration', { real: false }], ['another price', { minor: 300 }], ['promotion', { promo: true }]] as const) {
    const h = at(20, o), st = plannedState(plan({ ids: ['a'] }), ctxOn(D, { a: h }));
    assert.deepEqual(st, { state: 'until', day: addDays(P, 51) }, `${why} on P + 20: 30 days again from P + 21`);
    assert.equal(plannedState(plan({ ids: ['a'] }), ctxOn(addDays(P, 51), { a: h })).state, 'start', `${why}: starts on P + 51`);
  }
});

test('J3: a fabric without a confirmed cost, or costing more than the sale price, stays out; none left: it waits', () => {
  const D = addDays(P, 30), h = { a: days(P, 60), b: days(P, 60), c: days(P, 60), d: days(P, 60) };
  const c = ctxOn(D, h, { checked: { ...ck(['a'], 300), ...ck(['c'], 301), d: { day: '2026-12-20', costMinor: 240 } } });
  c.products = prods(Object.fromEntries(Object.entries(h).map(([k, v]) => [k, upTo(v, D)])), { a: 300, b: 200, c: 301, d: null });
  const st = plannedState(plan({ ids: ['a', 'b', 'c', 'd'] }), c);
  assert.equal(st.state, 'start');
  if (st.state === 'start') {
    assert.deepEqual(st.sale.ids, ['a'], 'only a: confirmed and 3,00 € ≥ its cost');
    assert.deepEqual(st.out, { b: 'cost', c: 'cost', d: 'cost' }, 'b not confirmed, c above 3,00 €, d no cost');
  }
  assert.deepEqual(plannedState(plan(), ctxOn(D, h, { checked: {} })), { state: 'cost' }, 'no confirmed cost at all');
  assert.deepEqual(plannedState(plan(), ctxOn(D, h, { checked: undefined })), { state: 'cost' });
});

test('J4: a fabric added later stays out; the end is start + length − 1, at most 30 days, never after the latest last day', () => {
  const D = addDays(P, 30), h = { a: days(P, 60), b: days(P, 60), z: days(P, 60) };
  const st = plannedState(plan(), ctxOn(D, h, { checked: ck(['a', 'b', 'z']) }));
  assert.ok(st.state === 'start' && !st.sale.ids.includes('z'), 'z was not listed when the plan was saved');
  assert.equal(plannedShapeError(plan({ days: SALE_MAX_DAYS + 1 })), `the planned sale lasts 1 to ${SALE_MAX_DAYS} days`);
  assert.equal(plannedShapeError(plan({ days: 0 })), `the planned sale lasts 1 to ${SALE_MAX_DAYS} days`);
  const s30 = plannedState(plan({ days: 30 }), ctxOn(D, h));
  assert.ok(s30.state === 'start' && s30.sale.to === addDays(D, 29), '30 days at most');
  const capped = plannedState(plan({ latest: addDays(D, 5) }), ctxOn(D, h));
  assert.ok(capped.state === 'start' && capped.sale.to === addDays(D, 5), 'capped by the latest last day');
  assert.deepEqual(plannedState(plan({ latest: addDays(D, -1) }), ctxOn(D, h)), { state: 'expired' }, 'never after the latest last day');
  assert.deepEqual(plannedState(plan({ earliest: addDays(D, 3) }), ctxOn(D, h)), { state: 'until', day: addDays(D, 3) }, 'not before its earliest first day');
  // a fabric already in another sale on those days stays out
  const other = plannedState(plan(), ctxOn(D, h, { sales: [{ id: 'x', name: 'Offre', from: D, to: addDays(D, 2), pct: 20, ids: ['b'] }] }));
  assert.ok(other.state === 'start' && other.sale.ids.join() === 'a' && other.out.b === 'other');
});

test('J5: « soldes » refused outside the legal period, on its first day (08:00 start) or without the L310-3 confirmation', () => {
  const today = '2026-12-04', products = new Map([['a', {}], ['b', {}]]), pc = { today, sales: [], products, periods };
  assert.deepEqual(plannedProblems(plan(), undefined, pc), [], 'the default name, « −20 % », is not « soldes »');
  assert.match(plannedProblems(plan({ name: 'Soldes d’hiver' }), undefined, pc).join(' '), /legal sales periods/, 'no dates: refused');
  assert.match(plannedProblems(plan({ name: 'Soldes d’hiver', earliest: '2027-01-07', latest: '2027-02-10' }), undefined, pc).join(' '), /legal sales periods/, 'ends after 2 Feb');
  assert.match(plannedProblems(plan({ name: 'Soldes d’hiver', earliest: '2027-01-06', latest: '2027-02-02', soldesOk: today }), undefined, pc).join(' '), /08:00/);
  assert.match(plannedProblems(plan({ name: 'Winter sale', earliest: '2027-01-07', latest: '2027-02-02' }), undefined, pc).join(' '), /at least one month before/, 'English too, without the confirmation');
  assert.deepEqual(plannedProblems(plan({ name: 'Soldes d’hiver', earliest: '2027-01-07', latest: '2027-02-02', soldesOk: today }), undefined, pc), [], 'inside, confirmed');
  assert.equal(periods[0].from, '2027-01-06'); assert.equal(periods[0].to, '2027-02-02', 'winter 2027: Wednesday 6 January to Tuesday 2 February');
  assert.equal(soldesProblem('−20 %', '2027-03-01', '2027-03-14', undefined, periods), null);
  // and the server never starts a « soldes » sale outside the period, even if saved by another way
  const h = { a: days('2026-11-01', 120), b: days('2026-11-01', 120) };
  assert.deepEqual(plannedState(plan({ name: 'Soldes', soldesOk: today }), ctxOn('2027-02-25', h)), { state: 'soldes' });
  assert.match(plannedProblems(plan(), undefined, { ...pc, products: new Map([['a', {}]]) }).join(' '), /b: not a real published fabric/);
  assert.match(plannedProblems(plan({ started: { from: '2027-01-31', to: '2027-02-13', out: {} } }), undefined, pc).join(' '), /Only the server starts/);
});

test('J6: nothing public before it starts; the settings keep it private', () => {
  const s = parseShopSettings({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, planned: plan(), costChecked: { a: '2026-12-04' } });
  assert.deepEqual(s.planned, plan()); assert.deepEqual(s.costChecked, { a: '2026-12-04' });
  const pub = JSON.stringify(shopState(s, 1, undefined, 'u', '2026-12-04'));
  assert.doesNotMatch(pub, /janvier|−20|planned|costChecked|2026-12-04/, 'no name, no date, no teaser');
  assert.equal(validateShopSettings({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, planned: { ...plan(), extra: 1 } }).ok, false);
  // a running sale goes public without its private record
  const run = parseShopSettings({ ...s, sales: [{ id: 'janvier', name: '−20 %', from: '2027-01-31', to: '2027-02-13', pct: 20, ids: ['a'], soldesOk: '2026-12-04' }] });
  assert.deepEqual(shopState(run, 1, undefined, 'u', '2027-02-01').sales, [{ id: 'janvier', name: '−20 %', from: '2027-01-31', to: '2027-02-13', pct: 20, ids: ['a'] }]);
  assert.equal(shopState(run, 1, undefined, 'u', '2027-02-14').sales, undefined, 'the day after its last day: nothing');
});

// ---------- the server, over node:sqlite ----------
const { startPlanned, recordPrices } = await import('../src/worker/prices.ts');
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const BASE = 'https://avenuetissu.com', TOKEN = 'owner-test-token-0123456789abcdef';
function shop(firstPaid: string | null, opts: { costs?: boolean } = {}) {
  const db = d1();
  const env = { DB: db, ADMIN_TOKEN: TOKEN, ...(firstPaid ? { PAYMENT_LIVE: '1' } : {}) };
  return { db, env, async init(today: string) {
    await db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT, published TEXT, draft TEXT, updated TEXT)');
    for (const [i, ref] of ['AT-000001', 'AT-000002'].entries())
      await db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').bind(`d${i}`, ref, JSON.stringify({ id: `d${i}0000000`, ref, name: `Tissu ${i + 1}`, priceMinor: 300, sellUnit: 'm' }), JSON.stringify({ costMinor: 240 }), '2026-12-01').run();
    await db.exec('CREATE TABLE IF NOT EXISTS price_history (product_id TEXT NOT NULL, day TEXT NOT NULL, minor INTEGER NOT NULL, real INTEGER NOT NULL, promo INTEGER NOT NULL, PRIMARY KEY (product_id, day))');
    if (firstPaid) for (let d = firstPaid; d < today; d = addDays(d, 1)) for (const id of ['at-000001', 'at-000002']) await db.prepare('INSERT INTO price_history VALUES (?, ?, 375, 1, 0)').bind(id, d).run();
    // the server saw real payment live before the first paid day (worker/prices.ts realDay: the first day seen never counts)
    if (firstPaid) { await db.exec('CREATE TABLE IF NOT EXISTS payment_state (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL)'); await db.prepare('INSERT INTO payment_state VALUES (1, ?)').bind(addDays(firstPaid, -1) + 'T12:00:00.000Z').run(); }
    const settings = { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, planned: plan({ ids: ['at-000001', 'at-000002'] }), ...(opts.costs === false ? {} : { costChecked: ck(['at-000001', 'at-000002'], 240, '2026-12-04') }) };
    await db.exec('CREATE TABLE IF NOT EXISTS shop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT NOT NULL)');
    await db.prepare('INSERT INTO shop_settings VALUES (1, ?, ?)').bind(JSON.stringify(settings), '2026-12-04T17:00:00.000Z').run();
  }, async settings() { const r = await db.prepare('SELECT json, updated FROM shop_settings WHERE id = 1').first() as { json: string; updated: string }; return { s: JSON.parse(r.json), updated: r.updated }; },
  call: (path: string, o: { method?: string; body?: unknown } = {}) => worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { authorization: `Bearer ${TOKEN}`, ...(o.body ? { 'content-type': 'application/json' } : {}) }, ...(o.body ? { body: JSON.stringify(o.body) } : {}) }), env, { waitUntil() {} }) };
}

test('J7: the server starts it once, on P + 30, from the job, a price recording or a read; never on P + 29 or without payment', async () => {
  const D = '2027-01-31', Pd = addDays(D, -30);
  const s = shop(Pd); await s.init(D);
  assert.equal(await startPlanned(s.db, s.env, addDays(D, -1)), false, 'P + 29: not yet');
  assert.equal((await s.settings()).s.sales, undefined);
  const results = await Promise.all([startPlanned(s.db, s.env, D), startPlanned(s.db, s.env, D), recordPrices(s.db, s.env, undefined, D)]);
  assert.equal(results.filter(x => x === true).length <= 1, true);
  for (let i = 0; i < 3; i++) await startPlanned(s.db, s.env, D);
  const { s: st } = await s.settings();
  assert.equal(st.sales.length, 1, 'written once');
  assert.deepEqual(st.sales[0], { id: 'janvier', name: '−20 %', from: D, to: '2027-02-13', pct: 20, ids: ['at-000001', 'at-000002'] });
  assert.deepEqual(st.planned.started, { from: D, to: '2027-02-13', out: {} });
  const promo = await s.db.prepare('SELECT COUNT(*) AS n FROM price_history WHERE day = ? AND promo = 1').bind(D).first('n');
  assert.equal(promo, 2, 'its first day is recorded as a promotion day');
  // no payment, or no confirmed cost: never
  const off = shop(null); await off.init(D);
  for (let i = 0; i < 40; i++) assert.equal(await startPlanned(off.db, off.env, addDays(D, i)), false);
  const nc = shop(Pd, { costs: false }); await nc.init(D);
  assert.equal(await startPlanned(nc.db, nc.env, D), false, 'no confirmed cost: no sale');
});

test('J8: a shop-state read on the first lawful day starts it and shows it; a concurrent admin save neither loses it nor starts it twice', async () => {
  const today = parisDay(), s = shop(addDays(today, -30)); await s.init(today);
  const before = (await s.settings()).updated;
  const r = await (await s.call('/api/shop-state')).json() as { sales?: { id: string; pct: number }[] };
  assert.equal(r.sales?.[0]?.id, 'janvier', 'the first read of the day starts it'); assert.equal(r.sales?.[0]?.pct, 20);
  assert.doesNotMatch(JSON.stringify(r), /planned|costChecked|soldesOk/, 'no private record');
  await s.call('/api/shop-state');
  const after = await s.settings();
  assert.equal(after.s.sales.length, 1, 'started once');
  // the owner's admin, opened before it started, saves its stale copy (with the version it read): refused, nothing lost
  const stale = { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, planned: plan({ ids: ['at-000001', 'at-000002'] }), costChecked: ck(['at-000001', 'at-000002'], 240, '2026-12-04') };
  const put = await s.call('/api/admin/shop-settings', { method: 'PUT', body: { ...stale, updated: before } });
  assert.equal(put.status, 409, 'the updated check');
  // the same stale copy without a version: the server's rules refuse removing the running sale and restarting the plan
  const put2 = await s.call('/api/admin/shop-settings', { method: 'PUT', body: stale });
  assert.equal(put2.status, 400);
  assert.match(((await put2.json()) as { error: string }).error, /is running|has started/);
  const end = await s.settings();
  assert.equal(end.s.sales.length, 1); assert.ok(end.s.planned.started, 'kept');
  // a plan not started yet may be changed or deleted
  const t = shop(null); await t.init(today);
  const cur = await t.settings();
  const ok = await t.call('/api/admin/shop-settings', { method: 'PUT', body: { ...cur.s, planned: { ...cur.s.planned, days: 10 }, updated: cur.updated } });
  assert.equal(ok.status, 200, 'saved while payment is not live');
  const cur2 = await t.settings(), { planned: _p, ...rest } = cur2.s;
  assert.equal((await t.call('/api/admin/shop-settings', { method: 'PUT', body: { ...rest, updated: cur2.updated } })).status, 200, 'deleted before it starts');
});

test('J9: the Prices and sales panel says the planned sale\'s state in plain words, with the one « Confirmé par la facture » tick', async () => {
  const { pricingPanel, plannedFromForm } = await import('../src/client/admin-pricing.ts');
  const fab = (id: string) => ({ id, ref: id.toUpperCase(), name: `Tissu ${id}`, entered: 300, normal: 375, sale: 300, costMinor: 240, firstSaleDay: null, realDays: 0 });
  const base = { today: '2026-12-04', markupPct: 25, salePct: 20, paymentLive: false, periods, sales: [], products: [fab('a'), fab('b')] };
  const pl = plan();
  const html = (st: object, x: object = {}) => pricingPanel({ ...base, planned: pl, plannedState: st, ...x } as never, true);
  assert.match(html({ state: 'payment' }), /Waiting for real payment/);
  assert.match(html({ state: 'until', day: '2027-01-31' }), /Waiting until 31\/01\/2027/);
  assert.match(html({ state: 'cost' }), /no fabric has a cost confirmed from the invoice at most the sale price \(€3\.00\)/);
  assert.match(html({ state: 'running', from: '2027-01-31', to: '2027-02-13', out: { b: 'cost' } }), /Running from 31\/01\/2027 to 13\/02\/2027[\s\S]*Tissu b<\/span>: its cost is not confirmed/);
  assert.match(html({ state: 'ended', from: '2027-01-31', to: '2027-02-13', out: {} }), /Ended \(31\/01\/2027 to 13\/02\/2027\)/);
  const empty = pricingPanel(base as never, true);
  assert.match(empty, /Start automatically on the first allowed day/); assert.match(empty, /No planned sale/);
  assert.match(empty, /name="plannedName"[^>]*value="−20 %"/, 'default name « −20 % »'); assert.match(empty, /name="plannedDays"[^>]*value="14"/, 'default 14 days');
  assert.equal((empty.match(/name="plannedIds" value="[ab]" checked/g) || []).length, 2, 'every real fabric by default');
  assert.match(empty, /form="cost-form" name="costChecked" value="a"/, 'one tick per fabric');
  assert.doesNotMatch(html({ state: 'running', from: '2027-01-31', to: '2027-02-13', out: {} }, { planned: { ...pl, started: { from: '2027-01-31', to: '2027-02-13', out: {} } } }), /Save the planned sale/, 'started: no more changes');
  const fd = (o: Record<string, string>, ids: string[]) => ({ get: (k: string) => o[k] ?? null, getAll: (k: string) => k === 'plannedIds' ? ids : [] }) as unknown as FormData;
  assert.deepEqual(plannedFromForm(fd({ plannedName: '−20 %', plannedPct: '20', plannedDays: '14' }, ['a', 'b']), pl), pl);
  assert.throws(() => plannedFromForm(fd({ plannedName: '−20 %', plannedPct: '20', plannedDays: '31' }, ['a']), pl), /1 to 30 days/);
  // the card names a bare percentage with the page's word for a promotion, in the six languages
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) assert.match((await import(`../src/i18n/${l}.ts`)).default['sea.sale.plain'], /\{p\}/, l);
});

test('J10: a sale the server starts reaches llms.txt, the Blog boxes, the Studio, the model panel and the structured data; nothing before', async () => {
  const { llms } = await import('../src/worker/llms.ts');
  const txt = '- [Strawberries](https://avenuetissu.com/en/fabric/strawberries/): 110 cm wide, 3.75 EUR per metre, 5 colourways\n- [Waves](https://avenuetissu.com/en/fabric/waves/): 110 cm wide, 3.75 EUR per metre, 5 colourways\n';
  const assets = { fetch: async (r: Request) => new URL(r.url).pathname === '/llms.txt' ? new Response(txt) : new Response(JSON.stringify({ paths: { 'en:at-000001': 'strawberries', 'en:at-000002': 'waves' } })) };
  // a sale running today, whose fabric had its 30 days of real selling at the normal price before its first day (the shop
  // applies a sale only so: worker/prices.ts vettedShop)
  const today = parisDay(), sh = shop(addDays(today, -30)); await sh.init(today);
  await sh.db.prepare('UPDATE shop_settings SET json = ? WHERE id = 1').bind(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, sales: [{ id: 'janvier', name: '−20 %', from: today, to: addDays(today, 13), pct: 20, ids: ['at-000001'] }] })).run();
  const out = await (await llms(new Request('https://avenuetissu.com/llms.txt'), { ...sh.env, ASSETS: assets } as never)).text();
  assert.match(out, new RegExp(`Strawberries.*3\\.00 EUR per metre until ${addDays(today, 13)} \\(−20 % off the normal 3\\.75 EUR\\), 5 colourways`));
  assert.match(out, /Waves.*: 110 cm wide, 3\.75 EUR per metre, 5 colourways/, 'a fabric outside the sale keeps its price');
  // the browser side reads the live shop state (client/sale-now.ts) at each place a baked price shows
  const fs = await import('node:fs'), read = (f: string) => fs.readFileSync(f, 'utf8');
  assert.match(read('src/client/site.ts'), /import\('\.\/sale-now\.ts'\)\.then\(m => m\.applyPageSales\(\)\)/);
  assert.match(read('src/client/model-panel.ts'), /salesToday\(\)/, 'the home panel');
  // the Blog's buy boxes and the Studio: the basket's own price for each colour, the sale included (release check of 11 Dec 2026)
  assert.match(read('src/client/studio.ts'), /m\.fabricsNow\(\)/, 'the Studio');
  assert.match(read('src/client/sale-now.ts'), /blogBoxes\(forms\)/, 'the Blog boxes');
  assert.match(read('src/client/sale-now.ts'), /export const fabricsNow = \(\) => fabrics \|\|= \(async \(\) => \{\n\s+const \[baked, cat\] = await Promise\.all\(\[bakedCatalog\(\), catalog\(\)\]\)/, 'from the basket catalogue');
  assert.match(read('src/client/sale-now.ts'), /r\.priceValidUntil = s\.to/, 'the structured data: the sale price valid until its last day');
  assert.match(read('wrangler.jsonc'), /"\/llms\.txt"/);
});
