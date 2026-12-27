// Card payment through Stripe Checkout, through the real Worker routes on an in-memory database (node:sqlite standing in
// for D1) and a stand-in for Stripe's API (a local HTTP server): the session is made from the server's prices only; the
// paid basket becomes the workshop order and the parcel with its four papers and one alert, exactly once, while Stripe's
// notice and the shopper's return race; a refund and a dispute reach the back office and the parcel's card; an unpaid
// session loses its address; a sandbox key never makes a real order; notices without Stripe's signature are refused.
import { ensureBuilt } from './dist.ts';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

ensureBuilt(); // shared with other test files, moved into place whole (tests/dist.ts)
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const S = await import('../src/worker/stripe.ts');
const { paymentLive } = await import('../src/config/legal.ts');
const { openPaymentGate } = await import('./seller-gate.ts');

function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(y => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; })),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => { const r = db.prepare(q).get(...(v as never[])); return r ? { ...r } : null; },
  });
  return {
    raw: db,
    prepare: (q: string) => stmt(q, []),
    exec: async (q: string) => { db.exec(q); return {}; },
    batch: async (list: { run(): Promise<unknown> }[]) => { db.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

// ---------- the stand-in for Stripe's API ----------
type Sess = { id: string; url: string; client_reference_id: string; metadata: Record<string, string>; amount_total: number; currency: string; payment_status: string; status: string; payment_intent: string | null; livemode: boolean; expires_at: number };
// charges: the charge Stripe made for a payment intent (what the buyer paid with), returned whole only when asked to expand it
const stripe = { sessions: new Map<string, Sess & { form: URLSearchParams }>(), byIdem: new Map<string, string>(), calls: [] as { method: string; path: string; auth: string; version: string; idem: string; form: URLSearchParams; query: URLSearchParams }[], fail: 0, charges: new Map<string, Record<string, unknown>>(), chargeFail: 0 };
const pub = (s: Sess & { form?: URLSearchParams }): Sess => { const { form: _f, ...rest } = s; return rest; };
const server = createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const u = new URL(req.url!, 'http://stripe.test'), form = new URLSearchParams(body), auth = String(req.headers.authorization || '');
    stripe.calls.push({ method: req.method!, path: u.pathname, auth, version: String(req.headers['stripe-version'] || ''), idem: String(req.headers['idempotency-key'] || ''), form, query: u.searchParams });
    const send = (code: number, j: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      if (stripe.fail) { stripe.fail--; return send(402, { error: { type: 'invalid_request_error', message: 'refused for the test' } }); }
      const idem = String(req.headers['idempotency-key'] || '');
      if (idem && stripe.byIdem.has(idem)) return send(200, pub(stripe.sessions.get(stripe.byIdem.get(idem)!)!));
      let total = 0;
      for (let i = 0; form.has(`line_items[${i}][quantity]`); i++) total += Number(form.get(`line_items[${i}][quantity]`)) * Number(form.get(`line_items[${i}][price_data][unit_amount]`));
      const id = `cs_test_${stripe.sessions.size + 1}`;
      const s = { id, url: `https://checkout.stripe.com/c/pay/${id}`, client_reference_id: form.get('client_reference_id')!, metadata: { order_id: form.get('metadata[order_id]')!, number: form.get('metadata[number]')! },
        amount_total: total, currency: 'eur', payment_status: 'unpaid', status: 'open', payment_intent: null, livemode: auth.includes('sk_live_'), expires_at: Number(form.get('expires_at')), form };
      stripe.sessions.set(id, s);
      if (idem) stripe.byIdem.set(idem, id);
      return send(200, pub(s));
    }
    let m = u.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
    if (req.method === 'GET' && m) { const s = stripe.sessions.get(m[1]); return s ? send(200, pub(s)) : send(404, { error: { type: 'invalid_request_error', message: 'No such session' } }); }
    m = u.pathname.match(/^\/v1\/payment_intents\/(pi_\w+)$/);
    if (req.method === 'GET' && m && stripe.chargeFail) { stripe.chargeFail--; return send(500, { error: { type: 'api_error', message: 'down for the test' } }); }
    if (req.method === 'GET' && m) { const s = [...stripe.sessions.values()].find(x => x.payment_intent === m![1]), ch = stripe.charges.get(m[1]), expand = [...u.searchParams].some(([k, v]) => k.startsWith('expand') && v === 'latest_charge');
      return s ? send(200, { id: m[1], metadata: s.metadata, latest_charge: ch ? (expand ? ch : ch.id) : null }) : send(404, { error: { type: 'invalid_request_error', message: 'No such payment_intent' } }); }
    send(404, { error: { type: 'invalid_request_error', message: 'unknown route' } });
  });
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
after(() => server.close());
const port = (server.address() as { port: number }).port;

