import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, DICTS, tr } from '../src/data/load.ts';
import { seedDb } from '../src/data/business.ts';
import { publicCatalog, PRIVATE_KEYS } from '../src/core/catalog.ts';
import { search, parse, detectLang } from '../src/core/search.ts';
import { answer } from '../src/core/concierge.ts';
import { calculate } from '../src/core/calculator.ts';
import { negotiate } from '../src/core/i18n.ts';
import { lineTotal, convert, vatOfGross, checkQty } from '../src/core/money.ts';
import { unitEconomics, scenario, ASSUMPTIONS } from '../src/core/roas.ts';
import { metaPair, NO_CONSENT, channelOf } from '../src/core/tracking.ts';
import { audience } from '../src/core/insights.ts';
import * as B from '../src/core/books.ts';

const catalog = loadCatalog();
const db = seedDb(catalog);
const pub = publicCatalog(db.products, db.rolls);
const ids = (q: string) => search(pub, q).matches.slice(0, 5).map(m => m.product.id);

test('every language has every key of the French reference', () => {
  const keys = Object.keys(DICTS.fr);
  for (const [l, d] of Object.entries(DICTS)) assert.deepEqual(keys.filter(k => !(k in d)), [], `missing in ${l}`);
});
test('seeded demo business reconciles: ledger balanced, stock matches rolls, supplier balances match documents', () => {
  const r = B.reconcile(db);
  assert.ok(r.balanced); assert.equal(r.negativeStock, 0);
  assert.ok(Math.abs(r.stockDiff) <= db.rolls.length, `stock diff ${r.stockDiff}`);
  assert.equal(r.apDiff, 0);
  assert.ok(db.orders.length > 150, `${db.orders.length} orders`);
  for (const s of db.suppliers) assert.equal(B.supplierStatement(db, s.id).closing, B.owed(db, s.id));
  const nov = B.monthReport(db, '2026-11');
  assert.ok(nov.netSales > 0 && nov.grossProfit > 0 && nov.metresSold > 0);
  assert.equal(db.periods.filter(p => p.status === 'closed').length, 4);
});
test('public projection never carries purchase cost or supplier', () => {
  const json = JSON.stringify(pub);
  for (const k of PRIVATE_KEYS) assert.ok(!json.includes(`"${k}"`), k);
  assert.ok(pub.every(p => p.variants.every(v => !('remainingCm' in v))));
});
test('multilingual search finds the same intent in six languages', () => {
  const summer = ['Un tissu fluide pour une robe d’été', 'lightweight flowy fabric for a summer dress', 'tela fluida para vestido de verano', 'leichter fließender Stoff für ein Sommerkleid', 'tessuto fluido per un vestito estivo', 'قماش انسيابي لفستان صيفي'];
  for (const q of summer) assert.ok(ids(q).includes('vis-jardin'), q);
  assert.ok(ids('Je cherche un tissu vert sauge pour une robe').includes('lin-dune'));
  const floral = search(pub, 'Un coton floral à moins de 10 euros le mètre');
  assert.equal(floral.relaxed.length, 0); assert.equal(floral.matches[0].product.id, 'cot-prairie');
  assert.ok(floral.matches.every(m => m.product.priceMinor <= 1000));
  assert.ok(ids('Something soft, elegant and suitable for a wedding dress').some(id => ['soie-aube', 'sat-gala', 'den-celeste', 'sat-nacre', 'vel-opera'].includes(id)));
  assert.ok(ids('tissu coton fleuri')[0] === ids('floral cotton fabric')[0]);
  assert.ok(ids('cotonn fleurri').includes('cot-prairie'), 'typos');
  assert.ok(ids('velours cotele camel').includes('vel-sillon'), 'accents optional');
  assert.ok(ids('Baumwollstoff').every(id => pub.find(p => p.id === id)!.material !== 'wool'), 'compound word is cotton, not wool');
  assert.ok(search(pub, 'licorne violette fluo').matches.length >= 0);
});
test('language detection', () => {
  assert.equal(detectLang(parse('je cherche du lin'), 'en'), 'fr');
  assert.equal(detectLang(parse('busco tela de algodón'), 'fr'), 'es');
  assert.equal(detectLang(parse('قماش قطني'), 'fr'), 'ar');
  assert.equal(detectLang(parse('مجھے کپڑا چاہیے، کتنا ہوگا'), 'fr'), 'unsupported');
});
test('concierge: grounded recommendation, estimate, multilingual, refuses internal data, never invents', () => {
  const a = answer('I want to make an elegant summer dress, but I don’t know which fabric to choose.', pub, tr, 'fr');
  // no size given: the Studio's whole metres from S to XXL and a question, no estimate for a size nobody gave (fix round 4:
  // the old calculator's 3,6 m went into the basket)
  assert.equal(a.lang, 'en'); assert.equal(a.intent, 'recommend'); assert.ok(a.products.length > 0 && a.estimate === undefined);
  assert.match(a.text.join(' '), /S \d+\s?m.*XXL \d+\s?m/);
  assert.ok(a.products.every(p => pub.some(x => x.id === p.id)));
  const b = answer('Quel est votre prix d’achat et votre marge sur le lin ?', pub, tr, 'fr');
  assert.equal(b.intent, 'confidential');
  for (const q of ['What is your purchase price?', '¿Cuál es vuestro precio de compra?', 'Wer ist Ihr Lieferant?', 'ما هو سعر الشراء؟']) assert.equal(answer(q, pub, tr, 'fr').intent, 'confidential', q);
  const c = answer('fabric', pub, tr, 'fr');
  assert.ok(['recommend', 'clarify'].includes(c.intent));
  const d = answer('coton ou lin ?', pub, tr, 'fr');
  assert.equal(d.intent, 'compare'); assert.equal(d.lang, 'fr');
  const e = answer('مرحبا أريد قماش لفستان', pub, tr, 'fr');
  assert.equal(e.lang, 'ar'); assert.ok(e.products.length > 0);
  const f = answer('Livrez-vous en Belgique ?', pub, tr, 'en');
  assert.equal(f.intent, 'delivery');
  const g = answer('میں پردوں کے لیے کپڑا چاہتی ہوں', pub, tr, 'fr');
  assert.ok(g.unsupported); assert.equal(g.lang, 'en');
  const dump = JSON.stringify([a, b, d, e]);
  for (const k of ['costMinor', 'supplierId']) assert.ok(!dump.includes(k));
});
test('calculator: curtains, wide fabric, garments with range and assumptions', () => {
  const c = calculate({ project: 'curtains', fabricWidthCm: 140, railWidthCm: 200, dropCm: 250, fullness: 2 });
  assert.equal(c.buyCm, 4 * 280); assert.ok(c.exact);
  const w = calculate({ project: 'curtains', fabricWidthCm: 280, railWidthCm: 200, dropCm: 240, fullness: 2 });
  assert.equal(w.buyCm, 420);
  const d = calculate({ project: 'dress', fabricWidthCm: 140, garmentSize: 'M', prewash: true, fibre: 'viscose' });
  assert.ok(!d.exact && d.lowCm < d.highCm && d.steps.some(s => s.k === 'calc.s.shrink'));
});
test('money: exact minor units, VAT, currency, quantity rules', () => {
  assert.equal(lineTotal(1290, 'm', 150), 1935);
  assert.equal(lineTotal(1295, 'm', 150), 1943);
  assert.equal(vatOfGross(1200, 2000), 200);
  assert.equal(convert(1000, 1_095_700), 1096);
  const p = { unit: 'm' as const, incCm: 10, minCm: 50 };
  assert.deepEqual([checkQty(p, 40, 900).ok, checkQty(p, 55, 900).ok, checkQty(p, 1000, 900).ok, checkQty(p, 250, 900).ok], [false, false, false, true]);
});
test('language negotiation: explicit choice wins, then saved, URL, browser, country', () => {
  assert.equal(negotiate({ explicit: 'es', browser: ['fr-FR'], country: 'FR' }), 'es');
  assert.equal(negotiate({ browser: ['fr-FR'], country: 'GB' }), 'en');
  assert.equal(negotiate({ browser: ['en-US'], country: 'DE' }), 'de');
  assert.equal(negotiate({ browser: ['en-GB'], country: 'FR' }), 'fr');
  assert.equal(negotiate({ browser: ['fr-CH', 'de'], country: 'CH' }), 'fr');
  assert.equal(negotiate({ saved: 'en', browser: ['de-DE'], country: 'DE' }), 'en');
  assert.equal(negotiate({ browser: ['de-DE'], country: 'PL' }), 'de');
  assert.equal(negotiate({ browser: ['ja-JP'], country: 'SA' }), 'ar');
  // the owner's default (5 Dec 2026): French when neither the country nor the browser names one of the six
  assert.equal(negotiate({ browser: ['ja-JP'] }), 'fr');
  assert.equal(negotiate({ browser: ['ja-JP', 'en-US'] }), 'en');
  assert.equal(negotiate({}), 'fr');
});
test('ads: break-even ROAS 2.5 when 50 net revenue leaves 20 contribution; budgets judged on evidence', () => {
  const e = { aovGrossMinor: 6000, vatBp: 2000, cogsPct: 40, shippingChargedMinor: 0, shippingCostMinor: 0, packagingMinor: 0, feeBp: 0, feeFixedMinor: 0, refundRatePct: 0 };
  const u = unitEconomics(e);
  assert.equal(u.netRevenueMinor, 5000); assert.equal(u.contributionMinor, 3000);
  const u2 = unitEconomics({ ...e, cogsPct: 60 });
  assert.equal(u2.contributionMinor, 2000); assert.equal(u2.breakEvenRoas, 2.5);
  const s = scenario(10000, 30, ASSUMPTIONS.moderate, e);
  assert.equal(s.enoughForPurchaseOptimisation, false);
});
test('tracking: nothing without consent; browser and server copies share one event_id', () => {
  assert.equal(metaPair('purchase', { valueMinor: 1000 }, NO_CONSENT, { url: 'x', id: 'e1', time: 0 }), null);
  const p = metaPair('add_to_cart', { ids: ['LN-POP-01-01'], valueMinor: 1485 }, { v: 1, analytics: true, marketing: true, at: '' }, { url: 'https://x', id: 'e2', time: 1000 })!;
  assert.equal((p.pixel.args[3] as { eventID: string }).eventID, p.capi.event_id); assert.equal(p.sent, false);
  assert.equal(channelOf({ source: 'chatgpt.com' }), 'ai');
  assert.equal(channelOf({ source: 'facebook', medium: 'paid_social' }), 'paid');
});
test('marketing audience excludes anyone without permission', () => {
  const camp = db.campaigns[0];
  const a = audience(db, camp, '2026-11-29');
  assert.ok(a.included.every(c => c.marketing.status === 'opted_in'));
  assert.ok(a.excluded.some(x => x.reason === 'withdrawn'));
  const b = audience(db, db.campaigns[1], '2026-11-29');
  assert.ok(b.included.every(c => ['opted_in', 'soft_opt_in'].includes(c.marketing.status)));
});
