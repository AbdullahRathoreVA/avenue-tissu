// The workshop TV display: TV links (alphabet without look-alikes, what a TV remote or a chat app may add), the link
// stored only as a keyed hash plus a sealed copy the owner can show again, the TV page served with private headers,
// the narrow payload (never an e-mail, phone, street or payment on a screen), revoking, pairing with a 6-digit code,
// and the TV script written in plain ES5 so old TV browsers can run it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { d1 } from '../scripts/d1-local.ts';
import { LINK_ALPHABET, LINK_LENGTH, newLinkCode, normalizeLink, groupLink, displayUrl } from '../src/core/display.ts';
import { sealLink, openLink, linkHash, displayPage } from '../src/worker/display.ts';
import { workshop } from '../src/worker/workshop.ts';
import worker from '../src/worker/index.ts';

const KEY = 'test-owner-key-display-0123456789';
const catalogue = { products: [{ id: 'lin-test', status: 'published', material: 'linen', unit: 'm', widthCm: 140, direction: 'none', name: { fr: 'Lin test', en: 'Test linen' }, variants: [{ id: 'lin-test-ecru', colour: 'ecru', hex: '#eee8d8' }] }] };
const PAGE = '<!doctype html><title>TV</title><p id="old">old</p>';
const env = (extra: Record<string, unknown> = {}) => ({ DB: d1(), ADMIN_TOKEN: KEY, SITE_MODE: 'demo', ASSETS: { fetch: async (u: Request | string | URL) => { const p = new URL(String(u instanceof Request ? u.url : u)).pathname; return p.startsWith('/data/catalog') ? new Response(JSON.stringify(catalogue)) : p === '/display/' ? new Response(PAGE, { headers: { 'content-type': 'text/html' } }) : new Response('nope', { status: 404 }); } }, ...extra }) as any;
const waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
async function call(e: any, path: string, o: { method?: string; body?: unknown; owner?: boolean; headers?: Record<string, string>; ip?: string } = {}) {
  const req = new Request('https://shop.test' + path, { method: o.method || 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '10.0.0.1', ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}), ...(o.headers || {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) });
  const r = await workshop(req, e, ctx, new URL(req.url));
  return { status: r.status, json: await r.json() as any };
}

test('TV links: 26 characters without look-alikes, 8 long, grouped in fours, forgiving input', () => {
  assert.equal(new Set(LINK_ALPHABET).size, 26);
  for (const c of '01OILBSUVZ') assert.ok(!LINK_ALPHABET.includes(c), c);
  const seen: Record<string, number> = {};
  for (let i = 0; i < 3000; i++) { const c = newLinkCode(); assert.equal(c.length, LINK_LENGTH); assert.equal(normalizeLink(c), c); for (const ch of c) seen[ch] = (seen[ch] || 0) + 1; }
  // every character is used, none much more than another (24,000 draws, about 923 each)
  assert.equal(Object.keys(seen).length, 26);
  assert.ok(Math.min(...Object.values(seen)) > 700 && Math.max(...Object.values(seen)) < 1150, JSON.stringify(seen));
  assert.equal(normalizeLink('k7q4-m2xp'), 'K7Q4M2XP');
  assert.equal(normalizeLink(' K7Q4 M2XP*. '), 'K7Q4M2XP', 'junk a chat app adds at the end');
  for (const bad of ['K7Q4-M2X', 'K7Q4-M2XPP', 'K7Q4-M2XO', 'K7Q4-M2X1', '', null]) assert.equal(normalizeLink(bad), '', String(bad));
  assert.equal(groupLink('K7Q4M2XP'), 'K7Q4-M2XP');
  assert.equal(displayUrl('https://shop.test/', 'K7Q4M2XP'), 'https://shop.test/display/K7Q4-M2XP');
  // the TV page (ES5, no imports) keeps the same alphabet
  assert.equal(/var ALPHABET = '([^']+)'/.exec(readFileSync('src/client/screen.ts', 'utf8'))?.[1], LINK_ALPHABET);
});

test('a link is kept only as a keyed hash and a sealed copy bound to its screen and the owner key', async () => {
  const e = env();
  const sealed = await sealLink(e, 'screen-a', 'K7Q4M2XP');
  assert.ok(sealed.startsWith('v1.') && !sealed.includes('K7Q4M2XP'));
  assert.equal(await openLink(e, 'screen-a', sealed), 'K7Q4M2XP');
  assert.equal(await openLink(e, 'screen-b', sealed), '', 'another screen cannot open it');
  assert.equal(await openLink({ ...e, ADMIN_TOKEN: 'another-owner-key-0000000000' }, 'screen-a', sealed), '', 'a new owner key retires it');
  assert.notEqual(await linkHash(e, 'K7Q4M2XP'), await linkHash({ ...e, ADMIN_TOKEN: 'another-owner-key-0000000000' }, 'K7Q4M2XP'));
});