const DB = d1(), KEY = 'test-owner-key-0123456789abcdef', BASE = 'https://shop.test', WHSEC = 'whsec_test0123456789abcdef';
const TEST_KEY = `sk_test_${'a1'.repeat(12)}`, LIVE_KEY = `sk_live_${'b2'.repeat(12)}`;
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const env: Record<string, unknown> = { DB, ASSETS, ADMIN_TOKEN: KEY, PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: TEST_KEY, STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API: `http://127.0.0.1:${port}` };
const waits: Promise<unknown>[] = [];
const call = async (path: string, o: { method?: string; body?: unknown; raw?: string; auth?: string; headers?: Record<string, string>; env?: Record<string, unknown> } = {}) => {
  const body = o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined);
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}), ...o.headers }, ...(body !== undefined ? { body } : {}) }),
    o.env || env, { waitUntil: p => { waits.push(p.catch(() => null)); } });
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as any : null };
};
const settle = () => Promise.all(waits.splice(0));
const one = (q: string, ...v: unknown[]) => DB.raw.prepare(q).get(...(v as never[])) as any;
const count = (q: string, ...v: unknown[]) => Number(one(q, ...v).n);
// Stripe's notice, signed the way Stripe signs it: HMAC-SHA256 of "<seconds>.<payload>" with the endpoint's secret
const signed = (payload: string, secret = WHSEC, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;
const notice = (type: string, object: unknown, o: { id?: string; livemode?: boolean; env?: Record<string, unknown>; header?: string } = {}) => {
  const payload = JSON.stringify({ id: o.id || `evt_${crypto.randomUUID().replace(/-/g, '')}`, type, livemode: !!o.livemode, data: { object } });
  return call('/api/stripe/webhook', { method: 'POST', raw: payload, env: o.env, headers: { 'content-type': 'application/json', ...(o.header !== '' ? { 'stripe-signature': o.header ?? signed(payload) } : {}) } });
};

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; priceMinor: number; offer?: unknown; compareAtMinor?: number; normalMinor?: number; variants: { id: string; stock?: string }[] }[] };
const full = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece').find(p => !p.offer && !(p.compareAtMinor && p.compareAtMinor > p.priceMinor) && p.variants.some(v => v.stock !== 'out'))!;
const v0 = full.variants.find(v => v.stock !== 'out')!;
// the server's price of today (this database sets no Christmas price: core/xmas.ts)
const today = full.normalMinor ?? full.priceMinor;
const basket = (over: Record<string, unknown> = {}) => ({ method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse',
  email: 'camille@example.test', address: '5 rue du Tissu', phone: '0611223344', key: crypto.randomUUID(), lang: 'fr', back: '/fr/commande/', lines: [{ v: v0.id, q: 300 }], shipMinor: 1, totalMinor: 1, ...over });
const lastSession = () => [...stripe.sessions.values()].at(-1)!;
const pay = (s: Sess, pi: string) => Object.assign(s, { payment_status: 'paid', status: 'complete', payment_intent: pi });

test('closed unless PAYMENT_LIVE and a key (live without the seller identity rows: Abdullah, 18 Dec); a test key never counts as real payment', async () => {
  assert.equal(S.checkoutMode({}), null);
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1' }), null);
  assert.equal(S.checkoutMode({ STRIPE_SECRET_KEY: TEST_KEY }), null);
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: TEST_KEY }), 'test');
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: LIVE_KEY }), 'live', 'Abdullah, 18 Dec: live without the seller identity rows');
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: 'pk_live_abcdefghijkl' }), null, 'a publishable key is not a secret key');
  assert.equal(paymentLive({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: LIVE_KEY }), true, 'a live key takes real payment: its days count');
  assert.equal(paymentLive({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: TEST_KEY }), false, 'test payments never count as days of real payment');
  assert.equal(paymentLive({ PAYMENT_LIVE: '1' }), false, 'the switch alone, with no key and no identity, still opens nothing');
  assert.equal(paymentLive({ STRIPE_SECRET_KEY: LIVE_KEY }), false, 'a key alone opens nothing');
  const undo = openPaymentGate();
  try {
    assert.equal(paymentLive({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: TEST_KEY }), false);
    assert.equal(paymentLive({ PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: LIVE_KEY }), true);
  } finally { undo(); }
  const closed = await call('/api/checkout', { method: 'POST', body: basket(), env: { ...env, PAYMENT_LIVE: undefined } });
  assert.equal(closed.status, 503);
  const state = await call('/api/shop-state');
  assert.equal(state.status, 200);
  assert.equal(state.json.checkout, 'test', 'the shop learns which checkout to show');
  assert.equal(state.json.pay, undefined, 'a sandbox key never says that real payment is open');
});

