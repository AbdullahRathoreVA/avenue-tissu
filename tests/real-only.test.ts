// Make it real (owner, 18 Dec 2026: « fix the brouillon badge on the terms of sale; remove every simulated page and part;
// only real live data in the admin »). The production build says nothing simulated, draft or demonstration in any of
// the six languages and ships none of the demonstration's files or made-up data; the live Worker refuses the
// demonstration's order routes; the advisor knows the real fabrics only; the live back office lists real rows only; the
// terms of sale hold every required section in all six languages, in French; and the owner's test e-mail goes to the
// shop's own mailbox only, with the mail server's answer shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { fakeSmtp, readMime } from './fake-smtp.ts';

const OUT = `.real-test/real-only-${process.pid}`;
rmSync(OUT, { recursive: true, force: true });
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none', '--mode=production'], { stdio: 'pipe' });
test.after(() => rmSync(OUT, { recursive: true, force: true }));

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const files = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const jsDir = (out: string) => join(out, 'js', readdirSync(join(out, 'js')).find(d => existsSync(join(out, 'js', d, 'client', 'pages.js')))!);

// the plan's list (S01-S27 of the make-it-real audit), then the same words in the other five languages, as the old texts had them
const BANNED: RegExp[] = [
  /brouillon/i, /\(simulation\)/i, /simul[ée]e?s?\b/i, /\bsimulated\b/i, /\bsimulation\b/i, /commande simulée/i, /d[ée]monstration/i,
  /demo data/i, /back office \(demo\)/i, /this browser \(demo\)/i, /exemple d[’']avis/i, /tissu d[’']exemple/i, /[àa] compl[ée]ter/i, /\bjuriste/i,
  /avant le lancement/i, /seront publi[ée]es avant/i, /en cours de validation/i, /arrive bient[ôo]t/i, /publicit[ée] \(meta/i, /linore\.example/i,
  /Associé A\b/, /2026-11-29/, /données fictives/i, /\b(?:in the|dans la|in der|nella|en la) d[ée]mo\b/i,
  // de, it, es, ar
  /Entwurf/i, /simuliert/i, /fiktive Daten/i, /\bbozza\b/i, /dimostra(?:zion|tiv)/i, /\bsimulat[oaie]\b/i, /dati fittizi/i, /\bborrador\b/i,
  /demostraci[óo]n/i, /\bsimulad[oa]s?\b/i, /datos ficticios/i, /مسودة/, /محاكا/, /موقع تجريبي/, /النسخة التجريبية/, /بيانات خيالية/,
];

test('production: no simulated, draft or demonstration wording in any page, data file or script, in the six languages', () => {
  const hits: string[] = [];
  for (const f of files(OUT).filter(f => /\.(html|js|json|txt|xml|webmanifest|svg|css)$/.test(f))) {
    const s = readFileSync(f, 'utf8');
    for (const re of BANNED) {
      const m = re.exec(s);
      if (m) hits.push(`${f.slice(OUT.length + 1)}: « ${m[0]} » …${s.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).replace(/\s+/g, ' ')}…`);
    }
  }
  assert.deepEqual(hits, []);
});

test('production ships none of the demonstration\'s files, and its data files hold real records only', () => {
  const js = jsDir(OUT);
  assert.equal(existsSync(join(OUT, 'data', 'sandbox-seed.json')), false, 'the made-up business');
  for (const m of ['client/backend.js', 'client/admin-sandbox.js', 'client/admin-fr-demo.js', 'client/admin-demo.js', 'client/admin-label.js', 'core/real-sandbox.js'])
    assert.equal(existsSync(join(js, m)), false, m);
  const offers = JSON.parse(readFileSync(join(OUT, 'data', 'offers.json'), 'utf8')) as { cover?: string }[];
  assert.ok(offers.every(o => o.cover === 'real'), 'an offer of the made-up business');
  const meta = JSON.parse(readFileSync(join(OUT, 'data', 'meta.json'), 'utf8')) as Record<string, unknown>;
  assert.equal(meta.planned, undefined, 'the made-up business\'s planned pages');
  const cat = JSON.parse(readFileSync(join(OUT, 'data', 'catalog.json'), 'utf8')) as { products: { real?: boolean; sample?: boolean }[] };
  assert.ok(cat.products.length > 0 && cat.products.every(p => p.real && !p.sample), 'a sample fabric in the live catalogue');
  // the back-office French that only the demonstration's pages use stays in their own file, never shipped
  const fr = readFileSync(join(js, 'client', 'admin-fr.js'), 'utf8');
  for (const s of ['DEMO DATA', 'Demo history (synthetic)', 'This browser (demo)', 'Simulated', 'Reset demo data', 'Sample reviews']) assert.ok(!fr.includes(s), s);
  // the demonstration's account line and order texts are left out of the live dictionaries
  for (const l of LANGS) {
    const dict = readFileSync(join(js, 'i18n', `${l}.js`), 'utf8');
    for (const k of ['at.demo', 'co.demoPay', 'acc.demo', 'card.sample']) assert.ok(!dict.includes(`"${k}"`) && !dict.includes(`'${k}'`), `${l}: ${k}`);
  }
});

test('the live Worker refuses the demonstration\'s order routes; a demonstration server (SITE_MODE=demo) keeps them', async () => {
  const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
  const KEY = 'test-owner-key-real-only-0123456789abcdef';
  const ASSETS = { fetch: async () => new Response(JSON.stringify({ products: [] }), { headers: { 'content-type': 'application/json' } }) };
  const call = async (env: object, path: string, method = 'POST') => {
    const r = await worker.fetch(new Request('https://shop.test' + path, { method, headers: { 'content-type': 'application/json', origin: 'https://shop.test', authorization: `Bearer ${KEY}` }, ...(method === 'GET' ? {} : { body: '{}' }) }), env, { waitUntil() {} });
    return { status: r.status, json: await r.json().catch(() => ({})) as Record<string, unknown> };
  };
  const live = { DB: d1(), ASSETS, ADMIN_TOKEN: KEY };
  assert.equal((await call(live, '/api/orders')).status, 404, 'the simulated checkout\'s order intake');
  for (const path of ['/api/admin/screens/test', '/api/admin/print/test-order']) {
    const r = await call(live, path);
    assert.deepEqual([r.status, r.json.error], [409, 'test orders are disabled'], path);
  }
  const reviews = await call(live, '/api/reviews?product=at-000001&lang=fr', 'GET');
  assert.equal(reviews.json.samples, undefined, 'no sample review');
  assert.notEqual((await call({ ...live, DB: d1(), SITE_MODE: 'demo' }, '/api/orders')).status, 404, 'a demonstration server keeps its order intake');
});

test('the advisor knows the real fabrics only, and never speaks of a demonstration or a simulated order', async () => {
  const { system } = await import('../src/worker/chat.ts');
  const { effective } = await import('../src/core/offers.ts');
  // the catalogue as the Worker gives it to the advisor: the published fabrics at today's price (worker/chat.ts)
  const products = (JSON.parse(readFileSync(join(OUT, 'data', 'catalog.json'), 'utf8')) as { products: { status: string; real?: boolean }[] }).products
    .filter(p => p.status === 'published').map(p => p.real ? effective(p as never, [], '2026-12-18') : p);
  assert.ok(products.length);
  for (const l of LANGS) {
    const s = system(products as never, [], l, 'FR', '2026-12-18');
    assert.doesNotMatch(s, /demonstration|simulat|sample fabric|not open yet/i, l);
    assert.match(s, /the customer sends an order request from the checkout: nothing is charged online now/, `${l}: how to order`);
  }
});

test('the live back office lists real rows only: no sample fabric among the item numbers', async () => {
  const { itemsPage } = await import('../src/client/admin-items.ts');
  const { emptyDb } = await import('../src/core/db.ts');
  const db = emptyDb();
  db.products.push({ id: 'p-essai', name: { fr: 'Tissu d’essai' }, unit: 'm', priceMinor: 500, status: 'published', variants: [{ id: 'p-essai-01', sku: 'ESSAI-01', colour: 'Rouge', hex: '#AA0000' }] } as never);
  const real = { id: 'at-000001', real: true, ref: 'AT-000001', status: 'published', unit: 'm', priceMinor: 375, name: { fr: 'Peach « Ondes »' },
    variants: [{ id: 'at-000001-01', sku: 'AT-000001-01', colour: 'Bleu', colourName: { fr: 'Bleu' }, hex: '#3355AA', stock: 'in', media: [] }] };
  const was = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => String(u) === '/data/catalog.json' ? new Response(JSON.stringify({ products: [real] })) : new Response('{}', { status: 404 })) as typeof fetch;
  try {
    const rows = (html: string) => [...html.matchAll(/<tr data-row="\d+"[\s\S]*?<\/tr>/g)].map(m => m[0]);
    const live = rows((await itemsPage(db, false, true)).html);
    assert.equal(live.length, 2, 'the real fabric and its colour');
    assert.ok(live.every(r => !r.includes('ESSAI-01') && !r.includes('pill-muted')), 'no sample row');
    assert.ok(rows((await itemsPage(db, false, false)).html).some(r => r.includes('ESSAI-01') && r.includes('pill-muted')), 'a demonstration build still marks its sample');
  } finally { globalThis.fetch = was; }
});

