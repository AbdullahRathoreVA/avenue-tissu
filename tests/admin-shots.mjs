// Admin core, TV display and staff phones in a real browser, against the real Worker code (scripts/serve.ts with a
// node:sqlite database and a THROWAWAY owner code made here; never .dev.vars). It seeds consented visits, chats with
// Lina, reviews, staff, orders and a TV link through the API, then signs in as the owner and as a staff member and
// takes screenshots: Overview live panel, Staff/PINs/TV (TV link + QR), AI chats, Client reviews, Visitors, Help,
// the TV at 1920x1080 (board, buttons shown, connection lost, pairing), the TV with JavaScript off and with modern
// APIs removed (old TV browsers), and the staff app on a 390 px phone. Checks are printed as PASS/FAIL.
// Run: PW_MODULE=D:/projects/gridline-sports/node_modules/playwright/index.mjs [AXE=.../axe.min.js] node tests/admin-shots.mjs
// Env: SHOTS_PORT (default 8802), SHOTS_DIR (default D:/.tmp/linore-shots), SHOTS_SLOW=1 also waits 2 minutes for the
// "no connection since" banner.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { webcrypto, randomBytes } from 'node:crypto';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const AXE = process.env.AXE && existsSync(process.env.AXE) ? readFileSync(process.env.AXE, 'utf8') : null;
const PORT = Number(process.env.SHOTS_PORT || 8802), BASE = `http://localhost:${PORT}`, DIR = process.env.SHOTS_DIR || 'D:/.tmp/linore-shots';
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
const OWNER = `shots-owner-${randomBytes(12).toString('hex')}`;
const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const VPUB = Buffer.from(await webcrypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'), VPRIV = (await webcrypto.subtle.exportKey('jwk', pair.privateKey)).d;
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), 'dist'], { stdio: 'ignore', env: { ...process.env, SERVE_OWNER_CODE: OWNER, SERVE_DB: `${DIR}/shots.sqlite`, SERVE_VAPID_PUBLIC: VPUB, SERVE_VAPID_PRIVATE: VPRIV } });
const results = [];
const check = async (name, fn) => { try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body, auth, geo, headers = {} } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(geo ? { 'x-test-geo': geo } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
for (let i = 0; i < 40; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 250)); }

