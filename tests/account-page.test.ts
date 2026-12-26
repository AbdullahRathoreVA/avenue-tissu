// « Mon compte » on the live shop (18 Dec 2026): « Suivre ma commande » by order number and checkout e-mail (POST
// /api/track, worker/track.ts), questions and requests about personal data in the owner's CRM with their type, language
// and answer-by day (worker/crm.ts), and a production account page that never runs the demonstration's simulated account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { schema as deliverySchema } from '../src/worker/delivery.ts';
import { trackingUrl, orderNumber } from '../src/worker/track.ts';
import { crm } from '../src/worker/crm-api.ts';
import * as C from '../src/core/crm.ts';
import { FR } from '../src/client/admin-fr.ts';
import { path } from '../src/config/routes.ts';
import { ensureBuilt } from './dist.ts';

const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const BASE = 'http://shop.test', KEY = 'test-owner-key-account-0123456789';
const ctx = { waitUntil: (p: Promise<unknown>) => { void p.catch(() => null); } };

// ---------- the shop's parcels and workshop orders ----------
const PERSONAL = { name: 'Camille Durand', first: 'Camille', last: 'Durand', line1: '12 rue des Lilas', line2: 'Bâtiment B', phone: '+33612345678', postcode: '69003', city: 'Lyon', who: 'Camille D.' };
type Seed = { id: string; number: string; email: string | null; demo?: number; wDemo?: number; status?: string; carrier?: string; tracking?: string | null; handed?: string | null; workshop?: boolean };
async function shop() {
  const DB = d1();
  await deliverySchema(DB);
  const env = { DB, ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
  const at = new Date(Date.now() - 2 * 864e5).toISOString(), shipBy = new Date(Date.now() + 864e5).toISOString();
  const seed = async (o: Seed) => {
    const p = PERSONAL, demo = o.demo ?? 0;
    await DB.prepare(`INSERT INTO shipments (id, number, created_at, service, country, postcode, city, grams, ship_minor, name, line1, line2, phone, bill, carrier, tracking, handed_at, demo, first_name, last_name, email, lang)
      VALUES (?, ?, ?, 'colissimo_home', 'FR', ?, ?, 900, 690, ?, ?, ?, ?, '{}', ?, ?, ?, ?, ?, ?, ?, 'fr')`)
      .bind(o.id, o.number, at, p.postcode, p.city, p.name, p.line1, p.line2, p.phone, o.carrier || 'manual', o.tracking ?? null, o.handed ?? null, demo, p.first, p.last, o.email).run();
    if (o.workshop !== false) await DB.prepare(`INSERT INTO workshop_orders (id, number, created_at, updated_at, status, ship_by, method, country, city, postcode, who, lines, demo, shipped_at)
      VALUES (?, ?, ?, ?, ?, ?, 'home', 'FR', ?, ?, ?, '[]', ?, ?)`)
      .bind(o.id, o.number, at, at, o.status || 'new', shipBy, p.city, p.postcode, p.who, o.wDemo ?? demo, o.handed ?? null).run();
  };
  return { env, seed };
}
let ip = 0;
async function lookup(env: unknown, body: unknown, o: { ip?: string; cross?: boolean; type?: string; method?: string } = {}) {
  const r = await worker.fetch(new Request(`${BASE}/api/track`, {
    method: o.method || 'POST',
    headers: { 'content-type': o.type || 'application/json', origin: o.cross ? 'https://evil.test' : BASE, 'cf-connecting-ip': o.ip || `10.1.0.${++ip}` },
    ...(o.method === 'GET' ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  }), env, ctx);
  const text = await r.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, text, json, headers: r.headers };
}
const RIGHT = { number: 'CMD-2612-0001', email: 'Camille.Durand@Example.fr' };

test('an order answers only to the e-mail of its checkout, spaces and capitals ignored', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'o1', ...RIGHT, status: 'cutting' });
  const ok = await lookup(env, { number: ' cmd-2612-0001 ', email: '  CAMILLE.DURAND@example.FR ' });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.order.number, 'CMD-2612-0001');
  assert.equal(ok.json.order.status, 'cutting');
  const other = await lookup(env, { number: RIGHT.number, email: 'camille.durand@example.com' });
  assert.equal(other.status, 404);
  assert.equal(other.json.order, undefined);
});

test('a wrong number and a wrong e-mail get exactly the same answer', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'o1', ...RIGHT });
  const wrongNumber = await lookup(env, { number: 'CMD-2612-0002', email: RIGHT.email });
  const wrongEmail = await lookup(env, { number: RIGHT.number, email: 'someone.else@example.fr' });
  const neither = await lookup(env, { number: 'CMD-2612-0003', email: 'someone.else@example.fr' });
  for (const r of [wrongEmail, neither]) {
    assert.equal(r.status, wrongNumber.status);
    assert.equal(r.text, wrongNumber.text);
    assert.equal(r.headers.get('content-type'), wrongNumber.headers.get('content-type'));
  }
  assert.equal(wrongNumber.status, 404);
  assert.deepEqual(wrongNumber.json, { error: 'not_found' });
});

