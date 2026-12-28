// Fix round 1, third pass (4 Dec 2026): what the live site still showed after the
// first two passes and the Christmas legal stage, re-checked problem by problem on avenuetissu.com.
//  2  « [TEST] Il me faut combien de tissu pour une jupe en 42 ? » was answered « 2 m » but its cards added 3 m:
//     « faut » was read as a typo of « haut » (a blouse). Everyday words (plus, sans, this, short, taille…) no longer
//     fuzzy-match a colour, garment or material;
//  9  « viscose » said « Aucun tissu en viscose », while the supplier describes Peach as privmat or fibranne (viscose);
//  4/5 the advisor's corner button covered « Une question sur ce tissu ? » on a phone's product page, and the Blog's
//     buy box was never a keep-clear zone (its selector, [data-jr-buy], matched nothing);
//  -  a /js/<version>/ file missing for a moment around a deploy was answered 404 « immutable » for a year.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse, peachSaid } from '../src/core/search.ts';
import { garmentIn, sizeIn } from '../src/core/concierge.ts';
import { orderCm } from '../src/core/atelier.ts';
import { wholeMetres } from '../src/core/cut.ts';
import { ZONES } from '../src/client/keep-clear.ts';
import { noStoreMiss } from '../src/worker/index.ts';
import type { ProductPublic } from '../src/core/types.ts';

const peach = { id: 'at-x', real: true, type: 'peach', material: 'privmat', compositionConfirmed: false, unit: 'm', widthCm: 110, minCm: 100, uses: ['dress', 'skirt', 'top', 'trousers'] } as unknown as ProductPublic;

test('F1: everyday words are not typos of a colour, garment or material; the skirt question adds the skirt metres', async () => {
  const everyday = ['il me faut', 'plus de choix', 'sans motif', 'vers chez vous', 'notre robe', 'leur taille', 'ce mois', 'what does this cost', 'which one is best', 'more of these', 'a short question', 'just send it', 'pero cuando', 'warum so viel', 'dove e perche'];
  for (const q of everyday) {
    const odd = parse(q).concepts.filter(c => c.kind !== 'use' || !/robe/.test(q));
    assert.deepEqual(odd.map(c => c.id), [], q);
  }
  // typos of shop words still work
  assert.ok(parse('cotonn fleurri').concepts.some(c => c.id === 'cotton'));
  assert.ok(parse('robbe').concepts.length === 0 || parse('robe').concepts[0].id === 'dress');
  const q = '[TEST] Il me faut combien de tissu pour une jupe en 42 ?';
  assert.equal(garmentIn(q), 'skirt');
  assert.equal(sizeIn(q), 'L');
  const { cardLength, projectOf } = await import('../src/worker/chat.ts');
  assert.equal(cardLength(peach, q, 'Il vous faudra 2 m.'), wholeMetres(orderCm(peach, 'skirt', 'L')));
  assert.equal(cardLength(peach, q, ''), 200);
  assert.deepEqual(projectOf([q]), { garment: 'skirt', size: 'L', given: true });
});

test('F2: viscose on the Peach fabrics is said as the supplier says it, in six languages', () => {
  assert.equal(peachSaid('viscose', [{ product: peach }]), true);
  assert.equal(peachSaid('viscose', [{ product: { ...peach, compositionConfirmed: true } }]), false);
  assert.equal(peachSaid('satin', [{ product: peach }]), false);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const d = readFileSync(join('src/i18n', `${l}.ts`), 'utf8');
    assert.match(d, /'search\.peachMat': '[^']{40,}'/, l);
  }
  assert.match(readFileSync('src/client/pages.ts', 'utf8'), /S\.peachSaid\(noMat\.id, r\.matches\) \? t\('search\.peachMat'\)/);
});

test('F3: keep-clear zones exist in the pages and include the advisor link and the Blog buy box', () => {
  const sources = ['src/views', 'src/journal', 'src/client', 'src/core'].flatMap(d => readdirSync(d).filter(f => f.endsWith('.ts')).map(f => readFileSync(join(d, f), 'utf8'))).join('\n');
  for (const sel of ZONES.split(',').map(s => s.trim())) {
    for (const cls of sel.match(/\.[\w-]+/g) || []) assert.ok(sources.includes(`class="${cls.slice(1)}`) || sources.includes(` ${cls.slice(1)}"`) || sources.includes(` ${cls.slice(1)} `) || new RegExp(`class="[^"]*\\b${cls.slice(1)}\\b`).test(sources), `${sel}: no element has ${cls}`);
    for (const attr of sel.match(/\[[\w-]+\]/g) || []) assert.ok(sources.includes(attr.slice(1, -1)), `${sel}: no element has ${attr}`);
  }
  for (const z of ['.at-ask', '.j-buy-add', '.j-buy-calc', '.j-buy-cw']) assert.ok(ZONES.includes(z), z);
});

test('F4: a missing file is answered 404 with no-store; a found file keeps its headers', async () => {
  const miss = noStoreMiss(new Response('<h1>404</h1>', { status: 404, headers: { 'cache-control': 'public, max-age=31536000, immutable', 'content-type': 'text/html' } }));
  assert.equal(miss.status, 404);
  assert.equal(miss.headers.get('cache-control'), 'no-store');
  assert.equal(miss.headers.get('content-type'), 'text/html');
  assert.equal(await miss.text(), '<h1>404</h1>');
  const hit = new Response('x', { status: 200, headers: { 'cache-control': 'public, max-age=31536000, immutable' } });
  assert.equal(noStoreMiss(hit), hit);
});

test('F5: a path the asset layer lacks reaches the Worker, which answers the language\'s 404 page with no-store', async () => {
  assert.match(readFileSync('wrangler.jsonc', 'utf8'), /"not_found_handling": "none"/);
  const worker = (await import('../src/worker/index.ts')).default;
  const asked: string[] = [];
  const ASSETS = { fetch: async (r: Request | string | URL) => { const u = new URL(r instanceof Request ? r.url : String(r)); asked.push(u.pathname);
    if (u.pathname === '/it/404') return new Response('<title>Pagina non trovata</title>', { status: 200, headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'", 'cache-control': 'public, max-age=0, must-revalidate' } });
    if (u.pathname === '/404') return new Response('<title>Page introuvable</title>', { status: 200, headers: { 'content-type': 'text/html' } });
    if (u.pathname === '/js/new/site.js') return new Response('ok', { status: 200, headers: { 'cache-control': 'public, max-age=31536000, immutable' } });
    return new Response('', { status: 404 }); } };
  const env = { ASSETS } as never, ctx = { waitUntil() {} } as never;
  const it = await worker.fetch(new Request('https://avenuetissu.com/it/nope/'), env, ctx);
  assert.equal(it.status, 404); assert.equal(it.headers.get('cache-control'), 'no-store');
  assert.equal(it.headers.get('content-security-policy'), "default-src 'self'");
  assert.match(await it.text(), /Pagina non trovata/);
  const js = await worker.fetch(new Request('https://avenuetissu.com/js/old/site.js'), env, ctx);
  assert.equal(js.status, 404); assert.equal(js.headers.get('cache-control'), 'no-store');
  assert.match(await js.text(), /Page introuvable/);
  const found = await worker.fetch(new Request('https://avenuetissu.com/js/new/site.js'), env, ctx);
  assert.equal(found.status, 200); assert.match(found.headers.get('cache-control') || '', /immutable/);
});