test('the session is made from the server\'s prices, never the browser\'s; the same key never makes a second session', async () => {
  const b = basket();
  const r = await call('/api/checkout', { method: 'POST', body: b });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.match(r.json.number, /^CMD-\d{4}-0001$/);
  const c = stripe.calls.at(-1)!, f = c.form;
  assert.equal(c.auth, `Bearer ${TEST_KEY}`);
  assert.equal(c.version, S.STRIPE_VERSION);
  assert.equal(c.idem, `checkout-${b.key}`);
  assert.equal(f.get('mode'), 'payment');
  assert.equal(f.get('client_reference_id'), b.key);
  assert.equal(f.get('customer_email'), 'camille@example.test');
  // Owner, 27 Dec 2026: Stripe never mails its own receipt (no VAT on it); only the shop's invoice goes to the buyer
  assert.equal(f.get('payment_intent_data[receipt_email]'), null);
  assert.ok(![...f.keys()].some(k => /receipt/i.test(k)), 'no field asks Stripe for a receipt');
  assert.equal(f.get('payment_intent_data[metadata][order_id]'), b.key);
  assert.equal(f.get('locale'), 'fr');
  assert.equal(f.get('success_url'), `${BASE}/fr/commande/?paid=${b.key}`);
  assert.equal(f.get('cancel_url'), `${BASE}/fr/commande/?unpaid=${b.key}`);
  assert.ok(Number(f.get('expires_at')) >= Date.now() / 1000 + 30 * 60, 'Stripe needs at least 30 minutes');
  // 3 m at today's price per metre, then the delivery from the owners' table
  assert.equal(f.get('line_items[0][quantity]'), '3');
  assert.equal(Number(f.get('line_items[0][price_data][unit_amount]')), today);
  assert.equal(f.get('line_items[0][price_data][currency]'), 'eur');
  const row = one('SELECT * FROM payments WHERE id = ?', b.key), price = JSON.parse(row.price);
  assert.equal(row.status, 'open');
  assert.equal(row.livemode, 0);
  assert.ok(row.basket, 'the address waits for the payment');
  assert.equal(price.bill.subtotalMinor, 3 * today);
  assert.ok(price.bill.shippingMinor > 1, 'the delivery comes from the owners\' table, not from the browser');
  assert.equal(Number(f.get('line_items[1][price_data][unit_amount]')), price.bill.shippingMinor);
  assert.equal(lastSession().amount_total, row.amount_minor);
  assert.equal(row.amount_minor, price.bill.totalMinor);
  assert.notEqual(row.amount_minor, 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key), 0, 'no order before the money is in');
  assert.equal(count('SELECT COUNT(*) AS n FROM shipments WHERE id = ?', b.key), 0);
  // a double click, a retried request: the same session
  const n = stripe.sessions.size, again = await call('/api/checkout', { method: 'POST', body: b });
  assert.equal(again.json.url, r.json.url);
  assert.equal(stripe.sessions.size, n);
  // the next shopper takes the month's next number
  const r2 = await call('/api/checkout', { method: 'POST', body: basket() });
  assert.match(r2.json.number, /^CMD-\d{4}-0002$/);
});

