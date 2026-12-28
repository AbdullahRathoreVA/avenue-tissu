// Visitors, measured only for people who accepted audience measurement in the shop (the shop sends nothing otherwise,
// and a request without the consent marker is ignored here):
// - city_counts: visits per day, country and city. Aggregate counts only: no IP address, no visitor id. Owner's
//   Cities report (no minimum count: the owner sees small numbers, never a person).
// - visit_events: the pages and steps of one visit, linked by a random visit number the browser forgets when the tab
//   closes. Never an IP address, a cookie, a device fingerprint, a name, a search text or an order number. Kept 30
//   days. It feeds the owner's live panel, the anonymous "interested visitors" list and the journey shown next to a
//   chat or a lead. Nobody is ever identified from it.
// - lead_links: which visit a lead saved from an AI chat came from, so the lead shows that visit's journey.
// The owner reads everything here with the owner session (or the owner key for scripts).
import { json, type D1, type Env } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { crmReady, sweepChats } from './crm.ts';
import { LOOK_MS } from '../core/tracking.ts';

type Ctx = { waitUntil(p: Promise<unknown>): void };

// The event names of contract C5 (conversion strategy, section 7). An unknown name is stored as a page view.
export const KINDS = ['page_view', 'view_item', 'add_to_cart', 'begin_checkout', 'add_payment_info', 'purchase', 'search', 'sign_up',
  'view_item_list', 'select_item', 'hero_next', 'hero_cta', 'select_colour', 'select_garment', 'view_real_photo', 'view_sewing_idea', 'open_3d', 'length_help', 'view_cart',
  'remove_from_cart', 'add_shipping_info', 'checkout_error', 'filter_use', 'journal_read', 'journal_to_product', 'chat_open', 'chat_to_product', 'view_item_30s'] as const;
/** Events that may carry a label: a product, list, garment, service, field, filter or article name. Never a search text. */
const LABELLED = new Set(['view_item', 'add_to_cart', 'view_item_list', 'select_item', 'hero_next', 'hero_cta', 'select_colour', 'select_garment', 'view_real_photo', 'view_sewing_idea',
  'open_3d', 'remove_from_cart', 'add_shipping_info', 'checkout_error', 'filter_use', 'journal_read', 'journal_to_product', 'view_item_30s']);
/** The `x` field: up to six pairs from fixed keys (g garment, s size, cm length, val cents, n count, pos position, cty country, exp experiment, p product id, c colour id). */
export const X_SHAPE = /^[a-z]{1,4}=[\w.,-]{1,24}(;[a-z]{1,4}=[\w.,-]{1,24}){0,5}$/;
const X_KEYS = new Set(['g', 's', 'cm', 'val', 'n', 'pos', 'cty', 'exp', 'p', 'c']);
export const cleanX = (v: unknown) => typeof v === 'string' && v.length <= 180 && X_SHAPE.test(v) && v.split(';').every(p => X_KEYS.has(p.split('=')[0])) ? v : null;
/** The buying funnel, in order: how many visits reached each step. */
export const FUNNEL = ['page_view', 'view_item_list', 'view_item', 'add_to_cart', 'view_cart', 'begin_checkout', 'add_shipping_info', 'add_payment_info', 'purchase'] as const;
const DEVICES = new Set(['phone', 'tablet', 'computer']);
const CHANNELS = new Set(['direct', 'organic', 'social', 'paid', 'email', 'ai', 'referral']);
const EVENTS_DAYS = 30, CITY_DAYS = 400;

const rows = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const text = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n) : '';
const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
const day = (msAgo = 0) => iso(msAgo).slice(0, 10);

