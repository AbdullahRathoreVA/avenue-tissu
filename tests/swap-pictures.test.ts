// scripts/swap-pictures.ts: new pictures on colours already on the shop (the remake of 27 Dec 2026), on a SYNTHETIC
// fabric in a D1 copy (a plain SQLite file). Nothing remote is touched, nothing real is read.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { png } from './release-intake.ts';
import { applySqlite } from '../scripts/load-product.ts';
import { GATE, dropPlan, plan, reader, verify, type DesignRow, type FileInfo, type Manifest } from '../scripts/swap-pictures.ts';

// its own folder per run: two sessions share this checkout, and two runs at once must not share database files
const ROOT = resolve(`.real-test/swap-pictures-${process.pid}`);
rmSync(ROOT, { recursive: true, force: true });
after(() => rmSync(ROOT, { recursive: true, force: true }));
mkdirSync(join(ROOT, 'files'), { recursive: true });
const id = (n: number, v = 5) => `${String(n).padStart(8, '0')}-0000-${v}000-8000-000000000000`;
const DESIGN = id(1, 4), PRINT = id(2), PLAIN = id(3), OLD = { print: id(10), blouse: id(11, 4), skirt: id(12, 4), plain: id(13) };
const NEW = { print: id(20, 8), blouse: id(21, 8), skirt: id(22, 8), plain: id(23, 8) };
const NOW = '2026-12-27T10:00:00.000Z';

