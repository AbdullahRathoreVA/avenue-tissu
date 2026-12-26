// T-A1 (Project Omega, package A): item numbers. A new design gets the next AT- number, a new colour the next
// suffix, a number is never given twice, and the search box understands six ways of typing a number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ITEM_PREFIX, canonicalItem, colourNumber, colourSeq, designSeq, itemNumber, parseItem, readItem, renumberText, hasOldNumber, sameItem, shortItem } from '../src/core/item-number.ts';
import { designs } from '../src/worker/designs.ts';
import { findProducts } from '../src/client/admin-products.ts';
import type { D1, Env } from '../src/worker/chat.ts';

const OLD = 'LSV'; // the prefix of the first nine designs; spelled once here, the module reads it from OLD_PREFIXES

test('making and reading numbers: AT-000123 and AT-000123-02, old prefix still readable', () => {
  assert.equal(ITEM_PREFIX, 'AT');
  assert.equal(itemNumber(1), 'AT-000001');
  assert.equal(itemNumber(123456), 'AT-123456');
  assert.equal(colourNumber(itemNumber(7), 2), 'AT-000007-02');
  assert.deepEqual(readItem('AT-000007-02'), { design: 7, colour: 2 });
  assert.deepEqual(readItem(`${OLD}-000009`), { design: 9 });
  assert.equal(readItem('AT-7'), null, 'the stored form is strict');
  assert.equal(designSeq(`${OLD}-000009`), 9);
  assert.equal(colourSeq('AT-000007-12'), 12);
  assert.equal(colourSeq(undefined), 0);
  assert.equal(shortItem('AT-000006'), 'N° 6');
});

test('tolerant search: six ways of typing the same number, and what is not a number', () => {
  for (const typed of ['AT-000003', 'at-000003', 'at 3', 'AT3', '3', '#3', 'n° 3', ` ${OLD}-000003 `, 'at000003'])
    assert.equal(canonicalItem(typed), 'AT-000003', typed);
  for (const typed of ['AT-000003-02', '3-02', '3-2', 'at 3 2', '3/2', `${OLD.toLowerCase()}-000003-02`, 'AT–000003–02'])
    assert.equal(canonicalItem(typed), 'AT-000003-02', typed);
  for (const typed of ['', 'Pois 2', 'rose', '0', '1234567', '3-0', '3-100', 'AT-', 'XX-000003', '3 2 1'])
    assert.equal(parseItem(typed), null, typed);
  assert.ok(sameItem('AT-000003', '3'));
  assert.ok(sameItem(`${OLD}-000003`, 'at 3'), 'a row not yet renumbered is found by its number');
  assert.ok(sameItem('AT-000003-02', '3-2'));
  assert.ok(sameItem('AT-000003-02', '3'), 'a design number matches its colours');
  assert.ok(!sameItem('AT-000003-01', '3-2'));
  assert.ok(!sameItem('AT-000004', '3'));
});

test('renumbering text: every old number becomes its AT- twin, both cases, once', () => {
  const before = `{"ref":"${OLD}-000002","sku":"${OLD}-000002-03","flags":{"${OLD.toLowerCase()}-000002":{"star":true}},"note":"ELSV-000002 ${OLD}-0000021"}`;
  const after = renumberText(before);
  assert.equal(after, '{"ref":"AT-000002","sku":"AT-000002-03","flags":{"at-000002":{"star":true}},"note":"ELSV-000002 ' + OLD + '-0000021"}');
  assert.equal(renumberText(after), after, 'idempotent');
  assert.ok(hasOldNumber(before));
  assert.ok(!hasOldNumber('{"ref":"AT-000002"}'));
});

// ---------- the Worker gives the numbers ----------
const sqlite = new DatabaseSync(':memory:');
const stmt = (q: string, v: unknown[]) => ({ run: async () => sqlite.prepare(q).run(...(v as never[])), all: async () => ({ results: sqlite.prepare(q).all(...(v as never[])) as unknown[] }) });
const DB: D1 = { prepare: (q: string) => ({ bind: (...v: unknown[]) => stmt(q, v) }), exec: async (q: string) => sqlite.exec(q), batch: async s => Promise.all(s.map(x => x.run())) };
const KEY = 'k'.repeat(48), env = { DB, ADMIN_TOKEN: KEY } as unknown as Env, ORIGIN = 'https://shop.test';
const call = async (path: string, method = 'GET', body?: unknown) => {
  const url = new URL(ORIGIN + path);
  const r = await designs(new Request(url, { method, headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} }, url);
  return { status: r.status, json: await r.json() as Record<string, never> };
};
const uuid = () => crypto.randomUUID();