test('owner makes a TV link, shows it again, the TV reads only the narrow payload, revoke stops it', async () => {
  const e = env();
  assert.equal((await call(e, '/api/admin/screens', { method: 'POST', body: { name: 'Télé' } })).status, 401, 'owner only');
  const made = await call(e, '/api/admin/screens', { method: 'POST', body: { name: 'Télé de l’atelier' }, owner: true });
  assert.equal(made.status, 200);
  const { id, link } = made.json;
  assert.equal(normalizeLink(link), link);
  assert.ok(!('token' in made.json), 'a TV link screen gets no second secret');
  const list = (await call(e, '/api/admin/screens', { owner: true })).json.screens;
  assert.deepEqual(list.map((s: any) => [s.name, s.has_link]), [['Télé de l’atelier', 1]]);
  assert.ok(!JSON.stringify(list).includes(link) && !/hash|enc/.test(Object.keys(list[0]).join(',')), 'the list never carries the link or its hash');
  assert.equal((await call(e, `/api/admin/screens/${id}/link`, { owner: true })).json.link, link);
  // a shop order with every private field a checkout has
  await call(e, '/api/orders', { method: 'POST', body: { number: 'LN-2026-0042', method: 'relay', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'Duvalier', email: 'camille@example.com', phone: '0611223344', address: '5 rue du Tissu', card: '4242424242424242', lines: [{ v: 'lin-test-ecru', q: 200 }] } });
  const tv = await call(e, '/api/screen/orders', { headers: { 'x-display-link': groupLink(link).toLowerCase() } });
  assert.equal(tv.status, 200);
  assert.equal(tv.json.orders.length, 1);
  const json = JSON.stringify(tv.json);
  for (const secret of ['camille@example.com', '0611223344', '5 rue du Tissu', '4242', 'Duvalier']) assert.ok(!json.includes(secret), secret);
  const ORDER_KEYS = new Set(['id', 'number', 'created_at', 'updated_at', 'status', 'ship_by', 'method', 'country', 'city', 'postcode', 'who', 'lines', 'demo', 'shipped_at', 'done_by']);
  const LINE_KEYS = new Set(['name', 'colour', 'hex', 'hex2', 'sw', 'design', 'colourNo', 'material', 'mat', 'unit', 'qty', 'split', 'widthCm', 'direction', 'rolls']);
  for (const o of tv.json.orders) { assert.deepEqual(Object.keys(o).filter(k => !ORDER_KEYS.has(k)), []); for (const l of o.lines) assert.deepEqual(Object.keys(l).filter(k => !LINE_KEYS.has(k)), []); }
  assert.equal(tv.json.orders[0].who, 'Camille D.');
  // the screen is "on air" once it read the orders
  assert.ok((await call(e, '/api/admin/screens', { owner: true })).json.screens[0].last_seen);
  // a TV link cannot change anything
  assert.equal((await call(e, `/api/staff/orders/${tv.json.orders[0].id}`, { method: 'POST', body: { status: 'shipped' }, headers: { 'x-display-link': link } })).status, 401);
  // revoke: the link stops and can no longer be shown
  await call(e, `/api/admin/screens/${id}`, { method: 'DELETE', owner: true });
  assert.equal((await call(e, '/api/screen/orders', { headers: { 'x-display-link': link } })).status, 401);
  assert.equal((await call(e, `/api/admin/screens/${id}/link`, { owner: true })).status, 404);
});

test('wrong TV links are refused, then slowed down per address', async () => {
  const e = env();
  for (let i = 0; i < 20; i++) assert.equal((await call(e, '/api/screen/orders', { headers: { 'x-display-link': newLinkCode() }, ip: '10.9.9.9' })).status, 401);
  assert.equal((await call(e, '/api/screen/orders', { headers: { 'x-display-link': newLinkCode() }, ip: '10.9.9.9' })).status, 429);
  assert.equal((await call(e, '/api/screen/orders', { headers: { 'x-display-link': 'not a code' }, ip: '10.9.9.8' })).status, 401);
});

