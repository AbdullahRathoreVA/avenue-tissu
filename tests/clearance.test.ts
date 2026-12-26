// Owner's order 3 of 10 Dec 2026, the « Déstockage »: later, when the owner wants to clear a fabric, he lowers its price
// and puts it there. These tests were written first: the owner's switch and price checks, the server's price at checkout,
// the 30-day rule with and without a history, the menu entry with the owner's switch, the six names, no regulated word,
// and the planned January sale unchanged (a fabric in Déstockage is left out of it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLEARANCE_ID, CLEARANCE_NAMES, clearanceAsOffers, clearanceProblems, clearanceShapeError, clearanceShown, clearanceIndexable,
  markClearanceDays, parseClearance, parsePublicClearance, vetClearance, type ClearanceEntry, type ClearanceProduct,
} from '../src/core/clearance.ts';
import { addDays, isLiquidationName, isSoldesName, plannedState, regulatedWord, saleProblems, vetSales, type PriceDay, type SaleProduct } from '../src/core/pricing.ts';
import { DICTS } from '../src/data/load.ts';
import { effective } from '../src/core/offers.ts';
import { parseShopSettings, parseShopState, shopState, validateShopSettings } from '../src/core/shop-settings.ts';
import { priceParcel } from '../src/worker/delivery.ts';
import { DEFAULT_SETTINGS } from '../src/core/shipping.ts';
import type { ProductPublic } from '../src/core/types.ts';

const TODAY = '2027-03-10';
/** `n` days of real selling at `minor` before `day` (none in a promotion). */
const days = (n: number, minor: number, day = TODAY, real = true): PriceDay[] => Array.from({ length: n }, (_, i) => ({ day: addDays(day, -(n - i)), minor, real, promo: false }));
const fab = (o: Partial<ClearanceProduct> = {}): ClearanceProduct => ({ name: 'Ondes', normal: 375, costMinor: 200, colours: [{ id: 'at-000001-01', normal: 375 }, { id: 'at-000001-02', normal: 375 }], hist: [], ...o });
const confirmed = { 'at-000001': { day: '2027-01-02', costMinor: 200 } };
const entry = (o: Partial<ClearanceEntry> = {}): ClearanceEntry => ({ id: 'at-000001', minor: 300, since: TODAY, ...o });
const ctx = (o: Record<string, unknown> = {}) => ({ today: TODAY, products: new Map([['at-000001', fab()]]), checked: confirmed, sales: [], ...o });

test('D1: the six names, and no regulated word in them', () => {
  // finisher review of 10 Dec 2026: the Arabic name was « تصفية المخزون » (« stock liquidation »), a liquidation word by the
  // shop's own rule (L310-1); it is now « فائض المخزون » (surplus stock), like « Restposten » and « Fin de série »
  assert.deepEqual(CLEARANCE_NAMES, { fr: 'Déstockage', en: 'Clearance', es: 'Fin de serie', de: 'Restposten', it: 'Fine serie', ar: 'فائض المخزون' });
  // every name and every shopper text of the Déstockage, under the shop's one rule (the sale names' and the build scan's)
  const texts = [...Object.values(CLEARANCE_NAMES), ...Object.values(DICTS).flatMap(d => Object.entries(d).filter(([k]) => k.startsWith('dst.')).map(([, v]) => String(v)))];
  assert.ok(texts.length >= 6 * 8, `${texts.length} texts`);
  for (const n of texts) {
    assert.equal(regulatedWord(n), null, n);
    assert.ok(!isLiquidationName(n), `liquidation: ${n}`);
    assert.ok(!isSoldesName(n), `soldes: ${n}`);
  }
  // the words the law reserves (France, Spain, Italy, Germany, and their Arabic counterparts) are caught, in any case, with
  // their accents, their derivatives and the German compounds
  for (const w of ['Soldes', 'soldé', 'à solder', 'soldons tout', 'Liquidation totale', 'liquidations', 'rebajas', 'saldos', 'Liquidación', 'saldi', 'liquidazione', 'svendita', 'svendite',
    'Ausverkauf', 'Totalausverkauf', 'Winterschlussverkauf', 'Sommerschlussverkauf', 'Räumungsverkauf', 'Raeumungsverkauf', 'Totalräumungsverkauf', 'تخفيضات', 'تصفية المخزون'])
    assert.ok(regulatedWord(w), w);
  // ordinary shop words: « Ausverkauft » (sold out), English « sold out » and « sale », the Arabic listing's « التصفية » (filters)
  for (const w of ['Ausverkauft', 'sold out', 'On sale', 'التصفية', 'التصفيات المفعّلة']) assert.equal(regulatedWord(w), null, w);
});

