// Review invites (Abdullah's order of 11 Dec 2026, points 2 to 4, and the fixes after review): one invite when a REAL
// order that was shipped is marked delivered (never a demo order; delivered only from shipped), e-mailed a day later so
// Undo can still withdraw it, from support@ in the buyer's language once the mail secret is set (waiting in the back
// office until then), at most one reminder, an opt-out link in every e-mail (and refusals the owner records) and no
// tracking; the link and opt-out keys are random, kept as hashes with a copy sealed under the owner key; an e-mail is
// never sent twice; a review sent through it shows « Avis sur invitation » and counts as a verified purchase; the shop
// shows each review's dates and how a copied review came, and counts every published review.
// The Worker runs as on Cloudflare (src/worker/index.ts) against a node:sqlite database; the mail server is a fake.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { d1 } from '../scripts/d1-local.ts';
import { fakeSmtp, readMime, lostAnswer, type Received } from './fake-smtp.ts';
import type { Dial } from '../src/worker/mail.ts';

ensureBuilt();
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response>; scheduled(e: unknown, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> };
const { processInvites, INVITE_DAYS, GRACE_HOURS, UNCONFIRMED, MAX_TRIES, parisMonth } = await import('../src/worker/review-invites.ts');
const { useDial, useFinalWait } = await import('../src/worker/mail.ts');
const { mailHash } = await import('../src/worker/crm.ts');
const { STATUSES, markShipped, screenStatus } = await import('../src/worker/workshop.ts');
const { REVIEW_DECISION_DAYS, REVIEW_KEEP_YEARS } = await import('../src/worker/reviews.ts');
const { reviewsHtml, HOW_LEAD, HOW_MORE } = await import('../src/client/reviews-view.ts');
const { makeT } = await import('../src/core/i18n.ts');

const DB = d1(), KEY = 'test-owner-key-invites-0123456789', BASE = 'https://shop.test', SITE = 'https://avenuetissu.com';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const plain = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' } as Record<string, unknown>; // demo: orders come in through the workshop's POST /api/orders
const withMail = { ...plain, ZOHO_SMTP_PASSWORD: 'app-pass-test' };
const waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
/** A request to the Worker; `auth` signs in with the env's owner key (or `key`). */
const call = async (path: string, o: { method?: string; body?: unknown; raw?: string; auth?: boolean; key?: string; env?: Record<string, unknown> } = {}) => {
  const env = o.env || plain, key = o.key || String(env.ADMIN_TOKEN || KEY);
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { origin: BASE, 'cf-connecting-ip': `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.raw !== undefined ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(o.auth ? { authorization: `Bearer ${key}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : o.raw !== undefined ? { body: o.raw } : {}) }), env, ctx);
  await settle();
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, json: type.includes('json') ? await r.json() as Record<string, any> : {} as Record<string, any>, text: type.includes('json') ? '' : await r.text() };
};
const all = async (q: string, ...v: unknown[]) => (await DB.prepare(q).bind(...v).all()).results as Record<string, any>[];
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const day = 864e5, later = (days: number) => new Date(Date.now() + days * day), MANY = { limit: 500 };
/** The first daily run once the day of grace after « delivered » is over. */
const GRACE = 1.05;

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; name: Record<string, string>; variants: { id: string }[] }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece' && p.variants.length);
const [A, B, C] = metre;
let n = 0;
/** An order placed in the shop (every order is a demo order until real payment), then made real by hand, as real payment will. */
async function order(o: { email?: string | null; lang?: string; real?: boolean; fabrics?: typeof metre } = {}) {
  const number = `LN-2612-${String(500 + ++n).padStart(4, '0')}`, email = o.email === undefined ? `buyer${n}@example.com` : o.email;
  const r = await call('/api/orders', { method: 'POST', body: { number, method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse', address: '5 rue du Tissu', phone: '0611223344', ...(email === null ? {} : { email }), lang: o.lang ?? 'fr', key: crypto.randomUUID(), lines: (o.fabrics ?? [A, B]).map(p => ({ v: p.variants[0].id, q: 200 })) } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const [w] = await all('SELECT id, number FROM workshop_orders WHERE number = ?', r.json.number);
  if (o.real !== false) { await DB.prepare('UPDATE workshop_orders SET demo = 0 WHERE id = ?').bind(w.id).run(); await DB.prepare('UPDATE shipments SET demo = 0 WHERE id = ?').bind(w.id).run(); }
  return { id: w.id as string, number: w.number as string, email: email || '' };
}
const move = (id: string, status: string, env = plain) => call(`/api/staff/orders/${id}`, { method: 'POST', body: { status }, auth: true, env });
/** Handed to the carrier, then delivered: the only way to « delivered ». */
const deliver = async (id: string, env = plain) => { assert.equal((await move(id, 'shipped', env)).status, 200); const r = await move(id, 'delivered', env); assert.equal(r.status, 200, JSON.stringify(r.json)); return r; };
/** The invite of this order as if it had been made `hours` ago. */
const age = (number: string, hours: number) => DB.prepare('UPDATE review_order_invites SET created_at = ? WHERE number = ?').bind(new Date(Date.now() - hours * 3600e3).toISOString(), number).run();
const invites = async (env = plain) => (await call('/api/admin/reviews/invites', { auth: true, env })).json;
const inviteOf = async (number: string, env = plain) => ((await invites(env)).invites as Record<string, any>[]).find(i => i.number === number)!;
const inviteRow = async (number: string) => (await all('SELECT * FROM review_order_invites WHERE number = ?', number))[0];
const tokenOf = (url: string) => /#review=([A-Za-z0-9_-]+)$/.exec(url)![1];
const review = (product: string, token: string, name = 'Camille', env = plain) => call('/api/reviews', { method: 'POST', body: { product, rating: 4, name, body: 'Cousu une jupe, le tissu se repasse bien.', lang: 'fr', token }, env });
const reviewRow = async (name: string) => (await all('SELECT * FROM reviews WHERE name = ?', name))[0];
const to = (sent: Received[], addr: string) => sent.filter(s => s.to === addr);

test('I1: a real order marked delivered gets one invite: random keys stored only as hashes (and sealed copies), an expiry, waiting while no mail secret is set', async () => {
  assert.ok((STATUSES as readonly string[]).includes('delivered'));
  const o = await order();
  assert.equal((await invites()).invites.length, 0, 'nothing before delivery');
  assert.equal((await move(o.id, 'shipped')).status, 200);
  assert.equal((await all('SELECT * FROM review_order_invites')).length, 0, 'shipped is not delivered');
  assert.equal((await move(o.id, 'delivered')).status, 200);
  const rows = (await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id));
  assert.equal(rows.length, 1);
  const inv = await inviteOf(o.number);
  assert.equal(inv.state, 'waiting');
  assert.equal(inv.links.length, 2, 'one link per fabric of the order');
  assert.deepEqual(inv.links.map((l: { product: string }) => l.product).sort(), [A.id, B.id].sort());
  const token = tokenOf(inv.links[0].url);
  assert.ok(inv.links[0].url.startsWith(`${SITE}/fr/${cat.fabricSeg.fr}/${cat.paths[`fr:${inv.links[0].product}`]}/#review=`), inv.links[0].url);
  assert.equal(rows[0].token_hash, sha(token));
  assert.ok(rows[0].token_box.startsWith('v1.') && rows[0].optout_box.startsWith('v1.'), 'sealed copies for the back office');
  assert.ok(!JSON.stringify(rows[0]).includes(token), 'the token itself is never stored');
  assert.equal(Math.round((Date.parse(rows[0].expires_at) - Date.parse(rows[0].created_at)) / day), INVITE_DAYS);
  const list = await invites();
  assert.equal(list.mailer.ready, false);
  assert.equal(list.mailer.from, 'support@avenuetissu.com');
  assert.ok(!JSON.stringify(list).includes(o.email), 'the back office shows the address masked');
  assert.match(inv.email, /^b•+@example\.com$/);
  // nothing went out: no mail secret
  const f = fakeSmtp(); useDial(f.dial);
  try { await processInvites(plain as never, later(GRACE)); assert.equal(f.connections(), 0); } finally { useDial(null); }
  assert.equal((await inviteOf(o.number)).state, 'waiting');
});

test('I2: a demo order never gets an invite; delivered only from shipped (409 otherwise); delivered, undone and delivered again is one invite', async () => {
  const demo = await order({ real: false });
  await deliver(demo.id);
  assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', demo.id)).length, 0);
  const o = await order();
  const early = await move(o.id, 'delivered');
  assert.equal(early.status, 409, 'an order still in the workshop cannot be delivered');
  assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'new');
  assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id)).length, 0);
  await deliver(o.id); await move(o.id, 'shipped'); await move(o.id, 'delivered');
  assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id)).length, 1);
  assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'delivered');
});

