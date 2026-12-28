// The shipping e-mail (Abdullah's and Owner's request of 18 Dec 2026): when the team marks a REAL order shipped, by the
// hand-over scan, the workshop's « Handed to the carrier » or any other path, the buyer gets ONE e-mail from support@
// with the tracking number and La Poste's tracking link, without anyone pressing send.
//   N1  one e-mail per order, once the 2-hour undo window is over, even when scanned again or marked shipped twice
//   N2  undone within the window (hand-over or workshop): no e-mail; handed over again: one
//   N3  demo and test orders: never
//   N4  no mail secret: it waits (the screens say so), then goes once the secret is set
//   N5  no tracking number yet: it waits for one until 24 hours after the hand-over, then goes without it
//   N6  six languages, each with the tracking number, La Poste's link and the support address; Arabic right to left
//   N7  the address never in the logs, the queue table or the team's screens; a refusal keeps its reason without it
//   N8  a temporary refusal is tried again, ever more seldom, until NOTICE_DAYS end; an unconfirmed send is never repeated
//   N9  the 30-minute Cron Trigger sends them; the daily one keeps its jobs and sends none
//   N10 the team's screens: one line per shipped order, every phrase in the French dictionary
//   N11 a test order from the back office never fails on a colour sold out or too short (N3 used to, now and then)
//   N12 a hand-over undone after the order was marked delivered (by mistake): back to ready, no e-mail, no review invite
//   N13 an order the workshop no longer holds (ORDER_DAYS): its parcel's hand-over still makes one, a missing one is made
//       by the run, one marked shipped before the order went still goes; a hand-over the workshop undid stays undone
//   N14 undone while the e-mail is being written: its last line never goes
//   N15 a send cut off half-way: before its last line it goes once later, after it never again; a live claim is left alone
//   N16 the latest of the scan and the workshop's tap opens the 2-hour window
//   N17 dropped NOTICE_DAYS after the hand-over when the mail worked; while the shop's mail cannot send, it waits, then goes
//   N18 after « try again later » the screens show the next run, never a time already past
//   N19 a fault reading the e-mails never blanks a team screen; the hand-over's Undo is all or nothing
//   N20 withdrawn and made again, or its hand-over moved, while a run is busy: never sent with the old time
//   N21 « try again later » and a block of the sending account: tried after 30 min, 1 h, 2 h, 4 h, then every 12 h
//   N22 a long refusal: the address taken out before the cut at 200 characters, no « < » left open
//   N23 the workshop's Undo undoes the scan too: nothing goes once the workshop has dropped an order over 30 days old
//   N24 the workshop's Undo is all or nothing
//   N25 one brand frame for both e-mails; the review invite's HTML unchanged, byte for byte
//   N27 the e-mail carries the order's invoice (the parcel's bill) in the buyer's language while the money stands; never
//       for a refund, a dispute, an unpaid or differently paid order; Arabic gets the French paper (Abdullah, 27 Dec 2026)
// The Worker runs as on Cloudflare (src/worker/index.ts) against a node:sqlite database; the mail server is a fake.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { fakeSmtp, readMime, lostAnswer, type Received } from './fake-smtp.ts';
import { colissimoKey, s10Key, isColissimo, laPosteUrl } from '../src/core/parcel-codes.ts';
import type { Dial } from '../src/worker/mail.ts';

ensureBuilt();
type Ctx = { waitUntil(p: Promise<unknown>): void };
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: Ctx): Promise<Response>; scheduled(e: unknown, env: unknown, ctx: Ctx): Promise<void> };
const { processShipNotices, SHIP_CRON, TRACKING_WAIT_HOURS, NOTICE_DAYS, nextRun } = await import('../src/worker/ship-notice.ts');
const { SHIP_WORDS, shipMail } = await import('../src/worker/ship-mail.ts');
const { UNCONFIRMED, MAX_TRIES } = await import('../src/worker/review-invites.ts');
const { UNDO_MS } = await import('../src/worker/delivery.ts');
const { useDial } = await import('../src/worker/mail.ts');
const { testOrder, cutFits, ORDER_DAYS } = await import('../src/worker/workshop.ts');
const { shipMailLine } = await import('../src/client/ship-mail-line.ts');
const { FR } = await import('../src/client/admin-fr.ts');

const DB = d1(), KEY = 'test-owner-key-shipping-0123456789', BASE = 'https://shop.test';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const plain = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' } as Record<string, unknown>; // demo: orders come in through the workshop's POST /api/orders
const withMail = { ...plain, ZOHO_SMTP_PASSWORD: 'app-pass-test' };
const waits: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
/** A request to the Worker; `auth` signs in with the owner key. */
const call = async (path: string, o: { method?: string; body?: unknown; auth?: boolean; env?: Record<string, unknown> } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { origin: BASE, 'cf-connecting-ip': `10.2.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), o.env || plain, ctx);
  await settle();
  const type = r.headers.get('content-type') || '';
  return { status: r.status, json: type.includes('json') ? await r.json() as Record<string, any> : {} as Record<string, any> };
};
const all = async (q: string, ...v: unknown[]) => (await DB.prepare(q).bind(...v).all()).results as Record<string, any>[];
const hours = (h: number) => new Date(Date.now() + h * 3600e3);
/** One 30-minute run, as if it ran `at` (the mail secret set unless `env` says otherwise). */
const run = (at: Date, env: Record<string, unknown> = withMail) => processShipNotices(env as never, at, { limit: 500 });
const rowsOf = (id: string) => all('SELECT * FROM ship_notices WHERE id = ?', id);
const noticeRow = async (id: string) => (await rowsOf(id))[0];
const mails = (sent: Received[], addr: string) => sent.filter(s => s.to === addr);
/** A valid Colissimo parcel number, one per `i`. */
const trackingNo = (i: number) => { const ten = String(148200 + i).padStart(10, '0'); return `6A${ten}${colissimoKey(ten)}`; };

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; variants: { id: string; stock?: string; maxCm?: number; totalCm?: number }[] }[] };
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece' && p.variants.length);
let n = 0;
/** An order placed in the shop (every order is a demo order until real payment), then made real by hand, as real payment will. */
async function order(o: { email?: string; lang?: string; real?: boolean } = {}) {
  const number = `LN-2612-${String(700 + ++n).padStart(4, '0')}`, email = o.email ?? `ship${n}@example.com`;
  const r = await call('/api/orders', { method: 'POST', body: { number, method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse', address: '5 rue du Tissu', phone: '0611223344', email, lang: o.lang ?? 'fr', key: crypto.randomUUID(), lines: metre.slice(0, 2).map(p => ({ v: p.variants[0].id, q: 200 })) } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const [w] = await all('SELECT id, number FROM workshop_orders WHERE number = ?', r.json.number);
  if (o.real !== false) { await DB.prepare('UPDATE workshop_orders SET demo = 0 WHERE id = ?').bind(w.id).run(); await DB.prepare('UPDATE shipments SET demo = 0 WHERE id = ?').bind(w.id).run(); }
  return { id: w.id as string, number: w.number as string, email };
}
const scan = (code: string, after?: string) => call('/api/handover/scan', { method: 'POST', body: { code, ...(after ? { after } : {}) }, auth: true });
const move = (id: string, status: string) => call(`/api/staff/orders/${id}`, { method: 'POST', body: { status }, auth: true });
const typeTracking = (id: string, tracking: string) => call('/api/station/tracking', { method: 'POST', body: { id, tracking }, auth: true });
const staffOrder = async (id: string) => (await call('/api/staff/orders', { auth: true })).json.orders.find((x: { id: string }) => x.id === id);
const undo = (number: string) => call('/api/handover/undo', { method: 'POST', body: { number }, auth: true });
/** Handed over `h` hours ago: the parcel's scan and the workshop's tap. */
const handedAgo = async (id: string, h: number) => {
  const back = new Date(Date.now() - h * 3600e3).toISOString();
  await DB.prepare('UPDATE shipments SET handed_at = ? WHERE id = ?').bind(back, id).run();
  await DB.prepare('UPDATE workshop_orders SET shipped_at = ? WHERE id = ?').bind(back, id).run();
  return back;
};

test('N1: a real order handed over gets one e-mail once the 2-hour undo window is over, with its tracking number and La Poste\'s link; never two', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order();
    assert.equal((await scan(o.number)).status, 200);
    assert.equal((await rowsOf(o.id)).length, 1, 'one row, made at the hand-over');
    assert.equal((await noticeRow(o.id)).state, 'waiting');
    assert.equal((await scan(o.number)).json.already, true, 'scanned again');
    const tracking = trackingNo(1);
    assert.equal((await scan(tracking, o.number)).json.linked, true);
    assert.equal((await move(o.id, 'shipped')).status, 200, 'marked shipped a second time');
    // Owner, 27 Dec 2026: the tracking number scanned on a parcel handed over confirms it left, so the e-mail does not wait for the
    // undo window: the shop sends it at once (shipNoticeNow; these calls have no mail secret), or the next run does
    await run(hours(1.5));
    assert.equal(mails(f.sent, o.email).length, 1, 'confirmed with its number: no undo window');
    assert.equal(UNDO_MS, 2 * 3600e3);
    await Promise.all([run(hours(2.2)), run(hours(2.2))]);
    assert.equal(mails(f.sent, o.email).length, 1, 'one e-mail, even with two runs at once');
    const sent = mails(f.sent, o.email)[0], m = readMime(sent.data);
    assert.equal(sent.from, 'support@avenuetissu.com');
    assert.ok(m.subject.includes(o.number), m.subject);
    const link = `https://www.laposte.fr/outils/suivre-vos-envois?code=${tracking}`;
    assert.equal(laPosteUrl(tracking), link);
    assert.ok(m.text.includes(link) && m.html.includes(link), 'La Poste\'s tracking link');
    assert.ok(m.text.includes(tracking) && /Colissimo/.test(m.text));
    assert.ok(m.text.includes('support@avenuetissu.com'));
    assert.equal(m.headers['auto-submitted'], 'auto-generated');
    assert.equal(m.headers['list-unsubscribe'], undefined, 'a service e-mail about the order, not a mailing');
    // scanned and marked shipped again after it went out, and later runs: still one
    await scan(o.number); await move(o.id, 'shipped');
    for (const h of [3, 30, 24 * 6]) await run(hours(h));
    assert.equal(mails(f.sent, o.email).length, 1);
    const rows = await rowsOf(o.id);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].state, rows[0].tracking, rows[0].number], ['sent', tracking, o.number]);
    // the workshop's « Handed to the carrier » (no scan), the tracking number typed by hand: one e-mail too
    const o2 = await order();
    assert.equal((await move(o2.id, 'shipped')).status, 200);
    assert.equal((await noticeRow(o2.id)).state, 'waiting');
    const t2 = trackingNo(2);
    assert.equal((await typeTracking(o2.id, t2)).status, 200);
    await run(hours(2.2)); await run(hours(4));
    assert.equal(mails(f.sent, o2.email).length, 1);
    assert.ok(readMime(mails(f.sent, o2.email)[0].data).text.includes(laPosteUrl(t2)));
  } finally { useDial(null); }
});

