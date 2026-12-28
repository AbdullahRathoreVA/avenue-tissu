// Delivery and printing on the server (D1), in four parts.
// 1. Prices: the owner's delivery settings and price table (seeded once with La Poste's public prices). The shop reads
//    the public part to show each option's price; every order is priced again here, the browser's figure never counts.
// 2. Parcels: when the shop sends an order, its parcel (address, weight, delivery price, bill lines), its four papers
//    to print (cutting ticket, address label, box sticker, bill) and an alert are written in the same transaction as the
//    workshop order, never twice. The address sits only in `shipments`, read by the owner and by the workshop's print
//    station when it prints (never the TV, never the lists staff see), and is erased 90 days after the hand-over, or
//    90 days after the order if it never left (30 days for demonstration orders).
// 3. Printing: the print station page (any signed-in team member) lists the papers as they arrive and prints them with
//    the browser's print dialog, the PDF made in the browser from the data sent here; a local print agent (a paired
//    computer with a key shown once, only its hash kept) can instead lease each job for 2 minutes and print it silently.
// 4. Hand-over: staff scan each parcel when the carrier takes it (our order code, then optionally the carrier's label):
//    the parcel is marked handed over, the workshop order shipped (the TV and every screen follow), the tracking number
//    kept, and an alert goes to the team. A wrong scan can be undone for 2 hours (by the owner at any time). A real
//    order then gets one shipping e-mail with its tracking number once those 2 hours are over (worker/ship-notice.ts).
import { validCut } from '../core/cut.ts';
import { json, once, type Env, type Ctx, type D1, type D1Statement } from './chat.ts';
import { demoSite } from './site-mode.ts';
import { ownerAuthorized } from './owner.ts';
import { staffOrOwner, clean, markShipped, testOrder, workshopSchema, type WLine } from './workshop.ts';
import * as S from '../core/shipping.ts';
import { renderDocs, testPdf, paris, type Sender, type BillLine, type BillDoc, type AnyDoc, type DocKind } from '../core/documents.ts';
import { parseScan, cleanTracking } from '../core/parcel-codes.ts';
import { effective, salesAsOffers } from '../core/offers.ts';
import { parisDay, runningSales } from '../core/pricing.ts';
import { accountsSchema, notePostage, postageCostSql } from './accounts.ts';
import { clearanceOffers, shopSettings, xmasOffers } from './shop.ts';
import { lineTotal, vatOfGross } from '../core/money.ts';
import { parisTime } from '../core/dispatch.ts';
import { MARKETS, isExport } from '../config/markets.ts';
/** Said when a parcel leaving the EU is handed over (admin-fr.ts translates it). */
const CUSTOMS_WARNING = 'outside the EU: the CN23 customs declaration and the bill go with the parcel';
import { BRAND } from '../config/brand.ts';
import { PAYMENTS } from '../core/invoice-doc.ts';
import { meansFr } from '../core/order-archive.ts';
import { makeT, isLang } from '../core/i18n.ts';
import type { Collection, ProductPublic } from '../core/types.ts';
import { CARRIERS } from './carriers/index.ts';
import { noticeFor, noticeSchema, withdrawStatement, withNotices, shipNoticeNow } from './ship-notice.ts';
import type { MailEnv } from './mail.ts';
import { inviteSchema, withdrawInviteStatement } from './review-invites.ts';
import { archiveSchema, shippedStatement, notShippedStatement } from './order-archive.ts';
import fr from '../i18n/fr.ts';
import { sellerIdentity } from './seller-identity.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import { cleanExpeditions, expeditionsCsv, expeditionsGaps, splitName, type ExpeditionsParcel } from '../core/expeditions.ts';

