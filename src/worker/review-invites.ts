// Review invites (Abdullah's order of 11 December 2026, point 2). When a REAL order that was shipped is marked
// « delivered » in the workshop (never a demo order: every order is a demo order until real payment, so nothing goes out
// before that), one invite is made for the order: a one-time link per fabric of the order, valid INVITE_DAYS days.
// Nothing goes out at the tap: the invite waits GRACE_HOURS hours, so « Undo » can still withdraw it, then leaves with
// the next daily run (or the owner's « Send waiting invites now »), from support@avenuetissu.com in the buyer's language
// (worker/mail.ts, worker/review-mail.ts), once the mail secret ZOHO_SMTP_PASSWORD exists; until then the invites wait
// in the back office (Client reviews) with their links and state.
// - The link's token and the opt-out key are random (24 bytes each). The shop recognises them by their SHA-256 only;
//   a copy sealed with AES-GCM under a key derived from the owner key (HKDF, bound to the invite) lets the back office
//   show the link and the reminder carry it. Nothing in an e-mail is derived from the owner key or the invite, so an
//   e-mail gives no way to test a guess of the owner key. A new owner key retires every invite link made before it (its
//   sealed copy no longer opens: it verifies no review and is not e-mailed); the opt-out link keeps working.
// - At most one reminder, REMINDER_DAYS days after the invite, never after a review came in; then the address is erased.
// - Every e-mail carries an opt-out link (also as a one-click List-Unsubscribe header). A refusal is kept as a hash of
//   the address (review_optouts), so a later order gets no invite either; an address that left the shop's mailing list
//   (crm_optouts) gets none. A refusal the buyer gave another way (e-mail, WhatsApp, phone, shop) is recorded by the owner:
//   « The buyer refused review invitations » on an invite, or the address typed under Client reviews (hash only).
// - Never sent twice: the invite is marked just before the last line of its e-mail (the final dot) goes out, and only
//   while it is still the claim of the run sending it (its state and the stamp of the claim): a run whose claim another
//   run took back after CLAIM_MS never writes that line. A send cut off after that line, or left without an answer from
//   Zoho, counts as sent with the note UNCONFIRMED (the owner checks the Sent folder of support@) and is never tried
//   again; a send cut off before it waits again.
// - No tracking: no picture, no counted link, nothing recorded about opening an e-mail.
// - A review sent through the link shows « Avis sur invitation » and counts as a verified purchase (worker/reviews.ts);
//   its date of experience is the month the order was delivered.
// Kept per invite: the order number, its fabrics, the buyer's language, a masked address (c•••@example.com) and a hash
// of it (for the opt-out), the dates and the state; the address itself only while an e-mail is still due. Invites are
// deleted after a year; the opt-out list stays.
import { json, type D1, type D1Statement, type Env } from './chat.ts';
import { BRAND } from '../config/brand.ts';
import { isLang } from '../core/i18n.ts';
import type { Lang } from '../core/types.ts';
import { mailHash } from './crm.ts';
import { sendMail, mailerReady, mailHost, MAIL_FROM, type MailEnv } from './mail.ts';
import { inviteMail, mimeMessage, newMessageId, SAFE_ADDRESS, OPTOUT_WORDS, typo } from './review-mail.ts';
import { reviewCatalogue, fabricUrl, type ReviewCatalogue } from './review-catalogue.ts';
import { zoneOf } from '../core/shipping.ts';

/** How long an invite link works, and when its one reminder goes (days). */
export const INVITE_DAYS = 60, REMINDER_DAYS = 7;
/** Hours between « delivered » and the invite e-mail: a tap by mistake can be undone before anything goes out. */
export const GRACE_HOURS = 24;
/** A parcel nobody marks delivered (the shop cannot see the carrier's scan; Abdullah, 28 Dec 2026): its invite is made by
 * itself this many days after « shipped » (France, the rest of the European Union, further away), goes out at once and
 * says the parcel should have arrived; never for a parcel that left more than SHIPPED_LOOKBACK_DAYS ago. */
export const SHIPPED_WAIT_DAYS = { FR: 4, EU: 8, far: 12 } as const, SHIPPED_LOOKBACK_DAYS = 45;
/** Tries before an address that keeps answering « try later » is given up. */
export const MAX_TRIES = 5;
/** The note on an e-mail that may have gone out without Zoho saying so: recorded as sent, never sent again. */
export const UNCONFIRMED = 'Zoho did not confirm: check the Sent folder of support@';
const KEY_CHANGED = 'The owner key changed after this invite was made: its link can no longer be e-mailed.';
const INV = 'review_order_invites', USES = 'review_invite_uses', OUT = 'review_optouts', MAILER = 'review_mail_state';
const DAY = 864e5, CLAIM_MS = 10 * 60e3;
/** States in which an e-mail may still go out or the invite is still open. */
const OPEN = "'waiting', 'sending', 'sent', 'reminding', 'reminded', 'no-email', 'failed'";

