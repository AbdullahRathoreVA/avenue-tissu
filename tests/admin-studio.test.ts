// « Créer les photos du studio » (client/admin-studio.ts, worker/designs.ts, scripts/studio-packs.ts): a weak picture never
// goes public, the studio's private bases stay private, and the old « Créer des idées couture » (models on plain colours,
// against the owner's rule) is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { designs, studioRefusal } from '../src/worker/designs.ts';
import { d1 } from '../scripts/d1-local.ts';
import type { Env } from '../src/worker/chat.ts';
import { packsSql, PART } from '../scripts/studio-packs.ts';
import { buildPack, PACK_IDS } from '../src/core/studio-pictures.ts';
import { withPictureRules, waitingForPicture } from '../src/worker/design-facts.ts';

test('the server checks the gate again on every studio picture before keeping it', () => {
  const bolt = JSON.stringify({ de_mean: 1.1, de_median: 1.9 }), model = JSON.stringify({ de_lit: 0.8, de_cast: 1.2, scale_checked: true });
  assert.equal(studioRefusal('original', bolt, { w: 1200, h: 1200 }), null);
  assert.equal(studioRefusal('model', model, { w: 768, h: 960 }), null);
  assert.match(studioRefusal('original', JSON.stringify({ de_mean: 1, de_median: 2.3 }), { w: 1200, h: 1200 })!, /colour off/);
  assert.match(studioRefusal('original', bolt, { w: 1254, h: 1254 })!, /1200 x 1200/);
  assert.match(studioRefusal('model', JSON.stringify({ de_lit: 2.5, de_cast: 1 }), { w: 768, h: 960 })!, /colour off/);
  assert.match(studioRefusal('model', JSON.stringify({ de_lit: 1, de_cast: 1, scale_checked: false }), { w: 768, h: 960 })!, /scale/);
  assert.match(studioRefusal('model', model, { w: 800, h: 1000 })!, /768 x 960/);
  assert.match(studioRefusal('original', 'not json', { w: 1200, h: 1200 })!, /colour check/);
  assert.match(studioRefusal('original', JSON.stringify({}), { w: 1200, h: 1200 })!, /colour off/);
  assert.match(studioRefusal('detail', bolt, { w: 1200, h: 1200 })!, /bolts and garments only/);
  const worker = readFileSync('src/worker/designs.ts', 'utf8');
  assert.ok(worker.includes("const studio = url.searchParams.get('studio') === '1';") && worker.includes('studioRefusal(kind, url.searchParams.get(\'qa\'), imageSize(file))'), 'the photo route refuses a studio picture that fails the gate');
  assert.ok(worker.includes('studioId(crypto.getRandomValues(new Uint8Array(16)))'), 'a studio picture gets the version digit 9');
});

test('a refused colour waits for the PC studio: its roll photo stays private and is never shown in place of a picture', () => {
  const snap = { colours: [{ id: 'c1', original: 'p1', photo: { id: 'p1' }, images: [] }, { id: 'c2', original: 'p2', photo: { id: 'p2' }, images: [] }] };
  const origins = new Map([['p1', 'studio-todo']]);
  const shown = withPictureRules(snap, origins);
  assert.equal(shown.colours[0].original, '');
  assert.ok(!('photo' in shown.colours[0]));
  assert.equal(shown.colours[1].original, 'p2');
  assert.deepEqual(waitingForPicture(snap.colours, origins), ['c1']);
  const worker = readFileSync('src/worker/designs.ts', 'utf8');
  assert.ok(worker.includes("if (!['roll', 'studio-todo'].includes((await photoOrigins(db, id)).get(raw.id) || '')) return json({ ok: true, marked: false });"), 'a product picture already on the shop is never hidden by a refused attempt');
});