test('D2: the owner’s switch has a strict shape: fabric, price per metre in cents, the whole fabric or chosen colours', () => {
  assert.equal(clearanceShapeError([entry()]), null);
  assert.equal(clearanceShapeError([entry({ colours: ['at-000001-02'] })]), null);
  assert.equal(clearanceShapeError([entry({ noCost: { day: TODAY, minor: 300 } })]), null);
  assert.match(String(clearanceShapeError({})), /list/);
  assert.match(String(clearanceShapeError([entry(), entry()])), /once/);
  assert.match(String(clearanceShapeError([entry({ minor: 2.5 })])), /cents/);
  assert.match(String(clearanceShapeError([entry({ minor: 0 })])), /cents/);
  assert.match(String(clearanceShapeError([entry({ colours: [] })])), /colour/);
  assert.match(String(clearanceShapeError([entry({ since: '2027-02-30' })])), /day/);
  assert.match(String(clearanceShapeError([{ ...entry(), was: 375 }])), /unknown/);
  // read tolerantly: a broken entry never drops the others
  assert.deepEqual(parseClearance([entry(), { id: 'BAD' }, entry({ id: 'at-000002' })])?.map(e => e.id), ['at-000001', 'at-000002']);
  assert.equal(parseClearance([]), undefined);
});

test('D3: the price checks: below the normal shown price, never below the confirmed cost (L442-5)', () => {
  assert.deepEqual(clearanceProblems([entry()], undefined, ctx()), []);
  // never above the normal price, and not equal to it either (the fabric is put there to sell lower)
  assert.match(clearanceProblems([entry({ minor: 400 })], undefined, ctx()).join(' '), /below its normal price/);
  assert.match(clearanceProblems([entry({ minor: 375 })], undefined, ctx()).join(' '), /below its normal price/);
  // a colour with its own, lower normal price: the clearance price must be below that colour's price too
  const mixed = new Map([['at-000001', fab({ colours: [{ id: 'at-000001-01', normal: 375 }, { id: 'at-000001-02', normal: 280 }] })]]);
  assert.match(clearanceProblems([entry()], undefined, ctx({ products: mixed })).join(' '), /below its normal price/);
  assert.deepEqual(clearanceProblems([entry({ colours: ['at-000001-01'] })], undefined, ctx({ products: mixed })), []);
  // under the confirmed cost: refused
  assert.match(clearanceProblems([entry({ minor: 150 })], undefined, ctx()).join(' '), /under its confirmed cost/);
  // a cost entered but not confirmed: never under it either
  assert.match(clearanceProblems([entry({ minor: 150 })], undefined, ctx({ checked: {} })).join(' '), /under the cost entered/);
  // no confirmed cost: a warning, and the owner's tick for this very price is required
  const noTick = clearanceProblems([entry()], undefined, ctx({ checked: {} })).join(' ');
  assert.match(noTick, /no cost confirmed from the invoice/);
  assert.deepEqual(clearanceProblems([entry({ noCost: { day: TODAY, minor: 300 } })], undefined, ctx({ checked: {} })), []);
  // the tick was given for another price: it does not cover a new one
  assert.match(clearanceProblems([entry({ minor: 290, noCost: { day: TODAY, minor: 300 } })], undefined, ctx({ checked: {} })).join(' '), /no cost confirmed/);
  // no cost at all: the tick alone
  const free = new Map([['at-000001', fab({ costMinor: null })]]);
  assert.deepEqual(clearanceProblems([entry({ noCost: { day: TODAY, minor: 300 } })], undefined, ctx({ products: free, checked: {} })), []);
});

