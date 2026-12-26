// The real-catalogue seed (scripts/seed-real.ts) against Node's own SQLite, with a SYNTHETIC spec (nothing private):
// references from the D1 sequence, re-runs that change nothing, newly approved model images attached with stable photo
// ids, designs edited in the admin left alone, the owner's rejections kept, the old record archived (never deleted), and
// the shop's /api/designs reading only the published allowlist.
// Project Omega, package I (contracts C1 and C7): the garment of each model image ("See it as") in apparel_photo_tag and
// on the snapshot, the colourway's own image kept first, the tags put back after a publication from the admin, AT-
// numbers that count the earlier prefix, a design taken off the shop left off, the weight entered in the admin kept.
// Owner rule of 3 December 2026: with a freeze list beside the models index, no new picture made by an image model is attached.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { designs as designsApi } from '../src/worker/designs.ts';
import { designToProduct, liveMediaUrl, publicDesign, type Design, type DesignPhoto, type PublishedDesign } from '../src/core/design.ts';
import type { D1, Env } from '../src/worker/chat.ts';

const DIR = resolve('.real-test/seed'), SPEC = join(DIR, 'spec'), MEDIA = join(DIR, 'out');
rmSync(DIR, { recursive: true, force: true });
mkdirSync(join(SPEC, 'models'), { recursive: true }); mkdirSync(MEDIA, { recursive: true });
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** A small fake picture file (the seed only copies bytes; sizes come from media.json). */
const file = (dir: string, name: string, w = 40, h = 50) => {
  const b = Buffer.from(`synthetic ${name} `.repeat(20));
  writeFileSync(join(dir, name), b);
  return { file: name, w, h, mime: name.endsWith('.jpg') ? 'image/jpeg' : 'image/webp', bytes: b.length, sha256: sha(b) };
};
const renditions = (base: string) => ({ display: file(MEDIA, `${base}-display.webp`, 1200, 1500), thumb: file(MEDIA, `${base}-thumb.webp`, 480, 600), ai: file(MEDIA, `${base}-ai.jpg`, 408, 511) });
const OLD = '012832e1-2b15-48df-9d6f-655d40777390', DATE = '2026-12-01T12:00:00.000Z';
const spec = {
  collection: 'Test', namespace: 'synthetic-test', date: DATE, archive: [OLD], models: 'models/index.json',
  defaults: { type: 'peach', material: 'privmat', composition: '', compositionConfirmed: false, widthCm: 110, priceMinor: 300, costMinor: 9876, buyUnit: 'm', sellUnit: 'm', uses: ['dress'], careCodes: [], careNote: '', care: '', collection: 'Test', cover: 'model', stock: { mode: 'untracked', qty: 4000 } },
  designs: [
    { key: 'alpha', name: 'Alpha', pattern: 'floral', seasons: ['spring'], designNo: 'PRIVATE-DESIGN-NO', nameI18n: { fr: 'Alpha', en: 'Alpha EN' },
      colours: [{ name: 'Rouge', colourNo: 'PRIVATE-COLOUR-NO', crop: [0, 0, 10, 10], nameI18n: { fr: 'Rouge', en: 'Red' } }, { name: 'Bleu', crop: [10, 0, 20, 10] }], model: { colour: 0, file: 'alpha-model.jpg', garment: 'dress' } },
    { key: 'beta', name: 'Beta', pattern: 'dots', seasons: ['winter'], colours: [{ name: 'Vert', crop: [0, 0, 5, 5] }] },
  ],
};
// the AI images: the design's own approved model (in the spec) and two generated ones waiting in the models index
const specModel = Buffer.from('alpha model image'), gen = { alpha: Buffer.from('alpha colour 2 image'), beta: Buffer.from('beta colour 1 image') };
writeFileSync(join(SPEC, 'alpha-model.jpg'), specModel);
writeFileSync(join(SPEC, 'models', 'alpha-2.jpg'), gen.alpha); writeFileSync(join(SPEC, 'models', 'beta-1.jpg'), gen.beta);
// "See it as": the same colourway (alpha, colour 1) as other garments, made from the design's own model
const VARIANTS = ['trousers', 'skirt', 'skirt-b', 'dress'] as const;
type Variant = typeof VARIANTS[number];
const variant = Object.fromEntries(VARIANTS.map(v => [v, Buffer.from(`alpha colour 1 as ${v}`)])) as Record<Variant, Buffer>;
for (const v of VARIANTS) writeFileSync(join(SPEC, 'models', `alpha-1-${v}.jpg`), variant[v]);
const colour = (key: string, n: number, name: string, crop: number[], hex: string) => ({ name, ...renditions(`${key}-0${n}`), swatch: file(MEDIA, `${key}-0${n}-swatch.jpg`, 160, 160), hex, hex2: null, crop });
writeFileSync(join(MEDIA, 'media.json'), JSON.stringify({ designs: [
  { key: 'alpha', sourceSha: sha(Buffer.from('alpha source')), source: file(MEDIA, 'alpha-source.jpg', 720, 1280),
    // colourway 1 carries a viewer copy (zoom), as a clean product photo bigger than the page picture does
    colours: [{ ...colour('alpha', 1, 'Rouge', [0, 0, 10, 10], '#C0282D'), zoom: file(MEDIA, 'alpha-01-zoom.webp', 2000, 2000) }, colour('alpha', 2, 'Bleu', [10, 0, 20, 10], '#2F5DA8')],
    models: [{ colour: 0, file: 'alpha-model.jpg', sha: sha(specModel), review: 'approved', ...renditions('alpha-01-model') }, { colour: 1, file: 'alpha-2.jpg', sha: sha(gen.alpha), review: 'pending', ...renditions('alpha-02-model') },
      ...VARIANTS.map(v => ({ colour: 0, file: `alpha-1-${v}.jpg`, sha: sha(variant[v]), review: 'pending', ...renditions(`alpha-01-model-${v}`) }))] },
  { key: 'beta', sourceSha: sha(Buffer.from('beta source')), source: file(MEDIA, 'beta-source.jpg', 720, 1280),
    colours: [colour('beta', 1, 'Vert', [0, 0, 5, 5], '#2E7D5B')], models: [{ colour: 0, file: 'beta-1.jpg', sha: sha(gen.beta), review: 'pending', ...renditions('beta-01-model') }] },
] }));
/** The models index: the two generated colourway images, then the garment variants (pending unless a state is given;
 * `extra` adds or overrides fields of a variant's entry). */