let n = 0;
/** A picture file of the given size (a striped PNG), with what the studio would have measured. */
function file(w: number, h: number): FileInfo {
  const bytes = png(w, h, '#aa3355', '#f4f0e8'), path = join(ROOT, 'files', `p${++n}.png`);
  writeFileSync(path, bytes);
  return { path, w, h, mime: 'image/png', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
const boltFiles = () => ({ display: file(1200, 1200), thumb: file(480, 480), ai: file(511, 511), swatch: file(160, 160), zoom: file(1800, 1800), tile: file(600, 400) });
const modelFiles = () => ({ display: file(768, 960), thumb: file(384, 480), ai: file(409, 511) });
const manifest = (): Manifest => ({ round: 'test', made: NOW, colours: [
  { sku: 'AT-000001-01', design: DESIGN, colour: PRINT, old: { original: OLD.print, images: [OLD.blouse, OLD.skirt] },
    bolt: { id: NEW.print, qa: { de_mean: 0.2, de_median: 0.1 }, files: boltFiles() },
    models: [{ id: NEW.blouse, garment: 'blouse', qa: { de_lit: 0.3, de_cast: 0.4, scale_checked: true }, files: modelFiles() }, { id: NEW.skirt, garment: 'skirt', qa: { de_lit: 0.2, de_cast: 0.2, scale_checked: true }, files: modelFiles() }] },
  { sku: 'AT-000001-02', design: DESIGN, colour: PLAIN, old: { original: OLD.plain, images: [] },
    bolt: { id: NEW.plain, qa: { de_mean: 0.5, de_median: 0.4 }, files: boltFiles() }, models: [] },
] });

const oldPhoto = (pid: string) => ({ id: pid, w: 1200, h: 1200, m: 'image/webp', r: { thumb: { w: 480, h: 480, m: 'image/webp' }, zoom: { w: 1254, h: 1254, m: 'image/webp' } } });
const oldModel = (pid: string, garment: string) => ({ id: pid, w: 768, h: 960, m: 'image/webp', r: { thumb: { w: 384, h: 480, m: 'image/webp' } }, kind: 'model', generated: true, garment });
const DRAFT = { name: 'Essai', costMinor: 77, colours: [
  { id: PRINT, name: 'Imprimé essai', colourNo: 'X1', original: OLD.print, hex: '#8D4A5B', sku: 'AT-000001-01', stock: { mode: 'untracked' } },
  { id: PLAIN, name: 'Uni essai', colourNo: 'X2', original: OLD.plain, hex: '#223344', sku: 'AT-000001-02', stock: { mode: 'untracked' } }] };
const PUB = { id: DESIGN, name: 'Essai', priceMinor: 300, ref: 'AT-000001', nameI18n: { fr: 'Essai', ar: 'تجربة' }, colours: [
  { id: PRINT, name: 'Imprimé essai', sku: 'AT-000001-01', original: OLD.print, images: [oldModel(OLD.blouse, 'blouse'), oldModel(OLD.skirt, 'skirt')], photo: oldPhoto(OLD.print), hex: '#8D4A5B', stock: { status: 'in', maxCm: 4000 } },
  { id: PLAIN, name: 'Uni essai', sku: 'AT-000001-02', original: OLD.plain, images: [], photo: oldPhoto(OLD.plain), hex: '#223344', stock: { status: 'in', maxCm: 4000 } }] };

function database(name: string) {
  const f = join(ROOT, name);
  rmSync(f, { force: true });
  const db = new DatabaseSync(f);
  db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  db.exec('CREATE TABLE apparel_photo (id TEXT PRIMARY KEY, design TEXT NOT NULL, variant TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, source TEXT NOT NULL, generated INTEGER NOT NULL, mime TEXT NOT NULL, hash TEXT NOT NULL)');
  db.exec('CREATE TABLE apparel_photo_data (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, part))');
  db.exec('CREATE TABLE apparel_media (photo TEXT NOT NULL, size TEXT NOT NULL, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (photo, size))');
  db.exec('CREATE TABLE apparel_photo_tag (photo TEXT PRIMARY KEY, garment TEXT NOT NULL)');
  db.exec('CREATE TABLE apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  db.exec('CREATE TABLE apparel_photo_origin (photo TEXT PRIMARY KEY, origin TEXT NOT NULL, at TEXT NOT NULL)');
  db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').run(DESIGN, 'AT-000001', JSON.stringify(DRAFT), '2026-12-01', JSON.stringify(PUB));
  const photo = db.prepare("INSERT INTO apparel_photo VALUES (?, ?, ?, ?, 'approved', ?, ?, 'image/webp', 'x')");
  photo.run(OLD.print, DESIGN, PRINT, 'original', '', 0); photo.run(OLD.plain, DESIGN, PLAIN, 'original', '', 0);
  photo.run(OLD.blouse, DESIGN, PRINT, 'model', OLD.print, 1); photo.run(OLD.skirt, DESIGN, PRINT, 'model', OLD.print, 1);
  db.prepare("INSERT INTO apparel_seq VALUES ('published', 55)").run();
  db.close();
  return f;
}
const rows = (f: string) => { const d = reader(f); try { return d.query<DesignRow>('SELECT id, reference, draft, published, updated FROM apparel_designs'); } finally { d.close(); } };
const one = (f: string, q: string) => { const d = reader(f); try { return d.query<Record<string, unknown>>(q); } finally { d.close(); } };
const states = new Map([[OLD.blouse, 'approved'], [OLD.skirt, 'approved']]);

test('the swap: each colour shows its new bolt and models, in place, and nothing else moves', () => {
  const db = database('swap.sqlite'), m = manifest(), before = rows(db)[0];
  const p = plan(m, rows(db), states, NOW);
  assert.deepEqual(p.problems, []);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM apparel_photo')[0].n, 4, 'planning wrote nothing');
  applySqlite(db, p.sql.join('\n'));
  const r = rows(db)[0], draft = JSON.parse(r.draft), pub = JSON.parse(r.published!);
  assert.deepEqual(draft.colours.map((c: { original: string }) => c.original), [NEW.print, NEW.plain]);
  assert.equal(draft.costMinor, 77, 'the private cost stays in the draft');
  assert.deepEqual(pub.colours.map((c: { original: string }) => c.original), [NEW.print, NEW.plain]);
  assert.deepEqual(pub.colours[0].photo, { id: NEW.print, w: 1200, h: 1200, m: 'image/png', r: { thumb: { w: 480, h: 480, m: 'image/png' }, ai: { w: 511, h: 511, m: 'image/png' },
    swatch: { w: 160, h: 160, m: 'image/png' }, zoom: { w: 1800, h: 1800, m: 'image/png' }, tile: { w: 600, h: 400, m: 'image/png' } } });
  assert.deepEqual(pub.colours[0].images.map((i: { id: string; garment: string; kind: string; generated: boolean; w: number; h: number }) => [i.id, i.garment, i.kind, i.generated, i.w, i.h]),
    [[NEW.blouse, 'blouse', 'model', true, 768, 960], [NEW.skirt, 'skirt', 'model', true, 768, 960]]);
  assert.deepEqual(pub.colours[1].images, [], 'a dyed colour stays bolt only');
  // everything that is not a picture is exactly what it was
  const strip = (s: string) => JSON.parse(s, (k, v) => ['original', 'photo', 'images'].includes(k) ? undefined : v);
  assert.deepEqual(strip(r.published!), strip(before.published!));
  assert.deepEqual(strip(r.draft), strip(before.draft));
  assert.doesNotMatch(r.published!, /costMinor|colourNo/);
  assert.equal(r.updated, NOW, 'a later seed --update leaves a swapped design alone');
  assert.equal(one(db, "SELECT value FROM apparel_seq WHERE name = 'published'")[0].value, 56, 'the catalogue version moves');
  assert.deepEqual(one(db, `SELECT id, state FROM apparel_photo WHERE id IN ('${OLD.blouse}', '${OLD.skirt}') ORDER BY id`).map(x => x.state), ['rejected', 'rejected']);
  assert.deepEqual(one(db, `SELECT kind, source, generated, variant FROM apparel_photo WHERE id = '${NEW.skirt}'`)[0], { kind: 'model', source: NEW.print, generated: 1, variant: PRINT });
  const d = reader(db);
  try { assert.deepEqual(verify(m, d), []); } finally { d.close(); }
  // the bytes in D1 are the file's own
  const parts = one(db, `SELECT data FROM apparel_photo_data WHERE id = '${NEW.print}~zoom' ORDER BY part`).map(x => String(x.data)).join('');
  assert.equal(createHash('sha256').update(Buffer.from(parts, 'base64')).digest('hex'), m.colours[0].bolt.files.zoom!.sha256);
  // run again: nothing left to do
  const again = plan(m, rows(db), states, NOW);
  assert.deepEqual([again.sql.length, again.problems.length, again.done], [0, 0, ['AT-000001-01', 'AT-000001-02']]);
});

test('the undo puts both snapshots, the review states and the tables back', () => {
  const db = database('undo.sqlite'), m = manifest(), before = rows(db)[0];
  const p = plan(m, rows(db), states, NOW);
  applySqlite(db, p.sql.join('\n'));
  applySqlite(db, p.undo.join('\n'));
  const r = rows(db)[0];
  assert.deepEqual(JSON.parse(r.published!), JSON.parse(before.published!));
  assert.deepEqual(JSON.parse(r.draft), JSON.parse(before.draft));
  assert.equal(r.updated, before.updated);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM apparel_photo')[0].n, 4);
  assert.equal(one(db, "SELECT COUNT(*) AS n FROM apparel_photo WHERE state = 'approved'")[0].n, 4);
  for (const t of ['apparel_photo_data', 'apparel_media', 'apparel_photo_tag']) assert.equal(one(db, `SELECT COUNT(*) AS n FROM ${t}`)[0].n, 0, t);
  const d = reader(db);
  try { assert.ok(verify(m, d).length > 0, 'verify sees that the swap is not there'); } finally { d.close(); }
});

test('the gate: one failure anywhere and nothing is written for any colour', () => {
  const db = database('gate.sqlite');
  const refused = (change: (m: Manifest) => void, why: RegExp) => {
    const m = manifest(); change(m);
    const p = plan(m, rows(db), states, NOW);
    assert.equal(p.sql.length, 0, 'no SQL');
    assert.match(p.problems.join('\n'), why);
  };
  refused(m => { m.colours[0].bolt.qa.de_median = GATE.deMax + 0.1; }, /AT-000001-01: the bolt is not the cloth's colour/);
  refused(m => { m.colours[0].models[1].qa.de_cast = 2.6; }, /the skirt is not the cloth's colour/);
  refused(m => { m.colours[1].bolt.files.display = file(1254, 1254); }, /AT-000001-02: the bolt must be 1200 x 1200/);
  refused(m => { m.colours[1].bolt.files.zoom = file(1254, 1254); }, /needs a square zoom of 1500 px or more/);
  refused(m => { delete m.colours[1].bolt.files.tile; }, /bolt tile is missing/);
  refused(m => { m.colours[0].models[0].files.display = file(960, 768); }, /the blouse must be 768 x 960/);
  refused(m => { delete m.colours[0].models[0].qa.scale_checked; }, /the blouse: the scale of its photograph was never measured/);
  refused(m => { m.colours[0].models.pop(); }, /it shows blouse \+ skirt today, the manifest brings blouse/);
  refused(m => { m.colours[1].models.push({ id: id(30, 8), garment: 'blouse', qa: { de_lit: 0.1, de_cast: 0.1, scale_checked: true }, files: modelFiles() }); }, /it shows the bolt only today, the manifest brings blouse/);
  refused(m => { m.colours[0].old.original = id(99); }, /its product picture changed since the new one was made/);
  refused(m => { m.colours[0].old.images.reverse(); }, /its model pictures changed since the new ones were made/);
  refused(m => { m.colours[0].bolt.id = id(40, 4); }, /not a studio id/);
  refused(m => { m.colours[0].bolt.files.thumb.bytes += 1; }, /bolt thumb is not the file the studio measured/);
  refused(m => { writeFileSync(m.colours[0].models[0].files.ai.path, png(600, 600, '#000000', '#ffffff')); }, /blouse ai/);
  refused(m => { m.colours.push(m.colours[0]); }, /comes twice/);
  refused(m => { m.colours[0].design = id(77, 4); }, /its fabric is not in the database/);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM apparel_photo')[0].n, 4);
});

test('--fewer: a colour may lose a garment, never its last model, and only when asked', () => {
  const db = database('fewer.sqlite'), m = manifest();
  m.colours[0].models.pop();                      // no photograph of a real skirt in this cloth yet
  const strict = plan(m, rows(db), states, NOW);
  assert.equal(strict.sql.length, 0);
  assert.match(strict.problems.join('\n'), /the manifest brings blouse \(--fewer lets a colour lose a garment\)/);
  const p = plan(m, rows(db), states, NOW, true);
  assert.deepEqual(p.problems, []);
  assert.match(p.report.join('\n'), /AT-000001-01 .*blouse 00000011 -> 00000021, no longer shown: skirt/);
  applySqlite(db, p.sql.join('\n'));
  const pub = JSON.parse(rows(db)[0].published!);
  assert.deepEqual(pub.colours[0].images.map((i: { id: string; garment: string }) => [i.id, i.garment]), [[NEW.blouse, 'blouse']]);
  assert.deepEqual(one(db, `SELECT state FROM apparel_photo WHERE id IN ('${OLD.blouse}', '${OLD.skirt}')`).map(x => x.state), ['rejected', 'rejected'], 'the old skirt is not shown either');
  const d = reader(db);
  try { assert.deepEqual(verify(m, d), []); } finally { d.close(); }
  // never the last model, never another order, never a garment the colour does not show
  const fresh = database('fewer2.sqlite');
  const refused = (change: (m: Manifest) => void, why: RegExp) => {
    const x = manifest(); change(x);
    const r = plan(x, rows(fresh), states, NOW, true);
    assert.equal(r.sql.length, 0); assert.match(r.problems.join('\n'), why);
  };
  refused(x => { x.colours[0].models = []; }, /it shows blouse \+ skirt today, the manifest brings the bolt only/);
  refused(x => { x.colours[0].models.reverse(); }, /the manifest brings skirt \+ blouse/);
  refused(x => { x.colours[0].models = [{ ...x.colours[0].models[0], garment: 'dress' }]; }, /the manifest brings dress/);
  refused(x => { x.colours[1].models.push({ id: id(30, 8), garment: 'blouse', qa: { de_lit: 0.1, de_cast: 0.1, scale_checked: true }, files: modelFiles() }); }, /it shows the bolt only today/);
});

test('--regarment: a printed colour may wear other garments the shop knows, a dyed colour never gets a model', () => {
  const db = database('regarment.sqlite'), m = manifest();
  m.colours[0].models = [{ ...m.colours[0].models[0], garment: 'dress' }, m.colours[0].models[1]];       // a dress in place of the blouse
  assert.match(plan(m, rows(db), states, NOW).problems.join('\n'), /it shows blouse \+ skirt today, the manifest brings dress \+ skirt/);
  const p = plan(m, rows(db), states, NOW, false, true);
  assert.deepEqual(p.problems, []);
  applySqlite(db, p.sql.join('\n'));
  const pub = JSON.parse(rows(db)[0].published!);
  assert.deepEqual(pub.colours[0].images.map((i: { id: string; garment: string }) => [i.id, i.garment]), [[NEW.blouse, 'dress'], [NEW.skirt, 'skirt']]);
  const d = reader(db);
  try { assert.deepEqual(verify(m, d), []); } finally { d.close(); }
  const fresh = database('regarment2.sqlite');
  const refused = (change: (m: Manifest) => void, why: RegExp) => {
    const x = manifest(); change(x);
    const r = plan(x, rows(fresh), states, NOW, false, true);
    assert.match(r.problems.join('\n'), why); assert.equal(r.sql.length, 0);
  };
  refused(x => { x.colours[0].models = []; }, /the manifest brings the bolt only/);
  refused(x => { x.colours[0].models = [{ ...x.colours[0].models[0], garment: 'cape' }]; }, /the manifest brings cape/);
  refused(x => { x.colours[0].models = [x.colours[0].models[0], { ...x.colours[0].models[1], garment: 'blouse' }]; }, /the manifest brings blouse \+ blouse/);
  refused(x => { x.colours[1].models.push({ id: id(30, 8), garment: 'blouse', qa: { de_lit: 0.1, de_cast: 0.1, scale_checked: true }, files: modelFiles() }); }, /it shows the bolt only today/);
});

test('--drop-old: the replaced pictures leave the database once the swap is in place, and only then', () => {
  const db = database('drop.sqlite'), m = manifest(), LEFT = id(14, 4), OTHER = id(15, 4);
  {
    const d = new DatabaseSync(db);
    // an outdated picture made from the old bolt, another colour's untouched one, and stored bytes for the old ones
    d.prepare("INSERT INTO apparel_photo VALUES (?, ?, ?, 'model', 'rejected', ?, 1, 'image/webp', 'x')").run(LEFT, DESIGN, PRINT, OLD.print);
    d.prepare("INSERT INTO apparel_photo VALUES (?, ?, ?, 'flatlay', 'approved', ?, 0, 'image/webp', 'x')").run(OTHER, DESIGN, id(9), id(8));
    const data = d.prepare('INSERT INTO apparel_photo_data VALUES (?, ?, ?)'), media = d.prepare("INSERT INTO apparel_media VALUES (?, ?, 'image/webp', 10, 10, 30)");
    for (const [k, len] of [[OLD.print, 400], [`${OLD.print}~thumb`, 100], [`${OLD.print}~tile`, 300], [OLD.blouse, 200], [LEFT, 50], [OTHER, 70]] as const) data.run(k, 0, 'A'.repeat(len));
    for (const [ph, size] of [[OLD.print, ''], [OLD.print, 'thumb'], [OLD.print, 'tile'], [OLD.blouse, ''], [OTHER, '']] as const) media.run(ph, size);
    d.prepare('INSERT INTO apparel_photo_tag VALUES (?, ?)').run(OLD.blouse, 'blouse');
    d.prepare("INSERT INTO apparel_photo_origin VALUES (?, 'roll', '2026-12-01')").run(OLD.plain);
    d.close();
  }
  const drop = () => { const d = reader(db); try { return dropPlan(m, d); } finally { d.close(); } };
  const early = drop();
  assert.equal(early.sql.length, 0, 'nothing is deleted before the swap');
  assert.match(early.problems.join('\n'), /the swap is not in place/);
  applySqlite(db, plan(m, rows(db), states, NOW).sql.join('\n'));
  const p = drop();
  assert.deepEqual(p.problems, []);
  assert.deepEqual([...p.ids].sort(), [OLD.print, OLD.blouse, OLD.skirt, OLD.plain, LEFT].sort());
  assert.equal(p.chars, 400 + 100 + 300 + 200 + 50, 'what the delete frees');
  applySqlite(db, p.sql.join('\n'));
  const gone = `'${[OLD.print, OLD.blouse, OLD.skirt, OLD.plain, LEFT].join("', '")}'`;
  assert.equal(one(db, `SELECT COUNT(*) AS n FROM apparel_photo WHERE id IN (${gone})`)[0].n, 0);
  assert.equal(one(db, `SELECT COUNT(*) AS n FROM apparel_photo_data WHERE substr(id, 1, 36) IN (${gone})`)[0].n, 0);
  assert.equal(one(db, `SELECT COUNT(*) AS n FROM apparel_media WHERE photo IN (${gone})`)[0].n, 0);
  assert.equal(one(db, `SELECT COUNT(*) AS n FROM apparel_photo_tag WHERE photo IN (${gone})`)[0].n, 0);
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM apparel_photo_origin')[0].n, 0);
  assert.equal(one(db, `SELECT id FROM apparel_photo_data WHERE id = '${OTHER}'`).length, 1, 'another colour keeps its pictures');
  assert.equal(one(db, 'SELECT COUNT(*) AS n FROM apparel_photo')[0].n, 5, 'the four new pictures and the other colour');
  const d = reader(db);
  try { assert.deepEqual(verify(m, d), [], 'the shop still shows the new pictures'); } finally { d.close(); }
  const again = drop();
  assert.deepEqual([again.ids.length, again.sql.length, again.problems.length], [0, 0, 0], 'a second run has nothing to delete');

  // a fabric that still names an old picture keeps every old picture
  const db2 = database('drop2.sqlite');
  applySqlite(db2, plan(m, rows(db2), states, NOW).sql.join('\n'));
  const x = new DatabaseSync(db2);
  x.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, NULL)').run(id(5, 4), 'AT-000002', JSON.stringify({ colours: [{ id: id(6), original: OLD.blouse }] }), '2026-12-01');
  x.close();
  const d2 = reader(db2);
  try {
    const held = dropPlan(m, d2);
    assert.equal(held.sql.length, 0);
    assert.match(held.problems.join('\n'), new RegExp(`${OLD.blouse} is still named by a fabric`));
  } finally { d2.close(); }
  assert.equal(one(db2, `SELECT COUNT(*) AS n FROM apparel_photo WHERE id = '${OLD.print}'`)[0].n, 1);
});