const SHIP = 'shipments', JOBS = 'print_jobs', STATIONS = 'print_stations', PAIRS = 'print_pairs', TRIES = 'print_tries', CONF = 'delivery_config', PRICES = 'delivery_prices', EVENTS = 'delivery_events', ORDERS = 'workshop_orders';
export const LEASE_MS = 120_000, MAX_ATTEMPTS = 6, RETRY_MS = 60_000, PAIR_MINUTES = 10, UNDO_MS = 2 * 3600e3;
export const KINDS = ['ticket', 'label', 'box', 'bill'] as const;
/** The printer each paper goes to with a print agent: the 10 × 15 label printer, or the office printer (A4). */
const ROLE: Record<string, 'label' | 'office'> = { ticket: 'label', label: 'label', box: 'label', bill: 'office' };
const FILE: Record<string, string> = { ticket: 'fiche-de-coupe', label: 'etiquette-adresse', box: 'etiquette-colis', bill: 'facture', 'test-label': 'test-etiquette', 'test-office': 'test-bureau' };
const t = makeT(fr as Record<string, string>, fr as Record<string, string>);
const D = fr as Record<string, string>;

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const later = (ms: number) => new Date(Date.now() + ms).toISOString();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const digits = (n: number) => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** n).padStart(n, '0');
const bearer = (req: Request) => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: T[] }).results;
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const st = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v);
const body = async (req: Request) => { const raw = await req.text(); if (raw.length > 16000) throw new Error('too large'); const v = JSON.parse(raw || '{}'); return (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; };
const sql = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const active = () => MARKETS.filter(m => m.active).map(m => m.country);
const countryName = (c: string) => MARKETS.find(m => m.country === c)?.name.fr || c;
const ipKey = async (req: Request, env: Env) => (await sha(`${req.headers.get('cf-connecting-ip') || ''}|${now().slice(0, 10)}|${env.ADMIN_TOKEN || 'linore'}|print`)).slice(0, 16);
const ID = /^[\w-]{10,60}$/, JOB = /^([\w-]{10,60}):(ticket|label|box|bill)$/;

// ---------- schema, seeded once with La Poste's public prices ----------
// Only a finished setup is shared between requests (see once() in chat.ts). A database already at SCHEMA_V answers one
// query instead of about 30 (the database sits far from the shop's visitors: each query crosses continents).
const SCHEMA_V = '2026-12-22';
export const schema = once(async (db: D1) => {
    await workshopSchema(db);
    try { if ((await all<{ value: string }>(db, `SELECT value FROM ${CONF} WHERE key = 'schema_v'`))[0]?.value === SCHEMA_V) return; } catch { /* first run: no table yet */ }
    await db.exec(`CREATE TABLE IF NOT EXISTS ${CONF} (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${PRICES} (id TEXT PRIMARY KEY, service TEXT NOT NULL, zone TEXT NOT NULL, max_grams INTEGER NOT NULL, price_minor INTEGER NOT NULL, valid_from TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${SHIP} (id TEXT PRIMARY KEY, number TEXT NOT NULL, created_at TEXT NOT NULL, service TEXT NOT NULL, country TEXT NOT NULL, postcode TEXT, city TEXT, grams INTEGER NOT NULL, grams_estimated INTEGER NOT NULL DEFAULT 1, ship_minor INTEGER NOT NULL, free INTEGER NOT NULL DEFAULT 0, name TEXT, line1 TEXT, line2 TEXT, phone TEXT, relay TEXT, bill TEXT NOT NULL, carrier TEXT NOT NULL DEFAULT 'manual', tracking TEXT, handed_at TEXT, handed_by TEXT, erased_at TEXT, demo INTEGER NOT NULL DEFAULT 1, note TEXT)`);
    // added 2 Dec 2026 for the Expéditions Pro import file (the carrier needs the names apart and an e-mail for its
    // delivery notices; erased with the address): columns added to a table made before them
    const have = (await all<{ name: string }>(db, `PRAGMA table_info(${SHIP})`)).map(c => c.name);
    // and (11 Dec 2026) the buyer's language, for the one review invite after delivery (worker/review-invites.ts)
    for (const c of ['first_name', 'last_name', 'email', 'exported_at', 'lang']) if (!have.includes(c)) await db.exec(`ALTER TABLE ${SHIP} ADD COLUMN ${c} TEXT`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${SHIP}_number ON ${SHIP} (number)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${SHIP}_tracking ON ${SHIP} (tracking)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${SHIP}_handed ON ${SHIP} (handed_at)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${SHIP}_created ON ${SHIP} (created_at)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${JOBS} (id TEXT PRIMARY KEY, shipment_id TEXT, kind TEXT NOT NULL, role TEXT NOT NULL, station_id TEXT, state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lease TEXT, lease_until TEXT, leased_by TEXT, not_before TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, done_at TEXT, printed INTEGER NOT NULL DEFAULT 0, error TEXT, by TEXT, meta TEXT)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${JOBS}_queue ON ${JOBS} (state, created_at)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS ${JOBS}_shipment ON ${JOBS} (shipment_id)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${STATIONS} (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, last_seen TEXT, revoked_at TEXT, printers TEXT, label_printer TEXT, office_printer TEXT, info TEXT)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${PAIRS} (id TEXT PRIMARY KEY, code TEXT NOT NULL, poll_hash TEXT NOT NULL, created_at TEXT NOT NULL, token TEXT, ip TEXT)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${TRIES} (ip TEXT NOT NULL, at TEXT NOT NULL)`);
    await db.exec(`CREATE TABLE IF NOT EXISTS ${EVENTS} (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, number TEXT, by TEXT, detail TEXT)`);
    if (!(await all(db, `SELECT 1 AS x FROM ${CONF} WHERE key = 'seeded'`)).length) await seed(db);
    if (!(await all(db, `SELECT 1 AS x FROM ${CONF} WHERE key = 'seeded_pro'`)).length) await seedPro(db);
    if (!(await all(db, `SELECT 1 AS x FROM ${CONF} WHERE key = 'seeded_intl'`)).length) await seedIntl(db);
    await run(db, `INSERT OR REPLACE INTO ${CONF} (key, value, updated_at) VALUES ('schema_v', ?, ?)`, SCHEMA_V, now());
});
/** La Poste's public rows (one statement: D1 allows 100 bound values, so the constants are written inline). */
async function seed(db: D1) {
  const t0 = now(), rows = S.SEED_PRICES.map(r => `(${[r.id, r.service, r.zone, r.maxGrams, r.priceMinor, r.validFrom, r.note || '', t0].map(sql).join(', ')})`).join(', ');
  await db.batch([st(db, `INSERT OR IGNORE INTO ${PRICES} (id, service, zone, max_grams, price_minor, valid_from, note, created_at) VALUES ${rows}`), st(db, `INSERT OR IGNORE INTO ${CONF} (key, value, updated_at) VALUES ('seeded', '1', ?)`, t0)]);
}

/** La Poste's public Colissimo International rows for zones B and C (22 Dec 2026: delivery outside the EU), once; rows
 * the owner has entered since are never overwritten (INSERT OR IGNORE on the seed's own ids). */
async function seedIntl(db: D1) {
  const t0 = now(), rows = S.INTL_PRICES().map(r => `(${[r.id, r.service, r.zone, r.maxGrams, r.priceMinor, r.validFrom, r.note || '', t0].map(sql).join(', ')})`).join(', ');
  await db.batch([st(db, `INSERT OR IGNORE INTO ${PRICES} (id, service, zone, max_grams, price_minor, valid_from, note, created_at) VALUES ${rows}`), st(db, `INSERT OR IGNORE INTO ${CONF} (key, value, updated_at) VALUES ('seeded_intl', '1', ?)`, t0)]);
}

/** The shop's own carrier grid (Expéditions Pro, 2 Dec 2026), once: rows for France valid from that day, and the
 * bag-or-box packaging when the owner has not set one. Later edits by the owner are never overwritten. */
async function seedPro(db: D1) {
  const t0 = now(), rows = S.EXPEDITIONS_PRO_PRICES.map(r => `(${[r.id, r.service, r.zone, r.maxGrams, r.priceMinor, r.validFrom, r.note || '', t0].map(sql).join(', ')})`).join(', ');
  const [stored] = await all<{ value: string }>(db, `SELECT value FROM ${CONF} WHERE key = 'settings'`);
  let settings: Record<string, unknown> = {};
  try { settings = stored ? JSON.parse(stored.value) : {}; } catch { settings = {}; }
  const stmts = [st(db, `INSERT OR IGNORE INTO ${PRICES} (id, service, zone, max_grams, price_minor, valid_from, note, created_at) VALUES ${rows}`), st(db, `INSERT OR IGNORE INTO ${CONF} (key, value, updated_at) VALUES ('seeded_pro', '1', ?)`, t0)];
  if (!settings.packaging) stmts.push(st(db, `INSERT INTO ${CONF} (key, value, updated_at) VALUES ('settings', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, JSON.stringify({ ...S.cleanSettings(stored ? settings : undefined, active()), packaging: S.PRO_PACKAGING }), t0));
  await db.batch(stmts);
}

// ---------- configuration ----------
export interface Printing { printDemo: boolean }
const SENDER_MAX: Record<keyof Sender, number> = { name: 80, line1: 120, line2: 120, postcode: 12, city: 60, country: 40, phone: 30, email: 120, legal: 240 };
export function cleanSender(v: unknown): Sender {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(SENDER_MAX).map(([k, max]) => [k, clean(o[k], max)])) as unknown as Sender;
}
async function config(db: D1) {
  const rows = await all<{ key: string; value: string }>(db, `SELECT key, value FROM ${CONF} WHERE key IN ('settings', 'sender', 'printing', 'expeditions', 'confirmed')`);
  const get = (k: string) => { try { return JSON.parse(rows.find(r => r.key === k)?.value || 'null'); } catch { return null; } };
  const p = get('printing') as Printing | null;
  return { settings: S.cleanSettings(get('settings') ?? undefined, active()), sender: cleanSender(get('sender')), printing: { printDemo: p?.printDemo === true } as Printing, expeditions: cleanExpeditions(get('expeditions')), confirmed: (get('confirmed') as { on?: boolean } | null)?.on === true, confirmedAt: String((get('confirmed') as { at?: string } | null)?.at || '') };
}
const prices = async (db: D1): Promise<S.PriceRow[]> => (await all<{ id: string; service: S.Service; zone: string; max_grams: number; price_minor: number; valid_from: string; note: string | null }>(db,
  `SELECT id, service, zone, max_grams, price_minor, valid_from, note FROM ${PRICES} ORDER BY service, zone, valid_from, max_grams`))
  .map(r => ({ id: r.id, service: r.service, zone: r.zone, maxGrams: r.max_grams, priceMinor: r.price_minor, validFrom: r.valid_from, ...(r.note ? { note: r.note } : {}) }));
/** What /api/delivery/config serves the product page, for the advisor (worker/chat.ts, fix round 1): one table for both. */
export async function publicDelivery(env: Env): Promise<{ settings: S.DeliverySettings; prices: S.PriceRow[]; confirmed: boolean } | null> {
  const db = env.DB;
  if (!db) return null;
  await schema(db);
  const [cfg, rows] = await Promise.all([config(db), prices(db)]);
  return { settings: cfg.settings, prices: rows, confirmed: cfg.confirmed };
}
const saveConf = (db: D1, key: string, value: unknown) => run(db, `INSERT INTO ${CONF} (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, JSON.stringify(value), now());

// ---------- the published offers, to price each line on the day ----------
let offersCache: { at: number; list: Collection[] } | null = null;
async function offers(env: Env, base: string): Promise<Collection[]> {
  if (offersCache && Date.now() - offersCache.at < 600_000) return offersCache.list;
  let list: Collection[] = [];
  try { const r = await env.ASSETS.fetch(new URL('/data/offers.json', base)); if (r.ok) list = await r.json() as Collection[]; } catch { /* no offer file: full prices */ }
  offersCache = { at: Date.now(), list: Array.isArray(list) ? list.filter(c => !c.real) : [] };
  return offersCache.list;
}
/** The offers that price an order: the baked ones (samples) and the owner's sales stored on the server, by the server's
 * clock (a sale saved after the last deployment counts at once; one that ended stops at once). */
export async function orderOffers(env: Env, base: string, day: string): Promise<Collection[]> {
  const [list, s] = await Promise.all([offers(env, base), shopSettings(env)]);
  // the Christmas price too (core/xmas.ts): an order is charged the price of its day by the server's clock
  // and the Déstockage (core/clearance.ts), which wins over both for the fabrics in it
  return [...list, ...await clearanceOffers(env, s), ...salesAsOffers(runningSales(s.sales, day)), ...await xmasOffers(env, s)];
}

// ---------- alerts for the team (a new order's papers, printed, handed over, a failed print) ----------
const event = (db: D1, kind: string, number: string, by: string, detail = '', at = now()) =>
  st(db, `INSERT INTO ${EVENTS} (at, kind, number, by, detail) VALUES (?, ?, ?, ?, ?)`, at, kind, clean(number, 40), clean(by, 60), clean(detail, 200));

// ---------- pricing an order (exported for the tests) ----------
type PubP = Pick<ProductPublic, 'id' | 'material' | 'priceMinor' | 'compareAtMinor' | 'offer' | 'collections' | 'core' | 'unit' | 'widthCm' | 'gsm'> & { name: Record<string, string>; variants: { id: string; colour: string; sku?: string; colourName?: Record<string, string> }[] };
type PubV = { id: string; colour: string; sku?: string; colourName?: Record<string, string>; priceMinor?: number };
export interface PricedParcel { lines: BillLine[]; subtotalMinor: number; fullPriceMinor: number; grams: number; estimated: boolean; quote: S.DeliveryOption | null }
/** Today's price of each line (offers applied), what counts towards free delivery under the owner's rule, the weight
 * and the delivery price. */
export function priceParcel(items: { p: PubP; v: PubV; qty: number }[], service: string, dest: { country: string; postcode: string }, day: string, cols: Collection[], settings: S.DeliverySettings, rows: S.PriceRow[]): PricedParcel {
  const lines: BillLine[] = [];
  const basket: S.BasketLine[] = [];
  for (const { p, v, qty } of items) {
    const e = effective({ ...p, compareAtMinor: p.compareAtMinor, offer: p.offer } as ProductPublic, cols, day);
    // the price of the line's own colour (a colourway priced apart, or in Déstockage alone), as the shop's basket shows it
    const ev = e.variants?.find(x => x.id === v.id), price = ev?.priceMinor ?? e.priceMinor;
    // a line in Déstockage is reduced: like a sale line, it does not count towards the full-price free-delivery rule
    const dst = !!e.clearance && (!e.clearance.colours || e.clearance.colours.includes(v.id));
    const unit = p.unit === 'piece' ? 'piece' : 'm', totalMinor = lineTotal(price, unit, qty), sale = S.onSale(e) || dst;
    // the item number of the colour goes on the bill line (the customer can reorder the same colour with it)
    const detail = [v.colourName?.fr || D[`cn.${v.colour}`] || v.colour, v.sku && /^[A-Z0-9][A-Z0-9-]{2,29}$/.test(v.sku) ? v.sku : ''].filter(Boolean).join(' · ');
    lines.push({ name: p.name.fr || p.id, detail, unit, qty, unitPriceMinor: price, totalMinor, onSale: sale });
    basket.push({ unit, qty, gsm: p.gsm, widthCm: p.widthCm, weightGm: (p as { weightGm?: number }).weightGm, totalMinor, onSale: sale });
  }
  // the same sum as the shop's checkout (core/shipping.ts basketDelivery), with the table and rule stored here
  const d = S.basketDelivery(basket, dest, day, { settings, prices: rows });
  const subtotalMinor = lines.reduce((a, l) => a + l.totalMinor, 0);
  return { lines, subtotalMinor, fullPriceMinor: d.fullPriceMinor, grams: d.grams, estimated: d.estimated, quote: d.options.find(o => o.service === service) || null };
}

type In = Record<string, unknown> & { lines?: { v?: unknown; q?: unknown }[] };
type WOrder = { number: string; method: string; country: string; city: string; postcode: string; lines: WLine[] };
/** An order's price as the parcel keeps it, worked out here from the published catalogue, the day's offers and the owners'
 * delivery table (never the browser's figure). worker/stripe.ts charges exactly this and stores it until the payment. */
export interface ShipPrice { bill: Record<string, unknown> & { totalMinor: number; shippingMinor: number; subtotalMinor: number; lines: BillLine[] }; grams: number; estimated: boolean; free: boolean; quoted: boolean; note: string | null; items: number }
/** The price of an order arriving from the shop; null without an address (a shop page from before this update, or the
 * TV's test order). */
export async function priceShipment(env: Env, db: D1, base: string, raw: In, o: WOrder, byVariant: Map<string, { p: unknown; v: unknown }>, at: string): Promise<ShipPrice | null> {
  const name = clean(raw.name, 80), line1 = clean(raw.address, 120), postcode = clean(raw.postcode, 12), city = clean(raw.city, 60);
  if (!name || !line1 || !postcode || !city) return null;
  await schema(db);
  const day = parisDay(new Date(at));
  const [cfg, rows, cols] = await Promise.all([config(db), prices(db), orderOffers(env, base, day)]);
  const items: { p: PubP; v: PubV; qty: number }[] = [];
  for (const l of Array.isArray(raw.lines) ? raw.lines.slice(0, 30) : []) {
    const hit = byVariant.get(clean(l?.v, 80)) as { p: PubP; v: PubV } | undefined, q = Math.round(Number(l?.q));
    if (hit && (hit.p.unit === 'piece' ? q >= 1 && q <= 999 : validCut(q))) items.push({ ...hit, qty: q });
  }
  const priced = priceParcel(items, o.method, { country: o.country, postcode }, day, cols, cfg.settings, rows);
  const client = { shippingMinor: Math.round(Number(raw.shipMinor)), totalMinor: Math.round(Number(raw.totalMinor)) };
  // no row in the table for this service and destination (the owner removed it during the visit): the bill keeps the
  // price the customer was shown, when it is plausible, and the parcel is flagged; never a silent 0 €
  const fallback = Number.isInteger(client.shippingMinor) && client.shippingMinor >= 0 && client.shippingMinor <= 100_000 ? client.shippingMinor : 0;
  const ship = priced.quote ? priced.quote.priceMinor : fallback, vatBp = MARKETS.find(m => m.country === o.country)?.vatBp ?? 2000;
  const total = priced.subtotalMinor + ship, vat = vatOfGross(priced.subtotalMinor, vatBp) + vatOfGross(ship, vatBp);
  const bill = { lines: priced.lines, subtotalMinor: priced.subtotalMinor, fullPriceMinor: priced.fullPriceMinor, shippingMinor: ship, shippingRegularMinor: priced.quote?.regularMinor ?? null, free: !!priced.quote?.free, vatBp, vatMinor: vat, totalMinor: total,
    ...(Number.isFinite(client.shippingMinor) && Number.isFinite(client.totalMinor) ? { client } : {}) };
  const note = !priced.quote ? 'no delivery price for this parcel in the table: check the price before shipping' : Number.isFinite(client.totalMinor) && client.totalMinor !== total ? 'the shop showed another total: the server price is on the bill' : null;
  return { bill, grams: priced.grams, estimated: priced.estimated, free: !!priced.quote?.free, quoted: !!priced.quote, note, items: items.length };
}
/** The parcel and its four papers as statements (INSERT OR IGNORE: the same id again changes nothing). demo = 0 only for
 * an order paid for real; a demonstration order goes to a print agent only when the owner allows it (a visitor's test must
 * not use the shop's labels by itself), and the print station page shows every order, marked "demo". */
export function shipmentRows(db: D1, raw: In, o: WOrder, id: string, number: string, at: string, sp: ShipPrice, demo: 0 | 1, held: boolean, note: string | null = sp.note): D1Statement[] {
  const name = clean(raw.name, 80), line1 = clean(raw.address, 120), postcode = clean(raw.postcode, 12), city = clean(raw.city, 60);
  const relay = o.method === 'relay' ? clean(raw.relay, 160) : '';
  // the carrier's file wants the names apart and an e-mail for its delivery notices (older shop pages send neither)
  const first = clean(raw.nameFirst, 60) || null, last = clean(raw.nameLast, 60) || null, mail = clean(raw.email, 120);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail) ? mail : null;
  const state = held ? 'held' : 'queued', base0 = Date.parse(at);
  return [
    st(db, `INSERT OR IGNORE INTO ${SHIP} (id, number, created_at, service, country, postcode, city, grams, grams_estimated, ship_minor, free, name, line1, line2, phone, relay, bill, carrier, demo, note, first_name, last_name, email, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?)`,
      id, number, at, o.method, o.country, postcode, city, sp.grams, sp.estimated ? 1 : 0, sp.bill.shippingMinor, sp.free ? 1 : 0, name, line1, clean(raw.address2, 120) || null, clean(raw.phone, 30) || null, relay || null, JSON.stringify(sp.bill), demo, note, first, last, email, isLang(String(raw.lang)) ? String(raw.lang) : 'fr'),
    // paper order: the cutting ticket first (cutting starts), then the address label and the box sticker, then the bill
    ...KINDS.map((k, i) => st(db, `INSERT OR IGNORE INTO ${JOBS} (id, shipment_id, kind, role, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      `${id}:${k}`, id, k, ROLE[k], state, new Date(base0 + i).toISOString(), at)),
  ];
}
/** Whether the owner lets a print agent print demonstration orders by itself. */
export const printDemo = async (db: D1) => { await schema(db); return (await config(db)).printing.printDemo; };
/** The team's alert for a new order, as a statement; worker/stripe.ts adds a condition so that a second payment notice
 * for the same order never alerts twice. */
