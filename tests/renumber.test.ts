// T-A2 (Project Omega, package A): scripts/renumber-items.ts on a copy of the database. Run twice it gives the same
// result, leaves no old prefix in any table, keeps stars and model-panel ticks, and changes no `updated` value.
// The script is run as a child process on a SQLite file (it is never imported).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseShopSettings, shopState } from '../src/core/shop-settings.ts';
import { renumberSql, textColumns, oldCountSql, SCHEMA_SQL } from '../src/core/item-number.ts';

const OLD = 'LSV', old = (n: number, c?: number) => `${OLD}-${String(n).padStart(6, '0')}${c ? '-' + String(c).padStart(2, '0') : ''}`;
// the copy lives in its own folder in the git-ignored .real-test (on D: here), never the OS temp folder (C: on this PC,
// which tmpdir() also returns); cleared first in case an interrupted run left it, removed after the last test
const dir = '.real-test/renumber', file = join(dir, 'copy.sqlite');
rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); mkdirSync(dir, { recursive: true });

function seed() {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT);
    CREATE TABLE apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE apparel_photo_data (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, part));
    CREATE TABLE shop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT NOT NULL);
    CREATE TABLE reviews (id TEXT PRIMARY KEY, product TEXT NOT NULL, rating INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL);
    CREATE TABLE review_invites (token_hash TEXT PRIMARY KEY, order_id TEXT NOT NULL, product TEXT NOT NULL);
    CREATE TABLE workshop_orders (id TEXT PRIMARY KEY, number TEXT, lines TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE visit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, path TEXT NOT NULL, label TEXT);`);
  const ins = db.prepare('INSERT INTO apparel_designs (id, reference, draft, updated, published) VALUES (?, ?, ?, ?, ?)');
  for (let n = 1; n <= 9; n++) {
    const colours = [1, 2].map(c => ({ id: `c${n}${c}`, name: 'Coloris ' + c, sku: old(n, c) }));
    ins.run(`d${n}`, old(n), JSON.stringify({ name: 'Peach ' + n, designNo: 'PRIVATE-' + n, colours }), `2026-12-0${n}T10:00:00.000Z`, n === 9 ? null : JSON.stringify({ id: `d${n}`, ref: old(n), colours }));
  }
  ins.run('d10', 'AT-000010', JSON.stringify({ name: 'New', colours: [{ id: 'c101', sku: 'AT-000010-01' }] }), '2026-12-03T10:00:00.000Z', null); // made after the Worker switched
  db.prepare('INSERT INTO apparel_seq VALUES (?, ?)').run('design', 10);
  db.prepare('INSERT INTO apparel_seq VALUES (?, ?)').run('published', 41);
  db.prepare('INSERT INTO apparel_photo_data VALUES (?, ?, ?)').run('p1', 0, `base64${OLD}-000001notanumberforus`);
  db.prepare('INSERT INTO shop_settings VALUES (1, ?, ?)').run(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: { [old(1).toLowerCase()]: { star: true, panel: true }, [old(4).toLowerCase()]: { panel: true }, 'velours-nuit': { star: true } } }), '2026-12-02T08:00:00.000Z');
  db.prepare('INSERT INTO reviews VALUES (?, ?, ?, ?, ?)').run('r1', old(3).toLowerCase(), 5, 'A.', 'Reçu vite.');
  db.prepare('INSERT INTO review_invites VALUES (?, ?, ?)').run('h1', 'o1', old(3).toLowerCase());
  db.prepare('INSERT INTO workshop_orders VALUES (?, ?, ?, ?)').run('o1', 'LN-2612-0001', JSON.stringify([{ sku: old(2, 1), name: 'Peach 2', qty: 250 }]), '2026-12-02T09:00:00.000Z');
  db.prepare('INSERT INTO visit_events (sid, path, label) VALUES (?, ?, ?)').run('s1', `/fr/tissu/peach-roses-${old(3).toLowerCase()}/`, old(3).toLowerCase());
  db.close();
}
const run = (...flags: string[]) => spawnSync(process.execPath, ['scripts/renumber-items.ts', '--db=' + file, ...flags], { encoding: 'utf8' });
const dump = () => {
  const db = new DatabaseSync(file), out: Record<string, unknown[]> = {};
  for (const t of ['apparel_designs', 'apparel_seq', 'apparel_photo_data', 'shop_settings', 'reviews', 'review_invites', 'workshop_orders', 'visit_events']) out[t] = db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all();
  db.close();
  return out;
};

test('T-A2: dry run writes nothing; --apply renumbers every table; a second run changes nothing', () => {
  seed();
  const before = dump();
  const dry = run();
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /Dry run/);
  assert.deepEqual(dump(), before, 'a dry run leaves the database as it was');

  const first = run('--apply');
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(first.stdout, /Old numbers left: 0/);
  const after = dump();
  const second = run('--apply');
  assert.equal(second.status, 0, second.stdout + second.stderr);
  assert.match(second.stdout, /Nothing to do/);
  assert.deepEqual(dump(), after, 'idempotent');

  // same digits, new prefix, in the reference, the draft and the published snapshot (colour numbers too)
  const rows = after.apparel_designs as { id: string; reference: string; draft: string; updated: string; published: string | null }[];
  assert.deepEqual(rows.map(r => r.reference).sort(), ['AT-000001', 'AT-000002', 'AT-000003', 'AT-000004', 'AT-000005', 'AT-000006', 'AT-000007', 'AT-000008', 'AT-000009', 'AT-000010']);
  const d3 = rows.find(r => r.id === 'd3')!;
  assert.deepEqual(JSON.parse(d3.draft).colours.map((c: { sku: string }) => c.sku), ['AT-000003-01', 'AT-000003-02']);
  assert.equal(JSON.parse(d3.published!).ref, 'AT-000003');
  assert.equal(JSON.parse(d3.draft).designNo, 'PRIVATE-3', 'the rest of the draft is untouched');
  // no `updated` changed, the sequences and the catalogue version did not move
  const was = new Map((before.apparel_designs as { id: string; updated: string }[]).map(r => [r.id, r.updated]));
  for (const r of rows) assert.equal(r.updated, was.get(r.id), r.id);
  assert.deepEqual(after.apparel_seq, before.apparel_seq);
  assert.equal((after.shop_settings[0] as { updated: string }).updated, '2026-12-02T08:00:00.000Z');
  // stars and model-panel ticks follow the product to its new id; a sample's flag is untouched
  const settings = parseShopSettings(JSON.parse((after.shop_settings[0] as { json: string }).json));
  assert.deepEqual(settings.flags, { 'at-000001': { star: true, panel: true }, 'at-000004': { panel: true }, 'velours-nuit': { star: true } });
  const state = shopState(settings);
  assert.deepEqual(state.star.sort(), ['at-000001', 'velours-nuit']);
  assert.deepEqual(state.panel.sort(), ['at-000001', 'at-000004']);
  // every other table that stores a product id or a colour number
  assert.equal((after.reviews[0] as { product: string }).product, 'at-000003');
  assert.equal((after.review_invites[0] as { product: string }).product, 'at-000003');
  assert.equal(JSON.parse((after.workshop_orders[0] as { lines: string }).lines)[0].sku, 'AT-000002-01');
  assert.equal((after.workshop_orders[0] as { number: string }).number, 'LN-2612-0001', 'order numbers are not item numbers');
  assert.equal((after.visit_events[0] as { label: string }).label, 'at-000003');
  // photo bytes are never scanned or rewritten
  assert.deepEqual(after.apparel_photo_data, before.apparel_photo_data);
  // no old prefix left in any scanned text column
  const db = new DatabaseSync(file);
  const cols = textColumns(db.prepare(SCHEMA_SQL).all() as { name: string; sql: string }[]);
  assert.ok(cols.length >= 15 && !cols.some(c => c.table === 'apparel_photo_data'));
  for (const c of cols) assert.equal((db.prepare(oldCountSql(c)).get() as { n: number }).n, 0, `${c.table}.${c.column}`);
  db.close();
});

test('the SQL is plain: no quote or percent sign (safe on the wrangler command line), nothing for an empty list', () => {
  const sql = renumberSql([{ table: 'reviews', column: 'product' }, { table: 'bad name', column: 'x' }, { table: 'apparel_photo_data', column: 'data' }], ['000001', '000002', 'x']);
  assert.equal(sql.length, 2, 'one statement per case for the one valid column');
  for (const s of sql) assert.ok(!/["%]/.test(s) && s.startsWith('UPDATE reviews SET product = replace(replace(product, '));
  assert.deepEqual(renumberSql([{ table: 'reviews', column: 'product' }], []), []);
  assert.ok(!/["%]/.test(SCHEMA_SQL));
});

test.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
