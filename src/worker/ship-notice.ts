// The shipping e-mail (Abdullah's and Owner's request of 18 December 2026): when the team marks a REAL order shipped, by
// the hand-over scan (worker/delivery.ts), the workshop's « Handed to the carrier » (worker/workshop.ts) or any other way,
// the buyer gets ONE e-mail from support@avenuetissu.com in their language (worker/ship-mail.ts): the tracking number and
// La Poste's tracking link. Nobody presses send.
// - A notice is made when the order is marked shipped: its workshop order shipped (or delivered), or, for an order the
//   workshop no longer holds (it keeps them ORDER_DAYS), its parcel handed over. The 30-minute run (the Worker's second
//   Cron Trigger, SHIP_CRON) makes one for any real order marked shipped lately that has none, whatever marked it. Never
//   for a demo or test order (every order is a demo order until real payment, so nothing goes out before that).
// - It goes once the hand-over is older than the undo window (UNDO_MS, 2 hours: a scan or a tap by mistake undone in
//   time sends nothing), and only while that hand-over still stands (handedAt). Both Undos withdraw the notice: the
//   hand-over's in the same write as the Undo itself. Without a tracking number it waits for one until
//   TRACKING_WAIT_HOURS after the hand-over, then goes without it; the number it carries is the parcel's at the moment it
//   goes. Not sent at all once NOTICE_DAYS have passed since the hand-over with the shop's mail working (it would only
//   confuse by then): a run that cannot send for the shop's own reasons holds every waiting notice, and its days count
//   from the last hold.
// - The address and the language are read from the parcel (shipments) when the e-mail goes: a notice keeps neither, and
//   nothing here logs them; a server's refusal is kept with every address cut out.
// - Never sent twice, as the review invites (worker/review-invites.ts): one notice per order, claimed by one run, marked
//   just before the final dot; a send left without Zoho's answer counts as sent (UNCONFIRMED) and is never repeated. A
//   run claims only the very notice it looked at (one withdrawn and made again meanwhile is a new one, with its own 2
//   hours) and looks at the hand-over again once it holds it.
// - Only a refusal of the address itself (« 550 5.1.1 » no such mailbox) ends a notice at once, kept with its reason;
//   « try again later », a block of the sending account and the like are tried again after growing gaps (RETRY_GAPS)
//   for as long as its NOTICE_DAYS last.
// - Nothing goes out while the mail secret ZOHO_SMTP_PASSWORD is missing: the notices wait (however long: they are held,
//   never dropped for it) and go once it is set; the team's screens say so. The same while the sender itself fails.
// - At once (Owner, 27 Dec 2026): when the team confirms the parcel left WITH its tracking number (the hand-over scan
//   once the number is in, the number typed or scanned on a parcel already handed over, or the workshop's « Handed to
//   the carrier »), the notice is marked confirmed and goes right then (shipNoticeNow), not after the undo window; the
//   30-minute run stays the backup and sends a confirmed notice at its next turn. Confirmed twice, still one e-mail: the
//   same claim as the run, and a sent notice is never waiting again.
// Notices are deleted after a year.
import type { D1, D1Statement } from './chat.ts';
import { BRAND } from '../config/brand.ts';
import { isLang } from '../core/i18n.ts';
import type { Lang } from '../core/types.ts';
import { isColissimo } from '../core/parcel-codes.ts';
import { sendMail, mailerReady, MAIL_FROM, type MailEnv } from './mail.ts';
import { mimeMessage, newMessageId, SAFE_ADDRESS } from './review-mail.ts';
import { UNCONFIRMED } from './review-invites.ts';
import { UNDO_MS, schema as deliverySchema } from './delivery.ts';
import { ORDER_DAYS } from './workshop.ts';
import { shipMail } from './ship-mail.ts';

/** The Cron Trigger of the shipping e-mails (wrangler.jsonc), every 30 minutes. */
export const SHIP_CRON = '*/30 * * * *';
/** How long a notice waits for the parcel's tracking number after the hand-over (hours), and after how many days a notice
 * that could have gone but did not is dropped (from the hand-over, or from the last run that held it: see the header). */
