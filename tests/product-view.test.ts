// Product view for the owner (release 10 Dec 2026): family, material, every colour with its bolt and model pictures, the
// private cost, the entered and shown price, and visit counts per product and per colour (today, 7 and 30 days).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import { productViews } from '../src/worker/visits.ts';
import { cleanX } from '../src/worker/visits.ts';
import { xField } from '../src/core/xfield.ts';
import { productViewHtml, productViewRows } from '../src/client/admin-product-view.ts';
import type { DesignRecord, PublishedDesign } from '../src/core/design.ts';

test('a product view carries the product and colour ids, and nothing about the visitor', () => {
  assert.equal(xField({ p: 'at-000010', c: 'at-000010-02' }), 'p=at-000010;c=at-000010-02');
  assert.equal(cleanX('p=at-000010;c=at-000010-02'), 'p=at-000010;c=at-000010-02');
  assert.equal(cleanX('p=at-000010;email=x'), null);
});

test('counts are distinct visits per product and per colour over today (Paris), 7 and 30 days', async () => {
  const db = d1();
  await db.exec('CREATE TABLE visit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL, label TEXT, country TEXT, city TEXT, device TEXT, channel TEXT, x TEXT)');
  const now = Date.parse('2026-12-10T15:00:00Z'), ago = (d: number) => new Date(now - d * 864e5).toISOString();
  const add = (sid: string, at: string, kind: string, x: string | null) => db.prepare('INSERT INTO visit_events (sid, at, kind, path, x) VALUES (?,?,?,?,?)').bind(sid, at, kind, '/fr/tissu/x/', x).run();
  await add('a', ago(0.1), 'view_item', 'p=at-000010;c=at-000010-01');
  await add('a', ago(0.05), 'view_item', 'p=at-000010;c=at-000010-01'); // the same visit twice: once
  await add('a', ago(0.04), 'select_colour', 'p=at-000010;c=at-000010-02');
  await add('b', ago(3), 'view_item', 'p=at-000010;c=at-000010-01');
  await add('c', ago(20), 'view_item', 'p=at-000010;c=at-000010-02');
  await add('d', ago(40), 'view_item', 'p=at-000010;c=at-000010-01'); // older than 30 days
  await add('e', ago(1), 'view_item', null); // an older page without ids
  await add('f', ago(1), 'add_to_cart', 'p=at-000011');
  const { products } = await productViews(db as never, now);
  assert.deepEqual(Object.keys(products), ['at-000010']);
  const p = products['at-000010'];
  assert.deepEqual({ today: p.today, d7: p.d7, d30: p.d30 }, { today: 1, d7: 2, d30: 3 });
  assert.deepEqual(p.colours['at-000010-01'], { today: 1, d7: 2, d30: 2 });
  assert.deepEqual(p.colours['at-000010-02'], { today: 1, d7: 1, d30: 2 });
});

test('the page shows family, material, pictures, the private cost, both prices and the counts, in English and French', () => {
  const rec: DesignRecord = { id: 'd1', reference: 'AT-000010', updated: '', published: true, draft: {
    name: 'Satin Lune', type: 'Satin', material: 'Polyester', composition: '', widthCm: 150, description: '', priceMinor: 400, costMinor: 7013, buyUnit: 'm', sellUnit: 'm',
    pieceCm: null, designNo: '', seasons: [], care: '', source: '', family: 'satin',
    colours: [{ id: 'c1', name: 'Ivoire', colourNo: '1', original: 'roll1', sku: 'AT-000010-01' }, { id: 'c2', name: 'Nuit', colourNo: '2', original: 'orig2', sku: 'AT-000010-02', stock: { mode: 'untracked', status: 'out' } as never }] } };
  const pub = { id: 'd1', ref: 'AT-000010', name: 'Satin Lune', priceMinor: 400, sellUnit: 'm', colours: [{ id: 'c1', sku: 'AT-000010-01', name: 'Ivoire', original: '', images: [{ id: 'm1', kind: 'model', generated: false }], photo: { id: 'b1' } }, { id: 'c2', sku: 'AT-000010-02', name: 'Nuit', original: '', images: [] }] } as unknown as PublishedDesign;
  // the prices come from the server (GET /api/admin/pricing, fixer round 3 of 11 Dec 2026)
  const rows = productViewRows([rec], [pub], { 'at-000010': { today: 2, d7: 5, d30: 9, colours: { 'at-000010-01': { today: 1, d7: 3, d30: 6 } } } }, 25, ['roll1'], { prices: { 'at-000010': { entered: 400, normal: 500 } } });
  const r = rows[0];
  assert.equal(r.family, 'Satin');
  assert.equal(r.shownMinor, 500, 'entered 4,00 € + 25 %, as the server charges it');
  assert.equal(r.colours[0].bolt, '/api/design-photos/b1?s=thumb');
  assert.deepEqual(r.colours[0].models, ['/api/design-photos/m1?s=thumb']);
  assert.equal(r.colours[1].bolt, '/api/admin/design-photos/orig2?s=thumb');
  assert.ok(r.colours[1].out);
  const html = productViewHtml(rows);
  for (const s of ['Satin', 'Polyester', 'Ivoire', 'Nuit', '<b>2</b> · 5 · 9', '<b>1</b> · 3 · 6', '<b>0</b> · 0 · 0', 'Purchase price (private)', 'Sold out']) assert.ok(html.includes(s), s);
  for (const re of [/70[.,]13/, /4[.,]00/, /5[.,]00/]) assert.match(html, re);
  assert.ok(!html.includes('roll1'), 'a roll photo never shows');
});

