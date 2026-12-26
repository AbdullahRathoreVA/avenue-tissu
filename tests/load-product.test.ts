// The one loader for prepared products (scripts/load-product.ts, release of 10 Dec 2026), on a SYNTHETIC intake folder
// (tests/release-intake.ts) and a D1 copy in a plain SQLite file. Nothing remote is touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { makeIntake, nineDesigns } from './release-intake.ts';
import { backupProblem } from '../scripts/load-product.ts';

const ROOT = resolve('.real-test/load-product');
const intake = makeIntake(join(ROOT, 'intake'), 11);
const load = (db: string, ...more: string[]) => execFileSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${intake}`, `--work=${join(ROOT, 'work')}`, `--sqlite=${db}`, ...more], { encoding: 'utf8' });
const rows = (db: string, q: string) => { const d = new DatabaseSync(db, { readOnly: true }); try { return d.prepare(q).all().map(r => ({ ...r })) as Record<string, unknown>[]; } finally { d.close(); } };

test('dry run by default: prints the plan (next number after AT-000009, prices, private cost, every colour in stock) and writes nothing', async () => {
  const db = await nineDesigns(join(ROOT, 'dry.sqlite'));
  const out = load(db);
  assert.match(out, /item number {2}AT-000010 {2}PUBLISHED/);
  assert.match(out, /entered price 2,00 €\/m · shown 2,50 €\/m \(\+25 %\) · cost 0,11 €\/m PRIVATE/);
  assert.match(out, /AT-000010-01 {2}Rouge essai/);
  assert.match(out, /AT-000010-03 {2}Vert essai/);
  assert.match(out, /each stock \{ status: "in", maxCm: 4000 \}/);
  assert.match(out, /family satin/);
  assert.match(out, /DRY RUN: nothing was written/);
  assert.equal(rows(db, 'SELECT COUNT(*) AS n FROM apparel_designs')[0].n, 9, 'the dry run wrote nothing');
});

test('applied to a D1 copy: the product as the shop stores it (number in line, family, stock in, cost only in the draft)', async () => {
  const db = await nineDesigns(join(ROOT, 'apply.sqlite'));
  load(db, '--apply');
  const [r] = rows(db, "SELECT reference, draft, published FROM apparel_designs WHERE reference = 'AT-000010'");
  assert.ok(r, 'AT-000010 was given');
  const draft = JSON.parse(String(r.draft)), pub = JSON.parse(String(r.published));
  assert.equal(draft.costMinor, 11);
  assert.equal(draft.family, 'satin');
  assert.equal(pub.family, 'satin');
  assert.doesNotMatch(String(r.published), /costMinor|colourNo|designNo|supplierId/);
  assert.deepEqual(pub.colours.map((c: { stock: unknown }) => c.stock), [0, 1, 2].map(() => ({ status: 'in', maxCm: 4000 })));
  assert.deepEqual(pub.colours.map((c: { sku: string }) => c.sku), ['AT-000010-01', 'AT-000010-02', 'AT-000010-03']);
  assert.equal(rows(db, "SELECT value FROM apparel_seq WHERE name = 'published'")[0].value, 8, 'the catalogue version moved');
  // pull-real reads it from the copy (published, not archived)
  const out = join(ROOT, 'pulled');
  execFileSync(process.execPath, ['--no-warnings', 'scripts/pull-real.ts', `--sqlite=${db}`, `--out=${out}`], { stdio: 'pipe' });
  const cat = JSON.parse(readFileSync(join(out, 'catalogue.json'), 'utf8'));
  assert.deepEqual(cat.designs.map((d: { ref: string }) => d.ref), ['AT-000010']);
  assert.doesNotMatch(readFileSync(join(out, 'catalogue.json'), 'utf8'), /costMinor|"11"|0[.,]11/);
  // a second load is insert-only: nothing new
  load(db, '--apply');
  assert.equal(rows(db, "SELECT COUNT(*) AS n FROM apparel_designs WHERE reference LIKE 'AT-00001%'")[0].n, 1);
});

test('--draft: admin only; pull-real and the build skip it; the catalogue version does not move', async () => {
  const db = await nineDesigns(join(ROOT, 'draft.sqlite'));
  assert.match(load(db, '--draft'), /DRAFT \(admin only/);
  load(db, '--draft', '--apply');
  const [r] = rows(db, "SELECT reference, published, json_extract(draft, '$.family') AS family FROM apparel_designs WHERE reference = 'AT-000010'");
  assert.equal(r.published, null);
  assert.equal(r.family, 'satin');
  assert.equal(rows(db, "SELECT value FROM apparel_seq WHERE name = 'published'")[0].value, 7);
  const out = join(ROOT, 'pulled-draft');
  execFileSync(process.execPath, ['--no-warnings', 'scripts/pull-real.ts', `--sqlite=${db}`, `--out=${out}`], { stdio: 'pipe' });
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'catalogue.json'), 'utf8')).designs, []);
});

test('one fabric in two widths becomes two products (« Popeline 110 cm » and « Popeline 150 cm »), each with its own number and prices', async () => {
  const db = await nineDesigns(join(ROOT, 'widths.sqlite')), facts = join(ROOT, 'facts.json');
  writeFileSync(facts, JSON.stringify({ family: 'popeline', products: [
    { key: 'popeline-110', name: 'Popeline 110 cm', widthCm: 110, priceMinor: 200, costMinor: 4321 },
    { key: 'popeline-150', name: 'Popeline 150 cm', widthCm: 150, priceMinor: 300, costMinor: 4444 }] }));
  const plan = load(db, `--facts=${facts}`);
  assert.match(plan, /PRODUCT Popeline 110 cm[\s\S]*AT-000010[\s\S]*width 110 cm[\s\S]*shown 2,50 €[\s\S]*PRODUCT Popeline 150 cm[\s\S]*AT-000011[\s\S]*width 150 cm[\s\S]*shown 3,75 €/);
  load(db, `--facts=${facts}`, '--apply');
  const got = rows(db, "SELECT reference, json_extract(published, '$.widthCm') AS w, json_extract(published, '$.priceMinor') AS p, json_extract(draft, '$.costMinor') AS c, json_extract(published, '$.family') AS f FROM apparel_designs WHERE reference > 'AT-000009' ORDER BY reference");
  assert.deepEqual(got, [{ reference: 'AT-000010', w: 110, p: 200, c: 4321, f: 'popeline' }, { reference: 'AT-000011', w: 150, p: 300, c: 4444, f: 'popeline' }]);
});

test('a live load is refused without a D1 export from the last hour', () => {
  const file = join(ROOT, 'backup.sql');
  assert.match(backupProblem('')!, /needs --backup/);
  assert.match(backupProblem(join(ROOT, 'none.sql'))!, /does not exist/);
  writeFileSync(file, 'CREATE TABLE apparel_designs (id TEXT);\n' + '-- padding\n'.repeat(200));
  assert.equal(backupProblem(file), null);
  const old = (Date.now() - 2 * 3600_000) / 1000;
  utimesSync(file, old, old);
  assert.match(backupProblem(file)!, /older than one hour/);
  writeFileSync(join(ROOT, 'other.sql'), 'CREATE TABLE something (id TEXT);\n'.repeat(100));
  assert.match(backupProblem(join(ROOT, 'other.sql'))!, /does not look like a D1 export/);
  // through the command: refused, exit 3, nothing run
  const r = spawnSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${intake}`, `--work=${join(ROOT, 'work')}`, '--apply'], { encoding: 'utf8' });
  assert.equal(r.status, 3);
  assert.match(r.stderr, /REFUSED/);
});