// ---------- seed (all fictional) ----------
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8'));
const pub = cat.products.filter(p => p.status === 'published'), v = i => pub[i % pub.length].variants[0];
let pin = '', link = '', staffToken = '';
await check('seed: consented visits in five cities, chats with Lina, reviews, staff, orders, a TV link', async () => {
  const visits = [['FR/Paris', 'v-0001-paris-a', 'phone'], ['FR/Paris', 'v-0002-paris-b', 'computer'], ['FR/Lyon', 'v-0003-lyon-a', 'phone'], ['BE/Bruxelles', 'v-0004-brux-a', 'tablet'], ['DE/Berlin', 'v-0005-berl-a', 'computer'], ['FR/Roubaix', 'v-0006-roub-a', 'phone']];
  for (const [geo, sid, device] of visits) {
    const steps = [['page_view', '/fr/', ''], ['view_item', `/fr/tissu/${pub[0].id}/`, pub[0].name.fr], ['view_item', `/fr/tissu/${pub[1].id}/`, pub[1].name.fr], ['add_to_cart', `/fr/tissu/${pub[1].id}/`, pub[1].name.fr]];
    for (const [i, [kind, path, label]] of steps.entries()) if (i < 2 + (sid.endsWith('a') ? 2 : 0)) await api('/api/analytics/visit', { method: 'POST', geo, body: { consent: 'analytics', kind, path, label, first: i === 0, sid, device, channel: i % 2 ? 'social' : 'organic' } });
  }
  for (const [sid, q] of [['v-0001-paris-a', 'Bonjour, quel tissu pour une robe d’été légère ?'], ['v-0001-paris-a', 'Je peux avoir un devis pour 12 m ? camille.demo@example.com'], ['v-0004-brux-a', 'Do you ship to Belgium?']])
    await api('/api/chat', { method: 'POST', geo: 'FR/Paris', body: { lang: 'fr', sid, page: '/fr/', messages: [{ role: 'user', content: q }] } });
  const r1 = await api('/api/reviews', { method: 'POST', body: { product: pub[0].id, rating: 5, name: 'Camille', body: 'Très joli tissu, facile à coudre, la couleur est fidèle.', lang: 'fr' } });
  const r2 = await api('/api/admin/reviews', { method: 'POST', auth: OWNER, body: { product: pub[1].id, rating: 4, name: 'Nadia', body: 'Reçu vite, belle tenue au lavage.', lang: 'fr', source: 'whatsapp', consent: true, publish: true } });
  const adam = (await api('/api/admin/staff', { method: 'POST', auth: OWNER, body: { name: 'Adam', role: 'staff' } })).json;
  await api('/api/admin/staff', { method: 'POST', auth: OWNER, body: { name: 'Sara', role: 'operations' } });
  pin = adam.pin;
  for (const [i, city, pc] of [[0, 'Lyon', '69003'], [1, 'Paris', '75011'], [2, 'Lille', '59000']]) await api('/api/orders', { method: 'POST', body: { number: `LN-2026-02${10 + i}`, method: i % 2 ? 'home' : 'relay', country: 'FR', city, postcode: pc, first: ['Camille', 'Inès', 'Hugo'][i], last: 'Démo', lines: [{ v: v(i).id, q: 240 + i * 60, split: i === 0 }, ...(i === 1 ? [{ v: v(i + 3).id, q: 150 }] : [])] } });
  staffToken = (await api('/api/staff/login', { method: 'POST', body: { pin, remember: true } })).json.token;
  const orders = (await api('/api/staff/orders', { auth: staffToken })).json.orders;
  await api(`/api/staff/orders/${orders[1].id}`, { method: 'POST', auth: staffToken, body: { status: 'cutting' } });
  link = (await api('/api/admin/screens', { method: 'POST', auth: OWNER, body: { name: 'Télé de l’atelier' } })).json.link;
  if (r1.status !== 200 || r2.status !== 200 || !/^\d{6}$/.test(pin) || !link) throw new Error(JSON.stringify({ r1: r1.status, r2: r2.status, pin: !!pin, link }));
  return `staff code made, TV link ${link.slice(0, 4)}-…`;
});

const browser = await pw.chromium.launch({ channel: 'chrome' });
const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.bunny|Failed to load resource|favicon/.test(m.text())) errs.push(m.text()); }); return errs; };
const axe = async (page, label) => {
  if (!AXE) return '';
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => `${x.id}(${x.nodes.length})`));
  if (v.length) throw new Error(`${label} axe: ${v.join(', ')}`);
  return 'axe 0';
};