test('N2: a hand-over undone within the window sends nothing, nor the workshop\'s Undo; handed over again, it sends one', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order();
    await scan(o.number); await scan(trackingNo(3), o.number);
    assert.equal((await call('/api/handover/undo', { method: 'POST', body: { number: o.number }, auth: true })).status, 200);
    assert.equal((await rowsOf(o.id)).length, 0, 'withdrawn: nothing had gone out');
    await run(hours(2.2)); await run(hours(30));
    assert.equal(mails(f.sent, o.email).length, 0);
    // the workshop: Handed to the carrier, then Undo
    const o2 = await order();
    await move(o2.id, 'shipped'); await move(o2.id, 'ready');
    assert.equal((await rowsOf(o2.id)).length, 0);
    await run(hours(30));
    assert.equal(mails(f.sent, o2.email).length, 0);
    // put back by a path that withdrew nothing: the run sees the hand-over no longer stands and sends nothing
    const o3 = await order();
    await scan(o3.number); await scan(trackingNo(4), o3.number);
    await DB.prepare("UPDATE workshop_orders SET status = 'ready', shipped_at = NULL WHERE id = ?").bind(o3.id).run();
    await DB.prepare('UPDATE shipments SET handed_at = NULL, handed_by = NULL WHERE id = ?').bind(o3.id).run();
    await run(hours(30));
    assert.equal(mails(f.sent, o3.email).length, 0);
    assert.equal((await rowsOf(o3.id)).length, 0);
    // the first one handed over again (its tracking number kept): the scan confirms it left with its number, so one
    // e-mail with the next run, not 2 hours later (Owner, 27 Dec 2026)
    await scan(o.number);
    await run(hours(1)); assert.equal(mails(f.sent, o.email).length, 1);
    await run(hours(2.2)); assert.equal(mails(f.sent, o.email).length, 1, 'never two');
  } finally { useDial(null); }
});

test('N3: demo and test orders never get one', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const demo = await order({ real: false });
    await scan(demo.number); await scan(trackingNo(5), demo.number); await move(demo.id, 'shipped');
    assert.equal((await rowsOf(demo.id)).length, 0);
    await run(hours(30));
    assert.equal(mails(f.sent, demo.email).length, 0);
    // a test order from Delivery and prices, even made real by hand: its number says what it is
    const t = await call('/api/admin/print/test-order', { method: 'POST', body: {}, auth: true });
    assert.equal(t.status, 200, JSON.stringify(t.json));
    await DB.prepare('UPDATE workshop_orders SET demo = 0 WHERE number = ?').bind(t.json.number).run();
    await DB.prepare('UPDATE shipments SET demo = 0 WHERE number = ?').bind(t.json.number).run();
    assert.equal((await scan(t.json.number)).status, 200);
    assert.equal((await all('SELECT * FROM ship_notices WHERE number = ?', t.json.number)).length, 0, 'no notice made at the hand-over');
    await run(hours(30));
    assert.equal((await all('SELECT * FROM ship_notices WHERE number = ?', t.json.number)).length, 0);
    assert.equal(f.sent.filter(s => s.to.endsWith('.invalid')).length, 0);
    assert.equal((await staffOrder(demo.id)).notice, undefined, 'no line for a demo order');
  } finally { useDial(null); }
});

test('N4: without the mail secret the e-mail waits, and the screens say so; it goes once the secret is set', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order();
    await scan(o.number); await scan(trackingNo(6), o.number);
    const r = await run(hours(3), plain);
    assert.equal(r.mailer, false);
    assert.equal(f.connections(), 0, 'not even a connection');
    assert.equal((await noticeRow(o.id)).state, 'waiting');
    const w = await staffOrder(o.id);
    assert.deepEqual([w.notice.state, w.notice.mailer, w.notice.tracking], ['waiting', false, true]);
    await run(hours(3));
    assert.equal(mails(f.sent, o.email).length, 1);
    const after = (await call('/api/staff/orders', { auth: true, env: withMail })).json.orders.find((x: { id: string }) => x.id === o.id);
    assert.equal(after.notice.state, 'sent');
    assert.ok(Date.parse(after.notice.sentAt) > 0 && after.notice.sentTracking === true);
  } finally { useDial(null); }
});