test('the answer is the order’s progress only: never the address, the name, the phone or the e-mail', async () => {
  const { env, seed } = await shop();
  const handed = new Date(Date.now() - 864e5).toISOString();
  await seed({ id: 'o1', ...RIGHT, status: 'shipped', carrier: 'colissimo', tracking: '6A12345678901', handed });
  const r = await lookup(env, { number: RIGHT.number, email: RIGHT.email });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.json), ['order']);
  assert.deepEqual(Object.keys(r.json.order).sort(), ['carrier', 'created', 'number', 'shipBy', 'shipped', 'status', 'tracking', 'trackingUrl']);
  assert.equal(r.json.order.status, 'shipped');
  assert.equal(r.json.order.shipped, handed);
  assert.equal(r.json.order.tracking, '6A12345678901');
  assert.equal(r.json.order.trackingUrl, 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901');
  const text = r.text.toLowerCase();
  for (const v of [...Object.values(PERSONAL), RIGHT.email, 'example.fr', '0612345678']) assert.ok(!text.includes(v.toLowerCase()), `the answer shows ${v}`);
  // a parcel handed over while the workshop still said « ready » reads shipped; the link is encoded and La Poste's only
  assert.equal(trackingUrl('colissimo', 'AB 12/3?x'), 'https://www.laposte.fr/outils/suivre-vos-envois?code=AB%2012%2F3%3Fx');
  assert.equal(trackingUrl('manual', '6A12345678901'), null);
  assert.equal(trackingUrl('colissimo', null), null);
  assert.equal(orderNumber(' cmd 2612-0001 '), 'CMD2612-0001');
});

test('an order older than the workshop’s 30 days still answers from its parcel, a handed-over parcel reads shipped', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'o1', ...RIGHT, workshop: false, carrier: 'colissimo', tracking: '6A00000000001', handed: new Date().toISOString() });
  await seed({ id: 'o2', number: 'CMD-2612-0004', email: RIGHT.email, status: 'ready', carrier: 'colissimo', tracking: '6A00000000002', handed: new Date().toISOString() });
  for (const number of [RIGHT.number, 'CMD-2612-0004']) {
    const r = await lookup(env, { number, email: RIGHT.email });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.order.status, 'shipped');
    assert.ok(r.json.order.trackingUrl.endsWith(r.json.order.tracking));
  }
});

test('demonstration and test orders are never shown', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'd1', number: 'CMD-2612-0005', email: RIGHT.email, demo: 1 });
  await seed({ id: 'd2', number: 'TEST-101500', email: RIGHT.email, demo: 1 });
  await seed({ id: 'd3', number: 'TEST-101501', email: RIGHT.email, demo: 0 });
  await seed({ id: 'd4', number: 'CMD-2612-0006', email: RIGHT.email, demo: 0, wDemo: 1 });
  const none = (await lookup(env, { number: 'CMD-2612-0099', email: RIGHT.email })).text;
  for (const number of ['CMD-2612-0005', 'TEST-101500', 'TEST-101501', 'CMD-2612-0006']) {
    const r = await lookup(env, { number, email: RIGHT.email });
    assert.equal(r.status, 404, number);
    assert.equal(r.text, none, number);
  }
});

test('ten lookups an hour per connection, then 429 with retry-after; other connections still answered', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'o1', ...RIGHT });
  for (let i = 0; i < 10; i++) assert.equal((await lookup(env, { number: `CMD-2612-${1000 + i}`, email: RIGHT.email }, { ip: '203.0.113.9' })).status, 404);
  const slow = await lookup(env, RIGHT, { ip: '203.0.113.9' });
  assert.equal(slow.status, 429);
  assert.equal(slow.json.error, 'slow_down');
  const retry = Number(slow.headers.get('retry-after'));
  assert.ok(retry >= 1 && retry <= 3600, String(retry));
  assert.equal(slow.json.retry, retry);
  assert.equal(slow.json.order, undefined, 'a refused lookup shows nothing, even with the right keys');
  assert.equal((await lookup(env, RIGHT, { ip: '203.0.113.10' })).status, 200);
});

