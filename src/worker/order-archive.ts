// The archive of concluded orders of 120 € or more (Code de la consommation L213-1, D213-1, D213-2; the record and its
// copies: core/order-archive.ts). One row per order, written in the batch that makes the order (worker/stripe.ts
// finalize), only by the call whose mark is on the payment, so Stripe's notice and the shopper's return arriving
// together never write it twice:
// - a card order when Stripe confirms the payment (a Stripe test key takes no money: no contract, nothing archived);
// - an order request when the owner records the payment and its means (« Paiement reçu »): the terms of sale (art. 4)
//   conclude the sale on receipt of the payment, and before that nothing is paid, cut or sent.
// The record (doc) is frozen then and never changed. Only the delivery dates and the end of the keeping move:
// - handed to the carrier (the hand-over scan, worker/delivery.ts, or « shipped » in the workshop), and again at every
//   later scan of the parcel (sent back and out again): 10 years and DELIVERY_MARGIN_DAYS after the latest scan
//   (core/order-archive.ts archiveEnd);
// - « delivered » tapped in the workshop, or the day the owner records in Order archive (at any time, also long after
//   the workshop has dropped the order): 10 years after it;
// - an undo clears the dates but never brings the end closer (MAX): kept a few days longer is harmless, deleted early is not.
// The terms of sale: every order records their version (payments.cgv); an order the archive will keep also records the
// SHA-256 of their exact text as the shopper's page showed it (legal-text.ts cgvHtml with the owner's live settings, the
// same words the live legal page shows: worker/live-page.ts), and the text itself is kept once in TERMS_TABLE for as
// long as an archived order cites it (review of 19 Dec 2026: a version alone could stand for two texts, since the
// free-delivery sentence and the longest cut follow the owner's settings).
// It is a table of its own: the workshop's 30-day purge, the parcel's 90-day address erase and 400-day purge
// (worker/delivery.ts deliveryPurge), the payment sweep, the owner's « erase this parcel », a CRM lead's deletion and a
// shopper's erase request never reach it (GDPR art. 17(3)(b): kept to meet a legal obligation). archivePurge deletes a
// record once its end has passed, in the daily run (worker/index.ts scheduled), then the texts of the terms no record
// cites any more.
// The owner alone finds a record by order number or e-mail, opens its copies (a PDF, a text copy that keeps every
// character, the terms accepted) and records its delivery (…/api/admin/archive…): never a public path, never a staff code.
import { json, once, type Env, type D1, type D1Statement } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import { clean, type WLine } from './workshop.ts';
import type { ShipPrice } from './delivery.ts';
import { ARCHIVE_MIN_MINOR, archiveEnd, archivePdf, archiveText, termsCopyHtml, type ArchiveDoc, type ArchiveLine } from '../core/order-archive.ts';
import { sellerBlock } from '../core/invoice-doc.ts';
import { parisDay } from '../core/pricing.ts';

export const ARCHIVE_TABLE = 'order_archive';
/** The texts of the terms of sale shoppers were shown, one row per distinct text, named by its SHA-256. */
export const TERMS_TABLE = 'terms_texts';
/** A text no archived order cites goes after this many days without a new order showing it: longer than any order waits
 * for its payment (worker/stripe.ts: an order request REQUEST_DAYS, a bank payment 15 days), so an order concluded
 * late still finds the text it was opened with. */
export const TERMS_GRACE_DAYS = 60;
const T = ARCHIVE_TABLE, TT = TERMS_TABLE;
const all = async <R>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: R[] }).results;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
/** SHA-256 of a text (UTF-8), in hexadecimal. */
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

// id: the order's id (the payment's); email in lower case and name, for the owner's search; doc: the frozen record (JSON);
// terms_hash: the terms' text in TERMS_TABLE (null when it was not kept)
export const archiveSchema = once(async db => {
  await db.exec(`CREATE TABLE IF NOT EXISTS ${T} (id TEXT PRIMARY KEY, number TEXT NOT NULL, payment_number TEXT NOT NULL, placed_at TEXT NOT NULL, concluded_at TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, total_minor INTEGER NOT NULL, doc TEXT NOT NULL, shipped_at TEXT, delivered_at TEXT, keep_until TEXT NOT NULL, terms_hash TEXT)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_number ON ${T} (number)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_email ON ${T} (email)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_until ON ${T} (keep_until)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_terms ON ${T} (terms_hash)`);
  // first_at: the first order shown this text; last_at: the latest (the purge waits TERMS_GRACE_DAYS after it)
  await db.exec(`CREATE TABLE IF NOT EXISTS ${TT} (hash TEXT PRIMARY KEY, version TEXT NOT NULL, html TEXT NOT NULL, first_at TEXT NOT NULL, last_at TEXT NOT NULL)`);
});

