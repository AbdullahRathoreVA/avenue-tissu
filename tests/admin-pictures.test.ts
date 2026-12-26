// Picture rules of 3 December 2026, on the server (package A): a roll photo uploaded in the editor stays private, the
// colourway is published without a fabric picture and the admin lists it as waiting for its product picture; a picture
// made by the image model is never published; a product picture written by the picture pipeline is published as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import { designs } from '../src/worker/designs.ts';
import { waitingForPicture, withPictureRules } from '../src/worker/design-facts.ts';
import type { Env } from '../src/worker/chat.ts';

const DB = d1(), KEY = 'k'.repeat(48), env = { DB, ADMIN_TOKEN: KEY } as unknown as Env, ORIGIN = 'https://shop.test';
const call = async (path: string, method = 'GET', body?: unknown, auth = true) => {
  const url = new URL(ORIGIN + path), raw = body instanceof Uint8Array;
  const r = await designs(new Request(url, { method, headers: { ...(auth ? { authorization: 'Bearer ' + KEY } : {}), ...(raw ? {} : { 'content-type': 'application/json' }) }, ...(body ? { body: raw ? body : JSON.stringify(body) } : {}) }), env, { waitUntil() {} }, url);
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as Record<string, never> : {} as Record<string, never> };
};
/** A tiny file that starts like a JPEG; `n` makes each one different. */
const jpeg = (n: number) => { const b = new Uint8Array(64).fill(n); b.set([255, 216, 255, 224]); return b; };

test('withPictureRules: a raw roll photo and an image-model picture leave the snapshot, everything else stays', () => {
  const snap = { name: 'Essai', colours: [
    { id: 'a', original: 'p1', photo: { id: 'p1' }, images: [{ id: 'm1' }, { id: 'm2' }] },
    { id: 'b', original: 'p2', photo: { id: 'p2' }, images: [{ id: 'm3' }] },
  ] };
  assert.equal(withPictureRules(snap, new Map()), snap, 'nothing recorded: the snapshot is returned as it is');
  const out = withPictureRules(snap, new Map([['p2', 'roll'], ['m2', 'image-model']]));
  assert.deepEqual(out.colours[0], { id: 'a', original: 'p1', photo: { id: 'p1' }, images: [{ id: 'm1' }] });
  assert.deepEqual(out.colours[1], { id: 'b', original: '', images: [{ id: 'm3' }] });
  assert.ok(!JSON.stringify(out).includes('p2') && !JSON.stringify(out).includes('m2'));
  assert.equal(snap.colours[1].original, 'p2', 'the input is not changed');
  assert.deepEqual(waitingForPicture([{ id: 'a', original: 'p1' }, { id: 'b', original: 'p2' }], new Map([['p2', 'roll']])), ['b']);
});

