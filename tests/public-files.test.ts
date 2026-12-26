// Second check (11 Dec 2026): no public file may say a picture is AI, name the Peach fabrics' private material, or carry
// a cost. Every file a build writes (pages, scripts, styles, data, llms.txt, sitemaps, structured data, _headers,
// _redirects, pictures read as bytes) is scanned, for a build with the samples off and one with them on, made from a
// copy of the fixture catalogue whose fabrics and colours carry two recognisable costs (61,73 € and 84,29 €), so a cost
// that slipped into a page, a script or the data would be seen. The public answer of /api/designs and the old Part A
// addresses (now answered by the Worker, never written in a public file) are checked here too.
//   P1  no public file names the private material (/privmat/i, and every spelling of core/fabric-family.ts in text)
//   P2  no public file carries a picture kind or class that says AI (/"ai-/, 'ai-model' and the like, ai-mark, rg-th-ai)
//   P3  no public file holds the fixture's costs, and no public data names a cost field
//   P4  the shipped scripts carry none of their source comments (the build ships them without comments)
//   P5  /api/designs answers with the neutral material key, no AI flag and no private composition text
//   P6  the old addresses that named the private material lead to the Peach page from the Worker, once (301)
//   P7  no shipped script spells the private material in disguise: backwards, escaped, as a pattern, or once it runs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { commentLines, literalsOf, withoutComments } from '../scripts/ship-js.ts';
import { PRIVATE_WORDS } from '../src/worker/private-material.ts';
import { DISGUISED, SPELLED } from '../src/worker/private-words.ts';
import { path } from '../src/config/routes.ts';
import type { PublishedDesign } from '../src/core/design.ts';

const ROOT = resolve('.real-test/public-files'), REAL = join(ROOT, 'real');
const BUILDS = { off: join(ROOT, 'dist-off'), on: join(ROOT, 'dist-on') } as const;
const node = (...a: string[]) => execFileSync(process.execPath, ['--no-warnings', ...a], { stdio: 'pipe', encoding: 'utf8' });
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const TEXT = /\.(html|js|mjs|css|json|txt|xml|webmanifest|svg|map)$|[\\/]_(headers|redirects)$/;
// 61,73 € and 84,29 € in minor units, and every way a page, a script or the data could write them
const COSTS = [/(?<![\w.,])6173(?!\w)/, /(?<![\w.,])61[.,]73(?!\d)/, /(?<![\w.,])8429(?!\w)/, /(?<![\w.,])84[.,]29(?!\d)/];
const AI_KIND = /["'`]ai-(?:model|fabric|detail|alt|hybrid)\b|\bai-mark\b|\brg-th-ai\b|\bcm-alt-ai\b/;

before(() => {
  rmSync(ROOT, { recursive: true, force: true });
  cpSync('tests/fixtures/real', REAL, { recursive: true });
  const f = join(REAL, 'catalogue.json'), cat = JSON.parse(readFileSync(f, 'utf8')) as { designs: (PublishedDesign & { costMinor?: number; colours: { costMinor?: number }[] })[] };
  for (const d of cat.designs) { d.costMinor = 6173; for (const c of d.colours) c.costMinor = 8429; }
  writeFileSync(f, JSON.stringify(cat));
  node('scripts/build.ts', `--real=${REAL}`, `--out=${BUILDS.off}`, '--samples=off');
  node('scripts/build.ts', `--real=${REAL}`, `--out=${BUILDS.on}`, '--samples=on');
});
// the two builds (about 50 MB) go when the file is done; a failed run rebuilds them
after(() => rmSync(ROOT, { recursive: true, force: true }));

// every file of both builds, read once for P1 to P3 (three reads of about 50 MB each were the file's slowest part)
let files: { at: string; f: string; text: string; binary: boolean }[] | null = null;
const scan = (check: (text: string, file: string, binary: boolean) => string | null) => {
  files ??= Object.entries(BUILDS).flatMap(([k, dir]) => walk(dir).map(f => {
    const binary = !TEXT.test(f);
    return { at: `${k} ${relative(dir, f)}`, f, binary, text: readFileSync(f).toString(binary ? 'latin1' : 'utf8') };
  }));
  return files.flatMap(({ at, f, text, binary }) => { const hit = check(text, f, binary); return hit ? [`${at}: ${hit}`] : []; });
};
const around = (text: string, re: RegExp) => { const m = re.exec(text); return m ? text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30) : null; };

