// Owner's order of 11 Dec 2026 (ship-now-1211, 2c): the home slideshow puts the in-season families first even when they
// have no model picture, so velvet rotates there in winter; by default velours leads in winter, at Christmas and in
// autumn, poplin then peach in spring and summer. The owner's ticks and stars still decide first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FAMILY_ORDER, familyLead } from '../src/core/fabric-family.ts';
import { panelList } from '../src/core/shop-settings.ts';

test('ship 11 Dec: the season defaults', () => {
  assert.deepEqual(DEFAULT_FAMILY_ORDER, { winter: ['velours'], christmas: ['velours'], autumn: ['velours'], spring: ['popeline', 'peach'], summer: ['popeline', 'peach'] });
  assert.deepEqual(familyLead('2027-10-15', undefined, null), ['velours']);
  assert.deepEqual(familyLead('2027-04-15', undefined, null), ['popeline', 'peach']);
});

test('ship 11 Dec: the in-season families lead the home slideshow even without a model picture', () => {
  const items = [{ id: 'p1', real: true, fam: 'peach', model: true }, { id: 'p2', real: true, fam: 'peach', model: true },
    { id: 'v1', real: true, fam: 'velours' }, { id: 's1', real: true, fam: 'satin' }, { id: 'o1', real: true, fam: 'popeline' }];
  const st = { samplesOnShop: false, star: [] as string[], panel: [] as string[] };
  assert.deepEqual(panelList(items, { ...st, lead: familyLead('2026-12-11', undefined, 'christmas') }, 'christmas').map(x => x.id), ['v1', 'p1', 'p2'], 'Christmas: velvet first, then the model pictures');
  assert.deepEqual(panelList(items, { ...st, lead: familyLead('2027-07-01', undefined, null) }, null).map(x => x.id), ['o1', 'p1', 'p2'], 'summer: poplin, then peach');
  assert.deepEqual(panelList(items, st, null).map(x => x.id), ['p1', 'p2'], 'no lead: the fabrics with a model picture, as before');
  assert.deepEqual(panelList(items, { ...st, star: ['p2'], lead: ['velours'] }, null).map(x => x.id), ['p2'], 'the owner’s stars still decide');
  assert.deepEqual(panelList(items, { ...st, panel: ['s1'], lead: ['velours'] }, null).map(x => x.id), ['s1'], 'the owner’s ticks still decide');
  const bare = items.map(({ model, ...x }) => x);
  assert.deepEqual(panelList(bare, { ...st, lead: ['velours'] }, null).map(x => x.id), ['v1', 'p1', 'p2', 's1', 'o1'], 'no model picture at all: every real fabric, velvet first');
});
