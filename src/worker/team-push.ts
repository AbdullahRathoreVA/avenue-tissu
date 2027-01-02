// Order notifications on the team's phones, from the back office itself (Abdullah, 27 Dec 2026: « when an order comes in,
// our phones should be notified: mine, Owner's, and any worker's »). No third-party service and no app: Web Push with
// VAPID (RFC 8292) and the text encrypted for each browser (RFC 8291, worker/push.ts encryptPayload).
// - Each signed-in person (the owner code or a staff PIN) switches it on for the device in hand (/api/push), sees the
//   devices that receive them, removes one, and sends a test (the back office's Overview, client/admin-push.ts).
// - The Worker sends exactly once per event (a row in team_push_sent, written before anything is sent): a new paid order
//   (worker/stripe.ts finalize), a new order request (openSession) and a website visitor asking for a person in the chat
//   (worker/chat.ts flag; the owner's devices only, since only the owner session can answer a chat).
// - A lock screen can be read by anyone nearby: the text holds the order number, the total and the number of articles,
//   never a customer's name, address, e-mail or phone. A tap opens that order (or that chat) in the back office.
// - Two kinds more since 2 Jan 2027, for the owner's devices: every visit to the shop (worker/visit-alert.ts) and every
//   conversation with Lina, its words included (worker/chat-alert.ts: e-mail addresses and phone numbers hidden). Each
//   device can switch either off (MUTABLE, team_push_prefs); each kind has an hourly limit (notifyCapped).
// - Sending runs after the answer (ctx.waitUntil), never throws, and never delays or breaks the order or Stripe's webhook;
//   a device the push service says is gone (404, 410) is removed at once; failures are listed in the back office.
import { json, type D1, type Env } from './chat.ts';
import { signedIn, workshopSchema } from './workshop.ts';
import { pushEndpoint, pushReady, sendEncrypted, unb64u, type PushEnv, type PushResult, type PushSubscriber } from './push.ts';
import { TEAM_PUSH_SQL } from './team-push-schema.ts';

type Row = PushSubscriber & { id: string; who: string; name: string; created_at: string; last_ok: string | null; fails: number; mute?: string | null };
type Who = NonNullable<Awaited<ReturnType<typeof signedIn>>>;
/** Devices per person (the oldest goes when a new one is added), and in all, so a send stays one short burst. */
export const MAX_DEVICES = 10, MAX_TOTAL = 60;
const LOG_KEEP = 200, MAX_FAILS = 20;
const now = () => new Date().toISOString();
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: T[] }).results;
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const ready = new WeakSet<object>();
async function schema(db: D1) {
  if (ready.has(db)) return;
  await workshopSchema(db); // the staff table the devices join (and the same team_push statements)
  for (const q of TEAM_PUSH_SQL) await db.exec(q);
  ready.add(db);
}
const whoKey = (w: Who) => w.kind === 'owner' ? 'owner' : w.id;