test('the studio’s bases: installed as BLOB parts under D1’s statement limit, at most 25 MB, served only on the owner’s route', () => {
  const fake = (id: string) => gzipSync(buildPack({ kind: id.startsWith('roll-') ? 'roll' : 'garment' }, [{ name: 'x', type: 'u8', w: 300, h: 300, c: 1, pred: 0, data: Array.from({ length: 90000 }, (_, i) => (i * 7919) % 251) }]));
  const { sql, bytes } = packsSql(id => new Uint8Array(fake(id)));
  assert.ok(bytes > 0);
  for (const line of sql.trim().split('\n')) assert.ok(line.length < 100_000, 'every statement under 100 KB');
  assert.equal(sql.match(/INSERT INTO studio_pack/g)!.length, PACK_IDS.reduce((n, id) => n + Math.ceil(fake(id).length / PART), 0));
  assert.throws(() => packsSql(id => new Uint8Array(fake(id === 'roll-matte' ? 'blouse-a' : id))), /not the pack it is named after/);
  const worker = readFileSync('src/worker/designs.ts', 'utf8');
  assert.ok(worker.includes('/^\\/api\\/admin\\/designs\\/studio-pack\\/([a-z0-9-]{1,32})$/') && worker.includes('if (!PACK_IDS.includes(pack[1]))'), 'served under /api/admin/ only, by name');
  assert.match(readFileSync('.gitignore', 'utf8'), /^\*\.atsp\.gz$/m);
  const tracked = execSync('git ls-files', { encoding: 'utf8' });
  assert.doesNotMatch(tracked, /\.atsp(\.gz)?$/m, 'no pack in Git');
});

test('« Créer des idées couture » is retired: no code, no route, no help topic; every colour has the studio button', () => {
  for (const f of ['src/client/admin-sewing.ts', 'src/core/sewing.ts', 'scripts/sewing-bases.ts']) assert.ok(!existsSync(f), f);
  const admin = readFileSync('src/client/admin-designs.ts', 'utf8');
  assert.doesNotMatch(admin, /sewing/i);
  assert.ok(admin.includes('${studioButton()}'), 'the studio button under every colour');
  assert.doesNotMatch(readFileSync('src/worker/designs.ts', 'utf8'), /sewing_base/);
  const help = readFileSync('src/core/help.ts', 'utf8');
  assert.doesNotMatch(help, /id: 'sewing-ideas'/);
  assert.match(help, /id: 'studio-pictures'/);
  const studio = readFileSync('src/client/admin-studio.ts', 'utf8');
  assert.ok(studio.includes("loc('Make the studio pictures', 'Créer les photos du studio')"));
  assert.match(studio, /out of its plastic and laid flat.*daylight.*without flash.*parallel to the cloth.*full repeat/s, 'a refusal says which photo would work');
  assert.ok(studio.includes("host.rendition(id, 'tile', await underCap(t.tile))") && /cap = 590_000/.test(studio), 'the tile copy stays under the server’s 600 KB rendition limit');
});

// ---- the save switches the colour to the whole set at once, or changes nothing (the checker's finding of 28 Dec 2026) ----
const DB = d1(), KEY = 'k'.repeat(48), env = { DB, ADMIN_TOKEN: KEY } as unknown as Env, ORIGIN = 'https://shop.test';
const call = async (path: string, method = 'GET', body?: unknown, auth = true) => {
  const url = new URL(ORIGIN + path), raw = body instanceof Uint8Array;
  const r = await designs(new Request(url, { method, headers: { ...(auth ? { authorization: 'Bearer ' + KEY } : {}), ...(raw ? {} : { 'content-type': 'application/json' }) }, ...(body ? { body: raw ? body : JSON.stringify(body) } : {}) }), env, { waitUntil() {} }, url);
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as Record<string, never> : {} as Record<string, never> };
};
/** A small file that reads as a JPEG of w x h; `n` makes each one different. */
const jpg = (w: number, h: number, n: number) => { const b = new Uint8Array(96).fill(n); b.set([255, 216, 255, 192, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255]); return b; };
const BOLT_QA = JSON.stringify({ de_mean: 0.4, de_median: 0.6 }), MODEL_QA = JSON.stringify({ de_lit: 0.5, de_cast: 0.7, scale_checked: true });