export const orderEvent = (db: D1, number: string, place: string, at: string) => event(db, 'order', number, '', place, at);
export const EVENTS_TABLE = EVENTS, SHIPMENTS_TABLE = SHIP;
/** The parcel, its four papers and the team's alert for a demonstration order arriving from the shop, as statements for
 * the order's own batch. None without an address. */
export async function shipmentStatements(env: Env, db: D1, base: string, raw: In, o: WOrder, byVariant: Map<string, { p: unknown; v: unknown }>, id: string, number: string, at: string): Promise<D1Statement[]> {
  const sp = await priceShipment(env, db, base, raw, o, byVariant, at);
  if (!sp) return [];
  return [...shipmentRows(db, raw, o, id, number, at, sp, 1, !(await config(db)).printing.printDemo), orderEvent(db, number, o.city || o.country, at)];
}

/** Everything personal a parcel holds, cleared together. */
const ERASE = 'name = NULL, line1 = NULL, line2 = NULL, phone = NULL, relay = NULL, first_name = NULL, last_name = NULL, email = NULL';
/** Erase addresses that are no longer needed, and old rows. Runs now and then with ordinary requests. */
export function deliveryPurge(db: D1, chance = 0.05) {
  if (Math.random() >= chance) return Promise.resolve(null);
  const t0 = now();
  return schema(db).then(() => db.batch([
    st(db, `UPDATE ${SHIP} SET ${ERASE}, erased_at = ? WHERE erased_at IS NULL AND ((handed_at IS NOT NULL AND handed_at < ?) OR (handed_at IS NULL AND created_at < ?) OR (demo = 1 AND created_at < ?))`, t0, ago(90 * 864e5), ago(90 * 864e5), ago(30 * 864e5)),
    st(db, `DELETE FROM ${JOBS} WHERE created_at < ? AND state != 'printing'`, ago(30 * 864e5)),
    st(db, `DELETE FROM ${SHIP} WHERE (demo = 1 AND created_at < ?) OR created_at < ?`, ago(45 * 864e5), ago(400 * 864e5)),
    st(db, `DELETE FROM ${PAIRS} WHERE created_at < ?`, ago(864e5)),
    st(db, `DELETE FROM ${TRIES} WHERE at < ?`, ago(864e5)),
    st(db, `DELETE FROM ${EVENTS} WHERE at < ?`, ago(14 * 864e5)),
  ])).catch(() => null);
}

// ---------- the documents' data (the browser or the server turns it into a PDF) ----------
type ShipRow = { id: string; number: string; created_at: string; service: string; country: string; postcode: string; city: string; grams: number; grams_estimated: number; ship_minor: number; free: number; name: string | null; line1: string | null; line2: string | null; phone: string | null; relay: string | null; bill: string; carrier: string; tracking: string | null; handed_at: string | null; handed_by: string | null; erased_at: string | null; demo: number; note: string | null; first_name?: string | null; last_name?: string | null; email?: string | null; exported_at?: string | null };
type WRow = { id: string; number: string; created_at: string; ship_by: string; method: string; who: string; city: string; postcode: string; country: string; lines: string; demo: number };
export type DocOut = { id: string; kind: DocKind; job?: string; number: string; file: string; doc: AnyDoc } | { id: string; kind: string; job?: string; number?: string; error: string };
/** Each asked paper's data, from at most two queries for the parcels and their workshop orders (and, for a bill, one for
 * how its order was paid). */
async function docsFor(db: D1, asks: { id: string; kind: DocKind; job?: string }[]): Promise<DocOut[]> {
  const ids = [...new Set(asks.map(a => a.id))];
  if (!ids.length) return [];
  const [ships, works, cfg, paid] = await Promise.all([
    all<ShipRow>(db, `SELECT * FROM ${SHIP} WHERE id IN (${marks(ids.length)})`, ...ids),
    all<WRow>(db, `SELECT id, number, created_at, ship_by, method, who, city, postcode, country, lines, demo FROM ${ORDERS} WHERE id IN (${marks(ids.length)})`, ...ids),
    config(db),
    // what the buyer paid with (worker/stripe.ts: the payment's id is the parcel's); nothing for an order made without Stripe
    asks.some(a => a.kind === 'bill') ? all<{ id: string; method: string | null; paid_at: string | null; note: string | null }>(db, `SELECT id, method, paid_at, note FROM payments WHERE id IN (${marks(ids.length)})`, ...ids).catch(() => []) : [],
  ]);
  return asks.map(a => {
    const s = ships.find(x => x.id === a.id), w = works.find(x => x.id === a.id);
    if (!s) return { ...a, error: 'parcel not found' };
    const file = `${s.number}-${FILE[a.kind]}.pdf`, base = { id: a.id, kind: a.kind, ...(a.job ? { job: a.job } : {}), number: s.number, file };
    const wl = w ? JSON.parse(w.lines) as WLine[] : null;
    if (a.kind === 'ticket') {
      if (!w || !wl) return { ...base, error: 'the workshop order is no longer kept (30 days)' };
      const lines = wl.map(x => ({ name: x.name.fr, colour: x.colour.fr, hex: x.hex, hex2: x.hex2, sku: x.sku, design: x.design, colourNo: x.colourNo, material: x.material, unit: x.unit, qty: x.qty, split: x.split, widthCm: x.widthCm, direction: x.direction, rolls: x.rolls }));
      return { ...base, doc: { kind: 'ticket', data: { brand: BRAND.name, number: w.number, createdAt: w.created_at, shipBy: w.ship_by, service: s.service, who: w.who, postcode: w.postcode, city: w.city, country: w.country, lines, demo: !!w.demo } } };
    }
    const b = JSON.parse(s.bill) as Omit<BillDoc, 'brand' | 'number' | 'createdAt' | 'seller' | 'buyer' | 'service' | 'demo' | 'discountMinor'> & { free?: boolean };
    if (a.kind === 'box') {
      const items = wl ? wl.map(x => ({ sku: x.sku, name: x.name.fr, colour: x.colour.fr, unit: x.unit, qty: x.qty })) : b.lines.map(l => ({ name: l.name, colour: l.detail, unit: l.unit, qty: l.qty }));
      return { ...base, doc: { kind: 'box', data: { brand: BRAND.name, tagline: BRAND.tagline.fr, number: s.number, createdAt: s.created_at, service: s.service, grams: s.grams, items, demo: !!s.demo } } };
    }
    if (s.erased_at || !s.name || !s.line1) return { ...base, error: 'the address was erased' };
    const to = { name: s.name, line1: s.line1, line2: s.line2 || undefined, postcode: s.postcode, city: s.city, country: s.country, countryName: countryName(s.country), phone: s.phone || undefined, relay: s.relay || undefined };
    if (a.kind === 'label') return { ...base, doc: { kind: 'label', data: { brand: BRAND.name, number: s.number, service: s.service, createdAt: s.created_at, grams: s.grams, estimated: !!s.grams_estimated, sender: cfg.sender, to, demo: !!s.demo } } };
    const identity = sellerIdentity();
    return { ...base, doc: { kind: 'bill', data: { brand: BRAND.name, number: s.number, createdAt: s.created_at, seller: cfg.sender, sellerEmail: BRAND.email, ...(identity ? { identity } : {}), buyer: to, service: s.service, lines: b.lines, subtotalMinor: b.subtotalMinor, discountMinor: 0, shippingMinor: b.shippingMinor, shippingFree: !!b.free, vatBp: b.vatBp, vatMinor: b.vatMinor, totalMinor: b.totalMinor, demo: !!s.demo, payMethod: paid.find(x => x.id === a.id)?.method || null, ...acquittal(paid.find(x => x.id === a.id)) } } };
  });
}
/** The « Facture acquittée » stamp's day and, for an order request settled outside the site, its means: the owner's
 * « Paiement reçu » writes it on the payment's note as « (virement) » (worker/stripe.ts adminAct). */
