// Make-it-real review (19 Dec 2026): the findings fixed at their source (finding 1, the seller's answer in production, is
// tested against the production build in tests/real-only.test.ts, with the terms' order steps).
// 2. A piece (a coupon) is not cut to the customer's length: its page says it keeps the 14-day withdrawal (CGV art. 6), a
//    fabric sold by the metre keeps the exclusion; the help page and both advisors name the two cases.
// 5. The checkout's terms line links the terms of sale (#cgv) in each language.
// 6. The free-delivery words of the help page and of the advisors come from the owner's settings, with the rule's condition
//    (items on sale do not count) and the services it covers; never « prix normal » (CHRISTMAS_PRICE.md §3).
// 7. The terms of sale and the help page bake those words at each deploy: the Worker rewrites them from the live settings.
// 9. The cleanup SQL (applied on 18 Dec): the preview and the cleanup share their bounds, every DELETE is bounded to the rows
//    of that day, and no statement deletes a revoked staff code (Admin › Team never lists one: it only erased a record).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { designToProduct, liveMediaUrl } from '../src/core/design.ts';
import { product, helpPage } from '../src/views/site.ts';
import { T } from '../src/data/load.ts';
import { DEFAULT_SETTINGS, freeWords, type DeliverySettings } from '../src/core/shipping.ts';
import { LANGS as INTL } from '../src/core/i18n.ts';
import { termsLine } from '../src/config/legal.ts';
import { path } from '../src/config/routes.ts';
import { cgvHtml } from '../src/views/legal-text.ts';
import { answer } from '../src/core/concierge.ts';
import { d1 } from '../scripts/d1-local.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
type L = typeof LANGS[number];
const today = '2026-12-19';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const tr = (l: string, k: string, v?: Record<string, string | number>) => T[l as L](k, v);
const sep = (l: L) => l === 'ar' ? '، ' : ', ';
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs as Record<string, unknown>[];
const metre = designToProduct(fixture[0] as never, liveMediaUrl, today)!;
const piece = designToProduct({ ...structuredClone(fixture[0]), id: '0f1ce5e0-0000-4000-8000-0000000000c1', sellUnit: 'piece', pieceCm: 300, name: 'Coupon (essai)' } as never, liveMediaUrl, today)!;
const ctx = (l: L, extra: Record<string, unknown> = {}) => ({ lang: l, t: T[l], mode: 'production', realCatalogue: true, base: 'https://avenuetissu.com', products: [metre, piece], now: today, day: today,
  collections: [], productPath: (x: { id: string }, ll: string) => `/${ll}/tissu/${x.id}/`, version: 'test', ...extra }) as never;
const returnsBox = (html: string, l: L) => (html.match(new RegExp(`<details class="acc" id="pdp-returns"><summary>${esc(T[l]('pdp.returns'))}</summary><p>([^<]*)</p></details>`)) || [])[1];
const settings = (free: Partial<DeliverySettings['free']> = {}): DeliverySettings => ({ ...DEFAULT_SETTINGS, free: { ...DEFAULT_SETTINGS.free, ...free } });

test('2: a piece keeps its 14 days on its page, a fabric cut to length keeps the exclusion, in six languages', () => {
  assert.equal(piece.unit, 'piece');
  assert.equal(metre.unit, 'm');
  for (const l of LANGS) {
    const p = returnsBox(product(piece, ctx(l), { [l]: `/${l}/tissu/${piece.id}/` } as never, []), l);
    const m = returnsBox(product(metre, ctx(l), { [l]: `/${l}/tissu/${metre.id}/` } as never, []), l);
    assert.equal(p, esc(T[l]('pdp.returnsPiece')), `${l}: the piece's page`);
    assert.equal(m, esc(T[l]('pdp.returnsText')), `${l}: the cut fabric's page`);
    assert.ok((T[l]('pdp.returnsPiece').match(/14/g) || []).length >= 2, `${l}: 14 days from delivery, 14 days to send it back`);
    // the help page and the advisors: both cases (the exclusion's 14 days, the piece's 14 days and its sending back)
    assert.ok((T[l]('c.policyReturns').match(/14/g) || []).length >= 3, `${l}: c.policyReturns names both cases`);
  }
  assert.match(T.fr('c.policyReturns'), /vendu au mètre[\s\S]*exclu du droit de rétractation[\s\S]*vendu à la pièce[\s\S]*14 jours après sa réception/);
  assert.match(T.en('c.policyReturns'), /sold by the metre[\s\S]*excluded[\s\S]*sold by the piece[\s\S]*14 days from delivery/);
  const a = answer('Puis-je retourner un coupon ?', [metre, piece], tr as never, 'fr');
  assert.equal(a.intent, 'returns');
  assert.match(a.text.join(' '), /vendu à la pièce/);
  const prompt = readFileSync('src/worker/chat.ts', 'utf8');
  assert.match(prompt, /an item sold by the piece is not cut to order: the customer has 14 days from delivery to withdraw/, 'the advisor prompt\'s own fallback');
});