test('I3: with the secret set, the invite goes out by itself a day after delivery: from support@, in the buyer\'s language, a link per fabric, an opt-out link, no tracking', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order({ lang: 'fr' });
    await deliver(o.id, withMail);
    assert.equal(f.connections(), 0, 'nothing is e-mailed at the tap');
    await processInvites(withMail as never, later(0.9), MANY);
    assert.equal(to(f.sent, o.email).length, 0, 'not within the day of grace');
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'the first run after the day of grace');
    const [mail] = to(f.sent, o.email), m = readMime(mail.data), inv = await inviteOf(o.number);
    assert.equal(mail.from, 'support@avenuetissu.com');
    assert.equal(mail.user, 'support@avenuetissu.com');
    assert.equal(m.headers.from, 'Avenue Tissu <support@avenuetissu.com>');
    assert.equal(m.subject, `Votre avis sur votre commande ${o.number}`);
    assert.equal(m.headers['content-language'], 'fr');
    for (const l of inv.links) { assert.ok(m.text.includes(l.url), l.url); assert.ok(m.html.includes(l.url)); }
    const optout = m.headers['list-unsubscribe'].slice(1, -1);
    assert.match(optout, /^https:\/\/avenuetissu\.com\/api\/reviews\/optout\?k=[A-Za-z0-9_-]{20,}$/);
    assert.ok(m.text.includes(optout) && m.html.includes(optout), 'the opt-out link is in the e-mail itself');
    assert.equal(m.headers['list-unsubscribe-post'], 'List-Unsubscribe=One-Click');
    assert.ok(!/<img|utm_|\bpixel\b|open\.gif|track/i.test(m.html + m.text), 'no picture, no tracking');
    assert.ok(/Aucune réduction ni aucun cadeau/.test(m.text) && /positif ou négatif/.test(m.text));
    assert.ok(/au plus un rappel/.test(m.text));
    assert.equal(inv.state, 'sent');
    await processInvites(withMail as never, later(GRACE + 0.2), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'never twice');
    // Arabic: the buyer's language, right to left, Arabic links
    const ar = await order({ lang: 'ar' });
    await deliver(ar.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const [one] = to(f.sent, ar.email), am = readMime(one.data);
    assert.equal(am.subject, `رأيك في طلبك ${ar.number}`);
    assert.equal(am.headers['content-language'], 'ar');
    assert.ok(am.html.includes('lang="ar" dir="rtl"'));
    assert.ok(am.text.includes(`${SITE}/ar/${cat.fabricSeg.ar}/`));
    assert.ok(am.html.includes(A.name.ar));
  } finally { useDial(null); }
});

test('I4: invites made before the secret go out once it is set and their day is over: the owner\'s « send now » button and the daily run', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o1 = await order(), o2 = await order();
    await deliver(o1.id); await deliver(o2.id);
    assert.equal(f.connections(), 0);
    assert.equal((await call('/api/admin/reviews/invites/send', { method: 'POST', auth: true })).json.mailer, false, 'without the secret the button says so');
    const early = await call('/api/admin/reviews/invites/send', { method: 'POST', auth: true, env: withMail });
    assert.equal(early.status, 200);
    assert.equal(to(f.sent, o1.email).length + to(f.sent, o2.email).length, 0, 'the day of grace holds for the button too');
    await age(o1.number, 25); await age(o2.number, 25);
    const r = await call('/api/admin/reviews/invites/send', { method: 'POST', auth: true, env: withMail });
    assert.equal(r.status, 200);
    assert.ok(r.json.sent >= 2, JSON.stringify(r.json));
    assert.equal((await inviteOf(o1.number)).state, 'sent'); assert.equal((await inviteOf(o2.number)).state, 'sent');
    assert.equal(to(f.sent, o1.email).length, 1);
    // the daily run (Cron Trigger) sends the waiting ones too
    const o3 = await order(); await deliver(o3.id); await age(o3.number, 25);
    await worker.scheduled({}, withMail, ctx); await settle();
    assert.equal((await inviteOf(o3.number)).state, 'sent');
    assert.equal(to(f.sent, o3.email).length, 1);
  } finally { useDial(null); }
});

test('I5: at most one reminder, 7 days after the invite, then the address is erased; none once a review came in', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    const id = (await inviteOf(o.number)).id;
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, o.email).length, 1);
    await processInvites(withMail as never, later(3), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'no reminder after 2 days');
    await processInvites(withMail as never, later(GRACE + 7.1), MANY);
    assert.equal(to(f.sent, o.email).length, 2, 'one reminder after 7 days');
    const rm = readMime(to(f.sent, o.email)[1].data);
    assert.equal(rm.subject, `Rappel : votre avis sur votre commande ${o.number}`);
    assert.ok(/seul rappel/.test(rm.text) && rm.headers['list-unsubscribe']);
    await processInvites(withMail as never, later(9.5), MANY);
    await processInvites(withMail as never, later(40), MANY);
    assert.equal(to(f.sent, o.email).length, 2, 'never a second reminder');
    const row = (await all('SELECT * FROM review_order_invites WHERE id = ?', id))[0];
    assert.equal(row.state, 'reminded'); assert.equal(row.email, null, 'no more mail is due: the address is erased');
    // a buyer who already wrote a review gets no reminder
    const o2 = await order(); await deliver(o2.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const inv2 = await inviteOf(o2.number);
    assert.equal((await review(inv2.links[0].product, tokenOf(inv2.links[0].url), 'Rania')).status, 200);
    await processInvites(withMail as never, later(GRACE + 7.2), MANY);
    assert.equal(to(f.sent, o2.email).length, 1, 'no reminder after a review');
    assert.equal((await all('SELECT email FROM review_order_invites WHERE id = ?', inv2.id))[0].email, null);
  } finally { useDial(null); }
});

test('I6: a review through the invite is « Avis sur invitation » and a verified purchase; the link works once per fabric of the order', async () => {
  const o = await order({ fabrics: [A, B] }); await deliver(o.id);
  const inv = await inviteOf(o.number), token = tokenOf(inv.links[0].url), pa = inv.links[0].product as string, pb = inv.links.find((l: { product: string }) => l.product !== pa).product as string;
  assert.equal((await review(pa, token, 'Ines')).status, 200);
  assert.deepEqual([(await reviewRow('Ines')).invited, (await reviewRow('Ines')).verified], [1, 1]);
  await review(pa, token, 'Twice');
  assert.deepEqual([(await reviewRow('Twice')).invited, (await reviewRow('Twice')).verified], [0, 0], 'once per fabric');
  await review(pb, token, 'Other');
  assert.deepEqual([(await reviewRow('Other')).invited, (await reviewRow('Other')).verified], [1, 1], 'the other fabric of the order still works');
  if (C) { await review(C.id, token, 'Elsewhere'); assert.deepEqual([(await reviewRow('Elsewhere')).invited, (await reviewRow('Elsewhere')).verified], [0, 0], 'a fabric not in the order'); }
  await review(pa, 'x'.repeat(32), 'Random');
  assert.equal((await reviewRow('Random')).invited, 0);
  // published: the shop shows both marks; the review still waits for the owner like every other
  assert.equal((await call(`/api/reviews?product=${pa}`)).json.count, 0);
  await call(`/api/admin/reviews/${(await reviewRow('Ines')).id}`, { method: 'POST', body: { status: 'approved' }, auth: true });
  const shown = (await call(`/api/reviews?product=${pa}&lang=fr`)).json;
  const ines = shown.reviews.find((r: { name: string }) => r.name === 'Ines');
  assert.deepEqual([ines.invited, ines.verified, ines.via], [true, true, '']);
  assert.equal(shown.samples, undefined, 'the shop gets real reviews only, never a sample');
  assert.equal((await all('SELECT state FROM review_order_invites WHERE id = ?', inv.id))[0].state, 'used');
});

test('I7: the opt-out link: a page in the buyer\'s language, then no more e-mail (not even the reminder), and none for a later order', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const email = 'nadia.optout@example.com';
    const o = await order({ email, lang: 'es' }); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const m = readMime(to(f.sent, email)[0].data), link = m.headers['list-unsubscribe'].slice(1, -1), path = link.slice(SITE.length);
    const page = await call(path);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes('lang="es"') && /<form method="post"/.test(page.text), 'a confirmation page with a button');
    assert.equal((await call(`/api/reviews/optout?k=${'z'.repeat(32)}`)).status, 400);
    assert.equal((await all('SELECT state FROM review_order_invites WHERE order_id = ?', o.id))[0].state, 'sent', 'opening the page changes nothing');
    const done = await call(path, { method: 'POST', raw: '' });
    assert.equal(done.status, 200);
    const row = (await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id))[0];
    assert.equal(row.state, 'refused'); assert.equal(row.email, null);
    assert.equal((await all('SELECT * FROM review_optouts WHERE hash = ?', await mailHash(email))).length, 1);
    await processInvites(withMail as never, later(GRACE + 7.2), MANY);
    assert.equal(to(f.sent, email).length, 1, 'no reminder after the opt-out');
    const again = await order({ email: email.toUpperCase() }); await deliver(again.id, withMail);
    assert.equal((await inviteOf(again.number)).state, 'refused');
    assert.equal((await inviteRow(again.number)).email, null, 'an opted-out address is never stored on a new invite');
    await processInvites(withMail as never, later(GRACE + 0.1), MANY);
    assert.equal(to(f.sent, email.toUpperCase()).length, 0, 'no invite for a later order');
    // one click from the mailbox (RFC 8058): the same, without the page
    const o2 = await order({ email: 'one.click@example.com' }); await deliver(o2.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const k2 = readMime(to(f.sent, 'one.click@example.com')[0].data).headers['list-unsubscribe'].slice(1, -1).slice(SITE.length);
    const oc = await call(k2, { method: 'POST', raw: 'List-Unsubscribe=One-Click' });
    assert.equal(oc.status, 200);
    assert.equal((await all('SELECT state FROM review_order_invites WHERE order_id = ?', o2.id))[0].state, 'refused');
    // an address that left the shop's mailing list gets no invite either
    await DB.prepare('CREATE TABLE IF NOT EXISTS crm_optouts (hash TEXT PRIMARY KEY, at TEXT NOT NULL, via TEXT NOT NULL)').run();
    await DB.prepare('INSERT INTO crm_optouts VALUES (?, ?, ?)').bind(await mailHash('left.list@example.com'), new Date().toISOString(), 'link').run();
    const o3 = await order({ email: 'left.list@example.com' }); await deliver(o3.id, withMail);
    assert.equal((await inviteOf(o3.number)).state, 'refused');
    await processInvites(withMail as never, later(GRACE + 0.1), MANY);
    assert.equal(to(f.sent, 'left.list@example.com').length, 0);
  } finally { useDial(null); }
});

