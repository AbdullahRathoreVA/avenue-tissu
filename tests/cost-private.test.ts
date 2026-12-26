// The purchase price is never public (owner, 10 Dec 2026: « not in pages, scripts, JSON, API answers, structured data, the
// advisor's answers or picture metadata »). A SYNTHETIC Satin-like product (tests/release-intake.ts) is loaded the way the
// shop loads products (scripts/load-product.ts, one fabric in two widths with two recognisable costs: 0,11 €/m and
// 70,13 €/m), pulled (scripts/pull-real.ts, from a D1 copy) and built; then every built file (pages, scripts, JSON, XML,
// text, pictures read as bytes, so their metadata too), the Worker's public answers (/api/designs, /api/shop-state,
// /llms.txt, every published picture with its headers, /api/reviews) and the advisor's own context are scanned for those
// costs in every spelling. No false alarm on unrelated numbers: the short spelling (0,11) only counts where a build
// without the product has fewer of it in the same file.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { makeIntake, nineDesigns } from './release-intake.ts';
import { d1 } from '../scripts/d1-local.ts';

const ROOT = resolve('.real-test/cost-private'), DIST = join(ROOT, 'dist'), BASE_DIST = join(ROOT, 'dist-base'), REAL = join(ROOT, 'real');
const node = (...a: string[]) => execFileSync(process.execPath, ['--no-warnings', ...a], { stdio: 'pipe', encoding: 'utf8' });
// 0,11 €/m and 70,13 €/m in minor units (cents): every way a page, a script or a model could write them
const VALUES = [/(?<![\w.,])7013(?![\w])/, /(?<![\w.,])70[.,]13(?![\d])/, /(?<![\w.,])0[.,]11\s?(?:€|eur)/i];
// a cost field in data or an answer (the admin's own scripts name the field, so scripts are scanned for the values only)
const STRICT = [...VALUES, /"cost(?:Minor)?"\s*:/i, /\bcostMinor\b/];
const LOOSE = /(?<![\w.,])0[.,]11(?!\d)/g;
const files = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const hits = (text: string) => STRICT.filter(r => r.test(text)).map(String);
const SQLITE = join(ROOT, 'd1.sqlite');

before(async () => {
  const intake = makeIntake(join(ROOT, 'intake'), 11);
  await nineDesigns(SQLITE);
  const facts = join(ROOT, 'facts.json');
  writeFileSync(facts, JSON.stringify({ family: 'satin', products: [
    { key: 'satin-110', name: 'Satin essai 110 cm', widthCm: 110, priceMinor: 200, costMinor: 11 },
    { key: 'satin-150', name: 'Satin essai 150 cm', widthCm: 150, priceMinor: 9000, costMinor: 7013 }] }));
  node('scripts/load-product.ts', `--intake=${intake}`, `--facts=${facts}`, `--work=${join(ROOT, 'work')}`, `--sqlite=${SQLITE}`, '--apply');
  node('scripts/pull-real.ts', `--sqlite=${SQLITE}`, `--out=${REAL}`);
  node('scripts/build.ts', `--real=${REAL}`, `--out=${DIST}`);
  node('scripts/build.ts', '--real=tests/fixtures/real', `--out=${BASE_DIST}`);
});

test('the drafts really hold the two costs (else this test would prove nothing)', () => {
  const db = d1(SQLITE);
  return db.prepare("SELECT json_extract(draft, '$.costMinor') AS c FROM apparel_designs WHERE reference > 'AT-000009' ORDER BY reference").all().then(r => {
    assert.deepEqual(r.results.map(x => x.c), [11, 7013]);
  });
});

test('no built file carries the purchase price: pages, scripts, JSON, XML, text, pictures and their metadata', () => {
  const all = files(DIST);
  assert.ok(all.some(f => /satin-essai-150-cm|satin-essai/.test(f)), 'the Satin-like product has its pages');
  const bad: string[] = [];
  for (const f of all) {
    const text = readFileSync(f).toString('latin1') + (/\.(html|js|json|txt|xml|css|svg|webmanifest)$/.test(f) ? readFileSync(f, 'utf8') : '');
    const h = (/\.js$/.test(f) ? VALUES : STRICT).filter(r => r.test(text)).map(String);
    if (/sandbox-seed\.json$/.test(f)) { if (/\b7013\b|70[.,]13/.test(text)) bad.push(`${relative(DIST, f)}: 7013`); continue; } // made-up sample costs only
    if (h.length) bad.push(`${relative(DIST, f)}: ${h.join(' ')}`);
    const base = join(BASE_DIST, relative(DIST, f)), n = (text.match(LOOSE) || []).length;
    const was = existsSync(base) ? (readFileSync(base).toString('latin1').match(LOOSE) || []).length * 2 : 0;
    if (n > was) bad.push(`${relative(DIST, f)}: 0,11 ×${n}`);
  }
  assert.deepEqual(bad, []);
  // the shown price is there (2,50 €/m: entered 2,00 + 25 %), so the scan looked at real pages
  assert.ok(all.filter(f => f.endsWith('.html')).some(f => /2[.,]50/.test(readFileSync(f, 'utf8')) && readFileSync(f, 'utf8').includes('Satin essai')));
});

test('no public Worker answer carries it: designs, shop state, llms.txt, every published picture, reviews, the advisor', async () => {
  const worker = (await import('../src/worker/index.ts')).default as { fetch(r: Request, e: unknown, c: unknown): Promise<Response> };
  const { forgetLive, shopCatalogue } = await import('../src/worker/live-catalogue.ts');
  const ASSETS = { fetch: async (r: Request | string | URL) => { const p = decodeURIComponent(new URL(String(r instanceof Request ? r.url : r), 'https://shop.test').pathname); const f = join(DIST, p.endsWith('/') ? p + 'index.html' : p); return existsSync(f) ? new Response(readFileSync(f)) : new Response('not found', { status: 404 }); } };
  const env = { DB: d1(SQLITE), ASSETS, ADMIN_TOKEN: 'owner-key-cost-test-0123456789' };
  forgetLive();
  const get = async (path: string) => { const r = await worker.fetch(new Request('https://shop.test' + path), env, { waitUntil: () => undefined }); return { status: r.status, head: JSON.stringify([...r.headers]), body: Buffer.from(await r.arrayBuffer()).toString('latin1') }; };
  const designs = await get('/api/designs');
  assert.equal(designs.status, 200);
  const answers = [designs, await get('/api/shop-state'), await get('/llms.txt'), await get('/api/reviews?product=at-000010')];
  const ids = [...new Set(designs.body.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) || [])];
  assert.ok(ids.length > 5);
  for (const id of ids) for (const size of ['', '?size=thumb', '?size=swatch']) answers.push(await get(`/api/design-photos/${id}${size}`));
  // the advisor's context: its system text built from the shop's catalogue as the Worker has it now
  const { system } = await import('../src/worker/chat.ts');
  const c = await shopCatalogue(env as never, 'https://shop.test/');
  const sys = system(c.products.filter(p => p.status === 'published'), c.products.slice(0, 3).map(p => p.id), 'fr', 'FR', '2026-12-10');
  assert.ok(sys.includes('Satin essai'), 'the advisor knows the fabric');
  const bad = [...answers.map((a, i) => [i, hits(a.head + a.body)] as const), [-1, hits(sys)] as const].filter(([, h]) => h.length);
  assert.deepEqual(bad, []);
  assert.doesNotMatch(sys, /(?<![\w.,])0[.,]11(?!\d)/);
});
