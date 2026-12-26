import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { pinLang, fetchLang } from './lang-pin.mjs';

const base = process.env.BASE;
if (!base) throw Error('Set BASE to the catalogue preview');
const { chromium } = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const read = async (p, init) => fetchLang(base + p, init);
const catalogue = await (await read('/api/designs')).json();
assert.deepEqual(catalogue.designs.map(d => d.name), ['Peach']);
const design = catalogue.designs[0];
assert.equal(design.colours.length, 43);
assert.equal(new Set(design.colours.map(c => c.group)).size, 9);
assert.equal(design.colours.flatMap(c => c.images).length, 9);
assert.equal(design.priceMinor, null);
assert.doesNotMatch(JSON.stringify(catalogue), /costMinor|supplierId|colourNo|designNo/);
assert.deepEqual((await (await read('/data/catalog.json')).json()).products, []);
const seed = await (await read('/data/sandbox-seed.json')).json();
assert.equal(seed.orders.length + seed.customers.length + seed.rolls.length + seed.products.length, 0);
const endpoints = design.colours.flatMap(c => [c.original, ...c.images.map(x => x.id)]);
for (let i = 0; i < endpoints.length; i += 10) {
  await Promise.all(endpoints.slice(i, i + 10).map(async id => {
    const r = await read('/api/design-photos/' + id);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') || '', /^image\//);
    await r.arrayBuffer();
  }));
}
assert.equal((await read('/api/admin/designs')).status, 401);
// no order is taken here: a real shop has no simulated checkout (404), a demonstration server showing the real catalogue
// says ordering is closed (503)
assert.ok([404, 503].includes((await read('/api/orders', { method: 'POST' })).status));
assert.equal((await read('/fr/tissu/lin-lave-dune/')).status, 404);

const browser = pinLang(await chromium.launch({ channel: 'chrome' }));
try {
  const errors = [];
  for (const options of [{ viewport: { width: 375, height: 812 }, isMobile: true }, { viewport: { width: 1360, height: 900 } }]) {
    const context = await browser.newContext({ ...options, locale: 'fr-FR' });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base + '/fr/');
    assert.match(await page.title(), /Avenue Tissu/);
    await page.locator('.real-hero .btn').click();
    await page.getByRole('link', { name: /Peach/ }).click();
    await page.getByRole('heading', { name: 'Peach' }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    for (const group of new Set(design.colours.map(c => c.group))) {
      await page.locator('[data-design-group]').selectOption(group);
      const v = design.colours.find(c => c.group === group && c.images.length);
      await page.getByRole('button', { name: v.name, exact: true }).click();
      await page.getByRole('button', { name: 'Inspiration mode', exact: true }).click();
      assert.doesNotMatch(await page.locator("figcaption").textContent(), /\bIA\b/);
    }
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS live catalogue by phone and desktop, 9 groups, 43 originals, 9 labelled inspirations, no samples, orders closed');
} finally {
  await browser.close();
}