type Invite = { due_at?: string | null; presumed?: number; shipped_at?: string | null; id: string; order_id: string; number: string; products: string; lang: string; email: string | null; email_hash: string | null; mask: string; token_hash: string; optout_hash: string; token_box: string; optout_box: string; state: string; created_at: string; expires_at: string; sent_at: string | null; reminded_at: string | null; used_at: string | null; dot_at: string | null; tries: number; error: string | null; updated_at: string };
const rows = async <T = Record<string, unknown>>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const st = (db: D1, q: string, ...v: unknown[]): D1Statement => db.prepare(q).bind(...v);
const iso = () => new Date().toISOString();
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const b64url = (b: Uint8Array) => { let bin = ''; for (const x of b) bin += String.fromCharCode(x); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const langOf = (v: unknown): Lang => (typeof v === 'string' && isLang(v) ? v : 'fr');
const productsOf = (i: { products: string }) => { try { const p = JSON.parse(i.products); return Array.isArray(p) ? p.map(String) : []; } catch { return []; } };
/** c•••@example.com: enough for the owner to tell two buyers apart, not to write to them. */
export const maskAddress = (a: string) => { const [user, domain] = a.split('@'); return user && domain ? `${user[0]}•••@${domain}` : ''; };
/** The month of a moment in the shop's time zone, as 'YYYY-MM' (the date of experience of an invited review). */
export const parisMonth = (d: Date) => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit' }).formatToParts(d); return `${p.find(x => x.type === 'year')!.value}-${p.find(x => x.type === 'month')!.value}`; };

const ready = new WeakSet<object>(); // finished setups only (see once() in chat.ts)
export async function inviteSchema(db: D1) {
  if (ready.has(db)) return;
  await db.exec(`CREATE TABLE IF NOT EXISTS ${INV} (id TEXT PRIMARY KEY, order_id TEXT NOT NULL UNIQUE, number TEXT NOT NULL, products TEXT NOT NULL, lang TEXT NOT NULL, email TEXT, email_hash TEXT, mask TEXT NOT NULL DEFAULT '', token_hash TEXT NOT NULL UNIQUE, optout_hash TEXT NOT NULL UNIQUE, token_box TEXT NOT NULL DEFAULT '', optout_box TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, sent_at TEXT, reminded_at TEXT, used_at TEXT, dot_at TEXT, tries INTEGER NOT NULL DEFAULT 0, error TEXT, updated_at TEXT NOT NULL)`);
  // a table made by the first version of this file (never deployed): the columns added since
  const cols = new Set((await rows<{ name: string }>(db, `PRAGMA table_info(${INV})`)).map(c => c.name));
  for (const [c, def] of [['token_box', "TEXT NOT NULL DEFAULT ''"], ['optout_box', "TEXT NOT NULL DEFAULT ''"], ['dot_at', 'TEXT'], ['due_at', 'TEXT'], ['presumed', 'INTEGER NOT NULL DEFAULT 0'], ['shipped_at', 'TEXT']]) if (!cols.has(c)) await db.exec(`ALTER TABLE ${INV} ADD COLUMN ${c} ${def}`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${INV}_state ON ${INV} (state, created_at)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS ${USES} (invite_id TEXT NOT NULL, product TEXT NOT NULL, used_at TEXT NOT NULL, PRIMARY KEY (invite_id, product))`);
  await db.exec(`CREATE TABLE IF NOT EXISTS ${OUT} (hash TEXT PRIMARY KEY, at TEXT NOT NULL, via TEXT NOT NULL)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS ${MAILER} (id INTEGER PRIMARY KEY CHECK (id = 1), error TEXT, error_at TEXT, ok_at TEXT)`);
  ready.add(db);
}

// ---------- the link token and the opt-out key: random, recognised by their hash, sealed for the owner ----------
type Purpose = 'invite' | 'optout';
// only a finished key is shared between requests, never a pending promise (see once() in chat.ts and worker/display.ts)
const boxKeys = new Map<string, CryptoKey>();
/** AES-GCM key derived from the owner key (HKDF-SHA-256), so a new owner key opens none of the old sealed copies. */
async function boxKey(secret: string) {
  const had = boxKeys.get(secret);
  if (had) return had;
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('avenuetissu/review-invite'), info: enc.encode('v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  boxKeys.set(secret, k);
  return k;
}
/** "v1." + base64url(iv | ciphertext and tag), bound to this invite and this use. */
async function seal(env: Env, purpose: Purpose, id: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${purpose}:${id}`) }, await boxKey(env.ADMIN_TOKEN!), enc.encode(value)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return `v1.${b64url(out)}`;
}
/** The sealed value again, or '' when it cannot be opened (another invite's copy, or the owner key changed). */
async function unseal(env: Env, purpose: Purpose, id: string, box: string | null | undefined) {
  try {
    if (!env.ADMIN_TOKEN || !box || !box.startsWith('v1.')) return '';
    const raw = unb64url(box.slice(3));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: enc.encode(`${purpose}:${id}`) }, await boxKey(env.ADMIN_TOKEN), raw.slice(12)));
  } catch { return ''; }
}
const randomKey = () => b64url(crypto.getRandomValues(new Uint8Array(24)));
/** The invite's link token while its sealed copy opens with today's owner key; '' once a new owner key retired it. */
async function linkToken(env: Env, i: Pick<Invite, 'id' | 'token_box' | 'token_hash'>) { const v = await unseal(env, 'invite', i.id, i.token_box); return v && await sha(v) === i.token_hash ? v : ''; }
async function optoutKey(env: Env, i: Pick<Invite, 'id' | 'optout_box' | 'optout_hash'>) { const v = await unseal(env, 'optout', i.id, i.optout_box); return v && await sha(v) === i.optout_hash ? v : ''; }