/** Whether a concluded order is archived: a real one (never a Stripe test payment) of 120 € or more, delivery and tax included. */
export const toArchive = (totalMinor: number, demo: 0 | 1) => demo === 0 && totalMinor >= ARCHIVE_MIN_MINOR;

/** Keeps the text of the terms of sale an order is opened with (once per distinct text; a later order with the same text
 * only moves its last_at) and returns its SHA-256, which the payment row carries until the order is archived. */
export async function recordTerms(db: D1, html: string, version: string, at: string): Promise<string> {
  await archiveSchema(db);
  const hash = await sha256(html);
  await db.prepare(`INSERT INTO ${TT} (hash, version, html, first_at, last_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET last_at = MAX(last_at, excluded.last_at)`)
    .bind(hash, version, html, at, at).run();
  return hash;
}

type Order = { number: string; method: string; country: string; lines: WLine[] };
/** The record of the order as the sale is concluded: the bill the shopper was charged (sp, worked out by the server),
 * the buyer and the delivery address as the shopper typed them (cleaned the way the parcel keeps them), the payment and
 * the terms of sale accepted (their version and the SHA-256 of their kept text). */
export function archiveDoc(s: { raw: Record<string, unknown>; o: Order; sp: ShipPrice; number: string; paymentNumber: string; placedAt: string; concludedAt: string; lang: string; payment: ArchiveDoc['payment']; terms: { version: string | null; hash: string | null } }): ArchiveDoc {
  const bill = s.sp.bill, raw = s.raw, same = s.o.lines.length === bill.lines.length;
  const lines: ArchiveLine[] = bill.lines.map((l, i) => {
    // the workshop line beside it gives the colour and the item number; the bill's « colour · item number » otherwise
    const w = same ? s.o.lines[i] : undefined, parts = String(l.detail || '').split(' · ');
    return { name: String(l.name || ''), colour: String((w ? w.colour?.fr : parts[0]) || ''), sku: String((w ? w.sku : parts[1]) || ''), unit: l.unit === 'piece' ? 'piece' : 'm',
      qty: Number(l.qty) || 0, unitPriceMinor: Number(l.unitPriceMinor) || 0, totalMinor: Number(l.totalMinor) || 0, onSale: !!l.onSale };
  });
  const seller = sellerBlock('fr');
  return {
    v: 1, number: s.number, paymentNumber: s.paymentNumber, placedAt: s.placedAt, concludedAt: s.concludedAt, lang: s.lang,
    seller: { name: seller.name, rows: seller.rows },
    buyer: { name: clean(raw.name, 80), firstName: clean(raw.nameFirst, 60), lastName: clean(raw.nameLast, 60), email: clean(raw.email, 120), phone: clean(raw.phone, 30) },
    delivery: { method: s.o.method, country: s.o.country, line1: clean(raw.address, 120), line2: clean(raw.address2, 120), postcode: clean(raw.postcode, 12), city: clean(raw.city, 60), relay: s.o.method === 'relay' ? clean(raw.relay, 160) : '' },
    lines, subtotalMinor: bill.subtotalMinor, shippingMinor: bill.shippingMinor, shippingFree: !!bill.free, vatBp: Number(bill.vatBp) || 0, vatMinor: Number(bill.vatMinor) || 0, totalMinor: bill.totalMinor,
    payment: s.payment, terms: { version: s.terms.version, hash: s.terms.hash },
  };
}
/** The archive row as a statement of the order's own batch: written only when `paidBy` (the payment's row) carries this
 * call's mark, so a second notice, a second return or a second « Paiement reçu » never writes it again. Run
 * archiveSchema first: a statement on a missing table fails the whole batch. */
export function archiveRow(db: D1, id: string, d: ArchiveDoc, paidBy: { table: string; mark: string }): D1Statement {
  return db.prepare(`INSERT OR IGNORE INTO ${T} (id, number, payment_number, placed_at, concluded_at, email, name, total_minor, doc, keep_until, terms_hash)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ${paidBy.table} WHERE id = ? AND finalizer = ?)`)
    .bind(id, d.number, d.paymentNumber, d.placedAt, d.concludedAt, d.buyer.email.toLowerCase(), d.buyer.name, d.totalMinor, JSON.stringify(d), archiveEnd(d.concludedAt, false), d.terms.hash || null, id, paidBy.mark);
}
// The delivery's steps, as statements of the batch that records them (nothing happens for an order not archived).
/** Handed to the carrier: the copy keeps the first hand-over (`at`), and the end moves to 10 years and
 * DELIVERY_MARGIN_DAYS after this scan (`scan`), never closer: a parcel sent back and out again is delivered after its
 * latest hand-over, not its first. */