export const TRACKING_WAIT_HOURS = 24, NOTICE_DAYS = 7;
const N = 'ship_notices', DAY = 864e5, HOUR = 3600e3, CLAIM_MS = 10 * 60e3, SLOT = 30 * 60e3;
/** The run that sends a notice due at `ms`: SHIP_CRON fires on the hour and the half hour (UTC), so the team's screens
 * show when it really goes, not merely when it falls due. */
export const nextRun = (ms: number) => Math.ceil(ms / SLOT) * SLOT;
/** The gaps after a try the mail server put off: 30 minutes after the first, then 1, 2 and 4 hours, then every 12 hours. */
export const RETRY_GAPS = [0.5, 1, 2, 4, 12].map(h => h * HOUR);
/** When a notice tried `tries` times, the last at `ms`, is due again: counted from that run's half hour, so the run that
 * many gaps later finds it due (a run starts a little after its half hour, never before it). */
const retryAt = (ms: number, tries: number) => new Date(Math.floor(ms / SLOT) * SLOT + RETRY_GAPS[Math.min(Math.max(tries, 1), RETRY_GAPS.length) - 1]).toISOString();
/** A real order: paid for (not a demo order) and not a test order from Delivery and prices; the same for a parcel alone. */
const REAL = "w.demo = 0 AND COALESCE(s.demo, 0) = 0 AND w.number NOT LIKE 'TEST-%'", REAL_PARCEL = "s.demo = 0 AND s.number NOT LIKE 'TEST-%'";

type Notice = { id: string; number: string; state: string; created_at: string; updated_at: string; handed_at: string | null; confirmed_at?: string | null; held_at: string | null; retry_at: string | null; sent_at: string | null; dot_at: string | null; tracking: string | null; tries: number; error: string | null };
const rows = async <T = Record<string, unknown>>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const changes = (r: unknown) => Number((r as { meta?: { changes?: number } })?.meta?.changes || 0);
const langOf = (v: unknown): Lang => (typeof v === 'string' && isLang(v) ? v : 'fr');
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const msOf = (v: string | null | undefined) => Date.parse(v || '') || 0;

const ready = new WeakSet<object>(); // finished setups only (see once() in chat.ts)
export async function noticeSchema(db: D1) {
  if (ready.has(db)) return;
  // no address, no name, no language: those stay on the parcel and are read when the e-mail goes. handed_at: the hand-over
  // the notice was made for; held_at: the last run that could not send for the shop's own reasons; retry_at: not tried
  // again before then (RETRY_GAPS)
  await db.exec(`CREATE TABLE IF NOT EXISTS ${N} (id TEXT PRIMARY KEY, number TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, handed_at TEXT, held_at TEXT, retry_at TEXT, sent_at TEXT, dot_at TEXT, tracking TEXT, tries INTEGER NOT NULL DEFAULT 0, error TEXT)`);
  const cols = new Set((await rows<{ name: string }>(db, `PRAGMA table_info(${N})`)).map(c => c.name)); // a table made before them
  // confirmed_at (27 Dec 2026): the team confirmed the parcel left with its tracking number, so no undo window
  for (const c of ['handed_at', 'held_at', 'retry_at', 'confirmed_at']) if (!cols.has(c)) await db.exec(`ALTER TABLE ${N} ADD COLUMN ${c} TEXT`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${N}_state ON ${N} (state, created_at)`);
  ready.add(db);
}

// ---------- made when an order is marked shipped, withdrawn when that is undone ----------
type Candidate = { id: string; number: string | null; email: string | null; erased_at: string | null; handed: string | null };
const usable = (c: { email: string | null; erased_at: string | null }) => !c.erased_at && SAFE_ADDRESS.test(String(c.email || '').trim());
/** The real orders marked shipped, each side narrowed by the caller: a workshop order shipped or delivered (with its
 * parcel's address, if any), or a parcel handed over once the workshop no longer held its order. The workshop keeps an
 * order ORDER_DAYS from when it was placed, so a parcel handed over before then was the workshop's to mark; an Undo in
 * the workshop clears the parcel's hand-over too, so it still stands once the order is gone. `handed`: when. */
const SHIPPED = (w: string, s: string) => `SELECT w.id, w.number, s.email, s.erased_at, MAX(COALESCE(s.handed_at, ''), COALESCE(w.shipped_at, '')) AS handed FROM workshop_orders w LEFT JOIN shipments s ON s.id = w.id WHERE w.status IN ('shipped', 'delivered') AND ${REAL} AND ${w}
  UNION ALL SELECT s.id, s.number, s.email, s.erased_at, s.handed_at AS handed FROM shipments s WHERE s.handed_at IS NOT NULL AND ${REAL_PARCEL} AND NOT EXISTS (SELECT 1 FROM workshop_orders w WHERE w.id = s.id) AND julianday(s.handed_at) - julianday(s.created_at) >= ${ORDER_DAYS} AND ${s}`;
/** One notice per order (INSERT OR IGNORE: never a second one), 16 per statement (D1 takes 100 bound values a query). */
async function make(db: D1, list: Candidate[], t: string): Promise<number> {
  let made = 0;
  for (let i = 0; i < list.length; i += 16) {
    const part = list.slice(i, i + 16);
    made += changes(await run(db, `INSERT OR IGNORE INTO ${N} (id, number, state, created_at, updated_at, handed_at) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
      ...part.flatMap(c => [c.id, c.number || '', usable(c) ? 'waiting' : 'no-email', t, t, c.handed || t])));
  }
  return made;
}
/** A real order was just marked shipped (hand-over scan or workshop): its one notice. Nothing for a demo or test order,
 * nothing twice. The address is only looked at (is there one?), never kept. */