test('N5: without a tracking number the e-mail waits for one until 24 hours after the hand-over, then goes without it', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    assert.equal(TRACKING_WAIT_HOURS, 24);
    const o = await order();
    await scan(o.number);
    await run(hours(2.5)); await run(hours(23.5));
    assert.equal(mails(f.sent, o.email).length, 0, 'waiting for the tracking number');
    const q = (await call('/api/station/queue', { auth: true })).json.parcels.find((p: { id: string }) => p.id === o.id);
    assert.deepEqual([q.notice.state, q.notice.tracking], ['waiting', false]);
    // the time shown is the run that sends it: the first half hour (UTC) at or after 24 hours past the hand-over
    assert.equal(Date.parse(q.notice.until), nextRun(Date.parse(q.handed_at) + 24 * 3600e3), 'until the first run 24 hours after the hand-over');
    assert.equal(new Date(q.notice.until).getUTCMinutes() % 30, 0);
    assert.ok(Date.parse(q.notice.until) - (Date.parse(q.handed_at) + 24 * 3600e3) < 30 * 60e3);
    assert.deepEqual([nextRun(Date.UTC(2026, 11, 18, 14, 0)), nextRun(Date.UTC(2026, 11, 18, 14, 0, 1)), nextRun(Date.UTC(2026, 11, 18, 14, 31))], [Date.UTC(2026, 11, 18, 14, 0), Date.UTC(2026, 11, 18, 14, 30), Date.UTC(2026, 11, 18, 15, 0)]);
    await run(hours(24.5));
    assert.equal(mails(f.sent, o.email).length, 1);
    const m = readMime(mails(f.sent, o.email)[0].data);
    assert.ok(!m.text.includes('laposte.fr') && !m.html.includes('laposte.fr'), 'no tracking link without a number');
    assert.ok(m.text.includes(o.number));
    assert.equal((await noticeRow(o.id)).tracking, null);
    // a number typed after the window: the e-mail goes with the next run, with it
    const o2 = await order();
    await scan(o2.number);
    await run(hours(2.5));
    assert.equal(mails(f.sent, o2.email).length, 0);
    const t = trackingNo(7);
    assert.equal((await typeTracking(o2.id, t)).status, 200);
    const tq = (await call('/api/station/queue', { auth: true })).json.parcels.find((p: { id: string }) => p.id === o2.id);
    // Owner, 27 Dec 2026: the number typed on a parcel handed over confirms it left: due at once (the next run), not 2 hours later
    assert.ok(Date.parse(tq.notice.until) <= nextRun(Date.now()) && Date.parse(tq.notice.until) < nextRun(Date.parse(tq.handed_at) + UNDO_MS), 'with a number typed: due now');
    await run(hours(2.6));
    assert.equal(mails(f.sent, o2.email).length, 1);
    assert.ok(readMime(mails(f.sent, o2.email)[0].data).text.includes(laPosteUrl(t)));
  } finally { useDial(null); }
});

test('N6: in the buyer\'s language (six), each with the tracking number, La Poste\'s link and the support address; Arabic right to left; no price, no date', async () => {
  const L = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
  assert.deepEqual(Object.keys(SHIP_WORDS).sort(), [...L].sort());
  const keys = Object.keys(SHIP_WORDS.fr).sort();
  for (const l of L) assert.deepEqual(Object.keys(SHIP_WORDS[l]).sort(), keys, l);
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const subjects = new Set<string>();
    for (const [i, l] of L.entries()) {
      const o = await order({ lang: l }), t = trackingNo(10 + i);
      await scan(o.number); await scan(t, o.number);
      await run(hours(2.2));
      const got = mails(f.sent, o.email);
      assert.equal(got.length, 1, l);
      const m = readMime(got[0].data);
      assert.equal(m.headers['content-language'], l);
      assert.ok(m.html.includes(`<html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}">`), l);
      for (const part of [m.text, m.html]) {
        for (const must of [laPosteUrl(t), t, o.number, 'support@avenuetissu.com', 'Colissimo']) assert.ok(part.includes(must), `${l}: ${must}`);
        assert.ok(!part.includes('€'), `${l}: no price`);
      }
      assert.doesNotMatch(m.text, /\d{1,2}[/.]\d{1,2}([/.]\d{2,4})?\b/, `${l}: no date`);
      assert.ok(m.subject.includes(o.number), l);
      subjects.add(m.subject);
    }
    assert.equal(subjects.size, 6, 'each language its own words');
  } finally { useDial(null); }
  // Colissimo when the number is Colissimo's, neutral words otherwise; no link without a number
  const eight = '12345678', s10 = (p: string, c: string) => `${p}${eight}${s10Key(eight)}${c}`;
  assert.deepEqual([isColissimo(trackingNo(1)), isColissimo(s10('CP', 'FR')), isColissimo(s10('RR', 'FR')), isColissimo(s10('CP', 'DE')), isColissimo('not a number')], [true, true, false, false, false]);
  const neutral = shipMail({ lang: 'en', number: 'LN-2612-0001', tracking: s10('RR', 'FR'), colissimo: false, shopEmail: 'support@avenuetissu.com' });
  assert.ok(!/Colissimo/.test(neutral.text + neutral.html) && neutral.text.includes(laPosteUrl(s10('RR', 'FR'))));
  const none = shipMail({ lang: 'ar', number: 'LN-2612-0001', tracking: null, colissimo: false, shopEmail: 'support@avenuetissu.com' });
  assert.ok(!none.text.includes('laposte.fr') && none.html.includes('dir="rtl"') && none.text.includes('LN-2612-0001'));
});