export const shippedStatement = (db: D1, id: string, at: string, scan = at) => db.prepare(`UPDATE ${T} SET shipped_at = COALESCE(shipped_at, ?), keep_until = MAX(keep_until, ?) WHERE id = ?`).bind(at, archiveEnd(scan, false), id);
/** Delivered at `at`: the end moves to 10 years after it, never closer. */
export const deliveredStatement = (db: D1, id: string, at: string) => db.prepare(`UPDATE ${T} SET delivered_at = COALESCE(delivered_at, ?), keep_until = MAX(keep_until, ?) WHERE id = ?`).bind(at, archiveEnd(at, true), id);
/** The owner records (or corrects) the day of the delivery: noon UTC of that day, which reads as that day in Paris and in
 * Lahore; the end moves to 10 years after the whole of that day, never closer. */
export const deliveredOnStatement = (db: D1, id: string, day: string) => db.prepare(`UPDATE ${T} SET delivered_at = ?, keep_until = MAX(keep_until, ?) WHERE id = ?`).bind(`${day}T12:00:00.000Z`, archiveEnd(`${day}T23:59:59.999Z`, true), id);
/** Back from the carrier (an undo): neither shipped nor delivered; the end stays. */
export const notShippedStatement = (db: D1, id: string) => db.prepare(`UPDATE ${T} SET shipped_at = NULL, delivered_at = NULL WHERE id = ?`).bind(id);
/** « Delivered » undone: the end stays. */
export const notDeliveredStatement = (db: D1, id: string) => db.prepare(`UPDATE ${T} SET delivered_at = NULL WHERE id = ?`).bind(id);

/** The daily run: deletes the records whose end has passed, then the texts of the terms no record cites any more (once
 * TERMS_GRACE_DAYS have passed since an order was last opened with them). Returns how many records went. */
export async function archivePurge(db: D1, at = new Date()): Promise<number> {
  await archiveSchema(db);
  const r = await db.prepare(`DELETE FROM ${T} WHERE keep_until < ?`).bind(at.toISOString()).run() as { meta?: { changes?: number } };
  await db.prepare(`DELETE FROM ${TT} WHERE last_at < ? AND NOT EXISTS (SELECT 1 FROM ${T} WHERE ${T}.terms_hash = ${TT}.hash)`).bind(new Date(at.getTime() - TERMS_GRACE_DAYS * 864e5).toISOString()).run();
  return Number(r?.meta?.changes) || 0;
}

type Row = { id: string; number: string; payment_number: string; placed_at: string; concluded_at: string; email: string; name: string; total_minor: number; doc: string; shipped_at: string | null; delivered_at: string | null; keep_until: string; terms_hash: string | null };
const parse = (doc: string): ArchiveDoc | null => { try { return JSON.parse(doc) as ArchiveDoc; } catch { return null; } };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day written YYYY-MM-DD (never 2026-02-30). */
const realDay = (s: string) => DAY.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;
const PRIVATE = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' };
const fileName = (number: string) => `commande-${number.replace(/[^\w-]/g, '')}`;
/** The owner's archive, every route behind the owner's sign-in:
 * - GET /api/admin/archive (the latest 50), POST /api/admin/archive {q: order number or e-mail}: the list, with no address;
 * - GET /api/admin/archive/<id>.pdf: the copy to print or to send to the buyer who asks for it;
 * - GET /api/admin/archive/<id>.txt: the same copy as UTF-8 text, every character as typed (another alphabet included);
 * - GET /api/admin/archive/<id>/terms: the terms of sale exactly as the buyer's page showed them;
 * - POST /api/admin/archive/<id>/delivered {date: YYYY-MM-DD}: the day of the delivery, recorded or corrected. */