export async function noticeFor(db: D1, orderId: string): Promise<void> {
  await noticeSchema(db);
  await make(db, await rows<Candidate>(db, SHIPPED('w.id = ?', 's.id = ?'), orderId, orderId), new Date().toISOString());
}
/** The hand-over was undone (a scan or a tap by mistake): a notice nothing went out for yet is withdrawn, so nothing is
 * e-mailed for a parcel still in the workshop; handed over again, the order gets a fresh one. Sent or refused stays. As
 * a statement for the hand-over's Undo, which writes it together with the Undo (after noticeSchema). */
export const withdrawStatement = (db: D1, orderId: string): D1Statement => db.prepare(`DELETE FROM ${N} WHERE id = ? AND state IN ('waiting', 'sending', 'no-email', 'expired') AND sent_at IS NULL AND dot_at IS NULL`).bind(orderId);
export async function withdrawNotice(db: D1, orderId: string): Promise<number> {
  await noticeSchema(db);
  return changes(await withdrawStatement(db, orderId).run());
}

// ---------- sending ----------
type Live = { handed_at: string | null; shipped_at: string | null; wid: string | null; status: string | null; noted: string | null };
/** When the order was handed over (the latest of the scan and the workshop's tap: each opens its own undo window), if
 * that still stands. While the workshop holds the order its status decides (its Undo and the hand-over's both move it
 * back); once it no longer does (orders go after ORDER_DAYS), the parcel's hand-over, or else the one the notice was made
 * for (marked shipped in the workshop before its order went: nothing can undo that any more). */
const handedAt = (r: Live): number | null => {
  if (r.wid) return r.status === 'shipped' || r.status === 'delivered' ? Math.max(msOf(r.handed_at), msOf(r.shipped_at)) || msOf(r.noted) || null : null;
  return msOf(r.handed_at) || msOf(r.noted) || null;
};
type Waiting = Live & { id: string; created_at: string; tracking: string | null; held_at: string | null; retry_at: string | null; confirmed_at?: string | null; is_real: number };
/** A waiting notice as the order stands now (LIVE): withdrawn (the hand-over undone, or not a real order), dropped (too
 * late: NOTICE_DAYS after the hand-over, or after the last run that held it back, so a notice is never dropped for the
 * shop's own mail), left for a later run, or sent (the undo window over, the parcel has its tracking number or waited
 * long enough for one, and no gap after a try still running). */
