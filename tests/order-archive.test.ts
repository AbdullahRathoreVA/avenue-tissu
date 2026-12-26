// The order archive (Code de la consommation L213-1, D213-1 and D213-2; 19 Dec 2026), through the real Worker routes on
// an in-memory database (node:sqlite standing in for D1) and a stand-in for Stripe's API. Every real order of 120 € or
// more, delivery included, is written once into order_archive, in the batch that makes the order: a card order when
// Stripe confirms the payment (its notice and the shopper's return race), an order request when the owner records the
// payment with its means. It is kept until 10 years after delivery: the conclusion, then the hand-over, then the
// « delivered » tap move the end, each later scan of the parcel too, and the day the owner records; an undo never brings
// it closer. No purge and no erase request touches it before its end; its own daily purge deletes it after. The owner
// alone finds it by number or e-mail and opens its copies (a PDF, a text copy that keeps every character) and the exact
// terms of sale its shopper was shown, kept once per text (review of 19 Dec 2026).
import { ensureBuilt } from './dist.ts';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash, createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

ensureBuilt(); // shared with other test files, moved into place whole (tests/dist.ts)
type Ctx = { waitUntil(p: Promise<unknown>): void };
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: Ctx): Promise<Response>; scheduled(e: unknown, env: unknown, ctx: Ctx): Promise<void> };
const S = await import('../src/worker/stripe.ts');
const A = await import('../src/worker/order-archive.ts');
const CA = await import('../src/core/order-archive.ts');
const { deliveryPurge } = await import('../src/worker/delivery.ts');
const { CGV_VERSION } = await import('../src/views/legal-text.ts');
const { forgetShop } = await import('../src/worker/shop.ts');
const { openPaymentGate } = await import('./seller-gate.ts');
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

// D1 over node:sqlite; a batch runs synchronously from BEGIN to COMMIT, as D1 runs it as one atomic request. Two handles on
// one database play two isolates of the Worker.
function d1(db = new DatabaseSync(':memory:')) {
  const fix = (y: unknown) => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; };
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(fix)),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async (col?: string) => { const r = db.prepare(q).get(...(v as never[])) as Record<string, unknown> | undefined; return r ? (col ? r[col] ?? null : { ...r }) : null; },
    sync: () => {
      const s = db.prepare(q);
      if (s.columns().length) return { success: true, results: s.all(...(v as never[])).map(r => ({ ...r })), meta: { changes: 0 } };
      const r = s.run(...(v as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
  });
  return {
    raw: db,
    prepare: (q: string) => stmt(q, []),
    exec: async (q: string) => { db.exec(q); return {}; },
    batch: async (list: { sync(): unknown }[]) => { db.exec('BEGIN'); try { const out = list.map(s => s.sync()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

// ---------- the stand-in for Stripe's API ----------
type Sess = { id: string; url: string; client_reference_id: string; metadata: Record<string, string>; amount_total: number; currency: string; payment_status: string; status: string; payment_intent: string | null; livemode: boolean; expires_at: number };
const sessions = new Map<string, Sess>();
// what each payment was paid with, as Stripe's charge says it (GET payment_intents/{pi} expanding latest_charge)
const charges = new Map<string, Record<string, unknown>>();
const server = createServer((req, res) => {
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
    if (req.method === 'GET' && m) { const s = sessions.get(m[1]); return s ? send(200, s) : send(404, { error: { type: 'invalid_request_error', message: 'No such session' } }); }
    const pm = u.pathname.match(/^\/v1\/payment_intents\/(pi_\w+)$/), ch = pm && charges.get(pm[1]);
    if (req.method === 'GET' && ch) return send(200, { id: pm![1], latest_charge: [...u.searchParams].some(([k, v]) => k.startsWith('expand') && v === 'latest_charge') ? ch : ch.id });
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
const live = { ...env, STRIPE_SECRET_KEY: LIVE_KEY }, closed = { ...env, PAYMENT_LIVE: undefined };
const waits: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: p => { waits.push(p.catch(() => null)); } };
const call = async (path: string, o: { method?: string; body?: unknown; raw?: string; auth?: string; headers?: Record<string, string>; env?: Record<string, unknown> } = {}) => {
  const body = o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined);
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}), ...o.headers }, ...(body !== undefined ? { body } : {}) }), o.env || env, ctx);
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, headers: r.headers, json: type.includes('json') ? await r.json() as any : null, data: type.includes('json') ? '' : await r.text() };
};
const settle = () => Promise.all(waits.splice(0));
const one = (q: string, ...v: unknown[]) => DB.raw.prepare(q).get(...(v as never[])) as any;
const count = (q: string, ...v: unknown[]) => Number(one(q, ...v).n);
const signed = (payload: string) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac('sha256', WHSEC).update(`${t}.${payload}`).digest('hex')}`; };
const notice = (object: unknown, e: Record<string, unknown>, livemode: boolean) => {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID().replace(/-/g, '')}`, type: 'checkout.session.completed', livemode, data: { object } });
  return call('/api/stripe/webhook', { method: 'POST', raw: payload, env: e, headers: { 'content-type': 'application/json', 'stripe-signature': signed(payload) } });
};

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; priceMinor: number; offer?: unknown; compareAtMinor?: number; normalMinor?: number; name: Record<string, string>; variants: { id: string; stock?: string; sku?: string; maxCm?: number }[] }[] };
// a full-price metre fabric dear enough that 15 m pass 120 €, the cheapest such: whole metres just under 120 € then leave
// the smallest gap (German delivery fills it) and pass 80 € (French delivery is offered from there); never the catalogue's
// first product, whose price the demo build may change
type P = (typeof cat.products)[number];
const fits = (p: P, v: P['variants'][number]) => v.stock !== 'out' && (v.maxCm ?? 3000) >= Math.max(1500, Math.floor((CA.ARCHIVE_MIN_MINOR - 1) / p.priceMinor) * 100);
const full = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece' && !p.offer && !(p.compareAtMinor && p.compareAtMinor > p.priceMinor) && p.priceMinor * 15 >= CA.ARCHIVE_MIN_MINOR)
  .sort((x, y) => x.priceMinor - y.priceMinor).find(p => p.variants.some(v => fits(p, v)))!;
const v0 = full.variants.find(v => fits(full, v))!;
const price = full.priceMinor;
// whole metres just under 120 € of fabric, and 15 m (well over it)
const under = Math.floor((CA.ARCHIVE_MIN_MINOR - 1) / price) * 100, big = 1500;
const basket = (over: Record<string, unknown> = {}) => ({ method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse',
  email: 'camille@example.test', address: '5 rue du Tissu', address2: 'Bâtiment B', phone: '0611223344', key: crypto.randomUUID(), lang: 'fr', back: '/fr/commande/', lines: [{ v: v0.id, q: big }], shipMinor: 1, totalMinor: 1, ...over });
