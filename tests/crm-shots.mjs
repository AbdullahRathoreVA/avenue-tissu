// The CRM in a real browser, against the real Worker code (scripts/serve.ts with a node:sqlite database, a THROWAWAY
// owner code made here, never .dev.vars) and a local stand-in for OpenStreetMap (no request reaches the real map).
// It seeds leads through the shop's own doors (newsletter, contact form with a consented visit, a chat that left an
// e-mail), adds leads by hand, searches the lead finder, runs the daily finder, writes a campaign, then signs in as the
// owner and screenshots every CRM screen on a desktop and a 390 px phone, in English and in French, with axe checks,
// no sideways scrolling and no English left on the French screens. Shop side: the Help page's contact form and the
// unsubscribe page. Checks are printed as PASS/FAIL.
// Run: PW_MODULE=D:/projects/gridline-sports/node_modules/playwright/index.mjs [AXE=.../axe.min.js] node tests/crm-shots.mjs
// Env: SHOTS_PORT (default 8802), SHOTS_DIR (default D:/.tmp/linore-shots-crm).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const AXE = process.env.AXE && existsSync(process.env.AXE) ? readFileSync(process.env.AXE, 'utf8') : null;
const PORT = Number(process.env.SHOTS_PORT || 8802), BASE = `http://localhost:${PORT}`, DIR = process.env.SHOTS_DIR || 'D:/.tmp/linore-shots-crm';
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
const OWNER = `crm-owner-${randomBytes(12).toString('hex')}`;