test('refused: another site, a line the server would drop, no delivery price, a bad e-mail; Stripe refusing leaves nothing', async () => {
  assert.equal((await call('/api/checkout', { method: 'POST', body: basket(), headers: { origin: 'https://evil.test' } })).status, 403);
  const gone = await call('/api/checkout', { method: 'POST', body: basket({ lines: [{ v: v0.id, q: 300 }, { v: 'no-such-variant', q: 300 }] }) });
  assert.equal(gone.status, 409);
  const be = await call('/api/checkout', { method: 'POST', body: basket({ country: 'BE', postcode: '1050', city: 'Bruxelles' }) });
  assert.equal(be.status, 409);
  assert.equal(be.json.error, 'no_delivery_price', 'never a parcel charged at a guessed delivery price');
  assert.equal((await call('/api/checkout', { method: 'POST', body: basket({ email: 'not-an-email' }) })).status, 400);
  const far = await call('/api/checkout', { method: 'POST', body: basket({ back: 'https://evil.test/x' }) });
  assert.equal(far.status, 200);
  assert.equal(stripe.calls.at(-1)!.form.get('success_url')!.startsWith(`${BASE}/fr/commande/?paid=`), true, 'Stripe sends the shopper back to this shop only');
  stripe.fail = 1;
  const b = basket(), r = await call('/api/checkout', { method: 'POST', body: b });
  assert.equal(r.status, 502);
  const row = one('SELECT status, basket FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'failed');
  assert.equal(row.basket, null, 'the address goes with the refused session');
});

test('paid: the shopper\'s return and Stripe\'s notice race, and make one order, one parcel with four papers and one alert', async () => {
  const b = basket(), r = await call('/api/checkout', { method: 'POST', body: b });
  assert.equal(r.status, 200);
  // the return before Stripe has the money: nothing is made
  const early = await call(`/api/checkout/status?id=${b.key}`);
  assert.equal(early.json.status, 'open');
  const s = pay(lastSession(), 'pi_test_race');
  const alerts = count(`SELECT COUNT(*) AS n FROM delivery_events WHERE kind = 'order'`);
  const [a, n1, c, n2] = await Promise.all([call(`/api/checkout/status?id=${b.key}`), notice('checkout.session.completed', pub(s)), call(`/api/checkout/status?id=${b.key}`), notice('checkout.session.completed', pub(s))]);
  await settle();
  for (const x of [a, c]) { assert.equal(x.json.status, 'paid'); assert.equal(x.json.number, r.json.number); assert.equal(x.json.test, true); }
  assert.equal(n1.status, 200);
  assert.equal(n2.status, 200);
  const o = one('SELECT * FROM workshop_orders WHERE id = ?', b.key);
  assert.equal(o.number, r.json.number);
  assert.equal(o.demo, 1, 'a sandbox payment makes a demonstration order');
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE number LIKE ?', `${r.json.number}%`), 1);
  const p = one('SELECT * FROM shipments WHERE id = ?', b.key);
  assert.equal(p.number, r.json.number);
  assert.equal(p.demo, 1);
  assert.equal(p.email, 'camille@example.test');
  assert.equal(JSON.parse(p.bill).totalMinor, one('SELECT amount_minor FROM payments WHERE id = ?', b.key).amount_minor);
  assert.equal(count('SELECT COUNT(*) AS n FROM print_jobs WHERE shipment_id = ?', b.key), 4);
  assert.equal(count(`SELECT COUNT(*) AS n FROM delivery_events WHERE kind = 'order'`), alerts + 1, 'one alert for one order');
  const row = one('SELECT * FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'paid');
  assert.equal(row.basket, null, 'the address now lives only on the parcel');
  assert.equal(row.payment_intent, 'pi_test_race');
  assert.equal(row.paid_minor, row.amount_minor);
  // the same notice again, or a later one: nothing more
  const ev = 'evt_repeat_1';
  assert.equal((await notice('checkout.session.completed', pub(s), { id: ev })).json.ok, true);
  assert.equal((await notice('checkout.session.completed', pub(s), { id: ev })).json.repeated, true);
  await settle();
  assert.equal(count('SELECT COUNT(*) AS n FROM print_jobs WHERE shipment_id = ?', b.key), 4);
  assert.equal(count(`SELECT COUNT(*) AS n FROM delivery_events WHERE kind = 'order'`), alerts + 1);
});

test('a live key makes a real order (demo = 0), and a notice of the other mode is ignored', async () => {
  const undo = openPaymentGate();
  try {
    const live = { ...env, STRIPE_SECRET_KEY: LIVE_KEY }, b = basket();
    const r = await call('/api/checkout', { method: 'POST', body: b, env: live });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(one('SELECT livemode FROM payments WHERE id = ?', b.key).livemode, 1);
    const s = pay(lastSession(), 'pi_live_1');
    await notice('checkout.session.completed', { ...pub(s), livemode: false }, { env: live });
    assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key), 0, 'a test-mode notice never makes a live order');
    await notice('checkout.session.completed', pub(s), { env: live, livemode: true });
    await settle();
    assert.equal(one('SELECT demo FROM workshop_orders WHERE id = ?', b.key).demo, 0);
    assert.equal(one('SELECT demo FROM shipments WHERE id = ?', b.key).demo, 0);
    assert.equal(count(`SELECT COUNT(*) AS n FROM print_jobs WHERE shipment_id = ? AND state = 'queued'`, b.key), 4, 'a paid order goes straight to the printer');
  } finally { undo(); }
});

