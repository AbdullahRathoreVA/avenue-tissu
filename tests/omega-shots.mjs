// Project Omega, package S: screenshots of the shop's pages on a phone (390 x 844) and a desktop (1366 x 800), first
// screen and whole page, for a person to look at. No assertion here (the probes are in tests/omega-probes.mjs).
// PW_MODULE=<playwright index.mjs> BASE=http://localhost:4311 OUT=D:/.tmp/omega-s-shots node tests/omega-shots.mjs [filter]
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pinLang, fetchLang } from './lang-pin.mjs';
const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const BASE = process.env.BASE || 'http://localhost:4311';
const OUT = process.env.OUT || 'D:/.tmp/omega-s-shots';
const only = process.argv[2] || '';
mkdirSync(OUT, { recursive: true });
const cat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const first = async (list, re) => (re.exec(await (await fetchLang(BASE + list)).text()) || [])[0];
const pdpFr = await first('/fr/tissus/', /\/fr\/tissu\/[^"\/]+\//), pdpEn = await first('/en/fabrics/', /\/en\/fabric\/[^"\/]+\//);
const PAGES = [
  ['home', '/fr/'], ['listing', '/fr/tissus/'], ['product', pdpFr], ['basket', '/fr/panier/'], ['checkout', '/fr/commande/'],
  ['help', '/fr/aide/'], ['studio', '/fr/studio-3d/'], ['home-ar', '/ar/'], ['product-en', pdpEn],
].filter(([n]) => !only || n.includes(only));
const browser = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
for (const [dev, viewport, extra] of [['m', { width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['d', { width: 1366, height: 800 }, {}]]) {
  const ctx = await browser.newContext({ viewport, locale: 'fr-FR', ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  for (const [name, path] of PAGES) {
    if (name === 'basket' || name === 'checkout') {
      // a basket with two lines, written the way the shop writes it
      await page.goto(`${BASE}/fr/`, { waitUntil: 'load' });
      await page.evaluate(ps => localStorage.setItem('linore.cart', JSON.stringify(ps)), cat.products.filter(p => !p.sample).slice(0, 2).map((p, i) => ({ productId: p.id, variantId: p.defaultVariant || p.variants[0].id, qty: 150 + i * 100 })));
    }
    const r = await page.goto(BASE + path, { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/${dev}-${name}-1.png` });
    // the whole page as a visitor who answered the consent bar and scrolled to the end (lazy images, sections that wait)
    await page.locator('.consent [data-c=reject]').first().click({ timeout: 1500 }).catch(() => {});
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 600) { await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(120); }
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${dev}-${name}-full.png`, fullPage: true });
    const f = await page.evaluate(() => ({ h: Math.round(document.documentElement.scrollHeight / innerHeight * 10) / 10, wide: document.documentElement.scrollWidth > innerWidth + 1 }));
    console.log(dev, name, r?.status(), `${f.h} screens`, f.wide ? 'SIDEWAYS SCROLL' : '', errors.splice(0).join(' | '));
  }
  await ctx.close();
}
await browser.close();
