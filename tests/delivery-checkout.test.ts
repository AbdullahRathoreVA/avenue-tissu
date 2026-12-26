// The checkout and the server price delivery the same way: the owner's price table by weight band, the owner's
// free-delivery rule (full-price articles only), the services each destination has; the order sends its parcel for the
// workshop's papers; the shop's simulated back end keeps the delivery price the customer was shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/shipping.ts';
import * as Q from '../src/client/delivery-quote.ts';
import * as B from '../src/core/books.ts';
import { emptyDb } from '../src/core/db.ts';
import type { ProductPrivate } from '../src/core/types.ts';

const day = '2026-12-02';
// 120 g/m² × 1.45 m × 2.5 m = 435 g, plus 1 m of a fabric without its weight (owner's estimate 200 g/m), plus 150 g of
// packaging: 785 g, rounded up to 790 g, so the 1 kg band
const basket: S.BasketLine[] = [{ unit: 'm', qty: 250, gsm: 120, widthCm: 145, totalMinor: 2475 }, { unit: 'm', qty: 100, totalMinor: 900, onSale: true }];

test('a basket is priced like the server prices it: weight band, full-price amount, the services of the destination', () => {
  const d = S.basketDelivery(basket, { country: 'FR', postcode: '69003' }, day, S.DEFAULT_DELIVERY);
  assert.deepEqual([d.grams, d.estimated, d.fullPriceMinor, d.missingMinor], [790, true, 2475, 8000 - 2475]);
  assert.deepEqual(d.options.map(o => [o.service, o.priceMinor, o.free]), [['home', 959, false], ['relay', 889, false], ['home_signature', 1289, false]]);
  // the sale line never counts towards free delivery; full-price articles over 80 € do, for home and relay only
  const big = [{ ...basket[0], totalMinor: 8100 }, basket[1]];
  assert.deepEqual(S.basketDelivery(big, { country: 'FR', postcode: '69003' }, day, S.DEFAULT_DELIVERY).options.map(o => [o.service, o.priceMinor, o.free]), [['home', 0, true], ['relay', 0, true], ['home_signature', 1289, false]]);
  // a basket with a line that cannot be ordered never gets it
  assert.ok(S.basketDelivery(big, { country: 'FR', postcode: '69003' }, day, S.DEFAULT_DELIVERY, false).options.every(o => !o.free));
  // overseas has no row (the owner adds one), Belgium only the signed international service, the UK nothing
  assert.deepEqual(S.basketDelivery(basket, { country: 'FR', postcode: '97400' }, day, S.DEFAULT_DELIVERY).options, []);
  assert.deepEqual(S.basketDelivery(basket, { country: 'BE', postcode: '1050' }, day, S.DEFAULT_DELIVERY).options.map(o => [o.service, o.priceMinor]), [['home_signature', 1939]]);
  assert.deepEqual(S.basketDelivery(basket, { country: 'GB' }, day, S.DEFAULT_DELIVERY).options, []);
  // from 1 January 2027 La Poste's new prices apply by themselves
  assert.equal(S.basketDelivery(basket, { country: 'FR', postcode: '69003' }, '2027-01-01', S.DEFAULT_DELIVERY).options[0].priceMinor, 1009);
});

test('the server\'s public answer is checked again in the browser; a broken one falls back to La Poste\'s prices', () => {
  const countries = ['FR', 'BE'];
  assert.equal(S.cleanPublic(null, countries), S.DEFAULT_DELIVERY);
  assert.equal(S.cleanPublic({ prices: [{ id: 'x', service: 'drone', zone: 'FR', maxGrams: 500, priceMinor: 1, validFrom: day }] }, countries), S.DEFAULT_DELIVERY);
  const c = S.cleanPublic({ settings: { free: { on: true, thresholdMinor: 5000, countries: ['FR', 'US'], services: ['home'] } }, prices: [
    { id: 'own-1', service: 'home', zone: 'FR', maxGrams: 2000, priceMinor: 700, validFrom: '2026-01-01', note: 'Mon tarif' },
    { id: 'bad id!', service: 'home', zone: 'FR', maxGrams: 2000, priceMinor: 1, validFrom: '2026-01-01' },
    { id: 'own-2', service: 'relay', zone: 'FR', maxGrams: 2000, priceMinor: -5, validFrom: '2026-01-01' },
  ] }, countries);
  assert.deepEqual(c.prices.map(r => [r.id, r.priceMinor, r.note]), [['own-1', 700, 'Mon tarif']]);
  assert.deepEqual(c.settings.free.countries, ['FR'], 'only countries the shop delivers to');
  assert.deepEqual(c.settings.free.services, ['home']);
});

