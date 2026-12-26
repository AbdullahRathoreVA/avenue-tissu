// Demonstration records on the server (owner's point 7 of 3 Dec 2026). The team trains on them, so they stay until
// the owner gives the word; then one press in Settings makes the admin fully real:
//   1. GET  /api/admin/demo-data/backup  every demonstration row as one JSON file, with its fingerprint
//   2. POST /api/admin/demo-data/remove  { fingerprint }: removes exactly the rows of that backup, in one batch
// The removal is refused without the fingerprint of the backup just downloaded, and refused again if a demonstration
// row changed in between (download a new backup). So nothing can be removed that was not saved first.
// What counts as a demonstration: orders that took no payment (workshop_orders.demo = 1), their parcels and print
// jobs, and the invoices of the DEMO- series. Real orders, real invoices, the ledgers, fabrics, stock, leads, chats
// and reviews are never touched. Owner only; GET /api/demo-data/status (public) says only whether and when it was done.
import { json, type D1, type Env } from './chat.ts';
import { ownerAuthorized } from './owner.ts';

export const DEMO_TABLES = ['workshop_orders', 'shipments', 'print_jobs', 'invoices'] as const;
type Table = typeof DEMO_TABLES[number];
/** The demonstration rows of each table. A table that does not exist yet has none. */
const WHERE: Record<Table, string> = {
  workshop_orders: 'demo = 1',
  shipments: 'demo = 1',
  print_jobs: 'shipment_id IN (SELECT id FROM shipments WHERE demo = 1)',
  invoices: "series = 'DEMO'",
};
const KEY: Record<Table, string> = { workshop_orders: 'id', shipments: 'id', print_jobs: 'id', invoices: 'number' };
type Rows = Record<Table, Record<string, unknown>[]>;

const now = () => new Date().toISOString();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function demoRows(db: D1): Promise<Rows> {
  const out = {} as Rows;
  for (const t of DEMO_TABLES) {
    try { out[t] = (await db.prepare(`SELECT * FROM ${t} WHERE ${WHERE[t]} ORDER BY ${KEY[t]}`).bind().all()).results as Record<string, unknown>[]; }
    catch { out[t] = []; } // the table was never created on this database
  }
  return out;
}
/** One short text that changes when any demonstration row changes. */
export const demoFingerprint = async (rows: Rows) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(DEMO_TABLES.map(t => rows[t]))))).slice(0, 32);
const counts = (rows: Rows) => Object.fromEntries(DEMO_TABLES.map(t => [t, rows[t].length])) as Record<Table, number>;
async function log(db: D1) {
  await db.exec('CREATE TABLE IF NOT EXISTS demo_removals (at TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, counts TEXT NOT NULL)');
}
async function removedAt(db: D1): Promise<string | null> {
  try { await log(db); return ((await db.prepare('SELECT at FROM demo_removals ORDER BY at DESC LIMIT 1').bind().all()).results[0] as { at?: string } | undefined)?.at || null; }
  catch { return null; }
}

export async function demoData(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB, path = url.pathname, m = req.method;
  if (path === '/api/demo-data/status' && m === 'GET') {
    const res = json({ removedAt: db ? await removedAt(db) : null });
    res.headers.set('cache-control', 'no-store');
    return res;
  }
  if (!db || !(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  if (path === '/api/admin/demo-data' && m === 'GET') {
    const rows = await demoRows(db);
    return json({ counts: counts(rows), fingerprint: await demoFingerprint(rows), removedAt: await removedAt(db) });
  }
  if (path === '/api/admin/demo-data/backup' && m === 'GET') {
    const rows = await demoRows(db), at = now();
    const res = json({ what: 'Avenue Tissu, demonstration records (backup made before their removal)', madeAt: at, fingerprint: await demoFingerprint(rows), counts: counts(rows), tables: rows });
    res.headers.set('content-disposition', `attachment; filename="avenue-tissu-demo-backup-${at.slice(0, 10)}.json"`);
    res.headers.set('cache-control', 'no-store');
    return res;
  }
  if (path === '/api/admin/demo-data/remove' && m === 'POST') {
    let b: { fingerprint?: unknown } = {};
    try { b = await req.json() as typeof b; } catch { /* no body: refused below */ }
    const rows = await demoRows(db), fp = await demoFingerprint(rows);
    if (typeof b.fingerprint !== 'string' || !b.fingerprint) return json({ error: 'backup-first', message: 'Download the backup first: the removal needs the fingerprint written in it.' }, 400);
    if (b.fingerprint !== fp) return json({ error: 'backup-outdated', message: 'A demonstration record changed after this backup was made. Download a new backup, then remove.' }, 409);
    await log(db);
    const at = now(), c = counts(rows);
    // children first; one batch, so it is all or nothing
    const dels = (['print_jobs', 'shipments', 'workshop_orders', 'invoices'] as Table[]).filter(t => rows[t].length).map(t => db.prepare(`DELETE FROM ${t} WHERE ${WHERE[t]}`).bind());
    await db.batch([...dels, db.prepare('INSERT INTO demo_removals (at, fingerprint, counts) VALUES (?, ?, ?)').bind(at, fp, JSON.stringify(c))]);
    return json({ ok: true, removedAt: at, removed: c });
  }
  return json({ error: 'not found' }, 404);
}