const lastSession = () => [...sessions.values()].at(-1)!;
/** A card order paid on Stripe's page: the shopper's return and Stripe's notice race (twice each). */
async function cardOrder(e: Record<string, unknown>, pi: string, over: Record<string, unknown> = {}) {
  const b = basket(over), r = await call('/api/checkout', { method: 'POST', body: b, env: e });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const s = Object.assign(lastSession(), { payment_status: 'paid', status: 'complete', payment_intent: pi }), lm = s.livemode;
  const got = await Promise.all([call(`/api/checkout/status?id=${b.key}`, { env: e }), notice(s, e, lm), call(`/api/checkout/status?id=${b.key}`, { env: e }), notice(s, e, lm)]);
  await settle();
  for (const g of got) assert.equal(g.status, 200);
  assert.equal(one('SELECT status FROM payments WHERE id = ?', b.key).status, 'paid');
  return { b, number: r.json.number as string };
}
const archived = (id: string) => one(`SELECT * FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, id);
const docOf = (id: string) => JSON.parse(archived(id).doc);
const ids: Record<string, string> = {};

test('a real card order of 120 € or more is archived once, with everything the contract says, in the batch that makes the order', async () => {
  const undo = openPaymentGate();
  try {
    const { b, number } = await cardOrder(live, 'pi_live_archive1');
    ids.card = b.key;
    const pay = one('SELECT * FROM payments WHERE id = ?', b.key);
    assert.ok(pay.amount_minor >= CA.ARCHIVE_MIN_MINOR, `${pay.amount_minor}`);
    assert.equal(pay.cgv, CGV_VERSION, 'each order records the version of the terms it accepted');
    assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, b.key), 1, 'written once while the notices and the return race');
    const row = archived(b.key), doc = docOf(b.key);
    assert.equal(row.number, number);
    assert.equal(row.payment_number, pay.number);
    assert.equal(row.placed_at, pay.created_at);
    assert.equal(row.concluded_at, pay.paid_at, 'a card order is concluded when Stripe confirms the payment');
    assert.equal(row.email, 'camille@example.test');
    assert.equal(row.total_minor, pay.amount_minor);
    assert.equal(row.keep_until, CA.archiveEnd(pay.paid_at, false), 'until a delivery is recorded: from the conclusion');
    assert.equal(row.shipped_at, null);
    assert.equal(row.delivered_at, null);
    // the order as concluded: what the parcel and the workshop received, frozen
    const bill = JSON.parse(one('SELECT bill FROM shipments WHERE id = ?', b.key).bill), wl = JSON.parse(one('SELECT lines FROM workshop_orders WHERE id = ?', b.key).lines);
    assert.equal(doc.number, number);
    assert.equal(doc.placedAt, pay.created_at);
    assert.equal(doc.concludedAt, pay.paid_at);
    assert.deepEqual(doc.buyer, { name: 'Camille Testeuse', firstName: 'Camille', lastName: 'Testeuse', email: 'camille@example.test', phone: '0611223344' });
    assert.deepEqual(doc.delivery, { method: 'home', country: 'FR', line1: '5 rue du Tissu', line2: 'Bâtiment B', postcode: '69003', city: 'Lyon', relay: '' });
    assert.deepEqual(doc.lines, bill.lines.map((l: any, i: number) => ({ name: l.name, colour: wl[i].colour.fr, sku: wl[i].sku || '', unit: l.unit, qty: l.qty, unitPriceMinor: l.unitPriceMinor, totalMinor: l.totalMinor, onSale: !!l.onSale })));
    assert.equal(doc.lines[0].name, full.name.fr);
    assert.equal(doc.lines[0].qty, big);
    assert.equal(doc.lines[0].unit, 'm');
    if (v0.sku) assert.equal(doc.lines[0].sku, v0.sku, 'the item number of the colour');
    assert.ok(doc.lines[0].colour, 'the colour');
    for (const k of ['subtotalMinor', 'shippingMinor', 'vatBp', 'vatMinor', 'totalMinor'] as const) assert.equal(doc[k], bill[k], k);
    assert.equal(doc.shippingFree, !!bill.free);
    assert.equal(doc.totalMinor, pay.amount_minor, 'the total including tax and delivery');
    assert.deepEqual(doc.payment, { means: 'card', online: true, reference: 'pi_live_archive1', paidMinor: pay.paid_minor, currency: 'eur' });
    // the terms: their version, and their exact text as the shopper's page showed it, kept once and named by its SHA-256
    assert.match(pay.cgv_hash, /^[0-9a-f]{64}$/);
    assert.deepEqual(doc.terms, { version: CGV_VERSION, hash: pay.cgv_hash });
    assert.equal(row.terms_hash, pay.cgv_hash);
    const kept = one(`SELECT * FROM ${A.TERMS_TABLE} WHERE hash = ?`, pay.cgv_hash);
    assert.equal(sha(kept.html), pay.cgv_hash);
    assert.equal(kept.version, CGV_VERSION);
    assert.ok(kept.html.includes(`Version du ${CGV_VERSION}.`) && kept.html.includes('id="cgv-archivage"'));
    assert.equal(doc.lang, 'fr');
    // a later notice for the same payment changes nothing
    await notice(lastSession(), live, true);
    await settle();
    assert.deepEqual({ ...archived(b.key) }, { ...row });
  } finally { undo(); }
});

test('the 120 € count includes delivery; under it, a Stripe test payment or a request not yet paid: nothing is archived', async () => {
  const undo = openPaymentGate();
  try {
    // fabric under 120 €, delivery to Germany (with signature, never free) on top: the contract is over 120 €
    const de = await cardOrder(live, 'pi_live_archive_de', { country: 'DE', city: 'Berlin', postcode: '10115', method: 'home_signature', lines: [{ v: v0.id, q: under }] });
    const d = docOf(de.b.key);
    assert.ok(d.subtotalMinor < CA.ARCHIVE_MIN_MINOR && d.shippingMinor > 0 && d.totalMinor >= CA.ARCHIVE_MIN_MINOR, JSON.stringify(d));
    assert.deepEqual([d.delivery.country, d.delivery.method], ['DE', 'home_signature']);
    ids.de = de.b.key;
    // the same fabric in France: delivery offered, the total stays under 120 €
    const fr = await cardOrder(live, 'pi_live_archive_small', { lines: [{ v: v0.id, q: under }] });
    assert.ok(one('SELECT amount_minor FROM payments WHERE id = ?', fr.b.key).amount_minor < CA.ARCHIVE_MIN_MINOR);
    assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, fr.b.key), 0, 'under 120 €: the parcel keeps its own retention');
    assert.deepEqual({ ...one('SELECT cgv, cgv_hash FROM payments WHERE id = ?', fr.b.key) }, { cgv: CGV_VERSION, cgv_hash: null }, 'under 120 €: the version only, no text kept');
  } finally { undo(); }
  // a Stripe test key takes no money: no contract, nothing archived
  const t = await cardOrder(env, 'pi_test_archive');
  assert.equal(one('SELECT demo FROM workshop_orders WHERE id = ?', t.b.key).demo, 1);
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, t.b.key), 0);
  assert.equal(one('SELECT cgv_hash FROM payments WHERE id = ?', t.b.key).cgv_hash, null);
});

test('an order request is archived when the owner records the payment and its means; pressed twice, once', async () => {
  const ask = (b: Record<string, unknown>) => call('/api/checkout/request', { method: 'POST', body: b, env: closed, headers: { 'cf-connecting-ip': '203.0.113.7' } });
  const b = basket({ email: 'Ines.Demande@Example.test', name: 'Inès Demande', nameFirst: 'Inès', nameLast: 'Demande', phone: '0699887766' });
  const r = await ask(b);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(one('SELECT cgv FROM payments WHERE id = ?', b.key).cgv, CGV_VERSION);
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, b.key), 0, 'a request is not a sale yet: nothing is paid');
  // an unknown means is refused, and nothing is made
  const bad = await call(`/api/admin/payments/${b.key}/paid`, { method: 'POST', body: { means: 'bitcoin' }, auth: KEY, env: closed });
  assert.equal(bad.status, 400);
  assert.equal(one('SELECT status FROM payments WHERE id = ?', b.key).status, 'request');
  const both = await Promise.all([1, 2].map(() => call(`/api/admin/payments/${b.key}/paid`, { method: 'POST', body: { means: 'transfer' }, auth: KEY, env: closed })));
  await settle();
  assert.deepEqual(both.map(x => x.json.result).sort(), ['already', 'paid']);
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, b.key), 1);
  const pay = one('SELECT * FROM payments WHERE id = ?', b.key), row = archived(b.key), doc = docOf(b.key);
  assert.equal(row.concluded_at, pay.paid_at, 'concluded when the owner records the payment (terms, art. 4)');
  assert.equal(row.email, 'ines.demande@example.test', 'kept in lower case for the search');
  assert.deepEqual(doc.payment, { means: 'transfer', online: false, reference: '', paidMinor: pay.amount_minor, currency: 'eur' });
  assert.equal(doc.buyer.email, 'Ines.Demande@Example.test', 'the copy keeps it as written');
  assert.deepEqual(doc.terms, { version: CGV_VERSION, hash: pay.cgv_hash });
  assert.equal(sha(one(`SELECT html FROM ${A.TERMS_TABLE} WHERE hash = ?`, pay.cgv_hash).html), pay.cgv_hash, 'the text it was opened with');
  assert.match(pay.note, /virement/);
  ids.request = b.key;
  // the means can be left unsaid (older back-office pages send no body): the copy says so
  const c = basket({ email: 'sans.moyen@example.test' });
  await ask(c);
  const res = await call(`/api/admin/payments/${c.key}/paid`, { method: 'POST', auth: KEY, env: closed });
  assert.equal(res.json.result, 'paid');
  assert.deepEqual(docOf(c.key).payment, { means: '', online: false, reference: '', paidMinor: one('SELECT amount_minor FROM payments WHERE id = ?', c.key).amount_minor, currency: 'eur' });
  ids.unsaid = c.key;
});

test('kept until 10 years after delivery: the conclusion, then the hand-over, then « delivered » move the end; an undo never brings it closer', async () => {
  const id = ids.card, number = archived(id).number, at = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
  // as if concluded 20 days ago
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET keep_until = ? WHERE id = ?`).run(CA.archiveEnd(at(20), false), id);
  const scan = await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: KEY });
  assert.equal(scan.status, 200, JSON.stringify(scan.json));
  const handed = one('SELECT handed_at FROM shipments WHERE id = ?', id).handed_at;
  assert.ok(handed);
  assert.equal(archived(id).shipped_at, handed);
  assert.equal(archived(id).keep_until, CA.archiveEnd(handed, false), 'handed to the carrier: the end moves with it');
  // as if handed over 120 days ago (longer than the margin); then « delivered » today: 10 years from today
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET keep_until = ? WHERE id = ?`).run(CA.archiveEnd(at(120), false), id);
  const del = await call(`/api/staff/orders/${id}`, { method: 'POST', body: { status: 'delivered' }, auth: KEY });
  assert.equal(del.status, 200, JSON.stringify(del.json));
  const delivered = archived(id).delivered_at;
  assert.equal(delivered, one('SELECT updated_at FROM workshop_orders WHERE id = ?', id).updated_at);
  assert.equal(archived(id).keep_until, CA.archiveEnd(delivered, true), 'delivered: 10 years from the delivery');
  // the hand-over undone: no longer shipped nor delivered, and the end stays
  const end = archived(id).keep_until;
  assert.equal((await call('/api/handover/undo', { method: 'POST', body: { number }, auth: KEY })).status, 200);
  assert.deepEqual([archived(id).shipped_at, archived(id).delivered_at, archived(id).keep_until], [null, null, end]);
  // handed over again: later than before, so the end moves again
  await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: KEY });
  const again = one('SELECT handed_at FROM shipments WHERE id = ?', id).handed_at;
  assert.equal(archived(id).shipped_at, again);
  assert.equal(archived(id).keep_until, CA.archiveEnd(again, false));
  // moved back in the workshop: not shipped, the end stays; marked shipped there: shipped again
  const kept = archived(id).keep_until;
  assert.equal((await call(`/api/staff/orders/${id}`, { method: 'POST', body: { status: 'ready' }, auth: KEY })).status, 200);
  assert.deepEqual([archived(id).shipped_at, archived(id).keep_until], [null, kept]);
  assert.equal((await call(`/api/staff/orders/${id}`, { method: 'POST', body: { status: 'shipped' }, auth: KEY })).status, 200);
  assert.ok(archived(id).shipped_at);
  assert.ok(archived(id).keep_until >= kept, 'never earlier');
  await settle();
});

const parisDay = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
test('a parcel scanned again moves the end from that scan; the owner records the day it arrived in Order archive', async () => {
  const id = ids.de, number = archived(id).number, at = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
  // until a delivery is recorded: 10 years and 90 days after the latest step (a second delivery attempt, a parcel sent
  // back and out again, a delivery nobody tapped in the workshop, whose « Delivered » lasts 30 days)
  assert.equal(CA.DELIVERY_MARGIN_DAYS, 90);
  const now = at(0); // one moment for both ends (two calls of Date.now() can fall a millisecond apart)
  assert.equal(Date.parse(CA.archiveEnd(now, false)) - Date.parse(CA.archiveEnd(now, true)), 90 * 864e5);
  // handed over 40 days ago, as the copy says
  assert.equal((await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: KEY })).status, 200);
  const first = at(40);
  DB.raw.prepare('UPDATE shipments SET handed_at = ? WHERE id = ?').run(first, id);
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET shipped_at = ?, keep_until = ? WHERE id = ?`).run(first, CA.archiveEnd(first, false), id);
  // scanned again today (it came back and went out again): the copy keeps the first hand-over, the end counts from today
  const t0 = new Date().toISOString();
  const again = await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: KEY });
  const t1 = new Date().toISOString();
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal(again.json.already, true, 'the parcel was already handed over');
  assert.equal(one('SELECT handed_at FROM shipments WHERE id = ?', id).handed_at, first, 'the parcel keeps its first hand-over');
  assert.equal(archived(id).shipped_at, first);
  const end = archived(id).keep_until;
  assert.ok(end >= CA.archiveEnd(t0, false) && end <= CA.archiveEnd(t1, false), `the end counts from this scan: ${end}`);
  // the owner learns the day it arrived (the carrier's tracking, the buyer) and records it, at any time
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET concluded_at = ? WHERE id = ?`).run(at(50), id); // as if concluded 50 days ago
  const deliver = (date: unknown, who: { auth?: string } = { auth: KEY }) => call(`/api/admin/archive/${id}/delivered`, { method: 'POST', body: { date }, auth: who.auth });
  const today = parisDay(new Date().toISOString());
  // never a non-day, a day that does not exist, a day before the sale, a day to come
  for (const bad of ['', 'yesterday', '2026-02-30', '2026-1-05', parisDay(at(51)), parisDay(at(-2)), 20261201, null]) {
    assert.equal((await deliver(bad)).status, 400, String(bad));
  }
  assert.equal(archived(id).delivered_at, null);
  // a day 30 days ago: recorded, and the end never comes closer than the latest scan's
  const d30 = parisDay(at(30)), r1 = await deliver(d30);
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.equal(archived(id).delivered_at, `${d30}T12:00:00.000Z`, 'noon UTC: the same day in Paris and in Lahore');
  assert.equal(archived(id).keep_until, end, 'never closer');
  // corrected to today, with an earlier end: 10 years after the whole of that day
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET keep_until = ? WHERE id = ?`).run(CA.archiveEnd(at(200), false), id);
  const r2 = await deliver(today);
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.json, { ok: true, deliveredAt: `${today}T12:00:00.000Z`, keepUntil: CA.archiveEnd(`${today}T23:59:59.999Z`, true) });
  assert.equal(archived(id).keep_until, r2.json.keepUntil);
  // the list shows the day, and the days the owner may choose from: from the conclusion to today
  const listed = (await call('/api/admin/archive', { method: 'POST', body: { q: number }, auth: KEY })).json;
  assert.equal(listed.today, today);
  const item = listed.orders.find((o: { id: string }) => o.id === id);
  assert.deepEqual([item.deliveredDay, item.firstDay, item.deliveredAt], [today, parisDay(at(50)), `${today}T12:00:00.000Z`]);
  // the workshop's « delivered » tap afterwards keeps the owner's day
  await call(`/api/staff/orders/${id}`, { method: 'POST', body: { status: 'delivered' }, auth: KEY });
  assert.equal(archived(id).delivered_at, `${today}T12:00:00.000Z`);
  // the owner only; POST only; a known order only
  const staff = (await call('/api/admin/staff', { method: 'POST', body: { name: 'Nora', role: 'operations' }, auth: KEY })).json;
  const token = (await call('/api/staff/login', { method: 'POST', body: { pin: staff.pin } })).json.token;
  for (const auth of [undefined, token, 'wrong-key-0123456789abcdef']) assert.equal((await deliver(today, { auth })).status, 401, String(auth));
  assert.equal((await call(`/api/admin/archive/${id}/delivered`, { auth: KEY })).status, 405);
  assert.equal((await call(`/api/admin/archive/${crypto.randomUUID()}/delivered`, { method: 'POST', body: { date: today }, auth: KEY })).status, 404);
  await settle();
});