const index = (alpha: string, beta: string, variants: Partial<Record<Variant, string>> = {}, extra: Partial<Record<Variant, Record<string, unknown>>> = {}) => writeFileSync(join(SPEC, 'models', 'index.json'), JSON.stringify([
  { design: 'alpha', colour: 1, file: 'alpha-2.jpg', review: alpha, garment: 'dress' }, { design: 'beta', colour: 0, file: 'beta-1.jpg', review: beta, garment: 'blouse' },
  ...VARIANTS.map(v => ({ design: 'alpha', colour: 0, file: `alpha-1-${v}.jpg`, review: variants[v] || 'pending', garment: v.replace(/-b$/, ''), basedOn: 'alpha-model.jpg', ...(extra[v] || {}) })),
]));
writeFileSync(join(SPEC, 'spec.json'), JSON.stringify(spec));
const seed = (update = false, specFile = 'spec.json', more: string[] = []) => {
  const out = join(DIR, `seed-${Math.random().toString(36).slice(2)}.sql`);
  execFileSync(process.execPath, ['--no-warnings', 'scripts/seed-real.ts', `--spec=${join(SPEC, specFile)}`, `--media=${MEDIA}`, `--out=${out}`, ...(update ? ['--update'] : []), ...more], { stdio: 'pipe' });
  return readFileSync(out, 'utf8');
};

const db = new DatabaseSync(':memory:');
// the record the earlier rebuild left: it must end archived and unpublished, never deleted
db.exec("CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)");
db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').run(OLD, 'LIN-012832E12B1548DF', JSON.stringify({ name: 'Peach', colours: [] }), '2026-12-01T14:27:28.697Z', JSON.stringify({ id: OLD, name: 'Peach', colours: [] }));
const apply = (sql: string) => db.exec(sql);
const one = <T>(q: string, ...v: unknown[]) => db.prepare(q).get(...(v as never[])) as T;
const all = <T>(q: string, ...v: unknown[]) => db.prepare(q).all(...(v as never[])) as T[];
const count = (t: string) => one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).n;
const pub = (ref: string) => JSON.parse(one<{ published: string }>('SELECT published FROM apparel_designs WHERE reference = ?', ref).published) as PublishedDesign;
const snapshot = () => JSON.stringify([count('apparel_designs'), count('apparel_photo'), count('apparel_photo_data'), count('apparel_media'), all('SELECT id, reference, draft, updated, published FROM apparel_designs ORDER BY id'), all('SELECT id, state FROM apparel_photo ORDER BY id')]);
const version = () => one<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'").value;