test('the terms of sale: every required section in all six languages, in the page’s language (the French one binding), with no draft wording and nothing invented', async () => {
  const { CGV_SECTIONS } = await import('../src/views/legal-text.ts');
  const { freeLineFor, versionText } = await import('../src/views/legal-i18n.ts');
  const { BRAND } = await import('../src/config/brand.ts');
  assert.equal(CGV_SECTIONS.length, 10);
  for (const l of LANGS) {
    const legal = files(join(OUT, l)).filter(f => f.endsWith('index.html')).map(f => readFileSync(f, 'utf8')).find(h => h.includes('id="cgv"'));
    assert.ok(legal, `${l}: the legal page`);
    for (const id of CGV_SECTIONS) assert.ok(legal.includes(`id="${id}"`), `${l}: ${id}`);
    assert.ok(legal.includes(versionText(l)), `${l}: the version`);
    // terms v4 (22 Dec 2026): a translation in the page's language, never the French block, saying the French text binds
    if (l !== 'fr') assert.ok(legal.includes('class="note legal-binding"') && !legal.includes('<div lang="fr" dir="ltr">'), `${l}: the translation, with its binding notice`);
    // the longest cut and the free delivery sit where the Worker rewrites them from the live settings (worker/live-page.ts)
    assert.match(legal, /<span data-cgv-max>30<\/span>/, `${l}: the longest cut`);
    assert.ok(legal.includes(`<span data-cgv-free>${freeLineFor(l, undefined)}</span>`) && freeLineFor(l, undefined).includes('80'), `${l}: the free-delivery words`);
    for (const want of [/Stripe/, /Colissimo/, /L221-28/, /L217-3/, /1641/, /href="#privacy"/, /R631-3/, /262 I/])
      assert.match(legal, want, `${l}: ${want}`);
    if (l === 'fr') for (const want of [/vendus au mètre, par mètres entiers, de 1 m à <span data-cgv-max>30<\/span> m par coloris/, /toutes taxes comprises/, /rien n’est débité/, /WhatsApp ou par téléphone/,
      /offerte en France dès \d+ €/, /L221-28, 3°/, /14 jours/, /droit français/,
      // Code civil art. 1127-1: the steps, correcting an input error before sending, the contract's language
      /Pour commander, vous ajoutez au panier/, /Avant l’envoi, vous pouvez corriger chaque information/, /Le contrat est conclu en français\./,
      /<span data-cgv-free> La livraison \(à domicile et en point relais\) est offerte en France dès 80 € d’articles hors promotion/])
      assert.match(legal, want, `${l}: ${want}`);
    assert.ok(legal.includes(BRAND.email), `${l}: the contact`);
    // the seller is named with its contact only: no identity row, no mediator, no blank to fill in
    for (const bad of [/brouillon|Entwurf|bozza|borrador|مسودة/i, /\bSIREN\b|\bRCS\b|capital social|TVA intracommunautaire/i, /médiateur/i, /[àa] compl[ée]ter|juriste|avant le lancement/i])
      assert.doesNotMatch(legal, bad, `${l}: ${bad}`);
  }
});


