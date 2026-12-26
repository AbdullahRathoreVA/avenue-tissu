import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { pinLang } from './lang-pin.mjs';
const { chromium } = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');

const base = process.env.BASE || 'http://localhost:8793';
const owner = process.env.OWNER_TEST_PIN;
if (!owner) throw Error('Set OWNER_TEST_PIN on an isolated local Worker');
const browser = pinLang(await chromium.launch({ channel: 'chrome' }));
try {
  const mobile = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'en-GB' });
  await mobile.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; localStorage.setItem('linore.consent', '{"v":1,"analytics":false,"marketing":false,"at":"2026-12-01"}'); });
  const page = await mobile.newPage(), pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.goto(base + '/admin/#/chats');
  await page.getByLabel('Your personal code').fill(owner);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'AI chats' }).waitFor();
  await page.getByRole('heading', { name: 'Live website' }).waitFor();
  assert.equal(await page.locator('input[type=password]').count(), 0);
  assert.equal((await mobile.request.get(base + '/api/admin/chats')).status(), 200);

  await page.goto(base + '/admin/#/team');
  await page.getByLabel('Name', { exact: true }).fill('Linore test team');
  await page.getByRole('button', { name: 'Create the code', exact: true }).click();
  await page.locator('[data-pin] .pin').waitFor();
  const staffPin = (await page.locator('[data-pin] .pin').textContent()).replace(/\s/g, '');
  const staff = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'en-GB' });
  const sp = await staff.newPage();
  await sp.goto(base + '/admin/');
  await sp.getByLabel('Your personal code').fill(staffPin);
  await sp.getByRole('button', { name: 'Sign in' }).click();
  await sp.getByText('Linore test team', { exact: true }).waitFor();
  assert.equal((await staff.request.get(base + '/api/admin/chats')).status(), 401);
  await staff.close();

  await page.goto(base + '/admin/#/inventory/cot-plume');
  await page.locator('.inventory-fabric img').first().waitFor();
  assert(await page.locator('.inventory-fabric img').count() > 2);

  const session = await mobile.request.get(base + '/api/admin/session');
  assert.equal((await session.json()).owner, true);
  const created = await mobile.request.post(base + '/api/admin/designs');
  assert.equal(created.status(), 201);
  const d = await created.json(), variant = crypto.randomUUID();
  const photo = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 100; c.height = 100;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#9955aa'; ctx.fillRect(0, 0, 100, 100);
    return [...new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer())];
  });
  const endpoint = base + '/api/admin/designs/' + d.id;
  const upload = await mobile.request.post(endpoint + '/photos?kind=original&variant=' + variant, { data: Buffer.from(photo), headers: { 'content-type': 'image/png' } });
  assert.equal(upload.status(), 201);
  const origin = (await upload.json()).id;
  assert.equal((await fetch(base + '/api/design-photos/' + origin)).status, 404);
  assert.equal((await mobile.request.get(base + '/api/admin/design-photos/' + origin)).status(), 200);
  assert.equal((await mobile.request.post(endpoint + '/publish')).status(), 409);

  let updated = await mobile.request.put(endpoint, { data: { updated: d.updated, name: 'Floral test design', type: 'Crepe', material: 'Cotton', widthCm: 140, composition: '100% cotton', sellUnit: 'm', priceMinor: 1290, costMinor: 390, designNo: 'PRIVATE-FIXTURE', colours: [{ id: variant, name: 'Purple', colourNo: 'SECRET-COLOUR', original: origin }] } });
  assert.equal(updated.status(), 200);
  assert.equal((await mobile.request.put(endpoint, { data: { updated: d.updated, name: 'Stale draft' } })).status(), 409);
  const generated = await mobile.request.post(endpoint + '/photos?kind=model&variant=' + variant, { data: Buffer.from(photo), headers: { 'content-type': 'image/png' } });
  assert.equal(generated.status(), 201);
  const model = (await generated.json()).id;
  assert.equal((await mobile.request.post(endpoint + '/publish')).status(), 200);
  assert.equal((await fetch(base + '/api/design-photos/' + origin)).status, 200);
  assert.equal((await fetch(base + '/api/design-photos/' + model)).status, 404);
  assert.equal((await mobile.request.post(endpoint + '/review', { data: { photo: model, state: 'approved' } })).status(), 200);
  assert.equal((await fetch(base + '/api/design-photos/' + model)).status, 404);
  assert.equal((await mobile.request.post(endpoint + '/publish')).status(), 200);
  const list = await (await fetch(base + '/api/designs')).json();
  const live = list.designs.find(x => x.id === d.id);
  assert.equal(live.colours[0].images[0].id, model);
  assert.doesNotMatch(JSON.stringify(live), /PRIVATE-FIXTURE|SECRET-COLOUR|costMinor/);
  await page.goto(base + '/en/fabric/?design=' + d.id);
  await page.getByRole('heading', { name: 'Floral test design' }).waitFor();
  await page.getByRole('button', { name: 'Fashion inspiration' }).click();
  assert.match(await page.locator('.design-product figcaption').textContent(), /Fabric is sold unstitched/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal((await mobile.request.delete(endpoint + '/publish')).status(), 200);
  assert.equal((await fetch(base + '/api/design-photos/' + model)).status, 404);
  await page.goto(base + '/admin/#/product/new');
  await page.getByText('Upload fabric photographs', { exact: true }).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal((await mobile.request.post(base + '/api/admin/session', { data: { pin: '2026' } })).status(), 401);
  assert.equal((await mobile.request.get(base + '/api/admin/staff', { headers: { origin: 'https://example.invalid' } })).status(), 401);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in' }).waitFor();
  assert.equal((await mobile.request.get(base + '/api/admin/chats')).status(), 401);
  assert.deepEqual(pageErrors, []);
  console.log('PASS mobile owner, chats, staff name and scope, inventory photos, private assets, review, published gallery, stale draft, unpublish and logout');
} finally {
  await browser.close();
}