/** True when this address refused review invites, or left the shop's mailing list. */
async function refused(db: D1, hash: string) {
  if (!hash) return false;
  if ((await rows(db, `SELECT 1 AS x FROM ${OUT} WHERE hash = ?`, hash)).length) return true;
  try { return (await rows(db, 'SELECT 1 AS x FROM crm_optouts WHERE hash = ?', hash)).length > 0; } catch { return false; } // no CRM table yet
}

type OrderRow = { id: string; number: string | null; demo: number; lines: string; status: string; country?: string | null; postcode?: string | null; shipped_at?: string | null };
/** A real order was just marked delivered: its one invite (none for a demo order, none twice). Returns its id. */
export async function inviteForDelivery(env: Env, orderId: string, base: string): Promise<string | null> {
  const db = env.DB;
  if (!db || !env.ADMIN_TOKEN) return null; // no owner key: the link could not be sealed for the back office
  await inviteSchema(db);
  const [o] = await rows<OrderRow>(db, 'SELECT id, number, demo, lines, status, shipped_at FROM workshop_orders WHERE id = ?', orderId);
  if (!o || Number(o.demo) !== 0 || o.status !== 'delivered') return null;
  return makeInvite(env, o, base, false, new Date());
}
/** Parcels nobody marked delivered: a real order still « shipped » SHIPPED_WAIT_DAYS after it left (by its zone) gets its
 * invite then, due at once (`presumed`: its e-mail says the parcel should have arrived, and what to do if not); never for
 * a parcel that left more than SHIPPED_LOOKBACK_DAYS ago, never twice (a later « delivered » finds the invite made).
 * Returns how many were made. */
export async function invitesAfterShipping(env: Env, at: Date, base: string): Promise<number> {
  const db = env.DB;
  if (!db || !env.ADMIN_TOKEN) return 0;
  await inviteSchema(db);
  const since = new Date(at.getTime() - SHIPPED_LOOKBACK_DAYS * DAY).toISOString(), soonest = new Date(at.getTime() - SHIPPED_WAIT_DAYS.FR * DAY).toISOString();
  const list = await rows<OrderRow>(db, `SELECT id, number, demo, lines, status, country, postcode, shipped_at FROM workshop_orders WHERE demo = 0 AND status = 'shipped' AND shipped_at >= ? AND shipped_at <= ? AND id NOT IN (SELECT order_id FROM ${INV}) ORDER BY shipped_at LIMIT 50`, since, soonest);
  let made = 0;
  for (const o of list) {
    const zone = zoneOf(String(o.country || ''), String(o.postcode || ''));
    const wait = zone === 'FR' ? SHIPPED_WAIT_DAYS.FR : zone === 'EU' ? SHIPPED_WAIT_DAYS.EU : SHIPPED_WAIT_DAYS.far;
    if (Date.parse(String(o.shipped_at)) > at.getTime() - wait * DAY) continue;
    if (await makeInvite(env, o, base, true, at)) made++;
  }
  return made;
}
/** An order's one invite: its fabrics on the shop, the parcel's address and language, random keys kept as hashes with
 * copies sealed under the owner key; due a day after « delivered », or at once when made after shipping (`presumed`). */