const ready = new WeakSet<object>(); // finished setups only, never a pending promise (see once() in chat.ts)
export async function visitSchema(db: D1) {
  if (ready.has(db)) return;
  {
    await (async () => {
      await db.exec('CREATE TABLE IF NOT EXISTS city_counts (day TEXT, country TEXT, city TEXT, visits INTEGER NOT NULL, PRIMARY KEY(day,country,city))');
      await db.exec('CREATE TABLE IF NOT EXISTS visit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL, label TEXT, country TEXT, city TEXT, device TEXT, channel TEXT)');
      await db.exec('CREATE INDEX IF NOT EXISTS visit_events_at ON visit_events (at)');
      await db.exec('CREATE INDEX IF NOT EXISTS visit_events_sid ON visit_events (sid, at)');
      await db.exec('CREATE TABLE IF NOT EXISTS lead_links (lead_id TEXT PRIMARY KEY, sid TEXT NOT NULL, at TEXT NOT NULL)');
      // additive (contract C5): the event's short details; SQLite has no ADD COLUMN IF NOT EXISTS, so look first
      const cols = (await db.prepare("SELECT name FROM pragma_table_info('visit_events')").bind().all()).results as { name: string }[];
      if (!cols.some(c => c.name === 'x')) await db.exec('ALTER TABLE visit_events ADD COLUMN x TEXT');
      // the website's running totals behind the milestone alerts (consented page views and visits), started once from the
      // visits still kept; they never go down when old visit steps are cleared
      await db.exec('CREATE TABLE IF NOT EXISTS site_counts (name TEXT PRIMARY KEY, n INTEGER NOT NULL)');
      const have = ((await db.prepare('SELECT name FROM site_counts').bind().all()).results as { name: string }[]).map(r => r.name);
      if (!have.includes('page_views')) await db.prepare("INSERT OR IGNORE INTO site_counts (name, n) SELECT 'page_views', COUNT(*) FROM visit_events WHERE kind = 'page_view'").bind().run();
      if (!have.includes('visits')) await db.prepare("INSERT OR IGNORE INTO site_counts (name, n) SELECT 'visits', COUNT(DISTINCT sid) FROM visit_events").bind().run();
    })();
    ready.add(db);
  }
}

