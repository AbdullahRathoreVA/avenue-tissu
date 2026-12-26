// The checks of 5 Dec 2026 on linking the workshop TV with the 6-digit code it shows at /display:
//   1  a double click on « Link the TV » sent the code twice: the second answer (« unknown code », the first had used
//      it) replaced the success with a red error; two requests at the same moment made two screens
//   2  after « TV linked » the list kept saying « not opened yet » until the page was opened again
//   3  the French Help AI named the boxes and buttons in English (« Appuyez sur Link a TV with its code »)
//   4  the help topic led with the other method (a TV link) and a search for « TV code » did not find it
//   5  the TV's French sentence broke after « (an ordinary space inside « » and before « : »)
//   6  after 30 new codes in an hour from one connection the TV said « No connection to the server »; a reload
//      always asked a new code
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { d1 } from '../scripts/d1-local.ts';
import { workshop } from '../src/worker/workshop.ts';
import { help } from '../src/worker/help.ts';
import { HELP, searchHelp } from '../src/core/help.ts';
import { pairer, screenState, follow, FOLLOW_CODE_MS } from '../src/client/tv-pair.ts';

const KEY = 'test-owner-key-tvfix-0123456789abcdef';
const env = (extra: Record<string, unknown> = {}) => ({ DB: d1(), ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response('nope', { status: 404 }) }, ...extra }) as any;
const ctx = { waitUntil: () => {} };
async function call(e: any, path: string, o: { method?: string; body?: unknown; owner?: boolean; ip?: string } = {}) {
  const req = new Request('https://shop.test' + path, { method: o.method || 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '10.0.0.1', ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) });
  const r = await workshop(req, e, ctx as any, new URL(req.url));
  return { status: r.status, headers: r.headers, json: await r.json() as any };
}

// ---------- 1. one request at a time, and the same code again keeps the success ----------
test('1: « Link the TV » sends one request at a time; the same code again keeps the success', async () => {
  const sent: string[] = [];
  let release = () => {};
  const p = pairer(code => { sent.push(code); return new Promise(ok => { release = () => ok({ ok: true, id: 'screen-1' }); }); });
  const first = p.submit('336 248', 'Workshop TV');
  assert.equal(p.busy(), true);
  assert.equal(await p.submit('336 248', 'Workshop TV'), null, 'a second press while the first runs does nothing');
  release();
  assert.deepEqual(await first, { kind: 'ok', id: 'screen-1' });
  assert.deepEqual(sent, ['336 248'], 'one request only');
  // the code typed again after it was linked (the first request used it): still a success, never « Unknown or expired code »
  const gone = pairer(async code => { if (sent.push(code) > 1) throw Object.assign(new Error('unknown code'), { status: 404 }); return { ok: true, id: 's' }; });
  sent.length = 0;
  assert.equal((await gone.submit('336248', 'TV'))?.kind, 'ok');
  assert.equal((await gone.submit('336-248', 'TV'))?.kind, 'again', 'the same digits, written another way');
  assert.equal((await gone.submit('111 222', 'TV'))?.kind, 'unknown', 'another code that the server does not know');
  const down = pairer(async () => { throw Object.assign(new Error('offline'), { status: 0 }); });
  assert.equal((await down.submit('336248', 'TV'))?.kind, 'error');
});

test('1: the server links a code once; the same code again answers « already linked », never a second screen', async () => {
  const e = env();
  const tv = await call(e, '/api/screen/pair', { method: 'POST', body: {} });
  assert.equal(tv.status, 200);
  const a = await call(e, '/api/admin/screens/pair', { method: 'POST', owner: true, body: { code: tv.json.code, name: 'TV' } });
  assert.equal(a.status, 200); assert.ok(a.json.id);
  const b = await call(e, '/api/admin/screens/pair', { method: 'POST', owner: true, body: { code: tv.json.code, name: 'TV' } });
  assert.equal(b.status, 200, 'a second click before the TV picked its link up');
  assert.equal(b.json.again, true);
  // two requests at the same moment: one screen
  const tv2 = await call(e, '/api/screen/pair', { method: 'POST', body: {} });
  const both = await Promise.all([1, 2].map(() => call(e, '/api/admin/screens/pair', { method: 'POST', owner: true, body: { code: tv2.json.code, name: 'TV 2' } })));
  assert.deepEqual(both.map(x => x.status), [200, 200]);
  const { json } = await call(e, '/api/admin/screens', { owner: true });
  assert.equal(json.screens.length, 2, JSON.stringify(json.screens.map((s: any) => s.name)));
  // the TV gets the link of the screen that was kept
  const got = await call(e, `/api/screen/pair/${tv2.json.id}?s=${tv2.json.poll}`);
  assert.equal(got.status, 200); assert.ok(got.json.link);
});