test('a TV linked with its 6-digit code receives its TV link (and the older token)', async () => {
  const e = env();
  const p = (await call(e, '/api/screen/pair', { method: 'POST', body: {} })).json;
  assert.match(p.code, /^\d{6}$/);
  assert.equal((await call(e, `/api/screen/pair/${p.id}?s=${p.poll}`)).json.waiting, true);
  assert.equal((await call(e, '/api/admin/screens/pair', { method: 'POST', body: { code: `${p.code.slice(0, 3)} ${p.code.slice(3)}`, name: 'Salon TV' }, owner: true })).status, 200);
  const got = (await call(e, `/api/screen/pair/${p.id}?s=${p.poll}`)).json;
  assert.equal(normalizeLink(got.link), got.link);
  assert.ok(got.token.length > 20);
  assert.equal((await call(e, '/api/screen/orders', { headers: { 'x-display-link': got.link } })).status, 200);
  assert.equal((await call(e, '/api/screen/orders', { headers: { authorization: `Bearer ${got.token}` } })).status, 200);
  assert.equal((await call(e, `/api/screen/pair/${p.id}?s=${p.poll}`)).status, 404, 'the pairing is used once');
  // a code typed with a dash (« 336-248 ») links a second TV as well
  const q = (await call(e, '/api/screen/pair', { method: 'POST', body: {} })).json;
  assert.equal((await call(e, '/api/admin/screens/pair', { method: 'POST', body: { code: `${q.code.slice(0, 3)}-${q.code.slice(3)}`, name: 'Atelier' }, owner: true })).status, 200);
  assert.ok((await call(e, `/api/screen/pair/${q.id}?s=${q.poll}`)).json.link, 'the dashed code linked the TV');
});

test('the TV page at /display and /display/<link>: private headers, one path segment only', async () => {
  const e = env();
  for (const path of ['/display', '/display/', '/display/K7Q4-M2XP', '/display/k7q4m2xp*']) {
    const r = await worker.fetch(new Request('https://shop.test' + path), e, ctx);
    assert.equal(r.status, 200, path);
    assert.equal(await r.text(), PAGE);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.match(r.headers.get('x-robots-tag') || '', /noindex/);
    assert.match(r.headers.get('content-security-policy') || '', /script-src 'self'; connect-src 'self'/);
  }
  assert.equal((await displayPage(new Request('https://shop.test/display/a/b'), e, new URL('https://shop.test/display/a/b'))).status, 404);
  assert.equal((await displayPage(new Request('https://shop.test/display/', { method: 'POST' }), e, new URL('https://shop.test/display/'))).status, 405);
});

/** Source text without comments and string literals (regex literals too), to look at the syntax only. */
function code(src: string) {
  let out = '', i = 0, prev = '';
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; i++; while (i < src.length && src[i] !== q) i += src[i] === '\\' ? 2 : 1; i++; out += q === '`' ? '`' : '""'; prev = '"'; continue; }
    if (c === '/' && /[(,=:[!&|?{};]/.test(prev)) { i++; let cls = false; while (i < src.length && (src[i] !== '/' || cls)) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; } i++; while (/[a-z]/.test(src[i] || '')) i++; out += '/r/'; prev = 'r'; continue; }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}
test('the TV script is plain ES5 for old TV browsers (no arrow, let/const, template, spread, fetch, Promise…)', () => {
  const js = code(stripTypeScriptTypes(readFileSync('src/client/screen.ts', 'utf8'), { mode: 'strip' }));
  const banned: [RegExp, string][] = [[/=>/, 'arrow function'], [/\blet\b|\bconst\b/, 'let/const'], [/`/, 'template string'], [/\.\.\./, 'spread'], [/\?\.|\?\?/, 'optional chaining'], [/\bclass\b/, 'class'],
    [/\bfor\s*\([^)]*\bof\b/, 'for…of'], [/\basync\b|\bawait\b/, 'async'], [/\bfetch\s*\(/, 'fetch'], [/\bPromise\b/, 'Promise'], [/URLSearchParams/, 'URLSearchParams'], [/new (Map|Set|WeakMap)\b/, 'Map/Set'],
    [/\.(padStart|padEnd|includes|startsWith|endsWith|repeat|find|findIndex|fill|flat|flatMap)\(/, 'ES2015+ method'], [/Object\.(assign|entries|values|fromEntries)/, 'ES2015+ Object method'], [/\bimport\b|\bexport\b/, 'module syntax'],
    [/function\s*\w*\s*\([^)]*=/, 'default parameter'], [/\{\s*\w+\s*[,}]/, 'shorthand property']];
  for (const [re, what] of banned) assert.ok(!re.test(js), `${what}: ${(re.exec(js) || [''])[0]} near ${js.slice(Math.max(0, (re.exec(js)?.index || 0) - 60), (re.exec(js)?.index || 0) + 40)}`);
  assert.match(js, /XMLHttpRequest/);
});
