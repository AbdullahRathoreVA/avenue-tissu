// Staff on their phones: a 30-day sign-in on the staff app, Web Push without a payload (VAPID ES256 signed with
// WebCrypto), subscriptions kept per staff member and dropped when the person is removed or gets a new code, alerts
// that never wake the person who made the change, and a summary that never holds a customer's name or address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import { workshop, alertText, PHONE_SESSION_DAYS } from '../src/worker/workshop.ts';
import { vapidJwt, sendPush, pushEndpoint, b64u, unb64u } from '../src/worker/push.ts';

const KEY = 'test-owner-key-push-0123456789';
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const PUB = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), PRIV = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!;
const catalogue = { products: [{ id: 'fraises', status: 'published', material: 'viscose', unit: 'm', widthCm: 110, direction: 'none', name: { fr: 'Fraises', en: 'Strawberries' }, variants: [{ id: 'fraises-bleu', colour: 'bleu', hex: '#3355aa' }, { id: 'fraises-rose', colour: 'rose', hex: '#ee99aa' }] }] };
const env = (vapid = true) => ({ DB: d1(), ADMIN_TOKEN: KEY, SITE_MODE: 'demo', ...(vapid ? { VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV } : {}), ASSETS: { fetch: async () => new Response(JSON.stringify(catalogue)) } }) as any;
let waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const settle = async () => { const w = waits; waits = []; await Promise.all(w); };
async function call(e: any, path: string, o: { method?: string; body?: unknown; owner?: boolean; token?: string } = {}) {
  const req = new Request('https://shop.test' + path, { method: o.method || 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.1.1.1', ...(o.owner ? { authorization: `Bearer ${KEY}` } : o.token ? { authorization: `Bearer ${o.token}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) });
  const r = await workshop(req, e, ctx, new URL(req.url));
  return { status: r.status, json: await r.json() as any };
}
// the push services, played here: every push the Worker sends is recorded
const pushes: { url: string; headers: Headers; body: string }[] = [];
let reply = 201;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => { pushes.push({ url: String(url), headers: new Headers(init.headers), body: String(init.body ?? '') }); return new Response(null, { status: reply }); }) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });
const FCM = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`;

test('push endpoints: only the known push services, never another address', () => {
  for (const ok of [FCM('abc'), 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/QWERTY', 'https://wns2-db5p.notify.windows.com/w/?token=x']) assert.equal(pushEndpoint(ok), ok);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.test/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.test/x', 'https://user:pw@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'javascript:alert(1)', 42]) assert.equal(pushEndpoint(bad), '', String(bad));
});

test('VAPID: an ES256 token the public key verifies, for the push service origin, 12 hours at most', async () => {
  const jwt = await vapidJwt({ VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV } as any, 'https://fcm.googleapis.com', 'https://shop.test', Date.UTC(2026, 11, 2));
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(new TextDecoder().decode(unb64u(h))), { typ: 'JWT', alg: 'ES256' });
  const claims = JSON.parse(new TextDecoder().decode(unb64u(c)));
  assert.deepEqual(claims, { aud: 'https://fcm.googleapis.com', exp: Date.UTC(2026, 11, 2) / 1000 + 12 * 3600, sub: 'https://shop.test' });
  assert.equal(unb64u(s).length, 64, 'raw r|s signature');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64u(s), new TextEncoder().encode(`${h}.${c}`)));
  pushes.length = 0;
  assert.equal(await sendPush({ VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV } as any, FCM('one'), 'https://shop.test'), 'ok');
  const p = pushes[0];
  assert.equal(p.body, '', 'no payload');
  assert.match(p.headers.get('authorization')!, new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${PUB}$`));
  assert.equal(p.headers.get('ttl'), '3600');
  reply = 410;
  assert.equal(await sendPush({ VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV } as any, FCM('two'), 'https://shop.test'), 'gone');
  reply = 201;
});

test('alert words: length and fabric, or the order and its step; never a customer', () => {
  const lines = [{ name: { fr: 'Fraises', en: 'Strawberries' }, colour: { fr: 'Bleu', en: 'Blue' }, unit: 'm', qty: 300 }, { name: { fr: 'Fraises', en: 'Strawberries' }, colour: { fr: 'Rose', en: 'Pink' }, unit: 'm', qty: 150 }] as any;
  const t = '2026-12-02T10:00:00.000Z';
  assert.deepEqual(alertText({ number: 'LN-2026-0214', status: 'new', created_at: t, updated_at: t, lines: [lines[0]] }, 'en'), { title: 'Avenue Tissu', body: 'New order · 3 m Strawberries Blue' });
  assert.equal(alertText({ number: 'LN-2026-0214', status: 'new', created_at: t, updated_at: t, lines }, 'fr').body, 'Nouvelle commande · 4,5 m Fraises Bleu +1');
  assert.equal(alertText({ number: 'LN-2026-0214', status: 'ready', created_at: t, updated_at: '2026-12-02T11:00:00.000Z', lines }, 'en').body, 'Order LN-2026-0214 · ready to ship');
  assert.match(alertText(undefined, 'fr', true).body, /^Test/);
});

