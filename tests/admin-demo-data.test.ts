// Demonstration data (owner's point 7 of 3 Dec 2026): the removal is built and never run by itself. It needs the
// owner, it needs the fingerprint of the backup just downloaded, it removes only demonstration rows, and real orders,
// parcels and invoices stay. The browser's made-up business goes the same way, keeping the real fabrics.
// Runs on a local database in memory with the real table definitions; nothing here touches the live database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import { demoData, DEMO_TABLES } from '../src/worker/demo-data.ts';
import { workshopSchema } from '../src/worker/workshop.ts';
import { schema as deliverySchema } from '../src/worker/delivery.ts';
import { accountsSchema } from '../src/worker/accounts.ts';
import { emptyDb, isReal, withoutDemo } from '../src/core/db.ts';
import type { D1, Env } from '../src/worker/chat.ts';
import type { DB } from '../src/core/types.ts';

const KEY = 'k'.repeat(48), ORIGIN = 'https://shop.test';
const call = async (env: Env, path: string, method = 'GET', body?: unknown, auth = true) => {
  const url = new URL(ORIGIN + path);
  const r = await demoData(new Request(url, { method, headers: { ...(auth ? { authorization: 'Bearer ' + KEY } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, url);
  return { status: r.status, headers: r.headers, json: await r.json() as Record<string, never> };
};
const all = async <T>(db: D1, q: string) => (await db.prepare(q).bind().all()).results as T[];
/** Insert a row into a real table, filling every other required column with a plain value of its type. */
async function insert(db: D1, table: string, values: Record<string, unknown>) {
  const cols = await all<{ name: string; type: string; notnull: number; dflt_value: unknown }>(db, `PRAGMA table_info(${table})`);
  const row: Record<string, unknown> = {};
  for (const c of cols) {
    if (c.name in values) row[c.name] = values[c.name];
    else if (c.notnull && c.dflt_value === null) row[c.name] = /INT|REAL/i.test(c.type) ? 0 : c.name === 'lines' || c.name === 'bill' || c.name === 'doc' ? '[]' : 'x';
  }
  for (const k of Object.keys(values)) assert.ok(cols.some(c => c.name === k), `${table} has no column ${k}`);
  const keys = Object.keys(row);
  await db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...keys.map(k => row[k])).run();
}
// one local database for the file (the delivery tables are created once per process), emptied before each test
const DB = d1() as unknown as D1, env = { DB, ADMIN_TOKEN: KEY } as unknown as Env;
async function business() {
  await workshopSchema(DB); await deliverySchema(DB); await accountsSchema(DB);
  for (const t of DEMO_TABLES) await DB.exec(`DELETE FROM ${t}`);
  await DB.exec('DROP TABLE IF EXISTS demo_removals');
  await insert(DB, 'workshop_orders', { id: 'o-demo-1', number: 'AT-2612-0001', demo: 1 });
  await insert(DB, 'workshop_orders', { id: 'o-demo-2', number: 'AT-2612-0002', demo: 1 });
  await insert(DB, 'workshop_orders', { id: 'o-real', number: 'AT-2612-0003', demo: 0 });
  await insert(DB, 'shipments', { id: 'o-demo-1', number: 'AT-2612-0001', demo: 1 });
  await insert(DB, 'shipments', { id: 'o-real', number: 'AT-2612-0003', demo: 0 });
  await insert(DB, 'print_jobs', { id: 'j-demo', shipment_id: 'o-demo-1' });
  await insert(DB, 'print_jobs', { id: 'j-real', shipment_id: 'o-real' });
  await insert(DB, 'invoices', { number: 'DEMO-2026-0001', series: 'DEMO', year: 2026, seq: 1, order_id: 'o-demo-1' });
  await insert(DB, 'invoices', { number: 'AT-2026-0001', series: 'AT', year: 2026, seq: 1, order_id: 'o-real' });
  return { DB, env };
}
const ids = async (db: D1) => Object.fromEntries(await Promise.all(DEMO_TABLES.map(async t => [t, (await all<Record<string, string>>(db, `SELECT * FROM ${t}`)).map(r => r.id || r.number).sort()])));

test('the owner only: nobody else reads, saves or removes the demonstration records; the public status says only a date', async () => {
  const { env, DB } = await business();
  for (const [path, method] of [['/api/admin/demo-data', 'GET'], ['/api/admin/demo-data/backup', 'GET'], ['/api/admin/demo-data/remove', 'POST']] as const)
    assert.equal((await call(env, path, method, method === 'POST' ? { fingerprint: 'x' } : undefined, false)).status, 401, path);
  const status = await call(env, '/api/demo-data/status', 'GET', undefined, false);
  assert.deepEqual(status.json, { removedAt: null });
  assert.equal(Object.values(await ids(DB)).flat().length, 9, 'nothing was touched');
});

test('backup first: no removal without the fingerprint of the backup, none with an old one, then exactly its rows go and the real ones stay', async () => {
  const { env, DB } = await business();
  const seen = await call(env, '/api/admin/demo-data');
  assert.deepEqual(seen.json.counts, { workshop_orders: 2, shipments: 1, print_jobs: 1, invoices: 1 });
  // a press without a backup, or with any other text
  assert.equal((await call(env, '/api/admin/demo-data/remove', 'POST', {})).json.error, 'backup-first');
  assert.equal((await call(env, '/api/admin/demo-data/remove', 'POST', { fingerprint: 'not-the-backup' })).status, 409);
  const backup = await call(env, '/api/admin/demo-data/backup');
  assert.match(backup.headers.get('content-disposition') || '', /attachment; filename="avenue-tissu-demo-backup-\d{4}-\d\d-\d\d\.json"/);
  assert.equal(backup.json.fingerprint, seen.json.fingerprint);
  const saved = backup.json.tables as unknown as Record<string, Record<string, string>[]>;
  assert.deepEqual(saved.workshop_orders.map(r => r.id), ['o-demo-1', 'o-demo-2']);
  assert.deepEqual(saved.invoices.map(r => r.number), ['DEMO-2026-0001']);
  assert.ok(!JSON.stringify(saved).includes('o-real') && !JSON.stringify(saved).includes('AT-2026-0001'), 'a real record is not a demonstration');
  // a demonstration order arrives after the backup: that backup no longer covers everything, so it is refused
  await insert(DB, 'workshop_orders', { id: 'o-demo-3', number: 'AT-2612-0004', demo: 1 });
  const late = await call(env, '/api/admin/demo-data/remove', 'POST', { fingerprint: backup.json.fingerprint });
  assert.equal(late.status, 409); assert.equal(late.json.error, 'backup-outdated');
  assert.equal((await ids(DB)).workshop_orders.length, 4, 'nothing was removed');
  // a new backup, then the removal
  const again = await call(env, '/api/admin/demo-data/backup');
  const done = await call(env, '/api/admin/demo-data/remove', 'POST', { fingerprint: again.json.fingerprint });
  assert.equal(done.status, 200);
  assert.deepEqual(done.json.removed, { workshop_orders: 3, shipments: 1, print_jobs: 1, invoices: 1 });
  assert.deepEqual(await ids(DB), { workshop_orders: ['o-real'], shipments: ['o-real'], print_jobs: ['j-real'], invoices: ['AT-2026-0001'] });
  assert.equal((await call(env, '/api/demo-data/status', 'GET', undefined, false)).json.removedAt, done.json.removedAt);
  assert.deepEqual((await call(env, '/api/admin/demo-data')).json.counts, { workshop_orders: 0, shipments: 0, print_jobs: 0, invoices: 0 });
});

test('a database where the workshop was never opened has no demonstration rows, and says so without failing', async () => {
  const env = { DB: d1(), ADMIN_TOKEN: KEY } as unknown as Env;
  assert.deepEqual((await call(env, '/api/admin/demo-data')).json.counts, { workshop_orders: 0, shipments: 0, print_jobs: 0, invoices: 0 });
});

test('the browser’s made-up business: the real fabrics, their rolls and the settings stay; everything made up goes', () => {
  const db = { ...emptyDb({ lowStockCm: 123 }), seededAt: '2026-06-01',
    products: [{ id: 'real-1', real: true }, { id: 'sample-1' }], rolls: [{ id: 'r1', productId: 'real-1' }, { id: 'r2', productId: 'sample-1' }],
    orders: [{ id: 'o1' }], customers: [{ id: 'c1' }], journal: [{ id: 'j1' }], purchases: [{ id: 'p1' }],
    collections: [{ id: 'mixed', productIds: ['real-1', 'sample-1'], scope: 'manual' }, { id: 'samples-only', productIds: ['sample-1'], scope: 'manual' }],
    site: { announcement: { fr: 'Bonjour' }, featured: ['sample-1', 'real-1'], contactEmail: 'a@b.fr' } } as unknown as DB;
  const out = withoutDemo(db, '2026-12-24T10:00:00.000Z');
  assert.ok(isReal(out) && !isReal(db));
  assert.deepEqual(out.products.map(p => p.id), ['real-1']);
  assert.deepEqual(out.rolls.map(r => r.id), ['r1']);
  assert.deepEqual([out.orders, out.customers, out.journal, out.purchases], [[], [], [], []]);
  assert.deepEqual(out.collections.map(c => [c.id, c.productIds]), [['mixed', ['real-1']]]);
  assert.deepEqual(out.site, { announcement: { fr: 'Bonjour' }, featured: ['real-1'], contactEmail: 'a@b.fr' });
  assert.equal(out.settings.lowStockCm, 123);
  assert.equal(db.products.length, 2, 'the input is not changed');
});