test('D4: what can be put in, and when: a published fabric, its own colours, a change starts today, no other sale', () => {
  assert.match(clearanceProblems([entry({ id: 'at-000009' })], undefined, ctx()).join(' '), /not a real published fabric/);
  assert.match(clearanceProblems([entry({ colours: ['at-000001-07'] })], undefined, ctx()).join(' '), /no colour/);
  assert.match(clearanceProblems([entry({ since: addDays(TODAY, -3) })], undefined, ctx()).join(' '), /starts today/);
  // an entry kept as it was keeps its first day; taking a fabric out is always allowed
  const old = entry({ since: addDays(TODAY, -40) });
  assert.deepEqual(clearanceProblems([old], [old], ctx()), []);
  assert.deepEqual(clearanceProblems([], [old], ctx()), []);
  // a new price is a new start (its 30 days are counted again)
  assert.match(clearanceProblems([{ ...old, minor: 280 }], [old], ctx()).join(' '), /starts today/);
  // a fabric in a running or coming sale is not put in Déstockage until that sale ends
  const sale = { id: 's1', name: 'Printemps', from: addDays(TODAY, -2), to: addDays(TODAY, 5), pct: 20, ids: ['at-000001'] };
  assert.match(clearanceProblems([entry()], undefined, ctx({ sales: [sale] })).join(' '), /sale « Printemps »/);
  assert.deepEqual(clearanceProblems([entry()], undefined, ctx({ sales: [{ ...sale, from: '2027-01-01', to: '2027-01-14' }] })), []);
  // and the other way round: a sale cannot list a fabric that is in Déstockage
  const sp: SaleProduct = { name: 'Ondes', normal: 375, costMinor: 200, hist: days(40, 375) };
  const probs = saleProblems({ id: 's2', name: 'Été', from: TODAY, to: addDays(TODAY, 6), pct: 20, ids: ['at-000001'] },
    { today: TODAY, paymentLive: true, products: new Map([['at-000001', sp]]), others: [], periods: [], checked: confirmed, clearance: ['at-000001'] });
  assert.match(probs.join(' '), /in Déstockage/);
});

test('D5: the 30-day rule, from the shop’s own engine: a crossed-out price only with 30 days of real selling before', () => {
  // no history (today: no real payment yet): the clearance price stands alone
  assert.deepEqual(vetClearance([entry()], TODAY, new Map([['at-000001', fab()]]), confirmed), [{ id: 'at-000001', minor: 300 }]);
  // 30 days of real selling at 3,75 € before its first day: the earlier price may be crossed out
  const hist = days(30, 375);
  assert.deepEqual(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ hist })]]), confirmed), [{ id: 'at-000001', minor: 300, was: 375 }]);
  // demonstration days (no real payment) never count
  assert.equal(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ hist: days(30, 375, TODAY, false) })]]), confirmed)[0].was, undefined);
  // 29 days are not enough
  assert.equal(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ hist: days(29, 375) })]]), confirmed)[0].was, undefined);
  // a promotion in the 30 days: no crossed-out price
  const promo = days(30, 375).map((h, i) => i === 10 ? { ...h, promo: true } : h);
  assert.equal(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ hist: promo })]]), confirmed)[0].was, undefined);
  // the crossed-out price lasts as long as a sale may (30 days), then the clearance price stands alone
  const e = entry({ since: addDays(TODAY, -30) }), h2 = days(30, 375, e.since);
  assert.equal(vetClearance([e], addDays(TODAY, -1), new Map([['at-000001', fab({ hist: h2 })]]), confirmed)[0].was, 375);
  assert.equal(vetClearance([e], TODAY, new Map([['at-000001', fab({ hist: h2 })]]), confirmed)[0].was, undefined);
  // chosen colours only: never a crossed-out price (one price a day is recorded per fabric), the price alone
  assert.deepEqual(vetClearance([entry({ colours: ['at-000001-02'] })], TODAY, new Map([['at-000001', fab({ hist })]]), confirmed), [{ id: 'at-000001', minor: 300, colours: ['at-000001-02'] }]);
  // checked again every day: a cost now confirmed above the price, or a normal price now under it, takes the fabric out
  assert.deepEqual(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ costMinor: 320 })]]), { 'at-000001': { day: TODAY, costMinor: 320 } }), []);
  assert.deepEqual(vetClearance([entry()], TODAY, new Map([['at-000001', fab({ normal: 300, colours: [{ id: 'at-000001-01', normal: 300 }] })]]), confirmed), []);
  assert.deepEqual(vetClearance([entry()], TODAY, new Map(), confirmed), []);
  // the days in Déstockage count as promotion days: the next crossed-out price needs 30 new days after it
  const marked = markClearanceDays(days(40, 375), 'at-000001', [entry({ since: addDays(TODAY, -5) })]);
  assert.equal(marked.filter(h => h.promo).length, 5);
});

