// Meta's Conversions API from the Worker (worker/meta-capi.ts), through the real routes on an in-memory database
// (node:sqlite standing in for D1), a stand-in for Stripe's API and a stand-in for graph.facebook.com:
// - a paid order of a buyer who accepted advertising at checkout sends one Purchase, with the event_id the confirmation
//   page gives the browser's Pixel, hashed contact data only, the token in the body and nothing personal in the address;
// - once, while Stripe's notice and the shopper's return race;
// - nothing without the buyer's consent, nothing without the secret, no Stripe test order unless a test code is set
//   (then only with that code); Meta's error never breaks the order or the webhook, and is written down for the owner;
// - the owner's Digital → Meta Ads view; a never-paid order's capture is erased.
import { ensureBuilt } from './dist.ts';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHmac, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

ensureBuilt();
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const C = await import('../src/worker/meta-capi.ts');
const { openPaymentGate } = await import('./seller-gate.ts');
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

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

// ---------- Stripe's API, as small as these tests need ----------
type Sess = { id: string; url: string; client_reference_id: string; metadata: Record<string, string>; amount_total: number; currency: string; payment_status: string; status: string; payment_intent: string | null; livemode: boolean; expires_at: number };
const sessions = new Map<string, Sess>();
const stripeSrv = createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const u = new URL(req.url!, 'http://stripe.test'), form = new URLSearchParams(body), auth = String(req.headers.authorization || '');
    const send = (code: number, j: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      let total = 0;
      for (let i = 0; form.has(`line_items[${i}][quantity]`); i++) total += Number(form.get(`line_items[${i}][quantity]`)) * Number(form.get(`line_items[${i}][price_data][unit_amount]`));
      const id = `cs_test_${sessions.size + 1}`;
      const s: Sess = { id, url: `https://checkout.stripe.com/c/pay/${id}`, client_reference_id: form.get('client_reference_id')!, metadata: { order_id: form.get('metadata[order_id]')!, number: form.get('metadata[number]')! },
        amount_total: total, currency: 'eur', payment_status: 'unpaid', status: 'open', payment_intent: null, livemode: auth.includes('sk_live_'), expires_at: Number(form.get('expires_at')) };
      sessions.set(id, s);
      return send(200, s);
    }
    const m = u.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
    if (req.method === 'GET' && m) { const s = sessions.get(m[1]); return s ? send(200, s) : send(404, { error: { message: 'No such session' } }); }
    if (req.method === 'GET' && /^\/v1\/payment_intents\//.test(u.pathname)) return send(200, { id: u.pathname.split('/').pop(), latest_charge: null });
    send(404, { error: { message: 'unknown route' } });
  });
});
// ---------- graph.facebook.com ----------
const graph = { calls: [] as { method: string; url: string; headers: Record<string, unknown>; body: any }[], answer: { status: 200, json: { events_received: 1, fbtrace_id: 'AbCdEf' } as unknown } };
const graphSrv = createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    graph.calls.push({ method: req.method!, url: req.url!, headers: req.headers, body: body ? JSON.parse(body) : null });
    res.writeHead(graph.answer.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(graph.answer.json));
  });
});
await Promise.all([stripeSrv, graphSrv].map(s => new Promise<void>(r => s.listen(0, '127.0.0.1', () => r()))));
after(() => { stripeSrv.close(); graphSrv.close(); });
const portOf = (s: typeof stripeSrv) => (s.address() as { port: number }).port;

const DB = d1(), KEY = 'test-owner-key-0123456789abcdef', BASE = 'https://shop.test', WHSEC = 'whsec_test0123456789abcdef';
const TEST_KEY = `sk_test_${'a1'.repeat(12)}`, LIVE_KEY = `sk_live_${'b2'.repeat(12)}`, TOKEN = `EAAB${'x7Q'.repeat(30)}`;
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const base: Record<string, unknown> = { DB, ASSETS, ADMIN_TOKEN: KEY, PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: LIVE_KEY, STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API: `http://127.0.0.1:${portOf(stripeSrv)}`,
  META_CAPI_TOKEN: TOKEN, META_GRAPH_API: `http://127.0.0.1:${portOf(graphSrv)}` };