/** A shop page path, or '' (query strings, fragments, the back office and anything odd are refused). */
export function safePath(v: unknown) {
  if (typeof v !== 'string' || !v.startsWith('/') || v.length > 300) return '';
  let p = v.split(/[?#]/)[0];
  try { p = decodeURIComponent(p); } catch { return ''; }
  // the private pages (back office, workshop TV, staff app) are never recorded, even if a beacon claimed them
  if (!/^\/[\p{L}\p{N}\/._-]*$/u.test(p) || /\/\.\.?(\/|$)/.test(p) || /^\/(admin|atelier|api|display|equipe)(\/|$)/.test(p)) return '';
  return p.slice(0, 120);
}
/** A random visit number from the shop (18 to 40 letters, digits and dashes), or ''. */
export const safeSid = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9-]{8,40}$/.test(v) ? v : '';

/**
 * Per-address limits kept in memory only (never stored): `events` beacons per window, of which `cities` may count a new
 * visit for the city report. Above `events` the request is refused; above `cities` the visit is logged without a city.
 */
export function limiter(events = 120, cities = 8, windowMs = 600_000) {
  const hits = new Map<string, { t: number; n: number; c: number }>();
  return (key: string, first: boolean): 'ok' | 'nocity' | 'block' => {
    const now = Date.now();
    let h = hits.get(key);
    if (!h || now - h.t > windowMs) { if (hits.size > 5000) hits.clear(); h = { t: now, n: 0, c: 0 }; hits.set(key, h); }
    if (++h.n > events) return 'block';
    if (first && ++h.c > cities) return 'nocity';
    return 'ok';
  };
}
const gate = limiter();

type Geo = { country?: string; city?: string };
/** 1,000, then 10,000, 100,000 and every further power of ten: the website's milestones (Abdullah, 28 Dec 2026). */
export const isMilestone = (n: number) => Number.isInteger(n) && n >= 1000 && /^10+$/.test(String(n));
const COUNT_UP = 'INSERT INTO site_counts (name, n) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET n = n + 1 RETURNING n';

/**
 * The owner's phone hears of a visitor who kept one fabric's page in view for 30 seconds (team-push.ts lookEvent), only
 * for a fabric of the shop that this visit opened at least that long before: a lone beacon cannot make the phone ring,
 * and the fabric's name comes from the catalogue, never from the page.
 */
async function lookAlert(env: Env, db: D1, sid: string, x: string | null, country: string, origin: string) {
  const val = (k: string) => (x || '').split(';').find(p => p.startsWith(`${k}=`))?.slice(k.length + 1) || '';
  const pid = val('p'), cid = val('c');
  if (!/^[\w-]{1,24}$/.test(pid)) return;
  const opened = (await rows<{ t: string | null }>(db, "SELECT MIN(at) t FROM visit_events WHERE sid = ? AND kind = 'view_item' AND at > ? AND (';' || IFNULL(x, '') || ';') LIKE ?",
    sid, iso(12 * 3600e3), `%;p=${pid};%`))[0]?.t;
  if (!opened || Date.now() - Date.parse(opened) < LOOK_MS - 5000) return;
  const [{ shopCatalogue }, { pick }, T] = await Promise.all([import('./live-catalogue.ts'), import('../core/i18n.ts'), import('./team-push.ts')]);
  const product = (await shopCatalogue(env, origin)).products.find(p => p.id === pid);
  if (!product) return;
  const colour = product.variants.find(v => v.id === cid);
  await T.notifyLook(env, T.lookEvent({ sid, productId: pid, name: pick(product.name, 'fr'), colour: colour ? pick(colour.colourName, 'fr') : '', country }), origin);
}

async function beacon(req: Request, env: Env, db: D1, ctx?: Ctx) {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  const raw = await req.text();
  if (raw.length > 2000) return json({ error: 'too large' }, 413);
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw || '{}'); } catch { return json({ error: 'bad json' }, 400); }
  // no consent marker, nothing kept (the shop only sends after the visitor accepted audience measurement)
  if (!b || b.consent !== 'analytics') return new Response(null, { status: 204 });
  const first = b.first === true, lim = gate(req.headers.get('cf-connecting-ip') || 'local', first);
  if (lim === 'block') return json({ error: 'slow down' }, 429);
  const path = safePath(b.path), sid = safeSid(b.sid);
  if (!path) return new Response(null, { status: 204 });
  const kind = (KINDS as readonly string[]).includes(String(b.kind)) ? String(b.kind) : 'page_view';
  const geo = (req as Request & { cf?: Geo }).cf;
  const country = /^[A-Z]{2}$/.test(String(geo?.country || '')) ? String(geo!.country) : '';
  const city = text(geo?.city, 75);
  await visitSchema(db);
  const statements = [];
  if (first && lim === 'ok' && country && city) statements.push(db.prepare('INSERT INTO city_counts (day,country,city,visits) VALUES (?,?,?,1) ON CONFLICT(day,country,city) DO UPDATE SET visits=visits+1').bind(day(), country, city));
  if (sid) statements.push(db.prepare('INSERT INTO visit_events (sid, at, kind, path, label, country, city, device, channel, x) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(
    sid, iso(), kind, path, LABELLED.has(kind) ? text(b.label, 80) : '', country, city, DEVICES.has(String(b.device)) ? String(b.device) : '', CHANNELS.has(String(b.channel)) ? String(b.channel) : '', cleanX(b.x)));
  // the running totals (a new visit, a page view): the batch gives back each new total, and only the beacon that makes a
  // total exactly 1,000 (10,000, ...) sends that milestone, once (the alert's key guards a second try too)
  const counters = [...(kind === 'page_view' ? ['page_views'] : []), ...(first && lim === 'ok' ? ['visits'] : [])] as ('page_views' | 'visits')[];
  const from = statements.length;
  for (const c of counters) statements.push(db.prepare(COUNT_UP).bind(c));
  if (statements.length) {
    const res = await db.batch(statements) as { results?: { n?: number }[] }[];
    const hits = counters.map((c, i) => [c, Number(res?.[from + i]?.results?.[0]?.n)] as const).filter(([, n]) => isMilestone(n));
    const origin = new URL(req.url).origin;
    if (hits.length) ctx?.waitUntil(import('./team-push.ts').then(async T => { for (const [c, n] of hits) await T.notifyDevices(env, T.milestoneEvent(c, n), origin); }).catch(() => undefined));
    if (kind === 'view_item_30s' && sid) ctx?.waitUntil(lookAlert(env, db, sid, cleanX(b.x), country, origin).catch(() => undefined));
  }
  if (Math.random() < 0.01) await Promise.all([run(db, 'DELETE FROM visit_events WHERE at < ?', iso(EVENTS_DAYS * 864e5)), run(db, 'DELETE FROM city_counts WHERE day < ?', day(CITY_DAYS * 864e5))]).catch(() => null);
  return new Response(null, { status: 204 });
}