test('no purge and no erase request removes or blanks an archived order before its end; its own daily purge deletes it after', async () => {
  const id = ids.card, before = { ...archived(id) };
  const same = (why: string) => assert.deepEqual({ ...archived(id) }, before, why);
  // the owner erases the parcel's address: the archive keeps its copy
  assert.equal((await call(`/api/admin/shipments/${id}/erase`, { method: 'POST', body: {}, auth: KEY })).status, 200);
  assert.equal(one('SELECT name FROM shipments WHERE id = ?', id).name, null);
  same('shipment erased');
  // the shopper asks to erase their data: the request is kept for the owner, the reply says what the law keeps
  const asked = await call('/api/contact', { method: 'POST', body: { topic: 'data_delete', email: 'camille@example.test', name: 'Camille', ref: number(id), message: '', lang: 'de', ms: 9000 }, headers: { 'cf-connecting-ip': '198.51.100.4' } });
  assert.equal(asked.status, 200, JSON.stringify(asked.json));
  assert.equal(asked.json.archive, true, 'the reply says that an order of 120 € or more is kept');
  const other = await call('/api/contact', { method: 'POST', body: { topic: 'data_access', email: 'camille@example.test', lang: 'de', ms: 9000 }, headers: { 'cf-connecting-ip': '198.51.100.5' } });
  assert.equal(other.json.archive, undefined, 'only an erase request is told');
  same('erase request');
  // the owner deletes the lead in the CRM
  const lead = (await call('/api/admin/crm/leads', { auth: KEY })).json.leads.find((l: { email: string }) => l.email === 'camille@example.test');
  assert.ok(lead);
  assert.equal((await call(`/api/admin/crm/leads/${lead.id}`, { method: 'DELETE', auth: KEY })).status, 200);
  same('lead deleted');
  // the parcel after 400 days, the workshop order after 30 days, the payment sweep
  const old = new Date(Date.now() - 500 * 864e5).toISOString();
  DB.raw.prepare('UPDATE shipments SET created_at = ?, handed_at = ? WHERE id = ?').run(old, old, id);
  DB.raw.prepare('UPDATE workshop_orders SET created_at = ? WHERE id = ?').run(old, id);
  DB.raw.prepare('UPDATE payments SET created_at = ? WHERE id = ?').run(old, id);
  await deliveryPurge(DB as never, 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM shipments WHERE id = ?', id), 0, 'the parcel is gone after 400 days');
  same('delivery purge');
  const staff = (await call('/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' }, auth: KEY })).json;
  const random = Math.random;
  Math.random = () => 0; // the workshop's purge runs on 5 % of requests: this one
  try { assert.equal((await call('/api/staff/login', { method: 'POST', body: { pin: staff.pin } })).status, 200); await settle(); } finally { Math.random = random; }
  assert.equal(count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', id), 0, 'the workshop order is gone after 30 days');
  same('workshop purge');
  await call('/api/admin/payments', { auth: KEY });
  await settle();
  same('payment sweep');
  // the daily run: the archive's own purge deletes only what has reached its end
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET keep_until = ? WHERE id = ?`).run(new Date(Date.now() - 1000).toISOString(), id);
  const left = count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE}`);
  await worker.scheduled({ cron: '0 4 * * *' }, env, ctx);
  await settle();
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE id = ?`, id), 0, 'deleted once its end has passed');
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE}`), left - 1, 'the others stay');
  assert.equal(await A.archivePurge(DB as never), 0);
});
const number = (id: string) => one('SELECT number FROM payments WHERE id = ?', id).number as string;

