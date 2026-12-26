// Real reviews only (owner, 18 Dec 2026: « remove every simulated part »). The sample reviews the shop once wrote (the
// order of 11 Dec 2026) are gone: the shop never gets one, in any language, on any fabric; their owner routes are gone;
// and no built file carries review data the shop does not have (no stars, no aggregateRating, no Review in structured data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { ensureBuilt } from './dist.ts';
const { reviews } = await import('../src/worker/reviews.ts');
type Six = Record<'fr' | 'en' | 'es' | 'de' | 'it' | 'ar', string>;
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const six = (fr: string, en: string, es: string, de: string, it: string, ar: string): Six => ({ fr, en, es, de, it, ar });
const fabric = (id: string, name: Six, colours: Six[]) => ({ id, status: 'published', unit: 'm', widthCm: 110, name, variants: colours.map((c, i) => ({ id: `${id}-0${i + 1}`, colour: c.fr, colourName: c })) });
const RASP = six('Framboise', 'Raspberry', 'Frambuesa', 'Himbeere', 'Lampone', 'توت العليق'), BLUE = six('Bleu', 'Blue', 'Azul', 'Blau', 'Blu', 'أزرق');
const CAT = { products: [
  fabric('at-000001', six('Fraises', 'Strawberries', 'Fresas', 'Erdbeeren', 'Fragole', 'فراولة'), [RASP, BLUE]),
  fabric('at-000002', six('Ondes', 'Waves', 'Ondas', 'Wellen', 'Onde', 'أمواج'), [BLUE]),
  fabric('at-000003', six('Rosiers', 'Rose bushes', 'Rosales', 'Rosenranken', 'Roseti', 'شجيرات الورد'), [RASP]),
  fabric('at-000005', six('Cerises', 'Cherries', 'Cerezas', 'Kirschen', 'Ciliegie', 'كرز'), [RASP, BLUE]),
  fabric('at-000008', six('Léopard', 'Leopard', 'Leopardo', 'Leopard', 'Leopardo', 'نمر'), [BLUE]),
  fabric('at-000009', six('Pois', 'Polka dots', 'Lunares', 'Punkte', 'Pois', 'منقّط'), [RASP]),
], paths: {}, fabricSeg: {} };
const KEY = 'test-owner-key-samples-0123456789';
const env = () => ({ DB: d1(), ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response(JSON.stringify(CAT)) } }) as never;
const call = async (e: never, path: string, o: { method?: string; body?: unknown; owner?: boolean } = {}) => {
  const r = await reviews(new Request('http://shop.test' + path, { method: o.method || 'GET', headers: { origin: 'http://shop.test', 'content-type': 'application/json', 'cf-connecting-ip': String(Math.random()), ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), e, new URL('http://shop.test' + path));
  return { status: r.status, json: await r.json() as Record<string, any> };
};

test('S1: the sample review module is gone, and nothing in the sources imports it', () => {
  assert.equal(existsSync('src/worker/review-samples.ts'), false);
  const src = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? src(p) : p.endsWith('.ts') ? [p] : []; });
  for (const f of [...src('src'), 'scripts/build.ts']) assert.ok(!/review-samples|REVIEW_SAMPLES|reviews\/samples/.test(readFileSync(f, 'utf8')), f);
});

test('S4: the shop never gets a sample review, in any language, on any fabric', async () => {
  const e = env();
  for (const id of ['at-000001', 'at-000003', 'at-000005', 'lin-absent']) for (const l of [...LANGS, 'xx']) {
    const j = (await call(e, `/api/reviews?product=${id}&lang=${l}`)).json;
    assert.deepEqual([j.count, j.average, j.reviews.length, j.samples], [0, null, 0, undefined], `${id} ${l}`);
  }
});

test('S5: a published customer review is shown and counted; hidden, it goes, and nothing takes its place', async () => {
  const e = env();
  assert.equal((await call(e, '/api/reviews', { method: 'POST', body: { product: 'at-000005', rating: 2, name: 'Nadia', body: 'La couleur est plus foncée que sur la photo.', lang: 'fr' } })).status, 200);
  assert.deepEqual((await call(e, '/api/reviews?product=at-000005&lang=fr')).json.reviews, [], 'a review waiting for the owner is not shown');
  const [r] = (await call(e, '/api/admin/reviews', { owner: true })).json.reviews;
  await call(e, `/api/admin/reviews/${r.id}`, { method: 'POST', owner: true, body: { status: 'approved' } });
  const shown = (await call(e, '/api/reviews?product=at-000005&lang=fr')).json;
  assert.deepEqual([shown.count, shown.average, shown.reviews.length, shown.samples], [1, 2, 1, undefined]);
  await call(e, `/api/admin/reviews/${r.id}`, { method: 'POST', owner: true, body: { status: 'hidden' } });
  const gone = (await call(e, '/api/reviews?product=at-000005&lang=fr')).json;
  assert.deepEqual([gone.count, gone.reviews.length, gone.samples], [0, 0, undefined]);
});

test('S6: the owner routes of the samples are gone', async () => {
  const e = env();
  for (const [path, method] of [['/api/admin/reviews/samples', 'GET'], ['/api/admin/reviews/samples/sample-1', 'POST'], ['/api/admin/reviews/samples/sample-1', 'DELETE']] as const) {
    const r = await call(e, path, { method, owner: true, ...(method === 'POST' ? { body: { status: 'hidden' } } : {}) });
    assert.ok(r.status === 404 || r.status === 405, `${method} ${path}: ${r.status}`);
    assert.equal(r.json.samples, undefined);
  }
});

test('S7: no review data in any built file: pages, structured data, sitemaps, llms.txt, scripts', () => {
  ensureBuilt();
  const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(html|xml|txt|json|js|webmanifest)$/.test(p) ? [p] : []; });
  const files = walk('dist');
  assert.ok(files.some(f => /sitemap/.test(f)) && files.some(f => f.endsWith('llms.txt')));
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.ok(!/aggregateRating|"@type"\s*:\s*"Review"/.test(text), `${f} carries review data`);
    for (const m of text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.ok(!/"review"|"aggregateRating"|ratingValue/i.test(m[1]), `${f}: structured data with a review`);
    assert.ok(!/rv-sample|Exemple d’avis|Sample review/i.test(text), `${f} holds a sample review`);
  }
});
