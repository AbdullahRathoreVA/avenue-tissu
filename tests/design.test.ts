import test from 'node:test';
import assert from 'node:assert/strict';
import { designReady, emptyDesign, publicDesign, type DesignPhoto } from '../src/core/design.ts';
import { shippingFor } from '../src/core/books.ts';

test('floral draft requires confirmed details and a genuine image per colourway', () => {
  const draft = { ...emptyDesign(), name: 'Flowers', type: 'Crepe', material: 'Viscose', widthCm: 140, priceMinor: 1200, sellUnit: 'm' as const, composition: '80,5 % viscose, 19,5 % cotton' };
  assert.equal(designReady(draft), false);
  draft.colours.push({ id: 'a', name: 'Red', original: 'real', colourNo: 'private' });
  assert.equal(designReady(draft), true);
  assert.equal(designReady({ ...draft, composition: '100% cotton, unverified' }), false);
  assert.equal(designReady({ ...draft, sellUnit: 'piece' }), false);
});
test('public projection publishes only current and approved inspiration images', () => {
  const draft = { ...emptyDesign(), widthCm: 140, priceMinor: 1200, costMinor: 100, designNo: 'private', source: 'group-private', sellUnit: 'm' as const, colours: [{ id: 'a', name: 'Red', original: 'real', colourNo: 'private' }] };
  const photo = (id: string, source: string, state: DesignPhoto['state']): DesignPhoto => ({ id, source, state, variant: 'a', kind: 'model', generated: true });
  const record = publicDesign({ id: 'x', reference: 'LIN-1', updated: '', published: false, draft }, [photo('old', 'prior', 'approved'), photo('pending', 'real', 'review'), photo('good', 'real', 'approved')]);
  assert.deepEqual(record.colours[0].images.map(x => x.id), ['good']);
  assert.equal(record.colours[0].original, 'real');
  assert.doesNotMatch(JSON.stringify(record), /private|costMinor|pending/);
});
test('French free delivery applies only if all items are full price', () => {
  const testCart = (subtotalMinor: number, discounted = false, ok = true) => ({ ok, subtotalMinor, discounted });
  assert.equal(shippingFor('FR', 490, 8000, testCart(8000)), 0);
  assert.equal(shippingFor('FR', 490, 8000, testCart(7999)), 490);
  assert.equal(shippingFor('FR', 490, 8000, testCart(12000, true)), 490);
  assert.equal(shippingFor('BE', 790, 8000, testCart(12000)), 790);
  assert.equal(shippingFor('FR', 490, 0, testCart(12000)), 490);
  assert.equal(shippingFor('FR', 490, 8000, testCart(12000, false, false)), 490);
});