test('checkout: cheapest option first, the free-delivery note of the owner\'s rule, delays from the market', () => {
  const q = Q.checkoutOptions(S.DEFAULT_DELIVERY, basket, 'FR', '69003', true, day);
  assert.deepEqual(q.options.map(o => o.service), ['relay', 'home', 'home_signature']);
  assert.deepEqual(q.free, { thresholdMinor: 8000, rule: 'full-price-lines' });
  assert.equal(Q.checkoutOptions(S.DEFAULT_DELIVERY, basket, 'BE', '1050', true, day).free, null, 'free delivery covers France only by default');
  const off = { ...S.DEFAULT_DELIVERY, settings: { ...S.DEFAULT_SETTINGS, free: { ...S.DEFAULT_SETTINGS.free, on: false } } };
  assert.equal(Q.checkoutOptions(off, basket, 'FR', '69003', true, day).free, null);
  assert.deepEqual([Q.daysOf('FR', { service: 'relay' }), Q.daysOf('FR', { service: 'home_signature' }), Q.daysOf('DE', { service: 'home_signature' }), Q.daysOf('US', { service: 'home' })], [[2, 4], [2, 4], [3, 7], null]);
  // a line is on sale when the priced cart says so, or when the catalogue shows a markdown or an offer
  const products = [{ id: 'a', unit: 'm' as const, gsm: 120, widthCm: 145, priceMinor: 990 }, { id: 'b', unit: 'm' as const, priceMinor: 900, compareAtMinor: 1200 }, { id: 'c', unit: 'piece' as const, priceMinor: 500 }];
  const lines = Q.basketLines({ ok: true, lines: [{ productId: 'a', qty: 250, unitPriceMinor: 990, totalMinor: 2475 }, { productId: 'b', qty: 100, unitPriceMinor: 900, totalMinor: 900 }, { productId: 'c', qty: 2, unitPriceMinor: 400, totalMinor: 800 }, { productId: 'a', qty: 100, unitPriceMinor: 990, totalMinor: 990, onSale: true }] }, products);
  assert.deepEqual(lines.map(l => [l.unit, l.onSale, l.gsm ?? null]), [['m', false, 120], ['m', true, null], ['piece', true, null], ['m', true, 120]]);
});