test('I8: an expired invite sends nothing and its link no longer verifies a review', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id);
    const inv = await inviteOf(o.number);
    await processInvites(withMail as never, later(INVITE_DAYS + 1), MANY);
    assert.equal((await all('SELECT state FROM review_order_invites WHERE id = ?', inv.id))[0].state, 'expired');
    assert.equal((await inviteRow(o.number)).email, null, 'the address is erased when the invite expires');
    assert.equal(to(f.sent, o.email).length, 0);
    await review(inv.links[0].product, tokenOf(inv.links[0].url), 'Late');
    assert.deepEqual([(await reviewRow('Late')).invited, (await reviewRow('Late')).verified], [0, 0]);
    assert.deepEqual((await inviteOf(o.number)).links, [], 'no link shown for an expired invite');
  } finally { useDial(null); }
});

test('I9: a refused address fails that invite only; a busy server retries; a wrong password keeps every invite waiting and says why', async () => {
  const bad = fakeSmtp({ rcpt: addr => (addr.startsWith('gone') ? '550 5.1.1 Mailbox does not exist' : '250 Ok') }); useDial(bad.dial);
  try {
    const gone = await order({ email: 'gone@example.com' }); await deliver(gone.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const g = await inviteOf(gone.number);
    assert.equal(g.state, 'failed'); assert.match(g.error, /550/);
    assert.equal((await all('SELECT email FROM review_order_invites WHERE id = ?', g.id))[0].email, null);
  } finally { useDial(null); }
  let busy = true;
  const slow = fakeSmtp({ rcpt: () => (busy ? '451 4.7.1 Try again later' : '250 Ok') }); useDial(slow.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const w = await inviteOf(o.number);
    assert.equal(w.state, 'waiting'); assert.match(w.error, /451/);
    busy = false;
    await processInvites(withMail as never, later(GRACE + 0.05), MANY);
    assert.equal((await inviteOf(o.number)).state, 'sent');
  } finally { useDial(null); }
  const wrong = fakeSmtp({ pass: 'the-real-one' }); useDial(wrong.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const list = await invites(withMail);
    assert.equal(list.invites.find((i: { number: string }) => i.number === o.number).state, 'waiting');
    assert.equal((await inviteRow(o.number)).tries, 0, 'a sign-in failure is not a try');
    assert.match(list.mailer.error || '', /535|password/);
    assert.equal(list.mailer.ready, true);
  } finally { useDial(null); }
  // once the password is right, the next run sends and the warning goes
  const good = fakeSmtp(); useDial(good.dial);
  try { await processInvites(withMail as never, later(GRACE + 0.05), MANY); assert.equal((await invites(withMail)).mailer.error, null); } finally { useDial(null); }
});

test('I10: no e-mail address on the parcel: the invite waits with its links for the owner to send by hand; the owner can stop one', async () => {
  const o = await order({ email: null }); await deliver(o.id, withMail);
  const inv = await inviteOf(o.number);
  assert.equal(inv.state, 'no-email'); assert.equal(inv.links.length, 2);
  const o2 = await order(); await deliver(o2.id);
  const i2 = await inviteOf(o2.number);
  assert.equal((await call(`/api/admin/reviews/invites/${i2.id}`, { method: 'POST', body: { action: 'stop' } })).status, 401);
  assert.equal((await call(`/api/admin/reviews/invites/${i2.id}`, { method: 'POST', body: { action: 'stop' }, auth: true })).status, 200);
  assert.equal((await inviteOf(o2.number)).state, 'stopped');
  assert.equal((await all('SELECT email FROM review_order_invites WHERE id = ?', i2.id))[0].email, null);
});

test('I11: the order keeps the buyer\'s language for the e-mail (one of the six, French otherwise)', async () => {
  const ar = await order({ lang: 'ar' }), xx = await order({ lang: 'xx' });
  assert.equal((await all('SELECT lang FROM shipments WHERE id = ?', ar.id))[0].lang, 'ar');
  assert.equal((await all('SELECT lang FROM shipments WHERE id = ?', xx.id))[0].lang, 'fr');
});

test('I12: the workshop: delivered after shipped; the TV still reads it as shipped; a hand-over scan never moves a delivered order back', async () => {
  const o = await order({ real: false });
  await move(o.id, 'shipped'); await move(o.id, 'delivered');
  const staff = (await call('/api/staff/orders', { auth: true })).json.orders.find((x: { id: string }) => x.id === o.id);
  assert.equal(staff.status, 'delivered');
  assert.ok(staff.shipped_at, 'the shipping time is kept');
  await markShipped(DB as never, o.id, 'scan', new Date().toISOString()).run();
  assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, 'delivered');
  assert.equal(screenStatus('delivered'), 'shipped'); assert.equal(screenStatus('cutting'), 'cutting');
});

test('I15: « delivered » tapped by mistake and undone within the day withdraws the invite, so nothing ever goes out; one already sent stays', async () => {
  const o = await order();
  await deliver(o.id);
  const first = await inviteOf(o.number);
  assert.equal(first.state, 'waiting');
  await move(o.id, 'shipped');
  assert.equal(await inviteOf(o.number), undefined, 'undo: the waiting invite is withdrawn, nothing will be sent for it');
  await move(o.id, 'delivered');
  const again = await inviteOf(o.number);
  assert.ok(again && again.id !== first.id && again.state === 'waiting', 'delivered for real: a fresh invite');
  const f = fakeSmtp(); useDial(f.dial);
  try {
    // with the mail secret set: a wrong tap undone the same day never reaches the buyer
    const q = await order();
    await deliver(q.id, withMail); await move(q.id, 'shipped', withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, q.email).length, 0, 'the wrong tap sent nothing');
    const p = await order();
    await deliver(p.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, p.email).length, 1);
    await move(p.id, 'shipped', withMail);
    assert.equal((await inviteOf(p.number, withMail)).state, 'sent', 'an invite the buyer already has is kept');
  } finally { useDial(null); }
});

test('I13: the privacy text (on every legal page, in its language since terms v4) says buyers get one review invite after delivery, how to refuse it, and how long the invite record is kept', () => {
  // the binding French text, then its translations (views/legal-*.ts): the invite, the reminder, the refusal, and everything
  // the invite record keeps (worker/review-invites.ts: number, products, lang, mask, email_hash, the dates) for a year
  const SAYS: Record<string, [RegExp, RegExp, RegExp]> = {
    fr: [/une seule invitation à donner un avis[\s\S]*au plus un rappel/, /lien présent dans chaque e-mail/, /numéro de la commande, les tissus commandés, la langue de l’e-mail, l’adresse masquée, son empreinte et ses dates[^.]*un an/],
    en: [/a single invitation to review[\s\S]*at most one reminder/, /the link in each e-mail/, /the order number, the fabrics ordered, the language of the e-mail, the masked address, its fingerprint and its dates[^.]*one year/],
    es: [/una única invitación a dar su opinión[\s\S]*como máximo, un recordatorio/, /el enlace presente en cada correo/, /el número del pedido, los tejidos pedidos, el idioma del correo, la dirección enmascarada, su huella y sus fechas[^.]*un año/],
    de: [/eine einzige Einladung[\s\S]*höchstens eine Erinnerung/, /den Link in jeder E-Mail/, /die Bestellnummer, die bestellten Stoffe, die Sprache der E-Mail, die maskierte Adresse, ihr Fingerabdruck und ihre Daten[^.]*ein Jahr/],
    it: [/un solo invito a recensire[\s\S]*al massimo un promemoria/, /il link presente in ogni e-mail/, /il numero dell’ordine, i tessuti ordinati, la lingua dell’e-mail, l’indirizzo mascherato, la sua impronta e le sue date[^.]*un anno/],
    ar: [/دعوة واحدة لإبداء رأيه[\s\S]*تذكيرًا واحدًا على الأكثر/, /الرابط الموجود في كل رسالة/, /رقم الطلب، الأقمشة المطلوبة، لغة الرسالة، العنوان المُقنَّع، بصمته وتواريخه[^.]*سنة واحدة/],
  };
  let n = 0;
  for (const l of Object.keys(SAYS)) {
    const pages = readdirSync(`dist/${l}`).map(d => `dist/${l}/${d}/index.html`).filter(p => existsSync(p) && readFileSync(p, 'utf8').includes('id="privacy"'));
    assert.ok(pages.length >= 1, `${l}: the legal page`);
    for (const p of pages) {
      n++;
      const html = readFileSync(p, 'utf8'), [invite, refuse, record] = SAYS[l];
      assert.match(html, invite, `${p}: the invite`);
      assert.ok(refuse.test(html) && /support@avenuetissu\.com/.test(html), `${p}: how to refuse`);
      assert.match(html, record, `${p}: the invite record and how long it is kept`);
    }
  }
  assert.ok(n >= 6);
});

test('I14: the thank-you rule is written where an offer would go, and the e-mail offers nothing in any language', async () => {
  const { INVITE_WORDS } = await import('../src/worker/review-mail.ts');
  for (const f of ['src/worker/reviews.ts', 'src/worker/review-mail.ts']) assert.match(readFileSync(f, 'utf8'), /THANK-YOU RULE[\s\S]{0,400}good or bad[\s\S]{0,200}rating/, f);
  for (const [l, w] of Object.entries(INVITE_WORDS)) {
    const words = Object.values(w).join(' ');
    assert.ok(!/coupon|code promo|bon d’achat|voucher|gutschein|buono sconto|cupón|قسيمة|-\s?\d+\s?%/i.test(words), `${l} offers something`);
  }
  const { HELP } = await import('../src/core/help.ts');
  const { FR } = await import('../src/client/admin-fr.ts');
  const topic = HELP.find(t => t.id === 'reviews')!, text = JSON.stringify(topic);
  for (const want of [/thank-you/i, /good or bad/i, /never hidden for being negative/i, /ZOHO_SMTP_PASSWORD/, /a day after/i, /Record a refusal/i, /within 7 days/i, /three years/i, /Zoho did not confirm/i]) assert.match(text, want);
  assert.doesNotMatch(text, /sample review/i, 'the shop shows no sample review any more');
  for (const s of [topic.title, topic.summary, ...(topic.body || []), ...(topic.steps || []), ...(topic.notes || [])]) assert.ok(FR[s] && FR[s] !== s, `no French for: ${s.slice(0, 60)}`);
  const shop = HELP.find(t => (t.steps || []).some(s => /Delivered to the buyer/.test(s)))!;
  for (const s of shop.steps || []) assert.ok(FR[s] && FR[s] !== s, `no French for: ${s.slice(0, 60)}`);
  assert.match(JSON.stringify(shop), /only a shipped parcel/i);
});

