// Online payment through Stripe Checkout (the payment page Stripe hosts), from 18 Dec 2026: a bank card, Apple Pay or
// Google Pay (PayPal once it is on), exactly the means config/payment-means.ts lists.
// 1. POST /api/checkout: the shop sends the basket and the delivery address (the same form as a demonstration order,
//    worker/workshop.ts). Every line is checked against the live catalogue and priced here with the day's offers and the
//    owners' delivery table (worker/delivery.ts priceShipment); the browser's figures never count. A Checkout Session is
//    made for exactly that bill and the shopper goes to Stripe's page. Basket and address wait in `payments` (status
//    'open') until Stripe says the money is in.
// 2. The paid basket becomes the real order exactly once: the workshop order, the parcel with its four papers and the
//    team's alert, in one transaction, by whichever comes first: Stripe's signed notice (POST /api/stripe/webhook) or the
//    shopper's return to the shop (GET /api/checkout/status asks Stripe). The order's id is the payment's id, every row is
//    INSERT OR IGNORE and the alert waits for this call's own mark, so a second notice changes nothing.
// 3. Refunds and disputes made in Stripe's dashboard come back as notices and show in the back office (Paiements,
//    GET /api/admin/payments, and on the parcel's card).
// 4. A session nobody paid expires after about 30 minutes (Stripe's notice, or the sweep here): its address is erased.
// 5. Every order records the version of the terms of sale the shopper accepted (cgv), and a real order of 120 € or more
//    also the fingerprint of their exact text as its page showed them (cgv_hash, the text kept once beside the archive);
//    it is archived for 10 years after its delivery in the same batch that makes it (worker/order-archive.ts, L213-1).
// Keys: STRIPE_SECRET_KEY (sk_live_… or a sandbox's sk_test_…) and STRIPE_WEBHOOK_SECRET (whsec_…; several, comma
// separated, while two endpoints overlap) are Worker secrets that Abdullah sets himself, never in the repository. A test
// key never takes money: its orders are demonstration orders (demo = 1) and never count as sales.
import { json, type Env, type Ctx, type D1 } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { clean, variants, soldOutLines, soldOutMessage, workshopOrder, workshopSchema, orderRow, freeNumber, ipKey, alertTeam } from './workshop.ts';
import type { WLine } from './workshop.ts';
import { priceShipment, publicDelivery, shipmentRows, printDemo, schema as deliverySchema, EVENTS_TABLE, SHIPMENTS_TABLE, type ShipPrice } from './delivery.ts';
import { shopSettings } from './shop.ts';
import { payMethodOf } from '../config/payment-means.ts';
import { maxCutCm } from '../core/cut.ts';
import { stripeMode, checkoutMode } from '../config/legal.ts';
import { CGV_VERSION, cgvHtml } from '../views/legal-text.ts';
import { PAYMENTS, type Payment } from '../core/invoice-doc.ts';
import { meansFr } from '../core/order-archive.ts';
import { archiveDoc, archiveRow, archiveSchema, recordTerms, toArchive } from './order-archive.ts';
import fr from '../i18n/fr.ts';
import { factsFrom, purchaseEventId } from '../core/meta.ts';

export type StripeEnv = Env & { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; /** tests and the local server only */ STRIPE_API?: string };
export type StripeMode = 'live' | 'test';
export { stripeMode, checkoutMode };

const T = 'payments', EV = 'stripe_events';
/** Stripe's API version, fixed so a change on Stripe's side never changes what this code sends or reads. */
export const STRIPE_VERSION = '2025-03-31.basil';
const SESSION_MINUTES = 31; // Stripe allows 30 minutes to 24 hours
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCALES: Record<string, string> = { fr: 'fr', en: 'en', es: 'es', de: 'de', it: 'it' }; // Stripe has no Arabic page
const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const all = async <T>(db: D1, q: string, ...v: unknown[]) => ((await db.prepare(q).bind(...v).all()) as { results: T[] }).results;
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();

export type PayRow = { id: string; number: string; created_at: string; updated_at: string; status: 'open' | 'pending' | 'paid' | 'expired' | 'failed' | 'request' | 'cancelled'; livemode: number; session_id: string | null; url: string | null; expires_at: string | null;
  payment_intent: string | null; method: string | null; amount_minor: number; currency: string; paid_minor: number | null; paid_at: string | null; refunded_minor: number; refunded_at: string | null; disputed: number; note: string | null;
  ip: string | null; lang: string | null; basket: string | null; wo: string | null; price: string | null;
  /** the version of the terms of sale accepted with the order (legal-text.ts CGV_VERSION); null before it was recorded */
  cgv: string | null;
  /** an order the archive will keep: the SHA-256 of the exact terms its page showed, kept in worker/order-archive.ts
   * TERMS_TABLE (null for a smaller or a test order, and before the text was kept) */
  cgv_hash: string | null };