test('1: the admin page wires the guard: the button is disabled while the code is sent', () => {
  const team = readFileSync('src/client/admin-team.ts', 'utf8');
  const handler = team.slice(team.indexOf("'[data-pair]'"), team.indexOf("'[data-link]'"));
  assert.match(handler, /pairer\(|pairing\.submit\(/, 'the code form goes through the one-at-a-time sender');
  assert.match(handler, /\.disabled = true/, 'the button is disabled while it runs');
  assert.match(handler, /busy\(\)\) return/, 'Enter or a click while it runs does nothing');
});

// ---------- 2. the list follows the TV that was just linked ----------
test('2: a screen just linked here reads « linked », then « on air » once its TV calls; the list is read again by itself', async () => {
  const now = Date.parse('2026-12-05T10:00:00Z');
  assert.deepEqual(screenState({ id: 'a', last_seen: null, revoked_at: null }, now), ['not opened yet', 'warn']);
  assert.deepEqual(screenState({ id: 'a', last_seen: null, revoked_at: null }, now, true), ['linked', 'info'], 'just linked with its code');
  assert.deepEqual(screenState({ id: 'a', last_seen: '2026-12-05T09:59:00Z', revoked_at: null }, now), ['on air', 'ok']);
  assert.deepEqual(screenState({ id: 'a', last_seen: '2026-12-05T08:00:00Z', revoked_at: null }, now), ['linked', 'info']);
  assert.deepEqual(screenState({ id: 'a', last_seen: '2026-12-05T09:59:00Z', revoked_at: '2026-12-05T09:59:30Z' }, now), ['revoked', 'muted']);
  // the follow-up: read again after each pause, and stop once the TV is on air
  const waits: number[] = [], queue: (() => void)[] = [];
  let reads = 0;
  follow(async () => ++reads >= 3, FOLLOW_CODE_MS, (f, ms) => { waits.push(ms); queue.push(f); });
  for (let i = 0; i < 6 && queue.length; i++) { await queue.shift()!(); await new Promise(r => setImmediate(r)); }
  assert.equal(reads, 3, 'stops once the screen is on air');
  assert.deepEqual(waits, FOLLOW_CODE_MS.slice(0, 3));
  assert.ok(FOLLOW_CODE_MS[0] <= 5000 && FOLLOW_CODE_MS.slice(0, 3).reduce((a, b) => a + b, 0) <= 20000, 'the first reads come within seconds (the TV picks its link up within 3 s)');
  const team = readFileSync('src/client/admin-team.ts', 'utf8');
  assert.match(team, /follow(Screen)?\(/, 'the page follows the screen it just linked');
  assert.match(team, /screenState\(/);
});

// ---------- 3. the Help AI answers with the names the back office shows ----------
test('3: the Help AI gets the guide in the back office language, with the names shown on screen', async () => {
  let seen: any = null;
  const e = env({ AI: { run: async (_m: string, input: unknown) => { seen = input; return { response: 'Ouvrez Équipe, codes et écran TV, puis tapez le code dans « Relier une télé avec son code ».' }; } } });
  const ask = (body: unknown) => help(new Request('https://shop.test/api/admin/help', { method: 'POST', headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }), e);
  const r = await ask({ q: 'Comment relier la télé avec le code ?', lang: 'fr' });
  assert.equal(r.status, 200);
  const sys = seen.messages[0].content as string;
  assert.match(sys, /# Relier la télé de l’atelier/, 'the French guide');
  assert.ok(sys.includes('« Relier une télé avec son code »'), 'the box named as the French back office shows it');
  assert.doesNotMatch(sys, /keep those names in English/);
  assert.doesNotMatch(sys, /# Link the workshop TV/);
  await ask({ q: 'How do I link the TV with its code?', lang: 'en' });
  assert.match(seen.messages[0].content, /# Link the workshop TV/, 'the English guide for the English back office');
  await ask({ q: 'How do I link the TV with its code?' });
  assert.match(seen.messages[0].content, /# Link the workshop TV/, 'no language sent: English, as before');
  assert.match(readFileSync('src/client/admin-help.ts', 'utf8'), /body: \{ q, lang: alang\(\) \}/, 'the Help page sends the language it is shown in');
});

// ---------- 4. the help topic leads with the code, and the search finds it ----------
test('4: the TV topic starts with the code the TV shows, then « Or create a TV link »; « TV code » finds it', () => {
  const t = HELP.find(x => x.id === 'tv-screen')!;
  assert.match(t.summary, /\/display/); assert.match(t.summary, /6-digit code/);
  assert.match(t.steps![0], /\/display/); assert.match(t.steps![0], /6-digit code/);
  assert.ok(t.steps![1].includes('“Link a TV with its code”') && t.steps![1].includes('Link the TV'), t.steps![1]);
  assert.match(t.steps![t.steps!.length - 1], /^Or create a TV link/);
  for (const k of ['code', 'tv code', 'code télé', '6-digit code', 'pairing code']) assert.ok(t.keywords.includes(k), k);
  const first = (q: string) => searchHelp(q, 3).map(x => x.id)[0];
  for (const q of ['TV code', 'link the TV with its code', 'comment relier la télé avec le code ?', 'code télé', 'pairing code', 'code à 6 chiffres de la télé', 'ٹی وی کو کیسے جوڑوں']) assert.equal(first(q), 'tv-screen', q);
  assert.equal(first('How do I add a staff member and give them a PIN?'), 'staff-codes', 'staff codes still find their own topic');
});

// ---------- 5 and 6. the TV page itself ----------
const js = stripTypeScriptTypes(readFileSync('src/client/screen.ts', 'utf8'), { mode: 'strip' });
function tv(o: { store?: Record<string, string>; lang?: string } = {}) {
  const els: Record<string, any> = {}, reqs: any[] = [], timers: { f: () => void; ms: number }[] = [];
  const el = (id: string) => (els[id] ||= { id, innerHTML: '', textContent: '', className: '', style: {}, focus() {}, blur() {}, contains: () => false, setAttribute() {} });
  class XHR {
    method = ''; url = ''; body: unknown = null; readyState = 0; status = 0; responseText = ''; timeout = 0; onreadystatechange: any = null; ontimeout: any = null;
    open(m: string, u: string) { this.method = m; this.url = u; }
    setRequestHeader() {}
    send(b: unknown) { this.body = b; reqs.push(this); }
    respond(status: number, j: unknown) { this.readyState = 4; this.status = status; this.responseText = JSON.stringify(j); this.onreadystatechange(); }
  }
  const storage: Record<string, string> = { ...(o.store || {}) };
  const location = { pathname: '/display', search: '', hash: '', replaced: '', replace(u: string) { this.replaced = u; }, reload() {} };
  const g: any = {
    document: { getElementById: el, documentElement: { lang: '', setAttribute() {} }, body: { className: '' }, addEventListener() {}, visibilityState: 'visible', activeElement: null },
    navigator: { language: o.lang || 'fr-FR' }, location, history: { replaceState() {} }, XMLHttpRequest: XHR,
    localStorage: { getItem: (k: string) => storage[k] ?? null, setItem: (k: string, v: string) => { storage[k] = String(v); }, removeItem: (k: string) => { delete storage[k]; } },
    setTimeout: (f: () => void, ms: number) => timers.push({ f, ms }), clearTimeout() {}, setInterval: () => 0, addEventListener() {},
  };
  g.window = g;
  vm.runInNewContext(js, g);
  return { el, reqs, timers, storage, location };
}

test('5: the TV’s French keeps « », the words inside them and « : » together (no break after «)', () => {
  const t = tv();
  assert.equal(t.reqs[0].method, 'POST');
  t.reqs[0].respond(200, { id: 'pair-0001-abcd', code: '336248', poll: 'poll-secret', minutes: 10 });
  const html = t.el('pair').innerHTML as string;
  assert.ok(html.includes('336 248'));
  assert.ok(html.includes('« Équipe, codes et écran TV »'), html);
  assert.ok(html.includes('« Relier une télé avec son code » :'), html);
  // every French sentence of the TV: no ordinary space after « or before », :, ; or ?
  const frLine = readFileSync('src/client/screen.ts', 'utf8').split('\n').filter(l => /^\s+(fr: \{|tips: 'Prendre)/.test(l)).join('\n');
  assert.ok(frLine.length > 500);
  assert.doesNotMatch(frLine, /« | »| :| ;| \?/);
});

test('6: too many new codes from one connection: the TV says so, and asks again a few minutes later', () => {
  const t = tv();
  t.reqs[0].respond(429, { error: 'slow down', retry: 1800 });
  const html = t.el('pair').innerHTML as string;
  assert.doesNotMatch(html, /Pas de connexion au serveur/, 'not « no connection »: the server answered');
  assert.match(html, /Trop de nouveaux codes/);
  const wait = t.timers[t.timers.length - 1].ms;
  assert.ok(wait >= 60_000 && wait <= 300_000, `asks again after ${wait} ms`);
  assert.equal(t.reqs.length, 1, 'nothing asked at once');
  const en = tv({ lang: 'en-GB' });
  en.reqs[0].respond(429, { error: 'slow down' });
  assert.match(en.el('pair').innerHTML, /Too many new codes/);
  // a network error is still « no connection »
  const off = tv();
  off.reqs[0].respond(0, null);
  assert.match(off.el('pair').innerHTML, /Pas de connexion au serveur/);
});

test('6: a reload shows the same code again while it is valid (no new code each time)', () => {
  const t = tv();
  t.reqs[0].respond(200, { id: 'pair-0001-abcd', code: '336248', poll: 'poll-secret', minutes: 10 });
  const kept = JSON.parse(t.storage['linore.screenPair']);
  assert.equal(kept.code, '336248');
  const again = tv({ store: { 'linore.screenPair': t.storage['linore.screenPair'] } });
  assert.equal(again.reqs.length, 0, 'no new code asked');
  assert.ok(again.el('pair').innerHTML.includes('336 248'));
  again.timers[again.timers.length - 1].f();
  assert.match(again.reqs[0].url, /^\/api\/screen\/pair\/pair-0001-abcd\?s=poll-secret/);
  // linked: the kept code goes, the TV opens its link
  again.reqs[0].respond(200, { token: 'tok', link: 'K7Q4M2XP' });
  assert.equal(again.location.replaced, '/display/K7Q4-M2XP');
  assert.equal(again.storage['linore.screenPair'], undefined);
  // an expired or unknown kept code: a new one is asked
  const old = tv({ store: { 'linore.screenPair': JSON.stringify({ ...kept, until: Date.now() - 1000 }) } });
  assert.equal(old.reqs[0].method, 'POST');
  const lost = tv({ store: { 'linore.screenPair': t.storage['linore.screenPair'] } });
  lost.timers[lost.timers.length - 1].f();
  lost.reqs[0].respond(404, { error: 'unknown' });
  assert.equal(lost.reqs[1].method, 'POST', 'a kept code the server no longer knows: a new one');
});

test('6: the server says when the TV may ask again (retry and Retry-After)', async () => {
  const e = env();
  for (let i = 0; i < 30; i++) assert.equal((await call(e, '/api/screen/pair', { method: 'POST', body: {}, ip: '10.9.9.9' })).status, 200);
  const r = await call(e, '/api/screen/pair', { method: 'POST', body: {}, ip: '10.9.9.9' });
  assert.equal(r.status, 429);
  assert.ok(r.json.retry > 0 && r.json.retry <= 3600, String(r.json.retry));
  assert.equal(r.headers.get('retry-after'), String(r.json.retry));
});

test('order requests (until card payment opens): the TV shows each one with its number, town and time, and clears when none is left', () => {
  const t = tv({ store: { 'linore.screenToken': 'screen-token-0123456789' } });
  const poll = t.reqs.find(r => r.method === 'GET' && r.url.includes('/api/screen/orders'));
  assert.ok(poll, 'a linked TV asks for the orders');
  const now = new Date().toISOString();
  poll.respond(200, { orders: [], requests: [{ number: 'CMD-2612-0007', created_at: now, city: 'Lyon' }, { number: 'CMD-2612-0006', created_at: now, city: null }] });
  const banner = t.el('asks');
  assert.match(banner.className, /\bon\b/);
  assert.match(banner.innerHTML, /2 demandes de commande à rappeler/);
  assert.match(banner.innerHTML, /CMD-2612-0007<\/b> · Lyon · /);
  assert.match(banner.innerHTML, /CMD-2612-0006<\/b> · /);
  assert.doesNotMatch(banner.innerHTML, /CMD-2612-0006<\/b> · null/, 'no town: nothing printed in its place');
  assert.match(banner.innerHTML, /paiement : Paiements/);
  // the next poll: none left (both answered in the admin)
  t.timers[t.timers.length - 1].f();
  const next = t.reqs.filter(r => r.method === 'GET' && r.url.includes('/api/screen/orders')).at(-1);
  assert.notEqual(next, poll);
  next.respond(200, { orders: [], requests: [] });
  assert.equal(banner.innerHTML, '');
  assert.doesNotMatch(banner.className, /\bon\b/);
});