test('N7: the address is never in the logs, in the queue table or on the team\'s screens; a refusal keeps its reason without it', async () => {
  const gone = await order({ email: 'gone.buyer@example.com' }), ok = await order();
  const seen: string[] = [], keep = { log: console.log, error: console.error, warn: console.warn, info: console.info, debug: console.debug };
  for (const k of Object.keys(keep) as (keyof typeof keep)[]) console[k] = (...a: unknown[]) => { seen.push(a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  const f = fakeSmtp({ rcpt: a => (a.startsWith('gone') ? `550 5.1.1 <${a}>: mailbox unavailable` : '250 Ok') }); useDial(f.dial);
  try {
    await scan(gone.number); await scan(trackingNo(20), gone.number);
    await scan(ok.number); await scan(trackingNo(21), ok.number);
    await run(hours(2.2));
    assert.equal(mails(f.sent, ok.email).length, 1);
    const row = await noticeRow(gone.id);
    assert.equal(row.state, 'failed');
    assert.match(row.error, /550/);
    assert.ok(!row.error.includes('gone.buyer'), 'the reason is kept, the address cut out');
    // a permanent refusal is never tried again
    const tries = () => f.log.filter(l => l.includes('gone.buyer')).length, before = tries();
    await run(hours(5)); await run(hours(30));
    await worker.scheduled({ cron: SHIP_CRON }, withMail, ctx); await settle();
    assert.equal(tries(), before);
    const w = await staffOrder(gone.id);
    assert.equal(w.notice.state, 'failed');
    assert.match(w.notice.error, /550/);
    const screens = JSON.stringify([(await call('/api/station/queue', { auth: true })).json, (await call('/api/handover/today', { auth: true })).json, (await call('/api/staff/orders', { auth: true })).json]);
    for (const a of [gone.email, ok.email]) assert.ok(!screens.includes(a), `${a} on a team screen`);
  } finally { Object.assign(console, keep); useDial(null); }
  const emails = (await all('SELECT email FROM shipments WHERE email IS NOT NULL')).map(r => String(r.email));
  assert.ok(emails.length >= 10);
  for (const line of seen) for (const a of emails) assert.ok(!line.includes(a), `logged: ${line}`);
  const cols = (await all('PRAGMA table_info(ship_notices)')).map(c => String(c.name));
  assert.ok(!cols.some(c => /mail|lang|name|address|phone/.test(c)), cols.join());
  const table = JSON.stringify(await all('SELECT * FROM ship_notices'));
  for (const a of emails) assert.ok(!table.includes(a) && !table.includes(a.split('@')[0]), `${a} in the queue table`);
});

test('N8: a temporary refusal is tried again, ever more seldom, until NOTICE_DAYS end (no count of tries ends it); a send without Zoho\'s answer counts as sent and is never repeated', async () => {
  let busy = true;
  const f = fakeSmtp({ rcpt: a => (a.startsWith('always') || (busy && a.startsWith('busy')) ? '451 4.7.1 Try again later' : '250 Ok') }); useDial(f.dial);
  try {
    const o = await order({ email: 'busy.buyer@example.com' }), a = await order({ email: 'always.busy@example.com' });
    await scan(o.number); await scan(trackingNo(30), o.number);
    await scan(a.number); await scan(trackingNo(31), a.number);
    await run(hours(2.2));
    const row = await noticeRow(o.id);
    assert.deepEqual([row.state, row.tries], ['waiting', 1]);
    assert.match(row.error, /451/);
    busy = false;
    await run(hours(2.8));
    assert.equal(mails(f.sent, o.email).length, 1);
    assert.equal((await noticeRow(o.id)).state, 'sent');
    // always busy: a run every half hour for a day and a half tries it 7 times (30 min, 1 h, 2 h, 4 h, then 12 h apart),
    // more than the review invites' MAX_TRIES, and it still waits; dropped once NOTICE_DAYS are over
    for (let h = 3; h <= 36; h += 0.5) await run(hours(h));
    const busyRow = await noticeRow(a.id), tries = f.log.filter(l => l.includes('always.busy')).length;
    assert.equal(busyRow.state, 'waiting');
    assert.ok(tries > MAX_TRIES && tries <= 8 && busyRow.tries === tries, `${tries} tries in 67 runs`);
    await run(hours(24 * NOTICE_DAYS + 3));
    assert.equal((await noticeRow(a.id)).state, 'expired');
  } finally { useDial(null); }
  const lost = lostAnswer('drop'); useDial(lost.dial);
  try {
    const o = await order();
    await scan(o.number); await scan(trackingNo(32), o.number);
    await run(hours(2.2));
    const row = await noticeRow(o.id);
    assert.deepEqual([row.state, row.error], ['sent', UNCONFIRMED]);
    assert.equal(mails(lost.sent, o.email).length, 1, 'Zoho has it');
    for (const h of [3, 5, 30]) await run(hours(h));
    assert.equal(mails(lost.sent, o.email).length, 1, 'never sent again');
    assert.equal((await staffOrder(o.id)).notice.unconfirmed, true);
  } finally { useDial(null); }
});

test('N9: the 30-minute Cron Trigger sends them (and the review invites); the daily one keeps its jobs and sends none', async () => {
  const cfg = readFileSync('wrangler.jsonc', 'utf8');
  const crons = JSON.parse(/"crons":\s*(\[[^\]]*\])/.exec(cfg)![1]) as string[];
  assert.deepEqual(crons, ['17 6 * * *', '*/30 * * * *']);
  assert.equal(SHIP_CRON, '*/30 * * * *');
  const f = fakeSmtp(); useDial(f.dial);
  const keep = { log: console.log, error: console.error }, DAILY = ['price history', 'daily lead finder', 'review invites'];
  /** One Cron Trigger, and the jobs it ran: the first word of each line they logged. */
  const fire = async (event: unknown) => {
    const seen: string[] = [];
    console.log = console.error = (...a: unknown[]) => { seen.push(String(a[0])); };
    try { await worker.scheduled(event, withMail, ctx); await settle(); } finally { Object.assign(console, keep); }
    return seen;
  };
  try {
    const o = await order();
    await scan(o.number); await scan(trackingNo(40), o.number);
    await handedAgo(o.id, 3);
    for (const event of [{ cron: '17 6 * * *' }, {}]) {
      const jobs = await fire(event);
      for (const j of DAILY) assert.ok(jobs.some(x => x.startsWith(j)), `${JSON.stringify(event)} keeps its job: ${j}`);
      assert.ok(!jobs.some(x => x.startsWith('ship notices')), JSON.stringify(jobs));
    }
    assert.equal(mails(f.sent, o.email).length, 0, 'the daily trigger sends no shipping e-mail');
    const jobs = await fire({ cron: SHIP_CRON });
    // since 28 Dec 2026 the review invites run every half hour too (worker/review-invites.ts); the other daily jobs never do
    assert.ok(jobs.includes('ship notices') && jobs.some(x => x.startsWith('review invites')) && !jobs.some(x => DAILY.filter(j => j !== 'review invites').some(j => x.startsWith(j))), `the e-mails only: ${JSON.stringify(jobs)}`);
    assert.equal(mails(f.sent, o.email).length, 1);
    await fire({ cron: SHIP_CRON });
    assert.equal(mails(f.sent, o.email).length, 1);
  } finally { Object.assign(console, keep); useDial(null); }
});

test('N10: the team\'s screens show the e-mail\'s state in one line, every phrase in the French dictionary', async () => {
  const o = await order();
  await scan(o.number);
  const q = (await call('/api/station/queue', { auth: true })).json.parcels.find((p: { id: string }) => p.id === o.id);
  const today = (await call('/api/handover/today', { auth: true })).json.parcels.find((p: { number: string }) => p.number === o.number);
  const w = await staffOrder(o.id);
  const sh = (await call('/api/admin/shipments', { auth: true })).json.shipments.find((x: { id: string }) => x.id === o.id);
  for (const x of [q, today, w, sh]) assert.equal(x?.notice?.state, 'waiting', JSON.stringify(x?.notice));
  const iso = new Date().toISOString();
  const samples = [
    { state: 'waiting', until: iso, tracking: true, mailer: true }, { state: 'waiting', until: iso, tracking: false, mailer: true }, { state: 'waiting', until: iso, tracking: true, mailer: false },
    { state: 'sending' }, { state: 'sent', sentAt: iso, sentTracking: true }, { state: 'sent', sentAt: iso, sentTracking: false, unconfirmed: true },
    { state: 'failed', error: 'This address cannot be used in an e-mail.' }, { state: 'failed', error: '550 5.1.1 <…>: mailbox unavailable' }, { state: 'no-email' }, { state: 'expired' },
  ];
  const lines = new Set<string>();
  for (const s of samples) {
    const html = shipMailLine(s as never, 'en-IE');
    assert.match(html, /^<p class="[^"]*ship-mail[^"]*">/, JSON.stringify(s));
    const words = [...html.matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]);
    assert.equal(words[0], 'Shipping e-mail:');
    for (const x of words) assert.ok(x in FR, `French for « ${x} »`);
    lines.add(html.replace(/<time[^>]*>[^<]*<\/time>/g, ''));
  }
  assert.equal(lines.size, samples.length, 'each state its own line');
  assert.match(shipMailLine({ state: 'failed', error: '550 5.1.1 x' } as never, 'en-IE'), /<span data-no-tr>550 5\.1\.1 x<\/span>/, 'a server\'s words stay as written');
  assert.equal(shipMailLine(undefined, 'en-IE'), '');
});

test('N11: a test order from the back office never fails on a colour sold out or too short (N3 used to, now and then)', async () => {
  // the rule itself: « Épuisé » never; never longer than the colour holds, several pieces counting up to its total
  assert.deepEqual([cutFits({ stock: 'out' }, 100), cutFits({ stock: 'low', maxCm: 70 }, 200), cutFits({ maxCm: 190 }, 190), cutFits({ maxCm: 190, totalCm: 400 }, 300), cutFits({}, 300)], [false, false, true, true, true]);
  const pub = new Map(cat.products.filter(p => p.status === 'published').flatMap(p => p.variants.map(v => [v.id, v] as const)));
  assert.ok([...pub.values()].some(v => !cutFits(v, 300)), 'the catalogue has colours a 3 m line must not draw');
  // every draw the shop can make: the random number set in turn to each position of the list
  const real = crypto.getRandomValues, at = { k: 0 };
  crypto.getRandomValues = (<T extends ArrayBufferView | null>(a: T): T => {
    if (a instanceof Uint32Array && a.length === 1) { a[0] = at.k; return a; }
    return real.call(crypto, a as never) as T;
  }) as typeof real;
  try {
    for (at.k = 0; at.k < pub.size; at.k++) {
      const number = await testOrder(plain as never, BASE);
      assert.ok(number, `draw ${at.k}`);
      const [w] = await all('SELECT lines FROM workshop_orders WHERE number = ?', number);
      for (const l of JSON.parse(w.lines) as { sw: string; qty: number }[]) assert.ok(cutFits(pub.get(l.sw)!, l.qty), `${l.sw}: ${l.qty} cm`);
    }
    // the TV's test order (Workshop screens), pieces allowed, the same way
    for (at.k = 0; at.k < pub.size; at.k += 7) assert.equal((await call('/api/admin/screens/test', { method: 'POST', body: {}, auth: true })).status, 200, `TV draw ${at.k}`);
  } finally { crypto.getRandomValues = real; }
  assert.equal((await call('/api/admin/print/test-order', { method: 'POST', body: {}, auth: true })).status, 200);
});

test('N12: a hand-over undone after the order was marked delivered (by mistake): back to ready, no e-mail, no review invite', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order();
    await scan(o.number); await scan(trackingNo(50), o.number);
    assert.equal((await move(o.id, 'delivered')).status, 200);
    assert.equal((await all('SELECT state FROM review_order_invites WHERE order_id = ?', o.id)).length, 1, 'delivered: its review invite waits');
    assert.equal((await undo(o.number)).status, 200);
    const [w] = await all('SELECT status, shipped_at FROM workshop_orders WHERE id = ?', o.id);
    assert.deepEqual([w.status, w.shipped_at], ['ready', null], 'not handed over, so neither shipped nor delivered');
    assert.equal((await rowsOf(o.id)).length, 0, 'its shipping e-mail withdrawn');
    assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id)).length, 0, 'its review invite withdrawn');
    for (const h of [2.2, 30]) await run(hours(h));
    assert.equal(mails(f.sent, o.email).length, 0);
  } finally { useDial(null); }
});

