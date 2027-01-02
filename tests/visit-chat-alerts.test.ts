// EVERY VISIT AND EVERY CHAT ON THE OWNER'S PHONE (Abdullah, 2 Jan 2027): « whenever someone visits our site we get a
// notification, with the country, the place and the city » and « whenever someone is talking to the AI, the whole chat comes
// in our notifications ». Played end to end through the Worker: a real browser's requests, the encrypted push opened as the
// phone opens it. People only (no robot, prefetch, team device, opted-out browser or hosting network), one alert per visit,
// an hourly limit that says so, nothing about the visitor stored, e-mails and phone numbers hidden in the chat's text,
// each kind switched off on its own per device, and the privacy page saying all of it in six languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { b64u } from '../src/worker/push.ts';
import { teamPush, notifyDevices, orderEvent } from '../src/worker/team-push.ts';
import { TEAM_PUSH_SQL } from '../src/worker/team-push-schema.ts';
import { freshVisit, isLanding, pageName, sourceOf, visitEvent, VISITS_PER_HOUR } from '../src/worker/visit-alert.ts';
import { chatBody, chatLogEvent, maskContacts } from '../src/worker/chat-alert.ts';
import { forgetLive } from '../src/worker/live-catalogue.ts';
import { deviceOf } from '../src/client/admin-chat-care.ts';
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };

// ---------- the phone, played here: its keys and RFC 8291's receiving side ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const hmac = async (k: Uint8Array, d: Uint8Array) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d));
async function phone() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer), auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, pub, auth, keys: { p256dh: b64u(pub), auth: b64u(auth) } };
}
async function open(body: Uint8Array, b: Awaited<ReturnType<typeof phone>>) {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen);
  const as = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as } as EcdhKeyDeriveParams, b.pair.privateKey, 256));
  const ikm = await hmac(await hmac(b.auth, ecdh), cat(enc.encode('WebPush: info\0'), b.pub, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']), body.slice(21 + idlen)));
  return JSON.parse(dec.decode(plain.slice(0, plain.lastIndexOf(2)))) as { title: string; body: string; url: string; tag: string; quiet?: boolean };
}
const pushes: { url: string; body: Uint8Array }[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => { pushes.push({ url: String(url), body: new Uint8Array(init.body as Uint8Array) }); return new Response(null, { status: 201 }); }) as typeof fetch;
process.on('exit', () => { globalThis.fetch = realFetch; });
const FCM = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`;
const mine = await phone(), staffPhone = await phone();
/** What the owner's phone shows, in order; visits and chats reach nobody else (an order reaches the staff too: `team`). */
async function shown(team = false) {
  const list = pushes.splice(0).filter(p => !team || p.url === FCM('owner'));
  for (const p of list) assert.equal(p.url, FCM('owner'), 'the owner’s devices only');
  return Promise.all(list.map(p => open(p.body, mine)));
}

// ---------- the shop ----------
const KEY = 'test-owner-key-visit-chat-alerts-0123456789';
const vpair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
const PUB = b64u(new Uint8Array(await crypto.subtle.exportKey('raw', vpair.publicKey) as ArrayBuffer)), PRIV = (await crypto.subtle.exportKey('jwk', vpair.privateKey)).d!;
const PAGE = '<!doctype html><html lang="fr"><head><title>Boutique</title><link rel="alternate" hreflang="fr" href="https://avenuetissu.com/fr/"><link rel="alternate" hreflang="en" href="https://avenuetissu.com/en/"></head><body>tissu</body></html>';
const PAGES = ['/fr/', '/fr/tissu/velours-lisse/', '/en/'];
async function shop(ai?: () => Promise<unknown>) {
  pushes.length = 0;
  const e = { DB: d1(), ADMIN_TOKEN: KEY, SITE_MODE: 'live', VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV, AI: ai ? { run: ai } : undefined,
    ASSETS: { fetch: async (r: Request | URL | string) => { const p = new URL(r instanceof Request ? r.url : String(r)).pathname; return p === '/data/catalog.json' ? new Response('{"realVersion":1,"products":[],"paths":{},"fabricSeg":{}}') : PAGES.includes(p) ? new Response(PAGE, { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 }); } } } as any;
  for (const q of TEAM_PUSH_SQL) await e.DB.exec(q);
  const add = (id: string, who: string, name: string, k: typeof mine) => e.DB.prepare("INSERT INTO team_push (id, endpoint, p256dh, auth, who, name, created_at) VALUES (?, ?, ?, ?, ?, ?, '2027-01-02')").bind(id, FCM(name), k.keys.p256dh, k.keys.auth, who, name).run();
  await e.DB.exec("CREATE TABLE IF NOT EXISTS workshop_staff (id TEXT PRIMARY KEY, name TEXT NOT NULL, revoked_at TEXT)");
  await e.DB.prepare("INSERT INTO workshop_staff (id, name) VALUES ('staff-1', 'Adam')").bind().run().catch(() => undefined);
  await add('device-owner-1', 'owner', 'owner', mine);
  await add('device-staff-1', 'staff-1', 'staff', staffPhone);
  return e;
}
const pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); } };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
type From = { ip?: string; ua?: string; cf?: Record<string, string>; h?: Record<string, string>; method?: string };
const LYON = { country: 'FR', region: 'Auvergne-Rhône-Alpes', city: 'Lyon', asOrganization: 'Orange S.A.' };
/** A browser opening a page from outside the shop (an app, by default), with the headers it really sends. */
function page(path: string, o: From = {}) {
  const r = new Request(`https://shop.test${path}`, { method: o.method || 'GET', headers: { 'user-agent': o.ua ?? IPHONE, 'cf-connecting-ip': o.ip || '82.64.1.1', 'accept-language': 'fr-FR', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', referer: 'https://l.instagram.com/', ...(o.h || {}) } });
  Object.defineProperty(r, 'cf', { value: o.cf ?? LYON });
  return r;
}
async function visit(e: any, path: string, o: From = {}) {
  const res = await worker.fetch(page(path, o), e, ctx);
  await Promise.all(pending.splice(0));
  return res.status;
}

