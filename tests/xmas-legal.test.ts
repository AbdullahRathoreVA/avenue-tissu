// The Christmas legal check (research-4dec/CHRISTMAS_PRICE.md, applied on 4 Dec 2026): only the silent
// 2,40 € price is lawful, and only on a fabric whose cost per metre is entered and at most 2,40 € (L442-5); while at least
// one fabric is at it there is no Christmas countdown, no end date in the structured data, no line calling another price
// « normal », and the price terms (TTC, delivery not included, orders not open while payment is off) show. With no cost
// entered (4 Dec 2026), every fabric stays at 3,75 € and the square timer counts to 25 Dec 00:00 Paris.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, rmSync, cpSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { XMAS_OWNER, xmasSkips, xmasLive, xmasCostOk } from '../src/core/xmas.ts';
import { XMAS_PRICE_NAMED, countdownTarget, parisStart, parisEndMs } from '../src/core/countdown.ts';
import { productIdOf } from '../src/core/design.ts';
import { shopState, parseShopSettings } from '../src/core/shop-settings.ts';

const X = XMAS_OWNER;
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const i18n = (l: string) => readFileSync(`src/i18n/${l}.ts`, 'utf8');
const key = (l: string, k: string) => { const m = new RegExp(`["']${k.replace('.', '\\.')}["']:\\s*(["'])((?:(?!\\1).)*)\\1`).exec(i18n(l)); return m?.[2]; };

test('X1: no cost entered, or a cost above 2,40 €: the normal price; at most 2,40 €: the Christmas price', () => {
  const ps = [{ id: 'none', entered: 300 }, { id: 'null', entered: 300, costMinor: null }, { id: 'zero', entered: 300, costMinor: 0 },
    { id: 'high', entered: 300, costMinor: 241 }, { id: 'edge', entered: 300, costMinor: 240 }, { id: 'low', entered: 300, costMinor: 180 }];
  // a cost in the record (the seed's) is not a checked cost: nothing until the owner confirms it from the invoice
  assert.deepEqual(xmasSkips(ps, X), ps.map(p => p.id), 'nothing confirmed: every fabric at its normal price');
  assert.equal(xmasLive(ps, X, '2026-12-10'), false, 'today: no fabric at 2,40 €');
  const C = { ...X, checked: Object.fromEntries(ps.map(p => [p.id, '2026-12-05'])) };
  // since the legal check of 4 Dec 2026 the tick records the cost it confirmed (settings.costChecked: { day, costMinor })
  const CK = Object.fromEntries(ps.map(p => [p.id, { day: '2026-12-05', costMinor: p.costMinor || 1 }]));
  assert.deepEqual(xmasSkips(ps, X, CK), ['none', 'null', 'zero', 'high']);
  assert.equal(xmasCostOk(ps[4], X, CK), true, '2,40 € cost: not under cost');
  assert.equal(xmasLive(ps.slice(0, 4), X, '2026-12-10', CK), false, 'no cost, or above: no fabric at 2,40 €');
  assert.equal(xmasLive(ps, X, '2026-12-10', CK), true);
  assert.equal(xmasLive(ps, X, '2026-12-25', CK), false, 'back to the normal price on 25 Dec');
  assert.equal(xmasLive(ps, C, '2026-12-10'), false, 'a bare day kept by the first Christmas form records no cost: it no longer counts');
  // the confirmations never reach the browser
  const st = shopState(parseShopSettings({ samplesOnShop: false, heroSeconds: 10, season: 'auto', flags: {}, xmasPrice: C }), 1, undefined, undefined, '2026-12-10', [], true);
  assert.deepEqual(Object.keys(st.xmas || {}).sort(), ['from', 'pct', 'to']);
  assert.deepEqual(parseShopSettings({ samplesOnShop: false, heroSeconds: 10, season: 'auto', flags: {}, xmasPrice: C }).xmasPrice?.checked?.low, '2026-12-05', 'the settings keep the record');
  assert.equal(xmasLive(ps, null, '2026-12-10'), false, 'the owner\'s switch off');
});