test('N13: an order the workshop no longer holds (ORDER_DAYS): its parcel\'s hand-over still makes one, the run makes a missing one, one marked shipped before the order went still goes; a hand-over the workshop undid stays undone', async () => {
  assert.equal(ORDER_DAYS, 30);
  /** The workshop's order dropped, the parcel's order placed `days` ago. */
  const gone = async (id: string, days: number) => {
    await DB.prepare('DELETE FROM workshop_orders WHERE id = ?').bind(id).run();
    await DB.prepare('UPDATE shipments SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - days * 864e5).toISOString(), id).run();
  };
  const f = fakeSmtp(); useDial(f.dial);
  try {
    // ordered 31 days ago, its workshop order gone, handed over now
    const o = await order(), t = trackingNo(51);
    await gone(o.id, ORDER_DAYS + 1);
    assert.equal((await scan(o.number)).status, 200);
    assert.equal((await noticeRow(o.id))?.state, 'waiting', 'made at the hand-over');
    await scan(t, o.number);
    await DB.prepare('DELETE FROM ship_notices WHERE id = ?').bind(o.id).run(); // as if it had not been made
    await run(hours(1));
    assert.equal((await noticeRow(o.id))?.state, 'waiting', 'made by the run');
    assert.equal(mails(f.sent, o.email).length, 0, 'inside the 2 hours');
    await run(hours(2.2)); await run(hours(4));
    assert.equal(mails(f.sent, o.email).length, 1);
    assert.ok(readMime(mails(f.sent, o.email)[0].data).text.includes(laPosteUrl(t)));
    // Handed to the carrier in the workshop (no scan), its order dropped before the e-mail went: it still goes, once
    const o2 = await order();
    await move(o2.id, 'shipped'); await typeTracking(o2.id, trackingNo(52));
    await gone(o2.id, ORDER_DAYS);
    await run(hours(2.2)); await run(hours(5));
    assert.equal(mails(f.sent, o2.email).length, 1);
    // handed over while the workshop held it, undone in the workshop, then its order dropped: nothing
    const o3 = await order();
    await DB.prepare('UPDATE shipments SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - 23 * 864e5).toISOString(), o3.id).run();
    await scan(o3.number); await scan(trackingNo(53), o3.number);
    await move(o3.id, 'ready');
    assert.equal((await all('SELECT handed_at FROM shipments WHERE id = ?', o3.id))[0].handed_at, null, 'the workshop\'s Undo undoes the scan too');
    await gone(o3.id, 23);
    await run(hours(2.2)); await run(hours(30));
    assert.equal((await rowsOf(o3.id)).length, 0);
    assert.equal(mails(f.sent, o3.email).length, 0);
  } finally { useDial(null); }
});

test('N14: undone while the e-mail is being written: its last line never goes', async () => {
  const o = await order();
  await scan(o.number); await scan(trackingNo(54), o.number);
  const f = fakeSmtp();
  let to = '', undone = 0;
  // the sender has named the buyer and is about to write the message: the owner undoes the hand-over just then
  const dial: Dial = async (h, p) => {
    const w = await f.dial(h, p);
    return {
      read: () => w.read(), startTls: () => w.startTls(), close: () => w.close(),
      write: async (s: string) => {
        to = /^RCPT TO:<([^>]*)>/i.exec(s)?.[1] ?? to;
        if (/^DATA\r\n$/i.test(s) && to === o.email && !undone) undone = (await undo(o.number)).status;
        await w.write(s);
      },
    };
  };
  useDial(dial);
  try {
    await run(hours(2.2));
    assert.equal(undone, 200, 'undone during the send');
    assert.equal(mails(f.sent, o.email).length, 0, 'the final dot never written');
    assert.equal((await rowsOf(o.id)).length, 0, 'withdrawn');
    await run(hours(5));
    assert.equal(mails(f.sent, o.email).length, 0);
  } finally { useDial(null); }
});

test('N15: a send cut off half-way: before its last line it goes once later, after it never again; a live claim is left alone', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const [a, b, c] = [await order(), await order(), await order()];
    for (const [i, x] of [a, b, c].entries()) { await scan(x.number); await scan(trackingNo(55 + i), x.number); }
    const at = hours(2.2), long = new Date().toISOString();
    const claimed = (id: string, when: string, dot: string | null) => DB.prepare("UPDATE ship_notices SET state = 'sending', updated_at = ?, dot_at = ? WHERE id = ?").bind(when, dot, id).run();
    await claimed(a.id, long, null); // a run that stopped before the last line, long ago
    await claimed(b.id, long, long); // one that stopped after it
    await claimed(c.id, at.toISOString(), null); // a run sending it right now
    await run(at);
    const [ra, rb, rc] = [await noticeRow(a.id), await noticeRow(b.id), await noticeRow(c.id)];
    assert.deepEqual([ra.state, ra.tries, mails(f.sent, a.email).length], ['sent', 1, 1], 'tried again, once');
    assert.deepEqual([rb.state, rb.error, mails(f.sent, b.email).length], ['sent', UNCONFIRMED, 0], 'it may have gone: never again');
    assert.deepEqual([rc.state, mails(f.sent, c.email).length], ['sending', 0], 'not taken from the run sending it');
    await run(hours(3));
    assert.deepEqual([mails(f.sent, a.email).length, mails(f.sent, b.email).length, mails(f.sent, c.email).length], [1, 0, 1], 'the stopped claim goes once it is old');
  } finally { useDial(null); }
});

test('N16: the latest of the scan and the workshop\'s tap opens the 2-hour window', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order();
    await move(o.id, 'shipped');
    await DB.prepare('UPDATE workshop_orders SET shipped_at = ? WHERE id = ?').bind(new Date(Date.now() - 3 * 3600e3).toISOString(), o.id).run();
    // the tracking number comes from the carrier's side, not typed or scanned by the team (Owner, 27 Dec 2026: a number the team
    // types or scans confirms the parcel left and skips the window, test N26)
    await scan(o.number); await DB.prepare('UPDATE shipments SET tracking = ? WHERE id = ?').bind(trackingNo(58), o.id).run();
    await run(hours(1));
    assert.equal(mails(f.sent, o.email).length, 0, 'scanned just now: its Undo is still open');
    await run(hours(2.2));
    assert.equal(mails(f.sent, o.email).length, 1);
  } finally { useDial(null); }
});

test('N17: dropped NOTICE_DAYS after the hand-over when the mail worked; while the shop\'s mail cannot send, it waits, then goes', async () => {
  assert.equal(NOTICE_DAYS, 7);
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const late = await order();
    await scan(late.number); await scan(trackingNo(59), late.number);
    await run(hours(24 * 8)); // no run for 8 days (the Cron Trigger stopped), then one with the mail working
    assert.equal((await noticeRow(late.id)).state, 'expired');
    assert.equal(mails(f.sent, late.email).length, 0, 'too late to be of use');
    assert.equal((await staffOrder(late.id)).notice.state, 'expired');
    // 12 days without the mail secret: it waits all along, and goes with the first run that has it
    const held = await order();
    await scan(held.number); await scan(trackingNo(60), held.number);
    for (const d of [0.2, 3, 6, 9, 12]) await run(hours(24 * d), plain);
    assert.equal((await noticeRow(held.id)).state, 'waiting', 'it waits for the mail');
    await run(hours(24 * 12 + 1));
    assert.equal(mails(f.sent, held.email).length, 1);
  } finally { useDial(null); }
});