test('only a person opening the shop from outside rings: no robot, inner page, prefetch, team device, opt-out or hosting network', () => {
  const yes = (o: From = {}, path = '/fr/') => { const r = page(path, o); return isLanding(r, new URL(r.url)); };
  assert.ok(yes(), 'from Instagram');
  assert.ok(yes({ h: { 'sec-fetch-site': 'none', referer: '' } }), 'a typed address or a bookmark');
  assert.ok(yes({ cf: { ...LYON, asOrganization: 'Cloudflare, Inc.' } }), 'iCloud Private Relay leaves through Cloudflare');
  assert.ok(yes({ cf: { ...LYON, asOrganization: 'Akamai Technologies, Inc.' } }), 'and through Akamai');
  assert.ok(yes({ cf: {} }), 'an unknown place still rings');
  // most visitors come through an app's own browser: each is a person, with the right device
  const APPS: [string, string][] = [
    ['phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.28.101 (iPhone15,2; iOS 18_1; fr_FR; fr; scale=3.00; 1179x2556; 658190001)'],
    ['phone', 'Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 Instagram 356.1.0.41.109 Android (34/14; 450dpi; 1080x2340; samsung; SM-A546B; a54x; s5e8835; fr_FR; 662944163)'],
    ['phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21G80 [FBAN/FBIOS;FBAV/489.0.0.31.110;FBBV/652104913;FBDV/iPhone14,5;FBLC/fr_FR;FBOP/5]'],
    ['phone', 'Mozilla/5.0 (Linux; Android 13; M2101K6G Build/TKQ1.221013.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/488.0.0.69.77;]'],
    ['phone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_36.5.0 JsSdk/2.0 NetType/WIFI ByteLocale/fr Region/FR BytedanceWebview/d8a21c6'],
    ['tablet', 'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'], ['tablet', 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'], ['computer', CHROME]];
  for (const [device, ua] of APPS) { assert.ok(yes({ ua }), ua.slice(0, 90)); assert.equal(deviceOf(ua), device, ua.slice(0, 120)); }
  for (const asOrganization of ['Free SAS', 'Lawson Broadband', 'Google Fiber Inc.', 'Saudi Telecom Company JSC']) assert.ok(yes({ cf: { ...LYON, asOrganization } }), asOrganization);
  const no: [string, From, string?][] = [
    ['a page opened inside the shop', { h: { 'sec-fetch-site': 'same-origin' } }], ['fetch() by a script', { h: { 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' } }],
    ['an iframe', { h: { 'sec-fetch-dest': 'iframe' } }], ['a script without browser headers', { h: { 'sec-fetch-site': '', 'sec-fetch-mode': '', 'sec-fetch-dest': '' } }],
    ['Googlebot', { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }], ['WhatsApp preview', { ua: 'WhatsApp/2.24' }], ['headless Chrome', { ua: CHROME.replace('Chrome/', 'HeadlessChrome/') }],
    ['a prefetch', { h: { 'sec-purpose': 'prefetch;prerender' } }], ['Global Privacy Control', { h: { 'sec-gpc': '1' } }], ['Do Not Track', { h: { dnt: '1' } }],
    ['a team device', { h: { cookie: 'linore_lang=fr; linore_team=1' } }], ['back from the payment page', {}, '/fr/commande/?paid=abc'], ['back from Stripe', { h: { referer: 'https://checkout.stripe.com/' } }],
    ['a hosting network', { cf: { ...LYON, asOrganization: 'Amazon.com, Inc.' } }], ['another one', { cf: { ...LYON, asOrganization: 'OVH SAS' } }], ['HEAD', { method: 'HEAD' }], ['the back office', {}, '/admin/'], ['an image', {}, '/fr/image.webp']];
  for (const [what, o, path] of no) assert.ok(!yes(o, path), what);
  assert.ok(yes({ h: { cookie: 'linore_team=10; linore_lang=fr' } }), 'another value is no team device');
});

test('one visit, one message: the town, region and country, the device, the page and the source; the same visit again is quiet', async () => {
  const e = await shop();
  assert.equal(await visit(e, '/fr/tissu/velours-lisse/?utm_source=ig'), 200);
  const [n, ...rest] = await shown();
  assert.equal(rest.length, 0);
  assert.deepEqual(n, { title: 'New visit from Lyon, France', body: 'Auvergne-Rhône-Alpes · on a phone · opened « velours lisse » · from Instagram', url: '/admin/#/analytics', tag: n.tag });
  assert.match(n.tag, /^visit-[0-9a-f-]{13}$/, 'its own notification, never a replacement of another visit');
  // the same person opens it again, or reloads, within 30 minutes: the same visit; someone else, or another browser, rings
  await visit(e, '/fr/'); await visit(e, '/fr/', { h: { 'sec-fetch-site': 'none' } });
  assert.deepEqual(await shown(), []);
  await visit(e, '/fr/', { ip: '90.1.2.3', cf: { country: 'DE', region: 'Berlin', city: 'Berlin' }, ua: CHROME, h: { referer: 'https://www.google.com/' } });
  assert.deepEqual((await shown()).map(x => [x.title, x.body]), [['New visit from Berlin, Germany', 'On a computer · opened the home page · from Google']]);
  await visit(e, '/fr/', { ua: CHROME });
  assert.equal((await shown()).length, 1);
  // a page that does not exist, a language redirect (the page it leads to rings) and a broken sign: nothing
  assert.equal(await visit(e, '/fr/nope/', { ip: '90.0.0.9' }), 404);
  assert.equal(await visit(e, '/en/', { ip: '90.0.0.10' }), 302);
  assert.deepEqual(await shown(), []);
  await visit(e, '/en/', { ip: '90.0.0.10', h: { cookie: 'linore_lang=en' } });
  assert.equal((await shown()).length, 1, 'the page after the redirect');
  // nothing about the visitor is stored: only a random number, the time and the count of pushes
  const kept = JSON.stringify(await Promise.all(['team_push_sent', 'team_push_log'].map(async t => (await e.DB.prepare(`SELECT * FROM ${t}`).bind().all()).results)));
  assert.match(kept, /"event":"visit:[0-9a-f-]{36}"/);
  for (const s of ['82.64.1.1', '90.1.2.3', 'Lyon', 'Berlin', 'iPhone', 'velours', 'Instagram']) assert.ok(!kept.includes(s), `never stored: ${s}`);
  const visits = (await e.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'visit_events'").bind().all()).results;
  if (visits.length) assert.equal((await e.DB.prepare('SELECT COUNT(*) n FROM visit_events').bind().all()).results[0].n, 0, 'not in the consented visits');
});

test('at most 20 visit alerts an hour: the next one says so, once, and the phone stays quiet until it calms down', async () => {
  const e = await shop();
  for (let i = 0; i < VISITS_PER_HOUR; i++) await visit(e, '/fr/', { ip: `10.8.0.${i}` });
  assert.equal((await shown()).length, VISITS_PER_HOUR);
  for (let i = 0; i < 5; i++) await visit(e, '/fr/', { ip: `10.8.1.${i}` });
  const late = await shown();
  assert.equal(late.length, 1);
  assert.equal(late[0].body, '20 visits in the last hour. Visit alerts pause so your phone stays usable, and start again when it calms down.');
  // an hour later they start again
  await e.DB.prepare("UPDATE team_push_sent SET at = ? WHERE event LIKE 'visit:%'").bind(new Date(Date.now() - 3601e3).toISOString()).run();
  await visit(e, '/fr/', { ip: '10.8.2.1' });
  assert.equal((await shown())[0].title, 'New visit from Lyon, France');
  // counting the last hour reads only the last hour (an index), never the whole history
  const plan = (await e.DB.prepare('EXPLAIN QUERY PLAN SELECT COUNT(*) n FROM team_push_sent WHERE at > ? AND event LIKE ?').bind('2027', 'visit:%').all()).results.map((r: any) => r.detail).join(' ');
  assert.match(plan, /SEARCH .*team_push_sent_at/);
  assert.ok(freshVisit('k', 0) && !freshVisit('k', 29 * 60_000) && !freshVisit('k', 58 * 60_000) && freshVisit('k', 58 * 60_000 + 31 * 60_000), '30 minutes since the last page');
});

test('the words of a visit: a readable source and page, and no markup', () => {
  const s = (u: string, r = '') => sourceOf(new URL(`https://shop.test${u}`), r);
  assert.deepEqual([s('/fr/?utm_source=fb'), s('/fr/?utm_source=Newsletter%20janvier'), s('/fr/?gclid=x'), s('/fr/?fbclid=x'), s('/fr/?fbclid=x', 'https://www.instagram.com/'), s('/fr/', 'https://chatgpt.com/'), s('/fr/', 'https://www.unblog.fr/x'), s('/fr/', 'https://shop.test/fr/'), s('/fr/')],
    ['Facebook', 'Newsletter janvier', 'a Google ad', 'Facebook or Instagram', 'Instagram', 'ChatGPT', 'unblog.fr', '', '']);
  assert.deepEqual(['/fr/', '/fr/tissu/crepon-brins-feuillus/', '/ar/القماش/', '/fr/%E0%A4/'].map(pageName), ['the home page', '« crepon brins feuillus »', '« القماش »', 'a page']);
  const v = visitEvent({ id: 'x'.repeat(40), country: '', page: 'the home page' });
  assert.equal(v.owner.title, 'New visit to the shop');
  assert.ok(!visitEvent({ id: 'x', city: '<b>Lyon</b>', page: 'a' }).owner.title.includes('<'));
});

test('every conversation with Lina arrives whole: newest on top, updated quietly, contacts hidden, one tap to the chat', async () => {
  const answers = ['Bonjour ! Ce velours convient pour une jupe.', 'Comptez 2 m pour une jupe longue.'];
  const e = await shop(async () => ({ response: answers.shift() ?? 'Avec plaisir.' }));
  forgetLive();
  const sid = 'tab-visitor-000001';
  const say = async (messages: string[], h: Record<string, string> = {}) => {
    const r = new Request('https://shop.test/api/chat', { method: 'POST', body: JSON.stringify({ lang: 'fr', page: '/fr/', sid, messages: messages.map(content => ({ role: 'user', content })) }), headers: { origin: 'https://shop.test', 'content-type': 'application/json', 'user-agent': IPHONE, 'cf-connecting-ip': '82.64.1.7', ...h } });
    Object.defineProperty(r, 'cf', { value: LYON });
    assert.equal((await worker.fetch(r, e, ctx)).status, 200);
    await Promise.all(pending.splice(0));
  };
  await say(['Bonjour, un velours pour une jupe ?']);
  const [first, ...more] = await shown();
  assert.equal(more.length, 0);
  assert.deepEqual(first, { title: 'AI chat · Lyon, France', body: 'Visitor: Bonjour, un velours pour une jupe ?\nLina: Bonjour ! Ce velours convient pour une jupe.', url: `/admin/#/chats/${sid}`, tag: `chatlog-${sid}` }, 'the first message rings');
  await new Promise(r => setTimeout(r, 5));
  await say(['Bonjour, un velours pour une jupe ?', 'Et pour une jupe longue ? Mon numéro : 06 12 34 56 78, marie.dupont@example.fr']);
  const both = await shown(), second = both.find(n => n.tag === first.tag)!;
  assert.equal(both.length, 2, 'a phone number in the chat also rings as « asking for a person », as before');
  assert.ok(both.some(n => n.tag === `chat-${sid}`));
  assert.equal(second.quiet, true, 'the same notification, updated without ringing');
  assert.equal(second.tag, first.tag);
  assert.equal(second.body, 'Visitor: Et pour une jupe longue ? Mon numéro : [phone hidden], [e-mail hidden]\nLina: Comptez 2 m pour une jupe longue.\n— Earlier —\nVisitor: Bonjour, un velours pour une jupe ?\nLina: Bonjour ! Ce velours convient pour une jupe.');
  // the full text stays in the back office; a team device's own test never rings
  assert.match((await e.DB.prepare('SELECT q FROM chats ORDER BY id DESC LIMIT 1').bind().all()).results[0].q, /06 12 34 56 78/);
  await say(['Test'], { cookie: 'linore_team=1' });
  assert.deepEqual(await shown(), []);
  // no model answers: the rules' answer is sent the same way
  const r2 = await shop(); forgetLive();
  await worker.fetch(Object.defineProperty(new Request('https://shop.test/api/chat', { method: 'POST', body: JSON.stringify({ lang: 'fr', page: '/fr/', sid: 'tab-visitor-000002', messages: [{ role: 'user', content: 'Bonjour' }] }), headers: { origin: 'https://shop.test', 'cf-connecting-ip': '82.64.1.8', 'user-agent': IPHONE } }), 'cf', { value: {} }), r2, ctx);
  await Promise.all(pending.splice(0));
  const [rules] = await shown();
  assert.equal(rules.title, 'AI chat with a visitor');
  assert.match(rules.body, /^Visitor: Bonjour\nLina: .{10,}/s);
});

test('contacts are hidden whatever their form; prices, sizes, dates and order numbers are not', () => {
  for (const s of ['+33 6 12 34 56 78', '+33 (0)6 12 34 56 78', '06.12.34.56.78', '0300-1234567', '00966 50 123 4567', '4111 1111 1111 1111']) assert.equal(maskContacts(`tel ${s}.`), 'tel [phone hidden].', s);
  assert.equal(maskContacts('a.b-c+x@mail.example.co.uk ok'), '[e-mail hidden] ok');
  for (const s of ['3,75 € le mètre', '150 cm x 200 cm', 'CMD-2612-0010', 'le 12/03/2027', '75011 Paris', '2 m 50', 'AT-000001-02']) assert.equal(maskContacts(s), s);
});

test('a long chat fits in one push, newest kept whole, oldest dropped first; in Arabic too', async () => {
  const long = Array.from({ length: 30 }, (_, i) => ({ q: `Question ${i} ${'mètre '.repeat(40)}`, a: `Réponse ${i} ${'velours '.repeat(40)}` }));
  const b = chatBody(long);
  assert.ok(b.startsWith('Visitor: Question 29 '), 'newest on top');
  assert.match(b, /\n— Earlier —\n…\nVisitor: Question \d+ /);
  assert.ok(!b.includes('Question 0 '), 'the oldest goes first');
  assert.equal(chatBody([{ q: 'a', a: '' }]), 'Visitor: a');
  const ar = Array.from({ length: 12 }, () => ({ q: 'قماش مخمل للفستان '.repeat(60), a: 'هذا القماش مناسب جدًا '.repeat(80) }));
  const ev = chatLogEvent({ sid: 'tab-ar-0000001', at: '2027-01-02T10:00:00.000Z', turns: ar, city: 'Riyadh', country: 'SA' });
  const bytes = enc.encode(JSON.stringify(ev.owner)).length;
  assert.ok(bytes <= 3900, `${bytes} bytes of text`);
  const e = await shop();
  assert.equal((await notifyDevices(e, ev, 'https://shop.test')).sent, 1);
  assert.ok(pushes[0].body.length <= 4096, `${pushes[0].body.length} bytes on the wire (Apple and Google refuse more than 4096)`);
  assert.equal((await shown())[0].title, 'AI chat · Riyadh, Saudi Arabia');
});

test('each device can switch off visits or chats alone; orders still arrive; the switch is this person’s', async () => {
  const e = await shop();
  const prefs = async (body: unknown, auth = true) => { const r = new Request('https://shop.test/api/push/prefs', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${KEY}` } : {}) }, body: JSON.stringify(body) }); const x = await teamPush(r, e, new URL(r.url)); return { status: x.status, json: await x.json() as any }; };
  assert.equal((await prefs({ endpoint: FCM('owner'), visit: false }, false)).status, 401);
  assert.equal((await prefs({ endpoint: FCM('nobody'), visit: false })).status, 404);
  assert.deepEqual((await prefs({ endpoint: FCM('owner'), visit: false, chat: true })).json, { ok: true, mute: 'visit' });
  await visit(e, '/fr/', { ip: '10.9.0.1' });
  assert.deepEqual(await shown(), [], 'visits off');
  await notifyDevices(e, chatLogEvent({ sid: 'tab-0000000001', at: '1', turns: [{ q: 'Bonjour', a: 'Bonjour !' }] }), 'https://shop.test');
  await notifyDevices(e, orderEvent({ id: 'aa2a1c9e-1111-4222-8333-944455556666', number: 'CMD-2701-0001', totalMinor: 999, items: 1 }), 'https://shop.test');
  assert.deepEqual((await shown(true)).map(n => n.title), ['AI chat with a visitor', 'Avenue Tissu'], 'chats and orders on');
  const me = new Request('https://shop.test/api/push', { headers: { authorization: `Bearer ${KEY}` } }), card = await teamPush(me, e, new URL(me.url));
  assert.equal((await card.json() as any).devices.find((d: any) => d.name === 'owner').mute, 'visit');
  // the back office marks the browser it is open on as the team's own (by the server: Safari drops a script's cookie after 7 days)
  const cookie = card.headers.get('set-cookie')!;
  assert.equal(cookie, 'linore_team=1; Path=/; Max-Age=31536000; SameSite=Lax; Secure; HttpOnly');
  const own = page('/fr/', { h: { cookie: cookie.split(';')[0] } });
  assert.ok(!isLanding(own, new URL(own.url)), 'that browser’s own visits never ring');
  const anon = new Request('https://shop.test/api/push'), no = await teamPush(anon, e, new URL(anon.url));
  assert.deepEqual([no.status, no.headers.get('set-cookie')], [401, null], 'never a visitor’s browser');
  await prefs({ endpoint: FCM('owner'), visit: true, chat: false });
  await visit(e, '/fr/', { ip: '10.9.0.2' });
  assert.equal((await shown()).length, 1, 'visits on again');
});

test('on the phone: an update of a chat takes the place of the earlier one, without sound, on an iPhone too', async () => {
  type Shown = { title: string; body: string; tag: string; silent: boolean; renotify: boolean; data: { url: string; at: number }; close(): void };
  const play = async (replacesByTag: boolean) => {
    const screen: Shown[] = [], on: Record<string, (e: unknown) => void> = {};
    const registration = { pushManager: {}, getNotifications: async ({ tag }: { tag: string }) => screen.filter(n => n.tag === tag),
      showNotification: async (title: string, o: Omit<Shown, 'title' | 'close'>) => { if (replacesByTag) screen.splice(0, screen.length, ...screen.filter(n => n.tag !== o.tag)); const n: Shown = { title, ...o, close: () => { screen.splice(screen.indexOf(n), 1); } }; screen.push(n); } };
    (globalThis as any).self = { addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; }, skipWaiting: async () => undefined, clients: { claim: async () => undefined, matchAll: async () => [], openWindow: async () => undefined }, registration };
    await import(`../src/client/admin-sw.ts?play=${replacesByTag}`);
    const push = async (note: unknown) => { let done: Promise<unknown> = Promise.resolve(); on.push({ data: { json: () => note, text: () => JSON.stringify(note) }, waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; await new Promise(r => setTimeout(r, 3)); };
    await push({ title: 'New visit from Lyon, France', body: 'x', url: '/admin/#/analytics', tag: 'visit-1' });
    await push({ title: 'AI chat · Lyon, France', body: 'Visitor: 1', url: '/admin/#/chats/tab-0001', tag: 'chatlog-tab-0001' });
    await push({ title: 'AI chat · Lyon, France', body: `Visitor: 2\n${'é'.repeat(3000)}`, url: '/admin/#/chats/tab-0001', tag: 'chatlog-tab-0001', quiet: true });
    delete (globalThis as any).self;
    return screen;
  };
  for (const replaces of [false, true]) { // an iPhone keeps both unless the earlier one is closed; Chrome replaces by tag
    const screen = await play(replaces), where = replaces ? 'Chrome' : 'iPhone';
    assert.deepEqual(screen.map(n => [n.title, n.body.slice(0, 10), n.silent, n.renotify]), [['New visit from Lyon, France', 'x', false, true], ['AI chat · Lyon, France', 'Visitor: 2', true, false]], where);
    assert.ok(screen[1].body.length > 3000, `${where}: the long text is kept`);
  }
});

test('the card, the service worker, the help and the privacy page (six languages) say what they do', () => {
  const card = readFileSync('src/client/admin-push.ts', 'utf8'), sw = readFileSync('src/client/admin-sw.ts', 'utf8');
  assert.match(card, /data-push-kind=/); assert.match(card, /'\/api\/push\/prefs'/);
  assert.match(sw, /\.slice\(0, 3600\)/);
  const help = readFileSync('src/core/help.ts', 'utf8');
  for (const s of ['every visit, every chat with Lina', 'At most 20 an hour.', 'Every conversation with Lina: the chat itself']) assert.ok(help.includes(s), s);
  const PAGE: Record<string, [RegExp, RegExp]> = { text: [/<b>Alertes de visite<\/b>/, /notification sur ses téléphones/], en: [/<b>Visit alerts<\/b>/, /notification on its phones/], es: [/<b>Avisos de visita<\/b>/, /notificación en sus teléfonos/],
    de: [/<b>Besuchsmeldungen<\/b>/, /Benachrichtigung auf seinen Telefonen/], it: [/<b>Avvisi di visita<\/b>/, /notifica sui propri telefoni/], ar: [/<b>تنبيهات الزيارات<\/b>/, /إشعار على هواتفه/] };
  for (const [l, [visitRe, chatRe]] of Object.entries(PAGE)) {
    const t = readFileSync(`src/views/legal-${l}.ts`, 'utf8');
    assert.match(t, visitRe, l); assert.match(t, chatRe, l);
    assert.match(t, /Global Privacy Control/, l); assert.match(t, /\(DNT\)/, l); assert.ok(!t.includes('@@'), l);
  }
});