test('the order sends its parcel: name, street and phone for the label, a key against repeats, the totals shown', () => {
  const p = Q.parcelPayload({ name: 'Camille Lefèvre', address: `${'5 rue du Tissu '.repeat(10)}`, phone: '06 12 34 56 78' }, { shippingMinor: 959, totalMinor: 3434 });
  assert.equal(p.name, 'Camille Lefèvre');
  assert.equal(p.address.length, 120);
  assert.match(p.key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual([p.shipMinor, p.totalMinor], [959, 3434]);
  assert.notEqual(Q.parcelPayload({ name: 'a', address: 'b', phone: 'c' }, { shippingMinor: 0, totalMinor: 0 }).key, p.key);
  // the carrier's file wants the names apart and the e-mail for its delivery notices; older callers send neither
  const c = Q.parcelPayload({ name: 'Camille Lefèvre', first: 'Camille', last: 'Lefèvre', address: '5 rue du Tissu', phone: '0612345678' }, { shippingMinor: 0, totalMinor: 0, email: 'camille@example.test' });
  assert.deepEqual([c.nameFirst, c.nameLast, c.email], ['Camille', 'Lefèvre', 'camille@example.test']);
  assert.ok(!('nameFirst' in p) && !('email' in p));
});

test('the shop fetches the owner\'s table once, and keeps working without the server', async () => {
  const real = globalThis.fetch;
  try {
    let calls = 0;
    globalThis.fetch = (async () => { calls++; return new Response(JSON.stringify({ settings: { free: { on: false } }, prices: [{ id: 'own-1', service: 'home', zone: 'FR', maxGrams: 30000, priceMinor: 650, validFrom: '2026-01-01' }] }), { headers: { 'content-type': 'application/json' } }); }) as typeof fetch;
    const a = await import('../src/client/delivery-quote.ts?served');
    const c = await a.deliveryConfig();
    assert.deepEqual([c.prices.length, c.prices[0].priceMinor, c.settings.free.on], [1, 650, false]);
    await a.deliveryConfig();
    assert.equal(calls, 1, 'one request per page');
    globalThis.fetch = (async () => new Response('<html>not found</html>', { status: 404, headers: { 'content-type': 'text/html' } })) as typeof fetch;
    assert.equal(await (await import('../src/client/delivery-quote.ts?static')).deliveryConfig(), S.DEFAULT_DELIVERY, 'the static preview has no server');
    globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
    assert.equal(await (await import('../src/client/delivery-quote.ts?offline')).deliveryConfig(), S.DEFAULT_DELIVERY);
  } finally { globalThis.fetch = real; }
});

test('the simulated back end keeps the delivery price shown at checkout; without it, the old flat rule applies', () => {
  const prod: ProductPrivate = { id: 'P1', type: 'poplin', material: 'cotton', construction: 'woven', composition: [['cotton', 100]], widthCm: 145, gsm: 120, stretchPct: 0, stretchWay: 0,
    opacity: 'opaque', drape: 2, sheen: 0, pattern: 'solid', motif: 'x', scaleCm: 0, repeatCm: 0, direction: 'none', priceMinor: 900, unit: 'm', incCm: 10, minCm: 50,
    uses: [], seasons: [], care: [], certifications: [], collections: [], status: 'published', name: { fr: 'P1' }, editorial: {}, reviewed: [], createdAt: '2026-01-01',
    variants: [{ id: 'v1', sku: 'P1-V1', colour: 'blue', hex: '#3e5f86' }], costMinor: 400, supplierId: 'S1', keywords: '' };
  const db = emptyDb({ vatBp: 2000, feePct: 0, feeFixedMinor: 0 });
  db.suppliers.push({ id: 'S1', name: 'S', contact: '', email: '', phone: '', address: '', currency: 'EUR', terms: '', notes: '' });
  db.products.push(prod);
  db.settings.freeShippingMinor = 8000;
  B.openBooks(db, '2026-01-01', 1_000_000, 't');
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'A', date: '2026-11-01', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [10000], unitCostMinor: 400 }] }, 't');
  const base = { lines: [{ productId: 'P1', variantId: 'v1', qty: 1000 }], email: 'a@example.com', country: 'FR', lang: 'fr' as const, displayCurrency: 'EUR', fxMicro: 1_000_000, vatBp: 2000, attribution: { source: '', medium: '', campaign: '', channel: 'direct' }, date: day };
  // 90 € of full-price fabric: free under both rules, so the table's price (already 0) and the old rule agree
  assert.equal(B.placeOrder(db, { ...base, shippingMethod: 'home', shippingMinor: 0, shippingFixed: true }).shippingMinor, 0);
  // a price from the table is kept as shown, even when the old flat rule would have made it free
  const o = B.placeOrder(db, { ...base, shippingMethod: 'home_signature', shippingMinor: 1289, shippingFixed: true });
  assert.deepEqual([o.shippingMethod, o.shippingMinor, o.totalMinor], ['home_signature', 1289, 9000 + 1289]);
  assert.equal(B.placeOrder(db, { ...base, shippingMethod: 'home', shippingMinor: 690 }).shippingMinor, 0, 'old rule: full price over 80 € in France');
});
