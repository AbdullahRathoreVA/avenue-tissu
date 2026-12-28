// The Meta Pixel and the Conversions API's shared rules (core/meta.ts), the shop's security policy, the six privacy
// texts and what the production build ships (Abdullah, 27 Dec 2026: « make the pixel thing too »):
// - the Pixel only on the live shop's own pages, after the advertising consent, never in the back office or on a team
//   device; each step maps to one Meta standard event with the colour's AT- number and the price shown;
// - user_data normalised and hashed as Meta's « Customer information parameters » ask, with no raw personal data left;
// - no Meta script: each event is an image request the shop builds (core/meta.ts pixelUrl), with nothing typed in a form;
// - the shop's CSP adds www.facebook.com for images only; the back office's names no Meta host;
// - the privacy and cookie texts in the six languages name Meta, its purpose, the consent and the US transfer;
// - a visitor who has not accepted downloads no extra byte: the Pixel is its own small module, loaded on demand.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import * as M from '../src/core/meta.ts';

// this file's own production build (build.test.ts rewrites .prod while the files run side by side)
const PROD = '.real-test/meta-prod';
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

test('the Pixel runs only on the live shop\'s own pages, after the advertising consent, never in the back office or on a team device', () => {
  const ok = { marketing: true, prod: true, page: 'product', path: '/fr/tissus/velours/' };
  assert.equal(M.pixelAllowed(ok), true);
  assert.equal(M.pixelAllowed({ ...ok, marketing: false }), false, 'no consent (refused or not chosen yet): nothing');
  assert.equal(M.pixelAllowed({ ...ok, prod: false }), false, 'a demonstration build never loads it');
  assert.equal(M.pixelAllowed({ ...ok, team: true }), false, 'a team device is never measured');
  assert.equal(M.pixelAllowed({ ...ok, page: undefined }), false, 'a page without the shop\'s layout (the back office, the TV, the staff app)');
  for (const path of ['/admin/', '/admin/ventes/', '/atelier/', '/display/', '/equipe/', '/admin'])
    assert.equal(M.pixelAllowed({ ...ok, path }), false, path);
  assert.equal(M.pixelAllowed({ ...ok, path: '/fr/administration-des-tissus/' }), true, 'only the back office\'s own addresses are refused');
});