test('the product view in French', async () => {
  (globalThis as { document?: unknown }).document = { documentElement: {} };
  const { setAlang } = await import('../src/client/admin-i18n.ts');
  setAlang('fr');
  try {
    const rec = { id: 'd', reference: 'AT-000011', updated: '', published: false, draft: { name: 'Velours', material: 'Polyester', priceMinor: 400, costMinor: 4444, sellUnit: 'm', family: 'velours', colours: [{ id: 'c', name: 'Bordeaux', colourNo: '1', original: '', sku: 'AT-000011-01' }] } } as unknown as DesignRecord;
    const fr = productViewHtml(productViewRows([rec], [], {}, 25));
    for (const s of ['Famille', 'Matière', 'Prix d’achat (privé)', 'Prix saisi (ce que vous recevez)', 'Prix en boutique', 'Visites du produit', 'En préparation', 'Pas encore de photo du rouleau', 'Pas encore de photo portée']) assert.ok(fr.includes(s), s);
  } finally { setAlang('en'); delete (globalThis as { document?: unknown }).document; }
});

test('fixer round: the price on the shop comes from the server, never an unpublished draft price; a running sale and a waiting deploy show', () => {
  const rec = { id: 'd', reference: 'AT-000012', updated: '', published: true, draft: { name: 'Popeline', material: 'x', priceMinor: 400, costMinor: 4321, sellUnit: 'm', colours: [{ id: 'c', name: 'Bleu', colourNo: '', original: '', sku: 'AT-000012-01' }] } } as unknown as DesignRecord;
  const pub = { id: 'd', ref: 'AT-000012', name: 'Popeline', priceMinor: 300, sellUnit: 'm', colours: [{ id: 'c', sku: 'AT-000012-01', name: 'Bleu', original: '', images: [] }] } as unknown as PublishedDesign;
  const [r] = productViewRows([rec], [pub], {}, 25, [], { prices: { 'at-000012': { entered: 300, normal: 375, today: 375 } } });
  assert.equal(r.enteredMinor, 300, 'the entered price the shop’s price is made from');
  assert.equal(r.shownMinor, 375, 'what the shop shows: 3,00 € + 25 %');
  assert.equal(r.draftMinor, 400, 'the unpublished draft price, apart');
  assert.equal(r.todayMinor, undefined);
  const html = productViewHtml([r]);
  assert.match(html, /3[.,]75/);
  assert.match(html, /data-draft-price>\D*4[.,]00/);
  // today's sale as the server applies it (vetted: worker/prices.ts), never one recomputed from the raw settings
  const [s] = productViewRows([rec], [pub], {}, 25, [], { pending: ['at-000012'], prices: { 'at-000012': { entered: 300, normal: 375, today: 300, todayKind: 'sale' } } });
  assert.equal(s.todayMinor, 300, 'today’s sale price: 3,75 € − 20 %');
  assert.ok(s.pending);
  assert.ok(productViewHtml([s]).includes('data-pending'));
  // a draft with no colours array does not break the page
  const bad = { id: 'e', reference: 'AT-000013', updated: '', published: false, draft: { name: 'x', priceMinor: 100, sellUnit: 'm' } } as unknown as DesignRecord;
  assert.equal(productViewRows([bad], [], {}, 25)[0].colours.length, 0);
});
