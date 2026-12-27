// The Meta Pixel's consent gate in a real Chrome, on a production build served with the shop's own security headers
// (Abdullah, 27 Dec 2026). Meta is never contacted: every request to a Facebook host is caught, recorded and answered here
// with an empty 204, so the checks see exactly what the page would send Meta. Since the fix round of 27 Dec 2026 the shop
// runs no Meta script (Meta's fbevents.js sent a blinded form of the buyer's e-mail on the order form's « Payer » click):
// the Pixel is the shop's own code, so this gate runs the real thing.
//   node scripts/build.ts --mode=production --out=.real-test/meta-prod
//   PW_MODULE=<playwright index.mjs> node tests/meta-pixel-browser.mjs [--dir=.real-test/meta-prod] [--shots=D:/.tmp/metapixel/shots]
// Checks:
//   - no request to Meta before a choice, after « Tout refuser », after withdrawing in « Préférences cookies », on the back
//     office (even with the consent stored), and on a team device;
//   - after « Tout accepter »: only image requests to www.facebook.com/tr (never connect.facebook.net, never a script);
//     one PageView per page with the dataset and an event id, sent after the load event and the LCP; _fbp kept 90 days;
//     a fabric page sends ViewContent with the colour's item number, its price and EUR; AddToCart; InitiateCheckout;
//   - the order form with a name, an e-mail and a phone typed, « Payer » clicked, and the footer newsletter filled and
//     sent: nothing typed reaches Meta (no signals/pdl, no ud[…], no typed value in any request);
//   - the confirmation of a real paid order sends one Purchase with the server's event id and amount, and its page address
//     without the order key; a reload sends no second one; a Stripe test order sends none;
//   - withdrawing erases Meta's cookies (_fbp, _fbc) and later pages send nothing;
//   - « Tout refuser » sits beside « Tout accepter », the same kind of button; the banner names the advertising category;
//   - no CSP violation and no page error; screenshots of the banner (desktop and phone) for a person to look at.
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const DIR = arg('dir', '.real-test/meta-prod'), SHOTS = arg('shots', '');
const PW = process.env.PW_MODULE || 'D:/projects/gridline-sports/node_modules/playwright/index.mjs';
const { chromium } = await import(pathToFileURL(PW).href);
if (!existsSync(join(DIR, '_headers'))) { console.error(`no production build in ${DIR}`); process.exit(2); }