test('X2: the timer: Christmas Day while no fabric is at 2,40 €; never a Christmas or price countdown while one is', () => {
  const now = parisStart('2026-12-04') + 14 * 3_600_000, xmas = { from: '2026-12-04', to: '2026-12-24' };
  assert.equal(XMAS_PRICE_NAMED, false);
  let t = countdownTarget({ now, day: '2026-12-04', xmas, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season'); assert.equal(t?.end, parisStart('2026-12-25'), '25 Dec 00:00 Paris');
  t = countdownTarget({ now, day: '2026-12-04', xmas, seasonDay: '2026-12-25', xmasLive: true });
  assert.equal(t, null, 'no countdown while payment is off');
  t = countdownTarget({ now, day: '2026-12-04', xmas, seasonDay: '2026-12-25', xmasLive: true, paymentLive: true, named: true });
  assert.equal(t, null, 'never to the price\'s end, nor to Christmas Day, even named');
  t = countdownTarget({ now, day: '2026-12-04', xmas, seasonDay: '2026-12-25', xmasLive: true, paymentLive: true, orderBy: '2026-12-17' });
  assert.equal(t?.kind, 'order', 'only the real last order day, once payment is live'); assert.equal(t?.end, parisEndMs('2026-12-17'));
  // the season card and timer read it from the live shop state
  const card = readFileSync('src/client/season-card.ts', 'utf8');
  assert.match(card, /const xmasLive = !!\(live \|\| current\(\)\)\?\.xmas/);
  assert.match(card, /seasonDay: line\?\.dataset\.day, xmasLive \}/);
});

test('X3: the free-delivery line never says « prix normal » while a fabric is at 2,40 €; terms above the order buttons; advisor rows 4 and 5', () => {
  for (const l of LANGS) {
    for (const k of ['co.freeAll', 'pt.note']) assert.ok(key(l, k), `${l}: ${k}`);
    assert.equal(key(l, 'pt.closed'), undefined, `${l}: orders are open as order requests, so no « not open yet » line`);
    assert.doesNotMatch(key(l, 'co.freeAll')!, /normal|plein|full|regul|pieno|كامل|completo/i, `${l}: no condition on the price`);
    assert.match(key(l, 'co.freeAll')!, /\{total\}/);
  }
  assert.equal(key('fr', 'pt.note'), 'Prix au mètre TTC, hors frais de livraison (affichés avant le paiement).');
  const pages = readFileSync('src/client/pages.ts', 'utf8');
  assert.match(pages, /xf\.on \? \(basket\.some\(l => l\.onSale\) \? '' : t\('co\.freeAll'/);
  assert.equal((pages.match(/\$\{termsAbove\(xf, t\)\}/g) || []).length, 2, 'basket and checkout');
  const chat = readFileSync('src/worker/chat.ts', 'utf8');
  assert.match(chat, /cannot announce future prices and that the price that applies is the one shown when the customer orders/);
  assert.match(chat, /the customer sends an order request from the checkout: nothing is charged online now/);
  assert.doesNotMatch(chat, /orders are not open yet/);
  assert.match(chat, /pay: paymentLive\(env\)/);
  // the advisor and the orders get no Christmas price at all while no fabric is at it
  assert.match(readFileSync('src/worker/shop.ts', 'utf8'), /return x\.live \? xmasAsOffer\(st\.xmasPrice, markupOf\(st\), x\.skip\) : \[\];/);
});

const PRICE_WORDS = /Noël|Christmas|Navidad|Weihnacht|Natale|الميلاد|jusqu|until|hasta|bis zum|fino al|حتى|prix normal|réduction|remise|promo|offre|offer|oferta|Angebot|offerta|−\s?\d+\s?%|-\s?\d+\s?%|priceValidUntil/i;

test('X4: a built shop: no cost entered → 3,75 € everywhere and no Christmas price sent; costs checked → 2,40 € alone with its terms', (t) => {
  // its own folder in the git-ignored .real-test (on D: here), never the OS temp folder (C: on this PC); removed when the
  // test ends, even when an assertion fails, and cleared first in case an interrupted run left it
  const tmp = '.real-test/xmaslegal', clean = () => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  clean(); mkdirSync(tmp, { recursive: true }); t.after(clean);
  const real = join(tmp, 'real'); cpSync('tests/fixtures/real', real, { recursive: true });
  const cat = JSON.parse(readFileSync(join(real, 'catalogue.json'), 'utf8'));
  const ids = (cat.designs as { id: string; ref?: string }[]).map(d => productIdOf(d));
  const build = (skip: string[], out: string) => {
    writeFileSync(join(real, 'catalogue.json'), JSON.stringify({ ...cat, settings: { ...cat.settings, xmasPrice: X }, xmasSkip: skip }));
    execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none', '--samples=off', '--today=2026-12-10'], { stdio: 'pipe' });
  };
  const none = join(tmp, 'none'), checked = join(tmp, 'checked');
  build(ids, none); build([], checked);
  const alpha = (root: string, l: string) => {
    const dir = join(root, l); const seg = readdirSync(dir).find(d => existsSync(join(dir, d)) && !d.includes('.') && readdirSync(join(dir, d)).some(x => x.startsWith('alpha')))!;
    const slug = readdirSync(join(dir, seg)).find(x => x.startsWith('alpha'))!;
    return readFileSync(join(dir, seg, slug, 'index.html'), 'utf8');
  };
  const state = (root: string) => JSON.parse(readFileSync(join(root, 'data', 'shop-state.json'), 'utf8'));
  // today: no cost entered
  assert.equal(state(none).xmas, undefined, 'no Christmas price in the browser');
  assert.doesNotMatch(readFileSync(join(none, 'data', 'catalog.json'), 'utf8'), /"priceMinor":240|normalMinor|priceUntil/);
  for (const l of LANGS) {
    const h = alpha(none, l);
    assert.match(h, /data-eur="375"/, `${l}: 3,75 €`); assert.doesNotMatch(h, /data-eur="240"|data-price-terms|priceValidUntil/, `${l}: nothing of the Christmas price`);
  }
  // once costs are checked: 2,40 € alone, TTC, the terms, no end date, no Christmas or offer word in the buy box
  assert.ok(state(checked).xmas, 'the browser prices it');
  for (const l of LANGS) {
    const h = alpha(checked, l);
    assert.match(h, /data-eur="240"/, `${l}: 2,40 €`);
    assert.match(h, /<p class="price-terms wrap" data-price-terms>/, `${l}: the price terms`);
    assert.ok(h.includes(key(l, 'pt.note')!.replace(/’/g, '’')) || h.includes(key(l, 'pt.note')!.replace(/'/g, '&#39;')), `${l}: row 2`);
    assert.match(h, new RegExp(`<span class="unit">[^<]*${key(l, 'cart.vat')!.replace(/[.]/g, '\\.')}</span>`), `${l}: TTC by the price`);
    const buy = (/<div class="buy[\s\S]*?<\/form>/.exec(h)?.[0] || '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    assert.ok(buy.length > 50, `${l}: the buy box`);
    assert.doesNotMatch(buy, PRICE_WORDS, `${l}: nothing but the price by the price`);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]).join('');
    assert.match(ld, /"price":"2\.40"/); assert.doesNotMatch(ld, /priceValidUntil|"price":"3\.75"/, `${l}: no end date, no other price`);
  }
  // pages without prices carry no terms
  const legal = readdirSync(join(checked, 'fr')).filter(d => /mentions|cgv|conditions|confidentialite/.test(d));
  for (const d of legal) if (existsSync(join(checked, 'fr', d, 'index.html'))) assert.doesNotMatch(readFileSync(join(checked, 'fr', d, 'index.html'), 'utf8'), /data-price-terms/, d);
});

// X5 (re-test 4 finding S4-12, item 6; owner, 4 Dec 2026 ~20:50 PKT: « Timer at 3,75 »): with the Christmas price absent there is
// no Christmas price anywhere, and the timer counts to Christmas Day.
test('X5: xmasPrice absent (defaults, unreadable settings, the live settings of 4 Dec 2026): no xmas, 3,75 € everywhere, no Christmas offer, the timer to 25 Dec 00:00 Paris', async () => {
  const { effective } = await import('../src/core/offers.ts');
  const { xmasAsOffer } = await import('../src/core/xmas.ts');
  const { markupOf } = await import('../src/core/pricing.ts');
  const { xmasOffers } = await import('../src/worker/shop.ts');
  const { d1 } = await import('../scripts/d1-local.ts');
  // the live row read from D1 on 4 Dec 2026 after the Christmas price was switched off at 20:56 PKT
  const LIVE = '{"samplesOnShop":false,"heroSeconds":5,"season":"christmas","flags":{},"panelSeconds":3}';
  const now = parisStart('2026-12-04') + 17 * 3_600_000, day = '2026-12-04';
  const fabric = { id: 'at-000001', material: 'privmat', priceMinor: 375, collections: [], core: false, real: true, unit: 'm', variants: [{ id: 'v', priceMinor: undefined }] } as never;
  for (const [why, raw] of [['defaults', null], ['unreadable', '{not json'], ['live', LIVE]] as const) {
    const s = parseShopSettings(raw);
    assert.equal(s.xmasPrice, undefined, `${why}: no Christmas price`);
    const st = shopState(s, 1, undefined, 'u', day, [], false);
    assert.equal(st.xmas, undefined, `${why}: the shop state has no xmas`);
    const offers = xmasAsOffer(s.xmasPrice, markupOf(s));
    assert.deepEqual(offers, [], `${why}: no Christmas offer`);
    for (const d of ['2026-12-04', '2026-12-10', '2026-12-24']) assert.equal((effective(fabric, offers, d) as { priceMinor: number }).priceMinor, 375, `${why}: 3,75 € on ${d}`);
    assert.deepEqual(await xmasOffers({ DB: d1() } as never, s), [], `${why}: nothing reaches the advisor or an order`);
    const t = countdownTarget({ now, day, xmas: st.xmas ? { from: st.xmas.from, to: st.xmas.to } : null, xmasLive: !!st.xmas, paymentLive: !!st.pay, orderBy: st.orderBy, seasonDay: '2026-12-25' });
    assert.equal(t?.kind, 'season', `${why}: the season's day`); assert.equal(t?.end, parisStart('2026-12-25'), `${why}: 25 Dec 00:00 Paris`);
    assert.equal(new Date(t!.end).toISOString(), '2026-12-24T23:00:00.000Z');
  }
});