test('I16: delivered only from shipped (409 from any other step, no invite); the screens ask for the carrier\'s word first, in French too', async () => {
  const o = await order();
  for (const from of ['new', 'cutting', 'ready']) {
    if (from !== 'new') assert.equal((await move(o.id, from)).status, 200);
    const r = await move(o.id, 'delivered');
    assert.equal(r.status, 409, `${from} → delivered`);
    assert.equal((await all('SELECT status FROM workshop_orders WHERE id = ?', o.id))[0].status, from);
  }
  assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id)).length, 0);
  assert.equal((await move(o.id, 'shipped')).status, 200);
  assert.equal((await move(o.id, 'delivered')).status, 200);
  assert.equal((await all('SELECT * FROM review_order_invites WHERE order_id = ?', o.id)).length, 1);
  const ASK = 'Does the carrier show this parcel as delivered? The buyer will receive the invitation to leave a review.';
  for (const f of ['src/client/staff-app.ts', 'src/client/admin-workshop.ts']) assert.ok(readFileSync(f, 'utf8').includes(`if (go.dataset.to === 'delivered' && !confirm('${ASK}')) return;`), f);
  const { FR } = await import('../src/client/admin-fr.ts');
  assert.equal(FR[ASK], 'Le transporteur indique ce colis livré ? L’acheteur recevra l’invitation à donner un avis.');
});

test('I17: the day of grace: nothing at the tap, nothing 23 hours later, the e-mail at the first run after 24 hours; the back office says when', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    assert.equal(f.connections(), 0, 'nothing at the tap');
    const list = await invites(withMail), inv = list.invites.find((i: { number: string }) => i.number === o.number);
    assert.equal(GRACE_HOURS, 24); assert.equal(list.graceHours, GRACE_HOURS);
    assert.equal(Date.parse(inv.sendFrom) - Date.parse(inv.created_at), GRACE_HOURS * 3600e3, 'the owner sees when it goes');
    await processInvites(withMail as never, later(23 / 24), MANY);
    assert.equal(to(f.sent, o.email).length, 0, '23 hours later: still waiting, Undo can still withdraw it');
    await processInvites(withMail as never, later(25 / 24), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'a day later: sent');
    assert.equal((await inviteOf(o.number, withMail)).sendFrom, null);
  } finally { useDial(null); }
});

test('I18: a refusal the buyer gave another way: on an invite, or by address under Client reviews (hash only); a later order gets « refused »', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const email = 'said.no.on.whatsapp@example.com';
    const o = await order({ email }); await deliver(o.id, withMail);
    const inv = await inviteOf(o.number);
    assert.equal((await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'refused' } })).status, 401);
    const r = await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'refused' }, auth: true });
    assert.equal(r.status, 200); assert.equal(r.json.already, false);
    assert.deepEqual(Object.values((await all('SELECT state, email FROM review_order_invites WHERE id = ?', inv.id))[0]), ['refused', null]);
    const out = await all('SELECT * FROM review_optouts WHERE hash = ?', await mailHash(email));
    assert.equal(out.length, 1); assert.equal(out[0].via, 'owner');
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, email).length, 0, 'nothing goes out');
    const next = await order({ email: email.toUpperCase() }); await deliver(next.id, withMail);
    assert.equal((await inviteOf(next.number)).state, 'refused', 'a later order: refused at once');
    // by address: typed by the owner; only its hash is kept, and the open invites to it stop
    const typed = 'Told.Us.In.The.Shop@Example.com';
    const open = await order({ email: typed.toLowerCase() }); await deliver(open.id, withMail);
    assert.equal((await inviteOf(open.number)).state, 'waiting');
    assert.equal((await call('/api/admin/reviews/optouts', { method: 'POST', body: { email: typed } })).status, 401);
    assert.equal((await call('/api/admin/reviews/optouts', { method: 'POST', body: { email: 'not an address' }, auth: true })).status, 400);
    const rec = await call('/api/admin/reviews/optouts', { method: 'POST', body: { email: typed }, auth: true });
    assert.equal(rec.status, 200); assert.equal(rec.json.already, false);
    assert.equal((await call('/api/admin/reviews/optouts', { method: 'POST', body: { email: typed }, auth: true })).json.already, true);
    assert.equal((await inviteOf(open.number)).state, 'refused', 'its open invite stops');
    const stored = JSON.stringify(await all('SELECT * FROM review_optouts')).toLowerCase();
    assert.ok(!stored.includes('told.us') && !stored.includes('example.com'), 'never the address itself');
    assert.equal((await all('SELECT via FROM review_optouts WHERE hash = ?', await mailHash(typed)))[0].via, 'owner');
    const after = await order({ email: typed }); await deliver(after.id, withMail);
    assert.equal((await inviteOf(after.number)).state, 'refused');
    await processInvites(withMail as never, later(GRACE + 0.1), MANY);
    assert.equal(f.sent.filter(s => s.to.toLowerCase() === typed.toLowerCase()).length, 0);
  } finally { useDial(null); }
});

test('I19: the link and opt-out keys are random: no value an e-mail carries, tried with the owner key, gives either of them', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(), p = await order();
    await deliver(o.id, withMail); await deliver(p.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const raw = to(f.sent, o.email)[0].data, m = readMime(raw), inv = await inviteOf(o.number), row = await inviteRow(o.number);
    const token = tokenOf(inv.links[0].url), key = /[?&]k=([A-Za-z0-9_-]+)>$/.exec(m.headers['list-unsubscribe'])![1];
    assert.match(token, /^[A-Za-z0-9_-]{32}$/); assert.match(key, /^[A-Za-z0-9_-]{32}$/);
    assert.equal(row.token_hash, sha(token)); assert.equal(row.optout_hash, sha(key));
    assert.ok(!JSON.stringify(row).includes(token) && !JSON.stringify(row).includes(key), 'stored as hashes and sealed copies only');
    assert.ok(!raw.includes(inv.id) && !raw.includes(inv.id.replace(/-/g, '').slice(0, 20)), 'the invite id is nowhere in the e-mail');
    const values = new Set<string>([o.number, inv.id, row.order_id]);
    for (const v of [...raw.split(/[^A-Za-z0-9._@+=-]+/), ...Object.values(m.headers)]) if (v) for (const x of [v, ...v.split(/[.@<>=]/)]) if (x) values.add(x);
    for (const v of values) for (const purpose of ['review-invite', 'review-optout']) {
      const d = createHmac('sha256', `${KEY}|${purpose}`).update(v).digest('base64url').slice(0, 32);
      assert.ok(d !== token && d !== key, `${purpose} of ${v.slice(0, 40)} gives a key`);
    }
    const other = await inviteOf(p.number);
    assert.notEqual(tokenOf(other.links[0].url), token);
  } finally { useDial(null); }
});

test('I20: a new owner key retires every invite link made before it (no review verified, no e-mail, no link shown); the opt-out link keeps working', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const p = await order(); await deliver(p.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const optoutPath = readMime(to(f.sent, p.email)[0].data).headers['list-unsubscribe'].slice(1, -1).slice(SITE.length);
    const o = await order(); await deliver(o.id);
    const inv = await inviteOf(o.number), token = tokenOf(inv.links[0].url);
    const KEY2 = 'a-new-owner-key-after-a-change-00000000', rotated = { ...plain, ADMIN_TOKEN: KEY2 }, rotatedMail = { ...withMail, ADMIN_TOKEN: KEY2 };
    assert.equal((await call('/api/admin/reviews/invites', { auth: true, key: KEY, env: rotated })).status, 401, 'the old key no longer opens the back office');
    const seen = ((await invites(rotated)).invites as Record<string, any>[]).find(i => i.number === o.number)!;
    assert.deepEqual(seen.links, []); assert.equal(seen.keyChanged, true);
    await review(inv.links[0].product, token, 'Rotated', rotated);
    assert.deepEqual([(await reviewRow('Rotated')).invited, (await reviewRow('Rotated')).verified], [0, 0], 'the old link verifies nothing');
    // its e-mail can no longer go out: given up, nothing sent; and no reminder for one e-mailed before the change
    await processInvites(rotatedMail as never, later(GRACE + 7.2), MANY);
    const ro = await inviteRow(o.number), rp = await inviteRow(p.number);
    assert.equal(ro.state, 'failed'); assert.match(ro.error, /owner key changed/); assert.equal(ro.email, null);
    assert.equal(to(f.sent, o.email).length, 0);
    assert.equal(rp.state, 'sent'); assert.equal(rp.email, null); assert.equal(to(f.sent, p.email).length, 1, 'no reminder either');
    // the opt-out link of an e-mail sent before the change still works
    const page = await call(optoutPath, { env: rotated });
    assert.equal(page.status, 200); assert.match(page.text, /<form method="post"/);
    assert.equal((await call(optoutPath, { method: 'POST', raw: '', env: rotated })).status, 200);
    assert.equal((await all('SELECT * FROM review_optouts WHERE hash = ?', await mailHash(p.email))).length, 1);
    // a new invite under the new key works as usual
    const q = await order(); await deliver(q.id, rotated);
    const qi = ((await invites(rotated)).invites as Record<string, any>[]).find(i => i.number === q.number)!;
    assert.equal(qi.links.length, 2); assert.equal(qi.keyChanged, false);
    await review(qi.links[0].product, tokenOf(qi.links[0].url), 'NewKey', rotated);
    assert.deepEqual([(await reviewRow('NewKey')).invited, (await reviewRow('NewKey')).verified], [1, 1]);
  } finally { useDial(null); }
});

