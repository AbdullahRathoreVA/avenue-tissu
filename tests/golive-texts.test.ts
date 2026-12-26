// Go-live (production build): no « (simulation) » aside and no « no payment is taken yet » sentence on the public pages;
// the demonstration build keeps the second, word for word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DICTS } from '../src/data/load.ts';
import { ensureBuilt } from './dist.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const OUT = '.real-test/golive';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none', '--mode=production'], { stdio: 'pipe' });
test.after(() => rmSync(OUT, { recursive: true, force: true }));
ensureBuilt();

const pages = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? pages(p) : f === 'index.html' ? [p] : [];
});
const enc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const productPage = (root: string, l: string) => {
  const hit = pages(join(root, l)).map(p => readFileSync(p, 'utf8')).find(h => h.includes(`<summary>${enc(DICTS[l]['pdp.delivery'])}</summary>`));
  assert.ok(hit, `${root}: a ${l} product page with its delivery line`);
  return hit!;
};

test('the delivery line has no « (simulation) » aside in any language, and the live page prints it as written', () => {
  for (const l of LANGS) {
    const text = DICTS[l]['pdp.deliveryText'];
    assert.doesNotMatch(text, /\(|simul|محاكاة/i, `${l}: ${text}`);
    assert.ok(productPage(OUT, l).includes(`<p>${enc(text)}</p>`), `${l}: the delivery line`);
  }
});

test('production: the legal page no longer says that no payment is taken yet; the demonstration does', () => {
  const yet = enc(DICTS.fr['at.demo']);
  for (const l of LANGS) {
    const legal = pages(join(OUT, l)).map(p => readFileSync(p, 'utf8')).filter(h => h.includes('id="cgv"'));
    assert.ok(legal.length, `${l}: a legal page with the terms of sale`);
    for (const h of legal) assert.ok(!h.includes(yet), `${l}: « ${DICTS.fr['at.demo']} » is gone`);
  }
  assert.ok(pages(join('dist', 'fr')).map(p => readFileSync(p, 'utf8')).some(h => h.includes('id="cgv"') && h.includes(yet)));
});

test('the checkout page says which build it is in: production never runs the in-browser demonstration checkout', () => {
  const page = (root: string) => readFileSync(join(root, 'fr', 'commande', 'index.html'), 'utf8');
  assert.match(page(OUT), /data-app="checkout" data-site="production"/);
  assert.match(page('dist'), /data-app="checkout" data-site="demo"/);
});

test('the deploy builds the production shop, so every later deploy stays indexable', () => {
  const cmd = readFileSync('scripts/deploy.cmd', 'utf8');
  assert.match(cmd, /^call node --no-warnings scripts\\build\.ts --mode=production\r?$/m);
  assert.doesNotMatch(cmd, /--catalogue=real|build:live/);
});

test('every production page carries both search consoles\' ownership tags (root page included); the demonstration none', () => {
  for (const f of [join(OUT, 'index.html'), join(OUT, 'fr', 'index.html'), join(OUT, 'ar', 'index.html')]) {
    const h = readFileSync(f, 'utf8');
    assert.match(h, /<meta name="google-site-verification" content="yZ1r0kVwCTDRwxZijatmxBcn-2HcezER-1hsZmB3f7w">/, f);
    assert.match(h, /<meta name="msvalidate\.01" content="DE08978AB4D8E1753FB7680EFBC55ECA">/, f);
    if (!f.endsWith(join(OUT, 'index.html'))) assert.match(h, /<html [^>]*data-site="production"/, `${f}: the chat knows it is the real shop`);
  }
  assert.doesNotMatch(readFileSync(join('dist', 'fr', 'index.html'), 'utf8'), /google-site-verification|msvalidate/);
  assert.doesNotMatch(readFileSync(join(OUT, 'admin', 'index.html'), 'utf8'), /\(demo\)|demo back office/, 'the back office no longer says demo');
});

test('robots.txt of the real shop: the four private areas and the sitemap, no demonstration line; the ownership files come from the Worker', async () => {
  const robots = readFileSync(join(OUT, 'robots.txt'), 'utf8');
  assert.doesNotMatch(robots, /DEMO|noindex/);
  assert.deepEqual(robots.match(/^Disallow: .*$/gm), ['Disallow: /admin/', 'Disallow: /atelier/', 'Disallow: /display', 'Disallow: /equipe/']);
  assert.match(robots, /^Sitemap: https:\/\/[^/\s]+\/sitemap\.xml$/m);
  const worker = (await import('../src/worker/index.ts')).default as { fetch(r: Request, e: unknown, c: unknown): Promise<Response> };
  const C = await import('../src/config/consoles.ts');
  const files: [string, string, RegExp][] = [[C.GOOGLE_FILE, `google-site-verification: ${C.GOOGLE_FILE}`, /^text\/html/], ['BingSiteAuth.xml', `<user>${C.BING_SITE_AUTH}</user>`, /^application\/xml/], [`${C.INDEXNOW_KEY}.txt`, C.INDEXNOW_KEY, /^text\/plain/]];
  for (const [path, want, type] of files) {
    const res = await worker.fetch(new Request(`https://avenuetissu.com/${path}`), {}, { waitUntil() {} });
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type') || '', type, path);
    assert.ok((await res.text()).includes(want), path);
  }
  assert.equal(C.CONSOLE_FILES.get('constructor'), undefined);
  assert.match(C.INDEXNOW_KEY, /^[0-9a-f]{32}$/);
});

test('production: every page with the newsletter form posts it to the shop (<body data-forms>), so the in-browser demonstration sign-up never runs', () => {
  let forms = 0;
  for (const p of pages(OUT)) {
    const h = readFileSync(p, 'utf8');
    if (!/<form[^>]*\sdata-newsletter[\s>]/.test(h)) continue;
    forms++;
    assert.match(h, /<body[^>]*\sdata-forms[\s>]/, `${p}: the newsletter form needs <body data-forms>`);
  }
  assert.ok(forms > 0, 'the production build has newsletter forms');
});
