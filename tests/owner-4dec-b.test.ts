// The owner's orders of 4 Dec 2026, part B (Part 1 of his list), as checks:
//   B1  the pricing rule: entered price = what the shop receives in a sale; normal price = entered + 25 % to the cent;
//       every sale −20 % of normal (= the entered price); a crossed-out price only after 30 days of real selling at the
//       normal price (demo days never count); never under cost; « soldes » only in the legal periods; applied in the
//       build's catalogue, the pages, the server's order pricing and the advisor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, firstSaleDay, normalMinor, parisDay, parisDayEnd, removalProblem, runningSales, saleMinor, saleProblems, type PriceDay, type Sale, type SaleProduct } from '../src/core/pricing.ts';
import { salesPeriods, eventsOf } from '../src/config/events.ts';
import { parseShopSettings, shopState, validateShopSettings, parseShopState } from '../src/core/shop-settings.ts';
import { effective, salesAsOffers } from '../src/core/offers.ts';
import type { ProductPublic } from '../src/core/types.ts';

const OUT = '.real-test/own4b';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');

test('B1: +25 % then −20 % gives the entered price back, to the cent, for every price', () => {
  assert.equal(normalMinor(300), 375, '3,00 € → 3,75 €/m');
  assert.equal(saleMinor(375), 300);
  for (let e = 1; e <= 50_000; e++) assert.equal(saleMinor(normalMinor(e)), e, `${e} cents`);
  assert.equal(normalMinor(300, 0), 300);
  assert.equal(normalMinor(450), 563, '4,50 € → 5,63 € (rounded to the cent)');
});

const days = (from: string, n: number, f: Partial<PriceDay> = {}): PriceDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays(from, i), minor: 375, real: true, promo: false, ...f }));
test('B1: the first allowed sale day comes from 30 days of real selling at the normal price', () => {
  const today = '2027-02-10';
  assert.equal(firstSaleDay([], 375, today), null, 'no history: no day yet');
  assert.equal(firstSaleDay(days('2027-01-11', 30), 375, today), today, '30 real days up to yesterday: today');
  assert.equal(firstSaleDay(days('2027-02-01', 9), 375, today), '2027-03-03', '9 days so far: 30 days after the first');
  assert.equal(firstSaleDay(days('2026-12-01', 71, { real: false }), 375, today), null, 'demonstration days never count');
  assert.equal(firstSaleDay(days('2027-01-11', 30, { minor: 300 }), 375, today), null, 'another price does not count');
  const withPromo = days('2027-01-01', 40).map(d => d.day === '2027-01-25' ? { ...d, promo: true } : d);
  assert.equal(firstSaleDay(withPromo, 375, today), '2027-02-25', 'a promotion restarts the 30 days');
  assert.equal(firstSaleDay([...days('2027-01-01', 40), { day: today, minor: 375, real: false, promo: false }], 375, today), null, 'today in demonstration: not now');
});

