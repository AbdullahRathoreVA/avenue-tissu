// THE VISITOR ALERTS (Abdullah, 28 Dec 2026: « if a user opens our website and looks at our product for more than 30 seconds
// than we get a notification on our phone from admin page or when we reach a thousand views on our website than 10000 than
// 100000 than more and then more »). Through the same team notifications as orders and chats (a device already switched on
// needs nothing new), on the owner's devices only, from consented visits only, one alert per visit and fabric, at most
// LOOKS_PER_HOUR, never a city or anything about the person, and each milestone exactly once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { b64u } from '../src/worker/push.ts';
import { isMilestone, visits } from '../src/worker/visits.ts';
import { LOOKS_PER_HOUR, countryName, lookEvent, milestoneEvent } from '../src/worker/team-push.ts';
import { forgetLive } from '../src/worker/live-catalogue.ts';
import { LABELLED_EVENTS, LOOK_MS, SHOP_EVENTS } from '../src/core/tracking.ts';
import { KINDS } from '../src/worker/visits.ts';
import { nextMilestone } from '../src/client/admin-live.ts';

const KEY = 'test-owner-key-visitor-alerts-0123456789';
const vpair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const PUB = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vpair.publicKey) as ArrayBuffer)), PRIV = (await crypto.subtle.exportKey('jwk', vpair.privateKey)).d!;
const variant = (n: number) => ({ id: `at-000001-0${n}`, sku: `AT-000001-0${n}`, colour: 'rose', colourName: { fr: `Rose ${n}`, en: `Pink ${n}` }, stock: 'in', media: [] });
const CATALOG = { realVersion: 1, products: [{ id: 'at-000001', ref: 'AT-000001', real: true, name: { fr: 'Velours lisse', en: 'Smooth velvet' }, variants: [variant(1), variant(2)] }], paths: {}, fabricSeg: {} };
const env = () => ({ DB: d1(), ADMIN_TOKEN: KEY, SITE_MODE: 'live', VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV,
  ASSETS: { fetch: async (r: Request) => new URL(r.url).pathname === '/data/catalog.json' ? new Response(JSON.stringify(CATALOG)) : new Response('Not found', { status: 404 }) } }) as any;
const pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
let ip = 0;
/** One beacon from the shop's own page, as client/beacon.ts sends it, from France. */
async function beacon(e: any, b: Record<string, unknown>) {
  const r = new Request('https://shop.test/api/analytics/visit', { method: 'POST', body: JSON.stringify({ consent: 'analytics', path: '/fr/tissu/velours-lisse/', device: 'phone', channel: 'direct', ...b }),
    headers: { 'content-type': 'application/json', origin: 'https://shop.test', 'cf-connecting-ip': `10.9.${Math.floor(++ip / 200)}.${ip % 200}` } });
  Object.defineProperty(r, 'cf', { value: { country: 'FR', city: 'Lyon' } });
  const res = await visits(r, e, new URL(r.url), ctx);
  await Promise.all(pending.splice(0));
  return res.status;
}
const rows = async (e: any, q: string) => (await e.DB.prepare(q).bind().all()).results as any[];
const sent = async (e: any, prefix: string) => (await rows(e, `SELECT event FROM team_push_sent WHERE event LIKE '${prefix}%' ORDER BY event`).catch(() => [])).map(r => r.event);
const age = (e: any, sid: string, s: number) => e.DB.prepare("UPDATE visit_events SET at = ? WHERE sid = ? AND kind = 'view_item'").bind(new Date(Date.now() - s * 1000).toISOString(), sid).run();