test('D6: one price everywhere: the clearance wins over any sale or the Christmas price; the server prices the checkout', () => {
  const p = { id: 'at-000001', real: true, priceMinor: 375, unit: 'm', material: 'privmat', collections: [], core: false, name: { fr: 'Ondes' },
    variants: [{ id: 'at-000001-01', colour: 'Vert', stock: 'in' }, { id: 'at-000001-02', colour: 'Bleu', stock: 'in' }] } as unknown as ProductPublic;
  const sale = { id: 'sale-s1', name: { fr: 'Promo' }, active: true, order: 100, productIds: ['at-000001'], nav: false, discountPct: 20, scope: 'manual' as const, excludeCore: false, real: true };
  const whole = clearanceAsOffers([{ id: 'at-000001', minor: 290 }]);
  const e = effective(p, [sale, ...whole], TODAY);
  assert.equal(e.priceMinor, 290); assert.equal(e.compareAtMinor, undefined); assert.equal(e.offer, undefined);
  assert.equal(e.clearance?.minor, 290);
  // with the 30 days: the crossed-out price and an honest percentage (rounded down)
  const w = effective(p, clearanceAsOffers([{ id: 'at-000001', minor: 290, was: 375 }]), TODAY);
  assert.equal(w.compareAtMinor, 375); assert.deepEqual(w.offer, { id: CLEARANCE_ID, pct: 22 });
  // chosen colours: only those colours change price
  const c = effective(p, clearanceAsOffers([{ id: 'at-000001', minor: 290, colours: ['at-000001-02'] }]), TODAY);
  assert.equal(c.priceMinor, 375); assert.equal(c.variants[0].priceMinor, undefined); assert.equal(c.variants[1].priceMinor, 290);
  // a page baked during the clearance gives the normal price back once the fabric leaves it
  assert.equal(effective(c, [], TODAY).variants[1].priceMinor, undefined);
  assert.equal(effective(w, [], TODAY).priceMinor, 375); assert.equal(effective(w, [], TODAY).compareAtMinor, undefined);
  assert.equal(effective(e, [], TODAY).clearance, undefined);
  // the checkout: the server's own price of each line's colour, whatever the browser sent
  const priced = priceParcel([{ p: p as never, v: { id: 'at-000001-02', colour: 'Bleu' }, qty: 200 }, { p: p as never, v: { id: 'at-000001-01', colour: 'Vert' }, qty: 100 }],
    'home', { country: 'FR', postcode: '75001' }, TODAY, clearanceAsOffers([{ id: 'at-000001', minor: 290, colours: ['at-000001-02'] }]), DEFAULT_SETTINGS, []);
  assert.deepEqual(priced.lines.map(l => l.unitPriceMinor), [290, 375]);
  assert.equal(priced.subtotalMinor, 290 * 2 + 375);
  assert.deepEqual(clearanceAsOffers([]), []);
  assert.deepEqual(clearanceAsOffers(undefined), []);
});