test('the owner finds an archived order by number or e-mail and opens its copy; a staff code or the public never', async () => {
  const id = ids.request, n = archived(id).number;
  // a search travels in the body, so a buyer's e-mail never sits in an address (addresses end up in logs)
  const find = async (q: string) => (await call('/api/admin/archive', { method: 'POST', body: { q }, auth: KEY })).json.orders as { id: string; number: string; email: string; keepUntil: string; means: string; totalMinor: number }[];
  const byNumber = await find(n);
  assert.deepEqual(byNumber.map(o => o.id), [id]);
  assert.equal(byNumber[0].means, 'transfer');
  assert.equal(byNumber[0].keepUntil, archived(id).keep_until);
  assert.equal(byNumber[0].totalMinor, archived(id).total_minor);
  assert.deepEqual((await find('INES.DEMANDE@example.TEST')).map(o => o.id), [id], 'the e-mail, whatever its case');
  assert.deepEqual(await find('personne@example.test'), []);
  const all = (await call('/api/admin/archive', { auth: KEY })).json.orders as { id: string }[];
  assert.ok(all.some(o => o.id === ids.de) && all.some(o => o.id === id));
  assert.ok(!JSON.stringify(all).includes('5 rue du Tissu'), 'the list carries no address: the copy does');
  const inUrl = (await call(`/api/admin/archive?q=${encodeURIComponent('ines.demande@example.test')}`, { auth: KEY })).json.orders as { id: string }[];
  assert.deepEqual(inUrl.map(o => o.id), all.map(o => o.id), 'a search in the address is not read');
  assert.equal((await call(`/api/admin/archive/${id}.pdf`, { method: 'POST', body: {}, auth: KEY })).status, 405);
  const pdf = await call(`/api/admin/archive/${id}.pdf`, { auth: KEY });
  assert.equal(pdf.status, 200);
  assert.match(pdf.type, /^application\/pdf/);
  assert.equal(pdf.headers.get('cache-control'), 'private, no-store');
  assert.ok(pdf.data.startsWith('%PDF-1.') && pdf.data.trimEnd().endsWith('%%EOF'));
  for (const s of [n, '5 rue du Tissu', '69003 Lyon', '0699887766', 'ines', 'L213-1', 'virement']) assert.ok(pdf.data.toLowerCase().includes(s.toLowerCase()), s);
  // never without the owner's sign-in: not the public, not a staff code (any role), not another path
  const staff = (await call('/api/admin/staff', { method: 'POST', body: { name: 'Sara', role: 'operations' }, auth: KEY })).json;
  const token = (await call('/api/staff/login', { method: 'POST', body: { pin: staff.pin } })).json.token;
  for (const auth of [undefined, token, 'wrong-key-0123456789abcdef']) {
    assert.equal((await call('/api/admin/archive', { auth })).status, 401, String(auth));
    assert.equal((await call('/api/admin/archive', { method: 'POST', body: { q: n }, auth })).status, 401);
    assert.equal((await call(`/api/admin/archive/${id}.pdf`, { auth })).status, 401);
  }
  assert.equal((await call('/api/archive')).status, 404);
  assert.equal((await call(`/api/admin/archive/${crypto.randomUUID()}.pdf`, { auth: KEY })).status, 404);
});