const verdict = (r: Waiting, at: number): 'withdraw' | 'expire' | 'wait' | 'send' => {
  const handed = handedAt(r);
  if (handed === null || !Number(r.is_real)) return 'withdraw';
  if (at > Math.max(handed, msOf(r.held_at)) + NOTICE_DAYS * DAY) return 'expire';
  // confirmed by the team with its tracking number (shipNoticeNow): no undo window to wait for
  const undoEnd = r.confirmed_at && r.tracking ? handed : handed + UNDO_MS;
  return at < undoEnd || (!r.tracking && at < handed + TRACKING_WAIT_HOURS * HOUR) || at < msOf(r.retry_at) ? 'wait' : 'send';
};
const LIVE = `SELECT n.id, n.created_at, n.handed_at AS noted, n.held_at, n.retry_at, n.confirmed_at, s.handed_at, s.tracking, w.id AS wid, w.status, w.shipped_at,
    (COALESCE(w.demo, 0) = 0 AND COALESCE(s.demo, 0) = 0 AND COALESCE(w.number, s.number, n.number) NOT LIKE 'TEST-%') AS is_real
    FROM ${N} n LEFT JOIN shipments s ON s.id = n.id LEFT JOIN workshop_orders w ON w.id = n.id`;
export type NoticeRun = { mailer: boolean; made: number; sent: number; unconfirmed: number; failed: number; waiting: number; expired: number; withdrawn: number; error: string | null };

/** The invoice the shipping e-mail carries (Abdullah, 27 Dec 2026): the parcel's own bill, the paper the confirmation
 * e-mail and the back office give, with its words in the buyer's language (worker/delivery.ts parcelBillPdfIn). Only
 * while the money stands: a payment recorded as paid, with the amount of the bill, never refunded (even in part) nor
 * disputed; and only from the parcel's own bill, address kept. Otherwise null: the e-mail goes without it, as before. */
export async function invoiceFile(db: D1, id: string, lang: Lang): Promise<{ name: string; type: string; base64: string } | null> {
  try {
    const [p] = await rows<{ status: string; paid_at: string | null; paid_minor: number | null; refunded_minor: number | null; disputed: number | null }>(db,
      'SELECT status, paid_at, paid_minor, refunded_minor, disputed FROM payments WHERE id = ?', id);
    if (!p || p.status !== 'paid' || !p.paid_at || Number(p.refunded_minor || 0) > 0 || Number(p.disputed || 0) === 1) return null;
    const [s] = await rows<{ bill: string | null; erased_at: string | null; line1: string | null; name: string | null }>(db, 'SELECT bill, erased_at, line1, name FROM shipments WHERE id = ?', id);
    if (!s?.bill || s.erased_at || !s.line1 || !s.name) return null;
    const total = (JSON.parse(s.bill) as { totalMinor?: unknown }).totalMinor;
    if (p.paid_minor !== null && p.paid_minor !== undefined && Number(p.paid_minor) !== Number(total)) return null;
    const b = await (await import('./delivery.ts')).parcelBillPdfIn(db, id, lang);
    return 'error' in b ? null : { name: b.file, type: 'application/pdf', base64: btoa(b.pdf) };
  } catch { return null; }
}