test('milestones are 1,000 and every ten times more; the alerts say only the fabric, its colour and the country, to the owner', () => {
  assert.deepEqual([999, 1000, 1001, 2000, 5000, 10_000, 100_000, 1_000_000, 10_000_000].map(isMilestone), [false, true, false, false, false, true, true, true, true]);
  assert.deepEqual([0, 999, 1000, 9999, 10_000, 123_456].map(nextMilestone), [1000, 1000, 10_000, 10_000, 100_000, 1_000_000]);
  assert.equal(LOOK_MS, 30_000);
  const m = milestoneEvent('page_views', 10_000), v = milestoneEvent('visits', 1000);
  assert.equal(m.owner.body, '🎉 10,000 page views measured on the website');
  assert.equal(v.owner.body, '🎉 1,000 visits measured on the website');
  assert.equal(m.key, 'milestone:page_views:10000');
  const l = lookEvent({ sid: 'abc123def456ghi789', productId: 'at-000001', name: 'Velours lisse', colour: 'Rose 2', country: 'FR' });
  assert.equal(l.owner.body, 'Someone has been looking at Velours lisse, Rose 2 for 30 seconds · France');
  assert.equal(l.key, 'look:abc123def456ghi789:at-000001');
  assert.ok(!l.owner.body.includes('abc123') && !l.owner.tag.includes('ghi789'), 'never the visit number on the lock screen');
  for (const n of [m, v, l]) { assert.equal(n.staff, null, 'the owner’s devices only'); assert.equal(n.owner.url, '/admin/#/analytics'); }
  assert.equal(lookEvent({ sid: 's', productId: 'p', name: 'A <b>B</b>' }).owner.body, 'Someone has been looking at A bB/b for 30 seconds', 'no markup, no country when unknown');
  assert.equal(countryName('DE'), 'Germany');
  assert.equal(countryName('x'), '');
});

test('each total starts from the visits already kept, never alerts for the past, and alerts once when it reaches a milestone', async () => {
  const e = env();
  // 1,005 consented page views in 1,005 visits kept before this release
  await e.DB.exec('CREATE TABLE IF NOT EXISTS visit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL, label TEXT, country TEXT, city TEXT, device TEXT, channel TEXT)');
  await e.DB.prepare("WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 1005) INSERT INTO visit_events (sid, at, kind, path) SELECT 'old-visit-' || i, '2026-12-20T10:00:00.000Z', 'page_view', '/fr/' FROM c").bind().run();
  assert.equal(await beacon(e, { kind: 'page_view', sid: 'new-visit-000001', first: true }), 204);
  assert.deepEqual(Object.fromEntries((await rows(e, 'SELECT name, n FROM site_counts')).map(r => [r.name, r.n])), { page_views: 1006, visits: 1006 });
  assert.deepEqual(await sent(e, 'milestone:'), [], 'a milestone passed before the release is not announced');
  // 9,998 page views: the next two beacons reach 10,000 once, the one after passes it quietly
  await e.DB.prepare("UPDATE site_counts SET n = 9998 WHERE name = 'page_views'").bind().run();
  for (const sid of ['new-visit-000001', 'new-visit-000001', 'new-visit-000001']) await beacon(e, { kind: 'page_view', sid });
  assert.deepEqual(await sent(e, 'milestone:'), ['milestone:page_views:10000']);
  assert.equal((await rows(e, "SELECT n FROM site_counts WHERE name = 'page_views'"))[0].n, 10_001);
  // visits count a new visit (first) only; a step that is not a page view leaves the page views alone
  await e.DB.prepare("UPDATE site_counts SET n = 9999 WHERE name = 'visits'").bind().run();
  await beacon(e, { kind: 'view_item_list', sid: 'new-visit-000002', first: true, label: 'all' });
  assert.deepEqual(await sent(e, 'milestone:'), ['milestone:page_views:10000', 'milestone:visits:10000']);
  assert.equal((await rows(e, "SELECT n FROM site_counts WHERE name = 'page_views'"))[0].n, 10_001);
  // without consent nothing counts
  const before = await rows(e, 'SELECT name, n FROM site_counts ORDER BY name');
  const r = new Request('https://shop.test/api/analytics/visit', { method: 'POST', body: JSON.stringify({ kind: 'page_view', path: '/fr/', sid: 'new-visit-000003', first: true }), headers: { origin: 'https://shop.test' } });
  assert.equal((await visits(r, e, new URL(r.url), ctx)).status, 204);
  assert.deepEqual(await rows(e, 'SELECT name, n FROM site_counts ORDER BY name'), before);
  // the owner's live panel shows the totals
  const live = new Request('https://shop.test/api/admin/live', { headers: { authorization: `Bearer ${KEY}` } });
  const j = await (await visits(live, e, new URL(live.url), ctx)).json() as any;
  assert.deepEqual(j.visitors.totals, { visits: 10_000, pageViews: 10_001 });
});