test('order tracking takes same-origin JSON posts only', async () => {
  const { env, seed } = await shop();
  await seed({ id: 'o1', ...RIGHT });
  assert.equal((await lookup(env, RIGHT, { cross: true })).status, 403);
  assert.equal((await lookup(env, 'number=CMD-2612-0001&email=camille.durand%40example.fr', { type: 'application/x-www-form-urlencoded' })).status, 403);
  assert.equal((await lookup(env, RIGHT, { type: 'text/plain' })).status, 403);
  assert.equal((await lookup(env, null, { method: 'GET' })).status, 405);
  assert.equal((await lookup(env, { number: '', email: RIGHT.email })).status, 400);
  assert.equal((await lookup(env, '{not json')).status, 400);
});

// ---------- questions and data requests in the CRM ----------
const crmEnv = () => ({ DB: d1(), ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response('{}') } });
let cip = 0;
async function call(e: ReturnType<typeof crmEnv>, p: string, o: { method?: string; body?: unknown; owner?: boolean } = {}) {
  const r = new Request(BASE + p, {
    method: o.method || (o.body !== undefined ? 'POST' : 'GET'),
    headers: { origin: BASE, 'content-type': 'application/json', 'cf-connecting-ip': `10.2.0.${++cip}`, ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}) },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
  });
  const res = await crm(r, e, new URL(r.url));
  return { status: res.status, json: await res.json().catch(() => ({})) as Record<string, any> };
}

test('the answer-by day of a data request: 30 days, or the calendar month when that ends first', () => {
  assert.equal(C.requestDue('2026-12-18T10:00:00.000Z'), '2027-01-17');
  assert.equal(C.requestDue('2027-01-31T23:59:00.000Z'), '2027-02-28');
  assert.equal(C.requestDue('2028-01-30T08:00:00.000Z'), '2028-02-29');
  assert.equal(C.requestDue('2026-03-31T08:00:00.000Z'), '2026-04-30');
  assert.equal(C.requestDue('2026-02-01T08:00:00.000Z'), '2026-03-01');
  for (let d = Date.parse('2026-01-01T12:00:00Z'); d < Date.parse('2027-01-01T12:00:00Z'); d += 864e5) {
    const at = new Date(d).toISOString(), due = Date.parse(`${C.requestDue(at)}T12:00:00Z`);
    assert.ok(due > d && due - d <= 30 * 864e5, at);
  }
});

test('a data request carries its type, its language and its 30-day deadline to the owner', async () => {
  const e = crmEnv(), today = new Date().toISOString();
  const sent = await call(e, '/api/contact', { body: { topic: 'data_delete', email: 'ines@example.es', name: 'Inés', ref: 'cmd-2612-0001', message: '', lang: 'es', ms: 9000 } });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  assert.equal(sent.json.due, C.requestDue(today));
  const lead = (await call(e, '/api/admin/crm/leads', { owner: true })).json.leads.find((l: { email: string }) => l.email === 'ines@example.es');
  assert.deepEqual(lead.request, { type: 'data_delete', due: C.requestDue(today) });
  const d = (await call(e, `/api/admin/crm/leads/${lead.id}`, { owner: true })).json;
  assert.equal(d.requests.length, 1);
  assert.deepEqual({ ...d.requests[0], id: 0, at: '' }, { id: 0, at: '', type: 'data_delete', lang: 'es', due: C.requestDue(today), ref: 'CMD-2612-0001', done: '' });
  assert.ok(d.history.some((h: { kind: string; text: string }) => h.kind === 'message' && h.text.startsWith('data_delete\n')));
  // every type of the page is kept as such, in the shopper's language
  for (const [topic, lang] of [['data_access', 'de'], ['data_export', 'ar']] as const) {
    const r = await call(e, '/api/contact', { body: { topic, email: `${topic}@example.de`, lang, ms: 9000 } });
    assert.equal(r.status, 200);
    assert.equal(r.json.due, C.requestDue(today));
  }
  const all = (await call(e, '/api/admin/crm/leads', { owner: true })).json.leads as { email: string; lang: string; request: { type: string } }[];
  assert.equal(all.find(l => l.email === 'data_export@example.de')!.request.type, 'data_export');
  assert.equal(all.find(l => l.email === 'data_access@example.de')!.lang, 'de');
  // answered: the request leaves the list's « to answer » and the history says so
  const done = await call(e, `/api/admin/crm/requests/${d.requests[0].id}`, { method: 'PATCH', body: { done: true }, owner: true });
  assert.equal(done.status, 200);
  assert.ok(done.json.done);
  const after = (await call(e, '/api/admin/crm/leads', { owner: true })).json.leads.find((l: { id: string }) => l.id === lead.id);
  assert.equal(after.request, null);
  const h = (await call(e, `/api/admin/crm/leads/${lead.id}`, { owner: true })).json.history as { kind: string; text: string }[];
  assert.ok(h.some(x => x.kind === 'request' && x.text === 'done:data_delete'));
  // only the owner marks it
  assert.equal((await call(e, `/api/admin/crm/requests/${d.requests[0].id}`, { method: 'PATCH', body: { done: false } })).status, 401);
});