/** One e-mail for a notice this run has claimed. `handed`: the hand-over's time; `stamp` gives the time now. */
async function deliver(env: MailEnv, db: D1, n: Notice, handed: number, at: Date, stamp: () => string): Promise<'ok' | 'unconfirmed' | 'mailer' | 'failed' | 'retry' | 'skip'> {
  // this run's claim (the state and the stamp it was taken with): every write below, the mark before the final dot
  // included, touches the notice only while it is still this very claim
  const mine = 'id = ? AND state = ? AND updated_at = ?', me = [n.id, 'sending', n.updated_at];
  const set = (q: string, ...v: unknown[]) => run(db, `UPDATE ${N} SET ${q}, updated_at = ? WHERE ${mine}`, ...v, stamp(), ...me);
  const giveUp = (error: string) => set("state = 'failed', error = ?, tries = tries + 1", error);
  // the address, the language and the tracking number as they are now (read here, never copied into the notice)
  const [s] = await rows<{ email: string | null; lang: string | null; tracking: string | null; erased_at: string | null }>(db, 'SELECT email, lang, tracking, erased_at FROM shipments WHERE id = ?', n.id);
  const email = String(s?.email || '').trim();
  if (!s || !usable({ email, erased_at: s.erased_at })) { await set("state = 'no-email', error = NULL"); return 'skip'; }
  const tracking = s.tracking || null;
  // the number was taken off since the run looked: the notice waits for it again (not a try)
  if (!tracking && at.getTime() < handed + TRACKING_WAIT_HOURS * HOUR) { await set("state = 'waiting'"); return 'skip'; }
  const lang = langOf(s.lang);
  // the order's invoice in the buyer's language, when the money still stands (never a « paid » paper for a refund)
  const invoice = await invoiceFile(db, n.id, lang);
  const mail = shipMail({ lang, number: n.number, tracking, colissimo: !!tracking && isColissimo(tracking), shopEmail: MAIL_FROM, invoice: !!invoice });
  let data: string;
  try { data = mimeMessage({ from: MAIL_FROM, fromName: BRAND.name, to: email, ...mail, lang, id: newMessageId(MAIL_FROM.split('@')[1]), date: new Date(stamp()), ...(invoice ? { attachments: [invoice] } : {}) }); }
  catch { await giveUp('This address cannot be used in an e-mail.'); return 'failed'; }
  // just before the last line goes out: the notice is marked, with the number it carries (a send cut off from here on is
  // never repeated), and only while it is still this run's claim (Undo may have withdrawn it, another run taken it back)
  let fenced = false;
  const beforeDot = async () => { if (!changes(await run(db, `UPDATE ${N} SET dot_at = ?, tracking = ? WHERE ${mine}`, stamp(), tracking, ...me))) { fenced = true; throw new Error('the notice is no longer this run\'s to send'); } };
  // a server may quote the address in its refusal: mail.ts cuts it out of the whole refusal (no mask either: the notice
  // keeps no part of it)
  const r = await sendMail(env, email, data, { beforeDot });
  const t = stamp();
  if (r.ok) { await set("state = 'sent', sent_at = ?, error = NULL", t); return 'ok'; }
  if (fenced) return 'skip'; // nothing went out
  // the whole e-mail went out but Zoho's answer never came: it may be in the buyer's mailbox, so never again
  if (r.unconfirmed) { await set("state = 'sent', sent_at = ?, error = ?", t, UNCONFIRMED); return 'unconfirmed'; }
  // refused for good: only a refusal of the address itself (« 550 5.1.1 » no such mailbox)
  if (r.permanent && !r.mailer) { await giveUp(r.error); return 'failed'; }
  // anything else may pass later (« 451 4.7.1 » try again later, the account blocked for a while, the sender down): the
  // notice waits, tried again after a growing gap once the message had begun (a sign-in or connection failure: with the
  // next run), until its NOTICE_DAYS are over; never given up for a count of tries
  const tries = n.tries + (r.begun ? 1 : 0);
  await set("state = 'waiting', error = ?, tries = ?, retry_at = ?", r.error, tries, r.begun ? retryAt(Date.parse(t), tries) : null);
  return r.mailer ? 'mailer' : 'retry';
}

/** The 30-minute run: makes the missing notices, withdraws those whose hand-over was undone, drops those too late, and
 * sends at most `limit` that are due. Sends nothing while the mail secret is missing. Returns counts only. */