test('first seed: AT references, a model where one is approved, the old record archived and kept, nothing private in the snapshot', () => {
  index('pending', 'pending');
  apply(seed());
  assert.deepEqual(all<{ reference: string }>('SELECT reference FROM apparel_designs ORDER BY reference').map(r => r.reference), ['AT-000001', 'AT-000002', 'LIN-012832E12B1548DF']);
  const old = one<{ published: string | null; draft: string }>('SELECT published, draft FROM apparel_designs WHERE id = ?', OLD);
  assert.equal(old.published, null);
  assert.equal(JSON.parse(old.draft).archived, DATE);
  const a = pub('AT-000001');
  assert.deepEqual(a.colours.map(c => c.sku), ['AT-000001-01', 'AT-000001-02']);
  assert.deepEqual(a.colours.map(c => c.images.map(i => i.kind)), [['model'], []]);
  assert.equal(a.compositionConfirmed, false); assert.equal(a.composition, '');
  assert.equal(a.colours[0].stock?.maxCm, 4000);
  // sources + originals + the one approved model
  assert.equal(count('apparel_photo'), 2 + 3 + 1);
  for (const ref of ['AT-000001', 'AT-000002']) {
    const text = one<{ published: string }>('SELECT published FROM apparel_designs WHERE reference = ?', ref).published;
    assert.doesNotMatch(text, /costMinor|designNo|colourNo|supplierId|PRIVATE|(?<![\w-])9876(?![\w-])/);
  }
  // the draft keeps the private facts for the owner (D1 only)
  assert.match(one<{ draft: string }>("SELECT draft FROM apparel_designs WHERE reference = 'AT-000001'").draft, /PRIVATE-DESIGN-NO/);
});

test('running the same seed again changes nothing but the catalogue version', () => {
  const before = snapshot(), v = version();
  apply(seed()); apply(seed(true));
  assert.equal(snapshot(), before);
  assert.equal(version(), v + 2);
});

test('--update attaches a newly approved model with a stable id, and stays idempotent', () => {
  index('approved', 'pending');
  apply(seed(true));
  const a = pub('AT-000001'), id = a.colours[1].images[0]?.id;
  assert.deepEqual(a.colours.map(c => c.images.map(i => i.kind)), [['model'], ['model']]);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'seed-made ids are version 5 (never an admin upload)');
  assert.deepEqual(a.colours[1].images[0].r?.thumb, { w: 480, h: 600, m: 'image/webp' });
  const before = snapshot();
  apply(seed(true)); apply(seed(true));
  assert.equal(snapshot(), before);
  assert.equal(pub('AT-000001').colours[1].images[0].id, id);
});

test('a design edited in the admin keeps its draft and snapshot; its new model is attached for its next publication', () => {
  db.prepare("UPDATE apparel_designs SET draft = json_set(draft, '$.name', 'Beta (edited by the owner)'), updated = ? WHERE reference = 'AT-000002'").run('2026-12-03T09:00:00.000Z');
  const snap = one<{ published: string }>("SELECT published FROM apparel_designs WHERE reference = 'AT-000002'").published;
  index('approved', 'approved');
  apply(seed(true));
  const row = one<{ draft: string; published: string }>("SELECT draft, published FROM apparel_designs WHERE reference = 'AT-000002'");
  assert.equal(JSON.parse(row.draft).name, 'Beta (edited by the owner)');
  assert.equal(row.published, snap);
  const id = JSON.parse(row.draft).colours[0].id;
  assert.equal(one<{ n: number }>("SELECT COUNT(*) AS n FROM apparel_photo WHERE variant = ? AND kind = 'model' AND state = 'approved'", id).n, 1);
});

test('the owner’s rejection in the admin wins; an image the index withdraws goes back to review and can return', () => {
  const a = pub('AT-000001'), spec0 = a.colours[0].images[0].id, gen1 = a.colours[1].images[0].id;
  db.prepare("UPDATE apparel_photo SET state = 'rejected' WHERE id = ?").run(spec0);
  apply(seed(true));
  assert.equal(one<{ state: string }>('SELECT state FROM apparel_photo WHERE id = ?', spec0).state, 'rejected');
  assert.deepEqual(pub('AT-000001').colours[0].images, [], 'a rejected image never reaches the shop');
  index('rejected', 'approved');
  apply(seed(true));
  assert.equal(one<{ state: string }>('SELECT state FROM apparel_photo WHERE id = ?', gen1).state, 'review');
  assert.deepEqual(pub('AT-000001').colours[1].images, []);
  index('approved', 'approved');
  apply(seed(true));
  assert.equal(one<{ state: string }>('SELECT state FROM apparel_photo WHERE id = ?', gen1).state, 'approved');
  assert.deepEqual(pub('AT-000001').colours[1].images.map(i => i.id), [gen1]);
  assert.equal(count('apparel_photo'), 2 + 3 + 3, 'never deleted, never duplicated');
});