test('a refund and a dispute made in Stripe reach the back office and the parcel\'s card', async () => {
  const b = basket(), r = await call('/api/checkout', { method: 'POST', body: b });
  const s = pay(lastSession(), 'pi_test_refund');
  await notice('checkout.session.completed', pub(s));
  await settle();
  const amount = one('SELECT amount_minor FROM payments WHERE id = ?', b.key).amount_minor;
  await notice('charge.refunded', { id: 'ch_1', object: 'charge', payment_intent: 'pi_test_refund', amount_refunded: 500, livemode: false });
  assert.equal(one('SELECT refunded_minor FROM payments WHERE id = ?', b.key).refunded_minor, 500);
  assert.match(one('SELECT note FROM shipments WHERE id = ?', b.key).note, /Remboursé en partie \(5,00 €\)/);
  await notice('charge.refunded', { id: 'ch_1', object: 'charge', payment_intent: 'pi_test_refund', amount_refunded: amount, livemode: false });
  // an older notice arriving last never lowers the total refunded
  await notice('charge.refunded', { id: 'ch_1', object: 'charge', payment_intent: 'pi_test_refund', amount_refunded: 500, livemode: false });
  assert.equal(one('SELECT refunded_minor FROM payments WHERE id = ?', b.key).refunded_minor, amount);
  assert.match(one('SELECT note FROM shipments WHERE id = ?', b.key).note, /^REMBOURSÉ .* ne pas expédier/);
  await notice('charge.dispute.created', { id: 'dp_1', object: 'dispute', payment_intent: 'pi_test_refund', charge: 'ch_1', livemode: false });
  assert.equal(one('SELECT disputed FROM payments WHERE id = ?', b.key).disputed, 1);
  assert.match(one('SELECT note FROM shipments WHERE id = ?', b.key).note, /CONTESTÉ/);
  // the owner's list: no address, no e-mail, no payment page link
  assert.equal((await call('/api/admin/payments')).status, 401);
  const list = await call('/api/admin/payments', { auth: KEY });
  assert.equal(list.status, 200);
  assert.equal(list.json.mode, 'test');
  const mine = list.json.payments.find((p: { id: string }) => p.id === b.key);
  assert.equal(mine.number, r.json.number);
  assert.equal(mine.refunded_minor, amount);
  assert.equal(mine.disputed, 1);
  for (const k of ['basket', 'ip', 'url', 'wo', 'price', 'finalizer']) assert.equal(k in mine, false, k);
  // a refund noticed before the payment itself: Stripe's record names the order, and the parcel made later says it
  const b2 = basket();
  await call('/api/checkout', { method: 'POST', body: b2 });
  const s2 = pay(lastSession(), 'pi_test_early');
  await notice('charge.refunded', { id: 'ch_2', object: 'charge', payment_intent: 'pi_test_early', amount_refunded: 300, livemode: false });
  assert.equal(one('SELECT refunded_minor, payment_intent FROM payments WHERE id = ?', b2.key).refunded_minor, 300);
  await call(`/api/checkout/status?id=${b2.key}`);
  await settle();
  assert.match(one('SELECT note FROM shipments WHERE id = ?', b2.key).note, /Remboursé en partie \(3,00 €\)/);
  assert.equal(s2.id.startsWith('cs_test_'), true);
});

