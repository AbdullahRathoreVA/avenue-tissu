// The reviews page (Abdullah, 28 Dec 2026): every published review on one page in six languages, reached from the
// menu; a form for a review about any fabric or about the shop; each review shown in the reader's language (a machine
// translation, said as such, with the original one tap away; only the text and the shop's reply are translated, never
// the name; what comes back must look like a translation); « Proche de l'équipe » on a review by someone close to
// the team. The Worker runs as on Cloudflare (src/worker/index.ts) against a node:sqlite database; the translator is a
// stand-in that says which language it was asked for.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';

ensureBuilt();
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const { useTranslator, guessLang, looksLikeTranslation, RETRY_HOURS } = await import('../src/worker/review-translate.ts');
const { reviewsHtml, HOW_MORE } = await import('../src/client/reviews-view.ts');
const { makeT } = await import('../src/core/i18n.ts');
const { path } = await import('../src/config/routes.ts');

const DB = d1(), KEY = 'test-owner-key-reviews-page-0123456789', BASE = 'https://shop.test';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' } as Record<string, unknown>;
const waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
const call = async (p: string, o: { method?: string; body?: unknown; auth?: boolean } = {}) => {
  const r = await worker.fetch(new Request(BASE + p, { method: o.method || 'GET', headers: { origin: BASE, 'cf-connecting-ip': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, ctx);
  await settle();
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as Record<string, any> : {} as Record<string, any> };
};
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; name: Record<string, string>; variants: unknown[] }[] };
const P = cat.products.find(p => p.status === 'published' && p.unit !== 'piece' && p.variants.length)!;
/** What the stand-in translator was given, and a switch to make it fail or answer junk. */
const asked: { text: string; from: string; to: string }[] = [];
let mode: 'ok' | 'fail' | 'junk' = 'ok';
useTranslator(async (text, from, to) => { asked.push({ text, from, to }); return mode === 'fail' ? null : mode === 'junk' ? `See https://spam.example for ${text}` : `[${to}] ${text}`; });
const FR_BODY = 'Très beau velours, la couleur est exactement comme sur la photo et la livraison était rapide.';
const DE_BODY = 'Schnelle Lieferung und sehr freundlicher Kontakt, der Stoff ist wirklich schön.';
const send = (b: Record<string, unknown>) => call('/api/reviews', { method: 'POST', body: { rating: 5, month: '', website: '', ...b } });
const byName = async (name: string) => ((await call('/api/admin/reviews', { auth: true })).json.reviews as { id: string; name: string }[]).find(r => r.name === name)!.id;

test('R1 the reviews page is built in six languages, in the menu and the sitemap, and draws itself in the browser', () => {
  for (const l of LANGS) {
    const html = readFileSync(`dist${path(l, 'reviews')}index.html`, 'utf8');
    assert.match(html, /data-page="reviews"/, l);
    assert.match(html, /<h1 id="rvp-h">[^<]+<\/h1>/, l);
    assert.match(html, /data-all-reviews/, l);
    assert.match(html, /<noscript>/, l);
    const home = readFileSync(`dist/${l}/index.html`, 'utf8');
    assert.ok(home.includes(`href="${path(l, 'reviews')}"`), `${l}: the menu links to the reviews page`);
    assert.ok(readFileSync(`dist/sitemap-${l}.xml`, 'utf8').includes(path(l, 'reviews')), `${l}: in the sitemap`);
  }
  assert.ok(readFileSync('src/client/site.ts', 'utf8').includes("if (page === 'reviews') void import('./reviews.ts').then(m => m.mountAll())"));
  assert.match(readFileSync('src/views/site.ts', 'utf8'), /real-footer[\s\S]*?path\(l,'reviews'\)/, 'the live footer links to it');
});