// ---------- Project Omega, package I: "See it as" garments (C1) and AT- numbers (C7), each on a database of its own ----------
type Img = PublishedDesign['colours'][number]['images'][number] & { garment?: string };
const fresh = () => {
  const d = new DatabaseSync(':memory:');
  const get = <T>(q: string, ...v: unknown[]) => d.prepare(q).get(...(v as never[])) as T;
  const list = <T>(q: string, ...v: unknown[]) => d.prepare(q).all(...(v as never[])) as T[];
  const snap = (key: string) => JSON.parse(get<{ published: string }>("SELECT published FROM apparel_designs WHERE json_extract(draft, '$.name') = ?", key).published) as PublishedDesign & { weightGm?: number };
  const state = () => JSON.stringify([list('SELECT id, reference, draft, updated, published FROM apparel_designs ORDER BY id'), list('SELECT id, state FROM apparel_photo ORDER BY rowid'), list('SELECT photo, garment FROM apparel_photo_tag ORDER BY photo'), get<{ n: number }>('SELECT COUNT(*) AS n FROM apparel_photo_data').n]);
  return { d, get, list, snap, state, apply: (q: string) => d.exec(q), garments: (key: string) => snap(key).colours.map(c => (c.images as Img[]).map(i => i.garment)) };
};
/** What the Worker does on "publish" in the admin today (src/worker/designs.ts): the photos in rowid order through
 * publicDesign(), which knows nothing of garments. */
const adminPublish = (x: ReturnType<typeof fresh>, name: string, updated: string) => {
  const row = x.get<{ id: string; reference: string; draft: string }>("SELECT id, reference, draft FROM apparel_designs WHERE json_extract(draft, '$.name') = ?", name);
  const photos = x.list<DesignPhoto & { generated: number }>('SELECT id, variant, kind, state, source, generated FROM apparel_photo WHERE design = ? ORDER BY rowid', row.id).map(p => ({ ...p, generated: !!p.generated }));
  const published = JSON.stringify(publicDesign({ id: row.id, reference: row.reference, updated, draft: JSON.parse(row.draft) as Design, published: true }, photos, false, '2026-12-01'));
  x.d.prepare('UPDATE apparel_designs SET published = ?, updated = ? WHERE id = ?').run(published, updated, row.id);
};
const omega = fresh();
let cover = '';

test('garments: one cover per colourway, the other garments after it, the tag table and the snapshot agree', () => {
  index('approved', 'approved');
  omega.apply(seed());
  cover = omega.snap('Alpha').colours[0].images[0].id;
  assert.deepEqual(omega.garments('Alpha'), [['dress'], ['dress']]);
  assert.deepEqual(omega.garments('Beta'), [['blouse']]);
  // trousers is listed before skirt in the index: the order on the shop is the fixed one, after the cover
  index('approved', 'approved', { trousers: 'approved', skirt: 'approved' });
  omega.apply(seed(true));
  const images = omega.snap('Alpha').colours[0].images as Img[];
  assert.deepEqual(images.map(i => [i.kind, i.garment]), [['model', 'dress'], ['model', 'skirt'], ['model', 'trousers']]);
  assert.equal(images[0].id, cover, 'the image the colourway had before stays first: it is the cover');
  assert.equal(new Set(images.map(i => i.id)).size, 3);
  const tags = omega.list<{ photo: string; garment: string }>('SELECT photo, garment FROM apparel_photo_tag ORDER BY photo');
  assert.equal(tags.length, 5);
  for (const design of ['Alpha', 'Beta']) for (const c of omega.snap(design).colours) for (const i of c.images as Img[]) assert.equal(tags.find(t => t.photo === i.id)?.garment, i.garment);
  // the Worker lists a design's photos by rowid when the owner publishes: the cover went in first
  const rowids = omega.list<{ id: string }>("SELECT id FROM apparel_photo WHERE kind = 'model' AND variant = ? ORDER BY rowid", omega.snap('Alpha').colours[0].id).map(r => r.id);
  assert.deepEqual(rowids, images.map(i => i.id));
  // the real photo of the colourway carries no garment, and nothing private came with the new field
  assert.equal((omega.snap('Alpha').colours[0].photo as { garment?: string } | undefined)?.garment, undefined);
  assert.doesNotMatch(JSON.stringify(omega.snap('Alpha')), /costMinor|designNo|colourNo|supplierId|PRIVATE|basedOn|review/);
});

test('garments: running the seed again changes nothing but the catalogue version', () => {
  const before = omega.state();
  omega.apply(seed(true)); omega.apply(seed()); omega.apply(seed(true));
  assert.equal(omega.state(), before);
});