export async function archiveAdmin(req: Request, env: Env, url: URL): Promise<Response> {
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  const db = env.DB;
  if (!db) return json({ error: 'no database' }, 503);
  const path = url.pathname, list = path === '/api/admin/archive';
  const delivered = /^\/api\/admin\/archive\/([0-9a-f-]{36})\/delivered$/.exec(path);
  // the list is read (GET) or searched (POST); a delivery day is only recorded (POST); a copy or the terms are only read
  if (delivered ? req.method !== 'POST' : req.method !== 'GET' && !(list && req.method === 'POST')) return json({ error: 'method' }, 405);
  await archiveSchema(db);
  if (list) {
    // GET: the 50 latest; POST {q}: a search. The search travels in the body, so a buyer's e-mail never sits in an
    // address (addresses end up in logs); a « q » in the address is not read
    const body = req.method === 'POST' ? await req.json().catch(() => null) as { q?: unknown } | null : null;
    const q = clean(body?.q, 120), cols = `id, number, payment_number, concluded_at, email, name, total_minor, doc, shipped_at, delivered_at, keep_until, EXISTS (SELECT 1 FROM ${TT} WHERE ${TT}.hash = ${T}.terms_hash) AS has_terms`;
    // an e-mail matches whole, whatever its case; an order number matches any part of it (« 2612-0001 »)
    const code = q.toUpperCase().replace(/[^A-Z0-9-]/g, '');
    type Listed = Row & { has_terms: number };
    const rows = !q ? await all<Listed>(db, `SELECT ${cols} FROM ${T} ORDER BY concluded_at DESC LIMIT 50`)
      : q.includes('@') ? await all<Listed>(db, `SELECT ${cols} FROM ${T} WHERE email = ? ORDER BY concluded_at DESC LIMIT 50`, q.toLowerCase())
      : code ? await all<Listed>(db, `SELECT ${cols} FROM ${T} WHERE number LIKE ? OR payment_number LIKE ? ORDER BY concluded_at DESC LIMIT 50`, `%${code}%`, `%${code}%`) : [];
    // the days the owner may record a delivery on: from the conclusion to today (Paris)
    const today = parisDay();
    return json({ today, orders: rows.map(r => {
      const d = parse(r.doc);
      return { id: r.id, number: r.number, paymentNumber: r.payment_number, concludedAt: r.concluded_at, name: r.name, email: r.email, totalMinor: r.total_minor,
        means: d?.payment?.means ?? '', online: !!d?.payment?.online, shippedAt: r.shipped_at, deliveredAt: r.delivered_at, keepUntil: r.keep_until, terms: !!r.has_terms,
        firstDay: parisDay(new Date(r.concluded_at)), deliveredDay: r.delivered_at ? parisDay(new Date(r.delivered_at)) : '' };
    }) });
  }
  if (delivered) {
    // the parcel arrived on that day: recorded or corrected here at any time, also once the workshop has dropped the order
    // (its « Delivered » lasts 30 days); never before the sale was concluded, never a day to come
    const body = await req.json().catch(() => null) as { date?: unknown } | null, day = String(body?.date ?? '');
    const [r] = await all<Pick<Row, 'id' | 'concluded_at'>>(db, `SELECT id, concluded_at FROM ${T} WHERE id = ?`, delivered[1]);
    if (!r) return json({ error: 'not found' }, 404);
    if (!realDay(day) || day < parisDay(new Date(r.concluded_at)) || day > parisDay()) return json({ error: 'date' }, 400);
    await deliveredOnStatement(db, r.id, day).run();
    const [now] = await all<Pick<Row, 'delivered_at' | 'keep_until'>>(db, `SELECT delivered_at, keep_until FROM ${T} WHERE id = ?`, r.id);
    return json({ ok: true, deliveredAt: now.delivered_at, keepUntil: now.keep_until });
  }
  const terms = /^\/api\/admin\/archive\/([0-9a-f-]{36})\/terms$/.exec(path);
  if (terms) {
    const [r] = await all<Pick<Row, 'number' | 'placed_at' | 'terms_hash'> & { html: string | null; version: string | null }>(db,
      `SELECT a.number, a.placed_at, a.terms_hash, t.html, t.version FROM ${T} a LEFT JOIN ${TT} t ON t.hash = a.terms_hash WHERE a.id = ?`, terms[1]);
    if (!r || !r.html || !r.terms_hash) return json({ error: 'not found' }, 404);
    // our own text (legal-text.ts), served under a policy that runs nothing; its fingerprint checked again as it is read
    return new Response(termsCopyHtml({ number: r.number, placedAt: r.placed_at, version: r.version || '', hash: r.terms_hash, html: r.html, intact: (await sha256(r.html)) === r.terms_hash }), {
      headers: { 'content-type': 'text/html; charset=utf-8', ...PRIVATE, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" } });
  }
  const one = /^\/api\/admin\/archive\/([0-9a-f-]{36})\.(pdf|txt)$/.exec(path);
  if (one) {
    const [r] = await all<Row>(db, `SELECT * FROM ${T} WHERE id = ?`, one[1]);
    const d = r ? parse(r.doc) : null;
    if (!r || !d) return json({ error: 'not found' }, 404);
    const o = { keepUntil: r.keep_until, shippedAt: r.shipped_at, deliveredAt: r.delivered_at };
    if (one[2] === 'txt') return new Response(archiveText(d, o), { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': `attachment; filename="${fileName(r.number)}.txt"`, ...PRIVATE } });
    const pdf = archivePdf(d, o), bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
    return new Response(bytes, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${fileName(r.number)}.pdf"`, ...PRIVATE } });
  }
  return json({ error: 'not found' }, 404);
}