test('R2 any visitor can review a fabric or the shop; only published reviews are listed, with their fabric', async () => {
  assert.equal((await send({ product: P.id, name: 'Camille', body: FR_BODY, lang: 'fr' })).status, 200);
  assert.equal((await send({ product: 'shop', rating: 4, name: 'Hannah', body: DE_BODY, lang: 'de' })).status, 200);
  assert.equal((await send({ product: 'no-such-fabric-xyz', name: 'Lou', body: FR_BODY, lang: 'fr' })).status, 400);
  const before = (await call('/api/reviews/all?lang=en')).json;
  assert.equal(before.count, 0, 'nothing is shown before the owner publishes it');
  assert.ok((before.fabrics as { id: string }[]).some(f => f.id === P.id), 'the form lists the published fabrics');
  for (const n of ['Camille', 'Hannah']) assert.equal((await call(`/api/admin/reviews/${await byName(n)}`, { method: 'POST', auth: true, body: { status: 'approved' } })).status, 200);
  const all = (await call('/api/reviews/all?lang=en')).json;
  assert.equal(all.count, 2); assert.equal(all.average, 4.5);
  const cam = all.reviews.find((r: any) => r.name === 'Camille'), han = all.reviews.find((r: any) => r.name === 'Hannah');
  assert.equal(cam.product, P.id); assert.equal(cam.fabric, P.name.en || P.name.fr); assert.ok(cam.url.startsWith('/en/'), cam.url);
  assert.equal(han.product, 'shop'); assert.equal(han.fabric, ''); assert.equal(han.url, '');
});

test('R3 a published review reaches every reader in their language: translated, labelled, never the name', async () => {
  // publishing translated each review into the five other languages, once
  assert.equal(asked.filter(a => a.text === FR_BODY).length, 5);
  assert.equal(asked.filter(a => a.text === DE_BODY).length, 5);
  assert.ok(!asked.some(a => /Camille|Hannah/.test(a.text)), 'the name is never sent to the translator');
  assert.deepEqual(asked.filter(a => a.text === FR_BODY).map(a => a.from), Array(5).fill('fr'));
  assert.deepEqual(asked.filter(a => a.text === DE_BODY).map(a => a.from), Array(5).fill('de'), 'the language is read from the text');
  const en = (await call('/api/reviews/all?lang=en')).json.reviews as any[];
  assert.deepEqual(en.find(r => r.name === 'Camille').tr, { from: 'fr', body: `[en] ${FR_BODY}` });
  assert.equal(en.find(r => r.name === 'Camille').body, FR_BODY, 'the original stays with it');
  const fr = (await call('/api/reviews/all?lang=fr')).json.reviews as any[];
  assert.equal(fr.find(r => r.name === 'Camille').tr, undefined, 'a French reader reads the French original');
  assert.equal(fr.find(r => r.name === 'Hannah').tr.body, `[fr] ${DE_BODY}`);
  const ar = (await call(`/api/reviews?product=${P.id}&lang=ar`)).json.reviews as any[];
  assert.equal(ar[0].tr.body, `[ar] ${FR_BODY}`, 'the fabric page too');
  // the shop's reply is translated with it, and again when it changes
  const id = await byName('Camille');
  await call(`/api/admin/reviews/${id}`, { method: 'POST', auth: true, body: { reply: 'Merci beaucoup pour votre avis, à bientôt !' } });
  assert.equal(((await call('/api/reviews/all?lang=en')).json.reviews as any[]).find(r => r.name === 'Camille').tr.reply, '[en] Merci beaucoup pour votre avis, à bientôt !');
  await call(`/api/admin/reviews/${id}`, { method: 'POST', auth: true, body: { reply: 'Merci Camille, ravis que le velours vous plaise.' } });
  assert.equal(((await call('/api/reviews/all?lang=de')).json.reviews as any[]).find(r => r.name === 'Camille').tr.reply, '[de] Merci Camille, ravis que le velours vous plaise.');
});

test('R4 an answer that does not look like a translation is never shown, and a failure is not retried at once', async () => {
  mode = 'junk';
  assert.equal((await send({ product: P.id, rating: 3, name: 'Inès', body: 'Couleur un peu plus claire que sur la photo, mais très bonne qualité.', lang: 'fr' })).status, 200);
  const id = await byName('Inès');
  await call(`/api/admin/reviews/${id}`, { method: 'POST', auth: true, body: { status: 'approved' } });
  const en = ((await call('/api/reviews/all?lang=en')).json.reviews as any[]).find(r => r.name === 'Inès');
  assert.equal(en.tr, undefined, 'a link in the answer: the original is shown');
  mode = 'ok';
  const n = asked.length;
  await call('/api/reviews/all?lang=en');
  assert.equal(asked.length, n, `a failed language waits ${RETRY_HOURS} hours before another try`);
  assert.equal(looksLikeTranslation('Très bon tissu, merci.', '<b>Very good fabric</b>'), false);
  assert.equal(looksLikeTranslation('Très bon tissu, merci.', 'Call +33 6 12 34 56 78'), false);
  assert.equal(looksLikeTranslation('Très bon tissu, merci beaucoup.', 'Very good fabric, thank you very much.'), true);
  assert.equal(guessLang('قماش جميل جدا والتوصيل سريع', 'fr'), 'ar');
  assert.equal(guessLang('The fabric is lovely and the delivery was fast', 'fr'), 'en');
  assert.equal(guessLang('Top !', 'it'), 'it', 'too short to tell: the page it was sent from');
});