/** Rows from a table another module creates, or null when that table does not exist yet. */
async function maybe<T>(fn: () => Promise<T>) { try { return await fn(); } catch { return null; } }

async function live(db: D1) {
  const h30 = iso(30 * 60e3), h24 = iso(864e5);
  const [now, today, pages, cities, minutes, counts] = await Promise.all([
    rows<{ n: number }>(db, 'SELECT COUNT(DISTINCT sid) n FROM visit_events WHERE at > ?', h30),
    rows<{ n: number }>(db, 'SELECT COUNT(DISTINCT sid) n FROM visit_events WHERE at > ?', h24),
    rows<{ path: string; n: number }>(db, "SELECT path, COUNT(*) n FROM visit_events WHERE at > ? AND kind = 'page_view' GROUP BY path ORDER BY n DESC, path LIMIT 6", h30),
    rows<{ country: string; city: string; n: number }>(db, "SELECT country, city, COUNT(DISTINCT sid) n FROM visit_events WHERE at > ? AND city != '' GROUP BY country, city ORDER BY n DESC, city LIMIT 6", h30),
    rows<{ m: string; n: number }>(db, 'SELECT substr(at, 1, 16) m, COUNT(DISTINCT sid) n FROM visit_events WHERE at > ? GROUP BY m', h30),
    rows<{ name: string; n: number }>(db, 'SELECT name, n FROM site_counts'),
  ]);
  // one conversation = one visit number (a chat sent without one counts on its own)
  const chats = await maybe(async () => {
    const [[a], [b], latest] = await Promise.all([
      rows<{ n: number }>(db, "SELECT COUNT(DISTINCT COALESCE(NULLIF(sid, ''), id)) n FROM chats WHERE at > ?", h30),
      rows<{ n: number }>(db, "SELECT COUNT(DISTINCT COALESCE(NULLIF(sid, ''), id)) n FROM chats WHERE at > ?", h24),
      rows<{ last: string; q: string; country: string | null; lang: string | null; n: number }>(db, `SELECT g.last, c.q, c.country, c.lang, g.n FROM
        (SELECT COALESCE(NULLIF(sid, ''), CAST(id AS TEXT)) k, MIN(id) first_id, MAX(at) last, COUNT(*) n FROM chats WHERE at > ? GROUP BY k) g
        JOIN chats c ON c.id = g.first_id ORDER BY g.last DESC LIMIT 3`, h24),
    ]);
    return { last30: a.n, last24: b.n, latest: latest.map(r => ({ at: r.last, q: text(r.q, 90), country: r.country || '', lang: r.lang || '', messages: r.n })) };
  });
  const orders = await maybe(async () => {
    const [[a], [open], [latest]] = await Promise.all([
      rows<{ n: number; demo: number }>(db, 'SELECT COUNT(*) n, COALESCE(SUM(demo), 0) demo FROM workshop_orders WHERE created_at > ?', h24),
      rows<{ n: number }>(db, "SELECT COUNT(*) n FROM workshop_orders WHERE status IN ('new', 'cutting', 'ready')"),
      rows<{ number: string; created_at: string; status: string; demo: number }>(db, 'SELECT number, created_at, status, demo FROM workshop_orders ORDER BY created_at DESC LIMIT 1'),
    ]);
    return { last24: a.n, demo24: a.demo, open: open.n, latest: latest || null };
  });
  // CRM (WS4): a chat where a visitor left an e-mail or a phone number becomes a lead within the next refresh
  await maybe(async () => { if (await crmReady(db)) await sweepChats(db); });
  const leads = await maybe(async () => {
    const [[a], [b]] = await Promise.all([
      rows<{ n: number }>(db, 'SELECT COUNT(*) n FROM crm_leads WHERE created >= ?', day()),
      rows<{ n: number }>(db, "SELECT COUNT(*) n FROM crm_leads WHERE stage = 'new'"),
    ]);
    return { today: a.n, waiting: b.n };
  });
  const reviews = await maybe(async () => (await rows<{ n: number }>(db, "SELECT COUNT(*) n FROM reviews WHERE status = 'pending'"))[0].n);
  const perMinute = Array.from({ length: 30 }, (_, i) => { const m = iso((29 - i) * 60e3).slice(0, 16); return minutes.find(x => x.m === m)?.n || 0; });
  const total = (k: string) => counts.find(c => c.name === k)?.n || 0;
  return { at: iso(), visitors: { now: now[0].n, last24: today[0].n, pages, cities, perMinute, totals: { visits: total('visits'), pageViews: total('page_views') } }, chats, orders, leads, reviews };
}

