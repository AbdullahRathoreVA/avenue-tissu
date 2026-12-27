// The live workshop: orders placed in the shop, shared by every screen at once. The TV display (read only), the staff
// page in the back office and the owner see the same orders, so a change made on one shows on all within seconds.
// Only what cutting and packing need is kept: first name and initial, town, postcode, country, delivery method and the
// fabrics with their design and colour numbers; never the e-mail, phone, street or payment. Orders go after 30 days.
// Access: a TV is linked from the back office by the owner: a TV link (https://<shop>/display/K7Q4-M2XP, which the
// owner can show again), or the 6-digit code a TV shows at /display; each staff member signs in with a personal PIN
// the owner creates (on their phone for 30 days, elsewhere for 12 hours); the owner key can do everything.
// Staff phones can get alerts (Web Push without a payload, src/worker/push.ts) for new orders and status changes.
import { maxCutCm, validCut } from '../core/cut.ts';
import { shopSettings } from './shop.ts';
import { json, same, type Env, type Ctx, type D1, type D1Statement } from './chat.ts';
import { demoSite } from './site-mode.ts';
import { shipBy } from '../core/dispatch.ts';
import { MARKETS } from '../config/markets.ts';
import { refOf } from '../data/refs.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { SERVICES } from '../core/shipping.ts';
import { shipmentStatements, deliveryPurge, schema as deliverySchema } from './delivery.ts';
import { newLinkCode, normalizeLink } from '../core/display.ts';
import { linkHash, sealLink, openLink } from './display.ts';
import { pushEndpoint, pushReady, sendPush, type PushEnv } from './push.ts';
import { TEAM_PUSH_SQL } from './team-push-schema.ts';
import { inviteForDelivery, inviteSchema, withdrawInviteStatement } from './review-invites.ts';
import { shipNoticeNow, noticeFor, noticeSchema, withdrawStatement, withNotices } from './ship-notice.ts';
import type { MailEnv } from './mail.ts';
import { archiveSchema, shippedStatement, deliveredStatement, notShippedStatement, notDeliveredStatement } from './order-archive.ts';
import fr from '../i18n/fr.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import ar from '../i18n/ar.ts';

const ORDERS = 'workshop_orders', SCREENS = 'workshop_screens', PAIRS = 'workshop_pairs', STAFF = 'workshop_staff', SESSIONS = 'workshop_sessions', TRIES = 'workshop_tries', PUSH = 'staff_push';
export const STATUSES = ['new', 'cutting', 'ready', 'shipped', 'delivered'] as const;
/** How long a parcel on its way stays in the staff list, to be marked delivered (relay points keep one 10 to 14 days). */
export const ON_WAY_DAYS = 21;
/** The TV knows four steps: a delivered order shows there as shipped. */
export const screenStatus = (s: string) => (s === 'delivered' ? 'shipped' : s);
export const STAFF_ROLES = ['staff', 'operations'] as const;
/** How long a staff sign-in lasts: on the staff phone app ("remember this phone") and anywhere else. */
export const PHONE_SESSION_DAYS = 30, SESSION_HOURS = 12;
const PAIR_MINUTES = 10, MAX_PHONES = 5, PUSH_GAP_MS = 15_000;

type L2 = { fr: string; en: string };
export type WLine = { name: L2; colour: L2; hex: string; hex2?: string; sw: string; sku?: string; design: string; colourNo: string; material: string; mat: L2; unit: 'm' | 'piece'; qty: number; split: boolean; widthCm: number; direction: string; rolls: string[] };
// sku: the item number of the colour (AT-000123-01 for the real fabrics); colourName: a real colour's own name
type Pub = { id: string; material: string; unit?: 'm' | 'piece'; widthCm: number; direction?: string; status: string; name: Record<string, string>; variants: { id: string; colour: string; hex: string; hex2?: string; sku?: string; colourName?: Record<string, string>; stock?: string; maxCm?: number; totalCm?: number }[] };
type Rows<T> = { results: T[] };
type Who = { kind: 'owner' } | { kind: 'staff'; id: string; name: string; role: string } | { kind: 'screen'; id: string };

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const digits = (n: number) => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** n).padStart(n, '0');
const bearer = (req: Request) => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
/** Plain text only: no control characters or angle brackets, spaces collapsed, length capped. */
export const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const ipKey = async (req: Request, env: Env) => (await sha(`${req.headers.get('cf-connecting-ip') || ''}|${now().slice(0, 10)}|${env.ADMIN_TOKEN || 'linore'}`)).slice(0, 16);
// a PIN is stored only as a hash mixed with the owner key, so a copy of the database alone cannot reveal it
const pinHash = (env: Env, pin: string) => sha(`${env.ADMIN_TOKEN || ''}|pin|${pin}`);
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as Rows<T>).results;
/** Order requests waiting for the team's call (worker/stripe.ts, until card payment opens), for the workshop screen:
 * number, time and town only; the TV never shows a name, a phone number or an address. */
export const screenRequests = (db: D1) => all<{ number: string; created_at: string; city: string | null }>(db,
  `SELECT number, created_at, json_extract(wo, '$.city') AS city FROM payments WHERE status = 'request' ORDER BY created_at DESC LIMIT 6`).catch(() => []);
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const body = async (req: Request) => { const raw = await req.text(); if (raw.length > 8000) throw new Error('too large'); return JSON.parse(raw || '{}') as Record<string, unknown>; };