test('staff phones: 30 days signed in, alerts per person, never the one who acted, gone with the person', async () => {
  const e = env();
  const adam = (await call(e, '/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' }, owner: true })).json;
  const sara = (await call(e, '/api/admin/staff', { method: 'POST', body: { name: 'Sara', role: 'staff' }, owner: true })).json;
  const phone = (await call(e, '/api/staff/login', { method: 'POST', body: { pin: adam.pin, remember: true } })).json;
  const desk = (await call(e, '/api/staff/login', { method: 'POST', body: { pin: sara.pin } })).json;
  const days = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / 864e5 * 10) / 10;
  assert.equal(days(phone.expires), PHONE_SESSION_DAYS);
  assert.equal(days(desk.expires), 0.5, 'elsewhere: 12 hours');
  // subscribe each phone (the public key comes from the server)
  assert.equal((await call(e, '/api/staff/push', { token: phone.token })).json.key, PUB);
  assert.equal((await call(e, '/api/staff/push', { method: 'POST', body: { endpoint: 'https://evil.test/x' }, token: phone.token })).status, 400);
  assert.equal((await call(e, '/api/staff/push', { method: 'POST', body: { endpoint: FCM('adam') }, owner: true })).status, 401, 'the owner is not a staff phone');
  assert.equal((await call(e, '/api/staff/push', { method: 'POST', body: { endpoint: FCM('adam') }, token: phone.token })).status, 200);
  assert.equal((await call(e, '/api/staff/push', { method: 'POST', body: { endpoint: FCM('sara') }, token: desk.token })).status, 200);
  assert.deepEqual((await call(e, '/api/admin/staff', { owner: true })).json.staff.map((s: any) => [s.name, s.phones]), [['Adam', 1], ['Sara', 1]]);
  // a website order wakes both phones; the summary has the length and fabric, not the customer
  pushes.length = 0;
  await call(e, '/api/orders', { method: 'POST', body: { number: 'LN-2026-0300', method: 'home', country: 'FR', city: 'Roubaix', postcode: '59100', first: 'Inès', last: 'Martin', email: 'ines@example.com', phone: '0699887766', address: '9 rue X', lines: [{ v: 'fraises-bleu', q: 300 }] } });
  await settle();
  assert.deepEqual(pushes.map(p => p.url).sort(), [FCM('adam'), FCM('sara')]);
  const alert = (await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('adam'), lang: 'en-GB' } })).json;
  assert.equal(alert.body, 'New order · 3 m Strawberries Blue');
  assert.ok(!/Inès|Martin|Roubaix|59100|ines@|0699|rue/.test(JSON.stringify(alert)), JSON.stringify(alert));
  assert.equal((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('nobody') } })).status, 404);
  // Adam moves it along: only Sara's phone is woken, and her summary names the step, not Adam's own phone
  const order = (await call(e, '/api/staff/orders', { token: phone.token })).json.orders[0];
  await new Promise(r => setTimeout(r, 5));
  pushes.length = 0;
  await call(e, `/api/staff/orders/${order.id}`, { method: 'POST', body: { status: 'cutting' }, token: phone.token });
  await settle();
  assert.deepEqual(pushes.map(p => p.url), [], 'Sara was woken less than 15 seconds ago: her phone shows the newest change anyway');
  assert.equal((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('sara'), lang: 'fr' } })).json.body, 'Commande LN-2026-0300 · en coupe');
  // a test alert for one's own phone
  pushes.length = 0;
  assert.equal((await call(e, '/api/staff/push/test', { method: 'POST', body: { endpoint: FCM('adam') }, token: phone.token })).status, 200);
  assert.deepEqual(pushes.map(p => p.url), [FCM('adam')]);
  assert.match((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('adam'), lang: 'en' } })).json.body, /^Test: alerts reach this phone/);
  assert.equal((await call(e, '/api/staff/push/test', { method: 'POST', body: { endpoint: FCM('sara') }, token: phone.token })).status, 404, 'not someone else’s phone');
  // the browser renews a subscription: the old address vouches for the new one
  assert.equal((await call(e, '/api/staff/push/renew', { method: 'POST', body: { old: FCM('sara'), endpoint: FCM('sara-2') } })).status, 200);
  assert.equal((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('sara-2') } })).status, 200);
  // a new code signs Adam's phone out and stops its alerts; removing Sara does the same for her
  await call(e, `/api/admin/staff/${adam.id}/pin`, { method: 'POST', body: {}, owner: true });
  assert.equal((await call(e, '/api/staff/orders', { token: phone.token })).status, 401);
  assert.equal((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('adam') } })).status, 404);
  await call(e, `/api/admin/staff/${sara.id}`, { method: 'DELETE', owner: true });
  assert.equal((await call(e, '/api/staff/alert', { method: 'POST', body: { endpoint: FCM('sara-2') } })).status, 404);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM staff_push').bind().all()).results[0].n, 0);
});

test('a dead subscription is forgotten; without VAPID keys alerts are simply off', async () => {
  const e = env();
  const s = (await call(e, '/api/admin/staff', { method: 'POST', body: { name: 'Lina', role: 'staff' }, owner: true })).json;
  const tok = (await call(e, '/api/staff/login', { method: 'POST', body: { pin: s.pin, remember: true } })).json.token;
  await call(e, '/api/staff/push', { method: 'POST', body: { endpoint: FCM('old-phone') }, token: tok });
  reply = 410; pushes.length = 0;
  await call(e, '/api/orders', { method: 'POST', body: { method: 'relay', country: 'FR', city: 'Lyon', postcode: '69003', first: 'A', last: 'B', lines: [{ v: 'fraises-rose', q: 100 }] } });
  await settle(); reply = 201;
  assert.equal(pushes.length, 1);
  assert.equal((await e.DB.prepare('SELECT COUNT(*) AS n FROM staff_push').bind().all()).results[0].n, 0);
  const off = env(false);
  const s2 = (await call(off, '/api/admin/staff', { method: 'POST', body: { name: 'Noor', role: 'staff' }, owner: true })).json;
  const tok2 = (await call(off, '/api/staff/login', { method: 'POST', body: { pin: s2.pin } })).json.token;
  assert.equal((await call(off, '/api/staff/push', { token: tok2 })).json.key, null);
  assert.equal((await call(off, '/api/staff/push', { method: 'POST', body: { endpoint: FCM('x') }, token: tok2 })).status, 503);
});
