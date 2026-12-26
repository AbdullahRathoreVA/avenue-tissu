// « Suivre ma commande » on the « Mon compte » page (18 Dec 2026): POST /api/track { number, email } answers where a real
// order is, for the shopper who paid it. The shop has no customer accounts: the order number and the e-mail given at
// checkout together are the key. Rules (tests/account-page.test.ts):
// - same origin and JSON only, like /api/orders; at most 10 lookups an hour per connection (the hashed key of the
//   workshop, never the address itself), 429 with retry-after past it;
// - an answer only when the e-mail matches the parcel's e-mail (spaces and capitals ignored); a wrong number and a wrong
//   e-mail get exactly the same answer, from the same query, so a lookup never tells whether a number exists;
// - real orders only (demo = 0 on the order and the parcel; TEST-… never), and only what the shopper needs: number, status,
//   dates, carrier, tracking number and the carrier's tracking page. Never the address, the name, the phone or the e-mail.
// The parcel row (delivery.ts, kept 400 days, its e-mail erased 90 days after the hand-over) is the source; the workshop
// order (workshop.ts, kept 30 days) adds the status and the ship-by day while it exists.
import { json, type D1, type Env } from './chat.ts';
import { sameOrigin } from './owner.ts';
import { ipKey, STATUSES } from './workshop.ts';
import { schema as deliverySchema, SHIPMENTS_TABLE } from './delivery.ts';

const TRIES = 'track_tries', PER_HOUR = 10, ALL_PER_HOUR = 600;
const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: T[] }).results;
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const ready = new WeakSet<object>(); // finished setups only (see once() in chat.ts)
async function schema(db: D1) {
  if (ready.has(db)) return;
  await deliverySchema(db); // the parcels, and the workshop orders with them
  await db.exec(`CREATE TABLE IF NOT EXISTS ${TRIES} (ip TEXT NOT NULL, at TEXT NOT NULL)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${TRIES}_ip ON ${TRIES} (ip, at)`);
  ready.add(db);
}
/** The order number as typed (« cmd-2612-0001 », spaces, a dash too many): capitals, letters, digits and dashes. */
export const orderNumber = (v: unknown) => String(v ?? '').toUpperCase().replace(/[\s_]+/g, '').replace(/[^A-Z0-9-]/g, '').slice(0, 40);
/** The e-mail as SQLite's lower() and trim() see it: the comparison runs in the query itself. */
const mailKey = (v: unknown) => String(v ?? '').trim().replace(/[A-Z]/g, c => c.toLowerCase()).slice(0, 254);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The carrier's own tracking page (Colissimo is La Poste's): only for a carrier the shop hands parcels to. */
export const trackingUrl = (carrier: string, tracking: string | null) => tracking && /^(colissimo|laposte)$/i.test(carrier) ? `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(tracking)}` : null;
const NOT_FOUND = () => json({ error: 'not_found' }, 404);

type Row = { number: string; created_at: string; carrier: string; tracking: string | null; handed_at: string | null; status: string | null; w_created: string | null; ship_by: string | null; shipped_at: string | null };
/** POST /api/track */
export async function track(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!sameOrigin(req) || !/^application\/json\b/i.test(req.headers.get('content-type') || '')) return json({ error: 'forbidden' }, 403);
  const db = env.DB;
  if (!db) return json({ error: 'unavailable' }, 503);
  await schema(db);
  const ip = await ipKey(req, env), hour = ago(3600e3);
  // every lookup counts, found or not, so numbers cannot be tried one after another
  const [[mine], [every]] = await Promise.all([
    all<{ n: number; first: string | null }>(db, `SELECT COUNT(*) AS n, MIN(at) AS first FROM ${TRIES} WHERE ip = ? AND at > ?`, ip, hour),
    all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${TRIES} WHERE at > ?`, hour),
  ]);
  if (mine.n >= PER_HOUR || every.n >= ALL_PER_HOUR) {
    const retry = mine.n >= PER_HOUR && mine.first ? Math.min(3600, Math.max(1, Math.ceil((Date.parse(mine.first) + 3600e3 - Date.now()) / 1000))) : 600;
    const res = json({ error: 'slow_down', retry }, 429);
    res.headers.set('retry-after', String(retry));
    return res;
  }
  await run(db, `INSERT INTO ${TRIES} (ip, at) VALUES (?, ?)`, ip, now());
  if (Math.random() < 0.05) await run(db, `DELETE FROM ${TRIES} WHERE at < ?`, ago(864e5)).catch(() => null);
  let b: Record<string, unknown>;
  try { const raw = await req.text(); if (raw.length > 2000) throw new Error('too large'); b = JSON.parse(raw || '{}'); if (!b || typeof b !== 'object') throw new Error('not an object'); }
  catch { return json({ error: 'invalid' }, 400); }
  const number = orderNumber(b.number), email = mailKey(b.email);
  if (!number || !EMAIL.test(email)) return json({ error: 'invalid' }, 400);
  // one query for both keys: no row for a wrong number and no row for a wrong e-mail, the same way
  const [r] = await all<Row>(db, `SELECT s.number, s.created_at, s.carrier, s.tracking, s.handed_at, w.status, w.created_at AS w_created, w.ship_by, w.shipped_at
    FROM ${SHIPMENTS_TABLE} s LEFT JOIN workshop_orders w ON w.id = s.id
    WHERE s.number = ? AND s.email IS NOT NULL AND lower(trim(s.email)) = ? AND s.demo = 0 AND (w.id IS NULL OR w.demo = 0) AND s.number NOT LIKE 'TEST-%'
    ORDER BY s.created_at DESC LIMIT 1`, number, email);
  if (!r) return NOT_FOUND();
  // the workshop's step while its order is kept; then the parcel: handed to the carrier, or still being prepared
  const known = (STATUSES as readonly string[]).includes(r.status || '') ? r.status! : null;
  const status = known && !(r.handed_at && ['new', 'cutting', 'ready'].includes(known)) ? known : r.handed_at ? 'shipped' : 'new';
  const tracking = r.tracking || null;
  return json({ order: {
    number: r.number, status, created: r.w_created || r.created_at, shipBy: r.ship_by || null,
    shipped: status === 'shipped' || status === 'delivered' ? r.shipped_at || r.handed_at || null : null,
    carrier: r.carrier || 'manual', tracking, trackingUrl: trackingUrl(r.carrier || '', tracking),
  } });
}