// the built pages as Cloudflare serves them (a folder's index.html)
const PAGES = { fetch: async (r: Request | string | URL) => {
  const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname, f = `dist${p}${p.endsWith('/') ? 'index.html' : ''}`;
  return existsSync(f) ? new Response(readFileSync(f), { headers: { 'content-type': 'text/html; charset=utf-8' } }) : new Response('not found', { status: 404 });
} };
const ask = (b: Record<string, unknown>, ip = '203.0.113.9') => call('/api/checkout/request', { method: 'POST', body: b, env: closed, headers: { 'cf-connecting-ip': ip } });
const paidOutside = (id: string, means = 'cash') => call(`/api/admin/payments/${id}/paid`, { method: 'POST', body: { means }, auth: KEY, env: closed });

test('an order the archive keeps records the exact terms its shopper was shown: the live legal page with that day’s settings', async () => {
  const conf = (await call('/api/delivery/config')).json as { settings: { free: Record<string, unknown> } };
  const shopBefore = (one('SELECT json FROM shop_settings WHERE id = 1')?.json as string | undefined) ?? null;
  try {
    // after the deploy, the owner lowers the longest cut to 20 m (shop settings) and raises free delivery to 95 € (Delivery)
    DB.raw.prepare('INSERT INTO shop_settings (id, json, updated) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated = excluded.updated')
      .run(JSON.stringify({ ...(shopBefore ? JSON.parse(shopBefore) : {}), maxMetres: 20 }), new Date().toISOString());
    forgetShop();
    const set = await call('/api/admin/delivery/settings', { method: 'POST', body: { settings: { ...conf.settings, free: { ...conf.settings.free, thresholdMinor: 9500 } } }, auth: KEY });
    assert.equal(set.status, 200, JSON.stringify(set.json));
    const b = basket({ email: 'terms@example.test', name: 'Lou Conditions', nameFirst: 'Lou', nameLast: 'Conditions', phone: '0655443322' });
    const r = await ask(b);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const pay = one('SELECT cgv, cgv_hash FROM payments WHERE id = ?', b.key);
    assert.equal(pay.cgv, CGV_VERSION);
    assert.match(pay.cgv_hash, /^[0-9a-f]{64}$/);
    const kept = one(`SELECT * FROM ${A.TERMS_TABLE} WHERE hash = ?`, pay.cgv_hash);
    assert.equal(sha(kept.html), pay.cgv_hash, 'named by the SHA-256 of its text');
    assert.equal(kept.version, CGV_VERSION);
    assert.match(kept.html, /de 1 m à <span data-cgv-max>20<\/span> m par coloris/, 'the longest cut of that day');
    assert.match(kept.html, /<span data-cgv-free>[^<]*dès 95 €/, 'the free delivery of that day');
    // the page the shopper reads shows the same words: the French page the kept text itself (the binding one, which the
    // order records), the others its translation with that day's settings (terms v4, views/legal-i18n.ts)
    const { cgvFor } = await import('../src/views/legal-i18n.ts');
    const day = { shop: { maxMetres: 20 }, delivery: { settings: { ...conf.settings, free: { ...conf.settings.free, thresholdMinor: 9500 } } as never, prices: [] } };
    assert.equal(cgvFor({ lang: 'fr', ...day }), kept.html, 'the kept text is the French text of that day');
    for (const [p, l] of [['/fr/mentions-legales/', 'fr'], ['/en/legal/', 'en'], ['/ar/legal/', 'ar']] as const) {
      const page = await call(p, { env: { ...closed, ASSETS: PAGES } });
      assert.equal(page.status, 200, p);
      assert.ok(page.data.includes(cgvFor({ lang: l, ...day })), `${p}: the page shows the terms of that day, in its language`);
      if (l === 'fr') assert.ok(page.data.includes(kept.html), `${p}: the page shows exactly the kept text`);
      else assert.ok(page.data.includes('class="note legal-binding"') && !page.data.includes('<div lang="fr"'), `${p}: the translation says the French text binds`);
    }
    // a second order with the same settings: the same text, kept once
    const b2 = basket({ email: 'terms2@example.test' });
    assert.equal((await ask(b2)).status, 200);
    assert.equal(one('SELECT cgv_hash FROM payments WHERE id = ?', b2.key).cgv_hash, pay.cgv_hash);
    assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.TERMS_TABLE} WHERE hash = ?`, pay.cgv_hash), 1);
    ids.waiting = b2.key;
    // concluded: the archived copy names the text by its fingerprint, and prints it
    assert.equal((await paidOutside(b.key)).json.result, 'paid');
    assert.equal(archived(b.key).terms_hash, pay.cgv_hash);
    assert.deepEqual(docOf(b.key).terms, { version: CGV_VERSION, hash: pay.cgv_hash });
    assert.ok((await call(`/api/admin/archive/${b.key}.pdf`, { auth: KEY })).data.includes(pay.cgv_hash), 'the PDF prints the fingerprint');
    const listed = (await call('/api/admin/archive', { method: 'POST', body: { q: 'terms@example.test' }, auth: KEY })).json.orders;
    assert.equal(listed[0].terms, true, 'the list says the text is kept');
    // the owner opens the terms the buyer accepted, exactly as kept
    const copy = await call(`/api/admin/archive/${b.key}/terms`, { auth: KEY });
    assert.equal(copy.status, 200);
    assert.match(copy.type, /^text\/html; charset=utf-8/);
    assert.equal(copy.headers.get('cache-control'), 'private, no-store');
    assert.match(copy.headers.get('content-security-policy') || '', /^default-src 'none'; style-src 'unsafe-inline'/);
    assert.ok(copy.data.includes(kept.html) && copy.data.includes(pay.cgv_hash) && copy.data.includes(CGV_VERSION));
    assert.match(copy.data, /correspond à cette empreinte/);
    // a text changed in the database no longer matches its fingerprint: the page says so
    DB.raw.prepare(`UPDATE ${A.TERMS_TABLE} SET html = ? WHERE hash = ?`).run(kept.html.replace('>20<', '>25<'), pay.cgv_hash);
    assert.match((await call(`/api/admin/archive/${b.key}/terms`, { auth: KEY })).data, /ne correspond plus/);
    DB.raw.prepare(`UPDATE ${A.TERMS_TABLE} SET html = ? WHERE hash = ?`).run(kept.html, pay.cgv_hash);
    for (const auth of [undefined, 'wrong-key-0123456789abcdef']) assert.equal((await call(`/api/admin/archive/${b.key}/terms`, { auth })).status, 401);
    assert.equal((await call(`/api/admin/archive/${crypto.randomUUID()}/terms`, { auth: KEY })).status, 404);
    // an order kept before its text was: no text to open, and its copy says which version applies
    assert.equal((await call(`/api/admin/archive/${ids.unsaid}/terms`, { auth: KEY })).status, 200);
    DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET terms_hash = NULL WHERE id = ?`).run(ids.unsaid);
    assert.equal((await call(`/api/admin/archive/${ids.unsaid}/terms`, { auth: KEY })).status, 404);
    DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET terms_hash = ? WHERE id = ?`).run(docOf(ids.unsaid).terms.hash, ids.unsaid);
    ids.terms = b.key;
  } finally {
    if (shopBefore === null) DB.raw.prepare('DELETE FROM shop_settings WHERE id = 1').run();
    else DB.raw.prepare('UPDATE shop_settings SET json = ? WHERE id = 1').run(shopBefore);
    forgetShop();
    await call('/api/admin/delivery/settings', { method: 'POST', body: { settings: conf.settings }, auth: KEY });
  }
});

test('a buyer who writes in another alphabet: the text copy keeps every character, and the PDF says where they are', async () => {
  const b = basket({ email: 'sara.alphabet@example.test', name: 'سارة المنصوري', nameFirst: 'سارة', nameLast: 'المنصوري', address: '١٢ شارع النخيل', address2: 'الطابق ٣', phone: '0612121212' });
  assert.equal((await ask(b, '203.0.113.10')).status, 200);
  assert.equal((await paidOutside(b.key)).json.result, 'paid');
  const id = b.key, n = archived(id).number;
  const txt = await call(`/api/admin/archive/${id}.txt`, { auth: KEY });
  assert.equal(txt.status, 200);
  assert.equal(txt.type, 'text/plain; charset=utf-8');
  assert.equal(txt.headers.get('cache-control'), 'private, no-store');
  assert.equal(txt.headers.get('content-disposition'), `attachment; filename="commande-${n}.txt"`);
  for (const s of ['سارة المنصوري', '١٢ شارع النخيل', 'الطابق ٣', '69003 Lyon', 'sara.alphabet@example.test', '0612121212', n, 'TOTAL TTC', 'espèces', `version du ${CGV_VERSION}`, docOf(id).terms.hash, 'L213-1']) assert.ok(txt.data.includes(s), s);
  for (const l of docOf(id).lines) assert.ok(txt.data.includes(l.name), l.name);
  // UTF-8 with its byte-order mark, so any editor opens it as UTF-8
  const raw = new Uint8Array(await (await worker.fetch(new Request(`${BASE}/api/admin/archive/${id}.txt`, { headers: { authorization: `Bearer ${KEY}` } }), env, ctx)).arrayBuffer());
  assert.deepEqual([...raw.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  // the PDF's standard fonts print another alphabet as « ? »: its copy says that the text copy keeps them
  assert.equal(CA.pdfExact(docOf(id)), false);
  assert.ok((await call(`/api/admin/archive/${id}.pdf`, { auth: KEY })).data.includes('reproduit'), 'the note');
  assert.equal(CA.pdfExact(docOf(ids.request)), true);
  assert.ok(!(await call(`/api/admin/archive/${ids.request}.pdf`, { auth: KEY })).data.includes('reproduit'), 'a copy in the Latin alphabet: no note');
  for (const auth of [undefined, 'wrong-key-0123456789abcdef']) assert.equal((await call(`/api/admin/archive/${id}.txt`, { auth })).status, 401);
  assert.equal((await call(`/api/admin/archive/${crypto.randomUUID()}.txt`, { auth: KEY })).status, 404);
  assert.equal((await call(`/api/admin/archive/${id}.txt`, { method: 'POST', body: {}, auth: KEY })).status, 405);
});

// the payments table as the shop made it before the terms were recorded
const OLD_PAYMENTS = `CREATE TABLE payments (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, month TEXT NOT NULL, seq INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, status TEXT NOT NULL, livemode INTEGER NOT NULL, session_id TEXT UNIQUE, url TEXT, expires_at TEXT, payment_intent TEXT, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'eur', paid_minor INTEGER, paid_at TEXT, finalizer TEXT, refunded_minor INTEGER NOT NULL DEFAULT 0, refunded_at TEXT, disputed INTEGER NOT NULL DEFAULT 0, note TEXT, ip TEXT, lang TEXT, basket TEXT, wo TEXT, price TEXT)`;
test('a payments table made before the archive gets the terms columns, also when two isolates add them at once; a legacy order has no version on its copy', async () => {
  const db = d1();
  await db.exec(OLD_PAYMENTS);
  await S.paymentsSchema(db as never);
  const cols = (x: { raw: DatabaseSync }) => (x.raw.prepare('PRAGMA table_info(payments)').all() as { name: string }[]).map(c => c.name);
  for (const c of ['cgv', 'cgv_hash']) assert.equal(cols(db).filter(x => x === c).length, 1, c);
  // two isolates of the Worker on the same old table, at the same moment: both find the columns missing, both add them;
  // the second one's « duplicate column » is that same column, already there, and neither request fails
  const raw = new DatabaseSync(':memory:'), a = d1(raw), b = d1(raw);
  raw.exec(OLD_PAYMENTS);
  await Promise.all([S.paymentsSchema(a as never), S.paymentsSchema(b as never)]);
  for (const c of ['cgv', 'cgv_hash']) assert.equal(cols(a).filter(x => x === c).length, 1, c);
  // any other failure of the change is still a failure
  const broken = d1(), exec = broken.exec;
  await exec(OLD_PAYMENTS);
  broken.exec = async (q: string) => { if (/^ALTER TABLE/.test(q)) throw new Error('D1_ERROR: disk I/O error'); return exec(q); };
  await assert.rejects(S.paymentsSchema(broken as never), /disk I\/O error/);
  const pdf = CA.archivePdf({ ...docOf(ids.de), terms: { version: null } }, { keepUntil: archived(ids.de).keep_until });
  assert.ok(pdf.includes('(Conditions g\\351n\\351rales de vente : version en ligne \\340 la date de la commande) Tj'), 'no version recorded: the copy says which text applies');
  assert.ok(!pdf.includes('SHA-256'), 'and no fingerprint');
});

const LANGS = ['fr', 'en', 'de', 'it', 'es', 'ar'] as const;
test('the terms of sale and the privacy text say what is archived, for how long, on which basis, and how to get a copy', async () => {
  const L = await import('../src/views/legal-text.ts');
  const cgv = L.cgvHtml({ lang: 'fr' }), priv = L.privacyHtml();
  const clause = /<p id="cgv-archivage">([\s\S]*?)<\/p>/.exec(cgv)?.[1] || '';
  for (const s of ['120 €', 'frais de livraison compris', '10 ans', 'livraison', 'copie', 'L213-1', 'D213-1', 'D213-2', 'support@avenuetissu.com', 'version des présentes conditions']) assert.ok(clause.includes(s), `clause: ${s}`);
  const at = cgv.indexOf('id="cgv-archivage"');
  assert.ok(at > cgv.indexOf('id="cgv-commande"') && at < cgv.indexOf('id="cgv-livraison"'), 'in article 4, where the sale is concluded');
  assert.notEqual(L.CGV_VERSION, '19 décembre 2026', 'the terms changed, so their version did');
  assert.ok(cgv.includes(`Version du ${L.CGV_VERSION}.`));
  const item = /<li><b>Archivage des commandes<\/b>([\s\S]*?)<\/li>/.exec(priv)?.[1] || '';
  for (const s of ['120 €', '10 ans', 'livraison', 'copie', 'L213-1', 'article 6, paragraphe 1, c', 'article 17, paragraphe 3, b', 'support@avenuetissu.com']) assert.ok(item.includes(s), `privacy: ${s}`);
  const order = /<li><b>Demande de commande et commande<\/b>([\s\S]*?)<\/li>/.exec(priv)?.[1] || '';
  assert.match(order, /archiv/, 'the order line says the archived copy stays');
  for (const t of [cgv, priv]) assert.doesNotMatch(t, /à compléter|\bTODO\b/i);
});

test('in all six languages: the legal page says it in the page’s language, and the reply to an erase request says what stays', async () => {
  for (const l of LANGS) {
    const d = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    // terms v4 (22 Dec 2026): the terms themselves are in the page's language, so no separate line repeats the clause
    assert.equal(d['legal.archive'], undefined, `${l}: no separate archive line`);
    for (const s of ['120', '10']) assert.ok(d['acc.reqOkKeep']?.includes(s), `${l} acc.reqOkKeep: ${s}`);
    // the built legal page: the clause of art. 4 in the page's language (the French one binding)
    const dir = `dist/${l}`, page = readdirSync(dir).map(f => `${dir}/${f}/index.html`).filter(f => existsSync(f)).map(f => readFileSync(f, 'utf8')).find(h => h.includes('id="cgv"'))!;
    const clause = /<p id="cgv-archivage">([\s\S]*?)<\/p>/.exec(page)?.[1] || '';
    for (const s of ['120', '10', 'L213-1', 'D213-2', 'support@avenuetissu.com']) assert.ok(clause.includes(s), `${l}: the clause in its language: ${s}`);
    assert.ok(!page.includes('class="legal-archive"'), `${l}: no separate line`);
    assert.doesNotMatch(page, /à compléter/);
  }
  // the shopper's page adds the sentence to the reply of an erase request
  const js = readdirSync('dist/js').map(d => `dist/js/${d}`).find(d => existsSync(`${d}/client/account.js`))!;
  const account = readFileSync(`${js}/client/account.js`, 'utf8');
  assert.match(account, /acc\.reqOkKeep/);
  assert.match(account, /\.archive\b/);
  for (const l of LANGS) assert.match(readFileSync(`${js}/i18n/${l}.js`, 'utf8'), /acc\.reqOkKeep/, l);
});

test('a kept text of the terms stays while an archived order cites it; an unused one goes after its grace, once nothing can still cite it', async () => {
  // an order waits at most REQUEST_DAYS for its payment (a bank payment 15 days), well inside the grace: an order concluded
  // late still finds the text it was opened with; the daily run closes what can no longer be paid
  assert.ok(S.REQUEST_DAYS < A.TERMS_GRACE_DAYS && 15 < A.TERMS_GRACE_DAYS);
  const waiting = ids.waiting;
  assert.equal(one('SELECT status FROM payments WHERE id = ?', waiting).status, 'request');
  DB.raw.prepare('UPDATE payments SET created_at = ? WHERE id = ?').run(new Date(Date.now() - (S.REQUEST_DAYS + 1) * 864e5).toISOString(), waiting);
  await worker.scheduled({ cron: '0 4 * * *' }, env, ctx);
  await settle();
  assert.deepEqual({ ...one('SELECT status, basket FROM payments WHERE id = ?', waiting) }, { status: 'expired', basket: null }, 'past REQUEST_DAYS: closed by the daily run, its address erased');
  assert.equal((await paidOutside(waiting)).status, 409, 'and it can no longer be concluded');
  // texts: one nobody used for longer than the grace, one used within it, and the text of archived orders used long ago
  const put = (hash: string, last: string) => DB.raw.prepare(`INSERT INTO ${A.TERMS_TABLE} (hash, version, html, first_at, last_at) VALUES (?, 'test', '<p>x</p>', ?, ?)`).run(hash, last, last);
  const old = new Date(Date.now() - (A.TERMS_GRACE_DAYS + 1) * 864e5).toISOString(), recent = new Date(Date.now() - (A.TERMS_GRACE_DAYS - 1) * 864e5).toISOString();
  put('a'.repeat(64), old);
  put('b'.repeat(64), recent);
  const cited = archived(ids.request).terms_hash as string;
  DB.raw.prepare(`UPDATE ${A.TERMS_TABLE} SET last_at = ? WHERE hash = ?`).run(old, cited);
  const texts = (h: string) => count(`SELECT COUNT(*) AS n FROM ${A.TERMS_TABLE} WHERE hash = ?`, h);
  await A.archivePurge(DB as never);
  assert.equal(texts('a'.repeat(64)), 0, 'unused, past its grace: gone');
  assert.equal(texts('b'.repeat(64)), 1, 'unused, within its grace: kept');
  assert.equal(texts(cited), 1, 'cited by an archived order: kept, however old');
  // every order citing it reaches its end: the orders go, then their text
  DB.raw.prepare(`UPDATE ${A.ARCHIVE_TABLE} SET keep_until = ? WHERE terms_hash = ?`).run(new Date(Date.now() - 1000).toISOString(), cited);
  assert.ok((await A.archivePurge(DB as never)) >= 1);
  assert.equal(count(`SELECT COUNT(*) AS n FROM ${A.ARCHIVE_TABLE} WHERE terms_hash = ?`, cited), 0);
  assert.equal(texts(cited), 0, 'no archived order cites it any more: gone');
});

test('the archived copy names what the buyer paid with on Stripe\'s page (a bank card, Apple Pay, Google Pay or PayPal), and nothing else of the charge', async () => {
  const undo = openPaymentGate();
  try {
    charges.set('pi_live_gpay', { id: 'ch_live_gpay', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242', wallet: { type: 'google_pay', dynamic_last4: '4242' } } } });
    charges.set('pi_live_paypal', { id: 'ch_live_paypal', payment_method_details: { type: 'paypal', paypal: { payer_email: 'buyer@example.test', payer_name: 'Camille T' } } });
    const g = await cardOrder(live, 'pi_live_gpay'), pp = await cardOrder(live, 'pi_live_paypal');
    const dg = docOf(g.b.key), dp = docOf(pp.b.key);
    assert.deepEqual(dg.payment, { means: 'card', online: true, method: 'google_pay', reference: 'pi_live_gpay', paidMinor: one('SELECT paid_minor FROM payments WHERE id = ?', g.b.key).paid_minor, currency: 'eur' });
    assert.equal(CA.paymentText(dg.payment), 'Payé en ligne par carte bancaire (Google Pay) · réf. pi_live_gpay');
    assert.deepEqual([dp.payment.means, dp.payment.method], ['paypal', 'paypal']);
    assert.equal(CA.paymentText(dp.payment), 'Payé en ligne par PayPal · réf. pi_live_paypal');
    assert.deepEqual([one('SELECT method FROM payments WHERE id = ?', g.b.key).method, one('SELECT method FROM payments WHERE id = ?', pp.b.key).method], ['google_pay', 'paypal']);
    // no card digits, no PayPal account: only the means
    for (const d of [dg, dp]) assert.doesNotMatch(JSON.stringify(d), /4242|buyer@example|Camille T\b/);
    // Stripe not saying it (no answer, or an error): the order is made and archived all the same, as paid online by card
    // (the means Stripe's page offers while PayPal is off), its reference to look it up in Stripe
    const n = await cardOrder(live, 'pi_live_nocharge'), dn = docOf(n.b.key);
    assert.deepEqual([dn.payment.means, dn.payment.method, one('SELECT method FROM payments WHERE id = ?', n.b.key).method], ['card', undefined, null]);
    assert.equal(CA.paymentText(dn.payment), 'Payé en ligne par carte bancaire · réf. pi_live_nocharge');
  } finally { undo(); }
});