// ---------- the owner's back office ----------
const desk = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'en-GB' });
await desk.addInitScript(() => { localStorage.setItem('linore.adminLang', 'en'); });
const ad = await desk.newPage(); const adErrs = errorsOf(ad);
await check('owner signs in with the owner code; Overview starts with the live panel and Add a staff member', async () => {
  await ad.goto(`${BASE}/admin/`); await ad.fill('input[name=pin]', OWNER); await ad.locator('[data-login] button').click();
  await ad.waitForSelector('.live-grid', { timeout: 15000 }); await ad.waitForTimeout(400);
  await ad.screenshot({ path: `${DIR}/01-overview-live.png` });
  const t = await ad.locator('.live-grid').innerText();
  if (!/Visitors, last 30 minutes/.test(t)) throw new Error(t.slice(0, 120));
  return 'live panel shown';
});
await check('Staff, PINs and TV screen leads with TV display: link, QR code, list with on air, sign-in card', async () => {
  await ad.evaluate(() => { location.hash = '#/team'; }); await ad.waitForSelector('[data-screen-list] table', { timeout: 15000 });
  await ad.locator('[data-link] button').click(); await ad.waitForSelector('.tv-link svg');
  const url = await ad.locator('.tv-url').innerText();
  if (!/\/display\/[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(url.replace(/\s/g, ''))) throw new Error(url);
  await ad.screenshot({ path: `${DIR}/02-team-tv-link.png`, fullPage: true });
  await ad.locator('[data-staff] input[name=name]').fill('Yasmine'); await ad.locator('[data-staff] button.btn').click();
  await ad.waitForSelector('.pinbox .pin'); await ad.locator('.signin-card summary').click();
  const card = await ad.locator('[data-card]').inputValue();
  if (!card.includes('/equipe/') || !/\d{3} \d{3}/.test(card)) throw new Error(card.slice(0, 100));
  await ad.locator('.pinbox').scrollIntoViewIfNeeded(); await ad.screenshot({ path: `${DIR}/03-team-signin-card.png` });
  const shown = await ad.locator('[data-reveal]').count();
  return `${url.trim()} · ${shown} link(s) can be shown again · ${await axe(ad, 'team')}`;
});
for (const [hash, file, sel, want] of [['#/chats', '04-chats', '.chat', /Save as lead|saved as lead/], ['#/reviews', '05-reviews', '.review', /Add a review a customer sent you/], ['#/analytics', '06-visitors', '[data-city-report], .cities', /Paris/], ['#/crm', '07-leads', 'main', /Lead finder|Leads/]]) {
  await check(`owner page ${hash}`, async () => {
    await ad.evaluate(h => { location.hash = h; }, hash); await ad.waitForSelector(sel, { timeout: 15000 }); await ad.waitForTimeout(800);
    await ad.screenshot({ path: `${DIR}/${file}.png`, fullPage: hash !== '#/analytics' });
    if (hash === '#/reviews') { await ad.locator('[data-filter=all]').click(); await ad.waitForTimeout(200); await ad.screenshot({ path: `${DIR}/05b-reviews-all.png`, fullPage: true }); }
    const t = await ad.locator('main').innerText();
    if (!want.test(t)) throw new Error(`${hash}: ${t.slice(0, 160)}`);
    if (hash === '#/reviews' && !/sent by WhatsApp/.test(t)) throw new Error('the review copied in from WhatsApp is not marked');
    return file;
  });
}
await check('Visitors: cities grouped by country, interested visitors ranked, a visit journey in a dialog', async () => {
  await ad.evaluate(() => { location.hash = '#/analytics'; }); await ad.waitForSelector('[data-cities] .country', { timeout: 15000 }); await ad.waitForSelector('[data-interested] table', { timeout: 15000 });
  const cities = ad.locator('[data-cities]'), interested = ad.locator('[data-interested]');
  await cities.scrollIntoViewIfNeeded(); await cities.screenshot({ path: `${DIR}/06b-cities.png` });
  await interested.scrollIntoViewIfNeeded(); await interested.screenshot({ path: `${DIR}/06c-interested.png` });
  const t = await cities.innerText(), rows = await interested.locator('tbody tr').count();
  if (!/Paris/.test(t) || !/Lyon/.test(t) || !/Berlin/.test(t) || !rows) throw new Error(`cities ${t.slice(0, 80)} · ${rows} interested rows`);
  const names = await interested.locator('tbody tr td:first-child [data-no-tr]').allInnerTexts();
  if (new Set(names).size !== names.length) throw new Error(`two visits share a name: ${names.join(', ')}`);
  await interested.locator('[data-journey]').first().click(); await ad.waitForSelector('dialog.journey ol.steps li', { timeout: 15000 });
  await ad.locator('dialog.journey').screenshot({ path: `${DIR}/06d-journey.png` });
  const steps = await ad.locator('dialog.journey ol.steps li').count();
  await ad.locator('dialog.journey [data-close]').click();
  return `${rows} interested visits · journey of ${steps} steps`;
});
await check('Help: a question in Roman Urdu finds the staff topic (no AI here: the guide answers)', async () => {
  await ad.evaluate(() => { location.hash = '#/help'; }); await ad.waitForSelector('[data-ask]');
  await ad.fill('[data-ask] input[name=q]', 'staff ka phone par alert kaise on karun'); await ad.locator('[data-ask] button').click();
  await ad.waitForSelector('.help-answer', { timeout: 15000 });
  const t = await ad.locator('.help-answer').innerText();
  await ad.screenshot({ path: `${DIR}/08-help.png` });
  if (!/staff app|phone alerts/i.test(t)) throw new Error(t.slice(0, 200));
  return 'guide topics linked';
});
await check('the back office in French on the new screens', async () => {
  await ad.evaluate(() => { location.hash = '#/team'; }); await ad.waitForSelector('[data-screen-list] table', { timeout: 15000 });
  await ad.evaluate(() => document.querySelector('[data-alang=fr]').click()); await ad.waitForFunction(() => /Affichage TV/.test(document.querySelector('main').innerText), null, { timeout: 15000 }); await ad.waitForTimeout(600);
  const t = await ad.locator('main').innerText();
  if (!/Affichage TV/.test(t) || !/Créer un lien TV/.test(t) || /\b(Create a TV link|Your TV links|Phone alerts|Show the link)\b/.test(t)) throw new Error(t.slice(0, 200));
  await ad.screenshot({ path: `${DIR}/09-team-fr.png` });
  await ad.evaluate(() => document.querySelector('[data-alang=en]').click());
  return 'Affichage TV';
});
await check('owner phone (390 px): Staff, PINs and TV screen without sideways scroll', async () => {
  const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-GB' });
  await ph.addInitScript(() => { localStorage.setItem('linore.adminLang', 'en'); });
  const p = await ph.newPage();
  await p.goto(`${BASE}/admin/`); await p.fill('input[name=pin]', OWNER); await p.locator('[data-login] button').click(); await p.waitForSelector('.live-grid', { timeout: 15000 });
  await p.evaluate(() => { location.hash = '#/team'; }); await p.waitForSelector('[data-screen-list] table'); await p.locator('[data-link] button').click(); await p.waitForSelector('.tv-link svg');
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.screenshot({ path: `${DIR}/10-team-phone.png`, fullPage: true });
  // the Workshop page on a phone points to the staff app
  await p.evaluate(() => { location.hash = '#/workshop'; }); await p.waitForSelector('.wk-o, [data-live] .empty, [data-live] p', { timeout: 15000 });
  const hint = await p.locator('.app-hint').isVisible(), href = await p.locator('.app-hint a').getAttribute('href');
  await p.screenshot({ path: `${DIR}/10b-workshop-phone.png` });
  await ph.close();
  if (wide > 1) throw new Error(`${wide}px sideways`);
  if (!hint || href !== '/equipe/') throw new Error(`staff app hint ${hint} ${href}`);
  return 'fits · Workshop points to the staff app';
});

// ---------- the TV ----------
// bypassCSP only lets the accessibility checker in; the page's own scripts follow its strict policy anyway
const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'fr-FR', timezoneId: 'Europe/Paris', bypassCSP: true });
const tv = await tvCtx.newPage(); const tvErrs = errorsOf(tv);
const linkPath = `/display/${link.slice(0, 4)}-${link.slice(4)}`;
await check('TV link at 1920x1080: the board by itself, clock in the TV time zone, no buttons until a key', async () => {
  await tv.goto(BASE + linkPath); await tv.waitForSelector('.lt .no b', { timeout: 20000 }); await tv.waitForTimeout(1200);
  const hidden = await tv.evaluate(() => getComputedStyle(document.getElementById('btns')).visibility);
  const old = await tv.locator('#old').count();
  await tv.screenshot({ path: `${DIR}/11-tv-board.png` });
  if (hidden !== 'hidden' || old) throw new Error(`buttons ${hidden}, old sentence ${old}`);
  await tv.keyboard.press('ArrowDown'); await tv.waitForTimeout(400);
  const shown = await tv.evaluate(() => getComputedStyle(document.getElementById('btns')).visibility);
  await tv.screenshot({ path: `${DIR}/12-tv-buttons.png` });
  await tv.waitForTimeout(5600);
  const after = await tv.evaluate(() => getComputedStyle(document.getElementById('btns')).visibility);
  if (shown !== 'visible' || after !== 'hidden') throw new Error(`after a key ${shown}, 5 s later ${after}`);
  const date = await tv.locator('#date').innerText();
  return `${await tv.locator('#status').innerText()} · ${date} · ${await axe(tv, 'tv')}`;
});
await check('TV updates in place: a new order appears without reloading the page', async () => {
  await tv.evaluate(() => { window.__marker = 1; });
  await api('/api/orders', { method: 'POST', body: { number: 'LN-2026-0299', method: 'relay', country: 'FR', city: 'Nantes', postcode: '44000', first: 'Léa', last: 'Démo', lines: [{ v: v(4).id, q: 300 }] } });
  await tv.waitForFunction(() => document.getElementById('latest').textContent.includes('LN-2026-0299'), null, { timeout: 25000 });
  if (await tv.evaluate(() => window.__marker) !== 1) throw new Error('the page reloaded');
  await tv.waitForTimeout(600); await tv.screenshot({ path: `${DIR}/13-tv-new-order.png` });
  return 'new order flashed in place';
});
await check('TV loses the connection: quiet "offline since" line, then tries again by itself', async () => {
  await tv.route('**/api/screen/orders*', r => r.abort());
  await tv.waitForFunction(() => /Hors ligne depuis|Connexion perdue/.test(document.getElementById('status').textContent), null, { timeout: 25000 });
  await tv.screenshot({ path: `${DIR}/14-tv-offline.png` });
  let note = 'offline line shown';
  if (process.env.SHOTS_SLOW) {
    await tv.waitForSelector('#conn.on', { timeout: 150000 }); await tv.screenshot({ path: `${DIR}/15-tv-stale.png` }); note += ', stale banner after 2 min';
  }
  await tv.unroute('**/api/screen/orders*');
  await tv.evaluate(() => window.dispatchEvent(new Event('online')));
  await tv.waitForFunction(() => /En direct/.test(document.getElementById('status').textContent), null, { timeout: 70000 });
  return `${note}, back live`;
});
await check('TV pairing page at /display (6-digit code) and the revoked-link message', async () => {
  const p = await tvCtx.newPage();
  await p.goto(`${BASE}/display`); // this browser remembers its link: it goes straight back to it
  await p.waitForURL(/\/display\/[2-9A-Z]{4}-[2-9A-Z]{4}$/, { timeout: 10000 });
  const fresh = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'en-GB' });
  const q = await fresh.newPage();
  await q.goto(`${BASE}/display`); await q.waitForSelector('.pair.on .code', { timeout: 15000 });
  await q.screenshot({ path: `${DIR}/16-tv-pairing.png` });
  await q.goto(`${BASE}/display/AAAA-AAAA`); await q.waitForSelector('.pair.on .note', { timeout: 15000 });
  const note = await q.locator('.pair .note').innerText();
  await fresh.close(); await p.close();
  if (!/removed in the admin|mistyped/.test(note)) throw new Error(note);
  return 'code shown; wrong link explained';
});
await check('old TV browsers: with JavaScript off the page says so in words; without fetch, Intl, URLSearchParams or wake lock the board still runs', async () => {
  const off = await browser.newContext({ viewport: { width: 1280, height: 720 }, javaScriptEnabled: false });
  const a = await off.newPage(); await a.goto(BASE + linkPath);
  const sentence = await a.locator('#old').innerText();
  await a.screenshot({ path: `${DIR}/17-tv-no-javascript.png` }); await off.close();
  const bare = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'fr-FR' });
  await bare.addInitScript(() => { delete window.fetch; delete window.Intl; delete window.URLSearchParams; delete window.AudioContext; try { Object.defineProperty(navigator, 'wakeLock', { value: undefined }); } catch { /* fine */ } });
  const b = await bare.newPage(); const bErrs = errorsOf(b);
  await b.goto(BASE + linkPath); await b.waitForSelector('.lt .no b', { timeout: 20000 }); await b.waitForTimeout(800);
  await b.screenshot({ path: `${DIR}/18-tv-old-apis.png` }); await bare.close();
  if (!/trop ancien|too old/.test(sentence)) throw new Error(sentence);
  if (bErrs.length) throw new Error(bErrs[0]);
  return 'message without JavaScript; board with the old APIs only';
});