/** Anonymous visits ranked by what they did: fabrics looked at, basket, checkout, a chat with Lina. */
async function interested(db: D1, days: number) {
  const since = iso(days * 864e5);
  const list = await rows<{ sid: string; first: string; last: string; pages: number; products: number; basket: number; checkout: number; bought: number; country: string; city: string; device: string; channel: string }>(db,
    `SELECT sid, MIN(at) first, MAX(at) last, SUM(kind = 'page_view') pages, COUNT(DISTINCT CASE WHEN kind = 'view_item' THEN label END) products,
      SUM(kind = 'add_to_cart') basket, SUM(kind IN ('begin_checkout', 'add_payment_info')) checkout, SUM(kind = 'purchase') bought,
      MAX(country) country, MAX(city) city, MAX(device) device, MAX(channel) channel
     FROM visit_events WHERE at > ? GROUP BY sid ORDER BY last DESC LIMIT 2000`, since);
  const chats = new Map((await maybe(() => rows<{ sid: string; n: number }>(db, "SELECT sid, COUNT(*) n FROM chats WHERE at > ? AND sid IS NOT NULL AND sid != '' GROUP BY sid", since)) || []).map(r => [r.sid, r.n]));
  const viewed = await rows<{ sid: string; label: string }>(db, "SELECT sid, label FROM visit_events WHERE at > ? AND kind IN ('view_item', 'add_to_cart') AND label != '' GROUP BY sid, label", since);
  const names = new Map<string, string[]>();
  for (const v of viewed) names.set(v.sid, [...(names.get(v.sid) || []), v.label]);
  // how a visit came and from where: its first event, as in its journey (else any value the visit has)
  type First = { sid: string; country: string; city: string; device: string; channel: string };
  const firsts = new Map((await rows<First>(db, 'SELECT sid, country, city, device, channel FROM visit_events WHERE id IN (SELECT MIN(id) FROM visit_events WHERE at > ? GROUP BY sid)', since)).map(r => [r.sid, r]));
  return list.map(v => {
    const chat = chats.get(v.sid) || 0, f = firsts.get(v.sid);
    const score = v.products * 2 + v.basket * 4 + v.checkout * 6 + v.bought * 8 + (chat ? 5 : 0) + Math.min(v.pages, 20) * 0.25;
    return { ...v, country: f?.country || v.country, city: f?.city || v.city, device: f?.device || v.device, channel: f?.channel || v.channel, chat, score: Math.round(score * 10) / 10, fabrics: (names.get(v.sid) || []).slice(0, 8) };
  }).filter(v => v.products || v.basket || v.checkout || v.bought || v.chat).sort((a, b) => b.score - a.score || b.last.localeCompare(a.last)).slice(0, 60);
}