test('N18: after « try again later » the screens show the next run, never a time already past', async () => {
  const f = fakeSmtp({ rcpt: a => (a.startsWith('later') ? '451 4.7.1 Try again later' : '250 Ok') }); useDial(f.dial);
  try {
    const o = await order({ email: 'later.buyer@example.com' });
    await scan(o.number); await scan(trackingNo(61), o.number);
    const back = await handedAgo(o.id, 3);
    await run(new Date());
    const row = await noticeRow(o.id);
    assert.deepEqual([row.state, row.tries], ['waiting', 1]);
    const t0 = Date.now(), w = await staffOrder(o.id), until = Date.parse(w.notice.until);
    assert.match(w.notice.error, /451/);
    assert.ok(until >= t0 && until - t0 <= 31 * 60e3, `${w.notice.until}: the next run, not ${new Date(nextRun(Date.parse(back) + UNDO_MS)).toISOString()}`);
    assert.equal(until % (30 * 60e3), 0, 'on the hour or the half hour');
  } finally { useDial(null); }
});

test('N19: a fault reading the e-mails never blanks a team screen; the hand-over\'s Undo is all or nothing', async () => {
  const o = await order();
  await scan(o.number); await scan(trackingNo(62), o.number);
  const logs: string[] = [], log = console.log;
  await DB.exec('ALTER TABLE ship_notices RENAME TO ship_notices_away');
  console.log = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
  try {
    const [queue, today, staff, shipments] = await Promise.all(['/api/station/queue', '/api/handover/today', '/api/staff/orders', '/api/admin/shipments'].map(p => call(p, { auth: true })));
    for (const r of [queue, today, staff, shipments]) assert.equal(r.status, 200);
    assert.ok(today.json.parcels.some((p: { number: string; notice?: unknown }) => p.number === o.number && p.notice === undefined));
    assert.ok(staff.json.orders.some((x: { id: string; notice?: unknown }) => x.id === o.id && x.notice === undefined));
    // the Undo cannot withdraw the e-mail: nothing is undone, and the owner can simply try again
    assert.ok((await undo(o.number)).status >= 400);
    assert.ok((await all('SELECT handed_at FROM shipments WHERE id = ?', o.id))[0].handed_at, 'still handed over');
    assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'shipped');
  } finally {
    console.log = log;
    await DB.exec('ALTER TABLE ship_notices_away RENAME TO ship_notices');
  }
  assert.ok(logs.some(l => l.startsWith('ship notice lines not read')), 'the fault is logged');
  assert.equal((await undo(o.number)).status, 200);
  assert.equal((await rowsOf(o.id)).length, 0);
  assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'ready');
});

test('N20: a notice withdrawn and made again, or its hand-over moved, while a run is busy: that run never sends it with the old time; each goes 2 hours after its own hand-over', async () => {
  const f = fakeSmtp();
  const a = await order(), [b1, b2, b3, b4] = [await order(), await order(), await order(), await order()];
  await scan(a.number); await scan(trackingNo(70), a.number);
  for (const [i, b] of [b1, b2, b4].entries()) { await scan(b.number); await scan(trackingNo(71 + i), b.number); }
  await move(b3.id, 'shipped'); await typeTracking(b3.id, trackingNo(74)); // the workshop's tap, no scan yet
  // all handed over 3 hours ago, a's notice the oldest, so the run sends a's first
  const back = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
  for (const x of [a, b1, b2, b3, b4]) {
    if (x !== b3) await DB.prepare('UPDATE shipments SET handed_at = ? WHERE id = ?').bind(back(3), x.id).run();
    await DB.prepare('UPDATE workshop_orders SET shipped_at = ? WHERE id = ?').bind(back(3), x.id).run();
    await DB.prepare('UPDATE ship_notices SET created_at = ?, handed_at = ? WHERE id = ?').bind(back(x === a ? 3.1 : 3), back(3), x.id).run();
  }
  // while a's e-mail is being written: b1's hand-over undone and scanned again, b2 moved back to ready and shipped again in
  // the workshop, b3 scanned (after the workshop's tap: a new 2 hours), b4 put back by a path that withdrew nothing
  const codes: number[] = [];
  const meanwhile = async () => {
    codes.push((await undo(b1.number)).status, (await scan(b1.number)).status, (await move(b2.id, 'ready')).status, (await move(b2.id, 'shipped')).status, (await scan(b3.number)).status);
    await DB.prepare("UPDATE workshop_orders SET status = 'ready', shipped_at = NULL WHERE id = ?").bind(b4.id).run();
    await DB.prepare('UPDATE shipments SET handed_at = NULL, handed_by = NULL WHERE id = ?').bind(b4.id).run();
  };
  let to = '', busy = false;
  useDial(async (h, p) => {
    const w = await f.dial(h, p);
    return {
      read: () => w.read(), startTls: () => w.startTls(), close: () => w.close(),
      write: async (s: string) => {
        to = /^RCPT TO:<([^>]*)>/i.exec(s)?.[1] ?? to;
        if (/^DATA\r\n$/i.test(s) && to === a.email && !busy) { busy = true; await meanwhile(); }
        await w.write(s);
      },
    };
  });
  try {
    await run(new Date());
    assert.deepEqual(codes, [200, 200, 200, 200, 200], 'changed during a\'s send');
    assert.equal(mails(f.sent, a.email).length, 1);
    assert.deepEqual([b1, b2, b3, b4].map(b => mails(f.sent, b.email).length), [0, 0, 0, 0], 'none sent with the old hand-over time');
    const [n1, n2, n3] = [await noticeRow(b1.id), await noticeRow(b2.id), await noticeRow(b3.id)];
    for (const n of [n1, n2]) assert.ok(n.state === 'waiting' && Date.parse(n.handed_at) > Date.now() - 60e3, `a new notice for the new hand-over: ${JSON.stringify(n)}`);
    assert.deepEqual([n3.state, n3.tries, n3.error], ['waiting', 0, null], 'b3 given back untried');
    assert.equal((await rowsOf(b4.id)).length, 0, 'b4 withdrawn');
    // Owner, 27 Dec 2026: b1 scanned again and b3 scanned carry their tracking number, b2 handed to the carrier again with its number:
    // each confirmed it left, so each goes with the next run (once), with its new hand-over, not 2 hours later
    await run(hours(1));
    assert.deepEqual([b1, b2, b3].map(b => mails(f.sent, b.email).length), [1, 1, 1], 'confirmed: sent with the next run');
    await run(hours(2.2));
    assert.deepEqual([b1, b2, b3, b4].map(b => mails(f.sent, b.email).length), [1, 1, 1, 0]);
  } finally { useDial(null); }
});

test('N21: « try again later » and a block of the sending account are tried again after 30 min, 1 h, 2 h, 4 h, then every 12 h, and go once they lift', async () => {
  const SLOT = 30 * 60e3, H = 3600e3;
  let clock = 0;
  const until: Record<string, number> = {}, when: Record<string, number[]> = { throttled: [], blocked: [] };
  const f = fakeSmtp({ rcpt: a => {
    const k = a.startsWith('throttled') ? 'throttled' : a.startsWith('blocked') ? 'blocked' : '';
    if (!k) return '250 Ok';
    when[k].push(clock);
    return clock >= until[k] ? '250 Ok' : k === 'throttled' ? '451 4.7.1 Try again later' : '550 5.4.6 Unusual sending activity detected';
  } });
  useDial(f.dial);
  try {
    // Zoho's throttle for 3 hours, then a block of the account at RCPT for 6 hours: each run of the Cron Trigger (on the
    // hour and the half hour) from the first one after the 2 hours of Undo
    for (const [k, i, lasts, tries] of [['throttled', 75, 3, [0, 0.5, 1.5, 3.5]], ['blocked', 76, 6, [0, 0.5, 1.5, 3.5, 7.5]]] as const) {
      const o = await order({ email: `${k}.buyer@example.com` });
      await scan(o.number); await scan(trackingNo(i), o.number);
      const s0 = nextRun(Date.parse((await all('SELECT handed_at FROM shipments WHERE id = ?', o.id))[0].handed_at) + UNDO_MS);
      until[k] = s0 + lasts * H;
      for (let t = s0; t <= s0 + (lasts + 2) * H; t += SLOT) {
        clock = t; await run(new Date(t));
        if (t === s0) assert.equal(Date.parse((await staffOrder(o.id)).notice.until), s0 + SLOT, `${k}: the screens show the next try`);
      }
      assert.deepEqual(when[k].map(t => (t - s0) / H), tries, `${k}: tried after growing gaps`);
      assert.equal(mails(f.sent, o.email).length, 1, `${k}: it goes once it lifts`);
      assert.equal((await noticeRow(o.id)).state, 'sent');
    }
  } finally { useDial(null); }
});

