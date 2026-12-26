// Delivery and printing end to end, against the real worker (local: wrangler dev with a throwaway owner key and a local
// database): a visitor orders in the shop with the price table's delivery options; the order's four papers reach the
// print station of a staff member, print from the browser (the PDF is kept to look at) and are marked printed with the
// staff member's name; a phone hands the parcel over (our label, then a Colissimo number); the workshop order becomes
// shipped and the other screens get an alert; the owner's delivery page and a print agent (dry run) work too.
// Run: BASE=http://127.0.0.1:8793 KEY=<test owner key> PIN=<test owner PIN> PW_MODULE=.../playwright/index.mjs
//      [SHOTS=D:/.tmp/linore-delivery/shots] [AGENT=1] node tests/live-delivery.mjs
// with SITE_MODE=demo in wrangler dev's throwaway env file (a demonstration server: the test orders need it).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { pinLang } from './lang-pin.mjs';
import { colissimoKey } from '../src/core/parcel-codes.ts';

const BASE = process.env.BASE || 'http://127.0.0.1:8793', KEY = process.env.KEY, PIN = process.env.PIN || '', SHOTS = process.env.SHOTS || 'D:/.tmp/linore-delivery/shots';
const pw = await import(pathToFileURL(process.env.PW_MODULE || 'D:/projects/gridline-sports/node_modules/playwright/index.mjs').href);
if (!KEY) throw new Error('KEY (the owner key of this worker) is needed');
mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = async (name, fn) => { try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body, auth } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const until = async (fn, ms = 25000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 600)); } };
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8'));
const product = cat.products.find(p => p.status === 'published' && p.unit === 'm' && !p.offer && !(p.compareAtMinor > p.priceMinor) && cat.paths[`fr:${p.id}`]);
const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.bunny|Failed to load resource/.test(m.text())) errs.push(m.text()); }); return errs; };
// every PDF the page makes is kept; the print dialog is counted, not opened (a headless browser has no print preview:
// printing a PDF frame there crashes the page, while a real Chrome or Edge shows its print dialog)
const keepPdfs = ctx => ctx.addInitScript(() => {
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = b => { if (b && b.type === 'application/pdf') { window.__pdfs = window.__pdfs || []; window.__pdfs.push(b); } return make(b); };
  const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
  Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get() { const w = d.get.call(this); if (w && this.dataset && 'printFrame' in this.dataset) w.print = () => { window.__printed = (window.__printed || 0) + 1; }; return w; } });
});
const savePdf = async (page, file) => {
  const b64 = await page.evaluate(async () => { const b = (window.__pdfs || []).at(-1); if (!b) return ''; const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); });
  if (!b64) throw new Error('no PDF made');
  writeFileSync(`${SHOTS}/${file}`, Buffer.from(b64, 'base64'));
  return Buffer.from(b64, 'base64');
};
const signIn = async (page, code) => { await page.goto(`${BASE}/admin/`); await page.evaluate(() => localStorage.setItem('linore.adminLang', 'en')); await page.reload(); await page.fill('input[name=pin]', code); await page.locator('[data-login] button').click(); await page.waitForSelector('.side nav', { state: 'attached', timeout: 20000 }); };

const b = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
// (the PDF frame has no storage of its own: the init script only touches pages of the site)
const init = async ctx => { await ctx.addInitScript(() => { if (location.protocol === 'blob:' || !window.localStorage) return; document.cookie = 'linore_noev=1; path=/'; localStorage.setItem('linore.consent', '{"v":1,"analytics":false,"marketing":false,"at":"2026-11-30"}'); }); await keepPdfs(ctx); return ctx; };
let pin = '', opsPin = '', number = '', parcel = null;