test('an intake that is not prepared yet is reported, never loaded', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${join(ROOT, 'intake', 'src')}`], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /NOT READY: missing a seed spec/);
  assert.ok(existsSync(intake));
});

test('AT-000001 to AT-000009 are never given again: a database that would reuse them is refused', async () => {
  const { numberProblem } = await import('../scripts/load-product.ts');
  assert.equal(numberProblem(10), null);
  assert.equal(numberProblem(0), null, 'no copy: the live D1 decides at load time');
  assert.match(numberProblem(1)!, /never reused/);
  const empty = join(ROOT, 'empty.sqlite');
  new DatabaseSync(empty).close();
  const r = spawnSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${intake}`, `--work=${join(ROOT, 'work')}`, `--sqlite=${empty}`, '--apply'], { encoding: 'utf8' });
  assert.equal(r.status, 5);
  assert.match(r.stderr, /REFUSED: this database would give AT-000001 again/);
  assert.equal(rows(empty, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'apparel_designs'")[0].n, 0, 'nothing written');
});

test('a bolt picture changed after its renditions were made: NOT READY in one line, nothing written', () => {
  const stale = makeIntake(join(ROOT, 'intake-stale'), 11, 'satin-stale');
  const bolt = readdirSync(join(stale, 'product')).find(f => /-\d+\.png$/.test(f))!;
  writeFileSync(join(stale, 'product', bolt), Buffer.concat([readFileSync(join(stale, 'product', bolt)), Buffer.from([0])]));
  const r = spawnSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${stale}`, `--work=${join(ROOT, 'work-stale')}`], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /NOT READY: media for satin-stale is missing or out of date: run scripts\/real-media\.py again\. Nothing was written\./);
  assert.doesNotMatch(r.stdout + r.stderr, /at file:|Buffer/);
  const a = spawnSync(process.execPath, ['--no-warnings', 'scripts/load-product.ts', `--intake=${stale}`, `--work=${join(ROOT, 'work-stale')}`, `--sqlite=${join(ROOT, 'stale.sqlite')}`, '--apply'], { encoding: 'utf8' });
  assert.equal(a.status, 2, 'an apply on a stale intake fails');
});