test('a data request needs an e-mail and no message; a question about an order needs a message and has no deadline', async () => {
  const e = crmEnv();
  assert.deepEqual((await call(e, '/api/contact', { body: { topic: 'data_access', phone: '06 12 34 56 78', lang: 'fr', ms: 9000 } })).json, { error: 'contact' });
  assert.deepEqual((await call(e, '/api/contact', { body: { topic: 'order', email: 'lea@example.fr', lang: 'fr', ms: 9000 } })).json, { error: 'message' });
  const q = await call(e, '/api/contact', { body: { topic: 'order', email: 'lea@example.fr', message: 'Mon colis arrive quand ?', ref: 'CMD-2612-0001', lang: 'it', ms: 9000 } });
  assert.deepEqual(q.json, { ok: true });
  const lead = (await call(e, '/api/admin/crm/leads', { owner: true })).json.leads[0];
  assert.equal(lead.request, null, 'a question has no deadline in the list');
  const d = (await call(e, `/api/admin/crm/leads/${lead.id}`, { owner: true })).json;
  assert.deepEqual({ type: d.requests[0].type, lang: d.requests[0].lang, due: d.requests[0].due, ref: d.requests[0].ref }, { type: 'order', lang: 'it', due: '', ref: 'CMD-2612-0001' });
});

test('the back office names the new requests in French too', () => {
  for (const s of [...Object.values(C.REQUEST_LABEL), 'Answer by', 'Answer today', 'Answer overdue', 'Data requests', 'Requests', 'To answer', 'Answered', 'Mark as answered', 'Open it again',
    'Request marked as answered', 'Request opened again', 'data request to answer by its deadline', 'data requests to answer by their deadline',
    'From the « My account » page of the shop. A request about personal data is answered by e-mail by its deadline (30 days at most).']) assert.ok(FR[s] && FR[s] !== s, s);
});

// ---------- the account page as built ----------
const OUT = `.real-test/acct-${process.pid}`;
test.after(() => rmSync(OUT, { recursive: true, force: true }));
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const jsDir = (out: string) => join(out, 'js', readdirSync(join(out, 'js')).find(d => existsSync(join(out, 'js', d, 'client', 'pages.js')))!);
const BACKEND_ACCOUNT = /\b(?:ordersFor|customerFor|setMarketing|exportData|requestDeletion|signup)\b/;

test('the live account page runs no simulated account; the demonstration keeps its sandbox', () => {
  rmSync(OUT, { recursive: true, force: true });
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none', '--mode=production'], { stdio: 'pipe' });
  for (const l of LANGS) {
    const html = readFileSync(join(OUT, path(l, 'account'), 'index.html'), 'utf8');
    assert.match(html, /data-app="account" data-site="production"/, l);
    if (l === 'ar') assert.match(html, /<html[^>]*dir="rtl"/);
  }
  const js = jsDir(OUT), account = readFileSync(join(js, 'client', 'account.js'), 'utf8'), pages = readFileSync(join(js, 'client', 'pages.js'), 'utf8');
  assert.doesNotMatch(account, /(?:import\s*\(|from)\s*['"][^'"]*backend/, 'client/account.js loads the simulated server');
  assert.doesNotMatch(account, BACKEND_ACCOUNT);
  assert.match(account, /'\/api\/track'/);
  assert.match(account, /'\/api\/contact'/);
  // the production page leaves before the demonstration's account code
  const body = pages.slice(pages.indexOf('async function accountPage'));
  const guard = body.indexOf("getAttribute('data-site') === 'production'"), sandbox = body.search(BACKEND_ACCOUNT);
  assert.ok(guard > 0 && sandbox > guard, 'the production check comes first');
  // every new word of the page exists in all six languages
  for (const l of LANGS) {
    const dict = readFileSync(join(js, 'i18n', `${l}.js`), 'utf8');
    for (const k of ['acc.track', 'acc.trackNone', 'acc.st.delivered', 'acc.rt.data_delete', 'acc.reqOkData', 'acc.reach']) assert.ok(dict.includes(`'${k}'`) || dict.includes(`"${k}"`), `${l} ${k}`);
    assert.ok(!dict.includes('"acc.demo"') && !dict.includes("'acc.demo'"), `${l}: the demonstration's account line is left out of the live build`);
  }
  // the demonstration build keeps its sandbox account
  ensureBuilt();
  const demo = readFileSync(join('dist', path('fr', 'account'), 'index.html'), 'utf8');
  assert.match(demo, /data-app="account" data-site="demo"/);
  assert.match(readFileSync(join(jsDir('dist'), 'client', 'pages.js'), 'utf8'), /ordersFor/);
});
