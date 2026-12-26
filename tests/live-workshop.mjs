// The live workshop end to end, against the real worker (local: wrangler dev with a throwaway owner key, PIN and VAPID
// pair, and a local database; never .dev.vars). A staff code is created, a visitor orders in the shop, the order reaches
// the staff page and the TV (linked with its pairing code at /display, which then moves to its own TV link), staff move
// it along and the TV follows, a ticket prints with the design and colour numbers. TV links: made by the owner, opened
// on any browser with nothing else to do, shown again (sealed copy opened in the real runtime), narrow payload, revoked.
// The staff phone app: /equipe/ with its manifest and service worker, 30 days on a phone, alert subscriptions per person
// (no push is ever sent here: no order changes while a test subscription exists), gone with a new code. Removed staff
// and wrong codes are refused.
// Run: BASE=http://localhost:8792 KEY=<test owner key> [OWNER_PIN=<test pin>] [VAPID_PUBLIC=<test public key>]
//      PW_MODULE=.../playwright/index.mjs node tests/live-workshop.mjs
// with SITE_MODE=demo in wrangler dev's throwaway env file (a demonstration server: the test orders need it).
import { pathToFileURL } from 'node:url';
import { pinLang } from './lang-pin.mjs';

const BASE = process.env.BASE || 'http://localhost:8787', KEY = process.env.KEY, OWNER_PIN = process.env.OWNER_PIN || '', VAPID_PUBLIC = process.env.VAPID_PUBLIC || '';
const pw = await import(pathToFileURL(process.env.PW_MODULE || 'D:/projects/gridline-sports/node_modules/playwright/index.mjs').href);
if (!KEY) throw new Error('KEY (the owner key of this worker) is needed');
const results = [];
const check = async (name, fn) => { try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body, auth, headers = {} } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, headers: r.headers, json: await r.json().catch(() => ({})) };
};
const until = async (fn, ms = 25000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 700)); } };
const PRIVATE = /live@example|0611223344|5 rue|@|\bphone\b|\bstreet\b|address|payment|email/i;

let pin = '', staffId = '', session = '', number = '', tvLink = '';
const b = pinLang(await pw.chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge' }));
const shop = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });
await shop.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; localStorage.setItem('linore.consent', '{"v":1,"analytics":false,"marketing":false,"at":"2026-11-30"}'); });