test('N22: a long refusal is cut to 200 characters only once the address is out of it: no piece of it is kept, and no « < » is left open', async () => {
  // « address refused: 550 5.1.1 » takes 27 characters: the address starts at character 190 and ends after the cut at 200
  const f = fakeSmtp({ rcpt: a => (a.startsWith('cut.') ? `550 5.1.1 ${'x'.repeat(161)} <${a}>: User unknown` : a.startsWith('open.') ? `550 5.1.1 ${'x'.repeat(162)} <https://www.zoho.com/mail/help/smtp-errors.html>` : '250 Ok') });
  useDial(f.dial);
  try {
    const c = await order({ email: 'cut.buyer@example.com' }), o = await order({ email: 'open.buyer@example.com' });
    for (const [i, x] of [c, o].entries()) { await scan(x.number); await scan(trackingNo(77 + i), x.number); }
    await run(hours(2.2));
    const [rc, ro] = [await noticeRow(c.id), await noticeRow(o.id)];
    for (const r of [rc, ro]) {
      assert.equal(r.state, 'failed');
      assert.ok(r.error.startsWith('address refused: 550 5.1.1 xxx') && r.error.length <= 200, r.error);
      assert.doesNotMatch(r.error, /<[^>]*$/, 'no « < » left open at the cut');
    }
    assert.ok(!rc.error.includes('cut.') && rc.error.includes('<…>'), `the address out, the reason kept: ${rc.error}`);
  } finally { useDial(null); }
});

test('N23: the workshop\'s Undo after a hand-over undoes the scan too, so an order over ORDER_DAYS old sends nothing once the workshop has dropped it', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(), old = new Date(Date.now() - (ORDER_DAYS + 1) * 864e5).toISOString();
    for (const t of ['shipments', 'workshop_orders']) await DB.prepare(`UPDATE ${t} SET created_at = ? WHERE id = ?`).bind(old, o.id).run();
    await scan(o.number); await scan(trackingNo(79), o.number);
    assert.equal((await noticeRow(o.id))?.state, 'waiting');
    assert.equal((await move(o.id, 'ready')).status, 200);
    assert.equal((await all('SELECT handed_at FROM shipments WHERE id = ?', o.id))[0].handed_at, null, 'no longer handed over');
    await DB.prepare('DELETE FROM workshop_orders WHERE id = ?').bind(o.id).run(); // the workshop's purge after ORDER_DAYS
    for (const h of [2.2, 5, 30]) await run(hours(h));
    assert.equal((await rowsOf(o.id)).length, 0);
    assert.equal(mails(f.sent, o.email).length, 0);
  } finally { useDial(null); }
});

test('N24: the workshop\'s Undo is all or nothing: the order goes back only together with its hand-over and its e-mail', async () => {
  const o = await order();
  await scan(o.number); await scan(trackingNo(80), o.number);
  await DB.exec('ALTER TABLE ship_notices RENAME TO ship_notices_away');
  try {
    assert.ok((await move(o.id, 'ready')).status >= 400, 'its e-mail cannot be withdrawn: nothing is undone');
    assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'shipped');
    assert.ok((await all('SELECT handed_at FROM shipments WHERE id = ?', o.id))[0].handed_at, 'still handed over');
  } finally { await DB.exec('ALTER TABLE ship_notices_away RENAME TO ship_notices'); }
  assert.equal((await move(o.id, 'ready')).status, 200);
  assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'ready');
  assert.equal((await rowsOf(o.id)).length, 0);
});

test('N25: one brand frame for both e-mails: the shipping e-mail draws none of its own, and the review invite\'s HTML is the same, byte for byte', async () => {
  const { mailFrame, inviteMail, INVITE_WORDS, fill, html, typo } = await import('../src/worker/review-mail.ts');
  const { LANGS } = await import('../src/core/i18n.ts');
  assert.equal(typeof mailFrame, 'function', 'one frame, shared');
  assert.ok(!readFileSync('src/worker/ship-mail.ts', 'utf8').includes('<!doctype html>'), 'the shipping e-mail has no frame of its own');
  type M = Parameters<typeof inviteMail>[0];
  // the invite's HTML as review-mail.ts built it before the frame was shared (18 Dec 2026), from the same words
  const before = (m: M) => {
    const l = m.lang, w = INVITE_WORDS[l], number = m.number, T = (s: string, v: Record<string, string> = {}) => typo(l, fill(s, v));
    const date = new Intl.DateTimeFormat(LANGS[l].intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(m.until));
    const subject = T(m.reminder ? w.subjectReminder : w.subject, { number });
    const intro = T(m.reminder ? w.reminderIntro : w.delivered, { number }), ask = T(m.fabrics.length > 1 ? w.askMany : w.askOne);
    const rule = `${T(w.until, { date })} ${T(m.reminder ? w.lastReminder : w.oneReminder)}`, why = T(w.why, { email: m.shopEmail }), honest = T(w.honest);
    const dir = LANGS[l].dir, P = 'margin:0 0 14px', small = 'margin:0 0 10px;font-size:14px;color:#6F4E4A';
    return `<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(subject)}</title></head>
<body style="margin:0;padding:0;background:#F9F1EE;color:#2E1716;font:16px/1.55 Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 20px;text-align:${dir === 'rtl' ? 'right' : 'left'}">
<p style="margin:0 0 18px;font:700 20px/1.2 Georgia,serif;color:#692B2A">Avenue Tissu</p>
<p style="${P}">${html(w.hello)}</p><p style="${P}">${html(intro)}</p><p style="${P}">${html(ask)}</p>
${m.fabrics.map(f => `<p style="${P}"><a href="${html(f.url)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#692B2A;color:#FFFAF8;font-weight:700;text-decoration:none">${html(T(w.button, { name: f.name }))}</a></p>`).join('\n')}
<p style="${small}">${html(honest)}</p><p style="${small}">${html(rule)}</p>
<p style="${P}">${html(w.sign)}</p>
<hr style="border:0;border-top:1px solid #E2CFC8;margin:22px 0">
<p style="${small}">${html(why)}</p><p style="${small}"><a href="${html(m.optout)}" style="color:#692B2A">${html(T(w.optout))}</a></p>
</div></body></html>`;
  };
  const one = { name: 'Fraises <rouges> & "co"', url: 'https://avenuetissu.com/fr/tissu/fraises/#review=TOKEN0123456789abcdefgh' }, two = { name: 'Velours côtelé', url: 'https://avenuetissu.com/fr/tissu/velours/#review=TOKEN0123456789abcdefgi' };
  for (const lang of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) for (const reminder of [false, true]) for (const fabrics of [[one], [one, two]]) {
    const m: M = { lang, number: 'LN-2612-0042', fabrics, until: '2027-02-09T10:00:00Z', optout: 'https://avenuetissu.com/api/reviews/optout?k=abc_DEF-123', reminder, shopEmail: 'support@avenuetissu.com' };
    assert.equal(inviteMail(m).html, before(m), `${lang}, reminder ${reminder}, ${fabrics.length} fabric(s)`);
  }
  const s = shipMail({ lang: 'ar', number: 'LN-2612-0042', tracking: trackingNo(1), colissimo: true, shopEmail: 'support@avenuetissu.com' });
  const frame = mailFrame('ar', s.subject, '\u0000').split('\u0000');
  assert.ok(s.html.startsWith(frame[0]) && s.html.endsWith(frame[1]), 'the shipping e-mail in the same frame');
});