test('R5 « Close to the team »: the owner marks it, the review says it', async () => {
  const id = await byName('Hannah');
  assert.equal((await call(`/api/admin/reviews/${id}`, { method: 'POST', auth: true, body: { close: true } })).status, 200);
  assert.equal(((await call('/api/reviews/all?lang=fr')).json.reviews as any[]).find(r => r.name === 'Hannah').close, true);
  assert.equal(((await call('/api/reviews/all?lang=fr')).json.reviews as any[]).find(r => r.name === 'Camille').close, false);
  await call(`/api/admin/reviews/${id}`, { method: 'POST', auth: true, body: { close: false } });
  assert.equal(((await call('/api/reviews/all?lang=fr')).json.reviews as any[]).find(r => r.name === 'Hannah').close, false);
});

test('R6 the page shows the translation and its label, the original one tap away, the tag, and the form in six languages', async () => {
  const en = (await import('../src/i18n/en.ts')).default as Record<string, string>, fr = (await import('../src/i18n/fr.ts')).default as Record<string, string>;
  const review = { id: 'x', rating: 5, name: 'Camille', body: FR_BODY, lang: 'fr', at: '2026-12-28', published: '2026-12-28', verified: false, invited: false, featured: false, reply: 'Merci !', close: true, tr: { from: 'fr', body: 'Very beautiful velvet.', reply: 'Thanks!' }, product: 'shop', fabric: '', url: '' };
  const html = reviewsHtml({ reviews: [review], count: 1, average: 5 }, makeT(en, fr), { intl: 'en-GB', token: '', email: 'support@x.test', all: true, fabrics: [{ id: P.id, name: 'Velvet' }] });
  assert.match(html, /Very beautiful velvet\./);
  assert.match(html, /Machine translation · original language: French/);
  assert.match(html, /<details><summary>Show the original<\/summary><p dir="auto" lang="fr">Très beau velours/);
  assert.match(html, /<span class="rv-invited-tag">Close to the team<\/span>/);
  assert.match(html, /<\/p><b>Reply from Avenue Tissu<\/b><p dir="auto">Merci !<\/p><\/details>/, 'the original reply is labelled as the shop reply');
  assert.match(html, /<div class="rv-reply"><b>Reply from Avenue Tissu<\/b><p dir="auto">Thanks!<\/p>/);
  assert.match(html, /Review of the shop/);
  assert.match(html, /<select name="product" required><option value="">—<\/option><option value="shop">The shop: service, delivery<\/option><option value="[^"]+">Velvet<\/option>/);
  assert.doesNotMatch(html, /id="rv-h"/, 'the page has its own heading');
  const pdp = reviewsHtml({ reviews: [], count: 0, average: null }, makeT(en, fr), { intl: 'en-GB', token: '', email: 'support@x.test', allUrl: '/en/reviews/' });
  assert.match(pdp, /<a href="\/en\/reviews\/">See all customer reviews<\/a>/);
  assert.doesNotMatch(pdp, /name="product"/, 'on a fabric page the fabric is the page');
  for (const l of LANGS) {
    const words = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    for (const k of ['nav.reviews', 'rvp.title', 'rvp.desc', 'rvp.lead', 'rvp.loading', 'rvp.offline', 'rv.fabric', 'rv.shopOption', 'rv.needFabric', 'rv.aboutShop', 'rv.onFabric', 'rv.translated', 'rv.original', 'rv.close', 'rv.seeAll', ...HOW_MORE]) assert.ok(words[k]?.trim(), `${l}: ${k}`);
    assert.match(words['rv.translated'], /\{lang\}/, l);
  }
  for (const l of LANGS) assert.ok(readFileSync(`dist${path(l, 'legal')}index.html`, 'utf8').length > 0);
  assert.match(readFileSync(`dist${path('fr', 'legal')}index.html`, 'utf8'), /traduit automatiquement/);
  assert.match(readFileSync(`dist${path('en', 'legal')}index.html`, 'utf8'), /translated automatically/);
});
