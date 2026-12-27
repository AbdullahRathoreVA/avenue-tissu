// The back office's order notifications on the team's phones (worker/team-push.ts): RFC 8291 encryption and RFC 8292
// VAPID checked against the RFCs' own published examples, exactly one push per event and per device whatever repeats or
// races, devices the push service has dropped removed at once, failures listed for the owner, the endpoints open to a
// signed-in person only (the owner code or a staff PIN), and lock-screen words that never hold a customer's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { workshop } from '../src/worker/workshop.ts';
import { encryptPayload, senderFrom, vapidJwt, sendEncrypted, b64u, unb64u } from '../src/worker/push.ts';
import { teamPush, notifyDevices, orderEvent, requestEvent, chatEvent, euros, subKeys, MAX_DEVICES } from '../src/worker/team-push.ts';
import { TEAM_PUSH_SQL } from '../src/worker/team-push-schema.ts';

const enc = new TextEncoder(), dec = new TextDecoder();
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const hmac = async (k: Uint8Array, d: Uint8Array) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d));

// ---------- a browser, played here: its own key pair and auth secret, and the receiving side of RFC 8291 ----------
async function browser() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer), auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, pub, auth, keys: { p256dh: b64u(pub), auth: b64u(auth) } };
}
/** RFC 8291 section 3 and RFC 8188, the user agent's side: reads the header, derives the same key and nonce, opens the record. */
async function decrypt(body: Uint8Array, b: Awaited<ReturnType<typeof browser>>) {
  const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset).getUint32(16), idlen = body[20], asPub = body.slice(21, 21 + idlen);
  assert.equal(rs, 4096); assert.equal(idlen, 65);
  const as = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as } as EcdhKeyDeriveParams, b.pair.privateKey, 256));
  const ikm = await hmac(await hmac(b.auth, ecdh), cat(enc.encode('WebPush: info\0'), b.pub, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']), body.slice(21 + idlen)));
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  assert.equal(plain[end], 2, 'the last record ends with the 0x02 delimiter');
  return dec.decode(plain.slice(0, end));
}

test('RFC 8291 Appendix A: the same 144-byte message as the RFC, byte for byte', async () => {
  const sender = await senderFrom('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  const plain = unb64u('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24');
  assert.equal(dec.decode(plain), 'When I grow up, I want to be a watermelon');
  const body = await encryptPayload(plain, unb64u('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), unb64u('BTBZMqHH6r4Tts7J_aSIgg'), { salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), sender });
  // section 5: the content body, and Appendix A: the 86-octet header then the ciphertext
  assert.equal(b64u(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  assert.equal(b64u(body.slice(0, 86)), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  assert.equal(b64u(body.slice(86)), '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ');
  // the receiver's side with the RFC's user agent private key opens it again
  const ua = await senderFrom('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94');
  assert.equal(await decrypt(body, { pair: { privateKey: ua.priv } as CryptoKeyPair, pub: ua.pub, auth: unb64u('BTBZMqHH6r4Tts7J_aSIgg'), keys: { p256dh: '', auth: '' } }), 'When I grow up, I want to be a watermelon');
});

test('RFC 8291: a fresh salt and sender key every message, a browser opens it, bad keys and an oversize text are refused', async () => {
  const b = await browser(), text = JSON.stringify({ title: 'Avenue Tissu', body: 'New order CMD-2612-0010 · €28.50 · 2 items' });
  const one = await encryptPayload(enc.encode(text), b.pub, b.auth), two = await encryptPayload(enc.encode(text), b.pub, b.auth);
  assert.notEqual(b64u(one.slice(0, 16)), b64u(two.slice(0, 16)), 'a new salt');
  assert.notEqual(b64u(one.slice(21, 86)), b64u(two.slice(21, 86)), 'a new sender key');
  assert.equal(await decrypt(one, b), text);
  await assert.rejects(encryptPayload(enc.encode('x'), b.pub.slice(1), b.auth), /p256dh/);
  await assert.rejects(encryptPayload(enc.encode('x'), b.pub, b.auth.slice(1)), /auth/);
  await assert.rejects(encryptPayload(new Uint8Array(4096), b.pub, b.auth), /too large/);
});

test('RFC 8292 section 2.4: the RFC token verifies with its key; ours is built the same way and verifies with ours', async () => {
  const t = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0.i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA';
  const k = 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs';
  const [h, c, s] = t.split('.');
  assert.deepEqual(JSON.parse(dec.decode(unb64u(c))), { aud: 'https://push.example.net', exp: 1453523768, sub: 'mailto:push@example.com' });
  const rfcKey = await crypto.subtle.importKey('raw', unb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, rfcKey, unb64u(s), enc.encode(`${h}.${c}`)), 'the RFC example signature');
  // ours, for the same audience, expiry and subject: the same header and claims, byte for byte, and a valid ES256 signature
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const env = { VAPID_PUBLIC_KEY: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer)), VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d! } as any;
  const ours = await vapidJwt(env, 'https://push.example.net', 'mailto:push@example.com', (1453523768 - 12 * 3600) * 1000);
  const [oh, oc, os] = ours.split('.');
  assert.equal(oh, h); assert.equal(oc, c);
  assert.equal(unb64u(os).length, 64, 'JWS ES256: r | s, 64 bytes');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, unb64u(os), enc.encode(`${oh}.${oc}`)));
  assert.ok(!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, rfcKey, unb64u(os), enc.encode(`${oh}.${oc}`)), 'not the RFC key');
});

// ---------- the Worker, with the push services played here ----------
const KEY = 'test-owner-key-team-push-0123456789';
const vpair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const PUB = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vpair.publicKey) as ArrayBuffer)), PRIV = (await crypto.subtle.exportKey('jwk', vpair.privateKey)).d!;
const env = (vapid = true) => ({ DB: d1(), ADMIN_TOKEN: KEY, SITE_MODE: 'demo', ...(vapid ? { VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV } : {}), ASSETS: { fetch: async () => new Response('{"products":[]}') } }) as any;
const ctx = { waitUntil: (_p: Promise<unknown>) => undefined };
const req = (path: string, o: { method?: string; body?: unknown; owner?: boolean; token?: string } = {}) => new Request('https://shop.test' + path, { method: o.method || 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '10.2.2.2', ...(o.owner ? { authorization: `Bearer ${KEY}` } : o.token ? { authorization: `Bearer ${o.token}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) });
async function call(e: any, path: string, o: Parameters<typeof req>[1] = {}) {
  const r = req(path, o), res = path.startsWith('/api/push') ? await teamPush(r, e, new URL(r.url)) : await workshop(r, e, ctx, new URL(r.url));
  return { status: res.status, json: await res.json() as any };
}
type Push = { url: string; headers: Headers; body: Uint8Array };
const pushes: Push[] = [];
const replies = new Map<string, number[]>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  pushes.push({ url: String(url), headers: new Headers(init.headers), body: new Uint8Array(init.body as Uint8Array) });
  const q = replies.get(String(url));
  return new Response(null, { status: q?.length ? q.shift()! : 201 });
}) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });
const FCM = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`;
const rows = async (e: any, q: string) => (await e.DB.prepare(q).bind().all()).results as any[];
async function staff(e: any, name: string) {
  const s = (await call(e, '/api/admin/staff', { method: 'POST', body: { name, role: 'staff' }, owner: true })).json;
  return { ...s, token: (await call(e, '/api/staff/login', { method: 'POST', body: { pin: s.pin } })).json.token as string };
}

test('the endpoints answer a signed-in person only, and each sees and removes what is theirs', async () => {
  const e = env(), adam = await staff(e, 'Adam'), sara = await staff(e, 'Sara');
  const [pa, ps, po] = await Promise.all([browser(), browser(), browser()]);
  // nobody signed in: nothing, not even the list or a test
  for (const [path, method] of [['/api/push', 'GET'], ['/api/push', 'POST'], ['/api/push', 'DELETE'], ['/api/push/test', 'POST'], ['/api/push/devices/0123456789ab', 'DELETE']]) {
    assert.equal((await call(e, path, { method, body: method === 'GET' ? undefined : { endpoint: FCM('x'), keys: pa.keys } })).status, 401, `${method} ${path}`);
    assert.equal((await call(e, path, { method, token: 'not-a-real-token-0123456789abcdef', body: method === 'GET' ? undefined : {} })).status, 401);
  }
  // the public key comes from the server
  assert.equal((await call(e, '/api/push', { token: adam.token })).json.key, PUB);
  // bad subscriptions are refused: another address than a push service, a key that is not a P-256 point
  assert.equal((await call(e, '/api/push', { method: 'POST', token: adam.token, body: { endpoint: 'https://evil.test/push', keys: pa.keys } })).status, 400);
  assert.equal((await call(e, '/api/push', { method: 'POST', token: adam.token, body: { endpoint: FCM('adam'), keys: { p256dh: pa.keys.p256dh.slice(4), auth: pa.keys.auth } } })).status, 400);
  assert.equal(subKeys({ p256dh: pa.keys.p256dh, auth: b64u(new Uint8Array(15)) }), null);
  // Adam, Sara and the owner switch it on for one device each
  assert.equal((await call(e, '/api/push', { method: 'POST', token: adam.token, body: { endpoint: FCM('adam'), keys: pa.keys, name: 'Android · Chrome' } })).status, 200);
  assert.equal((await call(e, '/api/push', { method: 'POST', token: sara.token, body: { endpoint: FCM('sara'), keys: ps.keys, name: 'iPhone <script>' } })).status, 200);
  assert.equal((await call(e, '/api/push', { method: 'POST', owner: true, body: { endpoint: FCM('owner'), keys: po.keys, name: 'iPhone · Safari' } })).status, 200);
  const aliView = (await call(e, '/api/push', { token: adam.token })).json, ownerView = (await call(e, '/api/push', { owner: true })).json;
  assert.deepEqual(aliView.devices.map((d: any) => [d.name, d.mine]), [['Android · Chrome', true]], 'a staff member sees only their own devices');
  assert.equal(aliView.failures, undefined, 'the sending log is the owner’s');
  assert.deepEqual(ownerView.devices.map((d: any) => [d.name, d.person]).sort(), [['Android · Chrome', 'Adam'], ['iPhone script', 'Sara'], ['iPhone · Safari', 'owner']], 'the owner sees the team’s, names cleaned');
  assert.ok(ownerView.devices.every((d: any) => /^\d{4}-\d\d-\d\dT/.test(d.created_at)), 'added on');
  assert.ok(ownerView.devices.filter((d: any) => !d.mine).every((d: any) => d.endpoint === undefined), 'another person’s push address is never shown');
  // removing: Adam cannot remove Sara's device; the owner can; Adam removes his own
  const saraId = ownerView.devices.find((d: any) => d.person === 'Sara').id, aliId = aliView.devices[0].id;
  assert.equal((await call(e, `/api/push/devices/${saraId}`, { method: 'DELETE', token: adam.token })).status, 404);
  assert.equal((await call(e, `/api/push/test`, { method: 'POST', token: adam.token, body: { endpoint: FCM('sara') } })).status, 404, 'no test on someone else’s device');
  assert.equal((await call(e, `/api/push/devices/${saraId}`, { method: 'DELETE', owner: true })).status, 200);
  assert.equal((await call(e, `/api/push/devices/${aliId}`, { method: 'DELETE', token: adam.token })).status, 200);
  assert.deepEqual((await rows(e, 'SELECT name FROM team_push')).map(r => r.name), ['iPhone · Safari']);
  // a test reaches that one device, encrypted, and says it is a test
  pushes.length = 0;
  assert.equal((await call(e, '/api/push/test', { method: 'POST', owner: true, body: { endpoint: FCM('owner') } })).status, 200);
  assert.deepEqual(pushes.map(p => p.url), [FCM('owner')]);
  assert.match(JSON.parse(await decrypt(pushes[0].body, po)).body, /^Test: order notifications arrive on this phone/);
  // a new code for Sara signs her out and drops her devices; a person keeps at most MAX_DEVICES
  await call(e, '/api/push', { method: 'POST', token: sara.token, body: { endpoint: FCM('sara-2'), keys: ps.keys } });
  await call(e, `/api/admin/staff/${sara.id}/pin`, { method: 'POST', body: {}, owner: true });
  assert.equal((await rows(e, "SELECT COUNT(*) AS n FROM team_push WHERE endpoint LIKE '%sara%'"))[0].n, 0);
  for (let i = 0; i < MAX_DEVICES + 2; i++) await call(e, '/api/push', { method: 'POST', token: adam.token, body: { endpoint: FCM(`adam-${i}`), keys: pa.keys } });
  assert.equal((await rows(e, `SELECT COUNT(*) AS n FROM team_push WHERE who = '${adam.id}'`))[0].n, MAX_DEVICES);
  // switched off on the device itself
  assert.equal((await call(e, '/api/push', { method: 'DELETE', token: adam.token, body: { endpoint: FCM(`adam-${MAX_DEVICES + 1}`) } })).status, 200);
  assert.equal((await rows(e, `SELECT COUNT(*) AS n FROM team_push WHERE who = '${adam.id}'`))[0].n, MAX_DEVICES - 1);
});

test('exactly once per event and per device, whatever repeats or races; the chat goes to the owner only', async () => {
  const e = env(), adam = await staff(e, 'Adam');
  const [pa, po] = await Promise.all([browser(), browser()]);
  await call(e, '/api/push', { method: 'POST', token: adam.token, body: { endpoint: FCM('adam'), keys: pa.keys } });
  await call(e, '/api/push', { method: 'POST', owner: true, body: { endpoint: FCM('owner'), keys: po.keys } });
  pushes.length = 0;
  const ev = orderEvent({ id: '3f2a1c9e-1111-4222-8333-944455556666', number: 'CMD-2612-0010', totalMinor: 2850, items: 2 });
  // Stripe's notice and the shopper's return at the same moment, then a late retry
  const raced = await Promise.all([notifyDevices(e, ev, 'https://shop.test'), notifyDevices(e, ev, 'https://shop.test'), notifyDevices(e, ev, 'https://shop.test')]);
  assert.deepEqual(raced.map(r => r.sent).sort(), [0, 0, 2]);
  assert.equal(raced.filter(r => r.skipped === 'repeat').length, 2);
  assert.equal((await notifyDevices(e, ev, 'https://shop.test')).skipped, 'repeat');
  assert.deepEqual(pushes.map(p => p.url).sort(), [FCM('adam'), FCM('owner')]);
  // the request: encrypted for each browser, the RFC 8291 headers, a VAPID token for the push service, and the words
  const p = pushes.find(x => x.url === FCM('owner'))!;
  assert.equal(p.headers.get('content-encoding'), 'aes128gcm');
  assert.equal(p.headers.get('urgency'), 'high');
  assert.match(p.headers.get('authorization')!, new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${PUB}$`));
  assert.equal(JSON.parse(dec.decode(unb64u(p.headers.get('authorization')!.split('.')[1]))).aud, 'https://fcm.googleapis.com');
  const note = JSON.parse(await decrypt(p.body, po));
  assert.deepEqual(note, { title: 'Avenue Tissu', body: 'New order CMD-2612-0010 · €28.50 · 2 items', url: '/admin/#/print/3f2a1c9e-1111-4222-8333-944455556666', tag: 'order-3f2a1c9e-1111-4222-8333-944455556666' });
  assert.equal(JSON.parse(await decrypt(pushes.find(x => x.url === FCM('adam'))!.body, pa)).body, note.body);
  assert.deepEqual((await rows(e, 'SELECT event, sent, failed FROM team_push_sent')), [{ event: `order:3f2a1c9e-1111-4222-8333-944455556666`, sent: 2, failed: 0 }]);
  // an order request: the owner's tap opens Payments, a staff member's the workshop
  pushes.length = 0;
  await notifyDevices(e, requestEvent({ id: 'aa2a1c9e-1111-4222-8333-944455556666', number: 'CMD-2612-0011', totalMinor: 123456, items: 1 }), 'https://shop.test');
  const own = JSON.parse(await decrypt(pushes.find(x => x.url === FCM('owner'))!.body, po)), st = JSON.parse(await decrypt(pushes.find(x => x.url === FCM('adam'))!.body, pa));
  assert.equal(own.body, 'Order request CMD-2612-0011 · €1,234.56 · 1 item · call the shopper back');
  assert.equal(own.url, '/admin/#/payments/aa2a1c9e-1111-4222-8333-944455556666');
  assert.equal(st.url, '/admin/#/workshop');
  // a visitor asking for a person: the owner's devices only, once for that request
  pushes.length = 0;
  const chat = chatEvent('v-0001-paris-a', '2026-12-27T10:00:00.000Z');
  await notifyDevices(e, chat, 'https://shop.test'); await notifyDevices(e, chat, 'https://shop.test');
  assert.deepEqual(pushes.map(x => x.url), [FCM('owner')]);
  assert.equal(JSON.parse(await decrypt(pushes[0].body, po)).url, '/admin/#/chats/v-0001-paris-a');
  // without the VAPID keys: nothing is sent and nothing is claimed (a later deploy with the keys still notifies)
  const off = env(false);
  assert.equal((await notifyDevices(off, ev, 'https://shop.test')).skipped, 'off');
  assert.equal((await call(off, '/api/push', { owner: true })).json.key, null);
  assert.equal((await call(off, '/api/push', { method: 'POST', owner: true, body: { endpoint: FCM('o'), keys: po.keys } })).status, 503);
});

test('a device the push service dropped (404, 410) is removed at once; a busy service is retried once, then logged for the owner', async () => {
  const e = env();
  const [a, b, c, d] = await Promise.all([browser(), browser(), browser(), browser()]);
  for (const [n, k] of [['gone410', a], ['gone404', b], ['busy', c], ['down', d]] as const) await call(e, '/api/push', { method: 'POST', owner: true, body: { endpoint: FCM(n), keys: k.keys, name: n } });
  replies.set(FCM('gone410'), [410]); replies.set(FCM('gone404'), [404]); replies.set(FCM('busy'), [503, 201]); replies.set(FCM('down'), [500, 500]);
  pushes.length = 0;
  const r = await notifyDevices(e, orderEvent({ id: 'bb2a1c9e-1111-4222-8333-944455556666', number: 'CMD-2612-0012', totalMinor: 1099, items: 1 }), 'https://shop.test', { pause: 1 });
  assert.deepEqual(r, { sent: 1, failed: 1, removed: 2 });
  assert.equal(pushes.filter(p => p.url === FCM('busy')).length, 2, 'retried once');
  assert.equal(pushes.filter(p => p.url === FCM('gone410')).length, 1, 'a gone device is never retried');
  assert.deepEqual((await rows(e, 'SELECT name, fails FROM team_push ORDER BY name')).map(x => [x.name, x.fails]), [['busy', 0], ['down', 1]]);
  const log = (await call(e, '/api/push', { owner: true })).json.failures;
  assert.deepEqual(log.map((l: any) => [l.device, l.outcome]).sort(), [['down', 'failed'], ['gone404', 'removed'], ['gone410', 'removed']]);
  assert.match(log.find((l: any) => l.device === 'down').detail, /push service answer 500/);
  // the next order still reaches the device that failed, and a success clears its count
  await notifyDevices(e, orderEvent({ id: 'cc2a1c9e-1111-4222-8333-944455556666', number: 'CMD-2612-0013', totalMinor: 1099, items: 1 }), 'https://shop.test', { pause: 1 });
  assert.equal((await rows(e, "SELECT fails FROM team_push WHERE name = 'down'"))[0].fails, 0);
  // a test on a device the push service no longer knows: 410, and it is gone from the list
  replies.set(FCM('down'), [410]);
  assert.equal((await call(e, '/api/push/test', { method: 'POST', owner: true, body: { endpoint: FCM('down') } })).status, 410);
  assert.equal((await rows(e, "SELECT COUNT(*) AS n FROM team_push WHERE name = 'down'"))[0].n, 0);
  // the browser renews a subscription: the old address vouches for the new one and its keys
  const fresh = await browser();
  assert.equal((await call(e, '/api/push/renew', { method: 'POST', body: { old: FCM('busy'), endpoint: FCM('busy-2'), keys: fresh.keys } })).status, 200);
  assert.deepEqual((await rows(e, "SELECT endpoint, p256dh FROM team_push WHERE name = 'busy'"))[0], { endpoint: FCM('busy-2'), p256dh: fresh.keys.p256dh });
  // a sending error never escapes to the order or Stripe's webhook
  const broken = { ...e, DB: { ...e.DB, prepare: () => { throw new Error('D1 is down'); } } };
  assert.deepEqual(await notifyDevices(broken, orderEvent({ id: 'dd2a1c9e-1111-4222-8333-944455556666', number: 'X', totalMinor: 1, items: 1 }), 'https://shop.test'), { sent: 0, failed: 0, removed: 0 });
});

test('lock-screen words, in English: the number, the total and the items, never a customer; only back-office addresses', () => {
  assert.equal(euros(2850), '€28.50'); assert.equal(euros(5), '€0.05'); assert.equal(euros(12345678), '€123,456.78'); assert.equal(euros(-500), '-€5.00');
  const ev = orderEvent({ id: 'x"><script>', number: 'CMD-2612-0001 <b>', totalMinor: 999, items: 1, test: true });
  assert.equal(ev.owner.body, 'Stripe test · New order CMD-2612-0001 b · €9.99 · 1 item');
  // the owner's rule (27 Dec 2026): every lock-screen text is English, for the owner and the staff alike
  for (const e of [orderEvent({ id: 'a1b2c3d4', number: 'CMD-1', totalMinor: 1, items: 0 }), requestEvent({ id: 'a1b2c3d4', number: 'CMD-1', totalMinor: 1, items: 3 }), chatEvent('sid-1234', 't')])
    for (const n of [e.owner, e.staff].filter(Boolean)) assert.doesNotMatch(n!.body, /commande|demande|visiteur|article|essai|rappeler|\u00a0€|,\d\d\b/i, n!.body);
  assert.match(orderEvent({ id: 'a1b2c3d4', number: 'CMD-1', totalMinor: 1, items: 0 }).owner.body, / · 0 items$/);
  assert.equal(ev.owner.url, '/admin/#/print', 'an odd id never reaches the address');
  for (const e of [orderEvent({ id: 'a1b2c3d4', number: 'CMD-1', totalMinor: 1, items: 3 }), requestEvent({ id: 'a1b2c3d4', number: 'CMD-1', totalMinor: 1, items: 3 }), chatEvent('sid-1234', 't')])
    for (const n of [e.owner, e.staff].filter(Boolean)) assert.ok(n!.url.startsWith('/admin/#/'), n!.url);
  // the service worker opens nothing outside the back office, whatever a payload says
  const sw = readFileSync('src/client/admin-sw.ts', 'utf8');
  assert.match(sw, /const inside = \(u: unknown\) => typeof u === 'string' && \/\^\\\/admin\\\//);
});

test('the call sites: once per paid order (the call that made it), per request and per chat flag; after the answer', () => {
  const stripe = readFileSync('src/worker/stripe.ts', 'utf8'), chat = readFileSync('src/worker/chat.ts', 'utf8');
  assert.match(stripe, /if \(won\) \{\s+const p = import\('\.\/team-push\.ts'\)\.then\(P => P\.notifyDevices\(env, P\.orderEvent\(/);
  assert.match(stripe, /ctx\.waitUntil\(import\('\.\/team-push\.ts'\)\.then\(P => P\.notifyDevices\(env, P\.requestEvent\(\{ id: key,/);
  assert.match(chat, /if \(await flagNeed\(env\.DB, sid, need, at\)\) \{[\s\S]{0,400}m\.notifyDevices\(env, m\.chatEvent\(sid, at\), origin\)/);
  assert.equal((stripe.match(/notifyDevices/g) || []).length, 2);
});

test('the migration file and the Worker’s own statements say the same', () => {
  const sql = readFileSync('migrations/0001_team_push.sql', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('--')).map(l => l.trim().replace(/;$/, ''));
  assert.deepEqual(sql, TEAM_PUSH_SQL);
});