// ---------- a local stand-in for Overpass and Nominatim (fictional businesses) ----------
let mapCalls = 0, osmIds = 100;
const biz = (name, tags) => ({ type: 'node', id: ++osmIds, lat: 45.76 + osmIds / 1e4, lon: 4.83, tags: { name, 'addr:city': 'Lyon', 'addr:postcode': '69002', ...tags } });
let ELEMENTS = [
  biz('Atelier Fil d’Or', { craft: 'dressmaker', email: 'contact@fildor.example', phone: '04 78 00 11 22', website: 'https://fildor.example', 'addr:street': 'Rue Mercière', 'addr:housenumber': '12' }),
  biz('Retouche Express Bellecour', { shop: 'tailor', phone: '04 78 33 44 55' }),
  biz('Mercerie des Canuts', { shop: 'haberdashery', website: 'https://canuts.example' }),
  biz('Couture & Cie', { craft: 'dressmaker' }),
  biz('Cours de couture La Bobine', { amenity: 'community_centre', email: 'info@bobine.example' }),
];
const osm = createServer((req, res) => {
  mapCalls++;
  res.writeHead(200, { 'content-type': 'application/json' });
  if (req.url.startsWith('/overpass')) return res.end(JSON.stringify({ elements: ELEMENTS }));
  res.end(JSON.stringify([{ lat: '45.764', lon: '4.8357', name: 'Lyon', address: { city: 'Lyon', country: 'France', country_code: 'fr' } }]));
});
await new Promise(r => osm.listen(0, r));
const OSM_BASE = `http://localhost:${osm.address().port}`;
const DB_FILE = `${DIR}/crm.sqlite`;
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), 'dist'], { stdio: 'ignore', env: { ...process.env, SERVE_OWNER_CODE: OWNER, SERVE_DB: DB_FILE, SERVE_OSM_OVERPASS: `${OSM_BASE}/overpass`, SERVE_OSM_NOMINATIM: `${OSM_BASE}/nominatim` } });
const results = [];
const check = async (name, fn) => { try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body, auth, geo, ip } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(geo ? { 'x-test-geo': geo } : {}), 'cf-connecting-ip': ip || `10.1.0.${Math.floor(Math.random() * 250)}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
for (let i = 0; i < 40; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 250)); }
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// ---------- seed (all fictional) ----------
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8'));
const pub = cat.products.filter(p => p.status === 'published');
let finderLead = '', formLead = '';
await check('seed: newsletter, contact form with a visit, a chat with an e-mail, leads by hand, a finder search, a campaign', async () => {
  const W = 'J’accepte de recevoir la lettre d’Avenue Tissu. Désinscription en un clic à tout moment.';
  for (const [email, geo, lang] of [['camille.demo@example.fr', 'FR/Paris', 'fr'], ['jonas.demo@example.de', 'DE/Berlin', 'de'], ['ines.demo@example.be', 'BE/Bruxelles', 'fr']]) {
    const r = await api('/api/newsletter', { method: 'POST', geo, body: { email, consent: true, wording: W, lang, page: '/fr/' } });
    if (r.status !== 200) throw new Error(`newsletter ${r.status}`);
  }
  const sid = 'visit-crm-shot-01';
  for (const [kind, path, label] of [['page_view', '/fr/', ''], ['view_item', `/fr/tissu/${pub[0].id}/`, pub[0].name.fr], ['view_item', `/fr/tissu/${pub[1].id}/`, pub[1].name.fr], ['add_to_cart', `/fr/tissu/${pub[1].id}/`, pub[1].name.fr]])
    await api('/api/analytics/visit', { method: 'POST', geo: 'FR/Lyon', body: { consent: 'analytics', kind, path, label, first: kind === 'page_view', sid, device: 'phone', channel: 'social' } });
  const c = await api('/api/contact', { method: 'POST', geo: 'FR', body: { name: 'Nadia Benali', company: 'Atelier Nadia', email: 'nadia.demo@example.fr', phone: '06 11 22 33 44', who: 'pro', topic: 'quote', message: 'Bonjour, je cherche 40 m de viscose imprimée pour une petite série de robes. Quel prix à partir de 40 m ?', lang: 'fr', sid, ms: 15000 } });
  if (c.status !== 200) throw new Error(`contact ${c.status}`);
  await api('/api/chat', { method: 'POST', geo: 'BE/Liège', body: { lang: 'fr', sid: 'visit-crm-shot-02', page: '/fr/', messages: [{ role: 'user', content: 'Avez-vous du lin lavé ? Répondez-moi à lou.demo@example.be' }] } });
  const leads = [
    { name: 'Fatima', phone: '06 12 34 56 78', city: 'Roubaix', country: 'FR', origin: 'whatsapp', notes: 'Veut 6 m de wax pour une robe de mariée, budget 60 €.', followUp: day(-2), stage: 'interested' },
    { name: 'Marc Dubois', company: 'Théâtre des Célestins (atelier costumes)', email: 'costumes.demo@example.fr', city: 'Lyon', country: 'FR', origin: 'fair', kind: 'business', notes: 'Rencontré au salon Aiguille en fête : costumes pour février.', followUp: day(0), stage: 'contacted' },
    { name: 'Sophie', phone: '+32 470 12 34 56', city: 'Bruxelles', country: 'BE', origin: 'shop_visit', notes: 'Cherche un velours vert pour un manteau.', followUp: day(3) },
    { name: 'Yasmine', phone: '07 88 77 66 55', city: 'Lille', country: 'FR', origin: 'referral', notes: 'Recommandée par Fatima.', stage: 'customer' },
  ];
  for (const l of leads) { const r = await api('/api/admin/crm/leads', { method: 'POST', auth: OWNER, body: l }); if (r.status !== 200) throw new Error(`lead ${r.status} ${JSON.stringify(r.json)}`); }
  const s = await api('/api/admin/crm/finder/search', { method: 'POST', auth: OWNER, body: { place: 'Lyon', radius: 10, kinds: ['dressmakers', 'alterations', 'workshops', 'haberdashery'], save: true } });
  if (s.status !== 200) throw new Error(`finder ${s.status} ${JSON.stringify(s.json)}`);
  const saved = await api('/api/admin/crm/finder/candidates', { method: 'POST', auth: OWNER, body: { osm: s.json.results[0].osm, action: 'save' } });
  finderLead = saved.json.lead;
  await api('/api/admin/crm/finder/candidates', { method: 'POST', auth: OWNER, body: { osm: s.json.results.at(-1).osm, action: 'dismiss' } });
  const all = (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads;
  formLead = all.find(l => l.email === 'nadia.demo@example.fr').id;
  await api('/api/admin/crm/settings', { method: 'PUT', auth: OWNER, body: { name: 'Avenue Tissu', email: 'bonjour@avenuetissu.example', address: '[ADRESSE À FOURNIR]', legalName: '[RAISON SOCIALE À FOURNIR]' } });
  await api('/api/admin/crm/campaigns', { method: 'POST', auth: OWNER, body: { name: 'Tissus de Noël 2026', kind: 'newsletter', subject: { fr: 'Les tissus de Noël sont arrivés', en: 'Christmas fabrics are here' }, body: { fr: 'Bonjour,\n\nvelours, satins et paillettes : nos tissus de fête sont en ligne.\nBelle couture !', en: 'Hello,\n\nvelvet, satin and sequins: our party fabrics are online.\nHappy sewing!' } } });
  return `${all.length} leads, ${s.json.results.length} businesses found (source ${s.json.source}), ${mapCalls} map calls to the stand-in`;
});
await check('daily finder: a new business on the map waits for review; nothing contacts anyone', async () => {
  ELEMENTS = [...ELEMENTS, biz('Atelier Costumes Croix-Rousse', { craft: 'dressmaker', email: 'bonjour@croixrousse.example' }), biz('Mercerie Saint-Jean', { shop: 'haberdashery', phone: '04 72 00 00 00' })];
  const { d1 } = await import('../scripts/d1-local.ts');
  const { dailyFinder } = await import('../src/worker/finder.ts');
  const db = d1(DB_FILE);
  await db.prepare("UPDATE crm_searches SET last_run = '2026-01-01T00:00:00.000Z'").bind().run();
  await db.prepare("DELETE FROM crm_search_cache WHERE id LIKE 'find:%'").bind().run();
  const before = mapCalls, real = globalThis.fetch;
  globalThis.fetch = (u, i) => { if (!String(u).startsWith(OSM_BASE)) throw new Error(`outside call ${u}`); return real(u, i); };
  try {
    const r = await dailyFinder({ DB: db, OSM_OVERPASS_URL: `${OSM_BASE}/overpass`, OSM_NOMINATIM_URL: `${OSM_BASE}/nominatim` });
    if (r.found !== 2) throw new Error(JSON.stringify(r));
    return `${r.found} new waiting, ${mapCalls - before} map call`;
  } finally { globalThis.fetch = real; }
});

const browser = await pw.chromium.launch({ channel: 'chrome' });
const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.bunny|Failed to load resource|favicon/.test(m.text())) errs.push(m.text()); }); return errs; };
// the shop's header search (#q, not CRM code) gets aria-expanded without role=combobox after any click: reported to the storefront owner
const axe = async (page, label, exclude = []) => {
  if (!AXE) return '';
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async x => (await window.axe.run({ exclude: x.map(s => [s]) }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(x => `${x.id}(${x.nodes.length}: ${x.nodes[0]?.target?.join(' ')})`), exclude);
  if (v.length) throw new Error(`${label} axe: ${v.join(', ')}`);
  return 'axe 0';
};
const flat = async page => { const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1] + 1) throw new Error(`sideways scroll ${w[0]} > ${w[1]}`); };
const EN = /\b(Leads|Search|Status|Open|Save|Add a lead|Follow up|Contacted|Interested|Customer|Not interested|Lead finder|Find businesses|Waiting for your review|Daily searches|Campaigns|Preview|Sending is off|Export|Sender identity|Unsubscribes|Visit journey|First message|History|Marketing e-mails|Delete this lead|Copy the message|Who will receive it|businesses found|searches left)\b/;

async function owner(viewport, lang, tag) {
  const ctx = await browser.newContext({ viewport, locale: lang === 'fr' ? 'fr-FR' : 'en-GB', ...(viewport.width < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(l => { localStorage.setItem('linore.adminLang', l); }, lang);
  const page = await ctx.newPage(), errs = errorsOf(page);
  page.on('dialog', d => d.accept());
  await page.goto(`${BASE}/admin/`); await page.fill('input[name=pin]', OWNER); await page.locator('[data-login] button').click();
  await page.waitForSelector('.live-grid, main h1', { timeout: 15000 });
  const go = async (hash, sel) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 15000 }); await page.waitForTimeout(350); };
  const shot = async name => page.screenshot({ path: `${DIR}/${tag}-${name}.png`, fullPage: true });
  const french = async label => { if (lang !== 'fr') return; const lines = (await page.locator('main').innerText()).split('\n').filter(l => EN.test(l.replace(/Zoho Campaigns/g, ''))); if (lines.length) throw new Error(`${label}: English left: ${lines.slice(0, 3).join(' | ')}`); };
  return { ctx, page, errs, go, shot, french };
}

for (const [viewport, lang, tag] of [[{ width: 1366, height: 900 }, 'en', 'desk-en'], [{ width: 390, height: 844 }, 'en', 'phone-en'], [{ width: 1366, height: 900 }, 'fr', 'desk-fr'], [{ width: 390, height: 844 }, 'fr', 'phone-fr']]) {
  const o = await owner(viewport, lang, tag);
  await check(`${tag}: Leads and quotes (filters, due follow-ups, sources, quick status)`, async () => {
    await o.go('#/crm', '.lead-list .lead'); await o.shot('01-leads'); await flat(o.page); await o.french('leads');
    const n = await o.page.locator('.lead').count(), dueShown = await o.page.locator('.lead.is-due').count();
    if (n < 7) throw new Error(`only ${n} leads`);
    await o.page.locator('[data-filter=due]').first().click(); await o.page.waitForTimeout(200);
    const due = await o.page.locator('.lead').count();
    await o.page.locator('[data-chips] [data-filter=""]').click();
    return `${n} leads, ${dueShown} due shown, filter due → ${due} · ${await axe(o.page, 'leads')}`;
  });
  await check(`${tag}: Add a lead form (WhatsApp, e-mail optional, permission needs how and when)`, async () => {
    await o.page.locator('[data-add]').click(); await o.page.waitForSelector('#lead-add:not([hidden])');
    await o.page.fill('#lead-add input[name=name]', 'Awa'); await o.page.fill('#lead-add input[name=phone]', '06 55 44 33 22');
    await o.page.locator('#lead-add input[name=optin]').check();
    await o.page.locator('#lead-add button.btn:not(.ghost)').click(); await o.page.waitForTimeout(250);
    const msg = await o.page.locator('[data-add-msg]').innerText();
    if (!msg.trim()) throw new Error('no message when the permission has no how and when');
    await o.page.locator('#lead-add').screenshot({ path: `${DIR}/${tag}-02-add-form.png` });
    await o.page.locator('#lead-add input[name=optin]').uncheck();
    await o.page.locator('#lead-add button.btn:not(.ghost)').click(); await o.page.waitForSelector('.lead-page', { timeout: 15000 });
    return `refused: “${msg.trim().slice(0, 60)}”, then saved and opened`;
  });
  await check(`${tag}: a lead from the contact form (message, visit journey, permission)`, async () => {
    await o.go(`#/crm/${formLead}`, '.lead-page'); await o.page.waitForSelector('[data-journey-box] .facts', { timeout: 15000 });
    await o.shot('03-lead-form'); await flat(o.page); await o.french('lead page');
    const t = await o.page.locator('main').innerText();
    if (!/40 m de viscose/.test(t)) throw new Error('message missing');
    return `journey shown · ${await axe(o.page, 'lead')}`;
  });
  await check(`${tag}: a business from the lead finder (ready first message, country rule)`, async () => {
    await o.go(`#/crm/${finderLead}`, '[data-first] [data-fm-body]'); await o.shot('04-lead-finder');
    const body = await o.page.locator('[data-fm-body]').inputValue();
    if (!/OpenStreetMap/.test(body) || !/STOP/.test(body)) throw new Error('first message without source or opt-out');
    await o.french('finder lead');
    return `${body.split('\n').length} lines, ${await o.page.locator('[data-fm-open] a').count()} open buttons · ${await axe(o.page, 'finder lead')}`;
  });
  await check(`${tag}: Lead finder (search, results, waiting for review, daily searches)`, async () => {
    await o.go('#/finder', '[data-find]');
    await o.page.fill('[data-find] input[name=place]', 'Lyon'); await o.page.locator('[data-find] button.btn').click();
    await o.page.waitForSelector('[data-results] .cand', { timeout: 30000 }); await o.page.waitForTimeout(300);
    await o.shot('05-finder'); await flat(o.page); await o.french('finder');
    const results = await o.page.locator('[data-results] .cand').count(), waiting = await o.page.locator('[data-waiting] .cand').count();
    return `${results} results (cache), ${waiting} waiting · ${await axe(o.page, 'finder')}`;
  });
  await check(`${tag}: E-mail campaigns (sending off, preview, audience, sender identity)`, async () => {
    await o.go('#/marketing', '.camp-list a'); await o.page.locator('.camp-list a').first().click();
    await o.page.waitForSelector('[data-audience] .big', { timeout: 15000 }); await o.page.waitForTimeout(250);
    await o.shot('06-campaigns'); await flat(o.page); await o.french('campaigns');
    if (!(await o.page.locator('button[aria-describedby=send-why][disabled]').count())) throw new Error('Send is not disabled');
    const big = await o.page.locator('[data-audience] .big').innerText();
    return `${big.replace(/\s+/g, ' ')} · ${await axe(o.page, 'campaigns')}`;
  });
  await check(`${tag}: Interested visitors in the CRM menu`, async () => {
    await o.go('#/visitors', '[data-interested] table, [data-interested] .muted'); await o.page.waitForTimeout(400);
    await o.shot('07-visitors'); await flat(o.page);
    return await axe(o.page, 'visitors');
  });
  await check(`${tag}: no page errors`, async () => { if (o.errs.length) throw new Error(o.errs.slice(0, 2).join(' | ')); });
  await o.ctx.close();
}