async function journey(db: D1, sid: string) {
  const steps = await rows<{ at: string; kind: string; path: string; label: string; country: string; city: string; device: string; channel: string }>(db, 'SELECT at, kind, path, label, country, city, device, channel FROM visit_events WHERE sid = ? ORDER BY at, id LIMIT 300', sid);
  const chats = await maybe(() => rows<{ at: string; q: string }>(db, 'SELECT at, q FROM chats WHERE sid = ? ORDER BY id LIMIT 60', sid)) || [];
  const first = steps[0], last = steps[steps.length - 1];
  const any = (k: 'country' | 'city' | 'device' | 'channel') => first?.[k] || steps.find(s => s[k])?.[k] || '';
  return { sid, steps: steps.map(s => ({ at: s.at, kind: s.kind, path: s.path, label: s.label || '' })), chats: chats.map(c => ({ at: c.at, q: text(c.q, 140) })),
    first: first?.at || chats[0]?.at || null, last: last?.at || null, country: any('country'), city: any('city'), device: any('device'), channel: any('channel') };
}

/** POST /api/analytics/visit (the shop) and the owner's GET /api/admin/cities, /live, /visitors, /journey and /journey/links. */
export async function visits(req: Request, env: Env, url: URL, ctx?: Ctx): Promise<Response> {
  const db = env.DB, path = url.pathname, m = req.method;
  if (!db) return path === '/api/analytics/visit' ? new Response(null, { status: 204 }) : json({ error: 'storage unavailable' }, 503);
  if (path === '/api/analytics/visit') return beacon(req, env, db, ctx);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  await visitSchema(db);
  if (path === '/api/admin/cities' && m === 'GET') {
    const valid = (s: string | null) => s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
    const to = valid(url.searchParams.get('to')) || day(), from0 = valid(url.searchParams.get('from')) || new Date(Date.parse(to) - 29 * 864e5).toISOString().slice(0, 10);
    const from = from0 > to ? to : from0 < new Date(Date.parse(to) - 365 * 864e5).toISOString().slice(0, 10) ? new Date(Date.parse(to) - 365 * 864e5).toISOString().slice(0, 10) : from0;
    const [cities, days] = await Promise.all([
      rows<{ country: string; city: string; visits: number }>(db, 'SELECT country, city, SUM(visits) visits FROM city_counts WHERE day BETWEEN ? AND ? GROUP BY country, city ORDER BY visits DESC, city LIMIT 1000', from, to),
      rows<{ day: string; visits: number }>(db, 'SELECT day, SUM(visits) visits FROM city_counts WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day', from, to),
    ]);
    return json({ from, to, total: cities.reduce((s, c) => s + c.visits, 0), cities, days });
  }
  if (path === '/api/admin/live' && m === 'GET') return json(await live(db));
  if (path === '/api/admin/funnel' && m === 'GET') {
    const days = Math.min(30, Math.max(1, Math.round(Number(url.searchParams.get('days')) || 7))), since = iso(days * 864e5);
    const counted = await rows<{ kind: string; visits: number; events: number }>(db, 'SELECT kind, COUNT(DISTINCT sid) visits, COUNT(*) events FROM visit_events WHERE at > ? GROUP BY kind', since);
    const by = new Map(counted.map(r => [r.kind, r]));
    // metres and euros put in baskets, read from the x pairs of add_to_cart (cm=…;val=…)
    const adds = await rows<{ x: string | null }>(db, "SELECT x FROM visit_events WHERE at > ? AND kind = 'add_to_cart' AND x IS NOT NULL LIMIT 5000", since);
    let cm = 0, val = 0;
    for (const a of adds) for (const pair of String(a.x).split(';')) { const [k, v] = pair.split('='); const n = Number(v); if (Number.isFinite(n) && n > 0) { if (k === 'cm') cm += n; else if (k === 'val') val += n; } }
    return json({ days, steps: FUNNEL.map(kind => ({ kind, visits: by.get(kind)?.visits || 0, events: by.get(kind)?.events || 0 })),
      others: counted.filter(r => !(FUNNEL as readonly string[]).includes(r.kind)).sort((a, b) => b.events - a.events), basket: { cm, valMinor: val } });
  }
  // release 10 Dec 2026: how many visits opened each product and each colour, today (Paris), in 7 and in 30 days. Counts of
  // consented visits only (team devices excluded at the source), never who: no visit id, city or time leaves here.
  if (path === '/api/admin/product-views' && m === 'GET') return json(await productViews(db));
  if (path === '/api/admin/visitors' && m === 'GET') {
    const days = Math.max(1, Math.min(30, Math.floor(Number(url.searchParams.get('days')) || 7)));
    return json({ days, visitors: await interested(db, days) });
  }
  if (path === '/api/admin/journey' && m === 'GET') {
    const sid = safeSid(url.searchParams.get('sid'));
    return sid ? json(await journey(db, sid)) : json({ error: 'unknown visit' }, 400);
  }
  if (path === '/api/admin/journey/links' && m === 'GET') return json({ links: await rows(db, 'SELECT lead_id lead, sid, at FROM lead_links ORDER BY at DESC LIMIT 2000') });
  if (path === '/api/admin/journey/links' && m === 'POST') {
    let b: Record<string, unknown>;
    try { b = JSON.parse((await req.text()).slice(0, 2000) || '{}'); } catch { return json({ error: 'bad json' }, 400); }
    const lead = typeof b.lead === 'string' && /^[0-9a-f-]{36}$/.test(b.lead) ? b.lead : '', sid = safeSid(b.sid);
    if (!lead || !sid) return json({ error: 'lead and visit required' }, 400);
    await run(db, 'INSERT INTO lead_links (lead_id, sid, at) VALUES (?, ?, ?) ON CONFLICT(lead_id) DO UPDATE SET sid = excluded.sid, at = excluded.at', lead, sid, iso());
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}

export type ViewCounts = { today: number; d7: number; d30: number };
/** Distinct visits per product (view_item) and per colour (the colour a product opened on, or one chosen), over three
 * windows ending now; `now` for the tests. */
export async function productViews(db: D1, now = Date.now()): Promise<{ products: Record<string, ViewCounts & { colours: Record<string, ViewCounts> }> }> {
  const { parisDay } = await import('../core/pricing.ts');
  const since = new Date(now - 30 * 864e5).toISOString(), d7 = new Date(now - 7 * 864e5).toISOString(), today = parisDay(new Date(now));
  const list = await rows<{ sid: string; at: string; kind: string; x: string | null }>(db, "SELECT sid, at, kind, x FROM visit_events WHERE at > ? AND kind IN ('view_item', 'select_colour') AND x IS NOT NULL LIMIT 50000", since);
  const sets = new Map<string, { today: Set<string>; d7: Set<string>; d30: Set<string> }>();
  const add = (key: string, sid: string, at: string) => {
    let e = sets.get(key);
    if (!e) sets.set(key, e = { today: new Set(), d7: new Set(), d30: new Set() });
    e.d30.add(sid);
    if (at > d7) e.d7.add(sid);
    if (parisDay(new Date(at)) === today) e.today.add(sid);
  };
  const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
  for (const r of list) {
    const x = Object.fromEntries(String(r.x).split(';').map(pair => pair.split('=')));
    const p = ID.test(x.p || '') ? x.p : '', c = ID.test(x.c || '') ? x.c : '';
    if (!p) continue;
    if (r.kind === 'view_item') add(`p|${p}`, r.sid, r.at);
    if (c) add(`c|${p}|${c}`, r.sid, r.at);
  }
  const n = (e?: { today: Set<string>; d7: Set<string>; d30: Set<string> }): ViewCounts => ({ today: e?.today.size || 0, d7: e?.d7.size || 0, d30: e?.d30.size || 0 });
  const products: Record<string, ViewCounts & { colours: Record<string, ViewCounts> }> = {};
  for (const [k, e] of sets) {
    const [kind, p, c] = k.split('|');
    const row = products[p] ||= { ...n(), colours: {} };
    if (kind === 'p') Object.assign(row, n(e)); else row.colours[c] = n(e);
  }
  return { products };
}