const ready = new WeakSet<object>();
export async function paymentsSchema(db: D1) {
  if (ready.has(db)) return;
  // id: the order's own id (a random UUID), shared by the workshop order and the parcel; number: CMD-YYMM-NNNN, by month
  await db.exec(`CREATE TABLE IF NOT EXISTS ${T} (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, month TEXT NOT NULL, seq INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL, livemode INTEGER NOT NULL, session_id TEXT UNIQUE, url TEXT, expires_at TEXT, payment_intent TEXT, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'eur', paid_minor INTEGER, paid_at TEXT, finalizer TEXT, refunded_minor INTEGER NOT NULL DEFAULT 0, refunded_at TEXT, disputed INTEGER NOT NULL DEFAULT 0, note TEXT, ip TEXT, lang TEXT, basket TEXT, wo TEXT, price TEXT, cgv TEXT, cgv_hash TEXT, method TEXT)`);
  // a table made before the terms (cgv, cgv_hash) or the means of payment (method: what the buyer paid with,
  // config/payment-means.ts) were recorded gains their columns (its earlier rows stay without them). Two isolates
  // can both find a column missing and both add it: the second one's « duplicate column » is that same column, already
  // there, never a failed request (review of 19 Dec 2026); any other error still fails
  const have = new Set((await all<{ name: string }>(db, `PRAGMA table_info(${T})`)).map(c => c.name));
  for (const col of ['cgv', 'cgv_hash', 'method']) {
    if (!have.has(col)) await db.exec(`ALTER TABLE ${T} ADD COLUMN ${col} TEXT`).catch((e: Error) => { if (!/duplicate column/i.test(String(e?.message))) throw e; });
  }
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_pi ON ${T} (payment_intent)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${T}_created ON ${T} (created_at)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS ${EV} (id TEXT PRIMARY KEY, type TEXT NOT NULL, at TEXT NOT NULL)`);
  ready.add(db);
}
const rowById = async (db: D1, id: string) => (await all<PayRow>(db, `SELECT * FROM ${T} WHERE id = ?`, id))[0] || null;

// ---------- Stripe's API (form-encoded, as Stripe expects) ----------
export class StripeError extends Error {
  status: number; type: string;
  constructor(status: number, type: string, message: string) { super(message); this.status = status; this.type = type; }
}
/** Nested parameters the way Stripe reads them: line_items[0][price_data][currency]=eur. */
export function stripeForm(o: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (x && typeof x === 'object' ? stripeForm(x as Record<string, unknown>, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === 'object') stripeForm(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}
async function stripe<R>(env: StripeEnv, method: 'GET' | 'POST', path: string, params?: Record<string, unknown>, idem?: string, ms = 15_000): Promise<R> {
  const base = (env.STRIPE_API || 'https://api.stripe.com').replace(/\/+$/, '');
  const q = method === 'GET' && params ? `?${stripeForm(params)}` : '';
  const r = await fetch(`${base}/v1/${path}${q}`, {
    method,
    headers: { authorization: `Bearer ${String(env.STRIPE_SECRET_KEY || '').trim()}`, 'stripe-version': STRIPE_VERSION, ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(idem ? { 'idempotency-key': idem } : {}) },
    body: method === 'POST' ? stripeForm(params || {}).toString() : undefined,
    signal: AbortSignal.timeout(ms),
  });
  const j = await r.json().catch(() => ({})) as R & { error?: { type?: string; message?: string } };
  // never the key: only Stripe's own error type and message
  if (!r.ok) throw new StripeError(r.status, j.error?.type || 'api_error', String(j.error?.message || `HTTP ${r.status}`).slice(0, 200));
  return j;
}

// ---------- Stripe's signature on its notices ----------
const enc = new TextEncoder();
function sameText(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
/** Stripe-Signature: t=<seconds>,v1=<HMAC-SHA256 hex of "t.payload" with the endpoint's whsec_ secret>; 5 minutes of
 * tolerance against a replayed notice. */
export async function verifySignature(payload: string, header: string | null, secrets: string[], nowSec = Math.floor(Date.now() / 1000), tolerance = 300): Promise<boolean> {
  if (!header || !secrets.length) return false;
  const parts = header.split(',').map(x => { const i = x.indexOf('='); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; });
  const t = Number(parts.find(([k]) => k === 't')?.[1]), sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!Number.isInteger(t) || !sigs.length || Math.abs(nowSec - t) > tolerance) return false;
  for (const s of secrets) {
    const key = await crypto.subtle.importKey('raw', enc.encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
    if (sigs.some(v => sameText(v, mac))) return true;
  }
  return false;
}

// ---------- the session: exactly the server's bill ----------
type BillLine = ShipPrice['bill']['lines'][number];
const metres = (cm: number) => `${(cm / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m`;
/** Stripe's lines for the bill: per metre (or per piece) when that is exact, else the line's total once; the delivery as
 * its own line. Their sum is always the bill's total (checked before the session is made). */
export function sessionLines(bill: ShipPrice['bill'], method: string) {
  const out = bill.lines.map((l: BillLine) => {
    const per = l.unit === 'm' ? (l.qty % 100 === 0 ? l.qty / 100 : 0) : l.qty;
    const exact = per >= 1 && per * l.unitPriceMinor === l.totalMinor;
    // the length always shows: "2 m" in the quantity when it is exact per metre, else in the line's text
    const what = l.unit === 'm' ? (exact ? 'au mètre' : metres(l.qty)) : exact ? '' : `${l.qty} pièce(s)`;
    return { quantity: exact ? per : 1, price_data: { currency: 'eur', unit_amount: exact ? l.unitPriceMinor : l.totalMinor, product_data: { name: clean(l.name, 120) || 'Tissu', description: clean([l.detail, what].filter(Boolean).join(' · '), 300) || undefined } } };
  });
  if (bill.shippingMinor > 0) out.push({ quantity: 1, price_data: { currency: 'eur', unit_amount: bill.shippingMinor, product_data: { name: `Livraison · ${(fr as Record<string, string>)[`co.ship.${method}`] || method}`, description: undefined } } });
  return out;
}
const sumLines = (ls: ReturnType<typeof sessionLines>) => ls.reduce((a, l) => a + l.quantity * l.price_data.unit_amount, 0);
/** A path of the shop to come back to (the checkout page the shopper left), never another site. */
const backPath = (v: unknown) => { const p = String(v || ''); return /^\/[a-z]{2}\/[\w\-/]{1,60}\/?$/.test(p) && !p.includes('//') ? p : '/fr/commande/'; };
const yymm = (iso: string) => { const p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: '2-digit', month: '2-digit' }).formatToParts(new Date(iso)); return `${p.find(x => x.type === 'year')!.value}${p.find(x => x.type === 'month')!.value}`; };

/** The terms of sale as the shop's legal page shows them now: the deployed text with the owner's live delivery settings and
 * longest cut, the same words worker/live-page.ts writes into the baked page (cgvHtml with the same settings), kept once in
 * the archive's table of texts (worker/order-archive.ts recordTerms). Their SHA-256, or null when they cannot be read: the
 * order goes on, with its version. */
export async function termsShown(env: StripeEnv, db: D1, maxMetres: number | undefined, at: string): Promise<string | null> {
  try {
    const d = await publicDelivery(env);
    if (!d) return null;
    return await recordTerms(db, cgvHtml({ lang: 'fr', shop: { maxMetres }, delivery: { settings: d.settings, prices: [] } }), CGV_VERSION, at);
  } catch (e) { console.error('terms of sale not kept', (e as Error)?.name); return null; }
}
async function openSession(req: Request, env: StripeEnv, ctx: Ctx, db: D1, mode: StripeMode | 'request'): Promise<Response> {
  if (!sameOrigin(req) || !/^application\/json\b/i.test(req.headers.get('content-type') || '')) return json({ error: 'forbidden' }, 403);
  const text = await req.text();
  if (text.length > 16_000) return json({ error: 'too large' }, 413);
  let raw: Record<string, unknown> & { lines?: { v?: unknown; q?: unknown }[] };
  try { raw = JSON.parse(text || '{}'); } catch { return json({ error: 'bad request' }, 400); }
  const key = KEY.test(String(raw.key || '')) ? String(raw.key).toLowerCase() : '';
  if (!key) return json({ error: 'key' }, 400);
  // the same key again (a double click, a retried request): the same session, never a second one
  const known = await rowById(db, key);
  if (known) {
    if (known.status === 'paid') return json({ paid: true, number: known.number });
    if (known.status === 'request') return json({ request: true, number: known.number });
    if (known.status === 'open' && known.url && known.expires_at && known.expires_at > ago(-60_000)) return json({ url: known.url, number: known.number });
    return json({ error: known.status === 'pending' ? 'pending' : 'expired' }, 409);
  }
  const ip = await ipKey(req, env);
  const [{ n }] = await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${T} WHERE ip = ? AND created_at > ?`, ip, ago(3600e3));
  if (n >= 20) return json({ error: 'slow down' }, 429);
  const byVariant = await variants(env, req.url);
  const out = soldOutLines(raw, byVariant);
  if (out.length) return json({ error: 'sold_out', variants: out, message: soldOutMessage(out, byVariant) }, 409);
  const shop = await shopSettings(env).catch(() => null);
  const o = workshopOrder(raw, byVariant, maxCutCm(shop?.maxMetres));
  const asked = Array.isArray(raw.lines) ? raw.lines.length : 0;
  // a line the server would drop (withdrawn, a cut it refuses): never charge another basket than the one shown
  if (!o || o.lines.length !== asked) return json({ error: 'cart_invalid' }, 409);
  const email = clean(raw.email, 120);
  if (!EMAIL.test(email)) return json({ error: 'email' }, 400);
  // an order request: the team calls the shopper back, so the phone has to be one
  if (mode === 'request' && clean(raw.phone, 30).replace(/\D/g, '').length < 8) return json({ error: 'phone' }, 400);
  const at = now(), sp = await priceShipment(env, db, req.url, raw, o, byVariant, at);
  if (!sp) return json({ error: 'address' }, 400);
  if (sp.items !== asked) return json({ error: 'cart_invalid' }, 409);
  // no price in the owners' table for this delivery: the shopper is told, nothing is charged
  if (!sp.quoted) return json({ error: 'no_delivery_price' }, 409);
  const lines = sessionLines(sp.bill, o.method), total = sp.bill.totalMinor;
  if (sumLines(lines) !== total || total < 50 || total > 1_000_000) return json({ error: 'amount' }, 400);
  const lang = /^(fr|en|es|de|it|ar)$/.test(String(raw.lang)) ? String(raw.lang) : 'fr', month = yymm(at);
  // the number: CMD-<yymm>-<n> (« commande »), the month's next one, taken in the same statement that writes the row; apart
  // from the item numbers (AT-…) and the invoice numbers (AT-2026-0001)
  // cgv: the version of the terms of sale on the page the shopper accepted them on (this build's legal text); cgv_hash, for
  // an order the archive will keep: their exact text as the shop's legal page shows it now, kept once (termsShown)
  const terms = toArchive(total, mode === 'test' ? 1 : 0) ? await termsShown(env, db, shop?.maxMetres, at) : null;
  const ins = async () => run(db, `INSERT INTO ${T} (id, number, month, seq, created_at, updated_at, status, livemode, amount_minor, currency, ip, lang, basket, wo, price, cgv, cgv_hash)
    SELECT ?, printf('CMD-%s-%04d', ?, COALESCE(MAX(seq), 0) + 1), ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ?, ?, 'eur', ?, ?, ?, ?, ?, ?, ? FROM ${T} WHERE month = ?`,
    key, month, month, at, at, mode === 'request' ? 'request' : 'open', mode === 'test' ? 0 : 1, total, ip, lang, text, JSON.stringify(o), JSON.stringify(sp), CGV_VERSION, terms, month);
  try { await ins(); } catch { await ins(); } // two shoppers in the same instant: the second takes the next number
  const row = (await rowById(db, key))!;
  // the buyer's advertising choice, kept with the order for Meta's Conversions API (worker/meta-capi.ts): hashed contact
  // data only for a buyer who accepted the advertising category, nothing else otherwise; never fails the checkout
  await import('./meta-capi.ts').then(M => M.capture(db, req, raw, key, `${new URL(req.url).origin}${backPath(raw.back)}`)).catch(() => undefined);
  // no card payment yet: the request waits in the back office (Payments) until the team has arranged the payment with the
  // shopper on WhatsApp or by phone; nothing is cut, packed or printed before the owner's « Paiement reçu » (adminAct)
  if (mode === 'request') {
    // the team sees it at once, with no e-mail or phone push needed: a toast and a bar in every open back office
    // (/api/delivery/alerts) and a banner with a chime on the workshop screen (/api/screen/orders); town and total only
    await deliverySchema(db).then(() => run(db, `INSERT INTO ${EVENTS_TABLE} (at, kind, number, by, detail) VALUES (?, 'request', ?, 'Shop', ?)`,
      at, row.number, `${clean(String((o as { city?: unknown }).city || ''), 60)} · ${(total / 100).toFixed(2).replace('.', ',')} €`)).catch(() => undefined);
    ctx.waitUntil(alertTeam(env, db, new URL(req.url).origin));
    // the back office's order notifications on the team's phones, once per request (worker/team-push.ts), after this answer
    ctx.waitUntil(import('./team-push.ts').then(P => P.notifyDevices(env, P.requestEvent({ id: key, number: row.number, totalMinor: total, items: o.lines.length }), new URL(req.url).origin)).catch(() => undefined));
    ctx.waitUntil(sweep(env, db));
    // the shopper's acknowledgement, after this answer (worker/order-mail.ts)
    ctx.waitUntil(import('./order-mail.ts').then(M => M.orderMailAfterRequest(env, key)).catch(e => console.error('order request e-mail not started', (e as Error)?.name)));
    return json({ request: true, number: row.number });
  }
  const back = new URL(backPath(raw.back), req.url), origin = back.origin;
  const done = `${origin}${back.pathname}?paid=${key}`, cancel = `${origin}${back.pathname}?unpaid=${key}`;
  const expires = Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60;
  try {
    const s = await stripe<{ id: string; url: string; expires_at: number }>(env, 'POST', 'checkout/sessions', {
      mode: 'payment', client_reference_id: key, customer_email: email, locale: LOCALES[lang] || 'auto', submit_type: 'pay',
      line_items: lines, success_url: done, cancel_url: cancel, expires_at: expires,
      metadata: { order_id: key, number: row.number },
      // no receipt_email (Owner, 27 Dec 2026): Stripe must never mail its own « Receipt from Avenue Tissu », which shows no
      // VAT; the buyer gets only the shop's confirmation with our invoice (worker/order-mail.ts). Stripe's Dashboard setting
      // « Successful payments » e-mails to customers is to be switched off by the owner (docs/GO_LIVE.md)
      payment_intent_data: { description: `Avenue Tissu · commande ${row.number}`, metadata: { order_id: key, number: row.number } },
    }, `checkout-${key}`);
    await run(db, `UPDATE ${T} SET session_id = ?, url = ?, expires_at = ?, updated_at = ? WHERE id = ?`, s.id, s.url, new Date((s.expires_at || expires) * 1000).toISOString(), now(), key);
    ctx.waitUntil(sweep(env, db));
    return json({ url: s.url, number: row.number });
  } catch (e) {
    // Stripe refused or did not answer: nothing was charged; the row goes, its address with it
    await run(db, `UPDATE ${T} SET status = 'failed', basket = NULL, note = ?, updated_at = ? WHERE id = ? AND status = 'open'`, `session refused: ${String((e as Error).message).slice(0, 160)}`, now(), key);
    console.log('stripe session failed', (e as StripeError).status || 0, (e as StripeError).type || '', String((e as Error).message).slice(0, 160));
    return json({ error: 'payment_unavailable' }, 502);
  }
}

// ---------- the paid basket becomes the order, once ----------
type Session = { id?: string; client_reference_id?: string | null; metadata?: Record<string, string> | null; payment_status?: string; status?: string; amount_total?: number | null; currency?: string | null; payment_intent?: string | { id: string } | null; livemode?: boolean };
const piOf = (s: { payment_intent?: string | { id: string } | null }) => (typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id) || null;
/** What the buyer paid with (a bank card, Apple Pay, Google Pay, PayPal: config/payment-means.ts), asked of Stripe once
 * the money is in, for the bill in the parcel and the back office. Never holds up the order: a slow or failed answer, or an
 * order request settled outside the site (no payment intent), leaves it unnamed. */
async function paidWith(env: StripeEnv, s: Session): Promise<string | null> {
  const pi = piOf(s);
  if (!pi || !stripeMode(env)) return null;
  const p = await stripe<{ latest_charge?: unknown }>(env, 'GET', `payment_intents/${encodeURIComponent(pi)}`, { expand: ['latest_charge'] }, undefined, 5_000).catch(() => null);
  return payMethodOf(p?.latest_charge);
}
/** 'paid' when this call made the order, 'already' when an earlier one did, or why nothing was made. `outside`: an order
 * request whose payment the owner settled with the shopper outside the site, and by what means (adminAct). */
export async function finalize(env: StripeEnv, db: D1, s: Session, origin: string, ctx?: Ctx, outside?: { means: Payment }): Promise<'paid' | 'already' | 'unknown' | 'mode' | 'unpaid'> {
  const id = String(s.client_reference_id || s.metadata?.order_id || '');
  const row = KEY.test(id) ? await rowById(db, id) : null;
  if (!row) return 'unknown'; // a payment made outside the shop's checkout (a payment link): nothing to prepare here
  if (row.status === 'paid') return 'already';
  if (!!row.livemode !== !!s.livemode) return 'mode';
  if (s.payment_status !== 'paid' && s.payment_status !== 'no_payment_required') {
    // the page is done but the bank confirms later (a delayed method): the basket waits for Stripe's next notice
    if (s.status === 'complete') await run(db, `UPDATE ${T} SET status = 'pending', payment_intent = COALESCE(?, payment_intent), updated_at = ? WHERE id = ? AND status = 'open'`, piOf(s), now(), id);
    return 'unpaid';
  }
  const at = now(), mark = crypto.randomUUID(), demo: 0 | 1 = s.livemode ? 0 : 1, paid = Math.round(Number(s.amount_total)), cur = String(s.currency || '').toLowerCase();
  const odd = paid !== row.amount_minor || cur !== 'eur' ? `Stripe a encaissé ${paid} ${cur} pour une facture de ${row.amount_minor} eur : vérifier avant d’expédier` : '';
  const method = outside ? null : await paidWith(env, s);
  if (!row.basket || !row.wo || !row.price) {
    // paid after its basket was erased (should never happen: Stripe ends a session long before the sweep)
    await run(db, `UPDATE ${T} SET status = 'paid', paid_at = ?, paid_minor = ?, payment_intent = COALESCE(?, payment_intent), method = COALESCE(?, method), updated_at = ?, note = ? WHERE id = ? AND status <> 'paid'`, at, paid, piOf(s), method, at, 'payé sans panier enregistré : contacter le client ou rembourser', id);
    return 'paid';
  }
  const basket = JSON.parse(row.basket), sp = JSON.parse(row.price) as ShipPrice, wo = JSON.parse(row.wo) as NonNullable<ReturnType<typeof workshopOrder>>;
  await Promise.all([workshopSchema(db), deliverySchema(db), archiveSchema(db)]);
  const held = demo ? !(await printDemo(db)) : false, number = await freeNumber(db, row.number), o = { ...wo, number };
  const note = [moneyNote(row), sp.note, odd].filter(Boolean).join(' · ') || null;
  // the written record of a real order of 120 € or more (L213-1, D213-1): frozen now, kept 10 years after its delivery
  // (worker/order-archive.ts). The sale is concluded now: a card payment Stripe confirms, or an order request whose payment
  // the owner records (terms of sale, art. 4: « la vente est conclue à la réception du paiement »). A Stripe test key
  // takes no money: no contract, nothing archived.
  const keep = toArchive(sp.bill.totalMinor, demo) ? archiveDoc({ raw: basket, o, sp, number, paymentNumber: row.number, placedAt: row.created_at, concludedAt: at, lang: row.lang || 'fr',
    payment: outside ? { means: outside.means, online: false, reference: '', paidMinor: paid, currency: cur || 'eur' } : { means: method === 'paypal' ? 'paypal' : 'card', online: true, ...(method ? { method } : {}), reference: piOf(s) || row.payment_intent || '', paidMinor: paid, currency: cur || 'eur' },
    terms: { version: row.cgv || null, hash: row.cgv_hash || null } }) : null;
  const res = await db.batch([
    // this call's mark on the payment: only one call ever changes 'open' to 'paid'
    db.prepare(`UPDATE ${T} SET status = 'paid', paid_at = ?, paid_minor = ?, payment_intent = COALESCE(?, payment_intent), method = COALESCE(?, method), session_id = COALESCE(session_id, ?), finalizer = ?, basket = NULL, updated_at = ?, note = COALESCE(?, note) WHERE id = ? AND status <> 'paid'`)
      .bind(at, paid, piOf(s), method, s.id || null, mark, at, odd || null, id),
    orderRow(db, o, row.ip || '', id, at, demo),
    ...shipmentRows(db, basket, o, id, number, at, sp, demo, held, note),
    // the team's alert only from the call that made the order
    db.prepare(`INSERT INTO ${EVENTS_TABLE} (at, kind, number, by, detail) SELECT ?, 'order', ?, '', ? WHERE EXISTS (SELECT 1 FROM ${T} WHERE id = ? AND finalizer = ?)`)
      .bind(at, number, clean(o.city || o.country, 200), id, mark),
    // the archived record, likewise only from the call that made the order
    ...(keep ? [archiveRow(db, id, keep, { table: T, mark })] : []),
  ]) as { meta?: { changes?: number } }[];
  const won = Number(res[0]?.meta?.changes) === 1;
  if (won) { const p = alertTeam(env, db, origin); if (ctx) ctx.waitUntil(p); else await p; }
  // the back office's order notifications on the team's phones (worker/team-push.ts): only from the call that made the order,
  // and once per order whatever calls follow (team_push_sent); after this answer, never a reason to fail Stripe's webhook
  if (won) {
    const p = import('./team-push.ts').then(P => P.notifyDevices(env, P.orderEvent({ id, number, totalMinor: paid, items: o.lines.length, test: !!demo }), origin)).catch(() => undefined);
    if (ctx) ctx.waitUntil(p); else await p;
  }
  // the buyer's e-mail (worker/order-mail.ts): a real order only, from the call that made it, after this answer has gone
  // (ctx.waitUntil), every error caught there; a missing one is made by the 30-minute run
  if (won && !demo) {
    const mail = import('./order-mail.ts').then(M => M.orderMailAfterPay(env, id, outside ? { means: outside.means } : {})).catch(e => console.error('order e-mail not started', (e as Error)?.name));
    if (ctx) ctx.waitUntil(mail); else await mail;
  }
  // the sale for the Facebook and Instagram ads (worker/meta-capi.ts): from the call that made the order, after this answer,
  // once per order (its row's claim); only for a buyer who accepted advertising at checkout, and only with META_CAPI_TOKEN
  if (won) {
    const capi = import('./meta-capi.ts').then(M => M.purchaseAfterPay(env, db, { id, demo: !!demo, paidMinor: paid, lines: o.lines })).catch(() => undefined);
    if (ctx) ctx.waitUntil(capi); else await capi;
  }
  return won ? 'paid' : 'already';
}

/** Refunds made in Stripe's dashboard: the total refunded so far (Stripe sends the running total, so a repeat is harmless). */
async function refunded(env: StripeEnv, db: D1, ch: { payment_intent?: string | { id: string } | null; amount_refunded?: number; livemode?: boolean }) {
  const pi = piOf(ch);
  if (!pi) return;
  let id = (await all<{ id: string }>(db, `SELECT id FROM ${T} WHERE payment_intent = ?`, pi))[0]?.id;
  if (!id) {
    // the refund's notice came before the payment's: Stripe's own record names the order
    const p = await stripe<{ metadata?: Record<string, string> }>(env, 'GET', `payment_intents/${encodeURIComponent(pi)}`).catch(() => null);
    id = KEY.test(String(p?.metadata?.order_id || '')) ? String(p!.metadata!.order_id) : '';
    if (!id) return;
    await run(db, `UPDATE ${T} SET payment_intent = ? WHERE id = ? AND payment_intent IS NULL`, pi, id);
  }
  const amount = Math.max(0, Math.round(Number(ch.amount_refunded) || 0)), at = now();
  await run(db, `UPDATE ${T} SET refunded_minor = MAX(refunded_minor, ?), refunded_at = ?, updated_at = ? WHERE id = ?`, amount, at, at, id);
  await parcelNote(db, id);
}
const euro = (m: number) => `${(m / 100).toFixed(2).replace('.', ',')} €`;
/** What the packer must know about the money before the parcel leaves: a refund or a dispute made in Stripe. */
const moneyNote = (r: Pick<PayRow, 'refunded_minor' | 'paid_minor' | 'amount_minor' | 'disputed'>) => [
  r.refunded_minor > 0 ? (r.refunded_minor >= (r.paid_minor ?? r.amount_minor) ? `REMBOURSÉ (${euro(r.refunded_minor)}) dans Stripe : ne pas expédier` : `Remboursé en partie (${euro(r.refunded_minor)}) dans Stripe : vérifier avant d’expédier`) : '',
  r.disputed ? 'Paiement CONTESTÉ : vérifier dans Stripe avant d’expédier' : ''].filter(Boolean).join(' · ');
/** The parcel's card on the print station says it too (its note), so nobody packs a refunded order without checking. */
async function parcelNote(db: D1, id: string) {
  const r = await rowById(db, id);
  if (!r || r.status !== 'paid' || !r.price) return;
  const sp = JSON.parse(r.price) as ShipPrice;
  await deliverySchema(db);
  await run(db, `UPDATE ${SHIPMENTS_TABLE} SET note = ? WHERE id = ?`, [moneyNote(r), sp.note, r.note].filter(Boolean).join(' · ') || null, id);
}
const closeRow = (db: D1, id: string, status: 'expired' | 'failed') => run(db, `UPDATE ${T} SET status = ?, basket = NULL, updated_at = ? WHERE id = ? AND status IN ('open', 'pending')`, status, now(), id);
/** Unpaid sessions older than two hours lose their address (Stripe ends them after about 30 minutes); a payment still
 * waiting for its bank after 15 days too (Stripe's notice of the outcome comes long before); an order request nobody
 * confirmed in REQUEST_DAYS days too. */
export const REQUEST_DAYS = 30;
export const sweep = (_env: StripeEnv, db: D1) => run(db, `UPDATE ${T} SET status = CASE status WHEN 'pending' THEN 'failed' ELSE 'expired' END, basket = NULL, updated_at = ?
  WHERE (status = 'open' AND created_at < ?) OR (status = 'pending' AND created_at < ?) OR (status = 'request' AND created_at < ?)`, now(), ago(2 * 3600e3), ago(15 * 864e5), ago(REQUEST_DAYS * 864e5)).catch(() => null)
  // a never-paid order's Meta capture goes with it (worker/meta-capi.ts purge)
  .then(() => import('./meta-capi.ts').then(M => M.purge(db, T))).catch(() => null);

async function webhook(req: Request, env: StripeEnv, ctx: Ctx, db: D1, origin: string): Promise<Response> {
  const secrets = String(env.STRIPE_WEBHOOK_SECRET || '').split(',').map(s => s.trim()).filter(s => /^whsec_\w{10,}$/.test(s));
  if (!secrets.length) return json({ error: 'not configured' }, 503);
  const payload = await req.text();
  if (payload.length > 512_000) return json({ error: 'too large' }, 413);
  if (!(await verifySignature(payload, req.headers.get('stripe-signature'), secrets))) return json({ error: 'bad signature' }, 400);
  let ev: { id?: string; type?: string; livemode?: boolean; data?: { object?: Record<string, unknown> } };
  try { ev = JSON.parse(payload); } catch { return json({ error: 'bad payload' }, 400); }
  const o = (ev.data?.object || {}) as Record<string, unknown>, type = String(ev.type || '');
  if (ev.id && (await all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${EV} WHERE id = ?`, ev.id))[0].n) return json({ ok: true, repeated: true });
  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') await finalize(env, db, o as Session, origin, ctx);
  else if (type === 'checkout.session.expired' || type === 'checkout.session.async_payment_failed') {
    const id = String(o.client_reference_id || (o.metadata as Record<string, string> | undefined)?.order_id || '');
    if (KEY.test(id)) await closeRow(db, id, type === 'checkout.session.expired' ? 'expired' : 'failed');
  } else if (type === 'charge.refunded') await refunded(env, db, o);
  else if (type === 'charge.dispute.created') {
    const pi = piOf(o as { payment_intent?: string });
    if (pi) {
      await run(db, `UPDATE ${T} SET disputed = 1, updated_at = ? WHERE payment_intent = ?`, now(), pi);
      for (const { id } of await all<{ id: string }>(db, `SELECT id FROM ${T} WHERE payment_intent = ?`, pi)) await parcelNote(db, id);
    }
  }
  // kept only once handled, so a notice that failed half-way comes again (every step above can run twice)
  if (ev.id) await run(db, `INSERT OR IGNORE INTO ${EV} (id, type, at) VALUES (?, ?, ?)`, ev.id, type.slice(0, 60), now());
  ctx.waitUntil(run(db, `DELETE FROM ${EV} WHERE at < ?`, ago(30 * 864e5)).catch(() => null));
  return json({ ok: true });
}

/** The shopper's return from Stripe: the payment's state, asking Stripe when the notice has not come yet. */
async function status(env: StripeEnv, ctx: Ctx, db: D1, id: string, origin: string): Promise<Response> {
  let row = KEY.test(id) ? await rowById(db, id) : null;
  if (!row) return json({ status: 'unknown' }, 404);
  if ((row.status === 'open' || row.status === 'pending') && row.session_id && stripeMode(env)) {
    const s = await stripe<Session>(env, 'GET', `checkout/sessions/${encodeURIComponent(row.session_id)}`).catch(() => null);
    if (s?.payment_status === 'paid' || s?.payment_status === 'no_payment_required') await finalize(env, db, { ...s, client_reference_id: id }, origin, ctx);
    else if (s?.status === 'expired') await closeRow(db, id, 'expired');
    row = (await rowById(db, id))!;
  }
  // a real paid order: the facts and the event id of its Purchase, exactly as the Conversions API sends them, so the
  // confirmation page's Meta Pixel (client/meta-pixel.ts) and the Worker describe the same sale and Meta counts it once
  let purchase: (ReturnType<typeof factsFrom> & { eventId: string }) | undefined;
  if (row.status === 'paid' && row.livemode) {
    let lines: { sku?: string }[] = [];
    try { lines = row.wo ? (JSON.parse(row.wo) as { lines?: { sku?: string }[] }).lines || [] : []; } catch { /* no lines */ }
    purchase = { eventId: purchaseEventId(id), ...factsFrom(row.paid_minor ?? row.amount_minor, lines) };
  }
  return json({ status: row.status, number: row.number, test: !row.livemode, ...(purchase ? { purchase } : {}) });
}

/** What the team needs to call a requester back: name, phone, e-mail, town and the fabrics (never the street). */
function requestCard(basket: string, wo: string | null) {
  try {
    const b = JSON.parse(basket) as Record<string, unknown>, o = (wo ? JSON.parse(wo) : {}) as { lines?: WLine[]; city?: string; country?: string; postcode?: string; method?: string };
    return { name: clean(b.name, 80), phone: clean(b.phone, 30), email: clean(b.email, 120), city: clean(o.city ?? b.city, 80), postcode: clean(o.postcode ?? b.postcode, 12),
      country: clean(o.country ?? b.country, 2), method: clean(o.method ?? b.method, 40),
      lines: (o.lines || []).map(l => ({ name: clean(l.name?.fr, 90), colour: clean(l.colour?.fr, 60), sku: clean(l.sku, 30), unit: l.unit === 'piece' ? 'piece' : 'm', qty: Math.round(Number(l.qty)) || 0 })) };
  } catch { return null; }
}
/** The owner's list: every payment of the last `days` days, with refunds and disputes (no address; an order request
 * also carries what the team needs to call the shopper back: requestCard). */
async function adminList(db: D1, days: number) {
  const rows = await all<Omit<PayRow, 'price' | 'ip'>>(db, `SELECT id, number, created_at, updated_at, status, livemode, session_id, url, expires_at, payment_intent, method, amount_minor, currency, paid_minor, paid_at, refunded_minor, refunded_at, disputed, note, lang,
    CASE WHEN status = 'request' THEN basket END AS basket, CASE WHEN status = 'request' THEN wo END AS wo FROM ${T} WHERE created_at > ? ORDER BY created_at DESC LIMIT 500`, ago(days * 864e5));
  return rows.map(({ url: _u, basket, wo, ...r }) => (r.status === 'request' && basket ? { ...r, ask: requestCard(basket, wo) } : r));
}
/** The owner's two answers to an order request: the money is in (the order is made, once, as a real order, with the means
 * the owner names: Payment, '' when not said) or it is off. */
async function adminAct(env: StripeEnv, ctx: Ctx, db: D1, id: string, act: 'paid' | 'cancel', origin: string, means: Payment = ''): Promise<Response> {
  const row = await rowById(db, id);
  if (!row) return json({ error: 'not found' }, 404);
  if (act === 'cancel') {
    await run(db, `UPDATE ${T} SET status = 'cancelled', basket = NULL, updated_at = ? WHERE id = ? AND status = 'request'`, now(), id);
    ctx.waitUntil(import('./order-mail.ts').then(M => M.eraseRequestMail(env, id)).catch(() => undefined));
    return json({ ok: true, status: (await rowById(db, id))!.status });
  }
  if (row.status === 'paid') return json({ ok: true, result: 'already', number: row.number });
  if (row.status !== 'request') return json({ error: 'not a request' }, 409);
  await run(db, `UPDATE ${T} SET note = ? WHERE id = ? AND status = 'request'`, `Paiement réglé avec le client hors du site${means ? ` (${meansFr(means)})` : ''}`, id);
  const result = await finalize(env, db, { client_reference_id: id, payment_status: 'paid', amount_total: row.amount_minor, currency: 'eur', livemode: !!row.livemode }, origin, ctx, { means });
  return json({ ok: result === 'paid' || result === 'already', result, number: row.number });
}

/** Every /api/checkout*, /api/stripe/webhook and /api/admin/payments request. */
export async function payments(req: Request, env: StripeEnv, ctx: Ctx, url: URL): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'no database' }, 503);
  await paymentsSchema(db);
  const path = url.pathname, m = req.method;
  try {
    if (path === '/api/stripe/webhook' && m === 'POST') return await webhook(req, env, ctx, db, url.origin);
    if (path === '/api/checkout' && m === 'POST') {
      const mode = checkoutMode(env);
      return mode ? await openSession(req, env, ctx, db, mode) : json({ error: 'payment is not open' }, 503);
    }
    // no card payment open: the checkout's last step is an order request (card payment live: the page switches to it)
    if (path === '/api/checkout/request' && m === 'POST') return checkoutMode(env) === 'live' ? json({ error: 'card' }, 409) : await openSession(req, env, ctx, db, 'request');
    if (path === '/api/checkout/status' && m === 'GET') return await status(env, ctx, db, String(url.searchParams.get('id') || ''), url.origin);
    if (path === '/api/admin/payments' && m === 'GET') {
      if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
      ctx.waitUntil(sweep(env, db));
      const days = Math.max(1, Math.min(Math.floor(Number(url.searchParams.get('days'))) || 90, 400));
      const list = await adminList(db, days), { withOrderMails } = await import('./order-mail.ts');
      return json({ mode: stripeMode(env), open: checkoutMode(env), payments: await withOrderMails(env, list) });
    }
    const act = /^\/api\/admin\/payments\/([0-9a-f-]{36})\/(paid|cancel)$/.exec(path);
    if (act && m === 'POST') {
      if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
      // « Paiement reçu » may name the means (bank transfer, cash…); an older page sends nothing: not said
      let b: { means?: unknown } = {};
      try { const text = await req.text(); b = text.trim() ? JSON.parse(text) : {}; } catch { return json({ error: 'bad request' }, 400); }
      const means = b && b.means !== undefined && b.means !== null ? String(b.means) : '';
      if (!(PAYMENTS as readonly string[]).includes(means)) return json({ error: 'means' }, 400);
      return await adminAct(env, ctx, db, act[1], act[2] as 'paid' | 'cancel', url.origin, means as Payment);
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    console.log('payments failed', path, (e as StripeError).status || 0, String((e as Error).message || e).slice(0, 160));
    return json({ error: 'payment service unavailable' }, 500);
  }
}