test('I21: never twice: Zoho took the message but the connection dropped before its answer: one copy over every later run, recorded as sent with a note', async () => {
  const f = lostAnswer('drop'); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    const first = await processInvites(withMail as never, later(GRACE), MANY);
    assert.ok(first.unconfirmed >= 1 && first.sent >= 1, JSON.stringify(first));
    for (const d of [1.1, 1.5, 2, 3]) await processInvites(withMail as never, later(d), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'one copy over five runs');
    const row = await inviteRow(o.number);
    assert.deepEqual([row.state, row.error, row.tries], ['sent', UNCONFIRMED, 0]);
    assert.ok(row.sent_at && row.email, 'sent; the address kept for the one reminder');
    assert.equal((await inviteOf(o.number)).unconfirmed, true, 'the owner is told to check the Sent folder');
    assert.equal(UNCONFIRMED, 'Zoho did not confirm: check the Sent folder of support@');
    // its reminder, lost the same way: one copy, then the address is erased
    for (const d of [GRACE + 7.1, 8.5, 9, 12]) await processInvites(withMail as never, later(d), MANY);
    assert.equal(to(f.sent, o.email).length, 2);
    const after = await inviteRow(o.number);
    assert.deepEqual([after.state, after.email, after.error], ['reminded', null, UNCONFIRMED]);
  } finally { useDial(null); }
});

test('I22: never twice: Zoho\'s answer comes later than the shop waits: one copy over several runs', async () => {
  const f = lostAnswer('slow', 250); useDial(f.dial); useFinalWait(40);
  try {
    const o = await order(); await deliver(o.id, withMail);
    for (const d of [GRACE, 1.1, 1.5]) await processInvites(withMail as never, later(d), MANY);
    assert.equal(to(f.sent, o.email).length, 1);
    const row = await inviteRow(o.number);
    assert.deepEqual([row.state, row.error], ['sent', UNCONFIRMED]);
  } finally { useDial(null); useFinalWait(null); }
  await new Promise(r => setTimeout(r, 300)); // the late answers land on closed connections
});

test('I23: never twice: two runs at once against a slow server, or a run that began over 10 minutes ago while another starts, send one copy', async () => {
  const f = lostAnswer('slow', 80); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await Promise.all([processInvites(withMail as never, later(GRACE), MANY), processInvites(withMail as never, later(GRACE), MANY)]);
    assert.equal(to(f.sent, o.email).length, 1, 'two runs side by side');
    assert.equal((await inviteRow(o.number)).state, 'sent');
  } finally { useDial(null); }
  // run 1 began 11 minutes ago and is on this invite, Zoho's answer still due; run 2 starts now and must leave it alone
  const g = fakeSmtp();
  let hold: (() => void) | null = null, firstConnection = true;
  const dial: Dial = async (h, p) => {
    const w = await g.dial(h, p), mine = firstConnection; firstConnection = false;
    let written = '', dot = false;
    return {
      read: () => (dot && mine ? new Promise<string>(r => { hold = () => r('250 Ok: queued\r\n'); }) : w.read()),
      write: async (s: string) => { written += s; await w.write(s); if (written.endsWith('\r\n.\r\n')) dot = true; },
      startTls: () => w.startTls(), close: () => w.close(),
    };
  };
  useDial(dial);
  try {
    const o = await order(); await deliver(o.id); await age(o.number, 26);
    const run1 = processInvites(withMail as never, new Date(Date.now() - 11 * 60e3), MANY);
    for (let i = 0; !hold; i++) { assert.ok(i < 400, 'run 1 reached the final dot'); await new Promise(r => setTimeout(r, 5)); }
    await processInvites(withMail as never, new Date(), MANY);
    (hold as unknown as () => void)(); await run1;
    assert.equal(to(g.sent, o.email).length, 1);
    assert.equal((await inviteRow(o.number)).state, 'sent');
  } finally { (hold as (() => void) | null)?.(); useDial(null); }
});

test('I24: safeguards: a link past its expiry verifies nothing even before the daily run; a busy server five times ends the invite', async () => {
  const f = fakeSmtp({ rcpt: a => (a.startsWith('always.busy') ? '451 4.7.1 Try again later' : '250 Ok') }); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const inv = await inviteOf(o.number);
    assert.equal(inv.state, 'sent');
    await DB.prepare('UPDATE review_order_invites SET expires_at = ? WHERE id = ?').bind(new Date(Date.now() - 60e3).toISOString(), inv.id).run();
    assert.equal((await inviteRow(o.number)).state, 'sent', 'not marked expired yet');
    await review(inv.links[0].product, tokenOf(inv.links[0].url), 'PastExpiry');
    assert.deepEqual([(await reviewRow('PastExpiry')).invited, (await reviewRow('PastExpiry')).verified], [0, 0]);
    const busy = await order({ email: 'always.busy@example.com' }); await deliver(busy.id, withMail);
    assert.equal(MAX_TRIES, 5);
    for (let i = 1; i <= MAX_TRIES; i++) {
      await processInvites(withMail as never, later(1 + i * 0.05), MANY);
      const row = await inviteRow(busy.number);
      if (i < MAX_TRIES) assert.deepEqual([row.state, row.tries], ['waiting', i], `try ${i}`);
      else assert.deepEqual([row.state, row.tries, row.email], ['failed', MAX_TRIES, null], 'given up, the address erased');
    }
  } finally { useDial(null); }
});

test('I25: safeguards: a run cut off half-way: before its last line the invite waits again, after it it counts as sent, a reminder closes; a fresh claim is left alone', async () => {
  const [o1, o2, o3, o4] = [await order(), await order(), await order(), await order()];
  for (const o of [o1, o2, o3, o4]) await deliver(o.id);
  const set = (number: string, q: string, ...v: unknown[]) => DB.prepare(`UPDATE review_order_invites SET ${q} WHERE number = ?`).bind(...v, number).run();
  const old = new Date(Date.now() - 11 * 60e3).toISOString(), fresh = new Date(Date.now() - 5 * 60e3).toISOString();
  await set(o1.number, "state = 'sending', dot_at = NULL, updated_at = ?", old);
  await set(o2.number, "state = 'sending', dot_at = ?, updated_at = ?", old, old);
  await set(o3.number, "state = 'reminding', sent_at = ?, updated_at = ?", old, old);
  await set(o4.number, "state = 'sending', dot_at = NULL, updated_at = ?", fresh);
  await processInvites(plain as never, new Date(), MANY);
  const [r1, r2, r3, r4] = [await inviteRow(o1.number), await inviteRow(o2.number), await inviteRow(o3.number), await inviteRow(o4.number)];
  assert.deepEqual([r1.state, r1.tries, r1.error], ['waiting', 1, 'Interrupted while sending.']);
  assert.deepEqual([r2.state, r2.error, r2.sent_at], ['sent', UNCONFIRMED, old]);
  assert.deepEqual([r3.state, r3.email, r3.error], ['reminded', null, 'The reminder was interrupted.']);
  assert.equal(r4.state, 'sending', 'a claim under 10 minutes old is another run\'s');
  const f = fakeSmtp(); useDial(f.dial);
  try {
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, o1.email).length, 1, 'cut off before its last line: sent now');
    assert.equal(to(f.sent, o2.email).length, 0, 'cut off after it: never again');
  } finally { useDial(null); }
});

test('I26: safeguards: a refusal recorded after the invite was made stops its e-mail; an opt-out with a wrong key gets 400 and records nothing', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const email = 'changed.her.mind@example.com';
    const o = await order({ email }); await deliver(o.id, withMail);
    assert.equal((await inviteOf(o.number)).state, 'waiting');
    await DB.prepare('INSERT INTO review_optouts (hash, at, via) VALUES (?, ?, ?)').bind(await mailHash(email), new Date().toISOString(), 'link').run();
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, email).length, 0);
    assert.equal((await inviteOf(o.number)).state, 'refused');
  } finally { useDial(null); }
  const count = async () => Number((await all('SELECT COUNT(*) AS n FROM review_optouts'))[0].n);
  const before = await count(), k = `Wrong_key-${'x'.repeat(24)}`;
  assert.equal((await call(`/api/reviews/optout?k=${k}`, { method: 'POST', raw: '' })).status, 400);
  assert.equal((await call(`/api/reviews/optout?k=${k}`, { method: 'POST', raw: 'List-Unsubscribe=One-Click' })).status, 400);
  assert.equal((await call('/api/reviews/optout', { method: 'POST', raw: '' })).status, 400);
  assert.equal(await count(), before, 'nothing recorded');
});

test('I27: safeguards: a link the owner made by hand for a demo order shows neither « Avis sur invitation » nor « Achat vérifié »', async () => {
  const demo = await order({ real: false, fabrics: [A] });
  const r = await call('/api/admin/reviews/invite', { method: 'POST', body: { order: demo.id, product: A.id }, auth: true });
  assert.equal(r.status, 200); assert.equal(r.json.real, false);
  await review(A.id, r.json.token, 'DemoHand');
  const row = await reviewRow('DemoHand');
  assert.deepEqual([row.invited, row.verified], [1, 0]);
  await call(`/api/admin/reviews/${row.id}`, { method: 'POST', body: { status: 'approved' }, auth: true });
  const shown = (await call(`/api/reviews?product=${A.id}&lang=fr`)).json.reviews.find((x: { name: string }) => x.name === 'DemoHand');
  assert.deepEqual([shown.invited, shown.verified], [false, false]);
});