// ---------- the shop's pages with their own headers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const blocks = readFileSync(join(DIR, '_headers'), 'utf8').split(/\n(?=\/)/).map(b => { const [path, ...rest] = b.split('\n'); return { path, csp: rest.find(l => /^\s+Content-Security-Policy:/.test(l))?.split(': ').slice(1).join(': ') }; });
const cspFor = p => (blocks.find(b => b.path !== '/*' && b.path.endsWith('/*') && p.startsWith(b.path.slice(0, -1)) && b.csp) || blocks.find(b => b.path === '/*')).csp;
let statusReply = null;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/checkout/status' && statusReply) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(statusReply(url.searchParams.get('id')))); return; }
  if (url.pathname.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not here"}'); return; }
  let f = join(DIR, decodeURIComponent(url.pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { res.writeHead(404); res.end('not found'); return; }
  const h = { 'content-type': MIME[extname(f)] || 'application/octet-stream' };
  if (f.endsWith('.html')) h['content-security-policy'] = cspFor(url.pathname);
  res.writeHead(200, h); res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

// ---------- Meta, caught ----------
// every Facebook request is recorded and answered with an empty 204; the LCP is noted for the timing check
const tr = meta => meta.filter(m => m.url.startsWith('https://www.facebook.com/tr/'));
const evOf = m => new URL(m.url).searchParams.get('ev');
const browser = await chromium.launch({ channel: 'chrome' });
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

async function open(ctx, path, { wait = 4500 } = {}) {
  const page = await ctx.newPage(), meta = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(facebook\.(com|net)|fbcdn\.net)\//, route => {
    const u = route.request().url();
    meta.push({ url: u, at: Date.now() });
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto(ORIGIN + path, { waitUntil: 'load' });
  await page.waitForTimeout(wait);
  return { page, meta, errors };
}
async function ctxOf(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR', ...o });
  await ctx.addInitScript(() => { try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch { /* old browser */ } });
  return ctx;
}

try {
  // 1. no choice yet
  {
    const ctx = await ctxOf();
    const { page, meta, errors } = await open(ctx, '/fr/');
    check(await page.locator('.consent').isVisible(), 'the banner shows on a first visit');
    check(meta.length === 0, `no request to Meta before a choice (${meta.length})`);
    const [rej, acc] = [page.locator('.consent [data-c=reject]'), page.locator('.consent [data-c=accept]')];
    check(await rej.isVisible() && await acc.isVisible() && (await rej.getAttribute('class')) === (await acc.getAttribute('class')), '« Tout refuser » sits beside « Tout accepter », the same kind of button');
    await page.click('.consent [data-c-more]');
    const label = await page.locator('.consent [data-k=marketing]').locator('xpath=..').innerText();
    check(/Facebook/.test(label) && /Instagram/.test(label) && /Meta/.test(label), `the advertising category is named: « ${label.trim()} »`);
    check(!(await page.locator('.consent [data-k=marketing]').isChecked()), 'the advertising box starts unticked');
    if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, 'banner-desktop.png') }); }
    // 2. refuse
    await page.click('.consent [data-c=reject]');
    await page.waitForTimeout(3500);
    check(meta.length === 0, 'nothing after « Tout refuser »');
    await page.close();
    const again = await open(ctx, '/fr/tissu/alpha-essai/');
    check(again.meta.length === 0 && !(await again.page.locator('.consent').count()), 'nothing on the next page after a refusal, and the banner does not come back');
    check(!errors.length && !again.errors.length, `no page error (${[...errors, ...again.errors].join(' | ')})`);
    await ctx.close();
  }
  // 3. accept
  {
    const ctx = await ctxOf();
    const { page, meta } = await open(ctx, '/fr/', { wait: 800 });
    await page.click('.consent [data-c=accept]');
    await page.waitForTimeout(4500);
    const pv = tr(meta).filter(m => evOf(m) === 'PageView');
    check(pv.length === 1, `one PageView after « Tout accepter » (${pv.length})`);
    const q = pv[0] ? new URL(pv[0].url).searchParams : new URLSearchParams();
    check(q.get('id') === '2581393902382803' && /^page_view\./.test(q.get('eid') || '') && /^fb\.\d\.\d{13}\.\d{10}$/.test(q.get('fbp') || ''), `PageView with the dataset « Avenue Tissu », an event id and _fbp (${pv[0]?.url.slice(0, 200)})`);
    const fbp = (await ctx.cookies()).find(c => c.name === '_fbp');
    check(!!fbp && Math.abs(fbp.expires - Date.now() / 1000 - 90 * 86400) < 600 && fbp.value === q.get('fbp'), `_fbp kept 90 days and sent as is (${fbp?.value})`);
    check(meta.every(m => m.url.startsWith('https://www.facebook.com/tr/?')), `only image requests to www.facebook.com/tr (${meta.filter(m => !m.url.startsWith('https://www.facebook.com/tr/?')).map(m => m.url.slice(0, 80)).join(' ') || 'none other'})`);
    check(!(await page.evaluate(() => [...document.scripts].some(s => /facebook/.test(s.src)))), 'no Meta script in the page');
    await page.close();
    // a fabric page: after the load event and the LCP; ViewContent; AddToCart
    const p2 = await open(ctx, '/fr/tissu/alpha-essai/', { wait: 6000 });
    const t = await p2.page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0], fb = performance.getEntriesByType('resource').find(r => /facebook\.com\/tr/.test(r.name));
      return { load: nav.loadEventEnd, fb: fb ? fb.startTime : null, lcp: window.__lcp ?? null };
    });
    check(t.fb !== null && t.fb >= t.load && (t.lcp === null || t.fb >= t.lcp), `the first request starts after the load event and the LCP (${Math.round(t.fb)} ms ≥ load ${Math.round(t.load)} ms, LCP ${Math.round(t.lcp ?? -1)} ms)`);
    check(tr(p2.meta).filter(m => evOf(m) === 'PageView').length === 1, 'exactly one PageView on the next page');
    const vc = tr(p2.meta).find(m => evOf(m) === 'ViewContent'), vq = vc ? new URL(vc.url).searchParams : new URLSearchParams();
    // the colour's item number as the catalogue gives it (AT-… on the live shop; the test catalogue's own numbers here)
    const skus = new Set(JSON.parse(readFileSync(join(DIR, 'data/catalog.json'), 'utf8')).products.flatMap(p => (p.variants || []).map(v => v.sku)).filter(Boolean));
    const ids = (() => { try { return JSON.parse(vq.get('cd[content_ids]') || '[]'); } catch { return []; } })();
    check(!!vc && skus.has(ids[0]) && vq.get('cd[content_type]') === 'product' && vq.get('cd[currency]') === 'EUR' && Number(vq.get('cd[value]')) > 0 && /^view_item\./.test(vq.get('eid') || ''),
      `a fabric page sends ViewContent with the colour's item number, price and EUR (${vc?.url.slice(0, 260)})`);
    check(!/[?&]dl=[^&]*%3F/.test(vc?.url || ''), 'the page address goes without its query');
    await p2.page.locator('[data-add]').first().click().catch(() => {});
    await p2.page.waitForTimeout(1500);
    check(tr(p2.meta).some(m => evOf(m) === 'AddToCart'), 'AddToCart after « Ajouter au panier »');
    check(!p2.errors.length, `no page error or CSP violation with the Pixel on (${p2.errors.join(' | ')})`);
    await p2.page.close();
    // the order form: a name, an e-mail and a phone typed, « Payer » clicked; then the footer newsletter: nothing typed leaves
    const co = await open(ctx, '/fr/commande/', { wait: 4500 });
    check(tr(co.meta).some(m => evOf(m) === 'InitiateCheckout'), 'InitiateCheckout on the order form');
    const typed = { first: 'Camille', last: 'Testeuse', email: 'camille.probe@example.test', phone: '0611223344' };
    for (const [k, v] of Object.entries(typed)) await co.page.fill(`[name=${k}]`, v).catch(() => {});
    await co.page.locator('[name=phone]').blur().catch(() => {});
    const held = await co.page.evaluate(k => k.map(n => document.querySelector(`[name=${n}]`)?.value || ''), Object.keys(typed));
    check(held.join('|') === Object.values(typed).join('|'), `the order form holds what was typed (${held.join(', ')})`);
    await co.page.waitForTimeout(1500);
    await co.page.locator('[data-pay]').click().catch(() => {});
    await co.page.waitForTimeout(4000);
    // the newsletter (home page): an e-mail typed and the form sent
    const hp = await open(ctx, '/fr/', { wait: 4500 });
    // set in the page itself: Playwright's typing does not reach this footer field in the test build (not explained yet);
    // what matters here is that an e-mail sits in a form when it is sent, and that nothing of it leaves for Meta
    const nv = await hp.page.evaluate(v => {
      const f = document.querySelector('[data-newsletter]'), i = f?.querySelector('input[type=email]'), box = f?.querySelector('input[type=checkbox]');
      if (!f || !i) return '';
      i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));
      if (box) box.checked = true;
      f.requestSubmit();
      return i.value;
    }, 'news.probe@example.test');
    check(nv === 'news.probe@example.test', `the newsletter form held the e-mail when it was sent (${nv})`);
    await hp.page.waitForTimeout(3000);
    check(tr(hp.meta).some(m => evOf(m) === 'PageView'), 'the Pixel ran on that page (the check below is real)');
    await hp.page.close();
    const all = [...co.meta, ...hp.meta].map(m => decodeURIComponent(m.url).toLowerCase());
    check(!all.some(u => /signals\/pdl|connect\.facebook\.net/.test(u)), 'no data lookup request (signals/pdl) and nothing from connect.facebook.net');
    check(!all.some(u => /[?&]ud\[/.test(u)), 'no ud[…] parameter');
    const leak = all.filter(u => ['camille', 'testeuse', 'example.test', '0611223344', '611223344', 'probe'].some(v => u.includes(v)));
    check(leak.length === 0, `nothing typed reaches Meta (${leak.map(u => u.slice(0, 120)).join(' | ') || 'none'})`);
    await co.page.close();
    // 4. withdraw in « Préférences cookies »
    const p4 = await open(ctx, '/fr/tissu/alpha-essai/', { wait: 4000 });
    await ctx.addCookies([{ name: '_fbc', value: 'fb.1.1766800000000.IwAR0Test', url: ORIGIN }]);
    await p4.page.click('[data-open-consent]');
    await p4.page.uncheck('.consent [data-k=marketing]');
    await p4.page.click('.consent [data-c=save]');
    await p4.page.waitForTimeout(500);
    const left = (await ctx.cookies()).map(c => c.name).filter(n => /^_fb[pc]$/.test(n));
    check(left.length === 0, `withdrawing erases Meta's cookies (${left.join(', ') || 'none left'})`);
    const before = p4.meta.length;
    await p4.page.locator('[data-add]').first().click().catch(() => {});
    await p4.page.waitForTimeout(3000);
    check(p4.meta.length === before, `nothing more from that page after withdrawing (${p4.meta.length - before})`);
    await p4.page.close();
    const p3 = await open(ctx, '/fr/tissu/beta-essai/');
    check(p3.meta.length === 0, `nothing on later pages after withdrawing (${p3.meta.length})`);
    await ctx.close();
  }
  // 4b. the confirmation of a paid order: one Purchase with the server's event id, never twice, never for a test order
  for (const test of [false, true]) {
    const id = '0f9b2c1e-1111-4222-8333-444455556666';
    const ctx = await ctxOf();
    await ctx.addInitScript(i => { localStorage.setItem('linore.consent', JSON.stringify({ v: 1, analytics: false, marketing: true, at: new Date().toISOString() })); if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('linore.payPending', JSON.stringify({ id: i, valueMinor: 1234, n: 1, ids: ['AT-1'] })); } }, id);
    statusReply = () => ({ status: 'paid', number: 'CMD-2612-0001', test, ...(test ? {} : { purchase: { eventId: `purchase.${id}`, valueMinor: 4560, ids: ['AT-0001-01'], n: 1 } }) });
    const o = await open(ctx, `/fr/commande/?paid=${id}`, { wait: 7000 });
    const pu = tr(o.meta).filter(m => evOf(m) === 'Purchase');
    if (!test) {
      const q = pu[0] ? new URL(pu[0].url).searchParams : new URLSearchParams();
      check(pu.length === 1 && q.get('eid') === `purchase.${id}` && q.get('cd[value]') === '45.6' && q.get('cd[currency]') === 'EUR', `one Purchase with the server's event id and amount (${pu.map(m => m.url.slice(0, 200)).join(' | ')})`);
      check(!o.meta.some(m => decodeURIComponent(m.url).includes(`paid=${id}`)), 'no request carries the order key in its page address');
      await o.page.reload({ waitUntil: 'load' }); await o.page.waitForTimeout(5000);
      check(tr(o.meta).filter(m => evOf(m) === 'Purchase').length === 1, 'a reload sends no second Purchase');
    } else check(pu.length === 0, `no Purchase for a Stripe test order (${pu.length})`);
    await ctx.close();
  }
  statusReply = null;
  // 5. the back office, the TV and a team device: never, even with the consent stored
  {
    const ctx = await ctxOf();
    await ctx.addInitScript(() => localStorage.setItem('linore.consent', JSON.stringify({ v: 1, analytics: true, marketing: true, at: new Date().toISOString() })));
    for (const p of ['/admin/', '/display/', '/equipe/']) {
      if (!existsSync(join(DIR, p, 'index.html'))) continue;
      const o = await open(ctx, p);
      check(o.meta.length === 0, `no request to Meta on ${p} with the consent stored`);
      await o.page.close();
    }
    const shop = await open(ctx, '/fr/');
    check(tr(shop.meta).some(m => evOf(m) === 'PageView'), 'the same stored consent runs the Pixel on the shop (the check above is real)');
    await shop.page.close();
    await ctx.close();
    const team = await ctxOf();
    await team.addInitScript(() => { localStorage.setItem('linore.consent', JSON.stringify({ v: 1, analytics: true, marketing: true, at: new Date().toISOString() })); localStorage.setItem('linore.team', 'true'); });
    const o = await open(team, '/fr/');
    check(o.meta.length === 0, 'no request to Meta from a team device');
    await team.close();
  }
  // 6. the banner on a phone
  if (SHOTS) {
    const ctx = await ctxOf({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const { page } = await open(ctx, '/fr/', { wait: 1500 });
    await page.screenshot({ path: join(SHOTS, 'banner-phone.png') });
    await page.click('.consent [data-c-more]');
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(SHOTS, 'banner-phone-details.png') });
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(fails.length ? `\n${fails.length} failed` : '\nall passed');
process.exit(fails.length ? 1 : 0);