test('the fixture copy carries the two costs and both builds have the real fabrics (else this would prove nothing)', () => {
  const cat = JSON.parse(readFileSync(join(REAL, 'catalogue.json'), 'utf8')) as { designs: { costMinor?: number; colours: { costMinor?: number }[] }[] };
  assert.ok(cat.designs.length >= 2 && cat.designs.every(d => d.costMinor === 6173 && d.colours.every(c => c.costMinor === 8429)));
  for (const dir of Object.values(BUILDS)) {
    const pub = JSON.parse(readFileSync(join(dir, 'data/catalog.json'), 'utf8')) as { products: { real?: boolean; type?: string }[] };
    assert.ok(pub.products.filter(p => p.real && p.type === 'peach').length >= 2, dir);
  }
  assert.ok(walk(BUILDS.on).length > walk(BUILDS.off).length, 'the samples build has the sample pages');
});

test('P1: no public file names the private material, in any spelling', () => {
  assert.deepEqual(scan((text, _f, binary) => around(text, /privmat/i) || (binary ? null : around(text, PRIVATE_WORDS))), []);
});

test('P2: no public file carries a picture kind or a class that says a picture is AI', () => {
  assert.deepEqual(scan((text, _f, binary) => binary ? around(text, /ai-(?:model|fabric|detail|alt|hybrid)/) : around(text, /"ai-/) || around(text, AI_KIND)), []);
  // the pictures still say what they are: the sewing ideas keep their neutral kind and their mark
  const page = walk(BUILDS.on).find(f => /[\\/]fr[\\/]tissu[\\/][^\\/]+[\\/]index\.html$/.test(f) && readFileSync(f, 'utf8').includes('data-kind="idea-model"'));
  assert.ok(page, 'a product page shows a sewing idea with its neutral kind');
  assert.match(readFileSync(page!, 'utf8'), /<span class="idea-mark">/);
});

test('P3: no public file holds a cost of the fixture, and no public data names a cost field', () => {
  assert.deepEqual(scan((text, f, binary) => {
    if (binary) return null;
    const h = COSTS.find(re => re.test(text));
    if (h) return around(text, h);
    return /\.json$/.test(f) && !/sandbox-seed\.json$/.test(f) && /"cost(?:Minor)?"\s*:/i.test(text) ? 'a cost field' : null;
  }), []);
});

test('P4 (reader): the source comments are read by the build’s own scanner, so CRLF files and template lines are read right', () => {
  // a checkout with CRLF line ends read no comment at all (the old line test ended at the \r), and a style sheet line in
  // a template that starts with `*{` (src/client/xlsx.ts) was taken for a comment (release check of 11 Dec 2026)
  const crlf = '// the first comment line, long enough to count\r\nconst a = 1; /* a block\r\n * the second line of the block comment\r\n */\r\nconst b = 2;\r\n';
  assert.deepEqual(commentLines(crlf), ['the first comment line, long enough to count', 'a block', 'the second line of the block comment']);
  assert.deepEqual(commentLines(crlf.replace(/\r\n/g, '\n')), commentLines(crlf), 'LF and CRLF read the same');
  assert.deepEqual(commentLines('const css = `\n*{box-sizing:border-box;margin:0;padding:0}\n// a template line, not a comment\n`;\n'), [], 'template lines are code');
  assert.deepEqual(commentLines('const u = "https://example.com/a/b"; // the only comment here\n'), ['the only comment here']);
  assert.ok(commentLines(readFileSync('src/client/xlsx.ts', 'utf8')).every(c => !c.startsWith('{')), 'xlsx.ts: its style sheet is not a comment');
});

test('P4: the shipped scripts carry none of their source comments and all of their code', () => {
  const dir = BUILDS.off, js = join(dir, 'js'), ver = readdirSync(js).find(x => /^[0-9a-f]{10}$/.test(x))!;
  assert.ok(ver, 'a versioned script folder');
  const comments = (src: string) => commentLines(src).filter(c => c.length >= 24);
  const pairs: [string, string][] = [['src/root.js', join(js, 'root.js')]];
  for (const d of ['core', 'client', 'i18n', 'config', 'views']) for (const f of readdirSync(join('src', d)).filter(x => x.endsWith('.ts'))) pairs.push([join('src', d, f), join(js, ver, d, f.replace(/\.ts$/, '.js'))]);
  pairs.push(['src/data/guides.ts', join(js, ver, 'data', 'guides.js')]);
  let seen = 0;
  const left = pairs.filter(([, out]) => existsSync(out)).flatMap(([src, out]) => {
    const shipped = readFileSync(out, 'utf8'), cs = comments(readFileSync(src, 'utf8'));
    seen += cs.length;
    return cs.filter(c => shipped.includes(c)).slice(0, 2).map(c => `${relative(dir, out)}: ${c.slice(0, 80)}`);
  });
  assert.ok(seen > 500, `${seen} source comments checked`);
  assert.deepEqual(left, []);
  // and the code itself as written: Node's transform, which drops comments too, printed `a &&= b` as `a += b`
  // (tests/ship-js.test.ts); every logical assignment in the source's code (its comments taken out) is in the shipped file
  const ops = (s: string) => withoutComments(stripTypeScriptTypes(s, { mode: 'strip' })).match(/&&=|\|\|=|\?\?=/g)?.length || 0;
  let total = 0;
  const lost = pairs.filter(([, out]) => existsSync(out)).flatMap(([src, out]) => {
    const want = ops(readFileSync(src, 'utf8')), got = (readFileSync(out, 'utf8').match(/&&=|\|\|=|\?\?=/g) || []).length;
    total += want;
    return got === want ? [] : [`${relative(dir, out)}: ${got} of ${want}`];
  });
  assert.ok(total >= 25, `${total} logical assignments checked`);
  assert.deepEqual(lost, []);
  assert.match(readFileSync(join(js, ver, 'client', 'pages.js'), 'utf8'), /priced\.ok &&= priced\.lines\.every/);
});

test('P5: /api/designs answers with the neutral material key, no AI flag and no private composition text', async () => {
  const { publicSnapshot } = await import('../src/worker/designs.ts');
  const snap = { id: 'x', name: 'Fraises', type: 'peach', material: 'Privmat', composition: 'privmat / fibranne viscose', description: '', widthCm: 110, priceMinor: 300, sellUnit: 'm', pieceCm: null, seasons: [], care: '',
    colours: [{ id: 'c', name: 'Rouge', sku: 'AT-1-01', original: 'o', images: [{ id: 'i', kind: 'model', generated: true }], photo: { id: 'p' } }] } as unknown as PublishedDesign;
  const out = publicSnapshot(JSON.stringify(snap)), back = JSON.parse(out) as PublishedDesign;
  assert.doesNotMatch(out, /privmat|generated|"ai-/i);
  assert.equal(back.material, 'peachskin');
  assert.equal(back.composition, '');
  assert.deepEqual(back.colours[0].images, [{ id: 'i', kind: 'model' }]);
  const cotton = JSON.parse(publicSnapshot(JSON.stringify({ ...snap, material: 'Coton', composition: '100 % coton' }))) as PublishedDesign;
  assert.equal(cotton.material, 'cotton');
  assert.equal(cotton.composition, '100 % coton', 'another composition stays as the owner wrote it');
});

test('P5 (endpoint): GET /api/designs itself answers through that public form (local D1, a made-up owner code)', async () => {
  // the release check of 11 Dec 2026: P5 read the function only, so an endpoint that answered the stored snapshots as they
  // are (`${list.join(',')}`) passed every test. Here the Worker answers a request, from a local database.
  const { d1 } = await import('../scripts/d1-local.ts');
  const { schema } = await import('../src/worker/designs.ts');
  const worker = (await import('../src/worker/index.ts')).default as { fetch(r: Request, env: unknown, ctx: unknown): Promise<Response> };
  const db = d1();
  await schema(db);
  const id = 'd0000000-0000-4000-8000-0000000000a5';
  const snap = { id, ref: 'AT-000951', name: 'Fraises', type: 'peach', family: 'peach', material: 'Privmat', composition: 'privmat / fibranne viscose', description: '', widthCm: 110, priceMinor: 300, sellUnit: 'm', seasons: [], careCodes: [],
    colours: [{ id: 'c1', name: 'Rouge', sku: 'AT-000951-01', original: 'o1', images: [{ id: 'i1', kind: 'model', generated: true }, { id: 'i2', kind: 'photo' }] }] };
  await db.prepare('INSERT INTO apparel_designs (id, reference, draft, updated, published) VALUES (?, ?, ?, ?, ?)').bind(id, 'AT-000951', JSON.stringify({ costMinor: 6173 }), '2026-12-11T09:00:00.000Z', JSON.stringify(snap)).run();
  await db.prepare("INSERT INTO apparel_seq (name, value) VALUES ('published', 7) ON CONFLICT (name) DO UPDATE SET value = 7").run();
  const env = { DB: db, ADMIN_TOKEN: 'made-up-owner-code-4826-not-real', ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
  const res = await worker.fetch(new Request('https://avenuetissu.com/api/designs?v=7'), env, { waitUntil() {} });
  assert.equal(res.status, 200);
  const body = await res.text(), j = JSON.parse(body) as { version: number; designs: PublishedDesign[] };
  assert.equal(j.version, 7);
  assert.equal(j.designs.length, 1);
  assert.doesNotMatch(body, /privmat|generated|6173|costMinor/i);
  assert.equal(j.designs[0].material, 'peachskin');
  assert.equal(j.designs[0].composition, '');
  assert.deepEqual(j.designs[0].colours[0].images, [{ id: 'i1', kind: 'model' }, { id: 'i2', kind: 'photo' }]);
});

test('P6: the old Part A addresses that named the private material lead to the Peach page from the Worker (301, once)', async () => {
  const { oldFamilyTarget, OLD_PRIVATE_SLUGS } = await import('../src/worker/old-addresses.ts');
  const red = readFileSync(join(BUILDS.off, '_redirects'), 'utf8');
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) {
    const peach = path(l, 'fabrics', 'peach'), pages = new Set([peach]);
    assert.ok(OLD_PRIVATE_SLUGS[l].length >= 1, l);
    for (const s of OLD_PRIVATE_SLUGS[l]) {
      const from = path(l, 'fabrics', s);
      assert.equal(await oldFamilyTarget(from, async p => pages.has(p)), peach, `${l}: ${from}`);
      assert.equal(await oldFamilyTarget(from.replace(/\/$/, ''), async p => pages.has(p)), peach, `${l}: ${from} without its slash`);
      assert.ok(!red.includes(from), `${l}: ${from} is not written in a public file`);
      assert.ok(!existsSync(join(BUILDS.off, from.slice(1), 'index.html')), `${l}: no page left at ${from}`);
      // the owner's own public name for the family (shop settings) gives its page another address: that one first
      const own = path(l, 'fabrics', 'douceur');
      assert.equal(await oldFamilyTarget(from, async p => p === own || pages.has(p), { peach: { fr: 'Douceur', en: 'Douceur', es: 'Douceur', de: 'Douceur', it: 'Douceur', ar: 'Douceur' } }), own, `${l}: the owner's name`);
      assert.equal(await oldFamilyTarget(from, async () => false), path(l, 'fabrics'), `${l}: no Peach page: the shop`);
    }
    for (const other of [path(l, 'fabrics', 'velours'), path(l, 'fabrics'), `/${l}/`]) assert.equal(await oldFamilyTarget(other, async () => true), null, other);
  }
  // the Worker answers them: a page the asset layer does not hold, at an old address, is a permanent redirect
  const worker = (await import('../src/worker/index.ts')).default;
  const from = path('fr', 'fabrics', OLD_PRIVATE_SLUGS.fr[0]), peach = path('fr', 'fabrics', 'peach');
  const ASSETS = { fetch: async (r: Request | string) => { const u = new URL(typeof r === 'string' ? r : r.url); return u.pathname === peach || u.pathname === '/fr/404' ? new Response('<html>page</html>', { status: 200, headers: { 'content-type': 'text/html' } }) : new Response('not found', { status: 404 }); } };
  const res = await worker.fetch(new Request(`https://avenuetissu.com${from}`, { headers: { cookie: 'linore_lang=fr' } }), { ASSETS } as never, { waitUntil() {} } as never);
  assert.equal(res.status, 301);
  assert.equal(new URL(res.headers.get('location')!, 'https://avenuetissu.com').pathname, peach);
});

// ---------- P7 (release check of 11 Dec 2026): the private material was still shipped, in disguise ----------
// core/lexicon.js kept the spellings a visitor might type backwards (turned round when it loads), core/fabric-family.js held
// the pattern that recognises them (its Arabic letters as escapes) and the family filter's « privma », core/design.js the
// pattern that turned the word into the Peach key: every shopper downloads these files. Each string, template text and
// pattern of every shipped script is read as written, unescaped, backwards, and as the words a pattern matches; then the
// core, dictionary, settings and data modules are run and everything they export is read the same way.
// (the pattern and the disguises: src/worker/private-words.ts)
const unescaped = (s: string) => s.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (_m, a, b, c) => String.fromCodePoint(parseInt(a || b || c, 16))).replace(/\\(.)/g, '$1');
/** A pattern read as the words it matches: groups opened plainly, classes and optional parts taken out, then its syntax. */
const asWords = (re: string) => re.replace(/\(\?(?:[:=!]|<[=!])/g, '(').replace(/\\[sSbBdDwW]/g, '').replace(/\[(?:\\.|[^\]\\])*\][?*]?/g, '')
  .replace(/(?:\\.|[^\\()|])\?/g, '').replace(/[()^$+*?]|\{\d+(?:,\d*)?\}/g, '');
const readings = (text: string, pattern: boolean) => {
  const u = unescaped(text), all = [u, [...u].reverse().join('')];
  if (pattern || /[[\]?\\]/.test(text)) { const w = unescaped(asWords(text)); all.push(w, w.replace(/[\s-]+/g, '')); }
  return all;
};

test('P7 (reader): the private material is seen however a script writes it', () => {
  const found = (js: string) => literalsOf(js).some(({ text, kind }) => readings(text, kind === 'regex').some(x => SPELLED.test(x)));
  assert.equal(DISGUISED.length, 7);
  for (const js of DISGUISED) assert.ok(found(js), js);
  for (const js of ["const L = ['Coton', 'Lin', 'Viscose', 'Polyester'];", 'const P = /peau de p[eê]che/i;', "const T = 'Polyester'"]) assert.ok(!found(js), js);
});

test('P7: no shipped script spells the private material: as written, escaped, backwards, as a pattern, or once it runs', async () => {
  const hits: string[] = [];
  let literals = 0, imported = 0;
  for (const [k, dir] of Object.entries(BUILDS)) {
    for (const f of walk(join(dir, 'js')).filter(x => x.endsWith('.js'))) {
      for (const { text, kind } of literalsOf(readFileSync(f, 'utf8'))) {
        literals++;
        if (readings(text, kind === 'regex').some(x => SPELLED.test(x))) hits.push(`${k} ${relative(dir, f)} (${kind}): ${text.slice(0, 70)}`);
      }
    }
  }
  // what the modules hold once they run: a spelling put together at load time (core/lexicon.js turned its words round)
  const js = join(BUILDS.off, 'js'), ver = readdirSync(js).find(x => /^[0-9a-f]{10}$/.test(x))!;
  for (const d of ['core', 'i18n', 'config', 'data']) {
    for (const f of readdirSync(join(js, ver, d)).filter(x => x.endsWith('.js'))) {
      let mod: Record<string, unknown>;
      try { mod = await import(pathToFileURL(join(js, ver, d, f)).href) as Record<string, unknown>; imported++; } catch { continue; }
      const seen = new Set<unknown>(), texts: string[] = [];
      const read = (v: unknown, depth: number): void => {
        if (depth > 8 || v === null || v === undefined) return;
        if (typeof v === 'string') { texts.push(v); return; }
        if (v instanceof RegExp) { texts.push(v.source); return; }
        if (typeof v !== 'object' || seen.has(v)) return;
        seen.add(v);
        for (const x of v instanceof Map ? [...v.keys(), ...v.values()] : v instanceof Set ? [...v] : Object.values(v as object)) read(x, depth + 1);
      };
      read(mod, 0);
      for (const t of texts) if (readings(t, true).some(x => SPELLED.test(x))) hits.push(`once it runs: ${d}/${f}: ${t.slice(0, 70)}`);
    }
  }
  assert.ok(literals > 5000, `${literals} literals read`);
  assert.ok(imported >= 20, `${imported} modules run`);
  assert.deepEqual(hits, []);
});
