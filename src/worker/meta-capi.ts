// Meta's Conversions API from the Worker (Abdullah, 27 Dec 2026: « make the pixel thing too »): one Purchase per paid
// order, sent to the dataset « Avenue Tissu » (core/meta.ts META_PIXEL_ID) so the Facebook and Instagram ads can count sales
// that the browser's Pixel misses. Its event_id is the order's own (core/meta.ts purchaseEventId), the one the confirmation
// page gives the Pixel, so Meta counts the sale once.
// - At checkout (worker/stripe.ts openSession) the buyer's choice is kept with the order: only a buyer who had accepted
//   the advertising category gets a capture, and it holds only hashed contact data (core/meta.ts hashedUser, Meta's own
//   normalisation) with the IP address, the browser, Meta's two cookies and the page's address. No consent: a row that
//   says so, with nothing in it.
// - When the order is recorded as paid (worker/stripe.ts finalize, the same place and the same « this call made the order »
//   mark as the order e-mail and the team's phones), the row is claimed once (waiting → sending, one UPDATE … RETURNING),
//   so racing calls send it once. It runs after the answer (ctx.waitUntil): it never delays or breaks an order or Stripe's
//   webhook, and every error is caught and written down for the owner (Digital → Meta Ads).
// - Nothing is sent without the Worker secret META_CAPI_TOKEN (Abdullah sets it himself; docs/GO_LIVE.md). A Stripe test
//   order is never sent, unless the secret META_TEST_EVENT_CODE is set: then it goes with that test code only, so it shows
//   in Events Manager's « Test events » and never in the ads' results.
// - The token travels in the request's body, never in its address; no personal data is ever in an address.
// - Once sent or skipped, the row keeps only its outcome; a capture whose order is never paid is erased with the expired
//   payment, and at the latest after 31 days (the privacy text says so). Outcomes are kept 90 days.
import { json, type D1, type Env } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import { GRAPH_HOST, GRAPH_VERSION, META_PIXEL_ID, capiEvent, factsFrom, fbCookie, hashedUser, purchaseEventId, type Capture } from '../core/meta.ts';

export type MetaEnv = Env & { META_CAPI_TOKEN?: string; META_TEST_EVENT_CODE?: string; /** tests only: a stand-in for graph.facebook.com */ META_GRAPH_API?: string };
export const TABLE = 'meta_capi';
export const KEEP_DAYS = 31, LOG_DAYS = 90;
type Row = { id: string; created_at: string; updated_at: string; consent: number; data: string | null; state: 'waiting' | 'sending' | 'sent' | 'error' | 'skipped'; test: number; result: string | null };

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: T[] }).results;
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** A Conversions API access token as Events Manager makes it (letters and digits only), or nothing. */
export const tokenOf = (env: MetaEnv) => { const t = String(env.META_CAPI_TOKEN || '').trim(); return /^[A-Za-z0-9]{30,1000}$/.test(t) ? t : ''; };
/** Events Manager's test code (« TEST12345 »), or nothing. */
export const testCodeOf = (env: MetaEnv) => { const t = String(env.META_TEST_EVENT_CODE || '').trim(); return /^TEST[A-Za-z0-9]{1,40}$/.test(t) ? t : ''; };

const ready = new WeakSet<object>();
export async function schema(db: D1) {
  if (ready.has(db)) return;
  await db.exec(`CREATE TABLE IF NOT EXISTS ${TABLE} (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, consent INTEGER NOT NULL, data TEXT, state TEXT NOT NULL, test INTEGER NOT NULL DEFAULT 0, result TEXT)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${TABLE}_updated ON ${TABLE} (updated_at)`);
  ready.add(db);
}

/** At checkout: the buyer's advertising choice with the order, and for a « yes » what the Purchase will need, hashed.
 * `raw` is the checkout's own body (email, phone, nameFirst, nameLast, city, postcode, country and `ad`, which the shop
 * sends only for a visitor who accepted the advertising category). Never throws. */
export async function capture(db: D1, req: Request, raw: Record<string, unknown>, id: string, pageUrl: string): Promise<void> {
  try {
    await schema(db);
    const ad = raw.ad && typeof raw.ad === 'object' ? raw.ad as Record<string, unknown> : null, t = now();
    if (!ad || ad.consent !== true) {
      await run(db, `INSERT OR IGNORE INTO ${TABLE} (id, created_at, updated_at, consent, data, state) VALUES (?, ?, ?, 0, NULL, 'waiting')`, id, t, t);
      return;
    }
    const ip = clean(req.headers.get('cf-connecting-ip'), 45);
    const c: Capture = {
      user: await hashedUser({ email: raw.email, phone: raw.phone, first: raw.nameFirst ?? raw.first, last: raw.nameLast, city: raw.city, postcode: raw.postcode, country: raw.country, externalId: raw.email }),
      ip: /^[0-9a-f:.]{3,45}$/i.test(ip) ? ip : '', ua: clean(req.headers.get('user-agent'), 400), fbp: fbCookie(ad.fbp), fbc: fbCookie(ad.fbc), url: clean(pageUrl, 300),
    };
    await run(db, `INSERT OR IGNORE INTO ${TABLE} (id, created_at, updated_at, consent, data, state) VALUES (?, ?, ?, 1, ?, 'waiting')`, id, t, t, JSON.stringify(c));
  } catch (e) { console.error('meta capture not kept', (e as Error)?.name); }
}