test('5: the checkout\'s terms line links the terms of sale on the legal page, in six languages', () => {
  for (const l of LANGS) {
    const html = termsLine(k => T[l](k), l);
    const link = `<a href="${path(l, 'legal')}#cgv">${esc(T[l]('co.cgv'))}</a>`;
    assert.ok(html.includes(link), `${l}: ${html}`);
    assert.equal(html, esc(T[l]('co.terms')).replace('{cgv}', link), l);
    assert.doesNotMatch(html, /\{cgv\}/, l);
  }
  assert.match(readFileSync('src/client/pages.ts', 'utf8'), /<p class="note">\$\{termsLine\(t, lang\(\)\)\}<\/p>/, 'the checkout uses it');
});

test('6: the free-delivery words follow the owner\'s rule: its condition, its services, never « normal price »', () => {
  const COND: Record<L, RegExp> = { fr: /hors promotion/, en: /not on sale/, es: /no están en oferta/, de: /nicht reduzierte/, it: /non in offerta/, ar: /غير المخفّضة/ };
  const NORMAL = /prix normal|full price|normal price|Normalpreis|prezzo (?:normale|pieno)|precio normal|السعر العادي/i;
  for (const l of LANGS) {
    const t = T[l], w = freeWords(DEFAULT_SETTINGS, t, INTL[l].intl, sep(l));
    assert.match(w, /80\s?€|€\s?80/u, `${l}: the threshold: ${w}`);
    assert.match(w, COND[l], `${l}: the condition`);
    // home and relay only, signature not: the sentence names the two
    assert.ok(w.includes(t('co.ship.home')) && w.includes(t('co.ship.relay')) && !w.includes(t('co.ship.home_signature')), `${l}: the services: ${w}`);
    assert.doesNotMatch(w, NORMAL, l);
    assert.doesNotMatch(t('c.policyDelivery'), /80/, `${l}: no fixed threshold left in the policy text`);
    // every service free: the rule alone, no services sentence
    const all = freeWords(settings({ services: ['home', 'relay', 'home_signature'] }), t, INTL[l].intl);
    assert.ok(all && w.startsWith(all) && !all.includes(t('co.ship.home')), `${l}: no services sentence when all are free: ${all}`);
    // the help page: the policy, then the same words in the span the Worker keeps current
    const help = helpPage(ctx(l, { delivery: { settings: DEFAULT_SETTINGS, prices: [] } }));
    assert.ok(help.includes(`<p>${esc(t('c.policyDelivery'))} <span data-free-words>${esc(w)}</span></p>`), `${l}: the help page`);
  }
  assert.match(freeWords(settings({ rule: 'all-full-price', thresholdMinor: 7950 }), T.fr, 'fr-FR'), /dès 79,50\s€ d’achat, si aucun article de la commande n’est en promotion\./u);
  assert.equal(freeWords(settings({ on: false }), T.fr, 'fr-FR'), '', 'off');
  assert.equal(freeWords(settings({ countries: ['BE'] }), T.fr, 'fr-FR'), '', 'not for France: the words name France');
  assert.equal(freeWords(settings({ services: [] }), T.fr, 'fr-FR'), '', 'no service');
  // the advisor answers with the settings it is given (the live table), not a number written in a text
  const a = answer('Combien coûte la livraison ?', [metre], tr as never, 'fr', undefined, null, { cfg: { settings: settings({ thresholdMinor: 10000 }), prices: [] }, day: today });
  assert.equal(a.intent, 'delivery');
  assert.match(a.text.join(' '), /dès 100\s€ d’articles hors promotion/u);
  // the advisor prompt's row: the condition in words that never call a price full or normal
  const src = readFileSync('src/worker/chat.ts', 'utf8');
  assert.match(src, /'of items not on sale \(items on sale do not count towards it\)'/);
  assert.doesNotMatch(src, /' at full price'/);
});