function acquittal(r?: { paid_at: string | null; note: string | null }): { paidAt?: string; paidMeans?: string } {
  if (!r) return {};
  const means = PAYMENTS.find(m => m && meansFr(m) && (r.note || '').includes(`(${meansFr(m)})`));
  return { ...(r.paid_at ? { paidAt: r.paid_at } : {}), ...(means ? { paidMeans: meansFr(means) } : {}) };
}
/** At most this many parcels per import file: D1 takes 100 bound values in one query (the next file has the rest). */
const EXPORT_MAX = 90;
/** One parcel as the Expéditions Pro file needs it: the goods' value and their total length come from its bill. */
function expeditionsParcel(s: ShipRow): ExpeditionsParcel {
  const b = (() => { try { return JSON.parse(s.bill) as { lines?: BillLine[]; subtotalMinor?: number }; } catch { return {}; } })();
  const cm = (b.lines || []).filter(l => l.unit === 'm').reduce((a, l) => a + l.qty, 0);
  const split = s.first_name && s.last_name ? { first: s.first_name, last: s.last_name } : splitName(s.name || '');
  return {
    first: split.first, last: split.last, line1: s.line1 || '', line2: s.line2 || '', postcode: s.postcode, city: s.city, country: s.country,
    info: s.relay ? `Point relais : ${s.relay}` : '', phone: s.phone || '', email: s.email || '',
    description: `${s.demo ? 'TEST STRIPE - ' : ''}Tissu d’habillement au mètre${cm ? `, ${(cm / 100).toFixed(2).replace('.', ',')} m` : ''}`,
    grams: s.grams, valueMinor: b.subtotalMinor || 0, reference: s.number,
  };
}
const pdfResponse = (pdf: string, file: string) => {
  const b = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) b[i] = pdf.charCodeAt(i);
  return new Response(b, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${file}"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
};
/** The bill (« Facture ») of one parcel, exactly as the back office opens it (GET /api/admin/shipments/<id>/bill.pdf): the
 * same bytes, as a binary string. The order e-mails attach it (worker/order-mail.ts). */
export async function parcelBillPdf(db: D1, id: string): Promise<{ file: string; pdf: string } | { error: string }> {
  await schema(db);
  return serverPdf(db, [{ id, kind: 'bill' }]);
}
/** The paper's labels in the buyer's language (the shipping e-mail's attachment, worker/ship-notice.ts): the same bill
 * with its words from that language's dictionary. The legal small print and « Facture acquittée » stay in French, the
 * binding text; Arabic gets the French paper, since the PDF's standard fonts cannot draw Arabic script (core/pdf.ts). */
const BILL_DICTS: Record<string, Record<string, string>> = { en, es, de, it } as unknown as Record<string, Record<string, string>>;
export async function parcelBillPdfIn(db: D1, id: string, lang: string): Promise<{ file: string; pdf: string; lang: string } | { error: string }> {
  await schema(db);
  const d = BILL_DICTS[lang], r = await serverPdf(db, [{ id, kind: 'bill' }], '10x15', 1, d ? makeT(d, fr as Record<string, string>) : t);
  return 'error' in r ? r : { ...r, lang: d ? lang : 'fr' };
}
/** One server-made PDF of some papers (a print agent, a link opened in a new tab); a few at a time, for the CPU. */
async function serverPdf(db: D1, asks: { id: string; kind: DocKind }[], boxFormat = '10x15', start = 1, tr = t) {
  const out = await docsFor(db, asks.slice(0, 8)), ok = out.filter((d): d is Extract<DocOut, { doc: AnyDoc }> => 'doc' in d);
  if (!ok.length) { const bad = out.find((d): d is Extract<DocOut, { error: string }> => 'error' in d); return { error: bad ? bad.error : 'nothing to print' }; }
  return { file: ok.length === 1 ? ok[0].file : `${ok[0].number}-documents.pdf`, pdf: renderDocs(ok.map(d => d.doc), { t: tr, boxFormat, start, title: `${BRAND.name} ${ok.map(d => d.number).filter((x, i, a) => a.indexOf(x) === i).join(', ')}` }) };
}

// ---------- print stations (the local print agent) ----------
type Station = { id: string; name: string; label_printer: string | null; office_printer: string | null; last_seen: string | null };
async function stationOf(req: Request, db: D1): Promise<Station | null> {
  const tok = bearer(req);
  if (tok.length < 30) return null;
  const s = (await all<Station>(db, `SELECT id, name, label_printer, office_printer, last_seen FROM ${STATIONS} WHERE token_hash = ? AND revoked_at IS NULL`, await sha(tok)))[0];
  if (s && (!s.last_seen || Date.now() - Date.parse(s.last_seen) > 60_000)) await run(db, `UPDATE ${STATIONS} SET last_seen = ? WHERE id = ?`, now(), s.id);
  return s || null;
}
async function newStation(db: D1, name: string) {
  const id = crypto.randomUUID(), token = secret();
  await run(db, `INSERT INTO ${STATIONS} (id, name, token_hash, created_at) VALUES (?, ?, ?, ?)`, id, clean(name, 40) || 'Poste d’impression', await sha(token), now());
  return { id, token };
}
type Job = { id: string; shipment_id: string | null; kind: string; role: string; attempts: number; meta: string | null };
const WAITING = `(state = 'queued' OR (state = 'printing' AND lease_until < ?)) AND (not_before IS NULL OR not_before <= ?) AND (station_id IS NULL OR station_id = ?)`;
/** The next job for this station, with its PDF, leased for 2 minutes; null when there is nothing to print. */
async function nextJob(db: D1, s: Station) {
  const t0 = now();
  // a job that never came back after its last try is shown as failed in the back office
  const lost = await all<{ number: string | null; kind: string }>(db, `UPDATE ${JOBS} SET state = 'failed', error = 'no answer from the print station', updated_at = ? WHERE state = 'printing' AND lease_until < ? AND attempts >= ? RETURNING (SELECT number FROM ${SHIP} WHERE id = shipment_id) AS number, kind`, t0, t0, MAX_ATTEMPTS);
  if (lost.length) await db.batch(lost.slice(0, 5).map(l => event(db, 'failed', l.number || '', s.name, `${l.kind}: no answer from the print station`)));
  for (let i = 0; i < 3; i++) {
    const job = (await all<Job>(db, `SELECT id, shipment_id, kind, role, attempts, meta FROM ${JOBS} WHERE ${WAITING} ORDER BY created_at, id LIMIT 1`, t0, t0, s.id))[0];
    if (!job) return null;
    let doc: { pdf: string; file: string } | { error: string };
    try {
      if (job.kind.startsWith('test-')) {
        const meta = JSON.parse(job.meta || '{}') as { station?: string };
        doc = { file: `${FILE[job.kind]}.pdf`, pdf: testPdf(job.role === 'office' ? 'office' : 'label', meta.station || s.name, (job.role === 'office' ? s.office_printer : s.label_printer) || '', t0) };
      } else doc = job.shipment_id && (KINDS as readonly string[]).includes(job.kind) ? await serverPdf(db, [{ id: job.shipment_id, kind: job.kind as DocKind }]) : { error: 'no parcel' };
    } catch (e) { doc = { error: `the document could not be made: ${(e as Error).message}`.slice(0, 200) }; }
    if ('error' in doc) { await run(db, `UPDATE ${JOBS} SET state = 'failed', error = ?, updated_at = ? WHERE id = ?`, doc.error, t0, job.id); continue; }
    const lease = secret().slice(0, 24);
    const got = (await all<{ attempts: number }>(db, `UPDATE ${JOBS} SET state = 'printing', lease = ?, lease_until = ?, leased_by = ?, attempts = attempts + 1, updated_at = ? WHERE id = ? AND ${WAITING} RETURNING attempts`, lease, later(LEASE_MS), s.id, t0, job.id, t0, t0, s.id))[0];
    if (!got) continue; // another station took it meanwhile
    return { id: job.id, kind: job.kind, role: job.role, printer: (job.role === 'office' ? s.office_printer : s.label_printer) || '', lease, attempts: got.attempts, leaseSeconds: LEASE_MS / 1000, file: doc.file, pdf: btoa(doc.pdf) };
  }
  return null;
}

/** The parcel is confirmed gone with its tracking number (Owner, 27 Dec 2026): the buyer's shipping e-mail goes now, not
 * after the undo window (worker/ship-notice.ts shipNoticeNow; exactly once, the 30-minute run as the backup). */