const waits: Promise<unknown>[] = [];
const call = async (path: string, o: { method?: string; body?: unknown; raw?: string; auth?: string; headers?: Record<string, string>; env?: Record<string, unknown> } = {}) => {
  const body = o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined);
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}), ...o.headers }, ...(body !== undefined ? { body } : {}) }),
    o.env || base, { waitUntil: p => { waits.push(p.catch(() => null)); } });
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as any : null };
};
const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
const one = (q: string, ...v: unknown[]) => DB.raw.prepare(q).get(...(v as never[])) as any;
const signed = (payload: string, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', WHSEC).update(`${t}.${payload}`).digest('hex')}`;
const notice = (s: Sess, env = base) => {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID().replace(/-/g, '')}`, type: 'checkout.session.completed', livemode: s.livemode, data: { object: s } });
  return call('/api/stripe/webhook', { method: 'POST', raw: payload, env, headers: { 'content-type': 'application/json', 'stripe-signature': signed(payload) } });
};

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; priceMinor: number; offer?: unknown; compareAtMinor?: number; variants: { id: string; stock?: string; sku?: string }[] }[] };
const full = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece').find(p => !p.offer && !(p.compareAtMinor && p.compareAtMinor > p.priceMinor) && p.variants.some(v => v.stock !== 'out'))!;
const v0 = full.variants.find(v => v.stock !== 'out')!;
const FBP = 'fb.1.1766800000000.1234567890', FBC = 'fb.1.1766800000000.IwAR0Test';
const basket = (over: Record<string, unknown> = {}) => ({ method: 'home', country: 'FR', city: 'Lyon', postcode: '69 003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse',
  email: ' Camille@Example.test ', address: '5 rue du Tissu', phone: '06 11 22 33 44', key: crypto.randomUUID(), lang: 'fr', back: '/fr/commande/', lines: [{ v: v0.id, q: 300 }], shipMinor: 1, totalMinor: 1,
  ad: { consent: true, fbp: FBP, fbc: FBC }, ...over });
const HEAD = { 'cf-connecting-ip': '203.0.113.7', 'user-agent': 'Mozilla/5.0 (Test) Chrome/131' };
const lastSession = () => [...sessions.values()].at(-1)!;
const pay = (s: Sess, pi: string) => Object.assign(s, { payment_status: 'paid', status: 'complete', payment_intent: pi });
// open a checkout and pay it; returns the order's key and its session
async function paidOrder(b = basket(), env = base) {
  const r = await call('/api/checkout', { method: 'POST', body: b, env, headers: HEAD });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { b, s: pay(lastSession(), `pi_${b.key.slice(0, 8)}`), number: r.json.number as string };
}
const RAW = ['camille', 'example.test', '0611223344', '611223344', 'testeuse', 'lyon', '69003', '69 003', '5 rue'];

test('a paid order of a buyer who accepted advertising sends one Purchase: the browser\'s event_id, hashed data, nothing personal in the address', async () => {
  const undo = openPaymentGate();
  try {
    graph.calls.length = 0;
    const { b, s } = await paidOrder();
    // at checkout: only hashed data is kept, never the address, the e-mail or the phone in clear
    const kept = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
    assert.equal(kept.consent, 1);
    assert.equal(kept.state, 'waiting');
    for (const raw of RAW) assert.equal(String(kept.data).toLowerCase().includes(raw), false, `kept without ${raw} in clear`);
    assert.equal(graph.calls.length, 0, 'nothing is sent before the payment');
    await notice(s);
    await settle();
    assert.equal(graph.calls.length, 1, 'one Purchase');
    const c = graph.calls[0];
    assert.equal(c.method, 'POST');
    assert.equal(c.url, '/v27.0/2581393902382803/events', 'the dataset\'s events, Graph API v27.0, no query string');
    assert.equal(c.body.access_token, TOKEN, 'the token travels in the body');
    assert.equal('test_event_code' in c.body, false, 'a live order never carries a test code');
    const ev = c.body.data[0];
    const status = await call(`/api/checkout/status?id=${b.key}`);
    assert.equal(status.json.status, 'paid');
    assert.equal(status.json.test, false);
    assert.equal(ev.event_id, `purchase.${b.key.toLowerCase()}`);
    assert.equal(status.json.purchase.eventId, ev.event_id, 'the confirmation page gives the browser\'s Pixel the same event_id');
    assert.equal(ev.event_name, 'Purchase');
    assert.equal(ev.action_source, 'website');
    assert.equal(ev.event_source_url, 'https://shop.test/fr/commande/');
    assert.ok(Math.abs(ev.event_time - Date.now() / 1000) < 60);
    const paid = one('SELECT paid_minor FROM payments WHERE id = ?', b.key).paid_minor;
    assert.deepEqual(ev.custom_data, { content_ids: [v0.sku].filter(Boolean), content_type: 'product', value: paid / 100, currency: 'EUR', num_items: 1 });
    assert.deepEqual({ ...status.json.purchase, eventId: undefined }, { eventId: undefined, valueMinor: paid, ids: [v0.sku].filter(Boolean), n: 1 }, 'the browser\'s Purchase describes the same sale');
    assert.deepEqual(ev.user_data, {
      em: [sha('camille@example.test')], ph: [sha('33611223344')], fn: [sha('camille')], ln: [sha('testeuse')], ct: [sha('lyon')], zp: [sha('69003')],
      country: [sha('fr')], external_id: [sha('camille@example.test')], client_ip_address: '203.0.113.7', client_user_agent: 'Mozilla/5.0 (Test) Chrome/131', fbp: FBP, fbc: FBC,
    });
    const text = JSON.stringify(c.body).toLowerCase();
    for (const raw of RAW) assert.equal(text.includes(raw), false, `no ${raw} in clear`);
    // afterwards the row keeps only its outcome
    const done = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
    assert.equal(done.state, 'sent');
    assert.equal(done.data, null, 'the hashed data and the IP are erased once sent');
    assert.match(done.result, /events_received 1/);
    assert.equal(String(done.result).includes(TOKEN), false);
  } finally { undo(); }
});

test('once: the shopper\'s return and Stripe\'s notices race, and Meta gets one Purchase', async () => {
  const undo = openPaymentGate();
  try {
    graph.calls.length = 0;
    const { b, s } = await paidOrder();
    await Promise.all([call(`/api/checkout/status?id=${b.key}`), notice(s), call(`/api/checkout/status?id=${b.key}`), notice(s), notice(s)]);
    await settle();
    await notice(s);
    await settle();
    assert.equal(graph.calls.length, 1);
    // and a second call of the sender itself, for the same order, sends nothing more
    assert.equal(await C.purchaseAfterPay(base as never, DB as never, { id: b.key, demo: false, paidMinor: 100, lines: [] }), 'repeat');
    assert.equal(graph.calls.length, 1);
  } finally { undo(); }
});

test('nothing is sent without the buyer\'s consent at checkout, and nothing personal is kept', async () => {
  const undo = openPaymentGate();
  try {
    graph.calls.length = 0;
    for (const ad of [undefined, { consent: false, fbp: FBP }, 'yes', { consent: 'true' }]) {
      const { b, s } = await paidOrder(basket({ ad }));
      const kept = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
      assert.equal(kept.consent, 0, JSON.stringify(ad));
      assert.equal(kept.data, null);
      await notice(s);
      await settle();
      const row = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
      assert.equal(row.state, 'skipped');
      assert.match(row.result, /no advertising consent/);
      const st = await call(`/api/checkout/status?id=${b.key}`);
      assert.ok(st.json.purchase, 'the browser still gets the facts: its own Pixel runs only with consent (client side)');
    }
    assert.equal(graph.calls.length, 0);
  } finally { undo(); }
});

test('dormant without the secret META_CAPI_TOKEN: the order is made, nothing is sent, the reason is written down', async () => {
  const undo = openPaymentGate();
  try {
    graph.calls.length = 0;
    for (const t of [undefined, '', 'not a token!', 'EAA']) {
      const env = { ...base, META_CAPI_TOKEN: t };
      const { b, s } = await paidOrder(basket(), env);
      assert.equal((await notice(s, env)).status, 200);
      await settle();
      assert.equal(one('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key).n, 1, 'the order is made');
      const row = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
      assert.equal(row.state, 'skipped');
      assert.match(row.result, /not set up/);
      assert.equal(row.data, null);
    }
    assert.equal(graph.calls.length, 0);
  } finally { undo(); }
});

test('a Stripe test order is never sent, unless META_TEST_EVENT_CODE is set: then only with that code', async () => {
  graph.calls.length = 0;
  const test1 = { ...base, STRIPE_SECRET_KEY: TEST_KEY };
  const a = await paidOrder(basket(), test1);
  await notice(a.s, test1);
  await settle();
  assert.equal(graph.calls.length, 0);
  assert.match(one(`SELECT result FROM ${C.TABLE} WHERE id = ?`, a.b.key).result, /test order/);
  const st = await call(`/api/checkout/status?id=${a.b.key}`, { env: test1 });
  assert.equal(st.json.test, true);
  assert.equal(st.json.purchase, undefined, 'the confirmation page gives no Purchase for a test payment');
  const test2 = { ...test1, META_TEST_EVENT_CODE: 'TEST12345' };
  const b = await paidOrder(basket(), test2);
  await notice(b.s, test2);
  await settle();
  assert.equal(graph.calls.length, 1);
  assert.equal(graph.calls[0].body.test_event_code, 'TEST12345');
  assert.equal(graph.calls[0].body.data[0].event_id, `purchase.${b.b.key.toLowerCase()}`);
  const row = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.b.key);
  assert.equal(row.test, 1);
  assert.equal(row.state, 'sent');
});

test('Meta\'s refusal or silence never breaks the order or the webhook, and the owner sees it', async () => {
  const undo = openPaymentGate();
  try {
    graph.calls.length = 0;
    graph.answer = { status: 400, json: { error: { message: 'Invalid OAuth access token.', code: 190, fbtrace_id: 'X' } } };
    const { b, s } = await paidOrder();
    assert.equal((await notice(s)).status, 200);
    await settle();
    assert.equal(one('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', b.key).n, 1);
    const row = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, b.key);
    assert.equal(row.state, 'error');
    assert.match(row.result, /HTTP 400 \(code 190\): Invalid OAuth access token/);
    assert.equal(row.data, null);
    // no answer at all
    const dead = { ...base, META_GRAPH_API: 'http://127.0.0.1:9' };
    const x = await paidOrder(basket(), dead);
    assert.equal((await notice(x.s, dead)).status, 200);
    await settle();
    assert.equal(one(`SELECT state FROM ${C.TABLE} WHERE id = ?`, x.b.key).state, 'error');
  } finally { graph.answer = { status: 200, json: { events_received: 1, fbtrace_id: 'AbCdEf' } }; undo(); }
});

test('Digital → Meta Ads: the owner sees the Pixel\'s id, whether the Conversions API is set up and the last sends, never the token', async () => {
  assert.equal((await call('/api/admin/meta')).status, 401);
  assert.equal((await call('/api/admin/meta', { auth: 'wrong-key-0123456789abcdef' })).status, 401);
  const r = await call('/api/admin/meta', { auth: KEY });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.pixel, { on: true, id: '2581393902382803' });
  assert.equal(r.json.capi.ready, true);
  assert.equal(r.json.capi.version, 'v27.0');
  assert.ok(r.json.counts.sent >= 2 && r.json.counts.error >= 2 && r.json.counts.skipped >= 4, JSON.stringify(r.json.counts));
  assert.ok(r.json.last.length > 0);
  assert.ok(r.json.last.every((x: { number: string }) => /^CMD-/.test(x.number)), 'each send names its order');
  assert.equal(JSON.stringify(r.json).includes(TOKEN), false);
  const off = await call('/api/admin/meta', { auth: KEY, env: { ...base, META_CAPI_TOKEN: undefined } });
  assert.equal(off.json.capi.ready, false);
});

test('an order never paid: its capture is erased with the expired payment, and at the latest after 31 days', async () => {
  const undo = openPaymentGate();
  try {
    const r = await call('/api/checkout', { method: 'POST', body: basket(), headers: HEAD });
    const key = lastSession().client_reference_id;
    assert.equal(r.status, 200);
    assert.ok(one(`SELECT data FROM ${C.TABLE} WHERE id = ?`, key).data);
    DB.raw.prepare(`UPDATE payments SET status = 'expired' WHERE id = ?`).run(key);
    // an old capture whose payment row is gone
    DB.raw.prepare(`INSERT INTO ${C.TABLE} (id, created_at, updated_at, consent, data, state) VALUES ('old-1', ?, ?, 1, '{"user":{}}', 'waiting')`).run('2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z');
    await C.purge(DB as never);
    for (const id of [key, 'old-1']) {
      const row = one(`SELECT * FROM ${C.TABLE} WHERE id = ?`, id);
      assert.equal(row.data, null, id);
      assert.equal(row.state, 'skipped');
    }
  } finally { undo(); }
});