test('D7: the menu entry follows the fabrics in Déstockage and the owner’s switch (automatic, always, never)', () => {
  assert.equal(clearanceShown(undefined, 0), false); assert.equal(clearanceShown(undefined, 2), true);
  assert.equal(clearanceShown('always', 0), true); assert.equal(clearanceShown('never', 2), false);
  // in the sitemap and indexable only with fabrics in it, and not when the owner hides it
  assert.equal(clearanceIndexable(undefined, 0), false); assert.equal(clearanceIndexable('always', 0), false);
  assert.equal(clearanceIndexable(undefined, 1), true); assert.equal(clearanceIndexable('never', 1), false);
  // the settings: owner-only fields validated, the public state carries only the vetted prices and the switch
  const s = { samplesOnShop: false, heroSeconds: 5, season: 'christmas', flags: {}, clearance: [entry({ noCost: { day: TODAY, minor: 300 } })], clearanceMenu: 'always' };
  const v = validateShopSettings(s);
  assert.ok(v.ok, v.ok ? '' : v.error);
  assert.match(String((validateShopSettings({ ...s, clearanceMenu: 'sometimes' }) as { error: string }).error), /clearanceMenu/);
  const st = shopState(parseShopSettings(s), 1, undefined, undefined, TODAY, [], false, [{ id: 'at-000001', minor: 300 }]);
  assert.deepEqual(st.clearance, [{ id: 'at-000001', minor: 300 }]); assert.equal(st.clearanceMenu, 'always');
  assert.doesNotMatch(JSON.stringify(st), /noCost|since/, 'the owner’s record stays private');
  assert.deepEqual(parseShopState(JSON.parse(JSON.stringify(st)))?.clearance, [{ id: 'at-000001', minor: 300 }]);
  assert.equal(parsePublicClearance([{ id: 'at-000001', minor: -1 }]), undefined);
  // no state for the browser without a vetted list (the build or the server gives it)
  assert.equal(shopState(parseShopSettings(s), 1).clearance, undefined);
});

test('D8: the planned January −20 % is unchanged, and leaves a fabric in Déstockage out (it keeps its clearance price)', () => {
  const plan = { id: 'auto-20', name: '−20 %', pct: 20, days: 14, ids: ['at-000001', 'at-000002'] };
  const products = new Map<string, SaleProduct>([['at-000001', { name: 'Ondes', normal: 375, costMinor: 300, hist: days(31, 375) }], ['at-000002', { name: 'Pois', normal: 375, costMinor: 300, hist: days(31, 375) }]]);
  const checked = { 'at-000001': { day: '2027-01-02', costMinor: 300 }, 'at-000002': { day: '2027-01-02', costMinor: 300 } };
  const base = { day: TODAY, paymentLive: true, products, checked, sales: [], periods: [] };
  // as today: both fabrics in the sale
  const st = plannedState(plan, base);
  assert.equal(st.state, 'start'); assert.deepEqual(st.state === 'start' && st.sale.ids, ['at-000001', 'at-000002']);
  // one fabric in Déstockage: out of the sale, named as such; the other starts as planned
  const d = plannedState(plan, { ...base, clearance: ['at-000001'] });
  assert.equal(d.state, 'start'); assert.deepEqual(d.state === 'start' && d.sale.ids, ['at-000002']); assert.deepEqual(d.state === 'start' && d.out, { 'at-000001': 'clearance' });
  // and a sale running on the shop is not applied to a fabric in Déstockage
  const s = { id: 's1', name: 'Promo', from: TODAY, to: addDays(TODAY, 3), pct: 20, ids: ['at-000001', 'at-000002'] };
  assert.deepEqual(vetSales([s], TODAY, products, [], ['at-000001'])[0].ids, ['at-000002']);
  assert.deepEqual(vetSales([s], TODAY, products, [])[0].ids, ['at-000001', 'at-000002']);
});