test('the editor’s roll photo stays private: the colour is published without a fabric picture and waits for its product picture', async () => {
  const d = await call('/api/admin/designs', 'POST'), id = d.json.id as string, c1 = crypto.randomUUID(), c2 = crypto.randomUUID();
  // c1: its picture arrives as the picture pipeline writes it (no mark); c2: a roll photo from the editor (raw=1)
  const p1 = (await call(`/api/admin/designs/${id}/photos?kind=original&variant=${c1}`, 'POST', jpeg(1))).json.id as string;
  const p2 = (await call(`/api/admin/designs/${id}/photos?kind=original&variant=${c2}&raw=1`, 'POST', jpeg(2))).json.id as string;
  assert.ok(p1 && p2 && p1 !== p2);
  const put = await call('/api/admin/designs/' + id, 'PUT', { name: 'Ondes', type: 'Peach', material: 'privmat', composition: '', compositionConfirmed: false, description: '', designNo: '', care: '', seasons: [], buyUnit: 'm', sellUnit: 'm', widthCm: 110, priceMinor: 300, updated: d.json.updated,
    colours: [{ id: c1, name: 'Bleu', colourNo: '', original: p1 }, { id: c2, name: 'Vert', colourNo: '', original: p2 }] });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  const state = await call('/api/admin/designs/' + id);
  assert.deepEqual(state.json.origins, { [p2]: 'roll' });
  assert.deepEqual(state.json.waiting, [c2]);
  const pub = await call(`/api/admin/designs/${id}/publish`, 'POST', {});
  assert.equal(pub.status, 200, JSON.stringify(pub.json));
  const shop = await call('/api/designs', 'GET', undefined, false), mine = (shop.json.designs as unknown as { id: string; colours: { id: string; name: string; sku: string; original: string; photo?: { id: string } }[] }[]).find(x => x.id === id)!;
  assert.equal(mine.colours.length, 2, 'both colours are on sale');
  assert.equal(mine.colours[0].photo?.id, p1);
  assert.equal(mine.colours[1].original, '');
  assert.equal('photo' in mine.colours[1], false);
  assert.match(mine.colours[1].sku, /^AT-\d{6}-02$/, 'the waiting colour keeps its item number');
  assert.ok(!JSON.stringify(shop.json).includes(p2), 'the roll photo is named nowhere in what the shop reads');
  assert.equal((await call('/api/design-photos/' + p1, 'GET', undefined, false)).status, 200);
  assert.equal((await call('/api/design-photos/' + p2, 'GET', undefined, false)).status, 404, 'the public address of the roll photo does not exist');
  assert.equal((await call('/api/admin/design-photos/' + p2)).status, 200, 'the owner still sees it in the admin');
  // the preview the owner opens shows the same as the shop
  const prev = await call(`/api/admin/designs/${id}/preview`);
  assert.equal((prev.json.design as unknown as { colours: { original: string }[] }).colours[1].original, '');
  // the product picture sent again from the editor is still the product picture (same bytes, same photo, no mark)
  const again = (await call(`/api/admin/designs/${id}/photos?kind=original&variant=${c1}&raw=1`, 'POST', jpeg(1))).json.id;
  assert.equal(again, p1);
  assert.deepEqual((await call('/api/admin/designs/' + id)).json.origins, { [p2]: 'roll' });
});

test('T-A3: the purchase price and the supplier’s design and colour numbers appear in nothing the public can read', async () => {
  const d = await call('/api/admin/designs', 'POST'), id = d.json.id as string, c1 = crypto.randomUUID();
  const p1 = (await call(`/api/admin/designs/${id}/photos?kind=original&variant=${c1}`, 'POST', jpeg(7))).json.id as string;
  const SECRET = { costMinor: 13579, designNo: 'SUPPLIER-33062-PRIVATE', colourNo: 'COLNO-778-PRIVATE' };
  const put = await call('/api/admin/designs/' + id, 'PUT', { name: 'Roses', type: 'Peach', material: 'privmat', composition: '', compositionConfirmed: false, description: '', designNo: SECRET.designNo, care: '', seasons: [], buyUnit: 'm', sellUnit: 'm', widthCm: 110,
    priceMinor: 300, costMinor: SECRET.costMinor, weightGm: 120, updated: d.json.updated, colours: [{ id: c1, name: 'Rose', colourNo: SECRET.colourNo, original: p1 }] });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  // the owner's own copy keeps them
  const own = JSON.stringify((await call('/api/admin/designs/' + id)).json);
  for (const v of Object.values(SECRET)) assert.ok(own.includes(String(v)), `the owner keeps ${v}`);
  assert.equal((await call(`/api/admin/designs/${id}/publish`, 'POST', {})).status, 200);
  // what the shop reads, and the owner's preview of it
  const shop = JSON.stringify((await call('/api/designs', 'GET', undefined, false)).json), preview = JSON.stringify((await call(`/api/admin/designs/${id}/preview`)).json);
  assert.ok(shop.includes('"Roses"'), 'the design is published');
  for (const v of Object.values(SECRET)) { assert.ok(!shop.includes(String(v)), `${v} is in the public catalogue`); assert.ok(!preview.includes(String(v)), `${v} is in the preview`); }
  assert.ok(!/costMinor|designNo|colourNo/.test(shop), 'no private field name either');
  assert.ok(shop.includes('"weightGm":120'), 'the weighed weight is public: it prices the parcel (contract C1)');
  // and nobody but the owner reads the admin copy
  for (const path of ['/api/admin/designs', '/api/admin/designs/' + id, `/api/admin/designs/${id}/preview`]) assert.equal((await call(path, 'GET', undefined, false)).status, 401, path);
});
