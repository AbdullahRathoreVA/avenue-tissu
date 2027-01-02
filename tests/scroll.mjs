// Shopper scroll test on the live site: a phone and a laptop scroll home, a sale collection, a product,
// the advisor, the basket and checkout the way visitors do, with a screenshot per screen and measured
// facts (smoothness, layout shift, errors, what is visible when). Criteria are fixed in tests/SCROLL.md.
// PW_MODULE=<playwright index.mjs> BASE=https://… node tests/scroll.mjs   (screens in D:/.tmp/linore-scroll)
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const BASE = process.env.BASE || 'https://avenuetissu.com';
const OUT = process.env.OUT || 'D:/.tmp/linore-scroll';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const browser = await pw.chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-quic', '--disable-features=EncryptedClientHello'] });
const report = {};

const probe = () => {
  window.__lt = []; window.__cls = 0;
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
};
const facts = page => page.evaluate(() => {
  const vis = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
  const small = [...document.querySelectorAll('a, button, input, select, label.chip, label.sw')].filter(e => { const r = e.getBoundingClientRect(); return vis(e) && r.width > 0 && (r.height < 32 || r.width < 32) && getComputedStyle(e).visibility !== 'hidden'; }).length;
  const tiny = [...document.querySelectorAll('p, span, a, li, small, label')].filter(e => vis(e) && e.childNodes.length && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).length;
  return { overflow: document.documentElement.scrollWidth > innerWidth + 1, longTasks: window.__lt.filter(d => d > 50), cls: Math.round(window.__cls * 1000) / 1000, smallTargets: small, tinyText: tiny,
    brokenImages: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src).slice(0, 5),
    gl: (() => { const c = document.createElement('canvas').getContext('webgl'); const d = c && c.getExtension('WEBGL_debug_renderer_info'); return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'none'; })(),
    live3d: !!document.querySelector('.drape-hero.live, .main-img.live3d') };
});

async function journey(name, ctxOpts) {
  const ctx = await browser.newContext({ ...ctxOpts, locale: 'fr-FR' }); await ctx.addCookies([{ name: 'linore_team', value: '1', url: BASE }]); // the owner's phone rings for every visit: never for this robot
  await ctx.addCookies([{ name: 'linore_lang', value: 'fr', url: BASE }]);
  await ctx.addInitScript(probe);
  const page = await ctx.newPage(); const errors = [];
  // this connection drops a request now and then (connection reset): retry a page load up to four times
  const go = async url => { for (let i = 0; ; i++) { try { return await page.goto(url, { waitUntil: 'load' }); } catch (e) { if (i === 3) throw e; await page.waitForTimeout(1500); } } };
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  const shots = []; let n = 0;
  const shot = async label => { const f = `${OUT}/${name}-${String(++n).padStart(2, '0')}-${label}.png`; await page.screenshot({ path: f }); shots.push(f.split('/').pop()); };
  const scrollThrough = async (label, steps, px) => { for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, px); await page.waitForTimeout(700); await shot(`${label}${i + 1}`); } };
  const r = { pages: {} };
  // 1. home: first screen, then scroll like a visitor
  const t0 = Date.now(); await go(`${BASE}/fr/`);
  r.homeLoadMs = Date.now() - t0;
  await page.waitForTimeout(2500); await shot('home-first');
  // like most visitors: answer the privacy question, then the seasonal poster may appear
  await page.click('.consent [data-c=reject]').catch(() => {}); await page.waitForTimeout(1800);
  const poster = await page.$('.ev-wrap.on'); r.posterShown = !!poster; // the season no longer covers the page: expected false
  if (poster) { await shot('home-poster'); await page.keyboard.press('Escape'); await page.waitForTimeout(500); r.posterClosed = !(await page.$('.ev-wrap')); }
  r.pages.home = await facts(page);
  await scrollThrough('home', name === 'phone' ? 7 : 4, name === 'phone' ? 700 : 650);
  r.pages.homeAfterScroll = await facts(page);
  // 2. the sale collection from the moving line or the menu
  const sale = await page.evaluate(() => (document.querySelector('a.at-fact-ev:not([hidden])') || document.querySelector('a[href*="black-friday"]'))?.getAttribute('href'));
  if (sale) { await go(BASE + sale); await page.waitForTimeout(1500); await shot('sale-first'); await scrollThrough('sale', 2, 650); r.pages.sale = await facts(page); }
  // 3. a product: 3D drape, price, colours, length, buy
  const prod = await page.evaluate(() => document.querySelector('.card-title a')?.getAttribute('href'));
  await go(BASE + (prod || '/fr/tissu/lin-lave-dune/')); await page.waitForTimeout(3500); await shot('product-first');
  r.pages.product = await facts(page);
  await scrollThrough('product', 3, 600);
  // 4. the advisor answers a real question
  await page.click('[data-concierge]').catch(() => {});
  const asked = await page.waitForSelector('#cg-in', { timeout: 10000 }).catch(() => null);
  if (asked) {
    await page.fill('#cg-in', 'Bonjour ! Je cherche un tissu pour une robe de soirée pour Noël, vous avez quoi ?'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.cg .msg.bot').length >= 2 && !document.querySelector('.cg .typing'), null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(600); await shot('advisor');
    r.advisor = await page.evaluate(() => ({ text: [...document.querySelectorAll('.cg .msg.bot')].pop()?.textContent?.slice(0, 300), cards: document.querySelectorAll('.cg .msg.bot .rec').length }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  }
  // 5. add to basket, basket, checkout first screen
  await page.mouse.wheel(0, 1600); await page.waitForTimeout(1000);
  const bar = await page.$('[data-buybar]:not([hidden]) [data-buybar-add]');
  if (bar) await bar.click().catch(() => {}); else await page.click('form[data-buy] [data-add], form[data-buy] button[type=submit]').catch(() => {});
  await page.waitForTimeout(800); r.added = await page.evaluate(() => JSON.parse(localStorage.getItem('linore.cart') || '[]').length);
  const cartHref = await page.evaluate(() => document.querySelector('.cart-btn')?.getAttribute('href'));
  await go(BASE + cartHref); await page.waitForTimeout(1200); await shot('basket'); r.pages.basket = await facts(page);
  await page.waitForSelector('.sum .btn-wide', { timeout: 8000 }).catch(() => {});
  const co = await page.evaluate(() => document.querySelector('.sum a.btn-wide:not(.disabled)')?.getAttribute('href'));
  if (co) { await go(BASE + co); await page.waitForTimeout(1200); await shot('checkout'); r.pages.checkout = await facts(page); }
  r.errors = [...new Set(errors)].slice(0, 10); r.shots = shots;
  report[name] = r;
  await ctx.close();
}
await journey('phone', { ...pw.devices['iPhone 13'], deviceScaleFactor: 2 });
await journey('laptop', { viewport: { width: 1366, height: 768 } });
await browser.close();
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, (k, v) => k === 'shots' ? v.length : v, 1));