const leftNow = (env: Env, id: string) => shipNoticeNow(env as MailEnv, id).then(() => undefined, e => console.log('ship notice not sent now', String((e as Error)?.message || e).slice(0, 120)));
// ---------- hand-over ----------
type Who = { kind: 'owner'; name: string } | { kind: 'staff'; id: string; name: string; role: string };
const whoName = (w: Who) => (w.kind === 'owner' ? 'Owner' : w.name);
type Found = { id: string; number: string; tracking: string | null; handed_at: string | null; handed_by: string | null; service: string; country: string; city: string; status: string | null };
async function handOver(db: D1, scan: string, after: string, by: string) {
  const r = parseScan(scan), t0 = now();
  const find = async (q: string, v: string) => (await all<Found>(db, `SELECT s.id, s.number, s.tracking, s.handed_at, s.handed_by, s.service, s.country, s.city, w.status FROM ${SHIP} s LEFT JOIN ${ORDERS} w ON w.id = s.id WHERE ${q} ORDER BY s.created_at DESC LIMIT 1`, v))[0];
  // the shipping e-mail's notice (worker/ship-notice.ts): made with the hand-over, e-mailed once Undo is no longer
  // possible for staff; a failure here never stops the hand-over (the 30-minute run makes any missing notice)
  const notice = (id: string) => noticeFor(db, id).catch(e => console.log('ship notice not made', String((e as Error)?.message || e).slice(0, 120)));
  const mark = async (s: { id: string; number: string; handed_at: string | null }, tracking: string | null) => {
    await archiveSchema(db);
    await db.batch([
      st(db, `UPDATE ${SHIP} SET handed_at = COALESCE(handed_at, ?), handed_by = COALESCE(handed_by, ?), tracking = COALESCE(?, tracking), carrier = CASE WHEN ? IS NULL THEN carrier ELSE 'colissimo' END WHERE id = ?`, t0, by, tracking, tracking, s.id),
      markShipped(db, s.id, by, t0),
      // an archived order (worker/order-archive.ts): handed to the carrier, its keeping counts from this scan (a carrier
      // label scanned days after our own: the parcel may have left only then); its copy keeps the first hand-over
      shippedStatement(db, s.id, s.handed_at || t0, t0),
      // handed over now (with its tracking number when the carrier's label came with it), or a number added afterwards
      event(db, s.handed_at ? 'tracking' : 'handed', s.number, by, tracking ? `tracking ${tracking}` : ''),
    ]);
    await notice(s.id);
  };
  // a parcel scanned again once handed over (it came back and went out again, or a second label): its archived record's
  // end counts from this scan too, never closer (worker/order-archive.ts, review of 19 Dec 2026); its first hand-over
  // stays, and a failure here never stops the answer
  const rescanned = (id: string, first: string) => archiveSchema(db).then(() => shippedStatement(db, id, first, t0).run())
    .catch(e => console.log('archive end not moved', String((e as Error)?.message || e).slice(0, 120)));
  // a parcel leaving the EU travels with its customs papers (CN23, the bill): said at hand-over, after any workshop warning
  const info = (s: Found) => {
    const w = [s.status && s.status !== 'ready' && s.status !== 'shipped' && s.status !== 'delivered' ? `not marked ready in the workshop (${s.status})` : '', isExport(s.country) ? CUSTOMS_WARNING : ''].filter(Boolean).join(' · ');
    return { number: s.number, service: s.service, city: s.city, country: s.country, ...(w ? { warning: w } : {}) };
  };
  if (r.kind === 'order') {
    const s = await find('s.number = ?', r.code);
    if (!s) {
      // an order from before parcels were recorded: the workshop order still follows
      const w = (await all<{ id: string }>(db, `SELECT id FROM ${ORDERS} WHERE number = ? ORDER BY created_at DESC LIMIT 1`, r.code))[0];
      if (!w) return { status: 404, body: { ok: false, error: 'unknown order', code: r.code, garbled: r.garbled } };
      await archiveSchema(db);
      await db.batch([markShipped(db, w.id, by, t0), shippedStatement(db, w.id, t0), event(db, 'handed', r.code, by, 'no parcel record')]);
      await notice(w.id);
      return { status: 200, body: { ok: true, kind: 'order', number: r.code, noParcel: true, at: t0, by, garbled: r.garbled } };
    }
    if (s.handed_at) {
      await rescanned(s.id, s.handed_at);
      return { status: 200, body: { ok: true, already: true, kind: 'order', ...info(s), at: s.handed_at, by: s.handed_by, tracking: s.tracking, garbled: r.garbled } };
    }
    await mark(s, null);
    return { status: 200, body: { ok: true, kind: 'order', ...info(s), tracking: s.tracking, at: t0, by, garbled: r.garbled } };
  }
  if (r.kind === 'carrier') {
    const known = await find('s.tracking = ?', r.tracking);
    if (known) {
      if (known.handed_at) {
        await rescanned(known.id, known.handed_at);
        return { status: 200, body: { ok: true, already: true, kind: 'carrier', ...info(known), tracking: r.tracking, at: known.handed_at, by: known.handed_by, garbled: r.garbled } };
      }
      await mark(known, null);
      return { status: 200, body: { ok: true, kind: 'carrier', ...info(known), tracking: r.tracking, at: t0, by, garbled: r.garbled } };
    }
    // the carrier's label scanned right after our own: the tracking number joins that parcel
    const prev = after ? parseScan(after) : null;
    const s = prev?.kind === 'order' ? await find('s.number = ?', prev.code) : undefined;
    if (!s) return { status: 409, body: { ok: false, error: 'scan our order label first', tracking: r.tracking, garbled: r.garbled } };
    if (s.tracking && s.tracking !== r.tracking) return { status: 409, body: { ok: false, error: 'this parcel already has another tracking number', number: s.number, tracking: s.tracking, garbled: r.garbled } };
    await mark(s, r.tracking);
    return { status: 200, body: { ok: true, linked: true, kind: 'carrier', ...info(s), tracking: r.tracking, at: s.handed_at || t0, by: s.handed_by || by, garbled: r.garbled } };
  }
  return { status: 400, body: { ok: false, error: r.reason === 'check' ? 'check digit wrong: scan again' : 'not a parcel code', text: r.text, garbled: r.garbled } };
}
const parisDayStart = () => { const p = paris(Date.now()); return parisTime(`${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, 0).toISOString(); };

// ---------- the print station page: what to print, the papers' data, printed ----------
type QueueRow = Omit<ShipRow, 'name' | 'line1' | 'line2' | 'phone' | 'relay' | 'bill' | 'first_name' | 'last_name' | 'email'> & { status: string | null; ship_by: string | null; wlines: string | null };
async function queue(db: D1, days: number) {
  const since = ago(days * 864e5), pending = ago(14 * 864e5);
  const where = `(s.created_at > ? OR (s.handed_at IS NULL AND s.created_at > ?))`;
  const [rows, jobs, agents] = await Promise.all([
    all<QueueRow>(db, `SELECT s.id, s.number, s.created_at, s.service, s.country, s.postcode, s.city, s.grams, s.grams_estimated, s.ship_minor, s.free, s.carrier, s.tracking, s.handed_at, s.handed_by, s.erased_at, s.demo, s.note, s.exported_at, w.status, w.ship_by, w.lines AS wlines FROM ${SHIP} s LEFT JOIN ${ORDERS} w ON w.id = s.id WHERE ${where} ORDER BY s.created_at DESC LIMIT 150`, since, pending),
    all<{ id: string; shipment_id: string; kind: string; state: string; printed: number; done_at: string | null; by: string | null; error: string | null; attempts: number; updated_at: string }>(db, `SELECT j.id, j.shipment_id, j.kind, j.state, j.printed, j.done_at, j.by, j.error, j.attempts, j.updated_at FROM ${JOBS} j JOIN ${SHIP} s ON s.id = j.shipment_id WHERE ${where}`, since, pending),
    all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${STATIONS} WHERE revoked_at IS NULL AND last_seen > ?`, ago(180_000)),
  ]);
  const parcels = rows.map(r => {
    const lines = (() => { try { return (JSON.parse(r.wlines || '[]') as WLine[]).map(x => ({ sku: x.sku || '', name: x.name.fr, colour: x.colour.fr, unit: x.unit, qty: x.qty, sw: x.sw })); } catch { return []; } })();
    const own = jobs.filter(j => j.shipment_id === r.id);
    // a paper without a job row (an order from before box stickers existed) is listed as still to print
    const papers = KINDS.map(k => own.find(j => j.kind === k) || { id: `${r.id}:${k}`, shipment_id: r.id, kind: k, state: 'queued', printed: 0, done_at: null, by: null, error: null, attempts: 0, updated_at: r.created_at });
    const { wlines: _w, ...rest } = r;
    return { ...rest, lines, jobs: papers };
  });
  const today = parisDayStart();
  return { now: now(), parcels, agents: agents[0]?.n || 0, counts: {
    toPrint: parcels.filter(p => p.jobs.some(j => j.state !== 'done')).length,
    printedToday: parcels.filter(p => p.jobs.some(j => j.done_at && j.done_at >= today)).length,
    handedToday: parcels.filter(p => p.handed_at && p.handed_at >= today).length,
  } };
}
/** Job rows for papers that have none yet (an order from before box stickers existed), 14 rows per statement: D1 takes
 * at most 100 bound values in one query. */
const missingJobs = (db: D1, list: { id: string; kind: DocKind }[], t0: string) => {
  const out: D1Statement[] = [];
  for (let i = 0; i < list.length; i += 14) {
    const part = list.slice(i, i + 14);
    out.push(st(db, `INSERT OR IGNORE INTO ${JOBS} (id, shipment_id, kind, role, state, created_at, updated_at) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`, ...part.flatMap(x => [`${x.id}:${x.kind}`, x.id, x.kind, ROLE[x.kind], 'queued', t0, t0])));
  }
  return out;
};
/** Mark papers printed (by the person at the print station), with one alert per order. */
async function printed(db: D1, list: { id: string; kind: DocKind }[], by: string) {
  const t0 = now();
  const ships = await all<{ id: string; number: string }>(db, `SELECT id, number FROM ${SHIP} WHERE id IN (${marks(list.length)})`, ...list.map(x => x.id));
  const known = list.filter(x => ships.some(s => s.id === x.id)), ids = known.map(x => `${x.id}:${x.kind}`);
  if (!known.length) return 0;
  const numberOf = (id: string) => ships.find(s => s.id === id)!.number, numbers = [...new Set(known.map(x => numberOf(x.id)))].slice(0, 19);
  await db.batch([
    ...missingJobs(db, known, t0),
    st(db, `UPDATE ${JOBS} SET state = 'done', printed = printed + 1, done_at = ?, by = ?, lease = NULL, error = NULL, updated_at = ? WHERE id IN (${marks(ids.length)})`, t0, by, t0, ...ids),
    st(db, `INSERT INTO ${EVENTS} (at, kind, number, by, detail) VALUES ${numbers.map(() => '(?, ?, ?, ?, ?)').join(', ')}`, ...numbers.flatMap(n => [t0, 'printed', n, by, known.filter(x => numberOf(x.id) === n).map(x => x.kind).join(', ')])),
  ]);
  return known.length;
}
const asks = (v: unknown, max: number): { id: string; kind: DocKind; job?: string }[] => (Array.isArray(v) ? v : []).slice(0, max).map(x => {
  if (typeof x === 'string') { const m = JOB.exec(x); return m ? { id: m[1], kind: m[2] as DocKind, job: x } : null; }
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, id = String(o.id || ''), kind = String(o.kind || '');
  return ID.test(id) && (KINDS as readonly string[]).includes(kind) ? { id, kind: kind as DocKind } : null;
}).filter((x): x is { id: string; kind: DocKind; job?: string } => !!x);