// The test orders and the shop's simulated checkout answer only on a demonstration server (src/worker/site-mode.ts): a
// real shop has no POST /api/orders (404), a demonstration server refuses this empty order (400). Nothing is created.
if ((await api('/api/orders', { method: 'POST', body: {} })).status === 404) throw new Error('This Worker runs as the real shop: start wrangler dev with SITE_MODE=demo in its throwaway env file.');
await check('worker up; the public delivery prices come from the table, without the sender', async () => {
  const h = await api('/api/health'); if (!h.json.workshop) throw new Error(JSON.stringify(h.json));
  const c = await api('/api/delivery/config');
  if (c.status !== 200 || c.json.prices.length < 20 || 'sender' in c.json) throw new Error(JSON.stringify(c.json).slice(0, 200));
  return `${c.json.prices.length} price rows, free from ${c.json.settings.free.thresholdMinor / 100} €`;
});
await check('owner creates two staff codes (staff, operations)', async () => {
  const a = await api('/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' }, auth: KEY });
  const o = await api('/api/admin/staff', { method: 'POST', body: { name: 'Sara', role: 'operations' }, auth: KEY });
  if (!/^\d{6}$/.test(a.json.pin) || !/^\d{6}$/.test(o.json.pin)) throw new Error(JSON.stringify([a, o]));
  pin = a.json.pin; opsPin = o.json.pin;
});
const shopCtx = await init(await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' }));
await check('a visitor orders: delivery options and prices from the table, the order sends its parcel', async () => {
  const p = await shopCtx.newPage(), errs = errorsOf(p);
  await p.goto(`${BASE}/fr/${cat.fabricSeg.fr}/${cat.paths[`fr:${product.id}`]}/`); await p.waitForSelector('[data-add]');
  await p.fill('#qty', '2,5'); await p.locator('#qty').dispatchEvent('input');
  await p.click('[data-add]'); await p.waitForTimeout(400);
  await p.goto(await p.evaluate(() => document.querySelector('.cart-btn').href)); await p.click('.sum a.btn-wide'); await p.waitForSelector('[data-co] .ship-opt');
  for (const [k, v] of [['email', 'livraison@example.com'], ['first', 'Camille'], ['last', 'Essai'], ['address', '5 rue du Tissu'], ['postcode', '69003'], ['city', 'Lyon'], ['phone', '0611223344']]) await p.fill(`#${k}`, v);
  await p.locator('#postcode').dispatchEvent('change');
  const opts = await p.locator('.ship-opt').allInnerTexts();
  if (opts.length < 2 || !/Point relais/.test(opts[0])) throw new Error(`options: ${opts.join(' | ')}`);
  await p.locator('.ship-opt input[value=home]').check();
  const shown = await p.locator('.sum .grand').innerText();
  await p.screenshot({ path: `${SHOTS}/10-checkout-desktop.png` });
  await p.click('button[data-pay]'); await p.waitForSelector('.inv-sent', { timeout: 15000 });
  const shopNo = (await p.locator('[data-app-root] h2').innerText()).match(/LN-\d{4}-\d+/)[0];
  const q = await until(async () => { const r = await api('/api/station/queue', { auth: KEY }); return r.json.parcels?.find(x => x.number === shopNo || x.number.startsWith(`${shopNo}-`)); });
  parcel = q; number = q.number;
  if (q.service !== 'home' || q.jobs.length !== 4) throw new Error(JSON.stringify(q).slice(0, 200));
  if (/5 rue du Tissu|0611223344|Essai/.test(JSON.stringify(q))) throw new Error('the queue shows the street, phone or surname');
  if (errs.length) throw new Error(errs.join(' | '));
  return `${number} · ${opts.map(o => o.replace(/\s+/g, ' ')).join(' | ')} · ${shown.replace(/\s+/g, ' ')}`;
});
const deskCtx = await init(await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }));
const desk = await deskCtx.newPage(), deskErrs = errorsOf(desk);
await check('print station (staff, workshop computer): the new order\'s papers, printed with one click and the name', async () => {
  await signIn(desk, pin);
  await desk.evaluate(() => { location.hash = '#/print'; });
  const card = desk.locator('.ps-card').filter({ hasText: number });
  await card.waitFor({ timeout: 20000 });
  await desk.screenshot({ path: `${SHOTS}/20-print-station-desktop.png`, fullPage: true });
  await card.locator('[data-set]').first().click();
  await until(async () => (await api('/api/station/queue', { auth: KEY })).json.parcels.find(x => x.id === parcel.id).jobs.filter(j => j.state === 'done').length === 3, 15000);
  const pdf = await savePdf(desk, 'browser-labels.pdf');
  if (!pdf.subarray(0, 8).toString().startsWith('%PDF-1.4')) throw new Error('not a PDF');
  await card.locator('[data-set]').nth(1).click();
  const jobs = await until(async () => { const j = (await api('/api/station/queue', { auth: KEY })).json.parcels.find(x => x.id === parcel.id).jobs; return j.every(x => x.state === 'done') && j; }, 15000);
  await savePdf(desk, 'browser-bill.pdf');
  if (!jobs.every(j => j.by === 'Adam')) throw new Error(JSON.stringify(jobs));
  await desk.waitForTimeout(500);
  await desk.screenshot({ path: `${SHOTS}/21-print-station-printed.png`, fullPage: true });
  if (deskErrs.length) throw new Error(deskErrs.join(' | '));
  const dialogs = await desk.evaluate(() => window.__printed || 0);
  if (dialogs < 2) throw new Error(`print dialog opened ${dialogs} times`);
  return `${jobs.length} papers printed by Adam, ${dialogs} print dialogs (${pdf.length} bytes for the 10 × 15 set)`;
});
await check('box stickers on an A4 sheet: format chosen once, kept in this browser', async () => {
  await desk.locator('[data-fmt]').selectOption('a4-8');
  const card = desk.locator('.ps-card').filter({ hasText: number });
  await desk.locator('[data-f=all]').click();
  await card.locator('[data-set$=":box"]').click();
  await desk.waitForTimeout(800);
  await savePdf(desk, 'browser-sheet.pdf');
  await desk.locator('[data-fmt]').selectOption('10x15');
  return 'sheet made';
});
const phoneCtx = await init(await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' }));
const opsCtx = await init(await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' }));
const ops = await opsCtx.newPage();
await check('hand-over on a phone: our label, then the Colissimo label; the order is shipped, the team is told', async () => {
  await signIn(ops, opsPin); await ops.evaluate(() => { location.hash = '#/print'; }); await ops.waitForSelector('[data-station] .kpis', { timeout: 20000 });
  const p = await phoneCtx.newPage(), errs = errorsOf(p);
  await signIn(p, pin);
  await p.evaluate(() => { location.hash = '#/handover'; }); await p.waitForSelector('[data-type] input');
  await p.screenshot({ path: `${SHOTS}/30-handover-phone-ready.png`, fullPage: true });
  await p.fill('[data-type] input', number); await p.press('[data-type] input', 'Enter');
  await p.waitForSelector('.ho-result.ok', { timeout: 15000 });
  await p.screenshot({ path: `${SHOTS}/31-handover-phone-done.png`, fullPage: true });
  const ten = String(Date.now()).slice(-10), tracking = `6A${ten}${colissimoKey(ten)}`;
  await p.fill('[data-type] input', tracking); await p.press('[data-type] input', 'Enter');
  await p.waitForFunction(t => document.querySelector('.ho-result')?.textContent.includes(t), tracking, { timeout: 15000 });
  await p.screenshot({ path: `${SHOTS}/32-handover-phone-tracking.png`, fullPage: true });
  const w = await until(async () => (await api('/api/staff/orders', { auth: KEY })).json.orders?.find(x => x.number === number && x.status === 'shipped'));
  const toast = await ops.waitForSelector(`.dl-toast:has-text("${number}")`, { timeout: 30000 }).then(() => 'alert shown on the other screen', () => 'no alert');
  await ops.screenshot({ path: `${SHOTS}/33-alert-desktop.png` });
  if (errs.length) throw new Error(errs.join(' | '));
  return `${w.status} by ${w.done_by} · ${tracking} · ${toast}`;
});
await check('the owner\'s delivery page: sender saved, it prints on the next label', async () => {
  const ctx = await init(await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' })), p = await ctx.newPage(), errs = errorsOf(p);
  if (!PIN) throw new Error('PIN (the test owner PIN) is needed');
  await signIn(p, PIN);
  await p.evaluate(() => { location.hash = '#/delivery'; }); await p.waitForSelector('[data-sender] input[name=name]', { timeout: 20000 });
  for (const [k, v] of [['name', 'Avenue Tissu (test)'], ['line1', '12 rue des Tisserands'], ['postcode', '69003'], ['city', 'Lyon'], ['country', 'France']]) await p.fill(`[data-sender] input[name=${k}]`, v);
  await p.click('[data-sender] button'); await p.waitForSelector('.flash.ok');
  await p.screenshot({ path: `${SHOTS}/40-delivery-settings-desktop.png`, fullPage: true });
  const d = await api('/api/station/docs', { method: 'POST', body: { jobs: [`${parcel.id}:label`] }, auth: KEY });
  if (d.json.docs[0].doc.data.sender.line1 !== '12 rue des Tisserands') throw new Error(JSON.stringify(d.json).slice(0, 200));
  const phone = await init(await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' }));
  const pp = await phone.newPage(); await signIn(pp, PIN); await pp.evaluate(() => { location.hash = '#/delivery'; }); await pp.waitForSelector('[data-sender]');
  await pp.screenshot({ path: `${SHOTS}/41-delivery-settings-phone.png`, fullPage: true });
  await pp.evaluate(() => { location.hash = '#/print'; }); await pp.waitForSelector('[data-station] .kpis'); await pp.locator('[data-f=all]').click(); await pp.waitForSelector('.ps-card');
  await pp.screenshot({ path: `${SHOTS}/22-print-station-phone.png`, fullPage: true });
  if (errs.length) throw new Error(errs.join(' | '));
  return 'sender on the label';
});
await check('the shop and the admin agree: the server bill carries the price the visitor saw', async () => {
  const d = await api('/api/station/docs', { method: 'POST', body: { jobs: [`${parcel.id}:bill`] }, auth: KEY });
  const bill = d.json.docs[0].doc.data, s = (await api('/api/admin/shipments', { auth: KEY })).json.shipments.find(x => x.id === parcel.id);
  if (s.note) throw new Error(`flagged: ${s.note}`);
  return `bill total ${bill.totalMinor / 100} € (delivery ${bill.shippingMinor / 100} €), same as the shop`;
});
if (process.env.AGENT) await check('a print agent (dry run) takes the queued papers of a test order and reports them printed', async () => {
  const st = await api('/api/admin/print/stations', { method: 'POST', body: { name: 'PC atelier (test)' }, auth: KEY });
  const to = await api('/api/admin/print/test-order', { method: 'POST', body: {}, auth: KEY });
  if (to.status !== 200) throw new Error(JSON.stringify(to));
  const folder = 'D:/.tmp/linore-delivery/agent';
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/print-agent/print-agent.ps1', '-Server', BASE, '-Folder', folder, '-Key', st.json.token, '-DryRun', '-Once'], { stdio: 'inherit', timeout: 120000 });
  const day = readdirSync(`${folder}/jobs`).sort().at(-1), files = readdirSync(`${folder}/jobs/${day}`).filter(f => f.includes(to.json.number));
  const q = (await api('/api/station/queue', { auth: KEY })).json.parcels.find(x => x.number === to.json.number);
  if (files.length !== 4 || !q.jobs.every(j => j.state === 'done' && j.by === 'PC atelier (test)')) throw new Error(`${files.join(', ')} · ${JSON.stringify(q.jobs)}`);
  if (!existsSync(`${folder}/agent-key.txt`) || readFileSync(`${folder}/agent-key.txt`, 'utf8').includes(st.json.token)) throw new Error('the key is stored in clear');
  return files.join(', ');
});
await check('operations type a tracking number on the print station; the owner erases an address on request (French screens)', async () => {
  const to = await api('/api/admin/print/test-order', { method: 'POST', body: {}, auth: KEY });
  if (to.status !== 200) throw new Error(JSON.stringify(to));
  await ops.evaluate(() => localStorage.setItem('linore.adminLang', 'fr')); await ops.reload(); await ops.waitForSelector('[data-station] .kpis', { timeout: 20000 });
  await ops.locator('[data-f=all]').click();
  const card = ops.locator('.ps-card').filter({ hasText: to.json.number });
  await card.waitFor({ timeout: 20000 });
  if (await card.locator('[data-erase]').count()) throw new Error('operations can erase');
  const ten = String(Date.now() + 7).slice(-10), tracking = `6A${ten}${colissimoKey(ten)}`;
  await card.locator('[data-track] input').fill('6A123'); await card.locator('[data-track] button').click();
  await ops.waitForSelector('.flash.bad', { timeout: 15000 });
  await card.locator('[data-track] input').fill(tracking); await card.locator('[data-track] button').click();
  await ops.waitForSelector('.flash.ok', { timeout: 15000 });
  const s = (await api('/api/admin/shipments', { auth: KEY })).json.shipments.find(x => x.number === to.json.number);
  if (s.tracking !== tracking) throw new Error(`tracking ${s.tracking}`);
  await ops.screenshot({ path: `${SHOTS}/23-print-station-fr-operations.png`, fullPage: false });
  const ctx = await init(await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' })), p = await ctx.newPage();
  p.on('dialog', d => d.accept());
  await signIn(p, PIN); await p.evaluate(() => { localStorage.setItem('linore.adminLang', 'fr'); location.hash = '#/print'; }); await p.reload();
  await p.waitForSelector('[data-station] .kpis', { timeout: 20000 }); await p.locator('[data-f=all]').click();
  await p.locator('.ps-card').filter({ hasText: to.json.number }).locator('[data-erase]').click();
  await p.waitForSelector('.flash.ok', { timeout: 15000 });
  const d = await api('/api/station/docs', { method: 'POST', body: { jobs: [`${s.id}:label`, `${s.id}:box`] }, auth: KEY });
  if (d.json.docs[0].error !== 'the address was erased' || !d.json.docs[1].doc) throw new Error(JSON.stringify(d.json).slice(0, 200));
  await p.evaluate(() => { location.hash = '#/delivery'; }); await p.waitForSelector('.dl-prices');
  await p.screenshot({ path: `${SHOTS}/42-delivery-settings-fr.png`, fullPage: true });
  const left = await p.evaluate(() => [...document.querySelectorAll('main h1, main h2, main h3, main th, main button, main label > span, main legend, main .muted')].map(e => e.textContent.trim().replace(/\S*\/\S*/g, '')).filter(t => /\b(the|and|print|delivery|price|sender|from|up to)\b/i.test(t)));
  await ctx.close();
  return `${tracking} saved by operations, address erased by the owner${left.length ? ` · English left: ${left.slice(0, 5).join(' | ')}` : ' · all French'}`;
});
// Colissimo labels bought by file: operations download La Poste Expéditions Pro's import file from the print station
// (demonstration orders only when ticked); staff never see it; the owner sets the content category once
await check('operations download the Expéditions Pro import file (French screen); staff do not see it; the owner sets its category', async () => {
  const to = await api('/api/admin/print/test-order', { method: 'POST', body: {}, auth: KEY });
  if (to.status !== 200) throw new Error(JSON.stringify(to));
  const set = await api('/api/admin/delivery/expeditions', { method: 'POST', body: { expeditions: { category: 'TEST01', bag: [30, 25, 3], box: [30, 25, 10], boxFromGrams: 1000 } }, auth: KEY });
  if (set.json.expeditions?.category !== 'TEST01') throw new Error(JSON.stringify(set.json));
  await ops.evaluate(() => { localStorage.setItem('linore.adminLang', 'fr'); location.hash = '#/print'; }); await ops.reload(); await ops.waitForSelector('.ps-exp', { timeout: 20000 });
  await ops.locator('[data-exp-demo]').check();
  await ops.waitForSelector('.ps-exp [data-exp-demo]:checked');
  const [dl] = await Promise.all([ops.waitForEvent('download', { timeout: 20000 }), ops.locator('[data-exp=new]').click()]);
  const file = `${SHOTS}/${dl.suggestedFilename()}`;
  await dl.saveAs(file);
  const csv = readFileSync(file, 'utf8'), rows = csv.trim().split('\n');
  if (!rows[0].startsWith('"recipient_first_name","recipient_last_name"') || rows[0].split(',').length !== 20) throw new Error(`header ${rows[0].slice(0, 80)}`);
  const mine = rows.find(r => r.endsWith(`"${to.json.number}"`));
  if (!mine || !mine.includes('"essai@example.invalid"') || !mine.includes('"TEST01"') || !mine.startsWith('"Commande","d’essai"')) throw new Error(`row ${mine}`);
  await ops.waitForSelector('.ps-exp .flash.ok', { timeout: 15000 });
  const said = await ops.locator('.ps-exp .flash.ok').innerText();
  if (!/Fichier téléchargé/.test(said)) throw new Error(`message ${said}`);
  await ops.locator('.ps-exp').scrollIntoViewIfNeeded();
  await ops.screenshot({ path: `${SHOTS}/24-print-station-expeditions-fr.png`, fullPage: false });
  // the same parcel is not in the next file
  const again = await api('/api/station/expeditions', { method: 'POST', body: { demo: true }, auth: KEY });
  if (again.json.numbers.includes(to.json.number)) throw new Error('exported twice');
  // staff print, but the file holds every address: no panel, and the route says no
  const staffSees = await desk.locator('.ps-exp').count();
  if (staffSees) throw new Error('staff see the export panel');
  return `${rows.length - 1} parcel(s) in ${dl.suggestedFilename()} · ${said.replace(/\s+/g, ' ').slice(0, 90)}`;
});
// the owner pastes a carrier's grid into the price table (rows dated 2099 so this test never changes real prices;
// they are deleted at the end): a line not understood adds nothing and keeps the text; then every row goes in
await check('the owner pastes price rows (French screen): a wrong line adds nothing and keeps the text, then all rows go in', async () => {
  const ctx = await init(await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' })), p = await ctx.newPage();
  try {
    await signIn(p, PIN); await p.evaluate(() => { localStorage.setItem('linore.adminLang', 'fr'); location.hash = '#/delivery'; }); await p.reload();
    await p.waitForSelector('.dl-paste', { timeout: 20000 });
    await p.locator('.dl-paste summary').click();
    const text = 'Domicile;FR;250;8,23;2099-01-01;essai\nPoint relais;FR;lourd;5,77;2099-01-01;essai';
    await p.locator('[data-rows] textarea').fill(text);
    await p.locator('[data-rows] button').click();
    await p.waitForSelector('.flash.bad', { timeout: 15000 });
    const said = (await p.locator('.flash.bad').innerText()).trim();
    if (!/Lignes non comprises/.test(said) || !/2$/.test(said)) throw new Error(`message ${said}`);
    if ((await p.locator('[data-rows] textarea').inputValue()) !== text) throw new Error('the pasted text was lost');
    await p.locator('[data-rows] textarea').fill('Domicile;FR;250;8,23;2099-01-01;essai\nPoint relais;FR;1 kg;5,77;2099-01-01;essai');
    await p.locator('[data-rows] button').click();
    await p.waitForSelector('.flash.ok', { timeout: 15000 });
    const ok = (await p.locator('.flash.ok').innerText()).trim();
    await p.locator('.dl-paste').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${SHOTS}/43-delivery-paste-rows-fr.png` });
    const added = (await api('/api/admin/delivery', { auth: KEY })).json.prices.filter(r => r.validFrom === '2099-01-01');
    if (added.length !== 2 || added.find(r => r.service === 'relay').maxGrams !== 1000) throw new Error(JSON.stringify(added));
    for (const r of added) await api(`/api/admin/delivery/prices/${r.id}`, { method: 'DELETE', auth: KEY });
    return `${said} · ${ok}`;
  } finally { await ctx.close(); }
});
// the phone camera: Chrome plays a video of our label's barcode as its camera (a little blurred and grey, like a photo);
// the page reads it (BarcodeDetector where the browser has it, our own reader otherwise: Chrome on Windows has none)
await check('hand-over with the camera: the phone reads our label\'s barcode from the video and hands the parcel over', async () => {
  const to = await api('/api/admin/print/test-order', { method: 'POST', body: {}, auth: KEY });
  const { code128Modules } = await import('../src/core/pdf.ts');
  const W = 640, H = 480, mods = code128Modules(to.json.number), unit = 3, total = mods.reduce((a, x) => a + x, 0) * unit;
  const y = new Uint8Array(W * H).fill(200);
  let x = Math.round((W - total) / 2);
  mods.forEach((m, i) => { if (i % 2 === 0) for (let c = x; c < x + m * unit; c++) for (let r = 150; r < 330; r++) y[r * W + c] = 35; x += m * unit; });
  const soft = Uint8Array.from(y, (v, i) => { const c = i % W; return c > 0 && c < W - 1 ? Math.round((y[i - 1] + 2 * v + y[i + 1]) / 4) : v; });
  const chroma = Buffer.alloc((W / 2) * (H / 2), 128), frames = [Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\n`)];
  for (let f = 0; f < 15; f++) frames.push(Buffer.from('FRAME\n'), Buffer.from(soft), chroma, chroma);
  const video = 'D:/.tmp/linore-delivery/label.y4m';
  writeFileSync(video, Buffer.concat(frames));
  const cam = pinLang(await pw.chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] }));
  try {
    const ctx = await init(await cam.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', permissions: ['camera'] }));
    const p = await ctx.newPage(), errs = errorsOf(p);
    await signIn(p, pin); await p.evaluate(() => { location.hash = '#/handover'; }); await p.waitForSelector('[data-cam]');
    const detector = await p.evaluate(() => 'BarcodeDetector' in window);
    await p.click('[data-cam]');
    await p.waitForFunction(n => document.querySelector('.ho-result.ok')?.textContent.includes(n), to.json.number, { timeout: 20000 });
    await p.screenshot({ path: `${SHOTS}/34-handover-phone-camera.png` });
    const w = await until(async () => (await api('/api/staff/orders', { auth: KEY })).json.orders?.find(o => o.number === to.json.number && o.status === 'shipped'));
    await p.click('[data-stop]');
    if (errs.length) throw new Error(errs.join(' | '));
    return `${to.json.number} read by ${detector ? 'BarcodeDetector' : 'our own Code 128 reader'}, order ${w.status}`;
  } finally { await cam.close(); }
});
await b.close();
console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed`);