test('7: the Worker rewrites the baked free-delivery words of the terms and the help page from the live settings', async () => {
  const { patchFreeWords, livePage } = await import('../src/worker/live-page.ts');
  const help = (s: DeliverySettings) => `<p>x <span data-free-words>${esc(freeWords(s, T.fr, 'fr-FR'))}</span></p>`;
  const page = (s: DeliverySettings) => `<html><body>${cgvHtml({ lang: 'fr', delivery: { settings: s, prices: [] } })}${help(s)}</body></html>`;
  const baked = page(settings({ thresholdMinor: 10000 }));
  // first, before the settings are cached (a minute per isolate): a database that fails keeps the baked page, without validator
  const broken = await livePage(new Request('https://shop.test/fr/aide/'), { DB: { prepare() { throw new Error('down'); }, exec() { throw new Error('down'); } } } as never,
    new URL('https://shop.test/fr/aide/'), new Response(baked, { headers: { 'content-type': 'text/html', etag: '"baked"' } }));
  assert.equal(await broken.text(), baked, 'settings unreadable: the baked page');
  assert.equal(broken.headers.get('etag'), null, 'settings unreadable: no validator either');
  assert.match(baked, /<span data-cgv-free> La livraison \(à domicile et en point relais\) est offerte en France dès 100 € d’articles hors promotion/);
  // the owner lowered it to 80 € in Admin › Delivery: both places say so; the same settings change nothing
  const now = patchFreeWords(baked, DEFAULT_SETTINGS, 'fr');
  assert.equal(now, page(DEFAULT_SETTINGS));
  assert.match(now, /dès 80 € d’articles hors promotion/);
  assert.doesNotMatch(now, /100 €/);
  assert.equal(patchFreeWords(now, DEFAULT_SETTINGS, 'fr'), now);
  // turned off: no promise left
  const off = patchFreeWords(baked, settings({ on: false }), 'fr');
  assert.match(off, /<span data-cgv-free><\/span>/);
  assert.match(off, /<span data-free-words><\/span>/);
  // through the Worker's page hook, with the settings in D1 (the defaults: 80 €)
  const env = { DB: d1() };
  const get = (p: string, body: string) => livePage(new Request(`https://shop.test${p}`), env as never, new URL(`https://shop.test${p}`), new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"baked"' } }));
  // terms v4 (22 Dec 2026): each legal page bakes the terms in its own language, and the Worker rewrites them in that language
  const { cgvFor, freeLineFor } = await import('../src/views/legal-i18n.ts');
  const pageIn = (l: 'fr' | 'en' | 'de' | 'ar', s: DeliverySettings) => `<html><body>${cgvFor({ lang: l, delivery: { settings: s, prices: [] } })}<p>x <span data-free-words>${esc(freeWords(s, T[l], INTL[l].intl, l === 'ar' ? '، ' : ', '))}</span></p></body></html>`;
  for (const [p, l] of [['/fr/mentions-legales/', 'fr'], ['/en/legal/', 'en'], ['/de/hilfe/', 'de'], ['/ar/help/', 'ar']] as const) {
    const r = await get(p, pageIn(l, settings({ thresholdMinor: 10000 })));
    const body = await r.text();
    assert.equal(body, pageIn(l, DEFAULT_SETTINGS), `${p}: today's words, in the page's language`);
    assert.ok(body.includes(`<span data-cgv-free>${freeLineFor(l, { settings: DEFAULT_SETTINGS, prices: [] })}</span>`) && /80/.test(freeLineFor(l, { settings: DEFAULT_SETTINGS, prices: [] })), p);
    if (l === 'fr') assert.match(body, /dès 80 € d’articles hors promotion/, p);
    else assert.doesNotMatch(body, /hors promotion|à domicile/, `${p}: no French words`);
    assert.equal(r.headers.get('etag'), null, `${p}: a rewritten page drops the baked etag`);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=60, must-revalidate', p);
  }
  // nothing to change: the baked words, still without the asset layer's validator (a browser revalidating the baked
  // page's etag would get « 304 Not Modified » and keep the old words after the owner's next change)
  const same = await get('/fr/mentions-legales/', now);
  assert.equal(await same.text(), now, 'nothing changed: the baked page');
  assert.equal(same.headers.get('etag'), null);
  assert.equal(same.headers.get('cache-control'), 'public, max-age=60, must-revalidate');
  const other = new Response(baked, { headers: { 'content-type': 'text/html' } });
  assert.equal(await livePage(new Request('https://shop.test/fr/tissus/'), env as never, new URL('https://shop.test/fr/tissus/'), other), other, 'another page is not touched');
  const noDb = new Response(baked, { headers: { 'content-type': 'text/html' } });
  assert.equal(await livePage(new Request('https://shop.test/fr/mentions-legales/'), {} as never, new URL('https://shop.test/fr/mentions-legales/'), noDb), noDb, 'no database: the baked page');
});

test('9: the cleanup SQL: the preview\'s bounds are the cleanup\'s, every DELETE is bounded, no revoked staff code is deleted', async () => {
  const sql = readFileSync('scripts/real-only-cleanup.sql', 'utf8'), preview = readFileSync('scripts/real-only-cleanup-preview.sql', 'utf8');
  const code = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  const bound = (s: string, re: RegExp) => [...s.matchAll(re)].map(m => m[1]);
  for (const re of [/country = 'PK' AND at <= '([^']+)'/g, /country = 'PK' AND day <= '([^']+)'/g, /revoked_at IS NOT NULL AND created_at < '([^']+)'/g]) {
    const a = bound(code, re), b = bound(preview, re);
    assert.equal(a.length, 1, `${re}: one statement`);
    assert.deepEqual(b, a, `${re}: the preview counts what the cleanup deletes`);
  }
  assert.equal(bound(code, /country = 'PK' AND at <= '([^']+)'/g)[0], '2026-12-18T22:51:41Z', 'the cut-off of the run (the backup\'s time)');
  const deletes = code.split(';').map(x => x.trim()).filter(x => /^DELETE/i.test(x));
  assert.equal(deletes.length, 7, "B1 (2), B2, B3, B5, B6 (2)");
  for (const d of deletes) assert.match(d, /'20\d\d-\d\d-\d\d|q LIKE '\[TEST\]%'/, `unbounded: ${d}`);
  assert.doesNotMatch(code, /DELETE FROM workshop_staff/, 'Admin › Team never lists a revoked staff code');
  assert.doesNotMatch(preview, /workshop_staff WHERE revoked_at/, 'the preview counts nothing the cleanup does not delete');
  // the statements run on the Worker's own tables, and a second run touches nothing outside that day
  const { careSchema } = await import('../src/worker/chat-live.ts');
  const { visitSchema } = await import('../src/worker/visits.ts');
  const { workshopSchema } = await import('../src/worker/workshop.ts');
  const db = d1();
  await careSchema(db as never); await visitSchema(db as never); await workshopSchema(db as never);
  const run = (q: string) => db.prepare(q).run();
  await run(`INSERT INTO chats (at, sid, lang, country, q, a) VALUES ('2026-12-10T10:00:00Z', 'abcdefgh-ijkl-4mno', 'fr', 'PK', '[TEST] bonjour', 'x'), ('2026-12-20T10:00:00Z', 'abcdefgh-ijkl-4xyz', 'fr', 'FR', 'Bonjour', 'x')`);
  await run(`INSERT INTO visit_events (sid, at, kind, path, country, city) VALUES ('s1', '2026-12-18T10:00:00Z', 'view', '/fr/', 'PK', 'Lahore'), ('s2', '2026-12-19T09:00:00Z', 'view', '/fr/', 'PK', 'Lahore'), ('s3', '2026-12-18T10:00:00Z', 'view', '/fr/', 'FR', 'Paris')`);
  await run(`INSERT INTO city_counts (day, country, city, visits) VALUES ('2026-12-18', 'PK', 'Lahore', 3), ('2026-12-19', 'PK', 'Lahore', 1)`);
  await run(`INSERT INTO workshop_staff (id, name, role, pin_hash, created_at, revoked_at) VALUES ('st1', 'Test', 'staff', 'h', '2026-12-03T01:00:00Z', '2026-12-03T01:05:00Z')`);
  await run(`INSERT INTO workshop_screens (id, token_hash, name, created_at, revoked_at) VALUES ('sc1', 't1', 'TV', '2026-12-03T00:56:00Z', '2026-12-03T00:57:00Z'), ('sc2', 't2', 'TV', '2026-12-20T10:00:00Z', '2026-12-21T10:00:00Z')`);
  await db.exec(sql);
  const n = async (q: string) => Number(((await db.prepare(q).first()) as Record<string, number>).n);
  assert.equal(await n(`SELECT COUNT(*) AS n FROM chats`), 1, 'the test chat goes, the visitor\'s stays');
  assert.equal(await n(`SELECT COUNT(*) AS n FROM visit_events`), 2, 'a PK visit after the cut-off and a French visit stay');
  assert.equal(await n(`SELECT COUNT(*) AS n FROM city_counts`), 1, 'a PK counter of a later day stays');
  assert.equal(await n(`SELECT COUNT(*) AS n FROM workshop_staff`), 1, 'a revoked staff code stays');
  assert.equal(await n(`SELECT COUNT(*) AS n FROM workshop_screens`), 1, 'a TV link revoked later stays');
});