test('a look alert needs this visit to have opened a real fabric of the shop 30 seconds before, once per visit and fabric, at most 6 an hour', async () => {
  forgetLive();
  const e = env(), x = 'p=at-000001;c=at-000001-02';
  // a visit opens the fabric, and a too-early « 30 seconds » step is ignored
  await beacon(e, { kind: 'view_item', sid: 'visit-look-000001', first: true, label: 'Velours lisse', x });
  await beacon(e, { kind: 'view_item_30s', sid: 'visit-look-000001', label: 'Velours lisse', x });
  assert.deepEqual(await sent(e, 'look:'), [], 'opened just now');
  await age(e, 'visit-look-000001', 31);
  await beacon(e, { kind: 'view_item_30s', sid: 'visit-look-000001', label: 'Velours lisse', x });
  await beacon(e, { kind: 'view_item_30s', sid: 'visit-look-000001', label: 'Velours lisse', x });
  assert.deepEqual(await sent(e, 'look:'), ['look:visit-look-000001:at-000001'], 'one alert per visit and fabric');
  // a « 30 seconds » step with no opening, or for a fabric the shop does not sell, rings nothing
  await beacon(e, { kind: 'view_item_30s', sid: 'visit-look-000002', label: 'Velours lisse', x });
  await beacon(e, { kind: 'view_item', sid: 'visit-look-000003', label: 'Faux', x: 'p=at-999999;c=at-999999-01' });
  await age(e, 'visit-look-000003', 60);
  await beacon(e, { kind: 'view_item_30s', sid: 'visit-look-000003', label: 'Faux', x: 'p=at-999999;c=at-999999-01' });
  assert.deepEqual(await sent(e, 'look:'), ['look:visit-look-000001:at-000001']);
  // past LOOKS_PER_HOUR in an hour the phone stays quiet (the live panel still shows them)
  for (let i = 10; i < 20; i++) {
    const sid = `visit-look-0000${i}`;
    await beacon(e, { kind: 'view_item', sid, first: true, label: 'Velours lisse', x });
    await age(e, sid, 45);
    await beacon(e, { kind: 'view_item_30s', sid, label: 'Velours lisse', x });
  }
  assert.equal((await sent(e, 'look:')).length, LOOKS_PER_HOUR);
  assert.equal(LOOKS_PER_HOUR, 6);
  // every step is kept for the visit's journey, with its name for the owner
  assert.ok((await rows(e, "SELECT COUNT(*) n FROM visit_events WHERE kind = 'view_item_30s' AND label = 'Velours lisse'"))[0].n >= 10);
});

test('the shop sends the step after 30 seconds in view, with consent only, and the back office names and explains it', () => {
  assert.ok((SHOP_EVENTS as readonly string[]).includes('view_item_30s') && LABELLED_EVENTS.includes('view_item_30s') && (KINDS as readonly string[]).includes('view_item_30s'));
  const pdp = readFileSync('src/client/pdp.ts', 'utf8');
  assert.match(pdp, /function lookTimer\(done: \(\) => void\)[\s\S]{0,400}visibilitychange[\s\S]{0,400}LOOK_MS|let left = LOOK_MS[\s\S]{0,500}visibilitychange/);
  assert.equal((pdp.match(/lookTimer\(\(\) => track\('view_item_30s', \{\}, p\.name, \{ p: p\.id, c: variant\(\)\.id \}\)\)/g) || []).length, 2, 'both product layouts');
  assert.match(readFileSync('src/worker/index.ts', 'utf8'), /visits\(req, env, url, ctx\)/);
  assert.match(readFileSync('src/client/admin-visitors.ts', 'utf8'), /view_item_30s: 'Looked at a fabric for 30 seconds'/);
  const fr = readFileSync('src/client/admin-fr.ts', 'utf8');
  for (const k of ['Looked at a fabric for 30 seconds', 'next alert at', 'page views since the start']) assert.ok(fr.includes(`"${k}":`), k);
  assert.match(readFileSync('src/client/admin-push.ts', 'utf8'), /keeps one fabric in view for 30 seconds \(at most 6 an hour\)/);
  assert.match(readFileSync('src/core/help.ts', 'utf8'), /id: 'owner-alerts'/);
});