async function makeInvite(env: Env, o: OrderRow, base: string, presumed: boolean, t: Date): Promise<string | null> {
  const db = env.DB!;
  if ((await rows(db, `SELECT 1 AS x FROM ${INV} WHERE order_id = ?`, o.id)).length) return null;
  // the parcel's address and language (an older database without the language column: French)
  let ship: { email?: string | null; lang?: string | null } | undefined;
  try { [ship] = await rows(db, 'SELECT email, lang FROM shipments WHERE id = ?', o.id); }
  catch { try { [ship] = await rows(db, 'SELECT email FROM shipments WHERE id = ?', o.id); } catch { /* no parcel table */ } }
  const c = await reviewCatalogue(env, base);
  let lines: { sw?: string }[] = [];
  try { lines = JSON.parse(o.lines || '[]'); } catch { /* unreadable lines: no fabric */ }
  const products = [...new Set(lines.map(l => c.byVariant.get(String(l?.sw || '')) || '').filter(Boolean))];
  if (!products.length) return null; // nothing on the shop to review
  const email = String(ship?.email || '').trim(), usable = SAFE_ADDRESS.test(email), hash = usable ? await mailHash(email) : '';
  const state = !usable ? 'no-email' : (await refused(db, hash)) ? 'refused' : 'waiting';
  const id = crypto.randomUUID(), at = t.toISOString(), token = randomKey(), key = randomKey();
  // due: at once after shipping; after « delivered », a day after the invite was made (due_at stays empty: created_at + grace)
  const due = presumed ? at : null;
  const made = await rows(db, `INSERT OR IGNORE INTO ${INV} (id, order_id, number, products, lang, email, email_hash, mask, token_hash, optout_hash, token_box, optout_box, state, created_at, expires_at, tries, updated_at, due_at, presumed, shipped_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?) RETURNING id`,
    id, o.id, o.number || '', JSON.stringify(products), langOf(ship?.lang), state === 'waiting' ? email : null, hash || null, usable ? maskAddress(email) : '',
    await sha(token), await sha(key), await seal(env, 'invite', id, token), await seal(env, 'optout', id, key), state, at, new Date(t.getTime() + INVITE_DAYS * DAY).toISOString(), at, due, presumed ? 1 : 0, o.shipped_at || null);
  return made.length ? id : null;
}
/** « Delivered » was undone (a tap by mistake): an invite nothing went out for yet is withdrawn, so it is never sent for
 * a parcel still on its way; the next real delivery makes a fresh one. One already e-mailed, or without an address (its
 * links may have been sent by hand), stays. */
export async function withdrawInvite(db: D1, orderId: string): Promise<void> {
  await inviteSchema(db);
  await withdrawInviteStatement(db, orderId).run();
}
/** The same as a statement, for the hand-over's Undo, which writes it together with the Undo (after inviteSchema). */
export const withdrawInviteStatement = (db: D1, orderId: string) => st(db, `DELETE FROM ${INV} WHERE order_id = ? AND state IN ('waiting', 'refused') AND sent_at IS NULL AND used_at IS NULL`, orderId);

/** A review sent with an invite link: the month the order was delivered (the review's date of experience) when the link
 * is valid, not expired, made under today's owner key, made for an order that holds this fabric and not used for it
 * yet (it is then spent for this fabric); null otherwise. */
export async function useInvite(env: Env, token: string, product: string): Promise<string | null> {
  const db = env.DB!;
  await inviteSchema(db);
  const [inv] = await rows<Invite>(db, `SELECT id, products, expires_at, state, token_hash, token_box, created_at FROM ${INV} WHERE token_hash = ?`, await sha(token));
  const t = iso();
  if (!inv || inv.state === 'expired' || inv.expires_at <= t || !productsOf(inv).includes(product)) return null;
  if (await linkToken(env, inv) !== token) return null; // made under an owner key that was changed since: retired
  if (!(await rows(db, `INSERT OR IGNORE INTO ${USES} (invite_id, product, used_at) VALUES (?, ?, ?) RETURNING invite_id`, inv.id, product, t)).length) return null;
  // a review came in: no reminder, the address is erased
  await run(db, `UPDATE ${INV} SET used_at = COALESCE(used_at, ?), state = CASE WHEN state IN (${OPEN}) THEN 'used' ELSE state END, email = NULL, updated_at = ? WHERE id = ?`, t, t, inv.id);
  return parisMonth(new Date(inv.created_at));
}

// ---------- sending ----------
export type InviteRun = { mailer: boolean; sent: number; reminded: number; unconfirmed: number; failed: number; waiting: number; expired: number; error: string | null };
const changes = (r: unknown) => Number((r as { meta?: { changes?: number } })?.meta?.changes || 0);
const mailerError = (db: D1, error: string, t: string) => run(db, `INSERT INTO ${MAILER} (id, error, error_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET error = excluded.error, error_at = excluded.error_at`, error, t);
const mailerOk = (db: D1, t: string) => run(db, `INSERT INTO ${MAILER} (id, ok_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET error = NULL, error_at = NULL, ok_at = excluded.ok_at`, t);
class Fenced extends Error {}
/** The order's invoice as a file for the invite's first e-mail: only for an order whose confirmation e-mail went out with
 * its invoice (worker/order-mail.ts), made again the same way (worker/delivery.ts parcelBillPdf); none otherwise. */
async function invoiceOf(db: D1, inv: Invite): Promise<{ name: string; type: string; base64: string }[]> {
  try {
    if (!(await rows(db, `SELECT 1 AS x FROM order_mails WHERE (order_id = ? OR number = ?) AND state = 'sent' AND files LIKE '%"src":"bill"%' LIMIT 1`, inv.order_id, inv.number || '-')).length) return [];
    const { parcelBillPdf } = await import('./delivery.ts');
    const bill = await parcelBillPdf(db, inv.order_id);
    return 'error' in bill ? [] : [{ name: bill.file, type: 'application/pdf', base64: btoa(bill.pdf) }];
  } catch { return []; } // no order e-mail table yet, or the invoice could not be made
}