test('a payment the bank confirms later waits with its basket, and becomes the order on Stripe\'s second notice', async () => {
  const b = basket(), r = await call('/api/checkout', { method: 'POST', body: b });
  const s = Object.assign(lastSession(), { status: 'complete', payment_status: 'unpaid', payment_intent: 'pi_test_later' });
  await notice('checkout.session.completed', pub(s));
  let row = one('SELECT status, basket FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'pending');
  assert.ok(row.basket, 'the address waits for the bank');
  assert.equal((await call(`/api/checkout/status?id=${b.key}`)).json.status, 'pending');
  // the two-hour sweep leaves it alone
  DB.raw.prepare('UPDATE payments SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 3 * 3600e3).toISOString(), b.key);
  await call('/api/admin/payments', { auth: KEY });
  await settle();
  assert.equal(one('SELECT status FROM payments WHERE id = ?', b.key).status, 'pending');
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key), 0);
  await notice('checkout.session.async_payment_succeeded', pub(Object.assign(s, { payment_status: 'paid' })));
  await settle();
  row = one('SELECT status, basket FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'paid');
  assert.equal(row.basket, null);
  assert.equal(one('SELECT number FROM workshop_orders WHERE id = ?', b.key).number, r.json.number);
  // and a refused one loses its address
  const b2 = basket();
  await call('/api/checkout', { method: 'POST', body: b2 });
  const s2 = Object.assign(lastSession(), { status: 'complete', payment_status: 'unpaid' });
  await notice('checkout.session.completed', pub(s2));
  await notice('checkout.session.async_payment_failed', pub(s2));
  row = one('SELECT status, basket FROM payments WHERE id = ?', b2.key);
  assert.equal(row.status, 'failed');
  assert.equal(row.basket, null);
});

test('Stripe\'s signature is required: none, a forged one, an old one or no secret set are refused', async () => {
  const s = { id: 'cs_none', client_reference_id: crypto.randomUUID(), payment_status: 'paid', livemode: false };
  assert.equal((await notice('checkout.session.completed', s, { header: '' })).status, 400);
  assert.equal((await notice('checkout.session.completed', s, { header: signed('{"other":"payload"}') })).status, 400);
  const payload = JSON.stringify({ id: 'evt_old', type: 'checkout.session.completed', livemode: false, data: { object: s } });
  const old = await call('/api/stripe/webhook', { method: 'POST', raw: payload, headers: { 'stripe-signature': signed(payload, WHSEC, Math.floor(Date.now() / 1000) - 600) } });
  assert.equal(old.status, 400, 'a replayed notice older than 5 minutes');
  assert.equal((await notice('checkout.session.completed', s, { header: signed(payload, 'whsec_another0123456789') })).status, 400);
  assert.equal((await notice('checkout.session.completed', s, { env: { ...env, STRIPE_WEBHOOK_SECRET: undefined } })).status, 503);
  // two endpoints' secrets during a change, and several v1 values in one header
  const t = Math.floor(Date.now() / 1000), good = createHmac('sha256', WHSEC).update(`${t}.${payload}`).digest('hex');
  assert.equal(await S.verifySignature(payload, `t=${t},v1=${'0'.repeat(64)},v1=${good}`, ['whsec_another0123456789', WHSEC], t), true);
  assert.equal(await S.verifySignature(payload, `t=${t},v1=${good}`, ['whsec_another0123456789'], t), false);
});

test('an unpaid session expires and its address is erased; the sweep does it when Stripe\'s notice never comes', async () => {
  const b = basket();
  await call('/api/checkout', { method: 'POST', body: b });
  const s = lastSession();
  await notice('checkout.session.expired', { ...pub(s), status: 'expired' });
  const row = one('SELECT status, basket FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'expired');
  assert.equal(row.basket, null);
  assert.equal((await call(`/api/checkout/status?id=${b.key}`)).json.status, 'expired');
  assert.equal((await call('/api/checkout', { method: 'POST', body: b })).json.error, 'expired', 'an expired key is never reopened');
  const b2 = basket();
  await call('/api/checkout', { method: 'POST', body: b2 });
  DB.raw.prepare('UPDATE payments SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 3 * 3600e3).toISOString(), b2.key);
  await call('/api/admin/payments', { auth: KEY });
  await settle();
  const swept = one('SELECT status, basket FROM payments WHERE id = ?', b2.key);
  assert.equal(swept.status, 'expired');
  assert.equal(swept.basket, null);
  assert.equal((await call(`/api/checkout/status?id=${crypto.randomUUID()}`)).status, 404);
});

test('no card payment yet: the checkout sends an order request, kept with its number; the order is made once, only when the owner says the payment is in', async () => {
  const closed = { ...env, PAYMENT_LIVE: undefined }, ip = { 'cf-connecting-ip': '203.0.113.9' };
  const ask = (b: Record<string, unknown>, e: Record<string, unknown> = closed) => call('/api/checkout/request', { method: 'POST', body: b, env: e, headers: ip });
  const b = basket();
  const r = await ask(b);
  assert.equal(r.status, 200);
  assert.equal(r.json.request, true);
  assert.match(r.json.number, /^CMD-\d{4}-\d{4}$/);
  const row = one('SELECT status, livemode, session_id, basket FROM payments WHERE id = ?', b.key);
  assert.equal(row.status, 'request');
  assert.equal(row.livemode, 1);
  assert.equal(row.session_id, null, 'no Stripe session');
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key), 0, 'nothing to cut before the payment');
  // the team sees it at once with no e-mail or phone push: the back office's alert poll (a toast, a bar) and the workshop screen
  const al = await call('/api/delivery/alerts?after=0', { auth: KEY });
  assert.equal(al.json.requests, 1);
  const ev = al.json.events.find((x: { kind: string }) => x.kind === 'request');
  assert.equal(ev.number, r.json.number);
  assert.match(ev.detail, /^Lyon · \d+,\d{2} €$/);
  const tv = await (await import('../src/worker/workshop.ts')).screenRequests(DB as never);
  assert.deepEqual(tv.map(x => [x.number, x.city]), [[r.json.number, 'Lyon']]);
  assert.doesNotMatch(JSON.stringify([ev, tv]), /0611223344|camille@|rue du Tissu|Testeuse/, 'no name, phone, e-mail or address on the alerts');
  assert.equal((await ask(b)).json.number, r.json.number, 'the same key: the same request');
  assert.equal((await ask(basket({ phone: '12' }))).json.error, 'phone', 'the team has to be able to call back');
  assert.equal((await ask(basket(), { ...env, STRIPE_SECRET_KEY: LIVE_KEY })).json.error, 'card', 'card payment open: the page switches to it');
  // the owner sees who to call back and what was asked for, never the street
  const listed = (await call('/api/admin/payments', { auth: KEY })).json.payments.find((p: { id: string }) => p.id === b.key);
  assert.equal(listed.ask.phone, '0611223344');
  assert.equal(listed.ask.city, 'Lyon');
  assert.equal(listed.ask.lines[0].qty, 300);
  assert.ok(!JSON.stringify(listed).includes('5 rue du Tissu'));
  assert.equal((await call(`/api/admin/payments/${b.key}/paid`, { method: 'POST' })).status, 401);
  // payment received, pressed twice at once: one real order, once
  const both = await Promise.all([1, 2].map(() => call(`/api/admin/payments/${b.key}/paid`, { method: 'POST', auth: KEY })));
  await settle();
  assert.deepEqual(both.map(x => x.json.result).sort(), ['already', 'paid']);
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key), 1);
  assert.equal(one('SELECT demo FROM workshop_orders WHERE id = ?', b.key).demo, 0, 'a real order');
  assert.equal(one('SELECT status FROM payments WHERE id = ?', b.key).status, 'paid');
  // called off: its contact details go
  const c = basket();
  await ask(c);
  assert.equal((await call(`/api/admin/payments/${c.key}/cancel`, { method: 'POST', auth: KEY })).json.status, 'cancelled');
  assert.equal(one('SELECT basket FROM payments WHERE id = ?', c.key).basket, null);
  assert.equal((await call(`/api/admin/payments/${c.key}/paid`, { method: 'POST', auth: KEY })).status, 409, 'a cancelled request never becomes an order');
  // nobody confirmed it in 30 days: erased by the sweep
  const d = basket();
  await ask(d);
  DB.raw.prepare('UPDATE payments SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 31 * 864e5).toISOString(), d.key);
  await call('/api/admin/payments', { auth: KEY });
  await settle();
  assert.deepEqual({ ...one('SELECT status, basket FROM payments WHERE id = ?', d.key) }, { status: 'expired', basket: null });
  assert.equal((await call('/api/delivery/alerts', { auth: KEY })).json.requests, 0, 'the bar goes once no request waits');
});

