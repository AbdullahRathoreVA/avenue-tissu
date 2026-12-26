// Owner's colour cards (17 Dec 2026: every plain colour its own card on the main pages), after the independent review of
// 18 Dec 2026: one price rule for the built pages and the live page, a colour sold out in one width led by the other width,
// a plain fabric without pictures kept as one card, only the same fabric merged across widths, the home row capped per
// family, and a colour saved without its colour filed under no colour family.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardPrice, effective } from '../src/core/offers.ts';
import { clearanceAsOffers } from '../src/core/clearance.ts';
import { NO_HEX } from '../src/core/design.ts';
import { cardColours, familyOf, fewColours, listingItems, otherWidths } from '../src/views/site.ts';
import { search } from '../src/core/search.ts';
import type { ProductPublic } from '../src/core/types.ts';

const DAY = '2027-03-10';
const v = (id: string, fr: string, o: Record<string, unknown> = {}) => ({ id, colour: fr, colourName: { fr }, hex: '#335577', stock: 'in', media: [{ kind: 'photo', src: `/media/${id}.webp`, w: 800, h: 800 }], ...o });
const plain = (id: string, name: string, widthCm: number, vs: unknown[], o: Record<string, unknown> = {}) => ({ id, real: true, family: 'popeline', material: 'peachskin', pattern: 'solid', name: { fr: name }, widthCm, priceMinor: 500, unit: 'm', collections: [], core: false, seasons: [], uses: [], variants: vs, ...o }) as unknown as ProductPublic;
const sale = (id: string) => ({ id: 'sale-s1', name: { fr: 'Promo' }, active: true, order: 100, productIds: [id], nav: false, discountPct: 20, scope: 'manual' as const, excludeCore: false, real: true });

test('C1: a Déstockage of some colours reaches their cards, priced once by the build and again by the live page', () => {
  const p = plain('at-000020', 'Satin', 110, [v('at-000020-01', 'Noir'), v('at-000020-02', 'Rouge')], { family: 'satin', material: 'satin', priceMinor: 900 });
  const offers = clearanceAsOffers([{ id: 'at-000020', minor: 500, colours: ['at-000020-01'] }]);
  // the build and client/store.ts catalog() price the catalogue; client/offers.ts prices that product again for its cards
  const built = effective(p, offers, DAY), live = effective(built, offers, DAY);
  for (const e of [built, live]) {
    assert.deepEqual([cardPrice(e, e.variants[0]).shown, cardPrice(e, e.variants[0]).clearance?.minor], [500, 500]);
    assert.deepEqual([cardPrice(e, e.variants[1]).shown, cardPrice(e, e.variants[1]).clearance], [900, undefined]);
    assert.equal(cardPrice(e).shown, 900);
  }
  // once it ends, every card is back at the fabric's price
  const after = effective(live, [], DAY);
  assert.deepEqual(after.variants.map(x => cardPrice(after, x).shown), [900, 900]);
});

test('C2: a colour priced apart keeps its own price through a sale, never under the fabric\'s crossed-out price', () => {
  const p = plain('at-000021', 'Velours', 110, [v('at-000021-01', 'Noir'), v('at-000021-02', 'Rouge', { priceMinor: 700 })], { family: 'velours', material: 'velvet' });
  const e = effective(p, [sale('at-000021')], DAY);
  assert.deepEqual(cardPrice(e), { shown: e.priceMinor, was: 500, offer: 'sale-s1', clearance: undefined });
  assert.equal(e.priceMinor < 500, true);
  assert.deepEqual([cardPrice(e, e.variants[0]).was, cardPrice(e, e.variants[0]).offer], [500, 'sale-s1']);
  assert.deepEqual(cardPrice(e, e.variants[1]), { shown: 700, was: 0, offer: '', clearance: undefined });
  // the whole fabric in Déstockage with its 30 days: every colour at the clearance price, the crossed-out price only on the
  // colours that sold at the fabric's price
  const w = effective(p, clearanceAsOffers([{ id: 'at-000021', minor: 300, was: 500 }]), DAY);
  assert.deepEqual(w.variants.map(x => [cardPrice(w, x).shown, cardPrice(w, x).was]), [[300, 500], [300, 0]]);
});