// Make-it-real review (19 Dec 2026), finding 1: a production build stripped 'at.demo' with the demonstration's keys, so the
// chat panel's filter that removed « no payment is taken yet » from the seller's answer removed nothing, and the live shop
// said it. The sentence is gone from c.seller itself: asked with the dictionaries the build ships (and with the Worker's own
// rules answer), the seller's answer says what the shop is and how to reach it, never « no payment yet » or a bare key.
test('the seller\'s answer, with the dictionaries production ships: never « no payment yet », never a bare key, in six languages', async () => {
  const { answer } = await import('../src/core/concierge.ts');
  const { makeT } = await import('../src/core/i18n.ts');
  const { rulesText } = await import('../src/worker/chat.ts');
  const { BRAND } = await import('../src/config/brand.ts');
  const js = jsDir(OUT);
  const shipped = (l: string) => JSON.parse(readFileSync(join(js, 'i18n', `${l}.js`), 'utf8').replace(/^export default\s*/, '').replace(/;\s*$/, '')) as Record<string, string>;
  const D = Object.fromEntries(LANGS.map(l => [l, shipped(l)])) as Record<string, Record<string, string>>;
  const tr = (l: string, k: string, v?: Record<string, string | number>) => makeT(D[l] || D.fr, D.fr)(k, v);
  const products = (JSON.parse(readFileSync(join(OUT, 'data', 'catalog.json'), 'utf8')) as { products: never[] }).products;
  const ASK = { fr: 'Qui êtes-vous ?', en: 'Who are you?', es: '¿Quiénes sois?', de: 'Wer sind Sie?', it: 'Chi siete?', ar: 'من أنتم؟' } as const;
  const YET = /encore encaissé|payment is taken yet|noch keine Zahlung|ancora incassato|no se cobra ningún pago|لا يُحصَّل أي دفع/;
  for (const l of LANGS) {
    const a = answer(ASK[l], products, tr as never, l);
    const text = a.text.join(' ');
    assert.deepEqual([a.intent, a.lang], ['seller', l], `${l}: ${text}`);
    assert.ok(text.includes(BRAND.email), `${l}: the shop's address`);
    assert.doesNotMatch(text, YET, `${l}: ${text}`);
    assert.doesNotMatch(text, /\b(?:at|c|co)\.[a-z][A-Za-z.]*\b|\{[a-z]+\}/, `${l}: a bare key or placeholder: ${text}`);
    const w = rulesText(ASK[l], products, l);
    assert.ok(w.text.includes(BRAND.email) && !YET.test(w.text), `${l}: the Worker's rules answer: ${w.text}`);
  }
  // and no shipped dictionary says it under any key, nor any other file production ships (the demonstration build's legal
  // line lives in config/demo-note.ts, which only the build reads)
  for (const l of LANGS) for (const [k, v] of Object.entries(D[l])) assert.doesNotMatch(v, YET, `${l} ${k}`);
  for (const f of files(OUT).filter(f => /\.(html|js|json|txt|xml)$/.test(f))) assert.doesNotMatch(readFileSync(f, 'utf8'), YET, f.slice(OUT.length + 1));
  assert.equal(existsSync(join(js, 'config', 'demo-note.js')), false, 'the demonstration build\'s legal line');
});