test('I28: the stars and the number count every published review of the last three years (in SQL), not only the 60 listed', async () => {
  const P = metre[metre.length - 1];
  await call(`/api/reviews?product=${P.id}`);
  const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
  const add = (rating: number, name: string, days: number) => DB.prepare("INSERT INTO reviews (id, product, rating, name, body, lang, created_at, status, verified, invited, source, published_at) VALUES (?, ?, ?, ?, 'Un avis sur ce tissu.', 'fr', ?, 'approved', 0, 0, 'site', ?)").bind(crypto.randomUUID(), P.id, rating, name, ago(days), ago(days)).run();
  for (let i = 0; i < 60; i++) await add(5, `Cinq${i}`, i / 10);
  for (let i = 0; i < 5; i++) await add(1, `Un${i}`, 30 + i);
  await add(1, 'TropVieux', 365 * REVIEW_KEEP_YEARS + 10);
  const j = (await call(`/api/reviews?product=${P.id}&lang=fr`)).json;
  assert.equal(j.count, 65, 'every review on the shop is counted');
  assert.equal(j.average, Math.round(305 / 65 * 10) / 10);
  assert.equal(j.reviews.length, 60, 'the list shows 60');
  assert.ok(j.reviews.every((r: { rating: number }) => r.rating === 5), 'newest first');
  assert.ok(!j.reviews.some((r: { name: string }) => r.name === 'TropVieux'), 'older than three years: off the shop');
  assert.equal(REVIEW_KEEP_YEARS, 3);
});