// The test orders and the shop's simulated checkout answer only on a demonstration server (src/worker/site-mode.ts): a
// real shop has no POST /api/orders (404), a demonstration server refuses this empty order (400). Nothing is created.
if ((await api('/api/orders', { method: 'POST', body: {} })).status === 404) throw new Error('This Worker runs as the real shop: start wrangler dev with SITE_MODE=demo in its throwaway env file.');
await check('worker and database up', async () => { const r = await api('/api/health'); if (!r.json.workshop) throw new Error(JSON.stringify(r.json)); return 'workshop on'; });
if (OWNER_PIN) await check('owner PIN opens an owner session in the real runtime; the 2026 demo code never does', async () => {
  const sign = pinValue => api('/api/admin/session', { method: 'POST', body: { pin: pinValue }, headers: { origin: BASE } });
  const demo = await sign('2026'), ok = await sign(OWNER_PIN);
  if (demo.status !== 401 || ok.status !== 200 || !/HttpOnly/i.test(ok.headers.get('set-cookie') || '')) throw new Error(`2026 → ${demo.status}, PIN → ${ok.status}`);
  const cookie = (ok.headers.get('set-cookie') || '').split(';')[0];
  const r = await api('/api/admin/screens', { headers: { cookie, origin: BASE } });
  const cross = await api('/api/admin/screens', { headers: { cookie, origin: 'https://evil.example' } });
  if (r.status !== 200 || cross.status !== 401) throw new Error(`same site ${r.status}, other site ${cross.status}`);
  return 'session cookie works on this site only';
});
await check('owner creates a staff code; the PIN is shown once and never listed', async () => {
  const r = await api('/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' }, auth: KEY });
  if (r.status !== 200 || !/^\d{6}$/.test(r.json.pin)) throw new Error(JSON.stringify(r.json));
  pin = r.json.pin; staffId = r.json.id;
  const l = await api('/api/admin/staff', { auth: KEY });
  if (JSON.stringify(l.json).includes(pin) || JSON.stringify(l.json).includes('pin_hash')) throw new Error('code or hash listed');
  return `${l.json.staff.length} staff`;
});
await check('without the owner key nothing of the team is reachable', async () => {
  for (const [p, m] of [['/api/admin/staff', 'GET'], ['/api/admin/screens', 'GET'], ['/api/admin/screens', 'POST'], ['/api/admin/screens/test', 'POST'], ['/api/admin/screens/0f8fad5b-d9cb-469f-a165-70867728950e/link', 'GET'], ['/api/staff/orders', 'GET'], ['/api/screen/orders', 'GET'], ['/api/staff/push', 'GET']]) {
    const r = await api(p, { method: m, ...(m === 'POST' ? { body: {} } : {}), auth: m === 'GET' && p.includes('staff/') ? 'not-a-real-session-token-123456' : undefined });
    if (r.status !== 401) throw new Error(`${m} ${p} → ${r.status}`);
  }
});
await check('staff sign in with their code and get their name: 30 days on the phone app, 12 hours otherwise', async () => {
  const short = await api('/api/staff/login', { method: 'POST', body: { pin } });
  const r = await api('/api/staff/login', { method: 'POST', body: { pin, remember: true } });
  if (r.status !== 200 || r.json.name !== 'Adam' || !r.json.token) throw new Error(JSON.stringify(r.json));
  const days = (Date.parse(r.json.expires) - Date.now()) / 864e5, hours = (Date.parse(short.json.expires) - Date.now()) / 36e5;
  if (Math.round(days) !== 30 || Math.round(hours) !== 12) throw new Error(`phone ${days} days, other ${hours} hours`);
  session = r.json.token; return `${r.json.name} · ${r.json.role} · phone 30 days, elsewhere 12 h`;
});
await check('a visitor orders in the shop; the order reaches the live workshop with design and colour numbers', async () => {
  const p = await shop.newPage();
  await p.goto(`${BASE}/fr/tissu/lin-lave-dune/`); await p.waitForSelector('[data-add]'); await p.click('[data-add]'); await p.waitForTimeout(400);
  await p.goto(await p.evaluate(() => document.querySelector('.cart-btn').href)); await p.click('.sum a.btn-wide'); await p.waitForSelector('[data-co]');
  for (const [k, v] of [['email', 'live@example.com'], ['first', 'Camille'], ['last', 'Test'], ['address', '5 rue du Tissu'], ['postcode', '69003'], ['city', 'Lyon'], ['phone', '0611223344']]) await p.fill(`#${k}`, v);
  await p.click('button[data-pay]'); await p.waitForSelector('.inv-sent', { timeout: 15000 });
  const shopNo = (await p.locator('[data-app-root] h2').innerText()).match(/LN-\d{4}-\d+/)[0];
  // the newest workshop order with that number (another demo browser may have used it: then it carries a suffix)
  const o = await until(async () => (await api('/api/staff/orders', { auth: session })).json.orders?.filter(x => x.number === shopNo || x.number.startsWith(`${shopNo}-`)).sort((a, c) => c.created_at.localeCompare(a.created_at))[0]);
  number = o.number;
  if (o.who !== 'Camille T.' || o.city !== 'Lyon' || !o.lines[0].design || !o.lines[0].colourNo) throw new Error(JSON.stringify(o).slice(0, 200));
  if (/live@example|0611223344|5 rue/.test(JSON.stringify(o))) throw new Error('private data stored');
  return `${number}${number !== shopNo ? ` (shop number ${shopNo} was taken)` : ''} · design ${o.lines[0].design} · colour ${o.lines[0].colourNo}`;
});
const tvCtx = await b.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
const tv = await tvCtx.newPage();
await check('a TV at /display shows a 6-digit code; typed in the back office, the TV moves to its own TV link and shows the order', async () => {
  await tv.goto(`${BASE}/display`); await tv.waitForSelector('.pair.on .code', { timeout: 15000 });
  const code = (await tv.locator('.pair .code').innerText()).replace(/\D/g, '');
  const r = await api('/api/admin/screens/pair', { method: 'POST', body: { code, name: 'Télé test' }, auth: KEY });
  if (r.status !== 200) throw new Error(JSON.stringify(r.json));
  await tv.waitForURL(/\/display\/[2-9A-Z]{4}-[2-9A-Z]{4}$/, { timeout: 20000 });
  tvLink = new URL(tv.url()).pathname.split('/').pop().replace('-', '');
  await tv.waitForSelector('.lt .no b', { timeout: 20000 });
  await until(async () => (await tv.locator('#latest').innerText()).includes(number), 15000);
  return `code ${code} → ${new URL(tv.url()).pathname} · order on TV`;
});
await check('staff move the order to cutting: the TV follows by itself', async () => {
  const o = (await api('/api/staff/orders', { auth: session })).json.orders.find(x => x.number === number);
  const r = await api(`/api/staff/orders/${o.id}`, { method: 'POST', body: { status: 'cutting' }, auth: session });
  if (r.status !== 200) throw new Error(JSON.stringify(r.json));
  await until(async () => (await tv.locator('.t-cut b').innerText()) !== '0', 20000);
  const after = (await api('/api/staff/orders', { auth: session })).json.orders.find(x => x.number === number);
  if (after.done_by !== 'Adam') throw new Error(`done_by ${after.done_by}`);
  return 'TV counts it in cutting';
});
await check('the TV can only read, and reads only the narrow payload (no e-mail, phone, street or payment)', async () => {
  const link = { 'x-display-link': tvLink };
  const o = (await api('/api/staff/orders', { auth: session })).json.orders[0];
  const move = await api(`/api/staff/orders/${o.id}`, { method: 'POST', body: { status: 'shipped' }, headers: link });
  const staff = await api('/api/staff/orders', { headers: link });
  if (move.status !== 401 || staff.status !== 401) throw new Error(`with a TV link: move ${move.status}, staff list ${staff.status}`);
  const r = await api('/api/screen/orders', { headers: link });
  if (r.status !== 200 || !r.json.orders.length) throw new Error(`screen read ${r.status}`);
  const keys = new Set(r.json.orders.flatMap(x => Object.keys(x)));
  for (const k of keys) if (/mail|phone|street|address|pay|ip\b|^ip$/i.test(k)) throw new Error(`field ${k} on the TV`);
  if (PRIVATE.test(JSON.stringify(r.json.orders.map(({ lines, ...rest }) => rest)))) throw new Error('private words on the TV');
  return `${r.json.orders.length} orders · fields ${[...keys].join(', ')}`;
});
await check('back office: sign in with the personal code, name at the top, live tab, ticket with design number', async () => {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/admin/`); await p.fill('input[name=pin]', pin); await p.locator('[data-login] button').click();
  await p.waitForSelector('.wk-o', { timeout: 20000 });
  const me = await p.locator('.me').innerText();
  if (!/Vous êtes : Adam/.test(me)) throw new Error(`top bar: ${me}`);
  if (!(await p.locator('main').innerText()).includes(number)) throw new Error('order not in the live tab');
  const card = p.locator('.wk-o').filter({ has: p.locator('header b', { hasText: new RegExp(`^${number}$`) }) });
  const [w] = await Promise.all([ctx.waitForEvent('page'), card.locator('[data-ticket]').click()]);
  await w.waitForLoadState(); const tk = await w.locator('.t').first().innerText();
  if (!/FICHE DE PRÉPARATION/.test(tk) || !/DESSIN \d+/.test(tk) || !/COLORIS \d+/.test(tk) || !/COUPER/.test(tk)) throw new Error(tk.slice(0, 160));
  await ctx.close(); return 'ticket ok';
});
let linkScreen = '';
await check('a TV link from the back office: any browser opens it and runs by itself; it can be shown again; private headers', async () => {
  const r = await api('/api/admin/screens', { method: 'POST', body: { name: 'Ordinateur test' }, auth: KEY });
  if (r.status !== 200 || !/^[2-9A-Z]{8}$/.test(r.json.link || '')) throw new Error(JSON.stringify(r.json));
  linkScreen = r.json.id;
  const again = await api(`/api/admin/screens/${r.json.id}/link`, { auth: KEY });
  if (again.json.link !== r.json.link) throw new Error('the sealed copy did not open to the same link');
  const grouped = `${r.json.link.slice(0, 4)}-${r.json.link.slice(4)}`;
  const page = await fetch(`${BASE}/display/${grouped}`);
  const h = Object.fromEntries(['cache-control', 'x-robots-tag', 'referrer-policy', 'content-security-policy'].map(k => [k, page.headers.get(k) || '']));
  if (page.status !== 200 || !/no-store/.test(h['cache-control']) || !/noindex/.test(h['x-robots-tag']) || h['referrer-policy'] !== 'no-referrer' || !/script-src 'self'/.test(h['content-security-policy'])) throw new Error(JSON.stringify(h));
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-GB', timezoneId: 'Europe/Brussels' }); const p = await ctx.newPage();
  // typed on a TV remote: lower case and without the dash works too
  await p.goto(`${BASE}/display/${r.json.link.toLowerCase()}`); await p.waitForSelector('.lt .no b', { timeout: 20000 });
  const status = await p.locator('#status').innerText(), buttons = await p.evaluate(() => getComputedStyle(document.getElementById('btns')).visibility);
  await ctx.close();
  if (!/Live/.test(status) || buttons !== 'hidden') throw new Error(`status "${status}", buttons ${buttons}`);
  const list = (await api('/api/admin/screens', { auth: KEY })).json.screens.find(s => s.id === r.json.id);
  if (!list.last_seen || !list.has_link) throw new Error(JSON.stringify(list));
  return `/display/${grouped} · shown again · last seen recorded`;
});
await check('the older /atelier/ address still offers the pairing code', async () => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const p = await ctx.newPage();
  await p.goto(`${BASE}/atelier/`); await p.waitForSelector('.pair.on .code', { timeout: 15000 });
  const code = (await p.locator('.pair .code').innerText()).replace(/\D/g, ''); await ctx.close();
  if (!/^\d{6}$/.test(code)) throw new Error(code);
  return `code ${code.slice(0, 3)} ${code.slice(3)}`;
});
await check('revoking a TV stops it at its next refresh (it shows a new code); its link no longer opens or shows', async () => {
  const { json } = await api('/api/admin/screens', { auth: KEY });
  const s = json.screens.find(x => x.name === 'Télé test' && !x.revoked_at);
  await api(`/api/admin/screens/${s.id}`, { method: 'DELETE', auth: KEY });
  await tv.waitForSelector('.pair.on .code', { timeout: 25000 });
  const note = await tv.locator('.pair .note').innerText();
  const read = await api('/api/screen/orders', { headers: { 'x-display-link': tvLink } }), show = await api(`/api/admin/screens/${s.id}/link`, { auth: KEY });
  if (read.status !== 401 || show.status !== 404 || !/retiré|removed/.test(note)) throw new Error(`read ${read.status}, show ${show.status}, note ${note}`);
  await api(`/api/admin/screens/${linkScreen}`, { method: 'DELETE', auth: KEY });
  return 'pairing code shown with the reason';
});
await check('a test order from the back office appears for staff', async () => {
  await api('/api/admin/screens/test', { method: 'POST', body: {}, auth: KEY });
  const o = await until(async () => (await api('/api/staff/orders', { auth: session })).json.orders.find(x => /^TEST-/.test(x.number)));
  return o.number;
});
await check('staff phone app at /equipe/ (390 px): manifest and service worker scoped to /equipe/, sign in, orders', async () => {
  const man = await (await fetch(`${BASE}/equipe/manifest.webmanifest`)).json(), sw = await fetch(`${BASE}/equipe/sw.js`);
  if (man.scope !== '/equipe/' || man.start_url !== '/equipe/' || !man.icons?.length) throw new Error(JSON.stringify(man));
  // the build stamps the release into the worker, so each release updates it on the phones
  if (!sw.ok || !/no-store/.test(sw.headers.get('cache-control') || '') || !/const VERSION = '[0-9a-f]{6,}'/.test(await sw.text())) throw new Error(`sw ${sw.status} ${sw.headers.get('cache-control')}, version not stamped`);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' }); const p = await ctx.newPage();
  await p.goto(`${BASE}/equipe/`); await p.waitForSelector('[data-login]');
  await p.fill('input[name=pin]', pin); await p.locator('[data-login] button.st-btn').click();
  await p.waitForSelector('.st-order', { timeout: 15000 });
  const scope = await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return new URL(r.scope).pathname; });
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await ctx.close();
  if (scope !== '/equipe/' || wide > 1) throw new Error(`scope ${scope}, ${wide}px sideways`);
  return 'installable app, service worker /equipe/';
});
// From here on no order changes while a subscription exists, so no push is ever sent to a real push service.
const FAKE = `https://fcm.googleapis.com/fcm/send/live-test-${Date.now()}`;
await check('phone alerts: the public key, a subscription per person, a summary with no customer in it, gone with a new code', async () => {
  const key = await api('/api/staff/push', { auth: session });
  if (key.status !== 200 || (VAPID_PUBLIC && key.json.key !== VAPID_PUBLIC)) throw new Error(JSON.stringify(key.json));
  if (!key.json.key) return 'alerts off on this worker (no VAPID keys): skipped the rest';
  const odd = await api('/api/staff/push', { method: 'POST', body: { endpoint: 'https://attacker.example/push' }, auth: session });
  if (odd.status !== 400) throw new Error(`another address accepted: ${odd.status}`);
  const sub = await api('/api/staff/push', { method: 'POST', body: { endpoint: FAKE }, auth: session });
  if (sub.status !== 200) throw new Error(JSON.stringify(sub.json));
  const phones = (await api('/api/admin/staff', { auth: KEY })).json.staff.find(s => s.id === staffId).phones;
  const alert = await api('/api/staff/alert', { method: 'POST', body: { endpoint: FAKE, lang: 'fr' } });
  if (phones !== 1 || alert.status !== 200 || alert.json.title !== 'Avenue Tissu' || !/Nouvelle commande|Commande/.test(alert.json.body)) throw new Error(`phones ${phones}, alert ${JSON.stringify(alert.json)}`);
  if (/Essai|Camille|Paris|Lyon|69003|75011/.test(alert.json.body)) throw new Error(`customer data in an alert: ${alert.json.body}`);
  const fresh = await api(`/api/admin/staff/${staffId}/pin`, { method: 'POST', body: {}, auth: KEY });
  const gone = await api('/api/staff/alert', { method: 'POST', body: { endpoint: FAKE, lang: 'fr' } });
  const old = await api('/api/staff/orders', { auth: session });
  if (!/^\d{6}$/.test(fresh.json.pin || '') || gone.status !== 404 || old.status !== 401) throw new Error(`new code ${fresh.status}, alert after ${gone.status}, old session ${old.status}`);
  pin = fresh.json.pin; session = (await api('/api/staff/login', { method: 'POST', body: { pin, remember: true } })).json.token;
  return `"${alert.json.body}" · a new code signs the phone out and forgets its alerts`;
});
await check('removing a staff member ends their session at once', async () => {
  await api(`/api/admin/staff/${staffId}`, { method: 'DELETE', auth: KEY });
  const r = await api('/api/staff/orders', { auth: session });
  if (r.status !== 401) throw new Error(`still ${r.status}`);
});
await check('wrong codes are slowed down (8 tries per 15 minutes)', async () => {
  let last = 0;
  for (let i = 0; i < 10; i++) last = (await api('/api/staff/login', { method: 'POST', body: { pin: String(100000 + i) } })).status;
  if (last !== 429) throw new Error(`after 10 wrong codes: ${last}`);
});
await b.close();
console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed`);