test('garments survive a publication from the admin: the next seed puts the tags back, and nothing else moves', () => {
  adminPublish(omega, 'Alpha', '2026-12-03T10:00:00.000Z');
  assert.deepEqual(omega.garments('Alpha'), [[undefined, undefined, undefined], [undefined]], 'the Worker of today rebuilds the snapshot without garments');
  assert.equal(omega.snap('Alpha').colours[0].images[0].id, cover, 'and keeps the cover first (rowid order)');
  const before = JSON.stringify(omega.snap('Alpha')).replace(/,"garment":"[a-z]+"/g, '');
  omega.apply(seed(true));
  assert.deepEqual(omega.garments('Alpha'), [['dress', 'skirt', 'trousers'], ['dress']]);
  assert.equal(JSON.stringify(omega.snap('Alpha')).replace(/,"garment":"[a-z]+"/g, ''), before, 'only the garment was added');
  assert.equal(omega.get<{ updated: string }>("SELECT updated FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Alpha'").updated, '2026-12-03T10:00:00.000Z');
  const again = omega.state();
  omega.apply(seed(true));
  assert.equal(omega.state(), again);
});

test('--tags-only puts the garments back with a small file and touches nothing else', () => {
  const tagsOnly = seed(false, 'spec.json', ['--tags-only']);
  assert.ok(Buffer.byteLength(tagsOnly) < 8000, 'a few kilobytes, no photo in it');
  assert.doesNotMatch(tagsOnly, /INTO apparel_photo_data|INTO apparel_designs|INTO apparel_photo |INTO apparel_media|UPDATE apparel_photo |DELETE FROM/);
  // after a publication from the admin the garments are gone; the small file brings back exactly what the full seed does
  adminPublish(omega, 'Alpha', '2026-12-03T11:00:00.000Z');
  assert.deepEqual(omega.garments('Alpha'), [[undefined, undefined, undefined], [undefined]]);
  const before = JSON.stringify(omega.snap('Alpha')).replace(/,"garment":"[a-z]+"/g, ''), photos = JSON.stringify(omega.list('SELECT id, state FROM apparel_photo ORDER BY rowid'));
  const version = omega.get<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'").value;
  omega.apply(tagsOnly);
  assert.deepEqual(omega.garments('Alpha'), [['dress', 'skirt', 'trousers'], ['dress']]);
  assert.equal(JSON.stringify(omega.snap('Alpha')).replace(/,"garment":"[a-z]+"/g, ''), before, 'only the garment was added');
  assert.equal(JSON.stringify(omega.list('SELECT id, state FROM apparel_photo ORDER BY rowid')), photos);
  assert.equal(omega.get<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'").value, version + 1, 'the shop sees a new catalogue version');
  // and the full seed then finds nothing left to do
  const after = omega.state();
  omega.apply(seed(true));
  assert.equal(omega.state(), after);
  // on an empty database it creates its tables and harms nothing
  const empty = fresh();
  empty.d.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  assert.doesNotThrow(() => empty.apply(tagsOnly));
  assert.throws(() => seed(true, 'spec.json', ['--tags-only']), /do not go together/);
});

test('a withdrawn garment image leaves the shop and the cover stays; a design taken off the shop stays off', () => {
  const x = fresh();
  index('approved', 'approved', { skirt: 'approved', trousers: 'approved' });
  x.apply(seed());
  index('approved', 'approved', { skirt: 'rejected', trousers: 'approved' });
  x.apply(seed(true));
  assert.deepEqual(x.garments('Alpha'), [['dress', 'trousers'], ['dress']]);
  assert.equal(x.get<{ n: number }>("SELECT COUNT(*) AS n FROM apparel_photo WHERE kind = 'model' AND state = 'review'").n, 1, 'kept in D1, hidden');
  // the owner unpublishes Beta in the admin (the Worker sets published to NULL and leaves "updated" alone)
  x.d.exec("UPDATE apparel_designs SET published = NULL WHERE json_extract(draft, '$.name') = 'Beta'");
  x.apply(seed(true)); x.apply(seed());
  assert.equal(x.get<{ published: string | null }>("SELECT published FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Beta'").published, null);
  assert.deepEqual(x.garments('Alpha'), [['dress', 'trousers'], ['dress']]);
});

test('weight per metre: kept when the admin entered it, written when the spec gives it, refused when it is not a weight', () => {
  const x = fresh();
  index('approved', 'approved');
  x.apply(seed());
  assert.equal(x.snap('Alpha').weightGm, undefined, 'no weight is invented');
  x.d.exec("UPDATE apparel_designs SET published = json_set(published, '$.weightGm', 50) WHERE json_extract(draft, '$.name') = 'Alpha'");
  x.apply(seed(true)); x.apply(seed(true));
  assert.equal(x.snap('Alpha').weightGm, 50);
  assert.equal(x.snap('Beta').weightGm, undefined);
  writeFileSync(join(SPEC, 'spec-weight.json'), JSON.stringify({ ...spec, defaults: { ...spec.defaults, weightGm: 52 }, designs: spec.designs.map(d => d.key === 'beta' ? { ...d, weightGm: 180 } : d) }));
  x.apply(seed(true, 'spec-weight.json'));
  assert.equal(x.snap('Alpha').weightGm, 52); assert.equal(x.snap('Beta').weightGm, 180);
  for (const bad of [0, 2001, 49.5, '50']) {
    writeFileSync(join(SPEC, 'spec-bad.json'), JSON.stringify({ ...spec, defaults: { ...spec.defaults, weightGm: bad } }));
    assert.throws(() => seed(true, 'spec-bad.json'), /weightGm/);
  }
});

test('--update splits a design statement over D1\'s size limit into smaller ones with the same effect (Satin and its models, 12 Dec 2026)', () => {
  // a long text makes the draft and the snapshot about 25 KB each: the one upsert would carry the draft twice and the
  // snapshot three times (about 125 KB), over D1's limit
  writeFileSync(join(SPEC, 'spec-big.json'), JSON.stringify({ ...spec, designs: spec.designs.map(d => d.key === 'alpha' ? { ...d, description: 'Lin lavé. '.repeat(2300) } : d) }));
  index('approved', 'approved');
  const sql = seed(true, 'spec-big.json');
  for (const st of sql.split('\n')) assert.ok(Buffer.byteLength(st) < 90_000, `a statement of ${Buffer.byteLength(st)} bytes`);
  // on an empty database it gives what a first seed gives
  const first = fresh(), upd = fresh();
  first.apply(seed(false, 'spec-big.json')); upd.apply(sql);
  assert.equal(upd.state(), first.state());
  // on a seeded one: the new text, the weight the owner entered kept, a design off the shop stays off
  first.d.exec("UPDATE apparel_designs SET published = json_set(published, '$.weightGm', 50), draft = json_set(draft, '$.description', 'old') WHERE json_extract(draft, '$.name') = 'Alpha'");
  first.apply(sql);
  assert.equal(first.snap('Alpha').weightGm, 50);
  assert.equal(first.get<{ n: number }>("SELECT length(json_extract(draft, '$.description')) AS n FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Alpha'").n, 'Lin lavé. '.repeat(2300).length);
  first.d.exec("UPDATE apparel_designs SET published = NULL WHERE json_extract(draft, '$.name') = 'Alpha'");
  first.apply(sql);
  assert.equal(first.get<{ p: string | null }>("SELECT published AS p FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Alpha'").p, null);
  // a design the owner edited in the admin since the seed keeps its draft and snapshot
  first.d.exec("UPDATE apparel_designs SET updated = '2026-12-09T09:00:00.000Z', draft = json_set(draft, '$.description', 'the owner''s text') WHERE json_extract(draft, '$.name') = 'Alpha'");
  first.apply(sql);
  assert.equal(first.get<{ t: string }>("SELECT json_extract(draft, '$.description') AS t FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Alpha'").t, "the owner's text");
});

test('the seed refuses a models index it cannot attach faithfully', () => {
  // two approved pictures of the same garment for one colourway
  index('approved', 'approved', { skirt: 'approved', 'skirt-b': 'approved' });
  assert.throws(() => seed(true), /2 approved images as skirt/);
  // a variant in the garment the colourway's own image already shows
  index('approved', 'approved', { dress: 'approved' });
  assert.throws(() => seed(true), /shows a dress, like the colourway's own image/);
  // a garment the shop does not know, and a variant that names none
  index('approved', 'approved', { skirt: 'approved' }, { skirt: { garment: 'cape' } });
  assert.throws(() => seed(true), /unknown garment "cape"/);
  index('approved', 'approved', { skirt: 'approved' }, { skirt: { garment: '' } });
  assert.throws(() => seed(true), /garment variant without a "garment"/);
  // approved after the renditions were made: it would be left out without a word
  index('approved', 'approved', { skirt: 'approved' }, { skirt: { file: 'alpha-1-later.jpg' } });
  assert.throws(() => seed(true), /approved but has no renditions/);
  index('approved', 'approved');
});

test('no new picture from an image model: with a freeze list, only the listed pictures and the ones made in code are attached', () => {
  const freezeFile = join(SPEC, 'models', 'public-freeze.json');
  const list = (...pictures: Buffer[]) => writeFileSync(freezeFile, JSON.stringify({ date: '2026-12-03', sha256: pictures.map(sha) }));
  const written = () => readdirSync(DIR).filter(f => f.endsWith('.sql')).length;
  index('approved', 'approved', { skirt: 'approved' });
  const without = seed(true);
  // every approved picture is on the list: the same SQL as without a list
  list(specModel, gen.alpha, gen.beta, variant.skirt);
  assert.equal(seed(true), without);
  // a picture approved after the freeze is refused by name, and no SQL file is written
  list(specModel, gen.alpha, gen.beta);
  const files = written();
  assert.throws(() => seed(true), /1 approved model image is not on the list[\s\S]*No new picture made by an image model goes public[\s\S]*alpha-1-skirt\.jpg \(alpha colour 1\)/);
  assert.equal(written(), files);
  // the design's own model in the spec is checked like the others
  list(gen.alpha, gen.beta);
  assert.throws(() => seed(true), /2 approved model images are not on the list[\s\S]*alpha-model\.jpg \(alpha colour 1\), alpha-1-skirt\.jpg \(alpha colour 1\)/);
  // a picture made in code says which code made it, and is attached
  list(specModel, gen.alpha, gen.beta);
  index('approved', 'approved', { skirt: 'approved' }, { skirt: { madeInCode: 'recolour_model.py' } });
  assert.equal(seed(true), without);
  // a picture that is not approved is never a reason to stop
  index('approved', 'approved', { skirt: 'pending', trousers: 'rejected' });
  assert.doesNotThrow(() => seed(true));
  // a list named on the command line must exist
  assert.throws(() => seed(true, 'spec.json', ['--freeze=' + join(SPEC, 'no-such-list.json')]), /does not exist/);
  rmSync(freezeFile);
  index('approved', 'approved');
});

test('numbers: AT- for a new design, counted above both prefixes; a design numbered earlier keeps its reference and its cover', () => {
  // a database like the live one: designs numbered under the earlier prefix, one already under the new one
  const x = fresh();
  x.d.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  const add = x.d.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, NULL)');
  add.run('11111111-1111-4111-8111-111111111111', 'LSV-000007', JSON.stringify({ name: 'Older', colours: [] }), '2026-12-02T08:00:00.000Z');
  add.run('22222222-2222-4222-8222-222222222222', 'AT-000003', JSON.stringify({ name: 'Newer', colours: [] }), '2026-12-02T09:00:00.000Z');
  add.run(OLD, 'LIN-012832E12B1548DF', JSON.stringify({ name: 'Peach', colours: [] }), '2026-12-01T14:27:28.697Z');
  index('approved', 'approved');
  x.apply(seed());
  assert.deepEqual(x.list<{ reference: string }>('SELECT reference FROM apparel_designs ORDER BY reference').map(r => r.reference), ['AT-000003', 'AT-000008', 'AT-000009', 'LIN-012832E12B1548DF', 'LSV-000007']);
  assert.deepEqual(x.snap('Alpha').colours.map(c => c.sku), ['AT-000008-01', 'AT-000008-02']);
  // the nine live designs were numbered under the earlier prefix: an update keeps the reference, the skus and the cover
  const y = fresh();
  y.apply(seed());
  y.d.exec("UPDATE apparel_designs SET reference = replace(reference, 'AT-', 'LSV-'), draft = replace(draft, 'AT-00000', 'LSV-00000'), published = replace(published, 'AT-00000', 'LSV-00000')");
  const first = y.snap('Alpha').colours.map(c => c.images[0]?.id), version = y.get<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'").value;
  index('approved', 'approved', { skirt: 'approved', trousers: 'approved' });
  y.apply(seed(true));
  const a = y.snap('Alpha');
  assert.equal(a.ref, 'LSV-000001');
  assert.deepEqual(a.colours.map(c => c.sku), ['LSV-000001-01', 'LSV-000001-02']);
  assert.deepEqual(a.colours.map(c => c.images[0]?.id), first, "each colourway's first model image is the one it had before");
  assert.deepEqual(y.garments('Alpha'), [['dress', 'skirt', 'trousers'], ['dress']]);
  assert.deepEqual(y.list<{ reference: string }>('SELECT reference FROM apparel_designs ORDER BY reference').map(r => r.reference), ['LSV-000001', 'LSV-000002']);
  assert.equal(y.get<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'").value, version + 1);
  const before = y.state();
  y.apply(seed(true));
  assert.equal(y.state(), before);
  index('approved', 'approved');
});

test('--update --publish puts the seed’s own unedited drafts on the shop; a draft edited in the admin stays a draft', () => {
  const x = fresh();
  index('approved', 'approved');
  x.apply(seed(false, 'spec.json', ['--draft']));
  const rows = () => (x.d.prepare("SELECT json_extract(draft, '$.name') AS name, published IS NOT NULL AS pub FROM apparel_designs WHERE reference LIKE 'AT-%' ORDER BY reference").all() as { name: string; pub: number }[]).map(r => [r.name, r.pub]);
  const ver = () => (x.d.prepare("SELECT value FROM apparel_seq WHERE name = 'published'").get() as { value: number } | undefined)?.value ?? 0;
  assert.deepEqual(rows(), [['Alpha', 0], ['Beta', 0]]);
  x.d.prepare("UPDATE apparel_designs SET updated = ? WHERE json_extract(draft, '$.name') = 'Beta'").run('2026-12-03T09:00:00.000Z');
  const v0 = ver();
  x.apply(seed(true, 'spec.json', ['--publish']));
  assert.deepEqual(rows(), [['Alpha', 1], ['Beta', 0]]);
  assert.equal(ver(), v0 + 1);
  assert.doesNotMatch((x.d.prepare("SELECT published FROM apparel_designs WHERE json_extract(draft, '$.name') = 'Alpha'").get() as { published: string }).published, /costMinor|designNo|colourNo|supplierId/);
  const again = rows(); x.apply(seed(true, 'spec.json', ['--publish'])); assert.deepEqual(rows(), again);
  assert.throws(() => seed(false, 'spec.json', ['--publish']), /goes with --update/);
});

test('a JSON array from a subquery enters json_set through json(), so no SQLite version stores it as text', () => {
  // SQLite 3.54 (Node 24.24) drops the JSON subtype of a scalar subquery over a derived table: colours and images became strings
  const sql = seed(true);
  assert.ok(/json_set\([^;]*json_group_array/.test(sql), 'the seed still rewrites snapshots in SQL');
  assert.equal((sql.match(/(?<!json\()\(SELECT json_group_array\(/g) || []).length, 0, 'every array subquery is wrapped in json( ... )');
  for (const { published } of all<{ published: string }>('SELECT published FROM apparel_designs WHERE published IS NOT NULL')) {
    const snap = JSON.parse(published) as PublishedDesign;
    assert.ok(Array.isArray(snap.colours), 'colours is an array');
    for (const c of snap.colours) assert.ok(Array.isArray(c.images), 'images is an array');
  }
});

test('the shop reads only the published, unarchived designs (/api/designs), as model-first products', async () => {
  const stmt = (q: string, v: unknown[]) => ({ run: async () => db.prepare(q).run(...(v as never[])), all: async () => ({ results: db.prepare(q).all(...(v as never[])) as unknown[] }) });
  const D: D1 = { prepare: (q: string) => ({ bind: (...v: unknown[]) => stmt(q, v) }), exec: async (q: string) => db.exec(q), batch: async s => Promise.all(s.map(x => x.run())) };
  const url = new URL('https://shop.test/api/designs');
  const r = await designsApi(new Request(url), { DB: D } as unknown as Env, { waitUntil() {} }, url);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') || '', /public, max-age=60/);
  const body = await r.json() as { version: number; designs: PublishedDesign[] };
  assert.deepEqual(body.designs.map(d => d.ref).sort(), ['AT-000001', 'AT-000002']);
  assert.equal(body.version, version());
  const p = designToProduct(body.designs.find(d => d.ref === 'AT-000001')!, liveMediaUrl, '2026-12-02')!;
  assert.equal(p.id, 'at-000001'); assert.equal(p.real, true); assert.equal(p.cover, 'model');
  assert.deepEqual(p.composition, []); assert.equal(p.compositionConfirmed, false);
  assert.equal(p.variants[0].colourName?.en, 'Red');
  // the fabric leads every colourway since Owner's order of 10 Dec 2026 (colour 1 lost its model, colour 2 keeps it second)
  assert.deepEqual(p.variants.map(v => v.media?.[0]?.kind), ['photo', 'photo']);
  assert.equal(p.variants[1].media?.[1]?.kind, 'idea-model');
  rmSync(DIR, { recursive: true, force: true });
});

test('the full-screen viewer copy (zoom) is stored beside the photo, named in the snapshot and served by the shop', () => {
  const a = pub('AT-000001'), photo = a.colours[0].photo!;
  assert.deepEqual(photo.r?.zoom, { w: 2000, h: 2000, m: 'image/webp' });
  assert.equal(a.colours[1].photo?.r?.zoom, undefined, 'only a source bigger than the page picture gets one');
  assert.equal(one<{ n: number }>("SELECT COUNT(*) AS n FROM apparel_media WHERE photo = ? AND size = 'zoom'", photo.id).n, 1);
  assert.ok(one<{ n: number }>('SELECT COUNT(*) AS n FROM apparel_photo_data WHERE id = ?', photo.id + '~zoom').n >= 1);
  const p = designToProduct(a, liveMediaUrl, '2026-12-03')!, m = p.variants[0].media!.find(x => x.kind === 'photo')!;
  assert.deepEqual(m.zoom, { src: `/api/design-photos/${photo.id}?s=zoom`, w: 2000, h: 2000 });
  assert.equal(p.variants[1].media!.find(x => x.kind === 'photo')!.zoom, undefined);
});