test('T-A1: a new design gets the next AT- number, above every number ever given, whatever its prefix', async () => {
  const a = await call('/api/admin/designs', 'POST');
  assert.equal(a.status, 201);
  assert.equal(a.json.reference, 'AT-000001');
  // the first designs of the shop carry the old prefix until the renumbering: the next number is still above them
  sqlite.prepare('INSERT INTO apparel_designs (id, reference, draft, updated) VALUES (?, ?, ?, ?)').run(uuid(), `${OLD}-000009`, '{}', '2026-12-01');
  const b = await call('/api/admin/designs', 'POST');
  assert.equal(b.json.reference, 'AT-000010');
  // a number is never reused: remove the last row, the sequence does not go back
  sqlite.prepare('DELETE FROM apparel_designs WHERE reference = ?').run('AT-000010');
  const c = await call('/api/admin/designs', 'POST');
  assert.equal(c.json.reference, 'AT-000011');
  const refs = (sqlite.prepare('SELECT reference FROM apparel_designs').all() as { reference: string }[]).map(r => r.reference);
  assert.equal(new Set(refs).size, refs.length);
});

test('T-A1: a new colour gets the next suffix; a removed suffix is never given again; the browser cannot choose one', async () => {
  const d = await call('/api/admin/designs', 'POST'), id = d.json.id as string, ref = d.json.reference as string;
  const c1 = uuid(), c2 = uuid(), c3 = uuid();
  const base = { name: 'Essai', type: 'Peach', material: '', composition: '', description: '', designNo: '', care: '', seasons: [], buyUnit: 'm', sellUnit: 'm' };
  const colour = (cid: string, name: string, sku?: string) => ({ id: cid, name, colourNo: '', original: '', ...(sku ? { sku } : {}) });
  let put = await call('/api/admin/designs/' + id, 'PUT', { ...base, updated: d.json.updated, colours: [colour(c1, 'Rose'), colour(c2, 'Bleu', 'AT-999999-77')] });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  assert.deepEqual(put.json.skus, { [c1]: ref + '-01', [c2]: ref + '-02' }, 'a number typed by the browser is ignored');
  // remove the second colour, add a third: it is -03, not -02
  put = await call('/api/admin/designs/' + id, 'PUT', { ...base, updated: put.json.updated, colours: [colour(c1, 'Rose'), colour(c3, 'Vert')] });
  assert.deepEqual(put.json.skus, { [c1]: ref + '-01', [c3]: ref + '-03' });
  // the weight per metre is kept with the draft (1 to 2000 g), and a form that does not send it does not erase it
  put = await call('/api/admin/designs/' + id, 'PUT', { ...base, updated: put.json.updated, weightGm: 50, colours: [colour(c1, 'Rose'), colour(c3, 'Vert')] });
  let got = await call('/api/admin/designs/' + id);
  assert.equal((got.json.record as { draft: { weightGm?: number } }).draft.weightGm, 50);
  put = await call('/api/admin/designs/' + id, 'PUT', { ...base, updated: put.json.updated, colours: [colour(c1, 'Rose'), colour(c3, 'Vert')] });
  got = await call('/api/admin/designs/' + id);
  assert.equal((got.json.record as { draft: { weightGm?: number } }).draft.weightGm, 50);
  put = await call('/api/admin/designs/' + id, 'PUT', { ...base, updated: put.json.updated, weightGm: 99999, colours: [colour(c1, 'Rose')] });
  got = await call('/api/admin/designs/' + id);
  assert.equal((got.json.record as { draft: { weightGm?: number } }).draft.weightGm, undefined, 'an impossible weight is not stored');
});

test('T-A1: the Products search finds a design from six ways of typing its number, before and after the renumbering', () => {
  const row = (ref: string, name: string, skus: string[]) => ({ id: ref.toLowerCase(), designId: 'd-' + ref, ref, name, thumb: '', colours: skus.map(sku => ({ sku, name: 'x' })), shopHref: '', published: true, archived: false }) as never;
  const real = [row('AT-000003', 'Peach « Roses »', ['AT-000003-01', 'AT-000003-02']), row(`${OLD}-000004`, 'Peach « Pois »', [`${OLD}-000004-01`]), row('AT-000033', 'Peach « Ondes »', ['AT-000033-01'])];
  for (const typed of ['AT-000003', 'at-000003', 'at 3', '3', '#3', `${OLD}-000003`, 'n° 3']) {
    const hits = findProducts(typed, real, [], true);
    assert.deepEqual(hits.map(h => h.ref), ['AT-000003'], typed);
    assert.equal(hits[0].href, '#/design/d-AT-000003');
  }
  assert.deepEqual(findProducts('3-2', real, [], true).map(h => h.ref), ['AT-000003-02'], 'a colour number opens its design and shows the colour');
  assert.deepEqual(findProducts('at 4', real, [], true).map(h => h.name), ['Peach « Pois »'], 'a design still carrying the old prefix is found by its number');
  assert.deepEqual(findProducts('roses', real, [], true).map(h => h.ref), ['AT-000003'], 'names still work');
  assert.deepEqual(findProducts('99', real, [], true), []);
});