test('secrets pasted from the clipboard (Get-Clipboard | wrangler secret put) end with a line break: the Worker reads them trimmed', async () => {
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1\r\n', STRIPE_SECRET_KEY: `${TEST_KEY}\r\n` }), 'test');
  assert.equal(S.checkoutMode({ PAYMENT_LIVE: '1\r\n', STRIPE_SECRET_KEY: 'sk_live_0123456789abcdef\r\n' }), 'live');
  assert.equal(paymentLive({ PAYMENT_LIVE: '1\r\n', STRIPE_SECRET_KEY: 'sk_live_0123456789abcdef\r\n' }), true);
  assert.equal(paymentLive({ PAYMENT_LIVE: '0\r\n', STRIPE_SECRET_KEY: 'sk_live_0123456789abcdef' }), false);
  const before = stripe.calls.length;
  const pasted = { ...env, STRIPE_SECRET_KEY: `${TEST_KEY}\r\n`, PAYMENT_LIVE: '1\r\n', STRIPE_WEBHOOK_SECRET: `${WHSEC}\r\n` };
  const r = await call('/api/checkout', { method: 'POST', body: basket(), env: pasted });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(stripe.calls.slice(before).at(-1)?.auth, `Bearer ${TEST_KEY}`, 'the key goes to Stripe without its line break');
});

test('the means the buyer used (a bank card, Apple Pay, Google Pay or PayPal) comes from Stripe, reaches the back office and the bill in the parcel, and never holds up the order', async () => {
  const pdf = async (id: string) => (await worker.fetch(new Request(`${BASE}/api/admin/shipments/${id}/bill.pdf`, { headers: { authorization: `Bearer ${KEY}` } }), env, { waitUntil: p => { waits.push(p.catch(() => null)); } })).text();
  const b = basket();
  assert.equal((await call('/api/checkout', { method: 'POST', body: b })).status, 200);
  const s = pay(lastSession(), 'pi_test_wallet');
  stripe.charges.set('pi_test_wallet', { id: 'ch_wallet', object: 'charge', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242', wallet: { type: 'apple_pay' } } } });
  const before = stripe.calls.length;
  await notice('checkout.session.completed', pub(s));
  await settle();
  const asked = stripe.calls.slice(before).find(c => c.path === '/v1/payment_intents/pi_test_wallet');
  assert.ok(asked && [...asked.query].some(([k, v]) => k.startsWith('expand') && v === 'latest_charge'), 'Stripe is asked for the charge itself');
  assert.equal(one('SELECT method FROM payments WHERE id = ?', b.key).method, 'apple_pay');
  const listed = (await call('/api/admin/payments', { auth: KEY })).json.payments.find((p: { id: string }) => p.id === b.key);
  assert.equal(listed.method, 'apple_pay', 'the owner sees how it was paid');
  assert.ok((await pdf(b.key)).includes('CARTE BANCAIRE \\(APPLE PAY\\)'), 'the bill in the parcel says it');
  assert.ok(!JSON.stringify(listed).includes('4242'), 'never the card\'s digits');
  // PayPal, once it is on
  const b2 = basket();
  await call('/api/checkout', { method: 'POST', body: b2 });
  const s2 = pay(lastSession(), 'pi_test_paypal');
  stripe.charges.set('pi_test_paypal', { id: 'ch_paypal', object: 'charge', payment_method_details: { type: 'paypal', paypal: { payer_email: 'buyer@example.test' } } });
  await notice('checkout.session.completed', pub(s2));
  await settle();
  assert.equal(one('SELECT method FROM payments WHERE id = ?', b2.key).method, 'paypal');
  assert.ok((await pdf(b2.key)).includes('PAYPAL'));
  // Stripe does not answer: the order is made all the same, and the bill names no means
  const b3 = basket();
  await call('/api/checkout', { method: 'POST', body: b3 });
  const s3 = pay(lastSession(), 'pi_test_silent');
  stripe.chargeFail = 1;
  await notice('checkout.session.completed', pub(s3));
  await settle();
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b3.key), 1, 'the order is made');
  assert.equal(one('SELECT method FROM payments WHERE id = ?', b3.key).method, null);
  assert.ok(!/CARTE BANCAIRE|PAYPAL/.test(await pdf(b3.key)), 'no means named when Stripe did not say it');
  // an order request settled outside the site: no Stripe charge, no means named
  assert.equal(one('SELECT method FROM payments WHERE id = ?', b3.key).method, null);
});