async function printedColour() {
  const d = await call('/api/admin/designs', 'POST'), id = d.json.id as string, c = crypto.randomUUID(), base = '/api/admin/designs/' + id;
  const p0 = (await call(`${base}/photos?kind=original&variant=${c}`, 'POST', jpg(1200, 1200, 1))).json.id as string;
  const put = await call(base, 'PUT', { name: 'Ondes', type: 'Peach', material: 'privmat', composition: '', compositionConfirmed: false, description: '', designNo: '', care: '', seasons: [], buyUnit: 'm', sellUnit: 'm', widthCm: 110, priceMinor: 300, updated: d.json.updated,
    colours: [{ id: c, name: 'Bleu', colourNo: '', original: p0 }] });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  // the live garments: a blouse then a skirt, approved and tagged
  const live: string[] = [];
  for (const [n, g] of [[2, 'blouse'], [3, 'skirt']] as const) {
    const m = (await call(`${base}/photos?kind=model&variant=${c}`, 'POST', jpg(768, 960, n))).json.id as string;
    assert.equal((await call(base + '/review', 'POST', { photo: m, garment: g })).status, 200);
    assert.equal((await call(base + '/review', 'POST', { photo: m, state: 'approved' })).status, 200);
    live.push(m);
  }
  assert.equal((await call(base + '/publish', 'POST', {})).status, 200);
  return { id, c, base, p0, live };
}
const studioBolt = async (base: string, c: string, n: number) => {
  const b = (await call(`${base}/photos?kind=original&variant=${c}&studio=1&qa=${encodeURIComponent(BOLT_QA)}`, 'POST', jpg(1200, 1200, n))).json.id as string;
  for (const [size, w] of [['thumb', 480], ['ai', 511], ['swatch', 160], ['zoom', 1600], ['tile', 600]] as const) assert.equal((await call(`${base}/photos/${b}/renditions?size=${size}`, 'POST', jpg(w, w, n))).status, 201, size);
  return b;
};
const studioGarment = async (base: string, c: string, bolt: string, n: number) => {
  const r = await call(`${base}/photos?kind=model&variant=${c}&studio=1&source=${bolt}&qa=${encodeURIComponent(MODEL_QA)}`, 'POST', jpg(768, 960, n));
  if (r.status !== 201) return '';
  const m = r.json.id as string;
  for (const [size, w, h] of [['thumb', 384, 480], ['ai', 400, 500]] as const) assert.equal((await call(`${base}/photos/${m}/renditions?size=${size}`, 'POST', jpg(w, h, n))).status, 201);
  return m;
};
const view = async (id: string) => {
  const s = await call('/api/admin/designs/' + id), rec = s.json.record as unknown as { draft: { colours: { original: string }[] } };
  const photos = s.json.photos as unknown as { id: string; state: string; source: string }[];
  const shop = JSON.stringify(((await call('/api/designs', 'GET', undefined, false)).json.designs as unknown as { id: string }[]).find(x => x.id === id));
  return { original: rec.draft.colours[0].original, approved: photos.filter(p => p.state === 'approved').map(p => p.id), ids: photos.map(p => p.id), tags: s.json.tags as unknown as Record<string, string>, shop };
};