test('I29: each review carries its publication date and date of experience; a copied review says how it came; the owner has 7 days to decide', async () => {
  const P = metre[metre.length - 2], today = new Date().toISOString().slice(0, 10);
  const month = parisMonth(new Date(Date.now() - 40 * day));
  const sendForm = (name: string, m: unknown) => call('/api/reviews', { method: 'POST', body: { product: P.id, rating: 4, name, body: 'Une jupe cousue cet automne, très bien.', lang: 'fr', month: m } });
  assert.equal((await sendForm('Dates', month)).status, 200);
  for (const bad of ['2999-01', '2026-13', '12-2026', 'abc', '1990-01']) assert.equal((await sendForm('BadMonth', bad)).status, 400, String(bad));
  const row = await reviewRow('Dates');
  assert.equal(row.experience, month);
  await DB.prepare('UPDATE reviews SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - 3 * day).toISOString(), row.id).run();
  await call(`/api/admin/reviews/${row.id}`, { method: 'POST', body: { status: 'approved' }, auth: true });
  const find = async (name: string) => (await call(`/api/reviews?product=${P.id}&lang=fr`)).json.reviews.find((r: { name: string }) => r.name === name);
  let shown = await find('Dates');
  assert.deepEqual([shown.published, shown.at, shown.experience, shown.via], [today, new Date(Date.now() - 3 * day).toISOString().slice(0, 10), month, '']);
  // hidden and published again: the first publication date stays
  const first = new Date(Date.now() - 20 * day).toISOString();
  await DB.prepare('UPDATE reviews SET published_at = ? WHERE id = ?').bind(first, row.id).run();
  await call(`/api/admin/reviews/${row.id}`, { method: 'POST', body: { status: 'hidden' }, auth: true });
  await call(`/api/admin/reviews/${row.id}`, { method: 'POST', body: { status: 'approved' }, auth: true });
  shown = await find('Dates');
  assert.equal(shown.published, first.slice(0, 10));
  // an invited review: the month the order was delivered
  const o = await order({ fabrics: [P] }); await deliver(o.id);
  const inv = await inviteOf(o.number);
  await review(P.id, tokenOf(inv.links[0].url), 'InvitedMonth');
  assert.equal((await reviewRow('InvitedMonth')).experience, parisMonth(new Date()));
  // copied in by the owner: the shop says how it came, never « Achat vérifié »
  const SOURCES: [string, string][] = [['whatsapp', 'message'], ['email', 'message'], ['shop', 'shop'], ['phone', 'phone'], ['other', 'other']];
  for (const [source] of SOURCES) assert.equal((await call('/api/admin/reviews', { method: 'POST', body: { product: P.id, rating: 5, name: `Via${source}`, body: 'Recopié mot pour mot, avec son accord.', lang: 'fr', source, consent: true, publish: true }, auth: true })).status, 200);
  const list = (await call(`/api/reviews?product=${P.id}&lang=fr`)).json.reviews as Record<string, any>[];
  for (const [source, via] of SOURCES) { const x = list.find(r => r.name === `Via${source}`)!; assert.deepEqual([x.via, x.verified, x.invited, x.published], [via, false, false, today], source); }
  const admin = (await call('/api/admin/reviews', { auth: true })).json;
  assert.equal(admin.decisionDays, REVIEW_DECISION_DAYS); assert.equal(REVIEW_DECISION_DAYS, 7);
  // the page shows it: the tag on the copied review, the dates, the visible lines of how reviews are collected
  const fr = (await import('../src/i18n/fr.ts')).default as Record<string, string>, en = (await import('../src/i18n/en.ts')).default as Record<string, string>;
  const t = makeT(fr, en), api = (await call(`/api/reviews?product=${P.id}&lang=fr`)).json;
  const html = reviewsHtml(api as never, t, { intl: 'fr-FR', token: '', email: 'support@avenuetissu.com', now: new Date() });
  const cards = html.match(/<li class="rv[^"]*">[\s\S]*?<\/li>/g) || [], card = (name: string) => cards.find(c => c.includes(`<b>${name}</b>`)) || '';
  assert.ok(card('Viashop').includes('Propos recueillis en boutique, recopiés par Avenue Tissu avec l’accord du client'));
  assert.ok(card('Viawhatsapp').includes('Avis transmis par message, recopié par Avenue Tissu avec l’accord du client'));
  assert.ok(card('Viaphone').includes('Propos recueillis par téléphone'));
  for (const name of ['Viashop', 'Viawhatsapp', 'Viaphone', 'Viaemail', 'Viaother']) assert.ok(card(name) && !card(name).includes('Achat vérifié') && !card(name).includes('Avis sur invitation'), name);
  assert.ok(!card('Dates').includes('recopié'), 'a form review has no copied tag');
  assert.ok(card('Dates').includes(`Publié le ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(first))}`));
  assert.ok(card('Dates').includes(`Date de l’expérience : ${new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`))}`));
  const lead = /<div class="rv-how">([\s\S]*?)<details>/.exec(html)?.[1] || '';
  for (const k of HOW_LEAD) assert.ok(lead.includes(t(k).replace(/'/g, '&#39;')), `${k} in view`);
  assert.match(lead, /dans un délai de 7 jours au plus/); assert.match(lead, /du plus récent au plus ancien/);
  assert.ok(!/<details[^>]*\sopen/.test(html), 'the box stays closed: what matters is outside it');
  const more = /<details>([\s\S]*?)<\/details>/.exec(html)?.[1] || '';
  for (const k of HOW_MORE) assert.ok(more.includes(t(k, { email: 'support@avenuetissu.com' }).replace(/'/g, '&#39;')), `${k} one tap away`);
  assert.match(more, /trois ans/); assert.match(more, /support@avenuetissu\.com/);
});

test('I30: the page in six languages: every sentence has its text; no sample review, ever; the month question only without an invite link', async () => {
  const en = (await import('../src/i18n/en.ts')).default as Record<string, string>;
  const data = { count: 1, average: 4, samples: [], reviews: [{ id: '1', rating: 4, name: 'Awa', body: 'Très beau.', lang: 'fr', at: '2026-11-20', published: '2026-11-22', experience: '2026-10', via: 'message' as const, verified: false, invited: false, featured: false, reply: '' }] };
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const t = makeT((await import(`../src/i18n/${l}.ts`)).default as Record<string, string>, en);
    const html = reviewsHtml(data, t, { intl: l === 'ar' ? 'ar-u-nu-latn' : l, token: '', email: 'support@avenuetissu.com', now: new Date('2026-12-11T12:00:00Z') });
    assert.ok(!/rv\.[a-zA-Z]+/.test(html), `${l}: a sentence without text: ${/rv\.[a-zA-Z]+/.exec(html)?.[0]}`);
  }
  const t = makeT((await import('../src/i18n/fr.ts')).default as Record<string, string>, en);
  const empty = reviewsHtml({ count: 0, average: null, reviews: [], samples: [{ id: 's1', text: 'Un tissu doux, facile à coudre.' }] } as never, t, { intl: 'fr-FR', token: '', email: 'support@avenuetissu.com', now: new Date('2026-12-11T12:00:00Z') });
  assert.ok(!/rv-sample|Exemple d’avis|Un tissu doux/.test(empty), 'a sample handed in is never shown');
  const months = /<select name="month">([\s\S]*?)<\/select>/.exec(empty)![1];
  assert.equal((months.match(/<option/g) || []).length, 37, 'none, or one of the last 36 months');
  assert.ok(months.includes('value="2026-12"') && !months.includes('value="2027'), 'never a month to come');
  const invited = reviewsHtml({ count: 0, average: null, reviews: [], samples: [] }, t, { intl: 'fr-FR', token: 'T'.repeat(32), email: 'support@avenuetissu.com', now: new Date('2026-12-11T12:00:00Z') });
  assert.ok(!invited.includes('name="month"'), 'an invited review takes the delivery month');
});

test('I31: safeguards: an invite record goes after a year; a wrong mail password is tried once per run, not once per invite; no reminder once the link has less than a day left', async () => {
  // a year after it was made, the invite record goes (the privacy text says so), with the note of the reviews it brought
  const old = await order(); await deliver(old.id);
  const row = await inviteRow(old.number);
  await DB.prepare('UPDATE review_order_invites SET created_at = ? WHERE id = ?').bind(new Date(Date.now() - 366 * day).toISOString(), row.id).run();
  await DB.prepare('INSERT INTO review_invite_uses (invite_id, product, used_at) VALUES (?, ?, ?)').bind(row.id, A.id, new Date().toISOString()).run();
  await processInvites(plain as never, new Date(), MANY);
  assert.equal(await inviteRow(old.number), undefined, 'deleted after a year');
  assert.equal((await all('SELECT * FROM review_invite_uses WHERE invite_id = ?', row.id)).length, 0);
  // a wrong password: one sign-in per run, not one per waiting invite (repeated failed sign-ins can lock the mailbox)
  const wrong = fakeSmtp({ pass: 'the-real-one' }); useDial(wrong.dial);
  try {
    const xs = [await order(), await order(), await order()];
    for (const x of xs) { await deliver(x.id, withMail); await age(x.number, 25); }
    await processInvites(withMail as never, new Date(), MANY);
    assert.equal(wrong.connections(), 1, 'the run stops at the first sign-in failure');
    for (const x of xs) { const r = await inviteRow(x.number); assert.deepEqual([r.state, r.tries], ['waiting', 0], x.number); }
  } finally { useDial(null); }
  // the one reminder only while the link still has a day to run
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, o.email).length, 1);
    await DB.prepare('UPDATE review_order_invites SET expires_at = ? WHERE number = ?').bind(later(GRACE + 7.5).toISOString(), o.number).run();
    await processInvites(withMail as never, later(GRACE + 7.1), MANY);
    assert.equal(to(f.sent, o.email).length, 1, 'less than a day left on the link: no reminder');
  } finally { useDial(null); }
});

test('I32: safeguards: a reminder refused for good erases the address and the invite stays sent; a send cut off once it had begun counts as a try, and five end the invite', async () => {
  // the reminder: the buyer's mailbox now refuses for good
  let refuse = false;
  const f = fakeSmtp({ rcpt: () => (refuse ? '550 5.1.1 mailbox unavailable' : '250 Ok') }); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal((await inviteRow(o.number)).state, 'sent');
    refuse = true;
    await processInvites(withMail as never, later(GRACE + 7.2), MANY);
    const r = await inviteRow(o.number);
    assert.deepEqual([r.state, r.email, r.reminded_at], ['sent', null, null], 'the invite went out; its reminder is given up and the address erased');
    assert.match(String(r.error), /550/);
  } finally { useDial(null); }
  // the connection breaks after the message began (the sender's side, not this address): a try each time, then given up
  const g = fakeSmtp({ rcpt: () => { throw new Error('connection reset by peer'); } }); useDial(g.dial);
  try {
    const o = await order(); await deliver(o.id, withMail); await age(o.number, 25);
    for (let i = 1; i <= MAX_TRIES; i++) {
      await processInvites(withMail as never, new Date(), MANY);
      const row = await inviteRow(o.number);
      if (i < MAX_TRIES) assert.deepEqual([row.state, row.tries], ['waiting', i], `try ${i}`);
      else assert.deepEqual([row.state, row.tries, row.email], ['failed', MAX_TRIES, null], 'given up, the address erased');
    }
    assert.equal(g.sent.length, 0, 'nothing ever reached the server');
  } finally { useDial(null); }
});

test('I33: the Delivered step is offered only under On the way, never on a parcel just handed over (Shipped today), on both screens', () => {
  for (const f of ['src/client/staff-app.ts', 'src/client/admin-workshop.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /const nextStep = \(s: Status, f: \w+\) => \(s === 'shipped' && f !== 'onway' \? undefined : NEXT\[s\]\);/, `${f}: the rule`);
    assert.ok(!/\$\{NEXT\[o\.status\] \?/.test(src), `${f}: every next-step button goes through nextStep`);
    assert.match(src, /\$\{nextStep\(o\.status, filter\) \? `<button[^`]*data-to="\$\{nextStep\(o\.status, filter\)\}"/, `${f}: the button`);
  }
});

test('I34: never twice: a claim over 10 minutes old, still before its last line, taken back by another run: the first run never writes its dot', async () => {
  // connection 1 (run 1): the server's go-ahead for the message (354) is held, so run 1 sits before its final dot;
  // connection 2 (run 2): the answer to its final dot is held, so its own claim is still « sending » when run 1 goes on
  const g = fakeSmtp();
  let n = 0, goAhead: (() => void) | null = null, answer: (() => void) | null = null;
  const dial: Dial = async (h, p) => {
    const w = await g.dial(h, p), me = ++n;
    let written = '', dot = false;
    return {
      read: async () => {
        if (me === 2 && dot) return new Promise<string>(r => { answer = () => r('250 Ok: queued\r\n'); });
        const s = await w.read();
        if (me === 1 && s.startsWith('354')) await new Promise<void>(r => { goAhead = r; });
        return s;
      },
      write: async (s: string) => { written += s; await w.write(s); if (/\r\nDATA\r\n/.test(written) && written.endsWith('\r\n.\r\n')) dot = true; },
      startTls: () => w.startTls(), close: () => w.close(),
    };
  };
  useDial(dial);
  try {
    const o = await order(); await deliver(o.id); await age(o.number, 26);
    const run1 = processInvites(withMail as never, new Date(), MANY);
    for (let i = 0; !goAhead; i++) { assert.ok(i < 400, 'run 1 reached DATA'); await new Promise(r => setTimeout(r, 5)); }
    // eleven minutes later, as far as run 2 can tell: run 1's claim looks abandoned, so run 2 takes the invite back
    const run2 = processInvites(withMail as never, new Date(Date.now() + 11 * 60e3), MANY);
    for (let i = 0; !answer; i++) { assert.ok(i < 400, 'run 2 wrote its final dot'); await new Promise(r => setTimeout(r, 5)); }
    assert.equal(to(g.sent, o.email).length, 1, 'run 2 sent it');
    (goAhead as unknown as () => void)(); await run1;
    assert.equal(to(g.sent, o.email).length, 1, 'run 1, back from its wait, must not send it again');
    (answer as unknown as () => void)(); await run2;
    const row = await inviteRow(o.number);
    assert.deepEqual([row.state, row.error], ['sent', null]);
  } finally {
    // a failure above must not leave a held answer waiting the real five minutes (the test file would hang that long)
    (goAhead as (() => void) | null)?.(); (answer as (() => void) | null)?.();
    useDial(null);
  }
});

// ---------- second independent check of 11 Dec 2026 (quality lens), fixed 12 Dec 2026 ----------
test('I35: a refusal that quotes the buyer\'s address keeps only the masked address, on the invite, in the admin and in the mailer warning', async () => {
  const addr = 'jeanne.durand@example.org';
  const f = fakeSmtp({ rcpt: a => `550 5.1.1 <${a}>: Recipient address rejected: User unknown` }); useDial(f.dial);
  try {
    const o = await order({ email: addr }); await deliver(o.id); await age(o.number, 25);
    await processInvites(withMail as never, new Date(), MANY);
    const row = await inviteRow(o.number);
    assert.equal(row.state, 'failed'); assert.equal(row.email, null);
    assert.ok(!JSON.stringify(row).toLowerCase().includes(addr), `nothing on the invite keeps the address: ${row.error}`);
    assert.match(row.error, /j•••@example\.org/, 'the masked address says which one was refused');
  } finally { useDial(null); }
  // a refusal about the account that quotes the address (the invite waits, the owner sees why) and a busy answer
  for (const rcpt of [(a: string) => `550 5.4.6 <${a}> Unusual sending activity detected`, (a: string) => `451 4.7.1 <${a}> try again later`]) {
    const g = fakeSmtp({ rcpt }); useDial(g.dial);
    try {
      const o = await order({ email: addr }); await deliver(o.id); await age(o.number, 25);
      await processInvites(withMail as never, new Date(), MANY);
      const row = await inviteRow(o.number), list = await invites(withMail);
      assert.equal(row.state, 'waiting');
      assert.ok(!String(row.error).toLowerCase().includes(addr), String(row.error));
      assert.ok(!JSON.stringify(list).toLowerCase().includes(addr), 'the admin list never shows the full address');
      await DB.prepare('UPDATE review_order_invites SET state = \'stopped\', email = NULL WHERE id = ?').bind(row.id).run();
    } finally { useDial(null); }
  }
  await DB.prepare('UPDATE review_mail_state SET error = NULL WHERE id = 1').run();
});

test('I36: a refusal about the sending account (5.4.6 at RCPT, or any refusal after the last line) is not the buyer\'s: the invites wait with their address and all go out once it lifts', async () => {
  for (const block of [{ rcpt: () => '550 5.4.6 Unusual sending activity detected. Please try after sometime.' }, { data: () => '554 5.1.8 Email Outgoing Blocked' }, { data: () => '554 5.7.1 Daily sending limit exceeded' }]) {
    const f = fakeSmtp(block); useDial(f.dial);
    const os = [await order(), await order(), await order()];
    try {
      for (const o of os) { await deliver(o.id); await age(o.number, 25); }
      await processInvites(withMail as never, new Date(), MANY);
      const rows = await Promise.all(os.map(o => inviteRow(o.number)));
      assert.deepEqual(rows.map(r => r.state), ['waiting', 'waiting', 'waiting'], JSON.stringify(block));
      assert.ok(rows.every((r, k) => r.email === os[k].email), 'each keeps its address');
      assert.equal(f.connections(), 1, 'the run stops at the first such refusal');
      assert.match((await invites(withMail)).mailer.error || '', /5\.(4\.6|1\.8|7\.1)/);
    } finally { useDial(null); }
    const g = fakeSmtp(); useDial(g.dial);
    try {
      await processInvites(withMail as never, later(1.1), MANY);
      assert.deepEqual(os.map(o => to(g.sent, o.email).length), [1, 1, 1], 'all sent once the block lifts');
    } finally { useDial(null); }
  }
});

test('I37: a link the owner makes by hand: only for a real order once delivered (a demo order still gets one, never verified), and only for 60 days', async () => {
  const o = await order({ fabrics: [A] });
  const early = await call('/api/admin/reviews/invite', { method: 'POST', body: { order: o.id, product: A.id }, auth: true });
  assert.equal(early.status, 409, 'not delivered yet: no link');
  await deliver(o.id);
  const r = await call('/api/admin/reviews/invite', { method: 'POST', body: { order: o.id, product: A.id }, auth: true });
  assert.equal(r.status, 200); assert.equal(r.json.real, true);
  await DB.prepare('UPDATE review_invites SET created_at = ? WHERE token_hash = ?').bind(new Date(Date.now() - (INVITE_DAYS + 1) * day).toISOString(), sha(r.json.token)).run();
  await review(A.id, r.json.token, 'HorsDelai');
  assert.deepEqual([(await reviewRow('HorsDelai')).invited, (await reviewRow('HorsDelai')).verified], [0, 0], 'a link past 60 days verifies nothing');
  const fresh = await call('/api/admin/reviews/invite', { method: 'POST', body: { order: o.id, product: A.id }, auth: true });
  await review(A.id, fresh.json.token, 'DansLeDelai');
  assert.deepEqual([(await reviewRow('DansLeDelai')).invited, (await reviewRow('DansLeDelai')).verified], [1, 1]);
});

test('I38: an invite the owner stopped stays stopped: the order moved back from Delivered and forward again makes no new invite and sends nothing', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order(); await deliver(o.id, withMail);
    const inv = await inviteOf(o.number, withMail);
    assert.equal((await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'stop' }, auth: true, env: withMail })).status, 200);
    await move(o.id, 'shipped', withMail); await move(o.id, 'delivered', withMail);
    const rows = await all('SELECT id, state FROM review_order_invites WHERE number = ?', o.number);
    assert.deepEqual(rows.map(r => [r.id, r.state]), [[inv.id, 'stopped']]);
    await processInvites(withMail as never, later(GRACE), MANY);
    assert.equal(to(f.sent, o.email).length, 0);
  } finally { useDial(null); }
});

test('I39: a long refusal is cut to 200 characters only once the address is masked: no piece of the address is kept, and no « < » is left open', async () => {
  // « address refused: 550 5.1.1 » takes 27 characters: the address starts at character 190 and ends after the cut at 200
  const addr = 'josephine.cutmark@example.org';
  const f = fakeSmtp({ rcpt: a => `550 5.1.1 ${'x'.repeat(161)} <${a}>: User unknown` }); useDial(f.dial);
  try {
    const o = await order({ email: addr }); await deliver(o.id); await age(o.number, 25);
    await processInvites(withMail as never, new Date(), MANY);
    const row = await inviteRow(o.number);
    assert.equal(row.state, 'failed');
    assert.ok(row.error.startsWith('address refused: 550 5.1.1 xxx') && row.error.length <= 200, row.error);
    assert.ok(!/josephine|cutmark/i.test(row.error), `no piece of the address: ${row.error}`);
    assert.doesNotMatch(row.error, /<[^>]*$/, 'no « < » left open at the cut');
  } finally { useDial(null); }
});

// ---------- 28 Dec 2026 (Abdullah): the review e-mail after every order, the invoice with it, « Send now » ----------
/** The plain text of a sent e-mail, with or without files (readMime reads only one level of parts). */
const plainOf = (raw: string) => { const m = /Content-Type: text\/plain; charset=utf-8\r\nContent-Disposition: inline\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+\/=\r\n]+?)\r\n--/.exec(raw)!; return new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/\r\n/g, '')), c => c.charCodeAt(0))); };
const shipAgo = (id: string, days: number, country = 'FR', postcode = '69003') =>
  DB.prepare("UPDATE workshop_orders SET status = 'shipped', shipped_at = ?, country = ?, postcode = ? WHERE id = ?").bind(new Date(Date.now() - days * day).toISOString(), country, postcode, id).run();

test('I40: a parcel nobody marks delivered gets its invite by itself 4 days after shipping in France (8 in the EU), sent at once and worded « should have arrived »; never for a demo order, a parcel shipped over 45 days ago, or twice', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order({ lang: 'fr' });
    await shipAgo(o.id, 3.5);
    await processInvites(withMail as never, new Date(), MANY);
    assert.equal(await inviteRow(o.number), undefined, 'not before 4 days in France');
    await processInvites(withMail as never, later(0.6), MANY);
    const row = await inviteRow(o.number);
    assert.equal(row.presumed, 1);
    assert.equal(row.state, 'sent', 'due at once, sent in the same run');
    const sent = to(f.sent, o.email);
    assert.equal(sent.length, 1);
    const m = { text: plainOf(sent[0].data) };
    assert.match(m.text, /est partie il y a quelques jours/);
    assert.match(m.text, /pas encore arrivé\s\? Répondez simplement/);
    assert.match(m.text, /Comment trouvez-vous ces? tissus?/);
    assert.doesNotMatch(m.text, /a été livrée/, 'never says delivered');
    assert.ok(/Aucune réduction ni aucun cadeau/.test(m.text) && /au plus un rappel/.test(m.text));
    // pressing Delivered afterwards makes no second invite, and the one reminder is worded for a parcel sent
    assert.equal((await move(o.id, 'delivered', withMail)).status, 200);
    await processInvites(withMail as never, later(8), MANY);
    const all2 = to(f.sent, o.email);
    assert.equal(all2.length, 2, 'the invite and its one reminder, nothing more');
    assert.match(plainOf(all2[1].data), /Petit rappel au sujet de votre commande/);
    // the EU waits 8 days; a demo order and a parcel shipped 46 days ago get none
    const eu = await order({ lang: 'de' }), demo = await order({ real: false }), old = await order();
    await shipAgo(eu.id, 6, 'DE', '10115'); await shipAgo(demo.id, 6); await shipAgo(old.id, 46);
    await processInvites(withMail as never, new Date(), MANY);
    assert.equal(await inviteRow(eu.number), undefined, 'the EU waits 8 days');
    assert.equal(await inviteRow(demo.number), undefined, 'never a demo order');
    assert.equal(await inviteRow(old.number), undefined, 'never a parcel shipped over 45 days ago');
    await processInvites(withMail as never, later(2.1), MANY);
    assert.equal((await inviteRow(eu.number))?.presumed, 1, 'the EU after 8 days');
    assert.match(plainOf(to(f.sent, eu.email)[0].data), /sollte inzwischen bei Ihnen angekommen sein/);
  } finally { useDial(null); }
});

test('I41: Send now on one waiting invite sends it at once, inside the day of waiting; an invite that is not waiting gets 409 and nothing twice', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const o = await order({ lang: 'fr' });
    await deliver(o.id, withMail);
    const inv = await inviteOf(o.number, withMail);
    assert.equal(inv.state, 'waiting');
    assert.ok(inv.sendFrom > new Date().toISOString(), 'still within the day of waiting');
    const r = await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'now' }, auth: true, env: withMail });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(to(f.sent, o.email).length, 1, 'sent at once');
    assert.equal((await inviteRow(o.number)).state, 'sent');
    const m = { text: plainOf(to(f.sent, o.email)[0].data) };
    assert.match(m.text, /a été livrée\s: nous espérons que votre tissu est bien arrivé/);
    const again = await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'now' }, auth: true, env: withMail });
    assert.equal(again.status, 409);
    assert.equal((await call(`/api/admin/reviews/invites/${inv.id}`, { method: 'POST', body: { action: 'now' } })).status, 401, 'the owner only');
    assert.equal(to(f.sent, o.email).length, 1, 'never twice');
    const admin = readFileSync('src/client/admin-reviews.ts', 'utf8');
    assert.match(admin, /data-inv-now>Send now</);
  } finally { useDial(null); }
});

test('I42: the first invite e-mail carries the order\'s invoice once its confirmation e-mail sent it; none without that e-mail, none on the reminder', async () => {
  const f = fakeSmtp(); useDial(f.dial);
  try {
    const { parcelBillPdf } = await import('../src/worker/delivery.ts');
    // without a confirmation e-mail that carried the invoice: no file
    const a = await order({ lang: 'fr' });
    await deliver(a.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const [ma] = to(f.sent, a.email);
    assert.ok(ma, 'the invite went');
    assert.doesNotMatch(ma.data, /facture\.pdf/i, 'no invoice without the confirmation e-mail');
    assert.doesNotMatch(plainOf(ma.data), /facture est jointe/);
    // with it: the very invoice the order's confirmation sent, named in the e-mail, and none on the reminder
    const b = await order({ lang: 'fr' });
    const bill = await parcelBillPdf(DB as never, b.id);
    assert.ok(!('error' in bill), JSON.stringify(bill).slice(0, 200));
    await DB.prepare('CREATE TABLE IF NOT EXISTS order_mails (id TEXT PRIMARY KEY, order_id TEXT, number TEXT, kind TEXT, state TEXT, files TEXT)').run();
    await DB.prepare("INSERT INTO order_mails (id, order_id, number, kind, state, files) VALUES (?, ?, ?, 'confirmation', 'sent', ?)").bind(`m-${b.id}`, b.id, b.number, JSON.stringify([{ name: 'x-facture.pdf', src: 'bill' }])).run();
    await deliver(b.id, withMail);
    await processInvites(withMail as never, later(GRACE), MANY);
    const [mb] = to(f.sent, b.email);
    assert.ok(mb.data.includes(`filename="${(bill as { file: string }).file}"`), 'the invoice is attached');
    assert.match(plainOf(mb.data), /Votre facture est jointe à cet e-mail/);
    await processInvites(withMail as never, later(8.2), MANY);
    const sent = to(f.sent, b.email);
    assert.equal(sent.length, 2, 'the reminder went');
    assert.doesNotMatch(sent[1].data, /facture\.pdf/i, 'no invoice on the reminder');
  } finally { useDial(null); }
});