const P = (hist: PriceDay[], cost: number | null = 150): ReadonlyMap<string, SaleProduct> => new Map([['fraises-at-000001', { name: 'Fraises', normal: 375, costMinor: cost, hist }]]);
const sale = (x: Partial<Sale> = {}): Sale => ({ id: 's1', name: 'Offre de printemps', from: '2027-03-20', to: '2027-03-31', pct: 20, ids: ['fraises-at-000001'], ...x });
const periods = [...salesPeriods(2027)];
test('B1: the server refuses every sale the law or the rule forbids, and allows a legal one', () => {
  const today = '2027-03-15', hist = days('2027-01-01', 73);
  // the January stage (4 Dec 2026): a fabric is in a sale only once its cost is confirmed from the invoice (L442-5)
  const ok = { today, paymentLive: true, products: P(hist), others: [], periods, checked: { 'fraises-at-000001': { day: '2027-01-02', costMinor: 150 } } };
  assert.deepEqual(saleProblems(sale(), ok), [], 'a legal sale passes');
  assert.match(saleProblems(sale(), { ...ok, checked: undefined }).join(' '), /not confirmed from the supplier invoice/, 'no confirmed cost: no sale');
  assert.match(saleProblems(sale(), { ...ok, paymentLive: false }).join(' '), /does not take real payments yet/);
  assert.match(saleProblems(sale(), { ...ok, products: P(days('2027-03-01', 14)) }).join(' '), /first allowed sale day is 2027-03-31/);
  assert.match(saleProblems(sale(), { ...ok, products: P(hist, 350) }).join(' '), /under its cost/);
  assert.match(saleProblems(sale({ from: '2027-03-10' }), ok).join(' '), /cannot start in the past/);
  assert.match(saleProblems(sale({ to: '2027-05-01' }), ok).join(' '), /at most 30 days/);
  assert.match(saleProblems(sale({ name: 'Soldes de printemps' }), ok).join(' '), /legal sales periods/);
  // L310-3 (read on Légifrance 4 Dec 2026): inside a period, not before its 08:00 start, with the owner's one-month confirmation
  const summer = { ...ok, today: '2027-06-20', products: P(days('2027-01-01', 170)) };
  assert.deepEqual(saleProblems(sale({ name: 'Soldes d’été', from: '2027-06-24', to: '2027-07-20', soldesOk: '2027-06-01' }), summer), [], '« soldes » inside the summer period');
  assert.match(saleProblems(sale({ name: 'Soldes d’été', from: '2027-06-24', to: '2027-07-20' }), summer).join(' '), /at least one month before/, 'without the L310-3 confirmation');
  assert.match(saleProblems(sale({ name: 'Soldes d’été', from: '2027-06-23', to: '2027-07-20', soldesOk: '2027-06-01' }), summer).join(' '), /08:00/, 'not from 00:00 on the first day');
  assert.match(saleProblems(sale({ id: 's2' }), { ...ok, others: [sale()] }).join(' '), /already in another sale/);
  assert.match(saleProblems(sale({ to: '2027-03-25' }), { ...ok, today: '2027-03-21', before: sale() }).join(' '), /has started/);
  assert.deepEqual(saleProblems(sale(), { ...ok, today: '2027-03-21', before: sale() }), [], 'a running sale saved unchanged');
  assert.ok(removalProblem(sale(), '2027-03-21'));
  assert.equal(removalProblem(sale(), '2027-03-19'), null, 'a sale not yet started can be removed');
  assert.deepEqual(runningSales([sale()], '2027-03-20').map(s => s.id), ['s1']);
  assert.deepEqual(runningSales([sale()], '2027-04-01'), []);
});

test('B1: the legal « soldes » periods (arrêté of 27 May 2019), winter and summer', () => {
  assert.deepEqual(salesPeriods(2027), [{ from: '2027-01-06', to: '2027-02-02' }, { from: '2027-06-23', to: '2027-07-20' }]);
  assert.deepEqual(salesPeriods(2026)[0], { from: '2026-01-07', to: '2026-02-03' });
  assert.deepEqual(eventsOf(2027).find(e => e.id === 'sales'), { id: 'sales', from: '2027-01-06', to: '2027-02-02' });
});

test('B1: the rule and the sales are shop settings; the public state carries only the running sales', () => {
  const s = parseShopSettings({ markupPct: 30, salePct: 20, sales: [sale()] });
  assert.equal(s.markupPct, 30);
  assert.deepEqual(s.sales, [sale()]);
  assert.ok(validateShopSettings({ ...parseShopSettings(null), markupPct: 25, sales: [sale()] }).ok);
  assert.ok(!validateShopSettings({ ...parseShopSettings(null), markupPct: 101 }).ok);
  assert.ok(!validateShopSettings({ ...parseShopSettings(null), sales: [sale({ pct: 60 })] }).ok);
  assert.ok(!validateShopSettings({ ...parseShopSettings(null), sales: [sale({ to: '2027-03-01' })] }).ok, 'last day before first');
  assert.equal(shopState(s, 1, () => true, undefined, '2027-03-10').sales, undefined, 'not yet running: not public');
  assert.deepEqual(shopState(s, 1, () => true, undefined, '2027-03-25').sales, [sale()]);
  assert.equal(shopState(parseShopSettings(null), 1).markupPct, undefined, 'the default rule adds nothing to the public state');
  assert.deepEqual(parseShopState(shopState(s, 1, () => true, undefined, '2027-03-25'))?.sales, [sale()]);
  assert.equal(parisDayEnd('2027-03-20'), '2027-03-20T22:59:59.999Z', 'winter time: 23:59:59 Paris');
  assert.equal(parisDayEnd('2027-07-01'), '2027-07-01T21:59:59.999Z', 'summer time');
  assert.match(parisDay(), /^\d{4}-\d{2}-\d{2}$/);
});