test('C3: a plain fabric with no picture yet stays one card; a colour sold out in one width leads with the other width', () => {
  const a = plain('at-000012', 'Popeline 110 cm', 110, [v('at-000012-01', 'Rouge', { stock: 'out' }), v('at-000012-02', 'Écru')]);
  const b = plain('at-000013', 'Popeline 150 cm', 150, [v('at-000013-01', 'rouge'), v('at-000013-02', 'Ecru ')]);
  const items = listingItems([a, b]);
  assert.deepEqual(items.map(x => [x.p.id, x.v?.id, (x.also || []).map(q => q.id)]), [['at-000013', 'at-000013-01', ['at-000012']], ['at-000012', 'at-000012-02', ['at-000013']]]);
  const bare = plain('at-000014', 'Velours', 110, [v('at-000014-01', 'Noir', { media: [] }), v('at-000014-02', 'Rouge', { media: [] })], { family: 'velours', material: 'velvet' });
  assert.deepEqual(listingItems([bare]).map(x => [x.p.id, x.v?.id]), [['at-000014', undefined]]);
});

test('C4: only the same fabric in another width merges; a second satin of another width keeps its own cards', () => {
  const s1 = plain('at-000011', 'Satin', 110, [v('at-000011-01', 'Noir')], { family: 'satin', material: 'satin' });
  const s2 = plain('at-000030', 'Satin duchesse 150 cm', 150, [v('at-000030-01', 'Noir')], { family: 'satin', material: 'satin' });
  assert.equal(listingItems([s1, s2]).length, 2);
  assert.deepEqual(otherWidths(s1, [s1, s2]), []);
  const p110 = plain('at-000012', 'Popeline 110 cm', 110, [v('at-000012-01', 'Rouge')]), p150 = plain('at-000013', 'Popeline 150 cm', 150, [v('at-000013-01', 'Rouge')]);
  assert.deepEqual(otherWidths(p110, [p110, p150]).map(x => [x.q.id, x.map]), [['at-000013', { 'at-000012-01': 'at-000013-01' }]]);
});

test('C5: the home row shows at most n colours per family, and a family all sold out keeps one card saying so', () => {
  const hexes = ['#c0392b', '#27ae60', '#2471a3', '#f1c40f', '#8e44ad', '#16a085'];
  const a = plain('at-000012', 'Popeline 110 cm', 110, [0, 1, 2].map(i => v(`at-000012-0${i}`, `A${i}`, { hex: hexes[i] })));
  const b = plain('at-000013', 'Popeline 150 cm', 150, [3, 4, 5].map(i => v(`at-000013-0${i}`, `B${i}`, { hex: hexes[i] })));
  assert.equal(fewColours(listingItems([a, b]), 4).length, 4);
  const out = plain('at-000010', 'Velours', 110, [v('at-000010-01', 'Noir', { stock: 'out' }), v('at-000010-02', 'Rouge', { stock: 'out' })], { family: 'velours', material: 'velvet' });
  assert.deepEqual(fewColours(listingItems([out]), 4).map(x => x.v?.id), ['at-000010-01']);
});

test('C6: a real colour saved without its colour files under no colour family', () => {
  const p = plain('at-000015', 'Velours', 110, [v('at-000015-01', 'Noir', { hex: NO_HEX })], { family: 'velours', material: 'velvet' });
  assert.equal(familyOf(p, p.variants[0]), '');
  assert.notEqual(familyOf(p, { ...p.variants[0], hex: '#808080' }), '');
});

test('C7: a colour card stands for its colour in every width it shows, so the live page keeps it in stock while one has it', () => {
  const a = plain('at-000030', 'Popeline 110 cm', 110, [v('at-000030-01', 'Rouge', { stock: 'out' }), v('at-000030-02', 'Bleu')]);
  const b = plain('at-000031', 'Popeline 150 cm', 150, [v('at-000031-01', 'rouge'), v('at-000031-02', 'Vert')]);
  const cols = cardColours(a, a.variants[0], [b]);
  assert.deepEqual(cols.map(x => x.id), ['at-000030-01', 'at-000031-01']);
  assert.equal(cols.every(x => x.stock === 'out'), false);
  assert.deepEqual(cardColours(a, a.variants[1], [b]).map(x => x.id), ['at-000030-02']);
});

test('C8: search never reads a colour saved without its colour as grey', () => {
  const p = plain('at-000032', 'Velours', 110, [v('at-000032-01', 'Coloris un', { hex: NO_HEX })], { family: 'velours', material: 'velvet' });
  const grey = plain('at-000033', 'Velours', 110, [v('at-000033-01', 'Coloris deux', { hex: '#9A948B' })], { family: 'velours', material: 'velvet' });
  const hit = (id: string) => search([p, grey], 'velours gris').matches.find(m => m.product.id === id);
  assert.equal(hit('at-000032')?.variantId, undefined);
  assert.equal(hit('at-000033')?.variantId, 'at-000033-01');
});