// ---------- the routes ----------
/** Every /api/delivery/*, /api/print/*, /api/station/*, /api/handover/* and /api/admin/(delivery|shipments|print)* request. */
export async function delivery(req: Request, env: Env, ctx: Ctx, url: URL): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'no database' }, 503);
  const path = url.pathname, m = req.method;
  try {
    await schema(db);
    // public: what the shop needs to price delivery (never the sender's details)
    if (path === '/api/delivery/config' && m === 'GET') {
      const [cfg, rows] = await Promise.all([config(db), prices(db)]);
      const res = json({ settings: cfg.settings, prices: rows, day: parisDay(), confirmed: cfg.confirmed });
      res.headers.set('cache-control', 'public, max-age=60');
      return res;
    }
    // ----- print agent (a paired computer with its own key) -----
    if (path === '/api/print/pair' && m === 'POST') {
      const ip = await ipKey(req, env);
      if ((await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${TRIES} WHERE ip = ? AND at > ?`, ip, ago(3600e3)))[0].n >= 20) return json({ error: 'slow down' }, 429);
      await run(db, `INSERT INTO ${TRIES} (ip, at) VALUES (?, ?)`, ip, now());
      const id = crypto.randomUUID(), poll = secret();
      let code = '';
      for (let i = 0; i < 6 && !code; i++) { const c = digits(6); if (!(await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${PAIRS} WHERE code = ? AND created_at > ?`, c, ago(PAIR_MINUTES * 60e3)))[0].n) code = c; }
      await run(db, `INSERT INTO ${PAIRS} (id, code, poll_hash, created_at, ip) VALUES (?, ?, ?, ?, ?)`, id, code, await sha(poll), now(), ip);
      return json({ id, code, poll, minutes: PAIR_MINUTES });
    }
    const pairPoll = /^\/api\/print\/pair\/([\w-]{10,60})$/.exec(path);
    if (pairPoll && m === 'GET') {
      const p = (await all<{ id: string; poll_hash: string; created_at: string; token: string | null }>(db, `SELECT id, poll_hash, created_at, token FROM ${PAIRS} WHERE id = ?`, pairPoll[1]))[0];
      if (!p || p.poll_hash !== await sha(url.searchParams.get('s') || '')) return json({ error: 'unknown' }, 404);
      if (p.token) { await run(db, `DELETE FROM ${PAIRS} WHERE id = ?`, p.id); return json({ token: p.token }); }
      if (Date.now() - Date.parse(p.created_at) > PAIR_MINUTES * 60e3) return json({ error: 'expired' }, 410);
      return json({ waiting: true });
    }
    if (path.startsWith('/api/print/')) {
      const s = await stationOf(req, db);
      if (!s) return json({ error: 'unknown station' }, 401);
      if (path === '/api/print/hello' && m === 'POST') {
        const b = await body(req);
        const printers = (Array.isArray(b.printers) ? b.printers : []).map(x => clean(x, 200)).filter(Boolean).slice(0, 30);
        await run(db, `UPDATE ${STATIONS} SET printers = ?, info = ?, last_seen = ? WHERE id = ?`, JSON.stringify(printers), JSON.stringify({ host: clean(b.host, 60), version: clean(b.version, 20) }), now(), s.id);
        return json({ name: s.name, labelPrinter: s.label_printer || '', officePrinter: s.office_printer || '' });
      }
      if (path === '/api/print/next' && m === 'GET') {
        ctx.waitUntil(deliveryPurge(db, 0.02));
        const job = await nextJob(db, s);
        return job ? json(job) : new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
      }
      // a job id holds a colon (parcel:kind), which some clients send escaped (%3A)
      const done = /^\/api\/print\/jobs\/([\w:%.-]{5,120})$/.exec(path);
      if (done && m === 'POST') {
        try { done[1] = decodeURIComponent(done[1]); } catch { return json({ error: 'not found' }, 404); }
        if (!/^[\w:.-]{5,90}$/.test(done[1])) return json({ error: 'not found' }, 404);
        const b = await body(req), lease = String(b.lease || ''), t0 = now();
        if (b.ok === true) {
          const r = await all<{ number: string | null; kind: string }>(db, `UPDATE ${JOBS} SET state = 'done', done_at = ?, printed = printed + 1, lease = NULL, error = NULL, by = ?, updated_at = ? WHERE id = ? AND lease = ? AND state = 'printing' RETURNING (SELECT number FROM ${SHIP} WHERE id = shipment_id) AS number, kind`, t0, s.name, t0, done[1], lease);
          if (r.length && r[0].number) await event(db, 'printed', r[0].number, s.name, r[0].kind).run();
          return r.length ? json({ ok: true }) : json({ error: 'lease lost' }, 409);
        }
        const error = clean(b.error, 300) || 'print failed';
        const r = await all<{ state: string; number: string | null; kind: string }>(db, `UPDATE ${JOBS} SET state = CASE WHEN ? = 1 AND attempts < ? THEN 'queued' ELSE 'failed' END, not_before = ?, error = ?, lease = NULL, updated_at = ? WHERE id = ? AND lease = ? AND state = 'printing' RETURNING state, (SELECT number FROM ${SHIP} WHERE id = shipment_id) AS number, kind`, b.retry === true ? 1 : 0, MAX_ATTEMPTS, later(RETRY_MS), error, t0, done[1], lease);
        if (r.length && r[0].state === 'failed') await event(db, 'failed', r[0].number || '', s.name, `${r[0].kind}: ${error}`).run();
        return r.length ? json({ ok: true, state: r[0].state }) : json({ error: 'lease lost' }, 409);
      }
      return json({ error: 'not found' }, 404);
    }
    // ----- the team: print station page, hand-over scan, alerts (staff, operations and owner) -----
    if (path.startsWith('/api/station/') || path.startsWith('/api/handover/') || path === '/api/delivery/alerts') {
      const who = await staffOrOwner(req, env) as Who | null;
      if (!who) return json({ error: 'unauthorized' }, 401);
      const by = whoName(who);
      if (path === '/api/delivery/alerts' && m === 'GET') {
        // without `after`: only the latest id (a page that opens shows no backlog); with it: what came since, newest first
        const after = url.searchParams.has('after') ? Math.max(0, Math.floor(Number(url.searchParams.get('after'))) || 0) : -1;
        const [{ last }] = await all<{ last: number | null }>(db, `SELECT MAX(id) AS last FROM ${EVENTS}`);
        const events = after >= 0 ? await all(db, `SELECT id, at, kind, number, by, detail FROM ${EVENTS} WHERE id > ? ORDER BY id DESC LIMIT 30`, after) : [];
        // order requests still waiting for the team's call (worker/stripe.ts): the back office shows a bar while there are any
        const [{ n: requests }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM payments WHERE status = 'request'`).catch(() => [{ n: 0 }]);
        return json({ last: last || 0, events, requests });
      }
      if (path === '/api/station/queue' && m === 'GET') {
        ctx.waitUntil(deliveryPurge(db, 0.02));
        const q = await queue(db, Math.max(1, Math.min(Math.floor(Number(url.searchParams.get('days'))) || 3, 14)));
        return json({ ...q, parcels: await withNotices(env, q.parcels, p => !!p.handed_at || p.status === 'shipped' || p.status === 'delivered'), me: { name: by, role: who.kind === 'owner' ? 'owner' : who.role } });
      }
      if (path === '/api/station/docs' && m === 'POST') {
        const b = await body(req), list = asks(b.jobs ?? b.papers, 60);
        if (!list.length) return json({ error: 'which papers?' }, 400);
        return json({ docs: await docsFor(db, list) });
      }
      if (path === '/api/station/printed' && m === 'POST') {
        const b = await body(req), list = asks(b.jobs ?? b.papers, 40);
        if (!list.length) return json({ error: 'which papers?' }, 400);
        return json({ ok: true, marked: await printed(db, list, by) });
      }
      if (path === '/api/station/pdf' && m === 'GET') {
        const list = asks((url.searchParams.get('jobs') || '').split(',').filter(Boolean), 8);
        if (!list.length) return json({ error: 'which papers?' }, 400);
        const d = await serverPdf(db, list, url.searchParams.get('box') || '10x15', Number(url.searchParams.get('start')) || 1);
        return 'error' in d ? json({ error: d.error }, 404) : pdfResponse(d.pdf, d.file);
      }
      if (path === '/api/station/requeue' && m === 'POST') {
        // send papers back to the print agent (they print again by themselves)
        const b = await body(req), list = asks(b.jobs ?? b.papers, 24);
        if (!list.length) return json({ error: 'which papers?' }, 400);
        const t0 = now(), ids = list.map(x => `${x.id}:${x.kind}`);
        const known = (await all<{ id: string }>(db, `SELECT id FROM ${SHIP} WHERE id IN (${marks(list.length)})`, ...list.map(x => x.id))).map(r => r.id);
        await db.batch([
          ...missingJobs(db, list.filter(x => known.includes(x.id)), t0),
          st(db, `UPDATE ${JOBS} SET state = 'queued', attempts = 0, error = NULL, lease = NULL, not_before = NULL, station_id = NULL, updated_at = ?, by = ? WHERE id IN (${marks(ids.length)})`, t0, by, ...ids),
        ]);
        return json({ ok: true, queued: ids.length });
      }
      if (path === '/api/handover/scan' && m === 'POST') {
        const b = await body(req), r = await handOver(db, String(b.code || '').slice(0, 80), String(b.after || '').slice(0, 80), by);
        // the parcel handed over with its tracking number (scanned now or before): its shipping e-mail goes at once
        const n = (r.body as { number?: unknown }).number;
        if (r.status === 200 && typeof n === 'string') {
          const s = (await all<{ id: string; handed_at: string | null }>(db, `SELECT id, handed_at FROM ${SHIP} WHERE number = ? ORDER BY created_at DESC LIMIT 1`, n))[0];
          if (s?.handed_at) ctx.waitUntil(leftNow(env, s.id));
        }
        return json(r.body, r.status);
      }
      if (path === '/api/handover/cost' && m === 'POST') {
        // what the carrier was paid for this parcel, typed at hand-over: a delivery expense in the accounts (worker/accounts.ts)
        const b = await body(req), number = clean(b.number, 40), costMinor = Math.round(Number(b.costMinor));
        if (!Number.isFinite(costMinor) || costMinor <= 0 || costMinor > 500_00) return json({ error: 'type the amount paid, in euros' }, 400);
        const s = (await all<{ id: string; number: string }>(db, `SELECT id, number FROM ${SHIP} WHERE number = ? AND handed_at IS NOT NULL ORDER BY created_at DESC LIMIT 1`, number))[0];
        if (!s) return json({ error: 'not handed over' }, 409);
        const r = await notePostage(db, s, costMinor, by);
        return r.ok ? json({ ok: true, number, costMinor: r.costMinor }) : json({ error: r.error }, r.status);
      }
      if (path === '/api/handover/undo' && m === 'POST') {
        const number = clean((await body(req)).number, 40);
        const s = (await all<{ id: string; handed_at: string | null }>(db, `SELECT id, handed_at FROM ${SHIP} WHERE number = ? AND handed_at IS NOT NULL ORDER BY created_at DESC LIMIT 1`, number))[0];
        if (!s) return json({ error: 'not handed over' }, 404);
        if (who.kind !== 'owner' && Date.now() - Date.parse(s.handed_at!) > UNDO_MS) return json({ error: 'too late to undo: ask the owner' }, 403);
        const t0 = now();
        await Promise.all([noticeSchema(db), inviteSchema(db), archiveSchema(db)]);
        await db.batch([
          st(db, `UPDATE ${SHIP} SET handed_at = NULL, handed_by = NULL WHERE id = ?`, s.id),
          // an archived order: neither shipped nor delivered any more, and its end of keeping never comes closer
          notShippedStatement(db, s.id),
          // not handed over, so neither shipped nor delivered: a « delivered » tapped by mistake goes back to ready too
          st(db, `UPDATE ${ORDERS} SET status = 'ready', shipped_at = NULL, updated_at = ?, done_by = ? WHERE id = ? AND status IN ('shipped', 'delivered')`, t0, by, s.id),
          event(db, 'undo', number, by, 'hand-over undone'),
          // in the same write, unless they already went: its shipping e-mail (worker/ship-notice.ts) and, for an order
          // marked delivered, its review invite (worker/review-invites.ts); the Undo never stands without them, nor fails after
          withdrawStatement(db, s.id), withdrawInviteStatement(db, s.id),
        ]);
        return json({ ok: true, number });
      }
      if (path === '/api/handover/today' && m === 'GET') {
        await accountsSchema(db);
        const list = await all<{ id: string }>(db, `SELECT s.id, s.number, s.handed_at, s.handed_by, s.tracking, s.service, s.country, s.city, s.demo, ${postageCostSql('s.number')} AS cost_minor FROM ${SHIP} s WHERE s.handed_at >= ? ORDER BY s.handed_at DESC LIMIT 200`, parisDayStart());
        return json({ parcels: await withNotices(env, list, () => true), undoMinutes: UNDO_MS / 60e3, me: { name: by, owner: who.kind === 'owner' } });
      }
      if (path === '/api/station/tracking' && m === 'POST') {
        // anyone of the team with their own PIN, and the owner, can type a tracking number by hand (a label bought at the
        // counter; Abdullah, 27 Dec 2026: staff enter the numbers and confirm « expédiée » too)
        const b = await body(req), id = String(b.id || ''), raw = String(b.tracking || '').trim(), tr = raw ? cleanTracking(raw) : null;
        if (!ID.test(id)) return json({ error: 'which parcel?' }, 400);
        if (raw && !tr) return json({ error: 'not a Colissimo number (13 characters with a valid check digit)' }, 400);
        const r = await all<{ number: string }>(db, `UPDATE ${SHIP} SET tracking = ?, carrier = CASE WHEN ? IS NULL THEN 'manual' ELSE 'colissimo' END WHERE id = ? RETURNING number`, tr, tr, id);
        if (!r.length) return json({ error: 'parcel not found' }, 404);
        if (tr) await event(db, 'tracking', r[0].number, by, `tracking ${tr}`).run();
        // the number typed or scanned on a parcel already handed over (scanned, or « Handed to the carrier » in the
        // workshop): its shipping e-mail goes at once; for a parcel not handed over yet, shipNoticeNow finds no notice
        if (tr) ctx.waitUntil(leftNow(env, id));
        return json({ ok: true, tracking: tr });
      }
      if (path === '/api/station/order-sheets' && m === 'POST') {
        // « Imprimer toutes les commandes » (Owner, 27 Dec 2026; client/order-sheet.ts): one A4 page per order with the
        // buyer's name, phone, e-mail and address, for whoever packs them: every signed-in member of the team (their own
        // PIN, so each print is theirs) and the owner (Abdullah, 27 Dec 2026: staff print all orders too). By default
        // every paid order not shipped yet (real orders: no Stripe test order, no TEST- order); or the orders listed (ids)
        const b = await body(req), ids = Array.isArray(b.ids) ? (b.ids as unknown[]).map(String).filter(x => ID.test(x)).slice(0, 90) : null;
        if (ids && !ids.length) return json({ orders: [] });
        type R = { id: string; number: string; created_at: string; method: string; lines: string; demo: number; service: string | null; name: string | null; first_name: string | null; last_name: string | null; phone: string | null; email: string | null; line1: string | null; line2: string | null; postcode: string | null; city: string | null; country: string | null; relay: string | null; erased_at: string | null; note: string | null; sdemo: number | null };
        const where = ids ? `w.id IN (${marks(ids.length)})` : `w.status IN ('new', 'cutting', 'ready') AND w.demo = 0 AND COALESCE(s.demo, 0) = 0 AND w.number NOT LIKE 'TEST-%'`;
        const list = await all<R>(db, `SELECT w.id, w.number, w.created_at, w.method, w.lines, w.demo, s.service, s.name, s.first_name, s.last_name, s.phone, s.email, s.line1, s.line2, COALESCE(s.postcode, w.postcode) AS postcode, COALESCE(s.city, w.city) AS city, COALESCE(s.country, w.country) AS country, s.relay, s.erased_at, s.note, s.demo AS sdemo
          FROM ${ORDERS} w LEFT JOIN ${SHIP} s ON s.id = w.id WHERE ${where} ORDER BY w.ship_by, w.created_at LIMIT 200`, ...(ids || []));
        const orders = list.map(r => {
          const lines = (JSON.parse(r.lines) as WLine[]).map(x => ({ sku: x.sku || '', name: x.name.fr, colour: x.colour.fr, unit: x.unit, qty: x.qty, design: x.design || '', colourNo: x.colourNo || '' }));
          return { id: r.id, number: r.number, createdAt: r.created_at, method: r.method, service: r.service || (r.method === 'relay' ? 'relay' : 'home'),
            name: r.name || [r.first_name, r.last_name].filter(Boolean).join(' '), phone: r.phone || '', email: r.email || '', line1: r.line1 || '', line2: r.line2 || '',
            postcode: r.postcode || '', city: r.city || '', country: countryName(r.country || ''), relay: r.relay || '', erased: !!r.erased_at, note: r.note || '', demo: !!(r.demo || r.sdemo), lines };
        });
        return json({ orders });
      }
      if (path === '/api/station/expeditions' && m === 'POST') {
        // the Expéditions Pro import file of the parcels waiting for their Colissimo label (operations and owner: it
        // holds every address); each parcel is marked exported so the next file only has the new ones
        if (who.kind !== 'owner' && who.role !== 'operations') return json({ error: 'operations or owner only' }, 403);
        const b = await body(req), again = b.scope === 'pending', demo = b.demo === true, t0 = now();
        const rows = await all<ShipRow>(db, `SELECT * FROM ${SHIP} WHERE handed_at IS NULL AND tracking IS NULL AND erased_at IS NULL AND name IS NOT NULL AND line1 IS NOT NULL AND created_at > ?${again ? '' : ' AND exported_at IS NULL'}${demo ? '' : ' AND demo = 0'} ORDER BY created_at LIMIT ${EXPORT_MAX + 1}`, ago(30 * 864e5));
        const list = rows.slice(0, EXPORT_MAX), cfg = await config(db);
        const parcels = list.map(s => expeditionsParcel(s));
        if (parcels.length) await run(db, `UPDATE ${SHIP} SET exported_at = ? WHERE id IN (${marks(list.length)})`, t0, ...list.map(s => s.id));
        const day = t0.slice(0, 10);
        return json({ count: parcels.length, more: rows.length > EXPORT_MAX, numbers: list.map(s => s.number), gaps: expeditionsGaps(parcels, cfg.expeditions), file: `expeditions-pro-${day}.csv`, csv: parcels.length ? expeditionsCsv(parcels, cfg.expeditions) : '' });
      }
      return json({ error: 'not found' }, 404);
    }
    // ----- back office: the owner only -----
    if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
    if (path === '/api/admin/delivery' && m === 'GET') {
      const [cfg, rows] = await Promise.all([config(db), prices(db)]);
      return json({ ...cfg, prices: rows, carriers: CARRIERS.map(c => ({ id: c.id, name: c.name, active: c.id === 'manual' || c.id === 'expeditions', ...c.status(env) })), countries: active(), day: now().slice(0, 10) });
    }
    if (path === '/api/admin/delivery/settings' && m === 'POST') { const v = S.cleanSettings((await body(req)).settings, active()); await saveConf(db, 'settings', v); return json({ ok: true, settings: v }); }
    // contract C2: the owner's tick "delivery prices confirmed"; until it is on the shop shows no postage figure outside the basket and checkout
    if (path === '/api/admin/delivery/confirmed' && m === 'POST') { const on = (await body(req)).confirmed === true; await saveConf(db, 'confirmed', { on, at: now() }); return json({ ok: true, confirmed: on }); }
    if (path === '/api/admin/delivery/sender' && m === 'POST') { const v = cleanSender((await body(req)).sender); await saveConf(db, 'sender', v); return json({ ok: true, sender: v }); }
    if (path === '/api/admin/delivery/expeditions' && m === 'POST') { const v = cleanExpeditions((await body(req)).expeditions); await saveConf(db, 'expeditions', v); return json({ ok: true, expeditions: v }); }
    if (path === '/api/admin/delivery/printing' && m === 'POST') { const v: Printing = { printDemo: (await body(req)).printDemo === true }; await saveConf(db, 'printing', v); return json({ ok: true, printing: v }); }
    if (path === '/api/admin/delivery/prices' && m === 'POST' && url.searchParams.get('many') === '1') {
      // several rows at once (a pasted grid): every row checked, all or nothing, 12 rows per statement (100 bound values)
      const b = await body(req), rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 60).map(x => S.cleanRow(x));
      if (!rows.length || rows.some(r => !r)) return json({ error: 'check the rows: service, zone, weight (10 g to 50 kg), price in cents and date', bad: rows.map((r, i) => (r ? 0 : i + 1)).filter(Boolean) }, 400);
      const t0 = now(), ok = rows as Omit<S.PriceRow, 'id'>[], stmts: D1Statement[] = [];
      for (let i = 0; i < ok.length; i += 12) {
        const part = ok.slice(i, i + 12);
        stmts.push(st(db, `INSERT INTO ${PRICES} (id, service, zone, max_grams, price_minor, valid_from, note, created_at) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          ...part.flatMap(r => [`own-${crypto.randomUUID().slice(0, 8)}`, r.service, r.zone, r.maxGrams, r.priceMinor, r.validFrom, r.note || null, t0])));
      }
      await db.batch(stmts);
      return json({ ok: true, added: ok.length });
    }
    if (path === '/api/admin/delivery/prices' && m === 'POST') {
      const r = S.cleanRow((await body(req)).row);
      if (!r) return json({ error: 'check the row: service, zone, weight (10 g to 50 kg), price in cents and date' }, 400);
      const id = `own-${crypto.randomUUID().slice(0, 8)}`;
      await run(db, `INSERT INTO ${PRICES} (id, service, zone, max_grams, price_minor, valid_from, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, r.service, r.zone, r.maxGrams, r.priceMinor, r.validFrom, r.note || null, now());
      return json({ ok: true, id });
    }
    if (path === '/api/admin/delivery/prices/restore' && m === 'POST') { await seed(db); return json({ ok: true }); }
    const priceRow = /^\/api\/admin\/delivery\/prices\/([\w.-]{3,80})$/.exec(path);
    if (priceRow && m === 'DELETE') { await run(db, `DELETE FROM ${PRICES} WHERE id = ?`, priceRow[1]); return json({ ok: true }); }
    if (path === '/api/admin/shipments' && m === 'GET') {
      const days = Math.max(1, Math.min(Math.floor(Number(url.searchParams.get('days'))) || 14, 120));
      await accountsSchema(db);
      const rows = await all<ShipRow & { jobs: string; status: string | null }>(db, `SELECT s.*, w.status AS status, ${postageCostSql('s.number')} AS cost_minor, (SELECT json_group_array(json_object('id', j.id, 'kind', j.kind, 'state', j.state, 'attempts', j.attempts, 'error', j.error, 'printed', j.printed, 'done_at', j.done_at)) FROM ${JOBS} j WHERE j.shipment_id = s.id) AS jobs FROM ${SHIP} s LEFT JOIN ${ORDERS} w ON w.id = s.id WHERE s.created_at > ? ORDER BY s.created_at DESC LIMIT 300`, ago(days * 864e5));
      const list = rows.map(r => { const b = JSON.parse(r.bill) as { totalMinor: number; client?: { totalMinor: number } }; return { ...r, bill: undefined, totalMinor: b.totalMinor, clientTotalMinor: b.client?.totalMinor ?? null, jobs: JSON.parse(r.jobs || '[]') }; });
      return json({ shipments: await withNotices(env, list, r => !!r.handed_at || r.status === 'shipped' || r.status === 'delivered') });
    }
    const doc = /^\/api\/admin\/shipments\/([\w-]{10,60})\/(label|bill|ticket|box)\.pdf$/.exec(path);
    if (doc && m === 'GET') { const d = await serverPdf(db, [{ id: doc[1], kind: doc[2] as DocKind }], url.searchParams.get('box') || '10x15'); return 'error' in d ? json({ error: d.error }, 404) : pdfResponse(d.pdf, d.file); }
    const sh = /^\/api\/admin\/shipments\/([\w-]{10,60})\/(tracking|print|erase)$/.exec(path);
    if (sh && m === 'POST') {
      const b = await body(req), t0 = now();
      if (sh[2] === 'tracking') {
        const raw = String(b.tracking || '').trim(), tr = raw ? cleanTracking(raw) : null;
        if (raw && !tr) return json({ error: 'not a Colissimo number (13 characters with a valid check digit)' }, 400);
        const done = await all<{ id: string }>(db, `UPDATE ${SHIP} SET tracking = ?, carrier = CASE WHEN ? IS NULL THEN 'manual' ELSE 'colissimo' END WHERE id = ? RETURNING id`, tr, tr, sh[1]);
        if (tr && done.length) ctx.waitUntil(leftNow(env, sh[1]));
        return json({ ok: true, tracking: tr });
      }
      if (sh[2] === 'erase') { await run(db, `UPDATE ${SHIP} SET ${ERASE}, erased_at = ? WHERE id = ?`, t0, sh[1]); return json({ ok: true }); }
      const kinds = KINDS.filter(k => b.kind === 'all' || b.kind === k);
      if (!kinds.length) return json({ error: 'which paper?' }, 400);
      const ok = (await all(db, `SELECT 1 AS x FROM ${SHIP} WHERE id = ?`, sh[1])).length;
      if (!ok) return json({ error: 'parcel not found' }, 404);
      await db.batch(kinds.flatMap(k => [
        st(db, `INSERT OR IGNORE INTO ${JOBS} (id, shipment_id, kind, role, state, created_at, updated_at) VALUES (?, ?, ?, ?, 'queued', ?, ?)`, `${sh[1]}:${k}`, sh[1], k, ROLE[k], t0, t0),
        st(db, `UPDATE ${JOBS} SET state = 'queued', attempts = 0, error = NULL, lease = NULL, not_before = NULL, station_id = NULL, updated_at = ?, by = 'owner' WHERE id = ?`, t0, `${sh[1]}:${k}`),
      ]));
      return json({ ok: true, queued: kinds });
    }
    if (path === '/api/admin/print' && m === 'GET') {
      const stations = await all<Station & { printers: string | null; info: string | null; created_at: string; revoked_at: string | null }>(db, `SELECT id, name, created_at, last_seen, revoked_at, printers, label_printer, office_printer, info FROM ${STATIONS} WHERE revoked_at IS NULL ORDER BY created_at DESC LIMIT 20`);
      const jobs = await all(db, `SELECT j.id, j.kind, j.role, j.state, j.attempts, j.error, j.printed, j.created_at, j.done_at, j.updated_at, j.by, s.number FROM ${JOBS} j LEFT JOIN ${SHIP} s ON s.id = j.shipment_id ORDER BY j.created_at DESC LIMIT 60`);
      const [counts] = await all<{ queued: number; held: number; failed: number }>(db, `SELECT SUM(state = 'queued') AS queued, SUM(state = 'held') AS held, SUM(state = 'failed') AS failed FROM ${JOBS}`);
      return json({ stations: stations.map(s => ({ ...s, printers: JSON.parse(s.printers || '[]'), info: JSON.parse(s.info || '{}') })), jobs, counts: { queued: counts?.queued || 0, held: counts?.held || 0, failed: counts?.failed || 0 } });
    }
    if (path === '/api/admin/print/stations' && m === 'POST') return json(await newStation(db, String((await body(req)).name || '')));
    if (path === '/api/admin/print/pair' && m === 'POST') {
      const b = await body(req), code = String(b.code || '').replace(/\D/g, '');
      const p = code.length === 6 ? (await all<{ id: string }>(db, `SELECT id FROM ${PAIRS} WHERE code = ? AND token IS NULL AND created_at > ? ORDER BY created_at DESC LIMIT 1`, code, ago(PAIR_MINUTES * 60e3)))[0] : undefined;
      if (!p) return json({ error: 'unknown code' }, 404);
      const s = await newStation(db, String(b.name || ''));
      await run(db, `UPDATE ${PAIRS} SET token = ? WHERE id = ?`, s.token, p.id);
      return json({ ok: true, id: s.id });
    }
    const station = /^\/api\/admin\/print\/stations\/([\w-]{10,60})$/.exec(path);
    if (station && m === 'POST') {
      const b = await body(req);
      await run(db, `UPDATE ${STATIONS} SET name = COALESCE(?, name), label_printer = ?, office_printer = ? WHERE id = ? AND revoked_at IS NULL`, clean(b.name, 40) || null, clean(b.labelPrinter, 200) || null, clean(b.officePrinter, 200) || null, station[1]);
      return json({ ok: true });
    }
    if (station && m === 'DELETE') { await run(db, `UPDATE ${STATIONS} SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`, now(), station[1]); return json({ ok: true }); }
    if (path === '/api/admin/print/test' && m === 'POST') {
      const b = await body(req), role = b.role === 'office' ? 'office' : 'label';
      const s = (await all<{ id: string; name: string }>(db, `SELECT id, name FROM ${STATIONS} WHERE id = ? AND revoked_at IS NULL`, String(b.station || '')))[0];
      if (!s) return json({ error: 'unknown station' }, 404);
      const t0 = now(), id = `test-${crypto.randomUUID()}`;
      await run(db, `INSERT INTO ${JOBS} (id, shipment_id, kind, role, station_id, state, created_at, updated_at, by, meta) VALUES (?, NULL, ?, ?, ?, 'queued', ?, ?, 'owner', ?)`, id, `test-${role}`, role, s.id, t0, t0, JSON.stringify({ station: s.name }));
      return json({ ok: true, id });
    }
    if (path === '/api/admin/print/test-order' && m === 'POST') {
      // a complete test: a workshop order and its parcel with a fictional address, its four papers ready to print
      // fictional addresses and staff alerts: a demonstration server only, never the real shop (worker/site-mode.ts)
      if (env.REAL_CATALOGUE === '1' || !demoSite(env)) return json({ error: 'test orders are disabled' }, 409);
      const number = await testOrder(env, req.url);
      if (!number) return json({ error: 'empty catalogue' }, 500);
      await run(db, `UPDATE ${JOBS} SET state = 'queued' WHERE shipment_id = (SELECT id FROM ${SHIP} WHERE number = ? ORDER BY created_at DESC LIMIT 1) AND state = 'held'`, number);
      return json({ ok: true, number });
    }
    const job = /^\/api\/admin\/print\/jobs\/([\w:%.-]{5,120})\/reprint$/.exec(path);
    if (job && m === 'POST') {
      const id = (() => { try { return decodeURIComponent(job[1]); } catch { return ''; } })();
      const r = await all(db, `UPDATE ${JOBS} SET state = 'queued', attempts = 0, error = NULL, lease = NULL, not_before = NULL, updated_at = ?, by = 'owner' WHERE id = ? RETURNING id`, now(), id);
      return r.length ? json({ ok: true }) : json({ error: 'unknown job' }, 404);
    }
  } catch (e) {
    console.error('delivery', path, (e as Error).message); /* the visitor sees 400; the reason stays in the Worker's log */
    return json({ error: (e as Error).message === 'too large' ? 'too large' : 'bad request' }, 400);
  }
  return json({ error: 'not found' }, 404);
}