/** One e-mail (the invite, or its one reminder) for an invite this run has claimed. `stamp` gives the time now. */
async function deliver(env: MailEnv, db: D1, c: ReviewCatalogue, inv: Invite, reminder: boolean, stamp: () => string): Promise<'ok' | 'unconfirmed' | 'mailer' | 'failed' | 'retry' | 'skip'> {
  const claim = reminder ? 'reminding' : 'sending', back = reminder ? 'sent' : 'waiting';
  // this run's claim: the state and the stamp it was taken with (`inv` is the claimed row). Every write below, the mark
  // before the final dot included, touches the invite only while it is still this very claim: a run another one took the
  // invite back from (its claim older than CLAIM_MS) can neither send it nor change it
  const mine = 'id = ? AND state = ? AND updated_at = ?', me = [inv.id, claim, inv.updated_at];
  const set = (q: string, ...v: unknown[]) => run(db, `UPDATE ${INV} SET ${q}, updated_at = ? WHERE ${mine}`, ...v, stamp(), ...me);
  // given up for this invite: the invite stays « sent » when only its reminder failed
  const giveUp = (error: string) => (reminder ? set("state = 'sent', email = NULL, error = ?", error) : set("state = 'failed', email = NULL, error = ?, tries = tries + 1", error));
  if (!inv.email || await refused(db, inv.email_hash || '')) { await set("state = 'refused', email = NULL"); return 'skip'; }
  const lang = langOf(inv.lang), token = await linkToken(env, inv), key = await optoutKey(env, inv);
  if (!token || !key) { await giveUp(KEY_CHANGED); return 'failed'; }
  const fabrics = productsOf(inv).map(p => ({ name: (c.facts.get(p)?.name[lang] || c.facts.get(p)?.name.fr || '').trim(), url: fabricUrl(c, BRAND.siteUrl, lang, p) }))
    .filter(f => f.name && f.url).map(f => ({ ...f, url: `${f.url}#review=${token}` }));
  if (!fabrics.length) { await giveUp('No fabric of this order is on the shop any more.'); return 'failed'; }
  const optout = `${BRAND.siteUrl}/api/reviews/optout?k=${key}`;
  // the first e-mail carries the order's invoice again (Abdullah, 28 Dec 2026): the one its confirmation e-mail sent, and
  // only once that e-mail went out with it; without it when it cannot be made (the invite matters more)
  const attachments = reminder ? [] : await invoiceOf(db, inv);
  const mail = inviteMail({ lang, number: inv.number, fabrics, until: inv.expires_at, optout, reminder, shopEmail: MAIL_FROM, presumed: !!inv.presumed, invoice: attachments.length > 0 });
  let data: string;
  try { data = mimeMessage({ from: MAIL_FROM, fromName: BRAND.name, to: inv.email, ...mail, lang, id: newMessageId(MAIL_FROM.split('@')[1]), date: new Date(stamp()), unsubscribe: optout, ...(attachments.length ? { attachments } : {}) }); }
  catch { await giveUp('This address cannot be used in an e-mail.'); return 'failed'; }
  // just before the last line goes out: the invite is marked (a send cut off from here on is never repeated), and only
  // while it is still this run's claim (the owner may have stopped it, a review come in, or another run taken it back)
  let fenced = false;
  const beforeDot = async () => { if (!changes(await run(db, `UPDATE ${INV} SET dot_at = ? WHERE ${mine}`, stamp(), ...me))) { fenced = true; throw new Fenced('the invite is no longer this run\'s to send'); } };
  // a server may quote the address in its refusal: mail.ts keeps only the masked address (second check of 11 Dec 2026),
  // taken out of the whole refusal before it is cut to 200 characters
  const r = await sendMail(env, inv.email, data, { beforeDot, mask: inv.mask });
  const s = stamp();
  if (r.ok) {
    await (reminder ? set("state = 'reminded', reminded_at = ?, email = NULL, error = CASE WHEN error = ? THEN error ELSE NULL END", s, UNCONFIRMED) : set("state = 'sent', sent_at = ?, error = NULL", s));
    await mailerOk(db, s);
    return 'ok';
  }
  if (fenced) return 'skip'; // nothing went out; the invite is someone else's now
  // the whole e-mail went out but Zoho's answer never came: it may be in the buyer's mailbox, so never again
  if (r.unconfirmed) { await (reminder ? set("state = 'reminded', reminded_at = ?, email = NULL, error = ?", s, UNCONFIRMED) : set("state = 'sent', sent_at = ?, error = ?", s, UNCONFIRMED)); return 'unconfirmed'; }
  if (r.mailer) {
    // the sender itself failed: the invite waits for the next run. Once the message had begun, the failure counts as a
    // try too (a backstop, so no address is tried for ever); a sign-in or connection failure cannot send anything twice
    if (r.begun && inv.tries + 1 >= MAX_TRIES) { await giveUp(r.error); await mailerError(db, r.error, s); return 'failed'; }
    await set(`state = '${back}', error = ?, tries = tries + ?`, r.error, r.begun ? 1 : 0);
    await mailerError(db, r.error, s);
    return 'mailer';
  }
  if (r.permanent) { await giveUp(r.error); return 'failed'; }
  if (inv.tries + 1 >= MAX_TRIES) { await giveUp(r.error); return 'failed'; }
  await set(`state = '${back}', error = ?, tries = tries + 1`, r.error);
  return 'retry';
}