test('each step is one Meta standard event: the AT- numbers as content_ids, the price shown as value, in euros', () => {
  assert.deepEqual(M.PIXEL_EVENTS, { page_view: 'PageView', view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout' });
  assert.equal(M.isPixelStep('search'), false, 'a search would send typed text: never');
  assert.equal(M.isPixelStep('purchase'), false, 'Purchase comes only from the confirmation of a real paid order');
  assert.deepEqual(M.pixelCustom('view_item', { ids: ['AT-0123-02'], valueMinor: 1499 }), { content_ids: ['AT-0123-02'], content_type: 'product', value: 14.99, currency: 'EUR' });
  assert.deepEqual(M.pixelCustom('add_to_cart', { ids: ['AT-0123-02'], valueMinor: 4497, items: [{ id: 'AT-0123-02', quantity: 3 }] }),
    { content_ids: ['AT-0123-02'], content_type: 'product', contents: [{ id: 'AT-0123-02', quantity: 3 }], num_items: 1, value: 44.97, currency: 'EUR' });
  assert.deepEqual(M.pixelCustom('page_view', { ids: ['AT-1'], valueMinor: 1 }), {}, 'PageView carries nothing');
  assert.deepEqual(M.purchaseCustom({ valueMinor: 5230, ids: ['AT-1', 'AT-2'], n: 2 }), { content_ids: ['AT-1', 'AT-2'], content_type: 'product', value: 52.3, currency: 'EUR', num_items: 2 });
  assert.deepEqual(M.factsFrom(5230, [{ sku: 'AT-1' }, { sku: '' }, {}]), { valueMinor: 5230, ids: ['AT-1'], n: 3 });
});

test('event ids: the Purchase\'s is the order\'s own in the browser and the Worker; every other event gets a fresh one', () => {
  const id = 'A1B2C3D4-0000-4000-8000-1234567890AB';
  assert.equal(M.purchaseEventId(id), M.purchaseEventId(id.toLowerCase()));
  assert.equal(M.purchaseEventId(id), 'purchase.a1b2c3d4-0000-4000-8000-1234567890ab');
  const a = M.newEventId('add_to_cart'), b = M.newEventId('add_to_cart');
  assert.notEqual(a, b);
  assert.match(a, /^add_to_cart\.[a-z0-9]+\.[a-z0-9]+$/);
});

test('no Meta script on the shop: each event is one image request to www.facebook.com/tr that the shop builds itself, with nothing typed in a form', () => {
  // the checker (27 Dec 2026) saw Meta's own fbevents.js, ruled by its dataset config, send a blinded form of the buyer's
  // e-mail (« Privacy Preserving Data Lookup ») on the order form's pay click; the shop therefore runs none of Meta's code
  assert.equal('PIXEL_SRC' in M, false, 'the shop names no Meta script to load');
  assert.deepEqual(M.PIXEL_CSP, { img: 'https://www.facebook.com' }, 'one host, images only');
  assert.equal(M.PIXEL_ENDPOINT, 'https://www.facebook.com/tr/');
  const url = M.pixelUrl({ ev: 'ViewContent', eid: 'view_item.abc.def', page: 'https://avenuetissu.com/fr/tissu/velours/?fbclid=IwAR0x&email=camille%40example.test#top',
    custom: M.pixelCustom('add_to_cart', { ids: ['AT-000056-01'], valueMinor: 375, items: [{ id: 'AT-000056-01', quantity: 2 }] }), fbp: 'fb.1.1735300000000.1234567890', fbc: 'fb.1.1735300000000.IwAR0x', ts: 1_766_800_000_123 });
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, 'https://www.facebook.com/tr/');
  const q = Object.fromEntries(u.searchParams);
  assert.deepEqual(q, {
    id: '2581393902382803', ev: 'ViewContent', dl: 'https://avenuetissu.com/fr/tissu/velours/',
    'cd[content_ids]': '["AT-000056-01"]', 'cd[content_type]': 'product', 'cd[contents]': '[{"id":"AT-000056-01","quantity":2}]', 'cd[num_items]': '1', 'cd[value]': '3.75', 'cd[currency]': 'EUR',
    fbp: 'fb.1.1735300000000.1234567890', fbc: 'fb.1.1735300000000.IwAR0x', eid: 'view_item.abc.def', ts: '1766800000123',
  }, 'the page address without its query or anchor; no ud[…], no rl');
  assert.doesNotMatch(url, /ud%5B|ud\[|camille|example\.test|email/i);
  assert.equal(M.pixelUrl({ ev: 'Lead', eid: 'x.1', page: 'https://avenuetissu.com/', ts: 1 }), '', 'only the five events the shop chose');
  assert.equal(M.pixelUrl({ ev: 'PageView', eid: 'bad id<', page: 'https://avenuetissu.com/', ts: 1 }), '', 'an odd event id: nothing');
  const bare = new URL(M.pixelUrl({ ev: 'Purchase', eid: M.purchaseEventId('ID-1'), page: 'not a url', fbp: '<script>', fbc: '', ts: 5 }));
  assert.deepEqual([...bare.searchParams.keys()], ['id', 'ev', 'eid', 'ts'], 'a broken page address or cookie is left out');
});

test('Meta\'s browser ids are made by the shop in Meta\'s documented form and kept 90 days: _fbp always, _fbc from an ad click\'s fbclid', () => {
  assert.equal(M.FB_COOKIE_DAYS, 90);
  const fbp = M.newFbp('avenuetissu.com', 1_766_800_000_123, 1234567890);
  assert.equal(fbp, 'fb.1.1766800000123.1234567890');
  assert.equal(M.fbCookie(fbp), fbp, 'the Worker accepts it for the Conversions API');
  assert.equal(M.newFbp('www.avenuetissu.com', 1_766_800_000_123, 42), 'fb.2.1766800000123.42');
  assert.equal(M.fbcFrom('IwAR0abc_-9', 'avenuetissu.com', 1_766_800_000_123), 'fb.1.1766800000123.IwAR0abc_-9');
  assert.equal(M.fbCookie(M.fbcFrom('IwAR0abc_-9', 'avenuetissu.com', 1_766_800_000_123)), 'fb.1.1766800000123.IwAR0abc_-9');
  for (const bad of [null, '', 'a b', '<x>', 'x'.repeat(241), 'IwAR"0']) assert.equal(M.fbcFrom(bad, 'avenuetissu.com', 1), '', String(bad));
});

test('user_data is normalised as Meta asks: e-mail, phone with the country code, letters only, postcode, country', () => {
  assert.equal(M.normEmail('  Camille.T@Example.FR '), 'camille.t@example.fr');
  assert.equal(M.normPhone('06 11 22 33 44', 'FR'), '33611223344');
  assert.equal(M.normPhone('+33 6 11 22 33 44', 'FR'), '33611223344');
  assert.equal(M.normPhone('0033611223344', 'FR'), '33611223344');
  assert.equal(M.normPhone('+33 (0)6 11 22 33 44', 'FR'), '33611223344');
  assert.equal(M.normPhone('0471 12 34 56', 'BE'), '32471123456');
  assert.equal(M.normPhone('333 123 4567', 'IT'), '393331234567', 'Italy keeps no trunk 0 to drop');
  assert.equal(M.normPhone('612 345 678', 'ES'), '34612345678');
  assert.equal(M.normPhone('050 123 4567', 'SA'), '966501234567');
  assert.equal(M.normPhone('', 'FR'), '');
  assert.equal(M.normLetters('Valéry-Anne'), 'valéryanne', 'accents kept, dashes and spaces gone');
  assert.equal(M.normLetters('Saint-Étienne'), 'saintétienne');
  assert.equal(M.normLetters('O\'Brien 2'), 'obrien');
  assert.equal(M.normZip('69 003'), '69003');
  assert.equal(M.normZip('SW1A 1AA'), 'sw1a1aa');
  assert.equal(M.normZip('1000-001'), '1000001');
  assert.equal(M.normCountry('FR'), 'fr');
  assert.equal(M.normCountry('France'), '');
  assert.equal(M.fbCookie('fb.1.1735300000000.1234567890'), 'fb.1.1735300000000.1234567890');
  assert.equal(M.fbCookie('fb.1.1735300000000.IwAR0abc-_.x'), 'fb.1.1735300000000.IwAR0abc-_.x');
  assert.equal(M.fbCookie('<script>'), '');
  assert.equal(M.fbCookie('fb.1.12.x'), '');
});

test('the Purchase sent to Meta holds SHA-256 hashes only: no e-mail, phone, name, town or postcode in clear', async () => {
  const contact = { email: ' Camille@Example.test ', phone: '06 11 22 33 44', first: 'Camille', last: 'Testeuse-Dupré', city: 'Lyon', postcode: '69 003', country: 'FR', externalId: 'Camille@Example.test' };
  const user = await M.hashedUser(contact);
  assert.deepEqual(user, {
    em: [sha('camille@example.test')], ph: [sha('33611223344')], fn: [sha('camille')], ln: [sha('testeusedupré')],
    ct: [sha('lyon')], zp: [sha('69003')], country: [sha('fr')], external_id: [sha('camille@example.test')],
  });
  for (const v of Object.values(user)) assert.match(v![0], /^[0-9a-f]{64}$/);
  assert.deepEqual(await M.hashedUser({ email: 'a@b.test' }), { em: [sha('a@b.test')] }, 'empty fields are left out');
  const ev = M.capiEvent({ eventId: M.purchaseEventId('ID-1'), timeMs: 1_766_800_000_123, facts: { valueMinor: 5230, ids: ['AT-1'], n: 1 },
    c: { user, ip: '203.0.113.7', ua: 'Mozilla/5.0 Test', fbp: 'fb.1.1735300000000.1234567890', fbc: '', url: 'https://avenuetissu.com/fr/commande/' } });
  assert.equal(ev.event_name, 'Purchase');
  assert.equal(ev.event_time, 1_766_800_000);
  assert.equal(ev.event_id, 'purchase.id-1');
  assert.equal(ev.action_source, 'website');
  assert.equal(ev.event_source_url, 'https://avenuetissu.com/fr/commande/');
  assert.deepEqual(ev.custom_data, { content_ids: ['AT-1'], content_type: 'product', value: 52.3, currency: 'EUR', num_items: 1 });
  assert.equal(ev.user_data.client_ip_address, '203.0.113.7', 'IP, browser and Meta\'s cookies are never hashed (Meta\'s rule)');
  assert.equal(ev.user_data.client_user_agent, 'Mozilla/5.0 Test');
  assert.equal(ev.user_data.fbp, 'fb.1.1735300000000.1234567890');
  assert.equal('fbc' in ev.user_data, false, 'an empty cookie is left out');
  const text = JSON.stringify(ev).toLowerCase();
  for (const raw of ['camille', 'example.test', '0611223344', '611223344', 'testeuse', 'dupré', 'lyon', '69003', '69 003'])
    assert.equal(text.includes(raw), false, `no ${raw} in clear`);
});

test('the shop\'s CSP lets the Pixel send images to www.facebook.com and nothing else: no Meta script, no other host; the back office, the TV and the staff app allow none', () => {
  ensureBuilt(PROD, ['--mode=production']);
  const h = readFileSync(`${PROD}/_headers`, 'utf8');
  const blocks = h.split(/\n(?=\/)/);
  const policy = (path: string) => blocks.find(b => b.startsWith(`${path}\n`))?.match(/Content-Security-Policy: (.+)/)?.[1] || '';
  const shop = policy('/*');
  assert.ok(shop, 'the shop has its policy');
  const dir = (p: string, d: string) => p.split(';').map(x => x.trim()).find(x => x.startsWith(`${d} `)) || '';
  assert.match(dir(shop, 'img-src'), / https:\/\/www\.facebook\.com(?: |$)/);
  assert.doesNotMatch(dir(shop, 'script-src'), /facebook/, 'no Meta script may run on the shop');
  assert.doesNotMatch(dir(shop, 'connect-src'), /facebook/, 'no fetch or beacon to Meta');
  assert.doesNotMatch(shop, /facebook\.net|facebook\.com\/|\*\.facebook|https:\/\/facebook\.com|graph\.facebook|unsafe-eval/, 'no wider host, no path wildcard, no eval');
  assert.equal((shop.match(/facebook/g) || []).length, 1, 'one mention: images');
  const priv = blocks.filter(b => /^\/(admin|atelier|display|equipe)/.test(b) && b.includes('Content-Security-Policy'));
  assert.ok(priv.length >= 1, 'the private pages have their own policy');
  for (const b of priv) assert.doesNotMatch(b, /facebook/, b.split('\n')[0]);
});

// Abdullah's decision of 28 Dec 2026: Cloudflare Web Analytics, which Cloudflare's edge injects into every page, may run on
// the shop (Cloudflare's CSP reference: script-src static.cloudflareinsights.com; connect-src cloudflareinsights.com)
test('the shop\'s CSP names exactly three outside hosts, each in its one directive (Meta images, Cloudflare Web Analytics script and beacon); the private pages allow no analytics', () => {
  ensureBuilt(PROD, ['--mode=production']);
  const h = readFileSync(`${PROD}/_headers`, 'utf8');
  const blocks = h.split(/\n(?=\/)/);
  const shop = blocks.find(b => b.startsWith('/*\n'))?.match(/Content-Security-Policy: (.+)/)?.[1] || '';
  const hosts = (p: string) => Object.fromEntries(p.split(';').map(x => x.trim().split(/\s+/)).map(([d, ...v]) => [d, v.filter(x => !x.startsWith("'") && !/^(data|blob):$/.test(x))]).filter(([, v]) => (v as string[]).length));
  assert.deepEqual(hosts(shop), {
    'img-src': ['https://www.facebook.com'],
    'script-src': ['https://static.cloudflareinsights.com'],
    'connect-src': ['https://cloudflareinsights.com'],
  }, 'exactly these hosts and no other: no Meta script (connect.facebook.net), no fetch to Meta, no wildcard');
  assert.doesNotMatch(shop, /\*|unsafe-eval|facebook\.net|http:/);
  const priv = blocks.filter(b => /^\/(admin|atelier|display|equipe)/.test(b) && b.includes('Content-Security-Policy'));
  assert.ok(priv.length >= 4, 'the back office, the workshop, the TV and the staff app each keep their policy');
  for (const b of priv) {
    const p = b.match(/Content-Security-Policy: (.+)/)![1];
    assert.doesNotMatch(p, /cloudflareinsights|facebook/, b.split('\n')[0]);
    assert.match(p, /connect-src 'self';/, `${b.split('\n')[0]}: no outside fetch`);
  }
});

test('the privacy and cookie texts name Meta, its purpose, the consent, the withdrawal and the US transfer, in the six languages', async () => {
  const files = ['legal-text', 'legal-en', 'legal-es', 'legal-de', 'legal-it', 'legal-ar'];
  for (const f of files) {
    const s = readFileSync(`src/views/${f}.ts`, 'utf8');
    assert.match(s, /Meta Platforms Ireland Ltd/, f);
    assert.match(s, /Data Privacy Framework/, `${f}: the US transfer`);
    assert.match(s, /Facebook/, f);
    assert.match(s, /Instagram/, f);
    assert.match(s, /SHA-256/, `${f}: hashed before sending`);
    assert.match(s, /_fbp/, `${f}: Meta's cookies named`);
    assert.match(s, /https:\/\/www\.facebook\.com\/privacy\/policy\//, `${f}: Meta's own privacy policy linked`);
    assert.match(s, /90/, `${f}: the cookies' lifetime`);
    assert.match(s, /Meta Platforms Ireland Ltd[^<]{0,400}(responsables conjoints|joint controllers|corresponsables|gemeinsam Verantwortliche|contitolari|مسؤولَين مشتركَين)|(responsables conjoints|joint controllers|corresponsables|gemeinsam Verantwortliche|contitolari|مسؤولَين مشتركَين)[^<]{0,400}Meta Platforms Ireland Ltd/, `${f}: joint controllers with Meta`);
    assert.doesNotMatch(s, /fbevents|cifrad/, `${f}: no Meta script named; hashing is not encryption`);
    assert.doesNotMatch(s, /no advertising tracker|aucun traceur publicitaire|ningún rastreador publicitario|keine Werbe-Tracker|kein Werbe-Tracker|alcun tracciatore pubblicitario|أي أداة تتبّع إعلانية/, `${f}: the old « no advertising tracker » sentence is gone`);
  }
});

test('a visitor who has not accepted gets no extra byte: the Pixel is its own module, loaded only on demand, and no page names Meta', () => {
  ensureBuilt(PROD, ['--mode=production']);
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]);
  const js = walk(`${PROD}/js`).filter(f => f.endsWith('.js')).map(f => f.replace(/\\/g, '/'));
  const pixelFile = js.find(f => f.endsWith('/client/meta-pixel.js'));
  assert.ok(pixelFile, 'the Pixel ships as its own module');
  const pixel = readFileSync(pixelFile, 'utf8');
  assert.ok(pixel.length < 6000, `small (${pixel.length} bytes)`);
  assert.doesNotMatch(pixel, /createElement\(\s*['"]script|\.src\s*=\s*[^;]*\.js\b/, 'the Pixel module adds no script to the page');
  for (const f of js) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /fbevents|connect\.facebook\.net|signals\/pdl/, `${f}: no Meta script anywhere in the shop`);
    assert.doesNotMatch(s, /^\s*import\s[^(]*['"][^'"]*meta-pixel\.js['"]/m, `${f}: the Pixel only through a dynamic import`);
    if (!f.endsWith('/client/meta-pixel.js')) assert.doesNotMatch(s, /^\s*import\s[^(]*['"][^'"]*core\/meta\.js['"]/m, `${f}: core/meta only behind the Pixel`);
  }
  for (const page of ['fr/index.html', 'en/index.html', 'fr/commande/index.html'])
    if (existsSync(`${PROD}/${page}`)) assert.doesNotMatch(readFileSync(`${PROD}/${page}`, 'utf8').replace(/<meta name="facebook-domain-verification" content="[a-z0-9]+">/, ''), /facebook|fbevents|meta-pixel|core\/meta\.js/, `${page} asks Meta for nothing (the domain verification meta is inert text Meta's crawler reads; it fetches nothing)`);
  assert.equal(js.some(f => /meta-capi/.test(f)), false, 'the Worker\'s code is not shipped to browsers');
});

test('the built legal page shows the Meta passage in each of the six languages', () => {
  ensureBuilt(PROD, ['--mode=production']);
  const pages = readdirSync(PROD).filter(l => /^(fr|en|es|de|it|ar)$/.test(l)).flatMap(l => readdirSync(`${PROD}/${l}`).map(d => `${PROD}/${l}/${d}/index.html`))
    .filter(f => existsSync(f) && readFileSync(f, 'utf8').includes('id="privacy"'));
  assert.equal(new Set(pages.map(p => p.split('/')[2])).size, 6, pages.join(' '));
  for (const p of pages) {
    const h = readFileSync(p, 'utf8');
    assert.match(h, /Meta Platforms Ireland Ltd/, p);
    assert.match(h, /Data Privacy Framework/, p);
    assert.match(h, /_fbp/, p);
  }
});

test('the privacy and cookie texts name Cloudflare Web Analytics, cookie-free and storing nothing on the device, in the six languages', () => {
  for (const f of ['legal-text', 'legal-en', 'legal-es', 'legal-de', 'legal-it', 'legal-ar']) {
    const s = readFileSync(`src/views/${f}.ts`, 'utf8');
    assert.equal((s.match(/Cloudflare Web Analytics/g) || []).length, 1, `${f}: named once, in the privacy list`);
    assert.match(s, /\(Cloudflare Web Analytics\)[^<]*(sans cookie|cookie-free|sin cookies|ohne Cookies|senza cookie|من دون ملفات تعريف الارتباط)/, f);
    assert.match(s, /(statistiques de visite de Cloudflare n’enregistrent rien|visit statistics store nothing|Cloudflare no guardan nada|Cloudflare speichert nichts|Cloudflare non salvano nulla|إحصاءات الزيارات من Cloudflare شيئًا)/, `${f}: the cookie text says it stores nothing`);
  }
});