// Owner, 27 Dec 2026: when the team types or scans the tracking number and so confirms the parcel left, the buyer gets the
// shipping e-mail at once, in their language, with the number and La Poste's link; exactly once however many times it is
// confirmed, even twice at the same moment; the 30-minute run stays the backup (here: when the shop's mail was down).
test('N26: confirmed with its tracking number, the shipping e-mail goes at once, exactly once; the run is the backup', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  const m = { env: withMail, auth: true, method: 'POST' };
  try {
    // our label scanned, no number yet: it waits for one
    const o = await order({ lang: 'de' });
    assert.equal((await call('/api/handover/scan', { ...m, body: { code: o.number } })).status, 200);
    assert.equal(mails(f.sent, o.email).length, 0, 'no number yet: it waits');
    // the carrier's label scanned right after: the number joins the parcel, and the e-mail goes now
    const t = trackingNo(180);
    assert.equal((await call('/api/handover/scan', { ...m, body: { code: t, after: o.number } })).json.linked, true);
    assert.equal(mails(f.sent, o.email).length, 1, 'sent at once');
    const mail = readMime(mails(f.sent, o.email)[0].data);
    assert.equal(mail.headers['content-language'], 'de', 'in the buyer\'s language');
    assert.ok(mail.text.includes(t) && mail.text.includes(laPosteUrl(t)) && mail.html.includes(laPosteUrl(t)), 'the number and La Poste\'s link');
    assert.equal((await noticeRow(o.id)).state, 'sent');
    // confirmed again and again (a second scan, the number typed again, the workshop's tap): still one
    await call('/api/handover/scan', { ...m, body: { code: o.number } });
    await call('/api/station/tracking', { ...m, body: { id: o.id, tracking: t } });
    await call(`/api/staff/orders/${o.id}`, { ...m, body: { status: 'shipped' } });
    // handed to the carrier in the workshop, then the number typed twice at the same moment: one e-mail
    const o2 = await order();
    assert.equal((await call(`/api/staff/orders/${o2.id}`, { ...m, body: { status: 'shipped' } })).status, 200);
    assert.equal(mails(f.sent, o2.email).length, 0, 'no number yet');
    const t2 = trackingNo(181);
    await Promise.all([call('/api/station/tracking', { ...m, body: { id: o2.id, tracking: t2 } }), call('/api/station/tracking', { ...m, body: { id: o2.id, tracking: t2 } })]);
    await settle();
    assert.equal(mails(f.sent, o2.email).length, 1, 'confirmed twice at once: one e-mail');
    assert.ok(readMime(mails(f.sent, o2.email)[0].data).text.includes(laPosteUrl(t2)));
    // the shop's mail down at that moment (no secret): the run sends it as soon as it can, without the 2 hours
    const o3 = await order();
    await scan(o3.number);
    assert.equal((await typeTracking(o3.id, trackingNo(182))).status, 200);
    assert.equal(mails(f.sent, o3.email).length, 0, 'nothing could go');
    await run(hours(0.1));
    assert.equal(mails(f.sent, o3.email).length, 1, 'the backup run sent it, no undo window');
    for (const h of [1, 3, 30]) await run(hours(h));
    assert.deepEqual([o, o2, o3].map(x => mails(f.sent, x.email).length), [1, 1, 1], 'the runs never send them again');
  } finally { useDial(null); }
});

/** The parts of a sent message, nested multiparts included: each with its headers and its decoded bytes as text. */
function mimeParts(data: string): { head: string; type: string; name: string; bytes: string; text: string }[] {
  const out: { head: string; type: string; name: string; bytes: string; text: string }[] = [];
  const walk = (head: string, body: string) => {
    const b = /boundary="([^"]+)"/.exec(head)?.[1];
    if (b) { for (const p of body.split(`--${b}`).slice(1, -1)) { const i = p.indexOf('\r\n\r\n'); walk(p.slice(0, i).replace(/^\r\n/, ''), p.slice(i + 4)); } return; }
    const bytes = /base64/i.test(head) ? atob(body.replace(/\s/g, '')) : body;
    out.push({ head, type: /Content-Type: ([^;\r\n]+)/i.exec(head)?.[1] || '', name: /filename="([^"]+)"/.exec(head)?.[1] || '', bytes, text: new TextDecoder().decode(Uint8Array.from(bytes, c => c.charCodeAt(0))) });
  };
  const i = data.indexOf('\r\n\r\n');
  walk(data.slice(0, i).replace(/\r\n[ \t]+/g, ' '), data.slice(i + 4));
  return out;
}

test('N27: the shipping e-mail carries the invoice in the buyer\'s language while the money stands; never for a refund or a dispute', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  const { paymentsSchema } = await import('../src/worker/stripe.ts');
  const { invoiceFile } = await import('../src/worker/ship-notice.ts');
  await paymentsSchema(DB as never);
  let k = 0;
  /** A real order paid through the site (its payment row recorded as paid, with the bill's amount), handed over with its number. */
  const paid = async (lang: string, change: Record<string, unknown> = {}) => {
    const o = await order({ lang });
    const [s] = await all('SELECT bill FROM shipments WHERE id = ?', o.id), total = JSON.parse(s.bill).totalMinor as number;
    const p = { status: 'paid', paid_minor: total, refunded_minor: 0, disputed: 0, ...change };
    await DB.prepare(`INSERT INTO payments (id, number, month, seq, created_at, updated_at, status, livemode, amount_minor, paid_minor, paid_at, refunded_minor, disputed, lang, method)
      VALUES (?, ?, '2612', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'card')`).bind(o.id, o.number, 900 + ++k, new Date().toISOString(), new Date().toISOString(), p.status, total, p.paid_minor, p.status === 'paid' ? new Date().toISOString() : null, p.refunded_minor, p.disputed, lang).run();
    return o;
  };
  const ship = async (o: { id: string; number: string; email: string }, i: number) => {
    await call('/api/handover/scan', { env: withMail, auth: true, method: 'POST', body: { code: o.number } });
    assert.equal((await call('/api/handover/scan', { env: withMail, auth: true, method: 'POST', body: { code: trackingNo(i), after: o.number } })).json.linked, true);
    const m = mails(f.sent, o.email);
    assert.equal(m.length, 1, 'sent at once, once');
    return mimeParts(m[0].data);
  };
  try {
    // German buyer: the e-mail says the invoice is attached, and the PDF is the parcel's bill with its German labels
    const de = await paid('de'), parts = await ship(de, 300);
    const pdf = parts.filter(p => p.type === 'application/pdf');
    assert.equal(pdf.length, 1, 'one attachment: the invoice');
    assert.equal(pdf[0].name, `${de.number}-facture.pdf`);
    assert.ok(pdf[0].bytes.startsWith('%PDF-'), 'a PDF');
    assert.match(pdf[0].bytes, /\(RECHNUNG\)/, 'its title in German');
    assert.match(pdf[0].bytes, /FACTURE ACQUITT/, '« Facture acquittée », the binding French stamp, stays');
    assert.ok(!/L441-10/.test(pdf[0].bytes) && /2367/.test(pdf[0].bytes), 'a consumer: the retention-of-title clause, no late-payment terms');
    assert.ok(parts.find(p => p.type === 'text/plain')!.text.includes('Ihre Rechnung finden Sie im Anhang.'));
    assert.ok(parts.find(p => p.type === 'text/html')!.text.includes('Ihre Rechnung finden Sie im Anhang.'));
    // the same PDF as the back office's paper in that language (one source for both)
    const again = await invoiceFile(DB as never, de.id, 'de');
    assert.equal(again && atob(again.base64).length > 1000, true);
    // English and French buyers: their language; Arabic: the French paper (the PDF fonts cannot draw Arabic script)
    for (const [lang, title, i] of [['en', 'INVOICE', 301], ['fr', 'FACTURE', 302], ['ar', 'FACTURE', 303]] as const) {
      const o = await paid(lang), x = (await ship(o, i)).find(p => p.type === 'application/pdf');
      assert.ok(x && new RegExp(`\\(${title}\\)`).test(x.bytes), `${lang}: ${title}`);
    }
    // the money no longer stands, or never did: the e-mail goes without the invoice and says nothing of one
    let i = 310;
    for (const change of [{ refunded_minor: 500 }, { disputed: 1 }, { status: 'request' }, { paid_minor: 1 }]) {
      const o = await paid('fr', change), parts2 = await ship(o, i++);
      assert.equal(parts2.filter(p => p.type === 'application/pdf').length, 0, JSON.stringify(change));
      assert.ok(!parts2.find(p => p.type === 'text/plain')!.text.includes('facture est jointe'), JSON.stringify(change));
    }
    // an order without a payment row (made before Stripe, or by hand): as before, no invoice
    const bare = await order();
    assert.equal(await invoiceFile(DB as never, bare.id, 'fr'), null);
    // the address erased at the buyer's request: no invoice either
    const gone = await paid('fr');
    await DB.prepare('UPDATE shipments SET erased_at = ?, line1 = NULL WHERE id = ?').bind(new Date().toISOString(), gone.id).run();
    assert.equal(await invoiceFile(DB as never, gone.id, 'fr'), null);
  } finally { useDial(null); }
});