// ---------- the words on the lock screen: English for the whole team, on the owner's call (27 Dec 2026) ----------
/** €28.50 (a comma between thousands, as English writes it). */
export function euros(minor: number) {
  const v = Math.round(Math.abs(minor)), e = String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${minor < 0 ? '-' : ''}€${e}.${String(v % 100).padStart(2, '0')}`;
}
const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
/** `quiet`: an update of a notification already shown (the same tag) replaces it without ringing again. */
export type Note = { title: string; body: string; url: string; tag: string; quiet?: boolean };
/** Marks a browser signed in to the back office as the team's own for a year: its visits and chats never ring (visit-alert.ts
 *  isTeamDevice). Sent by the server, because Safari drops a cookie written by a page's script after 7 days. */
export const TEAM_COOKIE = 'linore_team=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure; HttpOnly';
/** The kinds of alerts a device can switch off on its own; orders, requests and a person asked for always arrive. */
export const MUTABLE = ['visit', 'chat'] as const;
export type TeamEvent = { key: string; owner: Note; staff: Note | null; kind?: typeof MUTABLE[number] };
const ID = /^[\w-]{6,80}$/;
/** A new paid order: « New order CMD-2612-0010 · €28.50 · 2 items »; a tap opens it on the print station. */
export function orderEvent(o: { id: string; number: string; totalMinor: number; items: number; test?: boolean }): TeamEvent {
  const id = ID.test(o.id) ? o.id : '', url = `/admin/#/print${id ? `/${id}` : ''}`;
  const note: Note = { title: 'Avenue Tissu', body: `${o.test ? 'Stripe test · ' : ''}New order ${clean(o.number, 30)} · ${euros(o.totalMinor)} · ${items(o.items)}`, url, tag: `order-${id}` };
  return { key: `order:${o.id}`, owner: note, staff: note };
}
/** A new order request (no online payment yet): the owner calls the shopper back from Payments. */
export function requestEvent(o: { id: string; number: string; totalMinor: number; items: number }): TeamEvent {
  const id = ID.test(o.id) ? o.id : '';
  const body = `Order request ${clean(o.number, 30)} · ${euros(o.totalMinor)} · ${items(o.items)} · call the shopper back`;
  return { key: `request:${o.id}`, owner: { title: 'Avenue Tissu', body, url: `/admin/#/payments${id ? `/${id}` : ''}`, tag: `request-${id}` },
    // Payments is the owner's page: a staff member's tap opens the live workshop, where the order arrives once paid
    staff: { title: 'Avenue Tissu', body, url: '/admin/#/workshop', tag: `request-${id}` } };
}
/** A website visitor asking for a person in the chat (the owner's devices only: only the owner session answers chats). */
export function chatEvent(sid: string, at: string): TeamEvent {
  const id = /^[\w-]{4,80}$/.test(sid) ? sid : '';
  return { key: `chat:${sid}:${at}`, owner: { title: 'Avenue Tissu', body: 'A website visitor is asking for a person in the chat', url: `/admin/#/chats${id ? `/${encodeURIComponent(id)}` : ''}`, tag: `chat-${id}` }, staff: null };
}
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
let regions: Intl.DisplayNames | null | undefined;
/** « France » for FR (English, like every lock-screen text), or the code itself. */
export function countryName(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  if (regions === undefined) try { regions = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { regions = null; }
  try { return regions?.of(code) || code; } catch { return code; }
}
/**
 * A visitor who has had one fabric's page in view for 30 seconds (the owner's devices only, like a chat): the fabric, its
 * colour and the visitor's country, never a city, a visit number or anything that could point at a person. A tap opens the
 * live visitors panel. One alert per visit and fabric (the key), and at most LOOKS_PER_HOUR in all (notifyLook).
 */
export function lookEvent(o: { sid: string; productId: string; name: string; colour?: string; country?: string }): TeamEvent {
  const what = `${clean(o.name, 60)}${o.colour ? `, ${clean(o.colour, 40)}` : ''}`, where = countryName(o.country || '');
  const id = /^[\w-]{1,40}$/.test(o.productId) ? o.productId : '';
  return { key: `look:${o.sid}:${id}`, owner: { title: 'Avenue Tissu', body: `Someone has been looking at ${what} for 30 seconds${where ? ` · ${where}` : ''}`, url: '/admin/#/analytics', tag: `look-${o.sid.slice(0, 12)}-${id}` }, staff: null };
}
/** The website passed a milestone: « 🎉 1,000 page views measured on the website » (visits: the same with « visits »). */
export function milestoneEvent(counter: 'page_views' | 'visits', n: number): TeamEvent {
  const what = counter === 'visits' ? 'visits' : 'page views';
  return { key: `milestone:${counter}:${n}`, owner: { title: 'Avenue Tissu', body: `🎉 ${grouped(n)} ${what} measured on the website`, url: '/admin/#/analytics', tag: `milestone-${counter}-${n}` }, staff: null };
}
const testNote = (): Note => ({ title: 'Avenue Tissu', body: 'Test: order notifications arrive on this phone.', url: '/admin/#/', tag: 'test' });

// ---------- sending ----------
const log = async (db: D1, event: string, device: string | null, outcome: string, detail = '') =>
  run(db, 'INSERT INTO team_push_log (at, event, device, outcome, detail) VALUES (?, ?, ?, ?, ?)', now(), clean(event, 80), device ? clean(device, 60) : null, outcome, clean(detail, 200));
const transient = (r: PushResult) => r.outcome === 'failed' && (r.status === 0 || r.status === 429 || r.status >= 500);
/** One device: one retry after a short pause when the push service was busy or unreachable. */
async function deliver(env: PushEnv, d: Row, note: Note, subject: string, fetcher?: typeof fetch, pause = 1500): Promise<PushResult> {
  const payload = JSON.stringify(note), opt = { fetcher, ttl: 86_400 };
  const first = await sendEncrypted(env, d, payload, subject, opt);
  if (!transient(first)) return first;
  await new Promise(r => setTimeout(r, pause));
  return sendEncrypted(env, d, payload, subject, opt);
}
/** Writes what each push gave: a device gone is removed, a failure counted (and logged), a success clears the count. */
async function record(db: D1, event: string, list: Row[], res: PushResult[]) {
  const t = now(), writes = list.map((d, i) => res[i].outcome === 'ok' ? db.prepare('UPDATE team_push SET last_ok = ?, fails = 0 WHERE id = ?').bind(t, d.id)
    : res[i].outcome === 'gone' || d.fails + 1 >= MAX_FAILS ? db.prepare('DELETE FROM team_push WHERE id = ?').bind(d.id)
    : db.prepare('UPDATE team_push SET fails = fails + 1 WHERE id = ?').bind(d.id));
  const logs = list.flatMap((d, i) => res[i].outcome === 'ok' ? [] : [db.prepare('INSERT INTO team_push_log (at, event, device, outcome, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(t, event, d.name, res[i].outcome === 'gone' ? 'removed' : 'failed', res[i].outcome === 'gone' ? `the push service no longer knows this device (${res[i].status}): removed` : `push service answer ${res[i].status || 'none (no connection)'}${d.fails + 1 >= MAX_FAILS ? `; removed after ${MAX_FAILS} failures in a row` : ''}`)]);
  if (writes.length) await db.batch([...writes, ...logs]);
}
export type Sent = { sent: number; failed: number; removed: number; skipped?: 'repeat' | 'off' | 'none' | 'cap' };
/**
 * Sends one event to every device of the team, exactly once: the event's row is claimed first (INSERT … ON CONFLICT DO
 * NOTHING), and only the call that wrote it sends. Never throws: every error is logged in the back office.
 */
export async function notifyDevices(env: Env, event: TeamEvent, origin: string, opt: { fetcher?: typeof fetch; pause?: number } = {}): Promise<Sent> {
  const db = env.DB, penv = env as PushEnv;
  if (!db) return { sent: 0, failed: 0, removed: 0, skipped: 'off' };
  try {
    await schema(db);
    if (!pushReady(penv)) return { sent: 0, failed: 0, removed: 0, skipped: 'off' };
    const claim = await run(db, 'INSERT INTO team_push_sent (event, at) VALUES (?, ?) ON CONFLICT(event) DO NOTHING', event.key, now()) as { meta?: { changes?: number } };
    if (Number(claim?.meta?.changes) !== 1) return { sent: 0, failed: 0, removed: 0, skipped: 'repeat' };
    // a removed staff member's devices are dropped here too (their code's removal deletes them already)
    await run(db, "DELETE FROM team_push WHERE who <> 'owner' AND who NOT IN (SELECT id FROM workshop_staff WHERE revoked_at IS NULL)");
    const list = (await all<Row>(db, `SELECT p.*, f.mute FROM team_push p LEFT JOIN team_push_prefs f ON f.device = p.id ${event.staff ? '' : "WHERE p.who = 'owner' "}ORDER BY p.created_at LIMIT ${MAX_TOTAL}`))
      .filter(d => !event.kind || !(d.mute || '').split(',').includes(event.kind));
    if (!list.length) return { sent: 0, failed: 0, removed: 0, skipped: 'none' };
    const subject = penv.VAPID_SUBJECT || origin;
    const res = await Promise.all(list.map(d => deliver(penv, d, d.who === 'owner' ? event.owner : event.staff!, subject, opt.fetcher, opt.pause)));
    await record(db, event.key, list, res);
    const out = { sent: res.filter(r => r.outcome === 'ok').length, failed: res.filter(r => r.outcome === 'failed').length, removed: res.filter(r => r.outcome === 'gone').length };
    await run(db, 'UPDATE team_push_sent SET sent = ?, failed = ? WHERE event = ?', out.sent, out.failed + out.removed, event.key);
    if (Math.random() < 0.1) await Promise.all([
      run(db, `DELETE FROM team_push_log WHERE id <= (SELECT MAX(id) FROM team_push_log) - ${LOG_KEEP}`),
      run(db, 'DELETE FROM team_push_sent WHERE at < ?', new Date(Date.now() - 90 * 864e5).toISOString()),
      // a visit or a chat update never comes back: its row only counts towards the last hour
      run(db, "DELETE FROM team_push_sent WHERE at < ? AND (event LIKE 'visit%' OR event LIKE 'chatlog:%')", new Date(Date.now() - 2 * 864e5).toISOString()),
      run(db, 'DELETE FROM team_push_prefs WHERE device NOT IN (SELECT id FROM team_push)'),
    ]);
    return out;
  } catch (e) {
    const why = String((e as Error)?.message || e).slice(0, 160);
    console.log('team push failed', why);
    await log(db, event.key, null, 'failed', `not sent: ${why}`).catch(() => undefined);
    return { sent: 0, failed: 0, removed: 0 };
  }
}
/**
 * notifyDevices for a kind that can come often: at most `perHour` of them (event keys starting with `prefix`) in any
 * hour. Past that nothing is sent, except `busy` once (its own key), which says so.
 */
export async function notifyCapped(env: Env, event: TeamEvent, prefix: string, perHour: number, origin: string, opt: { fetcher?: typeof fetch; pause?: number } = {}, busy?: TeamEvent): Promise<Sent> {
  const db = env.DB;
  if (!db) return { sent: 0, failed: 0, removed: 0, skipped: 'off' };
  await schema(db);
  const n = (await all<{ n: number }>(db, 'SELECT COUNT(*) n FROM team_push_sent WHERE at > ? AND event LIKE ?', new Date(Date.now() - 3600e3).toISOString(), `${prefix}%`))[0]?.n || 0;
  if (n < perHour) return notifyDevices(env, event, origin, opt);
  if (busy) await notifyDevices(env, busy, origin, opt);
  return { sent: 0, failed: 0, removed: 0, skipped: 'cap' };
}
/** Look alerts in the last hour, at most: past it the live panel still shows every visitor, the phone stays quiet. */
export const LOOKS_PER_HOUR = 6;
export async function notifyLook(env: Env, event: TeamEvent, origin: string, opt: { fetcher?: typeof fetch; pause?: number } = {}): Promise<Sent> {
  return notifyCapped(env, event, 'look:', LOOKS_PER_HOUR, origin, opt);
}
// ---------- the back office: switch on, the devices, remove one, a test ----------
const body = async (req: Request) => { const raw = await req.text(); if (raw.length > 4000) throw new Error('too large'); return JSON.parse(raw || '{}') as Record<string, unknown>; };
/** A subscription's p256dh (an uncompressed P-256 point) and auth (16 bytes), as the browser gives them, or null. */
export function subKeys(v: unknown): { p256dh: string; auth: string } | null {
  const k = v as { p256dh?: unknown; auth?: unknown } | null;
  if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || k.p256dh.length > 100 || k.auth.length > 40) return null;
  try {
    const p = unb64u(k.p256dh), a = unb64u(k.auth);
    return p.length === 65 && p[0] === 4 && a.length === 16 ? { p256dh: k.p256dh.replace(/=+$/, ''), auth: k.auth.replace(/=+$/, '') } : null;
  } catch { return null; }
}
const devicesFor = (db: D1, w: Who) => all<Row & { person: string | null }>(db,
  `SELECT p.id, p.name, p.who, p.created_at, p.last_ok, p.fails, p.endpoint, CASE WHEN p.who = 'owner' THEN NULL ELSE s.name END AS person, (SELECT f.mute FROM team_push_prefs f WHERE f.device = p.id) AS mute FROM team_push p LEFT JOIN workshop_staff s ON s.id = p.who
   WHERE ${w.kind === 'owner' ? "p.who = 'owner' OR (s.id IS NOT NULL AND s.revoked_at IS NULL)" : 'p.who = ?'} ORDER BY p.created_at DESC LIMIT ${MAX_TOTAL}`, ...(w.kind === 'owner' ? [] : [w.id]));

/** Every /api/push request. */
export async function teamPush(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB, penv = env as PushEnv, path = url.pathname, m = req.method;
  if (!db) return json({ error: 'no database' }, 503);
  try {
    await schema(db);
    // the browser renewed a subscription (client/admin-sw.ts pushsubscriptionchange): the old address vouches for the new one
    if (path === '/api/push/renew' && m === 'POST') {
      const b = await body(req), old = pushEndpoint(b.old), endpoint = pushEndpoint(b.endpoint), keys = subKeys(b.keys);
      if (!old || !endpoint || !keys) return json({ error: 'bad subscription' }, 400);
      await run(db, 'UPDATE team_push SET endpoint = ?, p256dh = ?, auth = ?, fails = 0 WHERE endpoint = ? AND NOT EXISTS (SELECT 1 FROM team_push WHERE endpoint = ?)', endpoint, keys.p256dh, keys.auth, old, endpoint);
      return json({ ok: true });
    }
    const who = await signedIn(req, env);
    if (!who) return json({ error: 'unauthorized' }, 401);
    const me = whoKey(who);
    if (path === '/api/push' && m === 'GET') {
      const devices = (await devicesFor(db, who)).map(d => ({ id: d.id, name: d.name, person: d.who === 'owner' ? 'owner' : d.person || '', created_at: d.created_at, last_ok: d.last_ok, fails: d.fails, mine: d.who === me, ...(d.who === me ? { endpoint: d.endpoint, mute: d.mute || '' } : {}) }));
      const failures = who.kind === 'owner' ? await all(db, 'SELECT at, event, device, outcome, detail FROM team_push_log ORDER BY id DESC LIMIT 15') : undefined;
      const out = json({ key: pushReady(penv) ? penv.VAPID_PUBLIC_KEY!.trim() : null, me: who.kind === 'owner' ? { kind: 'owner' } : { kind: 'staff', name: who.name }, devices, ...(failures ? { failures } : {}) });
      out.headers.append('set-cookie', TEAM_COOKIE);
      return out;
    }
    if (path === '/api/push' && m === 'POST') {
      if (!pushReady(penv)) return json({ error: 'notifications are not set up' }, 503);
      const b = await body(req), endpoint = pushEndpoint(b.endpoint), keys = subKeys(b.keys);
      if (!endpoint || !keys) return json({ error: 'bad subscription' }, 400);
      const name = clean(b.name, 60) || 'Téléphone', id = crypto.randomUUID();
      // the same browser again (switched off and on, or another person signed in on it): one row, now this person's
      await run(db, 'INSERT INTO team_push (id, endpoint, p256dh, auth, who, name, created_at, fails) VALUES (?, ?, ?, ?, ?, ?, ?, 0) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, who = excluded.who, name = excluded.name, fails = 0', id, endpoint, keys.p256dh, keys.auth, me, name, now());
      await run(db, `DELETE FROM team_push WHERE who = ? AND id NOT IN (SELECT id FROM team_push WHERE who = ? ORDER BY created_at DESC LIMIT ${MAX_DEVICES})`, me, me);
      const [row] = await all<{ id: string }>(db, 'SELECT id FROM team_push WHERE endpoint = ?', endpoint);
      return json({ ok: true, id: row?.id });
    }
    // switch off on this device (its own subscription address)
    if (path === '/api/push' && m === 'DELETE') {
      const endpoint = pushEndpoint((await body(req)).endpoint);
      if (!endpoint) return json({ error: 'bad subscription' }, 400);
      if (who.kind === 'owner') await run(db, 'DELETE FROM team_push WHERE endpoint = ?', endpoint);
      else await run(db, 'DELETE FROM team_push WHERE endpoint = ? AND who = ?', endpoint, me);
      return json({ ok: true });
    }
    // visits and conversations with Lina, on or off for this device (the other alerts always arrive)
    if (path === '/api/push/prefs' && m === 'POST') {
      const b = await body(req), endpoint = pushEndpoint(b.endpoint), [d] = endpoint ? await all<Row>(db, 'SELECT id, who FROM team_push WHERE endpoint = ?', endpoint) : [];
      if (!d || (who.kind !== 'owner' && d.who !== me)) return json({ error: 'unknown device' }, 404);
      const mute = MUTABLE.filter(k => b[k] === false).join(',');
      await run(db, 'INSERT INTO team_push_prefs (device, mute) VALUES (?, ?) ON CONFLICT(device) DO UPDATE SET mute = excluded.mute', d.id, mute);
      return json({ ok: true, mute });
    }
    // remove a device from the list: the owner any of the team's, a staff member only their own
    const one = /^\/api\/push\/devices\/([\w-]{10,60})$/.exec(path);
    if (one && m === 'DELETE') {
      const r = who.kind === 'owner' ? await run(db, 'DELETE FROM team_push WHERE id = ?', one[1]) : await run(db, 'DELETE FROM team_push WHERE id = ? AND who = ?', one[1], me);
      return Number((r as { meta?: { changes?: number } })?.meta?.changes) === 1 ? json({ ok: true }) : json({ error: 'not found' }, 404);
    }
    // a test on one device: this person's own (the owner: any of the team's), never an order or a customer
    if (path === '/api/push/test' && m === 'POST') {
      if (!pushReady(penv)) return json({ error: 'notifications are not set up' }, 503);
      const b = await body(req), endpoint = pushEndpoint(b.endpoint), id = typeof b.id === 'string' && /^[\w-]{10,60}$/.test(b.id) ? b.id : '';
      const [d] = endpoint ? await all<Row>(db, 'SELECT * FROM team_push WHERE endpoint = ?', endpoint) : id ? await all<Row>(db, 'SELECT * FROM team_push WHERE id = ?', id) : [];
      if (!d || (who.kind !== 'owner' && d.who !== me)) return json({ error: 'unknown device' }, 404);
      const r = await deliver(penv, d, testNote(), penv.VAPID_SUBJECT || url.origin);
      await record(db, 'test', [d], [r]);
      return r.outcome === 'ok' ? json({ ok: true }) : r.outcome === 'gone' ? json({ error: 'device gone' }, 410) : json({ error: 'push service refused', status: r.status }, 502);
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    return json({ error: (e as Error).message === 'too large' ? 'too large' : 'bad request' }, 400);
  }
}