// one setup per database (a WeakMap, so tests with several databases each get their tables)
const ready = new WeakSet<object>(); // finished setups only, never a pending promise (see once() in chat.ts)
async function schema(db: D1) {
  if (ready.has(db)) return;
  await (async () => {
    await db.exec(`CREATE TABLE IF NOT EXISTS ${ORDERS} (id TEXT PRIMARY KEY, number TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL, ship_by TEXT, method TEXT, country TEXT, city TEXT, postcode TEXT, who TEXT, lines TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 1, ip TEXT, shipped_at TEXT, done_by TEXT)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${ORDERS}_created ON ${ORDERS} (created_at)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${SCREENS} (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, name TEXT, created_at TEXT NOT NULL, last_seen TEXT, revoked_at TEXT)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${PAIRS} (id TEXT PRIMARY KEY, code TEXT NOT NULL, poll_hash TEXT NOT NULL, created_at TEXT NOT NULL, token TEXT, ip TEXT)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${STAFF} (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, pin_hash TEXT NOT NULL, created_at TEXT NOT NULL, last_login TEXT, revoked_at TEXT)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${SESSIONS} (token_hash TEXT PRIMARY KEY, staff_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${TRIES} (ip TEXT NOT NULL, at TEXT NOT NULL)`);
    // TV links (December 2026): added to existing tables in place
    const cols = async (table: string) => new Set((await all<{ name: string }>(db, `PRAGMA table_info(${table})`)).map(c => c.name));
    const sc = await cols(SCREENS), pr = await cols(PAIRS);
    if (!sc.has('link_hash')) await db.exec(`ALTER TABLE ${SCREENS} ADD COLUMN link_hash TEXT`);
    if (!sc.has('link_enc')) await db.exec(`ALTER TABLE ${SCREENS} ADD COLUMN link_enc TEXT`);
    if (!pr.has('link')) await db.exec(`ALTER TABLE ${PAIRS} ADD COLUMN link TEXT`);
    await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${SCREENS}_link ON ${SCREENS} (link_hash)`);
    // staff phones that asked for alerts: only the push service address, never a name or a device id
    await db.exec(`CREATE TABLE IF NOT EXISTS ${PUSH} (endpoint TEXT PRIMARY KEY, staff_id TEXT NOT NULL, created_at TEXT NOT NULL, last_push TEXT, fails INTEGER NOT NULL DEFAULT 0, note TEXT)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${PUSH}_staff ON ${PUSH} (staff_id)`);
    // the back office's order notifications (worker/team-push.ts): a staff member's devices go with their code
    for (const q of TEAM_PUSH_SQL) await db.exec(q);
  })();
  ready.add(db);
}
/** How long the workshop keeps an order (days from when it was placed), whatever its status. */
export const ORDER_DAYS = 30;
const purge = (db: D1) => Math.random() < 0.05 ? Promise.all([
  run(db, `DELETE FROM ${ORDERS} WHERE created_at < ?`, ago(ORDER_DAYS * 864e5)),
  run(db, `DELETE FROM ${PAIRS} WHERE created_at < ?`, ago(864e5)),
  run(db, `DELETE FROM ${SESSIONS} WHERE expires_at < ?`, now()),
  run(db, `DELETE FROM ${TRIES} WHERE at < ?`, ago(864e5)),
]).catch(() => null) : Promise.resolve(null);

// ---------- the catalogue the shop publishes (names, colours, materials), to check and describe each line ----------
// release 10 Dec 2026: the catalogue as the owner has it now (worker/live-catalogue.ts), not only as it was baked, so a
// fabric published, withdrawn, re-priced or marked « Épuisé » after the deploy is bought or refused at once
let cat: { from: unknown; byVariant: Map<string, { p: Pub; v: Pub['variants'][number] }> } | null = null;
export async function variants(env: Env, base: string) {
  const { shopCatalogue } = await import('./live-catalogue.ts');
  const c = await shopCatalogue(env, base);
  if (cat && cat.from === c.products) return cat.byVariant;
  const m = new Map<string, { p: Pub; v: Pub['variants'][number] }>();
  for (const p of c.products as unknown as Pub[]) if (p.status === 'published') for (const v of p.variants) m.set(v.id, { p, v });
  cat = { from: c.products, byVariant: m };
  return m;
}
const D = { fr: fr as Record<string, string>, en: en as Record<string, string> };
const both = (key: string, fallback: string): L2 => ({ fr: D.fr[key] || fallback, en: D.en[key] || D.fr[key] || fallback });

/** The basket lines whose colour the shop's live catalogue has « Épuisé » (marked after the visitor's page was built): each
 * once. An unknown line (a fabric withdrawn) is left to workshopOrder, as before. */
export function soldOutLines(b: { lines?: unknown }, byVariant: Map<string, { v: { stock?: string } }>): string[] {
  const ids = (Array.isArray(b.lines) ? b.lines : []).map(l => clean((l as { v?: unknown } | null)?.v, 80));
  return [...new Set(ids.filter(id => id && byVariant.get(id)?.v.stock === 'out'))];
}
const SIX = { fr, en, es, de, it, ar } as Record<'fr' | 'en' | 'es' | 'de' | 'it' | 'ar', Record<string, string>>;
/** The refusal of an order with sold-out lines, in the shop's six languages (fixer round 3, 11 Dec 2026: the checkout said
 * nothing but « nothing to prepare »): the fabric and colour named, and what to do. The checkout uses the same words. */
export function soldOutMessage(ids: string[], byVariant: Map<string, { p: { name: Partial<Record<string, string>> }; v: { colour: string; colourName?: Partial<Record<string, string>> } }>) {
  return Object.fromEntries(Object.entries(SIX).map(([l, d]) => {
    const names = ids.map(id => byVariant.get(id)).filter(x => !!x).map(({ p, v }) => `${p.name[l] || p.name.fr || ''} – ${v.colourName?.[l] || v.colourName?.fr || d[`cn.${v.colour}`] || v.colour}`);
    return [l, (d[ids.length > 1 ? 'co.soldOutN' : 'co.soldOut1'] || '').replace('{names}', names.join(l === 'ar' ? '، ' : ', '))];
  })) as Record<keyof typeof SIX, string>;
}

/** Whether a colour can be cut `cm` long: not « Épuisé », and never more than it holds (several pieces allowed up to its
 * total), when that is known. The one rule for an order's metre lines and the back office's test orders. */
export function cutFits(v: { stock?: string; maxCm?: number; totalCm?: number }, cm: number): boolean {
  const most = Math.max(Number(v.maxCm) || 0, Number(v.totalCm) || 0);
  return v.stock !== 'out' && !(most > 0 && cm > most);
}
/** A colour for a test order's line, drawn at random among those that can take its `cm` cut (pieces in stock too when
 * `pieces`), so a test order never fails on a colour « Épuisé » or too short; null when none can. */
const drawFor = (byVariant: Map<string, { p: Pub; v: Pub['variants'][number] }>, cm: number, pieces = false) => {
  const ok = [...byVariant.values()].filter(x => (x.p.unit === 'piece' ? pieces && x.v.stock !== 'out' : cutFits(x.v, cm)));
  return ok.length ? ok[crypto.getRandomValues(new Uint32Array(1))[0] % ok.length] : null;
};

type In = { number?: unknown; method?: unknown; country?: unknown; city?: unknown; postcode?: unknown; first?: unknown; last?: unknown; lines?: { v?: unknown; q?: unknown; split?: unknown; rolls?: unknown }[] };
/** What the workshop may see of an order, checked against the published catalogue. Null when nothing valid is left. */
export function workshopOrder(b: In, byVariant: Map<string, { p: Pub; v: Pub['variants'][number] }>, maxCm?: number) {
  const country = clean(b.country, 2).toUpperCase(), mk = MARKETS.find(m => m.country === country && m.active), method = clean(b.method, 20);
  if (!mk || !(SERVICES as readonly string[]).includes(method) || !Array.isArray(b.lines) || !b.lines.length || b.lines.length > 30) return null;
  const lines: WLine[] = [];
  for (const l of b.lines) {
    const hit = byVariant.get(clean(l?.v, 80));
    if (!hit) continue;
    const { p, v } = hit, unit = p.unit === 'piece' ? 'piece' : 'm', q = Math.round(Number(l.q));
    if (!(unit === 'm' ? validCut(q, maxCm) : q >= 1 && q <= 999)) continue;
    // never more than the colourway holds (several pieces allowed up to its total); out of stock is refused
    if (unit === 'm' && !cutFits(v, q)) return null;
    const rolls = (Array.isArray(l.rolls) ? l.rolls : []).map(r => clean(r, 16)).filter(r => /^R-\d{1,6}$/.test(r)).slice(0, 6), ref = refOf(p.id, v.id);
    const named = v.colourName?.fr ? { fr: clean(v.colourName.fr, 60), en: clean(v.colourName.en || v.colourName.fr, 60) } : null, sku = clean(v.sku, 30);
    lines.push({ name: { fr: clean(p.name.fr, 90), en: clean(p.name.en || p.name.fr, 90) }, colour: named || both(`cn.${v.colour}`, v.colour), hex: /^#[0-9a-f]{6}$/i.test(v.hex) ? v.hex : '#999999', ...(v.hex2 && /^#[0-9a-f]{6}$/i.test(v.hex2) ? { hex2: v.hex2 } : {}), sw: v.id, ...(/^[A-Z0-9][A-Z0-9-]{2,29}$/.test(sku) ? { sku } : {}), design: ref.design, colourNo: ref.colour, material: p.material, mat: both(`mat.${p.material}`, p.material), unit, qty: q, split: l.split === true, widthCm: p.widthCm || 0, direction: p.direction || 'none', rolls });
  }
  if (!lines.length) return null;
  const first = clean(b.first, 30).replace(/[^\p{L}\p{M}' -]/gu, '').trim(), initial = clean(b.last, 4).replace(/[^\p{L}]/gu, '').slice(0, 1).toUpperCase();
  return {
    number: /^[A-Z]{2}-\d{4}-\d{3,6}$/.test(String(b.number)) ? String(b.number) : '',
    method, country, city: clean(b.city, 60), postcode: clean(b.postcode, 12).replace(/[^\p{L}\d -]/gu, ''),
    who: [first, initial && `${initial}.`].filter(Boolean).join(' ') || '—', lines,
  };
}
type Extra = (id: string, number: string, at: string) => Promise<D1Statement[]> | D1Statement[];
/** The order row, and with it (orders from the shop) the parcel and its print jobs, in one transaction: either all are
 * written or none. An order id given again (a retried request) changes nothing. */
/** The order number, with a suffix when another order already has it (LN-2612-0188-2), so a ticket never matches two
 * parcels: each demo shop numbers its orders from the same start, so two visitors can send the same number. */
export async function freeNumber(db: D1, number: string) {
  if (!number) return number;
  const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${ORDERS} WHERE number = ? OR number LIKE ?`, number, `${number}-%`);
  return n ? `${number}-${n + 1}` : number;
}
/** The workshop order row as one statement: the same id again (a retried request, a second payment notice) changes nothing.
 * demo = 0 only for an order paid for real (worker/stripe.ts, Stripe live mode). */
export const orderRow = (db: D1, o: NonNullable<ReturnType<typeof workshopOrder>>, ip: string, id: string, t: string, demo: 0 | 1 = 1) =>
  db.prepare(`INSERT OR IGNORE INTO ${ORDERS} (id, number, created_at, updated_at, status, ship_by, method, country, city, postcode, who, lines, demo, ip) VALUES (?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, o.number, t, t, shipBy(new Date(t)).by.toISOString(), o.method, o.country, o.city, o.postcode, o.who, JSON.stringify(o.lines), demo, ip);
/** The order row, and with it (orders from the shop) the parcel and its print jobs, in one transaction: either all are
 * written or none. An order id given again (a retried request) changes nothing. */
async function insert(db: D1, o: NonNullable<ReturnType<typeof workshopOrder>>, ip: string, id: string = crypto.randomUUID(), extra: Extra = () => []) {
  const t = now();
  o = { ...o, number: await freeNumber(db, o.number) };
  await db.batch([orderRow(db, o, ip, id, t), ...await extra(id, o.number, t)]);
  return o.number;
}
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Every open order, those shipped in the last `days` days, and for the staff the parcels still on their way (ON_WAY_DAYS)
 * and the orders delivered in the last `days` days, so they can be marked delivered or undone. */
const orders = async (db: D1, days: number, real = false, staff = false) => (await all<Record<string, unknown> & { lines: string }>(db, `SELECT id, number, created_at, updated_at, status, ship_by, method, country, city, postcode, who, lines, demo, shipped_at, done_by FROM ${ORDERS} WHERE (status NOT IN ('shipped', 'delivered') OR shipped_at > ? OR (? = 1 AND ((status = 'shipped' AND shipped_at > ?) OR (status = 'delivered' AND updated_at > ?)))) AND (? = 0 OR demo = 0) ORDER BY created_at LIMIT 400`, ago(days * 864e5), staff ? 1 : 0, ago(ON_WAY_DAYS * 864e5), ago(days * 864e5), real ? 1 : 0))
  .map(r => ({ ...r, lines: JSON.parse(r.lines) }));

// ---------- who is asking ----------
/** The owner or a signed-in staff member (never a TV screen), for the other live pages such as the hand-over scan. */
export async function staffOrOwner(req: Request, env: Env): Promise<{ kind: 'owner'; name: string } | { kind: 'staff'; id: string; name: string; role: string } | null> {
  if (!env.DB) return null;
  await schema(env.DB);
  const w = await whoIs(req, env, env.DB);
  return !w || w.kind === 'screen' ? null : w.kind === 'owner' ? { kind: 'owner', name: 'owner' } : w;
}
/** The workshop's tables, for the delivery module's joins (an owner page can come before any order). */
export const workshopSchema = (db: D1) => schema(db);
/** The workshop order's status follows the parcel: handed to the carrier means shipped (never back from delivered). */
export const markShipped = (db: D1, id: string, by: string, at: string) => db.prepare(`UPDATE ${ORDERS} SET status = 'shipped', updated_at = ?, shipped_at = ?, done_by = ? WHERE id = ? AND status NOT IN ('shipped', 'delivered')`).bind(at, at, by, id);
/** One workshop order as the preparation ticket needs it. */
export async function workshopRow(db: D1, id: string) {
  await schema(db);
  return (await all<{ number: string; created_at: string; ship_by: string; method: string; who: string; city: string; postcode: string; country: string; lines: string; demo: number }>(db, `SELECT number, created_at, ship_by, method, who, city, postcode, country, lines, demo FROM ${ORDERS} WHERE id = ?`, id))[0] || null;
}
/** A test order from the back office: the workshop row and its parcel with a fictional address, priced and printed
 * like an order from the shop. Returns its number. */
export async function testOrder(env: Env, base: string) {
  const db = env.DB!;
  await schema(db);
  const byVariant = await variants(env, base), a = drawFor(byVariant, 300), b = drawFor(byVariant, 200);
  if (!a || !b) return null;
  const raw = { method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Essai', last: 'L', name: 'Commande d’essai', nameFirst: 'Commande', nameLast: 'd’essai', email: 'essai@example.invalid', address: '1 rue de l’Essai', phone: '04 00 00 00 00', lines: [{ v: a.v.id, q: 300 }, { v: b.v.id, q: 200, split: true }] };
  const o = workshopOrder(raw, byVariant);
  if (!o) return null;
  const order = { ...o, number: `TEST-${now().slice(11, 19).replace(/:/g, '')}` };
  return insert(db, order, 'admin', crypto.randomUUID(), (id, num, at) => shipmentStatements(env, db, base, raw, order, byVariant, id, num, at));
}
async function whoIs(req: Request, env: Env, db: D1): Promise<Who | null> {
  if (await ownerAuthorized(req, env)) return { kind: 'owner' };
  const t = bearer(req);
  if (t.length < 20) return null;
  const h = await sha(t);
  const [st] = await all<{ id: string; name: string; role: string }>(db, `SELECT s.id, s.name, s.role FROM ${SESSIONS} x JOIN ${STAFF} s ON s.id = x.staff_id WHERE x.token_hash = ? AND x.expires_at > ? AND s.revoked_at IS NULL`, h, now());
  if (st) return { kind: 'staff', ...st };
  const [sc] = await all<{ id: string; last_seen: string | null }>(db, `SELECT id, last_seen FROM ${SCREENS} WHERE token_hash = ? AND revoked_at IS NULL`, h);
  if (!sc) return null;
  if (!sc.last_seen || Date.now() - Date.parse(sc.last_seen) > 300_000) await run(db, `UPDATE ${SCREENS} SET last_seen = ? WHERE id = ?`, now(), sc.id);
  return { kind: 'screen', id: sc.id };
}
/** A new screen: a TV link (shown in the back office, and again later) and a long token for the older /atelier/ pages. */
async function newScreen(env: Env, db: D1, name: string) {
  const id = crypto.randomUUID(), token = secret();
  for (let i = 0; ; i++) {
    const link = newLinkCode();
    try {
      await run(db, `INSERT INTO ${SCREENS} (id, token_hash, name, created_at, link_hash, link_enc) VALUES (?, ?, ?, ?, ?, ?)`, id, await sha(token), clean(name, 40) || 'Écran atelier', now(), await linkHash(env, link), await sealLink(env, id, link));
      return { id, token, link };
    } catch (e) { if (i >= 3) throw e; /* the same link twice: draw another */ }
  }
}
// wrong TV links, per address, kept in memory only: after 20 in 10 minutes the address waits
const linkMisses = new Map<string, { t: number; n: number }>();
const linkBlocked = (ip: string) => { const h = linkMisses.get(ip); return !!h && Date.now() - h.t < 600_000 && h.n >= 20; };
const linkMissed = (ip: string) => { const h = linkMisses.get(ip); if (!h || Date.now() - h.t > 600_000) { if (linkMisses.size > 5000) linkMisses.clear(); linkMisses.set(ip, { t: Date.now(), n: 1 }); } else h.n++; };
/** The screen a TV link opens (and when it was last seen), or null when the link is unknown or revoked. */
async function screenByLink(env: Env, db: D1, code: string) {
  const [sc] = await all<{ id: string; last_seen: string | null }>(db, `SELECT id, last_seen FROM ${SCREENS} WHERE link_hash = ? AND revoked_at IS NULL`, await linkHash(env, code));
  if (!sc) return null;
  if (!sc.last_seen || Date.now() - Date.parse(sc.last_seen) > 300_000) await run(db, `UPDATE ${SCREENS} SET last_seen = ? WHERE id = ?`, now(), sc.id);
  return sc;
}
/** A 6-digit PIN no other active staff member has. */
async function freshPin(env: Env, db: D1) {
  for (let i = 0; i < 20; i++) {
    const pin = digits(6);
    if (pin === '202600' || /^(\d)\1{5}$/.test(pin)) continue;
    const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${STAFF} WHERE pin_hash = ? AND revoked_at IS NULL`, await pinHash(env, pin));
    if (!n) return pin;
  }
  throw new Error('no pin');
}
const tooMany = async (db: D1, ip: string, max: number, minutes: number) => (await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${TRIES} WHERE ip = ? AND at > ?`, ip, ago(minutes * 60e3)))[0].n >= max;

// ---------- alerts on staff phones ----------
const STATUS_TEXT: Record<string, L2> = { new: { fr: 'à couper', en: 'to cut' }, cutting: { fr: 'en coupe', en: 'cutting' }, ready: { fr: 'prête à expédier', en: 'ready to ship' }, shipped: { fr: 'expédiée', en: 'shipped' }, delivered: { fr: 'livrée', en: 'delivered' } };
const metres = (cm: number, lang: 'fr' | 'en') => { const v = String(Math.round(cm) / 100); return lang === 'fr' ? v.replace('.', ',') : v; };
type AlertOrder = { number: string; status: string; created_at: string; updated_at: string; lines: WLine[] };
/**
 * The words a staff phone shows for an alert: what happened to the latest order, its length and fabric. Never a
 * customer's name, town, address, e-mail or phone (a phone's lock screen can be read by anyone nearby).
 */
export function alertText(o: AlertOrder | undefined, lang: 'fr' | 'en', test = false) {
  const F = lang === 'fr', title = 'Avenue Tissu';
  if (test) return { title, body: F ? 'Test : les alertes arrivent bien sur ce téléphone.' : 'Test: alerts reach this phone.' };
  if (!o) return { title, body: F ? 'Du nouveau dans l’atelier.' : 'Something new in the workshop.' };
  if (o.status === 'new' && o.created_at === o.updated_at) {
    const cm = o.lines.reduce((s, l) => s + (l.unit === 'm' ? l.qty : 0), 0), pcs = o.lines.reduce((s, l) => s + (l.unit === 'piece' ? l.qty : 0), 0);
    const amount = [cm ? `${metres(cm, lang)} m` : '', pcs ? `${pcs} ${F ? 'pièce(s)' : 'piece(s)'}` : ''].filter(Boolean).join(' + ');
    const l = o.lines[0], fabric = l ? `${l.name[lang] || l.name.fr} ${l.colour[lang] || l.colour.fr}` : '';
    return { title, body: `${F ? 'Nouvelle commande' : 'New order'} · ${[amount, fabric].filter(Boolean).join(' ')}${o.lines.length > 1 ? ` +${o.lines.length - 1}` : ''}` };
  }
  return { title, body: `${F ? 'Commande' : 'Order'} ${o.number || '—'} · ${(STATUS_TEXT[o.status] || STATUS_TEXT.new)[lang]}` };
}
/** Wake every staff phone that asked for alerts (except the person who made the change); forget dead subscriptions. */
async function notify(env: PushEnv, db: D1, origin: string, exceptStaff = '') {
  if (!pushReady(env)) return;
  const subs = await all<{ endpoint: string; last_push: string | null; fails: number }>(db, `SELECT p.endpoint, p.last_push, p.fails FROM ${PUSH} p JOIN ${STAFF} s ON s.id = p.staff_id WHERE s.revoked_at IS NULL AND p.staff_id != ? ORDER BY p.created_at LIMIT 40`, exceptStaff);
  // a phone woken in the last 15 seconds shows the newest change anyway when it asks for the summary
  const due = subs.filter(s => !s.last_push || Date.now() - Date.parse(s.last_push) > PUSH_GAP_MS), t = now();
  const sent = await Promise.all(due.map(s => sendPush(env, s.endpoint, env.VAPID_SUBJECT || origin)));
  const writes = due.map((s, i) => sent[i] === 'gone' || (sent[i] === 'failed' && s.fails >= 9)
    ? db.prepare(`DELETE FROM ${PUSH} WHERE endpoint = ?`).bind(s.endpoint)
    : db.prepare(`UPDATE ${PUSH} SET last_push = ?, fails = ? WHERE endpoint = ?`).bind(t, sent[i] === 'ok' ? 0 : s.fails + 1, s.endpoint));
  if (writes.length) await db.batch(writes);
}
/** Wake the team's phones for something that is not an order (a visitor who needs a person, AI chats). */
export const notifyTeam = (env: Env, db: D1, origin: string) => schema(db).then(() => notify(env as PushEnv, db, origin));
/** The alert words when a visitor of the website is waiting for a person (no name, no message text: a lock screen is public). */
export const chatAlert = (lang: 'fr' | 'en') => ({ title: 'Avenue Tissu', body: lang === 'fr' ? 'Un visiteur du site demande une personne · Discussions IA' : 'A website visitor is asking for a person · AI chats' });
/** The alert words for a new order request (no online payment yet): who to call is in the back office, never on a lock screen. */
export const requestAlert = (lang: 'fr' | 'en') => ({ title: 'Avenue Tissu', body: lang === 'fr' ? 'Nouvelle demande de commande : rappeler le client · Paiements' : 'New order request: call the shopper back · Payments' });
const quietly = (p: Promise<unknown>) => p.catch(e => console.log('push failed', String((e as Error).message || e).slice(0, 120)));
/** The team's phone alert for a new order (worker/stripe.ts: an order paid on Stripe). */
export const alertTeam = (env: Env, db: D1, origin: string) => quietly(notify(env as PushEnv, db, origin));

/** Every /api/orders, /api/screen/*, /api/staff/* and /api/admin/(screens|staff)* request. */
export async function workshop(req: Request, env: Env, ctx: Ctx, url: URL): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'no database' }, 503);
  await schema(db);
  const path = url.pathname, m = req.method, real = env.REAL_CATALOGUE === '1', penv = env as PushEnv;
  try {
    // the shop sends each order right after checkout
    if (path === '/api/orders' && m === 'POST') {
      // the demonstration's simulated checkout only (worker/site-mode.ts): the real shop takes orders through
      // /api/checkout and /api/checkout/request (worker/stripe.ts), never here
      if (!demoSite(env)) return json({ error: 'not found' }, 404);
      if (real) return json({ error: 'ordering is closed' }, 503);
      // only the shop's own pages send orders (security review, 4 Dec 2026: a cross-site text/plain POST was processed)
      if (!sameOrigin(req) || !/^application\/json\b/i.test(req.headers.get('content-type') || '')) return json({ error: 'forbidden' }, 403);
      const raw = await body(req) as In & Record<string, unknown>, byVariant = await variants(env, req.url);
      // a colour marked « Épuisé » after the visitor's page was built: refused with the lines named, so the checkout flags them
      const out = soldOutLines(raw, byVariant);
      if (out.length) return json({ error: 'sold_out', variants: out, message: soldOutMessage(out, byVariant) }, 409);
      // whole metres, up to the owners' longest cut (shop setting maxMetres, 30 m when unset)
      const o = workshopOrder(raw, byVariant, maxCutCm((await shopSettings(env).catch(() => null))?.maxMetres));
      if (!o) return json({ error: 'nothing to prepare' }, 400);
      // the shop sends a random key with each order: the same key again (a retry) never makes a second order or parcel
      const key = KEY.test(String(raw.key || '')) ? String(raw.key).toLowerCase() : '';
      if (key && (await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${ORDERS} WHERE id = ?`, key))[0].n) return json({ ok: true, repeated: true });
      const ip = await ipKey(req, env);
      const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${ORDERS} WHERE ip = ? AND created_at > ?`, ip, ago(3600e3));
      if (n >= 20) return json({ error: 'slow down' }, 429);
      // the parcel (address kept apart: owner and print station only), its delivery price checked here, and its papers
      const number = await insert(db, o, ip, key || undefined, (id, num, at) => shipmentStatements(env, db, req.url, raw, o, byVariant, id, num, at));
      ctx.waitUntil(purge(db)); ctx.waitUntil(deliveryPurge(db));
      ctx.waitUntil(quietly(notify(penv, db, url.origin)));
      return json({ ok: true, number });
    }
    // a TV that is not linked yet shows a code and waits for the owner to type it in the back office
    if (path === '/api/screen/pair' && m === 'POST') {
      const ip = await ipKey(req, env);
      // 30 new codes an hour from one connection; the TV is told when it may ask again (the oldest of them ages out)
      if (await tooMany(db, `pair:${ip}`, 30, 60)) {
        const [{ at }] = await all<{ at: string | null }>(db, `SELECT MIN(at) AS at FROM ${TRIES} WHERE ip = ? AND at > ?`, `pair:${ip}`, ago(3600e3));
        const retry = Math.min(3600, Math.max(1, Math.ceil(((at ? Date.parse(at) : Date.now()) + 3600e3 - Date.now()) / 1000)));
        const res = json({ error: 'slow down', retry }, 429);
        res.headers.set('retry-after', String(retry));
        return res;
      }
      await run(db, `INSERT INTO ${TRIES} (ip, at) VALUES (?, ?)`, `pair:${ip}`, now());
      const id = crypto.randomUUID(), poll = secret();
      let code = '';
      for (let i = 0; i < 6 && !code; i++) {
        const c = digits(6);
        const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${PAIRS} WHERE code = ? AND created_at > ?`, c, ago(PAIR_MINUTES * 60e3));
        if (!n) code = c;
      }
      await run(db, `INSERT INTO ${PAIRS} (id, code, poll_hash, created_at, ip) VALUES (?, ?, ?, ?, ?)`, id, code, await sha(poll), now(), ip);
      return json({ id, code, poll, minutes: PAIR_MINUTES });
    }
    const pairPoll = /^\/api\/screen\/pair\/([\w-]{10,60})$/.exec(path);
    if (pairPoll && m === 'GET') {
      const [p] = await all<{ id: string; poll_hash: string; created_at: string; token: string | null; link: string | null }>(db, `SELECT id, poll_hash, created_at, token, link FROM ${PAIRS} WHERE id = ?`, pairPoll[1]);
      if (!p || !(await same(await sha(url.searchParams.get('s') || ''), p.poll_hash))) return json({ error: 'unknown' }, 404);
      // the TV gets its link (newer pages open /display/<link>) and the token older /atelier/ pages expect
      if (p.token) { await run(db, `DELETE FROM ${PAIRS} WHERE id = ?`, p.id); return json({ token: p.token, ...(p.link ? { link: p.link } : {}) }); }
      if (Date.now() - Date.parse(p.created_at) > PAIR_MINUTES * 60e3) return json({ error: 'expired' }, 410);
      return json({ waiting: true });
    }
    // staff sign in with their own PIN; their name comes with it. "remember" (the staff phone app): 30 days.
    if (path === '/api/staff/login' && m === 'POST') {
      const ip = `pin:${await ipKey(req, env)}`;
      if (await tooMany(db, ip, 8, 15)) return json({ error: 'too many tries' }, 429);
      // and for the whole shop: after 200 wrong PINs in a day from any addresses, staff sign-in rests until they age out
      // (security review, 4 Dec 2026: many addresses could guess a 6-digit PIN; the owner's PIN has the same kind of cap)
      if ((await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${TRIES} WHERE ip LIKE 'pin:%' AND at > ?`, ago(864e5)))[0].n >= 200) return json({ error: 'too many tries' }, 429);
      const b = await body(req), pin = String(b.pin || '').replace(/\D/g, '');
      const [s] = pin.length === 6 ? await all<{ id: string; name: string; role: string }>(db, `SELECT id, name, role FROM ${STAFF} WHERE pin_hash = ? AND revoked_at IS NULL`, await pinHash(env, pin)) : [];
      if (!s) { await run(db, `INSERT INTO ${TRIES} (ip, at) VALUES (?, ?)`, ip, now()); return json({ error: 'wrong pin' }, 401); }
      const token = secret(), exp = new Date(Date.now() + (b.remember === true ? PHONE_SESSION_DAYS * 864e5 : SESSION_HOURS * 3600e3)).toISOString();
      await run(db, `INSERT INTO ${SESSIONS} (token_hash, staff_id, created_at, expires_at) VALUES (?, ?, ?, ?)`, await sha(token), s.id, now(), exp);
      await run(db, `UPDATE ${STAFF} SET last_login = ? WHERE id = ?`, now(), s.id);
      ctx.waitUntil(purge(db));
      return json({ token, name: s.name, role: s.role, expires: exp });
    }
    // a staff phone's service worker, woken by a push: the summary to show. The subscription address is the key
    // (only that phone, its push service and this server know it); the answer never holds personal data.
    if (path === '/api/staff/alert' && m === 'POST') {
      const b = await body(req), endpoint = pushEndpoint(b.endpoint), lang = String(b.lang || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
      const [sub] = endpoint ? await all<{ staff_id: string; note: string | null; name: string }>(db, `SELECT p.staff_id, p.note, s.name FROM ${PUSH} p JOIN ${STAFF} s ON s.id = p.staff_id WHERE p.endpoint = ? AND s.revoked_at IS NULL`, endpoint) : [];
      if (!sub) return json({ error: 'unknown' }, 404);
      if (sub.note === 'test') { await run(db, `UPDATE ${PUSH} SET note = NULL WHERE endpoint = ?`, endpoint); return json({ ...alertText(undefined, lang, true), url: '/equipe/' }); }
      const [o] = await all<AlertOrder & { lines: string }>(db, `SELECT number, status, created_at, updated_at, lines FROM ${ORDERS} WHERE updated_at > ? AND (done_by IS NULL OR done_by != ?) AND (? = 0 OR demo = 0) ORDER BY updated_at DESC LIMIT 1`, ago(15 * 60e3), sub.name, real ? 1 : 0);
      // a visitor who asked for a person in the last 15 minutes, newer than the latest order change: say that instead
      const [waiting] = await all<{ need_at: string }>(db, 'SELECT need_at FROM chat_care WHERE need IS NOT NULL AND need_at > ? ORDER BY need_at DESC LIMIT 1', ago(15 * 60e3)).catch(() => [] as { need_at: string }[]);
      // an order request (worker/stripe.ts, no card payment yet) newer than both: say that
      const [asked] = await all<{ created_at: string }>(db, `SELECT created_at FROM payments WHERE status = 'request' AND created_at > ? ORDER BY created_at DESC LIMIT 1`, ago(15 * 60e3)).catch(() => [] as { created_at: string }[]);
      if (asked && (!o || asked.created_at > o.updated_at) && (!waiting || asked.created_at > waiting.need_at)) return json({ ...requestAlert(lang), url: '/admin/#/payments' });
      if (waiting && (!o || waiting.need_at > o.updated_at)) return json({ ...chatAlert(lang), url: '/admin/#/chats' });
      return json({ ...alertText(o ? { ...o, lines: JSON.parse(o.lines) as WLine[] } : undefined, lang), url: '/equipe/' });
    }
    // the browser replaced a phone's subscription: the old address vouches for the new one
    if (path === '/api/staff/push/renew' && m === 'POST') {
      const b = await body(req), old = pushEndpoint(b.old), endpoint = pushEndpoint(b.endpoint);
      if (!old || !endpoint) return json({ error: 'bad subscription' }, 400);
      await run(db, `UPDATE ${PUSH} SET endpoint = ?, fails = 0 WHERE endpoint = ? AND NOT EXISTS (SELECT 1 FROM ${PUSH} WHERE endpoint = ?)`, endpoint, old, endpoint);
      return json({ ok: true });
    }
    const who = await whoIs(req, env, db);
    if (path === '/api/staff/logout' && m === 'POST') { await run(db, `DELETE FROM ${SESSIONS} WHERE token_hash = ?`, await sha(bearer(req))); return json({ ok: true }); }
    // the TV reads (it never changes anything): with its TV link, or the token of an older /atelier/ screen
    if (path === '/api/screen/orders' && m === 'GET') {
      const header = req.headers.get('x-display-link');
      if (header !== null) {
        const ip = req.headers.get('cf-connecting-ip') || 'local', code = normalizeLink(header);
        if (linkBlocked(ip)) return json({ error: 'slow down' }, 429);
        if (!code || !(await screenByLink(env, db, code))) { linkMissed(ip); return json({ error: 'unauthorized' }, 401); }
      } else if (!who || who.kind !== 'screen') return json({ error: 'unauthorized' }, 401);
      return json({ now: now(), orders: (await orders(db, 1.5, real)).map(o => ({ ...o, status: screenStatus(String((o as { status?: unknown }).status)) })), requests: await screenRequests(db) });
    }
    // staff and owner read the orders and move them along: new → cutting → ready → shipped → delivered
    if (path === '/api/staff/orders' && m === 'GET') {
      if (!who || who.kind === 'screen') return json({ error: 'unauthorized' }, 401);
      // each order handed to the carrier carries its shipping e-mail's state (worker/ship-notice.ts), never the address
      const list = await withNotices(env, await orders(db, 7, real, true), o => o.status === 'shipped' || o.status === 'delivered');
      return json({ now: now(), me: who.kind === 'staff' ? { name: who.name, role: who.role } : { name: 'owner', role: 'owner' }, orders: list });
    }
    const move = /^\/api\/staff\/orders\/([\w-]{10,60})$/.exec(path);
    if (move && m === 'POST') {
      if (!who || who.kind === 'screen') return json({ error: 'unauthorized' }, 401);
      const status = String((await body(req)).status || '');
      if (!(STATUSES as readonly string[]).includes(status)) return json({ error: 'bad status' }, 400);
      const t = now();
      const [was] = await all<{ status: string }>(db, `SELECT status FROM ${ORDERS} WHERE id = ?`, move[1]);
      // delivered only once the parcel has left: a tap on an order still in the workshop is refused, never an invite
      if (status === 'delivered' && was?.status !== 'shipped' && was?.status !== 'delivered') return json({ error: 'only a shipped parcel can be marked delivered' }, 409);
      // moved back from the carrier (Undo): the parcel is no longer handed over either, and, unless they already went, its
      // shipping e-mail (worker/ship-notice.ts) and, from delivered, its review invite (worker/review-invites.ts) are
      // withdrawn, all in the same write as the move, like the hand-over's Undo: it never stands without them, nor fails
      // after (an order the workshop has dropped after ORDER_DAYS cannot bring the hand-over back)
      const left = (s?: string) => s === 'shipped' || s === 'delivered', back = left(was?.status) && !left(status), undelivered = was?.status === 'delivered' && status !== 'delivered';
      if (back || undelivered) await Promise.all([noticeSchema(db), inviteSchema(db), deliverySchema(db)]);
      // an archived order (worker/order-archive.ts) follows in the same write: handed over or delivered moves its end of
      // keeping later (never closer), moved back clears the dates
      await archiveSchema(db);
      const shipped = status === 'shipped' && !left(was?.status), delivered = status === 'delivered' && was?.status === 'shipped';
      await db.batch([
        // a delivered order keeps the time it was shipped (the TV and the « on its way » list read it)
        db.prepare(`UPDATE ${ORDERS} SET status = ?, updated_at = ?, shipped_at = CASE WHEN ? IN ('shipped', 'delivered') THEN COALESCE(shipped_at, ?) ELSE NULL END, done_by = ? WHERE id = ?`).bind(status, t, status, t, who.kind === 'staff' ? who.name : 'owner', move[1]),
        ...(back ? [db.prepare('UPDATE shipments SET handed_at = NULL, handed_by = NULL WHERE id = ?').bind(move[1]), withdrawStatement(db, move[1])] : []),
        ...(undelivered ? [withdrawInviteStatement(db, move[1])] : []),
        ...(shipped ? [shippedStatement(db, move[1], t)] : delivered ? [deliveredStatement(db, move[1], t)] : back ? [notShippedStatement(db, move[1])] : undelivered ? [notDeliveredStatement(db, move[1])] : []),
      ]);
      ctx.waitUntil(quietly(notify(penv, db, url.origin, who.kind === 'staff' ? who.id : '')));
      // a real order delivered: its one review invite (worker/review-invites.ts). Nothing is e-mailed at the tap: the invite
      // waits GRACE_HOURS, then goes with the daily run, so « delivered » undone withdraws it before anything went out
      if (status === 'delivered' && was?.status === 'shipped') await inviteForDelivery(env, move[1], url.origin).catch(e => { console.log('review invite failed', String((e as Error)?.message || e).slice(0, 120)); return null; });
      // a real order handed to the carrier: its one shipping e-mail (worker/ship-notice.ts), sent once the 2 hours of Undo
      // are over; Undo before that withdraws it, so nothing goes out for a parcel still in the workshop
      if (status === 'shipped') await noticeFor(db, move[1]).catch(e => console.log('ship notice not made', String((e as Error)?.message || e).slice(0, 120)));
      // with its tracking number already in, « Handed to the carrier » confirms the parcel left: the e-mail goes at once
      // (Owner, 27 Dec 2026; worker/ship-notice.ts shipNoticeNow does nothing without a number)
      if (status === 'shipped') ctx.waitUntil(shipNoticeNow(env as MailEnv, move[1]).then(() => undefined, e => console.log('ship notice not sent now', String((e as Error)?.message || e).slice(0, 120))));
      return json({ ok: true });
    }
    // alerts on this phone: the public key to subscribe with, subscribe, unsubscribe, a test alert
    if (path.startsWith('/api/staff/push')) {
      if (!who || who.kind !== 'staff') return json({ error: 'unauthorized' }, 401);
      if (path === '/api/staff/push' && m === 'GET') {
        const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${PUSH} WHERE staff_id = ?`, who.id);
        return json({ key: pushReady(penv) ? penv.VAPID_PUBLIC_KEY!.trim() : null, phones: n });
      }
      const endpoint = pushEndpoint((await body(req)).endpoint);
      if (!endpoint) return json({ error: 'bad subscription' }, 400);
      if (path === '/api/staff/push' && m === 'POST') {
        if (!pushReady(penv)) return json({ error: 'alerts are not set up' }, 503);
        await run(db, `INSERT INTO ${PUSH} (endpoint, staff_id, created_at, fails) VALUES (?, ?, ?, 0) ON CONFLICT(endpoint) DO UPDATE SET staff_id = excluded.staff_id, fails = 0`, endpoint, who.id, now());
        // a few phones per person at most: the oldest goes
        await run(db, `DELETE FROM ${PUSH} WHERE staff_id = ? AND endpoint NOT IN (SELECT endpoint FROM ${PUSH} WHERE staff_id = ? ORDER BY created_at DESC LIMIT ${MAX_PHONES})`, who.id, who.id);
        return json({ ok: true });
      }
      if (path === '/api/staff/push' && m === 'DELETE') { await run(db, `DELETE FROM ${PUSH} WHERE endpoint = ? AND staff_id = ?`, endpoint, who.id); return json({ ok: true }); }
      if (path === '/api/staff/push/test' && m === 'POST') {
        if (!pushReady(penv)) return json({ error: 'alerts are not set up' }, 503);
        const [sub] = await all<{ endpoint: string }>(db, `SELECT endpoint FROM ${PUSH} WHERE endpoint = ? AND staff_id = ?`, endpoint, who.id);
        if (!sub) return json({ error: 'unknown subscription' }, 404);
        await run(db, `UPDATE ${PUSH} SET note = 'test' WHERE endpoint = ?`, endpoint);
        const r = await sendPush(penv, endpoint, penv.VAPID_SUBJECT || url.origin);
        if (r === 'gone') { await run(db, `DELETE FROM ${PUSH} WHERE endpoint = ?`, endpoint); return json({ error: 'subscription expired' }, 410); }
        return r === 'ok' ? json({ ok: true }) : json({ error: 'push service refused' }, 502);
      }
    }
    // the back office, with the owner session (or the owner key for scripts) only
    if (path.startsWith('/api/admin/')) {
      if (!who || who.kind !== 'owner') return json({ error: 'unauthorized' }, 401);
      if (path === '/api/admin/screens' && m === 'GET') return json({ screens: await all(db, `SELECT id, name, created_at, last_seen, revoked_at, CASE WHEN link_enc IS NULL THEN 0 ELSE 1 END AS has_link FROM ${SCREENS} ORDER BY revoked_at IS NOT NULL, created_at DESC LIMIT 50`) });
      if (path === '/api/admin/screens' && m === 'POST') { const s = await newScreen(env, db, String((await body(req)).name || '')); return json({ id: s.id, link: s.link }); }
      if (path === '/api/admin/screens/pair' && m === 'POST') {
        const b = await body(req), code = String(b.code || '').replace(/\D/g, '');
        const [p] = code.length === 6 ? await all<{ id: string; token: string | null }>(db, `SELECT id, token FROM ${PAIRS} WHERE code = ? AND created_at > ? ORDER BY token IS NOT NULL, created_at DESC LIMIT 1`, code, ago(PAIR_MINUTES * 60e3)) : [];
        if (!p) return json({ error: 'unknown code' }, 404);
        // the same code again (a double click, before the TV took its link): already linked, never a second screen
        if (p.token) return json({ ok: true, again: true });
        const s = await newScreen(env, db, String(b.name || ''));
        const done = await run(db, `UPDATE ${PAIRS} SET token = ?, link = ? WHERE id = ? AND token IS NULL`, s.token, s.link, p.id) as { meta?: { changes?: number } };
        // two requests at the same moment: the first one links the TV, the other one's new screen is dropped
        if (!Number(done?.meta?.changes)) { await run(db, `DELETE FROM ${SCREENS} WHERE id = ?`, s.id); return json({ ok: true, again: true }); }
        return json({ ok: true, id: s.id });
      }
      if (path === '/api/admin/screens/test' && m === 'POST') {
        // a test order with a fictional address: a demonstration server only, never the real shop (worker/site-mode.ts)
        if (real || !demoSite(env)) return json({ error: 'test orders are disabled' }, 409);
        const byVariant = await variants(env, req.url), a = drawFor(byVariant, 300, true), b = drawFor(byVariant, 200, true);
        if (!a || !b) return json({ error: 'empty catalogue' }, 500);
        const o = workshopOrder({ method: 'relay', country: 'FR', city: 'Paris', postcode: '75011', first: 'Essai', last: 'L', lines: [a, b].map((x, i) => ({ v: x.v.id, q: x.p.unit === 'piece' ? 2 : (i ? 200 : 300), split: i === 1 })) }, byVariant);
        if (!o) return json({ error: 'no order' }, 500);
        await insert(db, { ...o, number: `TEST-${now().slice(11, 19).replace(/:/g, '')}` }, 'admin');
        ctx.waitUntil(quietly(notify(penv, db, url.origin)));
        return json({ ok: true });
      }
      const link = /^\/api\/admin\/screens\/([\w-]{10,60})\/link$/.exec(path);
      if (link && m === 'GET') {
        const [s] = await all<{ id: string; link_enc: string | null; revoked_at: string | null }>(db, `SELECT id, link_enc, revoked_at FROM ${SCREENS} WHERE id = ?`, link[1]);
        if (!s || s.revoked_at) return json({ error: 'unknown screen' }, 404);
        const code = await openLink(env, s.id, s.link_enc);
        return code ? json({ link: code }) : json({ error: 'this screen has no link to show' }, 410);
      }
      const screen = /^\/api\/admin\/screens\/([\w-]{10,60})$/.exec(path);
      // a revoked screen stops at its next refresh; its link can no longer be shown or used
      if (screen && m === 'DELETE') { await run(db, `UPDATE ${SCREENS} SET revoked_at = ?, link_hash = NULL, link_enc = NULL WHERE id = ? AND revoked_at IS NULL`, now(), screen[1]); return json({ ok: true }); }
      if (path === '/api/admin/staff' && m === 'GET') return json({ staff: await all(db, `SELECT s.id, s.name, s.role, s.created_at, s.last_login, s.revoked_at, (SELECT COUNT(*) FROM ${PUSH} p WHERE p.staff_id = s.id) AS phones FROM ${STAFF} s WHERE s.revoked_at IS NULL ORDER BY s.name`) });
      if (path === '/api/admin/staff' && m === 'POST') {
        const b = await body(req), name = clean(b.name, 40), role = (STAFF_ROLES as readonly string[]).includes(String(b.role)) ? String(b.role) : 'staff';
        if (!name) return json({ error: 'name required' }, 400);
        const id = crypto.randomUUID(), pin = await freshPin(env, db);
        await run(db, `INSERT INTO ${STAFF} (id, name, role, pin_hash, created_at) VALUES (?, ?, ?, ?, ?)`, id, name, role, await pinHash(env, pin), now());
        return json({ id, name, role, pin });
      }
      const st = /^\/api\/admin\/staff\/([\w-]{10,60})(\/pin)?$/.exec(path);
      // a new code or a removal signs every device of that person out and stops alerts on their phones at once
      if (st && st[2] && m === 'POST') {
        const pin = await freshPin(env, db);
        await run(db, `UPDATE ${STAFF} SET pin_hash = ? WHERE id = ? AND revoked_at IS NULL`, await pinHash(env, pin), st[1]);
        await db.batch([db.prepare(`DELETE FROM ${SESSIONS} WHERE staff_id = ?`).bind(st[1]), db.prepare(`DELETE FROM ${PUSH} WHERE staff_id = ?`).bind(st[1]), db.prepare('DELETE FROM team_push WHERE who = ?').bind(st[1])]);
        return json({ pin });
      }
      if (st && !st[2] && m === 'DELETE') {
        await db.batch([db.prepare(`UPDATE ${STAFF} SET revoked_at = ? WHERE id = ?`).bind(now(), st[1]), db.prepare(`DELETE FROM ${SESSIONS} WHERE staff_id = ?`).bind(st[1]), db.prepare(`DELETE FROM ${PUSH} WHERE staff_id = ?`).bind(st[1]), db.prepare('DELETE FROM team_push WHERE who = ?').bind(st[1])]);
        return json({ ok: true });
      }
    }
  } catch (e) {
    return json({ error: (e as Error).message === 'too large' ? 'too large' : 'bad request' }, 400);
  }
  return json({ error: 'not found' }, 404);
}

/** The owner (session or key) or a staff member signed in with their code; never a TV. For tools such as the admin Help. */
export async function signedIn(req: Request, env: Env): Promise<Exclude<Who, { kind: 'screen' }> | null> {
  const db = env.DB;
  if (!db) return null;
  await schema(db);
  const who = await whoIs(req, env, db);
  return who && who.kind !== 'screen' ? who : null;
}