test('B1: a real sale reaches only the real fabrics it lists, to the cent; the sample offers never reach them', () => {
  const real = { id: 'fraises-at-000001', material: 'privmat', collections: [], core: false, real: true, priceMinor: 375 } as unknown as ProductPublic;
  const sample = { id: 'lin', material: 'linen', collections: [], core: false, priceMinor: 1990 } as unknown as ProductPublic;
  const offers = salesAsOffers([sale()]);
  const e = effective(real, offers, '2027-03-22');
  assert.equal(e.priceMinor, 300, 'the sale price is the entered price');
  assert.equal(e.compareAtMinor, 375);
  assert.equal(effective(real, offers, '2027-04-01').priceMinor, 375, 'after the last day: the normal price');
  assert.equal(effective(sample, offers, '2027-03-22').priceMinor, 1990);
  const demoAll = [{ id: 'x', name: { fr: 'x' }, active: true, order: 0, productIds: [], nav: false, discountPct: 20, scope: 'all' as const }];
  assert.equal(effective(real, demoAll, '2027-03-22').priceMinor, 375, 'a sample offer never reaches a real fabric');
});

test('B1: the shop sells at the normal price: catalogue, product pages, structured data (this Christmas: no crossed-out price)', () => {
  const fx = JSON.parse(readFileSync('tests/fixtures/omega/catalogue.json', 'utf8')) as { designs: { priceMinor: number }[] };
  const cat = JSON.parse(read('data/catalog.json')) as { products: { id: string; real?: boolean; priceMinor: number; compareAtMinor?: number }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
  const real = cat.products.filter(p => p.real);
  assert.ok(real.length >= 2);
  const entered = new Set(fx.designs.map(d => d.priceMinor));
  for (const p of real) {
    assert.ok([...entered].some(e => normalMinor(e) === p.priceMinor), `${p.id}: ${p.priceMinor} is an entered price + 25 %`);
    assert.equal(p.compareAtMinor, undefined, `${p.id}: no crossed-out price`);
    const page = read(`fr/${cat.fabricSeg.fr}/${cat.paths[`fr:${p.id}`]}/index.html`);
    assert.ok(page.includes(`"price":"${(p.priceMinor / 100).toFixed(2)}"`), `${p.id}: structured data at the normal price`);
    assert.doesNotMatch(page, /<s class="was"/, `${p.id}: no crossed-out price`);
  }
  const offers = JSON.parse(read('data/offers.json')) as { real?: boolean }[];
  assert.ok(offers.every(o => !o.real), 'no real sale baked: the server decides');
});

test('B1: the server prices an order with the owner’s sale by its own clock (Paris day)', async () => {
  const { priceParcel } = await import('../src/worker/delivery.ts');
  const p = { id: 'fraises-at-000001', material: 'privmat', priceMinor: 375, collections: [], core: false, unit: 'm', widthCm: 110, gsm: 110, real: true, name: { fr: 'Fraises' }, variants: [{ id: 'v1', colour: 'Rouge' }] };
  const { DEFAULT_DELIVERY } = await import('../src/core/shipping.ts');
  const settings = DEFAULT_DELIVERY.settings;
  const normal = priceParcel([{ p: p as never, v: p.variants[0], qty: 200 }], 'colissimo', { country: 'FR', postcode: '75001' }, '2027-03-25', [], settings, DEFAULT_DELIVERY.prices);
  assert.equal(normal.lines[0].unitPriceMinor, 375);
  assert.equal(normal.lines[0].totalMinor, 750);
  const onSale = priceParcel([{ p: p as never, v: p.variants[0], qty: 200 }], 'colissimo', { country: 'FR', postcode: '75001' }, '2027-03-25', salesAsOffers(runningSales([sale()], '2027-03-25')), settings, DEFAULT_DELIVERY.prices);
  assert.equal(onSale.lines[0].unitPriceMinor, 300, 'in the sale the shop receives the entered price');
});

// B6  the blog's addresses (research-4dec/BLOG.md D10): /{lang}/blog/ in all six languages, the old /journal/ and /diario/
//     addresses answer 301 (12 lines: six fixed, six splat), no chain, no page built at an old address, no link to one.
test('B6: the blog lives at /{lang}/blog/; the old addresses redirect once, permanently', () => {
  const langs = ['fr', 'en', 'es', 'de', 'it', 'ar'], old: Record<string, string> = { fr: 'journal', en: 'journal', es: 'diario', de: 'journal', it: 'diario', ar: 'journal' };
  const red = read('_redirects').split('\n').filter(Boolean);
  for (const l of langs) {
    assert.ok(read(`${l}/blog/index.html`).includes(`<link rel="canonical" href="https://avenuetissu.com/${l}/blog/"`) || read(`${l}/blog/index.html`).includes(`/${l}/blog/`), `${l}: blog home built`);
    assert.ok(red.includes(`/${l}/${old[l]} /${l}/blog/ 301`), `${l}: fixed line`);
    assert.ok(red.includes(`/${l}/${old[l]}/* /${l}/blog/:splat 301`), `${l}: splat line`);
    assert.throws(() => read(`${l}/${old[l]}/index.html`), `${l}: nothing built at the old address`);
  }
  const sources = new Set(red.map(r => r.split(' ')[0]));
  for (const r of red) { const [, to, code] = r.split(' '); assert.equal(code, '301', r); assert.ok(!sources.has(to), `no chain: ${r}`); }
  assert.ok(red.findIndex(r => r.includes('*')) > red.findLastIndex(r => !r.includes('*')), 'static lines before the splat lines');
  assert.doesNotMatch(read('fr/index.html'), /href="\/fr\/journal\//, 'the home page links to the new address');
  assert.match(read('fr/index.html'), /href="\/fr\/blog\//);
});

// B2  the season engine: fourteen seasons for the whole year, one at a time by priority (research-4dec/SEASONS.md §2);
//     the offer seasons (Black Friday, winter and summer « soldes ») exist only with a real sale; Ramadan and the Eids come
//     from a table the owner can correct; the owner can move or switch off any season; texts in the six languages.
test('B2: fourteen seasons, one at a time by priority, offer seasons only with a real sale', async () => {
  const E = await import('../src/config/events.ts');
  assert.equal(E.EVENT_IDS.length, 14);
  const on = (d: string, o = {}) => E.eventOn(d, o)?.id ?? null;
  assert.equal(on('2026-12-10'), 'christmas');
  assert.equal(on('2026-12-28'), 'newyear');
  assert.equal(on('2027-01-10'), 'newyear', 'the sales period without a real sale: no « soldes »');
  assert.equal(on('2027-01-10', { offers: true }), 'newyear', 'a plain promotion is never « soldes » (legal check of 4 Dec 2026)');
  assert.equal(on('2027-01-10', { offers: true, soldes: true }), 'sales', 'with a real « soldes » operation running');
  assert.equal(on('2027-01-25'), 'valentine');
  assert.equal(on('2027-02-14'), 'ramadan', 'Valentine’s Day falls in Ramadan in 2027: Ramadan wins');
  assert.equal(on('2027-03-09'), 'eidfitr');
  assert.equal(on('2027-03-25'), 'spring');
  assert.equal(on('2027-05-10'), 'eidadha');
  assert.equal(on('2027-05-20'), 'mothersday');
  assert.equal(on('2027-06-30'), 'summer');
  assert.equal(on('2027-06-30', { offers: true, soldes: true }), 'summersales');
  assert.equal(on('2027-08-10'), null, 'mid-August: no season');
  assert.equal(on('2027-09-01'), 'rentree');
  assert.equal(on('2027-10-15'), 'autumn');
  assert.equal(on('2027-11-24'), 'christmas', 'no Black Friday without a real offer');
  assert.equal(on('2027-11-24', { offers: true }), 'blackfriday');
  assert.equal(on('2027-03-09', { hijri: { 2027: { eidfitr: '2027-03-10' } } }), 'ramadan', 'the owner moves Eid al-Fitr by one day');
  assert.equal(on('2027-03-10', { hijri: { 2027: { eidfitr: '2027-03-10' } } }), 'eidfitr');
  assert.equal(on('2026-12-10', { off: ['christmas'] }), null, 'a season the owner switched off');
  assert.equal(on('2027-07-01', { dates: { summer: { from: '2027-07-05', to: '2027-08-01' } } }), null, 'the owner moved summer');
  for (const y of [2027, 2028]) for (const e of E.eventsOf(y)) assert.ok(e.from <= e.to, `${e.id} ${y}`);
  for (const y of [2027, 2028]) assert.deepEqual(Object.keys(E.eventsOf(y)[0]), ['id', 'from', 'to'], 'an event is only {id, from, to}');
  const { seasonEvent, eventFor } = await import('../src/core/shop-settings.ts');
  assert.equal(seasonEvent('auto', '2026-12-10'), 'christmas');
  assert.equal(seasonEvent('auto', '2026-08-10'), null);
  assert.deepEqual(eventFor('spring', '2026-12-10'), { id: 'spring', from: '2027-03-20', to: '2027-04-10' });
  assert.equal(eventFor('christmas', '2026-12-10')?.to, '2026-12-26');
});

test('B2: the owner’s season settings are checked; « soldes » cannot be forced outside the legal periods', async () => {
  const { parseShopSettings, validateShopSettings, shopState, SEASONS } = await import('../src/core/shop-settings.ts');
  const { forcedSeasonProblem } = await import('../src/core/shop-settings.ts');
  assert.equal(SEASONS.length, 16, 'auto, none and the fourteen seasons');
  const base = parseShopSettings(null);
  assert.ok(validateShopSettings({ ...base, season: 'ramadan', seasonOff: ['valentine'], hijri: { 2027: { ramadan: '2027-02-08', eidfitr: '2027-03-10' } }, seasonDates: { summer: { from: '2027-06-01', to: '2027-08-09' } } }).ok);
  assert.ok(!validateShopSettings({ ...base, seasonOff: ['halloween'] }).ok);
  assert.ok(!validateShopSettings({ ...base, hijri: { 2027: { ramadan: '8 Feb' } } }).ok);
  assert.ok(!validateShopSettings({ ...base, seasonDates: { summer: { from: '2027-08-09', to: '2027-06-01' } } }).ok);
  const s = parseShopSettings({ seasonOff: ['valentine'], hijri: { 2027: { eidfitr: '2027-03-10' } } });
  assert.deepEqual(s.seasonOff, ['valentine']);
  assert.equal(shopState(base, 1).seasonOff, undefined, 'nothing added to the public state by default');
  assert.match(forcedSeasonProblem('sales', '2026-12-10') || '', /legal sales periods/);
  assert.match(forcedSeasonProblem('summersales', '2027-01-10') || '', /legal sales periods/);
  // since the legal check of 4 Dec 2026: only while a real « soldes » operation runs, never for a plain promotion
  assert.match(forcedSeasonProblem('sales', '2027-01-10') || '', /plain promotion is not « soldes »/);
  assert.match(forcedSeasonProblem('sales', '2027-01-10', [{ id: 'p', name: '−20 %', from: '2027-01-07', to: '2027-01-20', pct: 20, ids: ['a'] }]) || '', /plain promotion/);
  assert.equal(forcedSeasonProblem('sales', '2027-01-10', [{ id: 's', name: 'Soldes d’hiver', from: '2027-01-07', to: '2027-01-20', pct: 20, ids: ['a'], soldesOk: '2026-12-01' }]), null);
  assert.equal(forcedSeasonProblem('christmas', '2027-05-10'), null);
});

test('B2/B3: the pages carry every season’s line in priority order, in six languages, and dress Christmas', () => {
  const E = ['christmas', 'newyear', 'valentine', 'ramadan', 'eidfitr', 'spring', 'eidadha', 'mothersday', 'summer', 'rentree', 'autumn'];
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const h = read(`${l}/index.html`);
    const strip = [...h.matchAll(/<a class="at-fact at-fact-ev" data-season-msg data-ev="([a-z]+)"/g)].map(m => m[1]);
    for (const id of E) assert.ok(strip.includes(id), `${l}: strip line of ${id}`);
    assert.ok(!strip.includes('blackfriday') && !strip.includes('sales') && !strip.includes('summersales'), `${l}: no offer season without a real sale`);
    assert.ok(strip.indexOf('eidfitr') < strip.indexOf('ramadan') && strip.indexOf('ramadan') < strip.indexOf('christmas') && strip.indexOf('christmas') < strip.indexOf('newyear'), `${l}: priority order`);
    assert.match(h, /<p class="at-kick" data-season-msg data-ev="christmas"/, `${l}: hero kicker`);
    assert.match(h, /<section class="wrap at-season-wrap" data-season-msg data-ev="christmas"[^>]*>[\s\S]*?<svg[^>]*><use href="#i-holly"/, `${l}: the Christmas band with its holly sprig`);
    assert.ok(h.indexOf('at-season-wrap') < h.indexOf('class="wrap at-proof"'), `${l}: the band sits right under the hero`);
  }
  const fr = read('fr/index.html');
  assert.match(fr, /Noël se coud maintenant/);
  assert.match(fr, /NOËL|Noël/);
  assert.match(fr, /Ramadan Moubarak/);
  assert.doesNotMatch(fr, /soldes du Ramadan/i);
  assert.match(fr, /<symbol id="i-holly"/);
  const css = readFileSync(join(OUT, 'css/site.css'), 'utf8');
  // owner, 4 Dec 2026 ~11:55 PKT (Part C): Christmas in the shop's burgundy, never green; the snow comes back as particles
  // (client/season-fx.ts, tests/owner-4dec-c.test.ts), never as the old ticker
  assert.match(css, /\.ev-christmas\{[^}]*--season:#692B2A/i, 'Christmas burgundy');
  assert.doesNotMatch(css, /#1F4D3A|\.ticker\{/i, 'no pine green, no ticker');
});