// ---------- the shop ----------
for (const [viewport, tag] of [[{ width: 1366, height: 900 }, 'shop-desk'], [{ width: 390, height: 844 }, 'shop-phone']]) {
  const ctx = await browser.newContext({ viewport, locale: 'fr-FR', ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; localStorage.setItem('linore.consent', '{"v":1,"analytics":false,"marketing":false,"at":"2026-12-02"}'); });
  const page = await ctx.newPage(), errs = errorsOf(page);
  await check(`${tag}: Help page contact form → a lead with the message`, async () => {
    await page.goto(`${BASE}/fr/aide/#contact`); await page.waitForSelector('[data-contact]');
    await page.locator('[data-contact]').scrollIntoViewIfNeeded();
    await page.locator('[data-contact] button[type=submit]').click(); await page.waitForTimeout(400);
    const need = await page.locator('[data-contact] .form-msg').innerText();
    await page.fill('#cf-name', `Client ${tag}`); await page.fill('#cf-email', `${tag}.demo@example.fr`);
    await page.locator('input[name=who][value=pro]').check(); await page.fill('#cf-company', 'Atelier Démo');
    await page.fill('#cf-message', 'Bonjour, avez-vous ce tissu en 3 coloris pour mon atelier ?');
    await page.waitForTimeout(2100);
    await page.locator('[data-contact]').screenshot({ path: `${DIR}/${tag}-08-contact-form.png` });
    await page.locator('[data-contact] button[type=submit]').click();
    await page.waitForFunction(() => /Merci/.test(document.querySelector('[data-contact] .form-msg')?.textContent || ''), null, { timeout: 10000 });
    const leads = (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads;
    const l = leads.find(x => x.email === `${tag}.demo@example.fr`);
    if (!l || l.kind !== 'business' || l.origin !== 'website_form') throw new Error(JSON.stringify(l));
    await flat(page);
    return `empty form said “${need.slice(0, 50)}”; lead saved as a business · ${await axe(page, 'help', ['#q'])}`;
  });
  await check(`${tag}: no page errors`, async () => { if (errs.length) throw new Error(errs.slice(0, 2).join(' | ')); });
  await ctx.close();
}
await check('unsubscribe page from an exported link (one click, in the recipient’s language)', async () => {
  const camps = (await api('/api/admin/crm/campaigns', { auth: OWNER })).json.campaigns;
  const a = (await api(`/api/admin/crm/campaigns/${camps[0].id}/audience?links=1`, { auth: OWNER })).json;
  const link = a.included[0].unsubscribe;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(link); await page.screenshot({ path: `${DIR}/09-unsubscribe.png` });
  await page.locator('button[type=submit]').click(); await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/10-unsubscribed.png` });
  const t = await page.locator('main').innerText();
  const after = (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads.find(l => l.email === a.included[0].email);
  if (!after.suppressed) throw new Error('still subscribed');
  await ctx.close();
  return `${a.included.length} in the export; “${t.split('\n').pop().slice(0, 60)}”`;
});

await browser.close(); server.kill(); osm.close();
console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed · screenshots in ${DIR}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