// ---------- the staff app on a phone ----------
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
const st = await phone.newPage(); const stErrs = errorsOf(st);
await check('staff phone (390 px): sign in with the code for 30 days, live orders, one-hand buttons', async () => {
  await st.goto(`${BASE}/equipe/`); await st.waitForSelector('[data-login]');
  await st.screenshot({ path: `${DIR}/19-staff-signin.png` });
  const a11y = await axe(st, 'staff sign-in');
  await st.fill('input[name=pin]', `${pin.slice(0, 3)} ${pin.slice(3)}`); await st.locator('[data-login] button.st-btn').click();
  await st.waitForSelector('.st-order', { timeout: 15000 }); await st.waitForTimeout(500);
  await st.screenshot({ path: `${DIR}/20-staff-orders.png` });
  const days = await st.evaluate(() => Math.round((Date.parse(JSON.parse(localStorage.getItem('linore.staff')).expires) - Date.now()) / 864e5));
  const wide = await st.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const small = await st.evaluate(() => [...document.querySelectorAll('.st-act button, .st-tab')].filter(b => b.getBoundingClientRect().height < 44).length);
  if (days !== 30 || wide > 1 || small) throw new Error(`days ${days}, sideways ${wide}px, ${small} small buttons`);
  return `${await st.locator('.st-order').count()} orders · signed in for ${days} days · ${a11y} · ${await axe(st, 'staff orders')}`;
});
await check('staff phone: move an order along; the TV follows', async () => {
  const before = await tv.locator('.t-cut b').innerText();
  await st.locator('.st-order.st-new [data-go]').first().click(); await st.waitForTimeout(800);
  await tv.waitForFunction(b => document.querySelector('.t-cut b').textContent !== b, before, { timeout: 25000 });
  return `TV "to cut/cutting" boxes followed (${before} → ${await tv.locator('.t-cut b').innerText()})`;
});
await check('staff phone: the menu explains alerts (iPhone note) and Home Screen; manifest and service worker in /equipe/', async () => {
  await st.locator('[data-menu]').click(); await st.waitForSelector('[data-alerts] h2'); await st.waitForTimeout(800);
  await st.screenshot({ path: `${DIR}/21-staff-menu.png`, fullPage: true });
  const t = await st.locator('#st-menu').innerText();
  const sw = await st.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/equipe/'); return r ? r.scope : ''; });
  const man = await (await fetch(`${BASE}/equipe/manifest.webmanifest`)).json();
  if (!/Alertes sur ce téléphone/.test(t) || !/Activer les alertes/.test(t)) throw new Error(t.slice(0, 200));
  if (!sw.endsWith('/equipe/') || man.scope !== '/equipe/') throw new Error(`sw ${sw}, scope ${man.scope}`);
  return `service worker scope ${new URL(sw).pathname}`;
});
await check('no page errors (owner, TV, staff phone)', async () => { const all = [...adErrs, ...tvErrs, ...stErrs]; if (all.length) throw new Error(all.slice(0, 3).join(' | ')); });
await browser.close(); server.kill();
console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed · screenshots in ${DIR}`);