/** Expire, send the waiting invites whose grace time is over and the reminders that are due (at most `limit` e-mails of
 * each), from the daily run or the owner's button. Sends nothing while the mail secret is missing. */
export async function processInvites(env: MailEnv, at: Date = new Date(), o: { limit?: number } = {}): Promise<InviteRun> {
  const out: InviteRun = { mailer: mailerReady(env), sent: 0, reminded: 0, unconfirmed: 0, failed: 0, waiting: 0, expired: 0, error: null };
  const db = env.DB;
  if (!db) return out;
  await inviteSchema(db);
  const t = at.toISOString(), limit = Math.max(1, Math.min(Math.floor(o.limit ?? 20), 500));
  // a claim carries the time it is taken (never earlier than the run's own time, which the tests move forward): a run
  // that began long ago must not make its fresh claims look abandoned to another run
  const stamp = () => new Date(Math.max(Date.now(), at.getTime())).toISOString();
  // a parcel nobody marked delivered gets its invite a few days after « shipped » (made here, sent below like any other)
  try { await invitesAfterShipping(env as unknown as Env, at, BRAND.siteUrl); } catch (err) { console.error('invites after shipping failed', (err as Error)?.name); }
  out.expired = changes(await run(db, `UPDATE ${INV} SET state = 'expired', email = NULL, updated_at = ? WHERE expires_at <= ? AND state IN (${OPEN})`, t, t));
  // a send cut off half-way (the Worker stopped): before its last line the invite waits again; once that line may have
  // gone out it counts as sent, with the note; a reminder is never tried twice
  const stale = new Date(at.getTime() - CLAIM_MS).toISOString();
  await run(db, `UPDATE ${INV} SET state = 'waiting', tries = tries + 1, error = 'Interrupted while sending.', updated_at = ? WHERE state = 'sending' AND dot_at IS NULL AND updated_at < ?`, stamp(), stale);
  await run(db, `UPDATE ${INV} SET state = 'sent', sent_at = COALESCE(sent_at, dot_at), error = ?, updated_at = ? WHERE state = 'sending' AND dot_at IS NOT NULL AND updated_at < ?`, UNCONFIRMED, stamp(), stale);
  await run(db, `UPDATE ${INV} SET state = 'reminded', reminded_at = COALESCE(reminded_at, updated_at), email = NULL, error = 'The reminder was interrupted.', updated_at = ? WHERE state = 'reminding' AND updated_at < ?`, stamp(), stale);
  const yearAgo = new Date(at.getTime() - 365 * DAY).toISOString();
  await run(db, `DELETE FROM ${USES} WHERE invite_id IN (SELECT id FROM ${INV} WHERE created_at < ?)`, yearAgo);
  await run(db, `DELETE FROM ${INV} WHERE created_at < ?`, yearAgo);
  if (out.mailer) {
    const c = await reviewCatalogue(env, BRAND.siteUrl);
    let down = false;
    const graceOver = new Date(at.getTime() - GRACE_HOURS * 3600e3).toISOString();
    const due = await rows<{ id: string }>(db, `SELECT id FROM ${INV} WHERE state = 'waiting' AND email IS NOT NULL AND expires_at > ? AND (CASE WHEN due_at IS NULL THEN created_at <= ? ELSE due_at <= ? END) ORDER BY created_at LIMIT ?`, t, graceOver, t, limit);
    for (const { id } of due) {
      const [inv] = await rows<Invite>(db, `UPDATE ${INV} SET state = 'sending', dot_at = NULL, updated_at = ? WHERE id = ? AND state = 'waiting' RETURNING *`, stamp(), id);
      if (!inv) continue; // another run took it
      const r = await deliver(env, db, c, inv, false, stamp);
      if (r === 'ok') out.sent++; else if (r === 'unconfirmed') { out.sent++; out.unconfirmed++; } else if (r === 'failed') out.failed++;
      if (r === 'mailer') { down = true; break; } // the sender itself is failing: the others wait for the next run
    }
    // the one reminder: a week after the invite, never after a review, and only while the link still has a day to run
    if (!down) {
      const due2 = await rows<{ id: string }>(db, `SELECT id FROM ${INV} WHERE state = 'sent' AND reminded_at IS NULL AND used_at IS NULL AND email IS NOT NULL AND sent_at <= ? AND expires_at > ? ORDER BY sent_at LIMIT ?`,
        new Date(at.getTime() - REMINDER_DAYS * DAY).toISOString(), new Date(at.getTime() + DAY).toISOString(), limit);
      for (const { id } of due2) {
        const [inv] = await rows<Invite>(db, `UPDATE ${INV} SET state = 'reminding', updated_at = ? WHERE id = ? AND state = 'sent' AND reminded_at IS NULL AND used_at IS NULL RETURNING *`, stamp(), id);
        if (!inv) continue;
        const r = await deliver(env, db, c, inv, true, stamp);
        if (r === 'ok') out.reminded++; else if (r === 'unconfirmed') { out.reminded++; out.unconfirmed++; } else if (r === 'failed') out.failed++;
        if (r === 'mailer') break;
      }
    }
  }
  out.waiting = Number((await rows<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${INV} WHERE state = 'waiting'`))[0]?.n || 0);
  out.error = (await rows<{ error: string | null }>(db, `SELECT error FROM ${MAILER} WHERE id = 1`))[0]?.error || null;
  return out;
}

// ---------- the owner (Client reviews) ----------
/** A refusal the buyer gave the shop another way: this address gets no review invite any more (only its hash is kept),
 * and its open invites stop. Returns whether it was already known. */
async function recordRefusal(db: D1, hash: string, at: string, inviteId?: string) {
  const known = (await rows(db, `SELECT 1 AS x FROM ${OUT} WHERE hash = ?`, hash)).length > 0;
  await db.batch([
    st(db, `INSERT OR IGNORE INTO ${OUT} (hash, at, via) VALUES (?, ?, 'owner')`, hash, at),
    st(db, `UPDATE ${INV} SET state = 'refused', email = NULL, updated_at = ? WHERE (email_hash = ? OR id = ?) AND state IN (${OPEN})`, at, hash, inviteId || ''),
  ]);
  return known;
}

/** GET /api/admin/reviews/invites, POST …/invites/send, POST …/invites/:id {action:'stop'|'refused'|'now'}, POST
 * /api/admin/reviews/optouts {email}. The caller checked the owner. */
export async function inviteAdmin(req: Request, env: MailEnv, url: URL): Promise<Response | null> {
  const db = env.DB!, path = url.pathname, m = req.method;
  if (!path.startsWith('/api/admin/reviews/invites') && path !== '/api/admin/reviews/optouts') return null;
  await inviteSchema(db);
  const body = async () => { try { return JSON.parse((await req.text()).slice(0, 2000) || '{}') as Record<string, unknown>; } catch { return null; } };
  if (path === '/api/admin/reviews/invites' && m === 'GET') {
    const c = await reviewCatalogue(env, url.origin), t = iso();
    const list = await rows<Invite>(db, `SELECT * FROM ${INV} ORDER BY created_at DESC LIMIT 300`);
    const uses = await rows<{ invite_id: string; product: string }>(db, `SELECT invite_id, product FROM ${USES} WHERE invite_id IN (SELECT id FROM ${INV} ORDER BY created_at DESC LIMIT 300)`);
    const [mailer] = await rows<{ error: string | null; error_at: string | null; ok_at: string | null }>(db, `SELECT error, error_at, ok_at FROM ${MAILER} WHERE id = 1`);
    const invites = [];
    for (const i of list) {
      const lang = langOf(i.lang), open = i.state !== 'expired' && i.expires_at > t;
      let links: { product: string; name: string; url: string }[] = [], keyChanged = false;
      if (open) {
        const token = await linkToken(env, i);
        if (token) links = productsOf(i).map(p => ({ product: p, name: c.facts.get(p)?.name.fr || p, url: fabricUrl(c, BRAND.siteUrl, lang, p) })).filter(l => l.url).map(l => ({ ...l, url: `${l.url}#review=${token}` }));
        else keyChanged = true;
      }
      invites.push({ id: i.id, number: i.number, state: i.state, email: i.mask, lang, created_at: i.created_at, expires_at: i.expires_at, sent_at: i.sent_at, reminded_at: i.reminded_at, used_at: i.used_at, error: i.error, tries: i.tries,
        sendFrom: i.state === 'waiting' ? i.due_at || new Date(Date.parse(i.created_at) + GRACE_HOURS * 3600e3).toISOString() : null, presumed: !!i.presumed, unconfirmed: i.error === UNCONFIRMED,
        fabrics: productsOf(i).map(p => c.facts.get(p)?.name.fr || p), reviewed: uses.filter(u => u.invite_id === i.id).map(u => u.product), links, keyChanged });
    }
    return json({ mailer: { ready: mailerReady(env), from: MAIL_FROM, host: mailHost(env), error: mailer?.error || null, errorAt: mailer?.error_at || null, lastSent: mailer?.ok_at || null }, inviteDays: INVITE_DAYS, reminderDays: REMINDER_DAYS, graceHours: GRACE_HOURS, invites });
  }
  if (path === '/api/admin/reviews/invites/send' && m === 'POST') return json({ ok: true, ...await processInvites(env, new Date(), { limit: 50 }) });
  // a refusal by address: the buyer told the shop by e-mail, WhatsApp, phone or in the shop; the address is never kept
  if (path === '/api/admin/reviews/optouts' && m === 'POST') {
    const b = await body();
    if (!b) return json({ error: 'bad json' }, 400);
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    if (email.length > 254 || !/^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return json({ error: 'e-mail address required' }, 400);
    return json({ ok: true, already: await recordRefusal(db, await mailHash(email), iso()) });
  }
  const one = /^\/api\/admin\/reviews\/invites\/([0-9a-f-]{36})$/.exec(path);
  if (one && m === 'POST') {
    const b = await body();
    if (!b) return json({ error: 'bad json' }, 400);
    const [inv] = await rows<Invite>(db, `SELECT id, email_hash, state FROM ${INV} WHERE id = ?`, one[1]);
    if (b.action === 'refused') {
      if (!inv) return json({ error: 'unknown invite' }, 404);
      // as the opt-out link would: for this order and every later one (only the address's hash is kept)
      if (inv.email_hash) return json({ ok: true, already: await recordRefusal(db, inv.email_hash, iso(), inv.id) });
      await run(db, `UPDATE ${INV} SET state = 'refused', email = NULL, updated_at = ? WHERE id = ? AND state IN (${OPEN})`, iso(), inv.id);
      return json({ ok: true, already: false, noAddress: true });
    }
    // send now: the owner skips what is left of the day of waiting; the e-mail goes at once, through the same run
    if (b.action === 'now') {
      if (!inv) return json({ error: 'unknown invite' }, 404);
      const t = iso();
      if (!(await rows(db, `UPDATE ${INV} SET due_at = ?, updated_at = ? WHERE id = ? AND state = 'waiting' RETURNING id`, t, t, inv.id)).length) return json({ error: 'this invite is not waiting' }, 409);
      return json({ ok: true, ...await processInvites(env, new Date(), { limit: 5 }) });
    }
    if (b.action !== 'stop') return json({ error: 'unknown action' }, 400);
    // stop: no e-mail goes out for this order any more (its link still works until it expires); the address is erased
    const done = await rows(db, `UPDATE ${INV} SET state = 'stopped', email = NULL, updated_at = ? WHERE id = ? AND state IN ('waiting', 'sending', 'sent', 'reminding', 'no-email', 'failed') RETURNING id`, iso(), one[1]);
    if (done.length) return json({ ok: true });
    return inv ? json({ error: 'nothing left to stop' }, 409) : json({ error: 'unknown invite' }, 404);
  }
  return json({ error: 'not found' }, 404);
}