export type SendResult = 'sent' | 'error' | 'skipped' | 'repeat';
/** The paid order's one Purchase. Only the call that made the order calls it (worker/stripe.ts finalize), and the row's
 * claim makes it once whatever races. Never throws. */
export async function purchaseAfterPay(env: MetaEnv, db: D1, o: { id: string; demo: boolean; paidMinor: number; lines: { sku?: string }[] }): Promise<SendResult> {
  try {
    await schema(db);
    const row = (await all<Row>(db, `UPDATE ${TABLE} SET state = 'sending', updated_at = ? WHERE id = ? AND state = 'waiting' RETURNING *`, now(), o.id))[0];
    if (!row) return 'repeat'; // sent, being sent, or an order from a page that kept no choice
    const finish = async (state: 'sent' | 'error' | 'skipped', result: string): Promise<SendResult> => {
      await run(db, `UPDATE ${TABLE} SET state = ?, result = ?, data = NULL, test = ?, updated_at = ? WHERE id = ? AND state = 'sending'`, state, clean(result, 300), o.demo ? 1 : 0, now(), o.id);
      console.log('meta conversions api', state, clean(result, 160));
      return state;
    };
    if (!row.consent || !row.data) return await finish('skipped', 'no advertising consent at checkout');
    const token = tokenOf(env);
    if (!token) return await finish('skipped', 'Conversions API not set up (no META_CAPI_TOKEN)');
    const code = o.demo ? testCodeOf(env) : '';
    if (o.demo && !code) return await finish('skipped', 'Stripe test order');
    const ev = capiEvent({ eventId: purchaseEventId(o.id), timeMs: Date.now(), c: JSON.parse(row.data) as Capture, facts: factsFrom(o.paidMinor, o.lines) });
    const base = (env.META_GRAPH_API || GRAPH_HOST).replace(/\/+$/, '');
    try {
      const r = await fetch(`${base}/${GRAPH_VERSION}/${META_PIXEL_ID}/events`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ data: [ev], access_token: token, ...(code ? { test_event_code: code } : {}) }),
      });
      const j = await r.json().catch(() => ({})) as { events_received?: number; fbtrace_id?: string; error?: { message?: string; code?: number } };
      if (r.ok && Number(j.events_received) >= 1) return await finish('sent', `events_received ${j.events_received}${code ? ` · test code ${code}` : ''}`);
      return await finish('error', `HTTP ${r.status}${j.error?.code ? ` (code ${j.error.code})` : ''}: ${clean(j.error?.message, 200) || 'no answer'}`);
    } catch (e) { return await finish('error', `no answer from Meta (${(e as Error)?.name || 'error'})`); }
  } catch (e) { console.error('meta conversions api failed', (e as Error)?.name); return 'error'; }
}

/** A capture whose order is never paid goes with the expired or cancelled payment, and at the latest after 31 days; a send
 * cut off halfway keeps nothing; outcomes are kept 90 days. Called by the payments' sweep (worker/stripe.ts). */
export async function purge(db: D1, payments = 'payments'): Promise<void> {
  try {
    await schema(db);
    const t = now();
    await run(db, `UPDATE ${TABLE} SET state = 'skipped', result = 'order never paid', data = NULL, updated_at = ? WHERE state = 'waiting' AND (created_at < ? OR id IN (SELECT id FROM ${payments} WHERE status IN ('expired', 'failed', 'cancelled')))`, t, ago(KEEP_DAYS * 864e5));
    await run(db, `UPDATE ${TABLE} SET state = 'error', result = 'interrupted before Meta answered', data = NULL, updated_at = ? WHERE state = 'sending' AND updated_at < ?`, t, ago(3600e3));
    await run(db, `DELETE FROM ${TABLE} WHERE updated_at < ?`, ago(LOG_DAYS * 864e5));
  } catch (e) { console.error('meta capture purge failed', (e as Error)?.name); }
}

/** Digital → Meta Ads: whether the Pixel is on (and its id), whether the Conversions API is set up, and the last sends. */
export async function metaAdmin(req: Request, env: MetaEnv, db: D1 | undefined): Promise<Response> {
  if (req.method !== 'GET') return json({ error: 'not found' }, 404);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  let last: { at: string; number: string; state: string; result: string; test: boolean }[] = [];
  const counts = { sent: 0, error: 0, skipped: 0 };
  if (db) {
    await schema(db);
    const rows = await all<Row & { number: string | null }>(db, `SELECT m.*, p.number AS number FROM ${TABLE} m LEFT JOIN payments p ON p.id = m.id WHERE m.state IN ('sent', 'error', 'skipped') ORDER BY m.updated_at DESC LIMIT 20`).catch(() =>
      all<Row & { number: string | null }>(db, `SELECT m.*, NULL AS number FROM ${TABLE} m WHERE m.state IN ('sent', 'error', 'skipped') ORDER BY m.updated_at DESC LIMIT 20`));
    last = rows.map(r => ({ at: r.updated_at, number: r.number || '', state: r.state, result: r.result || '', test: !!r.test }));
    for (const r of await all<{ state: keyof typeof counts; n: number }>(db, `SELECT state, COUNT(*) AS n FROM ${TABLE} WHERE state IN ('sent', 'error', 'skipped') AND updated_at > ? GROUP BY state`, ago(30 * 864e5))) counts[r.state] = Number(r.n);
  }
  return json({ pixel: { on: true, id: META_PIXEL_ID }, capi: { ready: !!tokenOf(env), testCode: !!testCodeOf(env), version: GRAPH_VERSION }, counts, last });
}