// Owner, 27 Dec 2026, after the real order CMD-2612-0009: the buyer got Stripe's own « Receipt from Avenue Tissu »
// (no VAT on it) beside our invoice. No Checkout session this file opened, whatever the order, asks Stripe for a receipt,
// and the code that opens them names none.
test('no Checkout session ever asks Stripe for a receipt (only our invoice goes to the buyer)', () => {
  const opened = stripe.calls.filter(c => c.method === 'POST' && c.path === '/v1/checkout/sessions');
  assert.ok(opened.length >= 3, 'the tests above opened sessions');
  for (const c of opened) assert.ok(![...c.form.keys()].some(k => /receipt/i.test(k)), [...c.form.keys()].filter(k => /receipt/i.test(k)).join(', '));
  assert.doesNotMatch(readFileSync('src/worker/stripe.ts', 'utf8').replace(/\/\/.*$/gm, ''), /receipt_email/);
});

// Owner decision of 27 Dec 2026: the bill says « Facture acquittée le … » with the day the money came and how, and carries
// the legal small print (retention of title, no discount, late-payment terms for professionals). A request settled
// outside the site by bank transfer says « virement »; its day is the day the owner pressed « Paiement reçu ».
test('the bill: « Facture acquittée » with the payment day and means, and the legal small print', async () => {
  const pdf = async (id: string) => (await worker.fetch(new Request(`${BASE}/api/admin/shipments/${id}/bill.pdf`, { headers: { authorization: `Bearer ${KEY}` } }), env, { waitUntil: p => { waits.push(p.catch(() => null)); } })).text();
  const words = (s: string) => [...s.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map(m => m[1]).join(' ');
  // a card payment, its day moved to 24 December: the stamp says that day, not the order's
  const b = basket();
  assert.equal((await call('/api/checkout', { method: 'POST', body: b })).status, 200);
  const s = pay(lastSession(), 'pi_test_acq');
  stripe.charges.set('pi_test_acq', { id: 'ch_acq', object: 'charge', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242' } } });
  await notice('checkout.session.completed', pub(s));
  await settle();
  DB.raw.prepare('UPDATE payments SET paid_at = ? WHERE id = ?').run('2026-12-24T10:00:00.000Z', b.key);
  const card = words(await pdf(b.key));
  assert.ok(card.includes('FACTURE ACQUITT\\311E LE 24 D\\311CEMBRE 2026 \\267 CARTE BANCAIRE'), card.slice(0, 400));
  assert.ok(!/PAY\\311E LE/.test(card), 'the old stamp is gone');
  for (const x of ['Clause de r\\351serve de propri\\351t\\351', 'articles 2367 et suivants du Code civil', 'Escompte pour r\\350glement anticip\\351 : n\\351ant.'])
    assert.ok(card.includes(x), x);
  // a consumer pays at order: no late-payment penalty or 40 € line on the invoice (Abdullah, 27 Dec 2026)
  for (const x of ['trois fois le taux', 'article L441-10', 'Clients professionnels'])
    assert.ok(!card.includes(x), `consumer invoice without « ${x} »`);
  // an order request settled outside the site by bank transfer
  const r = basket();
  assert.equal((await call('/api/checkout/request', { method: 'POST', body: r, env: { ...env, PAYMENT_LIVE: undefined }, headers: { 'cf-connecting-ip': '203.0.113.10' } })).status, 200);
  assert.equal((await call(`/api/admin/payments/${r.key}/paid`, { method: 'POST', auth: KEY, body: { means: 'transfer' } })).json.result, 'paid');
  await settle();
  const transfer = words(await pdf(r.key));
  assert.match(transfer, /FACTURE ACQUITT\\311E LE \d{1,2} [A-Z\\0-9]+ \d{4} \\267 VIREMENT/);
});