export async function processShipNotices(env: MailEnv, at: Date = new Date(), o: { limit?: number; only?: string } = {}): Promise<NoticeRun> {
  const out: NoticeRun = { mailer: mailerReady(env), made: 0, sent: 0, unconfirmed: 0, failed: 0, waiting: 0, expired: 0, withdrawn: 0, error: null };
  const db = env.DB;
  if (!db) return out;
  await deliverySchema(db); // the parcels and the workshop orders (a run can come before any order)
  await noticeSchema(db);
  const limit = Math.max(1, Math.min(Math.floor(o.limit ?? 40), 500));
  // a claim carries the time it is taken (never earlier than the run's own time, which the tests move forward)
  const stamp = () => new Date(Math.max(Date.now(), at.getTime())).toISOString();
  // a send cut off half-way (the Worker stopped): before its last line the notice waits again; once that line may have
  // gone out it counts as sent, with the note
  const stale = new Date(at.getTime() - CLAIM_MS).toISOString();
  // one order's notice only (shipNoticeNow): its claim and send, none of the run's housekeeping
  const only = o.only ? ' AND n.id = ?' : '', onlyArg = o.only ? [o.only] : [];
  if (!o.only) {
    await run(db, `UPDATE ${N} SET state = 'waiting', tries = tries + 1, error = 'Interrupted while sending.', updated_at = ? WHERE state = 'sending' AND dot_at IS NULL AND updated_at < ?`, stamp(), stale);
    await run(db, `UPDATE ${N} SET state = 'sent', sent_at = COALESCE(sent_at, dot_at), error = ?, updated_at = ? WHERE state = 'sending' AND dot_at IS NOT NULL AND updated_at < ?`, UNCONFIRMED, stamp(), stale);
    await run(db, `DELETE FROM ${N} WHERE created_at < ?`, new Date(at.getTime() - 365 * DAY).toISOString());
    // every real order marked shipped lately that has no notice yet, whatever marked it
    const since = new Date(at.getTime() - NOTICE_DAYS * DAY).toISOString();
    const none = (id: string) => `NOT EXISTS (SELECT 1 FROM ${N} n WHERE n.id = ${id})`;
    out.made = await make(db, await rows<Candidate>(db, `${SHIPPED(`(w.shipped_at > ? OR s.handed_at > ?) AND ${none('w.id')}`, `s.handed_at > ? AND ${none('s.id')}`)} ORDER BY handed LIMIT 200`, since, since, since), stamp());
  }
  const list = await rows<Waiting>(db, `${LIVE} WHERE n.state = 'waiting'${only} ORDER BY n.created_at LIMIT 1000`, ...onlyArg);
  let sent = 0, down = false;
  for (const r of list) {
    const v = verdict(r, at.getTime());
    if (v === 'withdraw') { out.withdrawn += await withdrawNotice(db, r.id); continue; }
    if (v === 'expire') { out.expired += changes(await run(db, `UPDATE ${N} SET state = 'expired', updated_at = ? WHERE id = ? AND state = 'waiting'`, stamp(), r.id)); continue; }
    if (!out.mailer || down || sent >= limit || v === 'wait') continue;
    // claimed only as this run saw it (sends take minutes): a notice withdrawn and made again meanwhile (Undo then a new
    // hand-over, the workshop's Undo then Handed to the carrier again) is a new one, with its own 2 hours
    const [n] = await rows<Notice>(db, `UPDATE ${N} SET state = 'sending', dot_at = NULL, updated_at = ? WHERE id = ? AND state = 'waiting' AND created_at = ? AND handed_at IS ? RETURNING *`, stamp(), r.id, r.created_at, r.noted);
    if (!n) continue; // another run took it, or it is no longer the notice this run saw
    // and the order as it stands now that the notice is this run's: the hand-over may have been undone or made again since
    // (a scan after the workshop's tap opens its own 2 hours), or another run tried it: given back untouched, or withdrawn
    const [fresh] = await rows<Waiting>(db, `${LIVE} WHERE n.id = ?`, n.id), again = fresh ? verdict(fresh, at.getTime()) : 'withdraw';
    if (again === 'withdraw') { out.withdrawn += changes(await run(db, `DELETE FROM ${N} WHERE id = ? AND state = 'sending' AND updated_at = ? AND sent_at IS NULL AND dot_at IS NULL`, n.id, n.updated_at)); continue; }
    if (again !== 'send') { await run(db, `UPDATE ${N} SET state = 'waiting', updated_at = ? WHERE id = ? AND state = 'sending' AND updated_at = ?`, stamp(), n.id, n.updated_at); continue; }
    sent++;
    const res = await deliver(env, db, n, handedAt(fresh)!, at, stamp);
    if (res === 'ok') out.sent++; else if (res === 'unconfirmed') { out.sent++; out.unconfirmed++; } else if (res === 'failed') out.failed++;
    if (res === 'mailer') { down = true; out.error = (await rows<{ error: string | null }>(db, `SELECT error FROM ${N} WHERE id = ?`, n.id))[0]?.error || null; } // the others wait for the next run
  }
  // the shop's own mail could not send this run (no secret, or the sender failing): every waiting notice is held, so it
  // waits for the mail however long that takes, and goes once it works
  if (!out.mailer || down) await run(db, `UPDATE ${N} SET held_at = ? WHERE state = 'waiting'${only.replace('n.id', 'id')}`, stamp(), ...onlyArg);
  out.waiting = Number((await rows<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${N} WHERE state = 'waiting'${only.replace('n.id', 'id')}`, ...onlyArg))[0]?.n || 0);
  return out;
}

/** The team confirmed this order's parcel left with its tracking number (Owner, 27 Dec 2026): its notice is made if
 * missing (real orders only), marked confirmed, and sent now in the buyer's language with the number and La Poste's
 * link, through the run's own claim, so it goes exactly once however many times it is confirmed. Without a tracking
 * number nothing changes (the notice waits for one, as before). The 30-minute run stays the backup. */
export async function shipNoticeNow(env: MailEnv, orderId: string, at: Date = new Date()): Promise<NoticeRun | null> {
  const db = env.DB;
  if (!db) return null;
  await noticeFor(db, orderId);
  const [s] = await rows<{ tracking: string | null; handed_at: string | null }>(db, 'SELECT tracking, handed_at FROM shipments WHERE id = ?', orderId);
  if (!s?.tracking) return null;
  await run(db, `UPDATE ${N} SET confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ? AND state = 'waiting'`, at.toISOString(), orderId);
  return processShipNotices(env, at, { limit: 1, only: orderId });
}

// ---------- what the team's screens show (never the address) ----------
/** One line's facts: waiting (until when, with or without a tracking number, the mail secret set or not, the last try's
 * error), being sent, sent (when, with a tracking number or not, confirmed by Zoho or not), failed (why), no e-mail
 * address on the order, or dropped (more than NOTICE_DAYS after the hand-over). */
export type NoticeView = { state: string; until?: string; tracking?: boolean; mailer?: boolean; error?: string | null; sentAt?: string | null; sentTracking?: boolean; unconfirmed?: boolean };
type ViewRow = { id: string; state: string; created_at: string; confirmed_at?: string | null; noted: string | null; retry_at: string | null; sent_at: string | null; sent_tracking: string | null; error: string | null; handed_at: string | null; tracking: string | null; shipped_at: string | null };
const view = (r: ViewRow, mailer: boolean, now: number): NoticeView => {
  if (r.state === 'waiting') {
    const handed = Math.max(msOf(r.handed_at), msOf(r.shipped_at)) || msOf(r.noted) || msOf(r.created_at);
    // the run that tries it next: the first once it is due and any gap after a try is over, or, due already, the next one
    return { state: 'waiting', until: new Date(nextRun(Math.max(handed + (r.tracking ? (r.confirmed_at ? 0 : UNDO_MS) : TRACKING_WAIT_HOURS * HOUR), msOf(r.retry_at), now))).toISOString(), tracking: !!r.tracking, mailer, error: r.error };
  }
  if (r.state === 'sent') return { state: 'sent', sentAt: r.sent_at, sentTracking: !!r.sent_tracking, unconfirmed: r.error === UNCONFIRMED };
  if (r.state === 'failed') return { state: 'failed', error: r.error };
  return { state: r.state };
};
/** The notices of these orders, by order id (90 ids a query: D1 takes 100 bound values). */
export async function noticeMap(env: MailEnv, ids: string[]): Promise<Map<string, NoticeView>> {
  const out = new Map<string, NoticeView>(), db = env.DB, list = [...new Set(ids.filter(Boolean))];
  if (!db || !list.length) return out;
  await noticeSchema(db);
  const mailer = mailerReady(env), now = Date.now();
  for (let i = 0; i < list.length; i += 90) {
    const part = list.slice(i, i + 90);
    for (const r of await rows<ViewRow>(db, `SELECT n.id, n.state, n.created_at, n.confirmed_at, n.handed_at AS noted, n.retry_at, n.sent_at, n.tracking AS sent_tracking, n.error, s.handed_at, s.tracking, w.shipped_at FROM ${N} n LEFT JOIN shipments s ON s.id = n.id LEFT JOIN workshop_orders w ON w.id = n.id WHERE n.id IN (${marks(part.length)})`, ...part)) out.set(r.id, view(r, mailer, now));
  }
  return out;
}
/** The same list with each one's `notice` (none on an order without one). Never fails: if the notices cannot be read, the
 * list comes without their lines, so a fault here never blanks a team screen. */
export async function withNotices<T extends { id?: unknown }>(env: MailEnv, items: T[], shipped: (x: T) => boolean): Promise<(T & { notice?: NoticeView })[]> {
  const map = await noticeMap(env, items.filter(shipped).map(x => String(x.id || ''))).catch(e => { console.log('ship notice lines not read', String((e as Error)?.message || e).slice(0, 120)); return new Map<string, NoticeView>(); });
  return items.map(x => { const v = map.get(String(x.id || '')); return v ? { ...x, notice: v } : x; });
}