// ---------- the opt-out link in every invite (GET shows a page, POST or one click records the refusal) ----------
function page(lang: Lang, body: string, status = 200) {
  const W = OPTOUT_WORDS[lang];
  return new Response(`<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${W.title} · ${BRAND.name}</title>
<style>body{margin:0;background:#F9F1EE;color:#2E1716;font:17px/1.55 system-ui,'Segoe UI',sans-serif}main{max-width:34rem;margin:12vh auto;padding:28px 24px;background:#FFFAF8;border:1px solid #E2CFC8;border-radius:10px}h1{font-size:1.4rem;margin:0 0 12px;color:#692B2A}button{min-height:48px;padding:0 22px;border:0;border-radius:6px;background:#692B2A;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #3E5F86;outline-offset:2px}a{color:#692B2A}p{margin:0 0 16px}</style></head>
<body><main><h1>${BRAND.name}</h1>${typo(lang, body)}<p><a href="${BRAND.siteUrl}/${lang}/">${W.back}</a></p></main></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
}
const plainText = (s: string, status: number) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

/** GET/POST /api/reviews/optout?k=… (recognised by its hash only: a new owner key never retires it) */
export async function optout(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB!;
  await inviteSchema(db);
  const k = url.searchParams.get('k') || '';
  const [inv] = /^[A-Za-z0-9_-]{20,60}$/.test(k) ? await rows<Invite>(db, `SELECT id, lang, state, email_hash FROM ${INV} WHERE optout_hash = ?`, await sha(k)) : [];
  const lang = langOf(inv?.lang), W = OPTOUT_WORDS[lang], bad = `<p>${W.bad.replace('{email}', `<a href="mailto:${MAIL_FROM}">${MAIL_FROM}</a>`)}</p>`;
  if (req.method === 'GET') {
    if (!inv) return page(lang, bad, 400);
    // opening the page changes nothing (a mail scanner may open it): only the button does
    return page(lang, inv.state === 'refused' ? `<p>${W.done}</p>` : `<p><b>${W.ask}</b></p><p>${W.note}</p><form method="post"><button type="submit">${W.button}</button></form>`);
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const oneClick = /List-Unsubscribe=One-Click/i.test((await req.text()).slice(0, 200));
  if (!inv) return oneClick ? plainText('invalid', 400) : page(lang, bad, 400);
  const t = iso();
  await db.batch([
    st(db, `UPDATE ${INV} SET state = CASE WHEN state IN (${OPEN}) THEN 'refused' ELSE state END, email = NULL, updated_at = ? WHERE id = ?`, t, inv.id),
    ...(inv.email_hash ? [st(db, `INSERT OR IGNORE INTO ${OUT} (hash, at, via) VALUES (?, ?, ?)`, inv.email_hash, t, oneClick ? 'one-click' : 'link')] : []),
  ]);
  return oneClick ? plainText('unsubscribed', 200) : page(lang, `<p>${W.done}</p>`);
}