// The demonstration's own modules (admin-sandbox, admin-demo, backend…) are built but never loaded by a test, so a name
// renamed or removed in a shared module would only break them in the browser. Every named import between the source
// modules must name something the other module exports (a liberal reading of `export const a = 1, b = 2`). Type-only
// names are left out: type stripping erases them, so they cannot break a page.
test('every named import between the source modules exists in the module it comes from', () => {
  const src = files('src').filter(f => f.endsWith('.ts')).map(f => f.replace(/\\/g, '/'));
  const exported = new Map<string, Set<string> | 'any'>();
  const exportsOf = (f: string) => {
    if (!exported.has(f)) {
      const s = readFileSync(f, 'utf8');
      if (/^export \* from/m.test(s)) { exported.set(f, 'any'); return 'any' as const; }
      const names = new Set<string>();
      for (const m of s.matchAll(/^export (?:declare )?(?:async )?(?:function\*?|abstract class|class|type|interface|enum|const enum|const|let|var) ([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
      for (const m of s.matchAll(/^export (?:const|let|var) [\s\S]*?;[ \t]*(?:\/\/.*)?$/gm)) for (const n of m[0].matchAll(/,\s*([A-Za-z_$][\w$]*)\s*(?::[^=,]+)?=(?![=>])/g)) names.add(n[1]);
      for (const m of s.matchAll(/^export (?:type )?\{([^}]*)\}/gm)) for (const part of m[1].split(',')) { const n = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()!.trim(); if (n) names.add(n); }
      if (/^export default/m.test(s)) names.add('default');
      exported.set(f, names);
    }
    return exported.get(f)!;
  };
  const missing: string[] = [];
  for (const f of src) {
    const s = readFileSync(f, 'utf8'), dir = f.slice(0, f.lastIndexOf('/'));
    const uses = [...s.matchAll(/(?:^|\n)\s*(?:import|export)\s+\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map(m => [m[1], m[2]] as const)
      .concat([...s.matchAll(/\{([\w$,\s:]+)\}\s*=\s*await\s+import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)].map(m => [m[1], m[2]] as const));
    for (const [list, spec] of uses) {
      const target = join(dir, spec).replace(/\\/g, '/').replace(/\.js$/, '.ts');
      if (!existsSync(target)) { missing.push(`${f}: ${spec} (no such file)`); continue; }
      const names = exportsOf(target);
      if (names === 'any') continue;
      for (const part of list.split(',')) {
        if (/^\s*type\s/.test(part)) continue;
        const n = part.trim().split(/\s+as\s+|\s*:\s*/)[0].trim();
        if (n && !names.has(n)) missing.push(`${f}: ${n} from ${spec}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

// ---------- the owner's test e-mail ----------
test('the test e-mail: owner only, POST only, one message from and to the shop\'s mailbox whatever the request says, the server\'s answer shown', async () => {
  const { mailTest, MAIL_TEST_PATH } = await import('../src/worker/mail-test.ts');
  const { useDial, MAIL_FROM } = await import('../src/worker/mail.ts');
  const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
  const { BRAND } = await import('../src/config/brand.ts');
  const { FR } = await import('../src/client/admin-fr.ts');
  assert.equal(MAIL_FROM, BRAND.email);
  assert.equal(MAIL_TEST_PATH, '/api/admin/mail/test');
  const KEY = 'test-owner-key-mail-test-0123456789abcd';
  const env = { DB: d1(), ADMIN_TOKEN: KEY, ZOHO_SMTP_PASSWORD: 'app-pass-test', ASSETS: { fetch: async () => new Response('{}') } };
  const req = (o: { method?: string; auth?: string | null; body?: unknown } = {}) => new Request(`https://shop.test${MAIL_TEST_PATH}`, { method: o.method || 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://shop.test', ...(o.auth === null ? {} : { authorization: `Bearer ${o.auth || KEY}` }) }, ...((o.method || 'POST') === 'POST' ? { body: JSON.stringify(o.body ?? {}) } : {}) });
  const f = fakeSmtp(); useDial(f.dial);
  try {
    // nobody but the owner, and nothing but a POST: nothing is sent
    assert.equal((await mailTest(req({ auth: null }), env as never)).status, 401);
    assert.equal((await mailTest(req({ auth: 'not-the-owner-key-0000000000000000' }), env as never)).status, 401);
    assert.equal((await mailTest(req({ method: 'GET' }), env as never)).status, 405);
    assert.equal(f.connections(), 0);
    // the owner's POST, through the Worker's own route; an address in the request is ignored
    const r = await worker.fetch(req({ body: { to: 'someone@example.test', cc: 'other@example.test' } }), env, { waitUntil() {} });
    const j = await r.json() as { ok: boolean; to: string; answer: string };
    assert.equal(r.status, 200);
    assert.deepEqual([j.ok, j.to], [true, BRAND.email]);
    assert.match(j.answer, /^250 /, 'the mail server\'s own answer');
    assert.equal(f.sent.length, 1, 'one message');
    assert.deepEqual([f.sent[0].from, f.sent[0].to], [BRAND.email, BRAND.email]);
    const m = readMime(f.sent[0].data);
    assert.match(m.headers.to, new RegExp(BRAND.email.replace('.', '\\.')));
    assert.ok(!f.raw().includes('example.test'), 'the request\'s addresses go nowhere');
    assert.match(m.subject, /E-mail d’essai/);
    assert.match(m.text, /Aucun client ne l’a reçu/);
    // a refusal: nothing counted as sent, and the server's words shown as they came
    const no = fakeSmtp({ rcpt: () => '550 5.1.1 Mailbox unavailable' }); useDial(no.dial);
    const bad = await (await mailTest(req(), env as never)).json() as { ok: boolean; answer: string };
    assert.equal(bad.ok, false);
    assert.match(bad.answer, /^550 5\.1\.1 Mailbox unavailable/);
    assert.equal(no.sent.length, 0);
    // without the mail password: nothing is tried, and the admin says why
    const off = fakeSmtp(); useDial(off.dial);
    const none = await (await mailTest(req(), { ...env, ZOHO_SMTP_PASSWORD: '' } as never)).json() as { ok: boolean; error: string };
    assert.deepEqual([none.ok, none.error], [false, 'no-mail-password']);
    assert.equal(off.connections(), 0);
  } finally { useDial(null); }
  // the button and its words, in French too
  const { mailTestHtml, mailTestResult } = await import('../src/client/admin-mail-test.ts');
  assert.match(mailTestHtml(), /data-mail-test/);
  assert.ok(mailTestHtml().includes(BRAND.email));
  assert.equal(FR['Send a test e-mail'], 'Envoyer un e-mail d’essai');
  for (const s of ['Shop mailbox', 'The mail server answered:', 'Sent to', 'Not sent.', 'The test e-mail could not be sent.']) assert.ok(FR[s] && FR[s] !== s, s);
  assert.match(mailTestResult({ ok: true, to: BRAND.email, answer: '250 Ok: queued' }), /250 Ok: queued/);
  assert.match(mailTestResult({ ok: false, to: BRAND.email, answer: '', error: 'no-mail-password' }), /mail password is not set yet/);
});