test('a garment upload failing midway: the colour keeps its live pictures, ids and order, and nothing new is public', async () => {
  const { id, c, base, p0, live } = await printedColour(), before = await view(id);
  const bolt = await studioBolt(base, c, 11), blouse = await studioGarment(base, c, bolt, 12);
  assert.ok(bolt.charAt(14) === '9' && blouse.charAt(14) === '9', 'studio pictures carry the version digit 9');
  // the skirt fails (a wrong size here; a lost connection or a refused gate does the same)
  const skirt = await call(`${base}/photos?kind=model&variant=${c}&studio=1&source=${bolt}&qa=${encodeURIComponent(MODEL_QA)}`, 'POST', jpg(800, 1000, 13));
  assert.equal(skirt.status, 400);
  // while waiting, nothing of the attempt is the colour's or public
  const mid = await view(id);
  assert.equal(mid.original, p0);
  assert.ok(!mid.approved.includes(blouse), 'the new garment waits unapproved: never shown');
  assert.deepEqual(mid.approved.filter(p => p !== p0 && p !== bolt), live, 'the live garments unchanged');
  assert.equal(mid.shop, before.shop);
  assert.equal((await call('/api/design-photos/' + bolt, 'GET', undefined, false)).status, 404);
  // an incomplete set cannot be switched in
  const half = await call(base + '/studio', 'POST', { colour: c, original: bolt, models: [{ photo: blouse, garment: 'blouse' }] });
  assert.equal(half.status, 409, JSON.stringify(half.json));
  assert.match(String(half.json.error), /blouse, skirt/);
  // the client discards what it uploaded; a live picture named in the list is never removed
  const gone = await call(base + '/studio', 'POST', { discard: [bolt, blouse, p0, ...live] });
  assert.deepEqual([...(gone.json.removed as unknown as string[])].sort(), [bolt, blouse].sort());
  const after = await view(id);
  assert.equal(after.original, p0);
  assert.deepEqual(after.ids, before.ids, 'the same pictures in the same order');
  assert.deepEqual(after.approved, before.approved);
  assert.deepEqual(after.tags, before.tags);
  assert.equal(after.shop, before.shop, 'the shop reads exactly what it read before');
});

test('a complete set becomes the colour’s pictures in one call: bolt, then the garments in the fabric’s order', async () => {
  const { id, c, base, p0, live } = await printedColour();
  const bolt = await studioBolt(base, c, 21), blouse = await studioGarment(base, c, bolt, 22), skirt = await studioGarment(base, c, bolt, 23);
  const wrong = await call(base + '/studio', 'POST', { colour: c, original: bolt, models: [{ photo: skirt, garment: 'skirt' }, { photo: blouse, garment: 'blouse' }] });
  assert.equal(wrong.status, 409, 'the cold-season garment comes first');
  assert.equal((await call(base + '/studio', 'POST', { colour: c, original: p0, models: [{ photo: blouse, garment: 'blouse' }, { photo: skirt, garment: 'skirt' }] })).status, 400, 'only a studio bolt');
  const ok = await call(base + '/studio', 'POST', { colour: c, original: bolt, models: [{ photo: blouse, garment: 'blouse' }, { photo: skirt, garment: 'skirt' }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const v = await view(id);
  assert.equal(v.original, bolt);
  assert.deepEqual(v.approved.filter(p => ![p0, bolt].includes(p)), [blouse, skirt], 'the new garments approved, the old ones set aside');
  assert.equal(v.tags[blouse], 'blouse'); assert.equal(v.tags[skirt], 'skirt');
  for (const m of live) assert.ok(!v.approved.includes(m));
  // and a discard can no longer touch them
  assert.deepEqual((await call(base + '/studio', 'POST', { discard: [bolt, blouse, skirt] })).json.removed, []);
});

test('a refused photo says how to take one that works: out of the plastic, flat, daylight, no flash, phone parallel, a full repeat', async () => {
  const studio = readFileSync('src/client/admin-studio.ts', 'utf8');
  for (const words of ['out of its plastic and laid flat', 'in daylight', 'without flash', 'phone held parallel to the cloth', 'at least one full repeat of the print',
    'sorti de son plastique et posé à plat', 'à la lumière du jour', 'sans flash', 'téléphone tenu parallèle au tissu', 'au moins une répétition complète du motif'])
    assert.ok(studio.includes(words), words);
  assert.ok(/blur: \['The photo is blurred\.', 'La photo est floue\.'\]/.test(studio), 'a blurred photo has its own reason');
});
