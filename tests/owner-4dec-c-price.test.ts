// Part C item 6 (owner, 4 Dec 2026): the Christmas price (a real 20 % off the entered price, no crossed-out price, no
// label), and every owner sale's card and timer. Clock injected everywhere (days and instants are arguments).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, rmSync, cpSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { XMAS_OWNER, enteredOf, xmasMinor, xmasOn, xmasAt, xmasSkips, xmasAsOffer, xmasShapeError, sellingMinor } from '../src/core/xmas.ts';
import { effective, salesAsOffers } from '../src/core/offers.ts';
import { parisEndMs, parisStart, countdownTarget } from '../src/core/countdown.ts';
import { normalMinor, firstSaleDay, type PriceDay } from '../src/core/pricing.ts';
import { parseShopState, shopState, validateShopSettings, parseShopSettings } from '../src/core/shop-settings.ts';
import type { ProductPublic } from '../src/core/types.ts';

const prod = (id = 'pois', price = 375) => ({ id, real: true, material: 'viscose', collections: [], core: false, priceMinor: price, unit: 'm', variants: [{ id: `${id}-1` }] }) as unknown as ProductPublic;
const X = XMAS_OWNER, off = (skip: string[] = []) => xmasAsOffer(X, 25, skip);

test('C6.1: the owner\'s choice and the arithmetic: 3,00 € entered → 3,75 € normal → 2,40 € at Christmas', () => {
  assert.deepEqual(X, { pct: 20, from: '2026-12-04', to: '2026-12-24' });
  assert.equal(xmasMinor(375, 25, 20), 240);
  for (let e = 1; e <= 5000; e++) assert.equal(enteredOf(normalMinor(e, 25), 25), e, `entered ${e}`);
  for (const mk of [0, 10, 25, 40, 100]) for (let e = 50; e < 3000; e += 7) assert.equal(enteredOf(normalMinor(e, mk), mk), e);
  assert.equal(xmasShapeError(X), null);
  assert.match(xmasShapeError({ ...X, pct: 60 })!, /1 to 50/);
  assert.match(xmasShapeError({ ...X, to: '2026-12-01' })!, /last not before the first/);
  assert.match(xmasShapeError({ ...X, extra: 1 })!, /unknown/);
  assert.match(xmasShapeError({ pct: 20, from: '2026-11-01', to: '2027-01-31' })!, /at most 45 days/);
});

test('C6.2: before, during, the last second and after, by the Paris clock', () => {
  assert.equal(xmasOn(X, '2026-12-03'), false);
  assert.equal(xmasOn(X, '2026-12-04'), true);
  assert.equal(xmasOn(X, '2026-12-24'), true);
  assert.equal(xmasOn(X, '2026-12-25'), false);
  const last = parisEndMs('2026-12-24') - 1; // 24 Dec 23:59:59.999 Paris
  assert.equal(xmasAt(X, parisStart('2026-12-04') - 1), false, 'the second before');
  assert.equal(xmasAt(X, parisStart('2026-12-04')), true, '00:00 Paris on the first day');
  assert.equal(xmasAt(X, last), true, '24 Dec 23:59:59.999 Paris');
  assert.equal(xmasAt(X, last + 1), false, '25 Dec 00:00 Paris: the normal price is back');
  const p = prod();
  assert.equal(effective(p, off(), '2026-12-03').priceMinor, 375);
  const d = effective(p, off(), '2026-12-10');
  assert.equal(d.priceMinor, 240);
  assert.equal(d.compareAtMinor, undefined, 'no crossed-out price'); assert.equal(d.offer, undefined, 'no percentage'); assert.equal(d.lowest30Minor, undefined);
  assert.equal(d.normalMinor, 375); assert.equal(d.priceUntil, '2026-12-24');
  assert.equal(effective(p, off(), '2026-12-24').priceMinor, 240);
  assert.equal(effective(p, off(), '2026-12-25').priceMinor, 375);
  // a page or a catalogue baked during the Christmas price gives the normal price back by itself afterwards, and applying
  // it twice never takes 20 % twice
  assert.equal(effective(d, off(), '2026-12-10').priceMinor, 240);
  const after = effective(d, off(), '2026-12-25');
  assert.equal(after.priceMinor, 375); assert.equal(after.normalMinor, undefined); assert.equal(after.priceUntil, undefined);
  assert.equal(effective(d, [], '2026-12-25').priceMinor, 375, 'even with no setting any more');
  // a colourway with its own price follows
  const pv = { ...prod(), variants: [{ id: 'v', priceMinor: 500 }] } as unknown as ProductPublic;
  const ev = effective(pv, off(), '2026-12-10');
  assert.equal(ev.variants[0].priceMinor, 320);
  assert.equal(effective(ev, off(), '2026-12-26').variants[0].priceMinor, 500);
  // the sample fabrics are never reached
  assert.equal(effective({ ...p, real: false } as ProductPublic, off(), '2026-12-10').priceMinor, 375);
});

test('C6.3: never under cost (L442-5); the history records the Christmas price', () => {
  const ps = [{ id: 'a', entered: 300, costMinor: 250 }, { id: 'b', entered: 300, costMinor: 200 }, { id: 'c', entered: 300, costMinor: null }, { id: 'd', entered: 300 }];
  // CHRISTMAS_PRICE.md §2.1: not confirmed, no cost, or a cost above 2,40 €: the normal price (only b's cost is checked)
  assert.deepEqual(xmasSkips(ps, X), ['a', 'b', 'c', 'd'], 'a cost nobody confirmed brings nothing');
  // since the legal check of 4 Dec 2026 a tick records the cost it confirmed (settings.costChecked); c has no cost to confirm
  const CK = { a: { day: '2026-12-05', costMinor: 250 }, b: { day: '2026-12-05', costMinor: 200 }, c: { day: '2026-12-05', costMinor: 1 } };
  assert.deepEqual(xmasSkips(ps, X, CK), ['a', 'c', 'd'], 'only a confirmed cost at most 2,40 € gets the Christmas price');
  assert.deepEqual(xmasSkips(ps, { ...X, checked: { a: '2026-12-05', b: '2026-12-05', c: '2026-12-05' } }), ['a', 'b', 'c', 'd'], 'a day kept by the first Christmas form records no cost: it no longer counts');
  assert.equal(effective(prod('a'), off(['a', 'c', 'd']), '2026-12-10').priceMinor, 375);
  assert.equal(effective(prod('c'), off(['a', 'c', 'd']), '2026-12-10').priceMinor, 375);
  assert.equal(effective(prod('b'), off(['a', 'c', 'd']), '2026-12-10').priceMinor, 240);
  assert.equal(sellingMinor(375, '2026-12-10', X, 25), 240);
  assert.equal(sellingMinor(375, '2026-12-10', X, 25, true), 375, 'under cost');
  assert.equal(sellingMinor(375, '2026-12-25', X, 25), 375);
  // a crossed-out price later compares with the Christmas days: 30 days at the normal price must pass again
  const hist: PriceDay[] = [];
  for (let d = Date.parse('2026-10-01T12:00:00Z'); d <= Date.parse('2027-01-20T12:00:00Z'); d += 86_400_000) {
    const day = new Date(d).toISOString().slice(0, 10);
    hist.push({ day, minor: sellingMinor(375, day, X, 25), real: true, promo: false });
  }
  assert.equal(firstSaleDay(hist.filter(h => h.day < '2027-01-21'), 375, '2027-01-21'), '2027-01-24', '30 days after 25 Dec');
  const src = readFileSync('src/worker/prices.ts', 'utf8');
  assert.match(src, /sellingMinor\(normalsNow\(p, markupOf\(s\), baked\)\.normal, day, s\.xmasPrice, markupOf\(s\), skip\.has\(p\.id\)\)/, 'recordPrices writes the selling price of the day (the deploy’s normal price for a baked fabric, fixer round 3)');
});

test('C6.4: an owner sale wins over the Christmas price; the settings and the shop state carry it', () => {
  const sale = { id: 'noel', name: 'Noël', from: '2026-12-10', to: '2026-12-20', pct: 20, ids: ['pois'] };
  const both = [...off(), ...salesAsOffers([sale])];
  const e = effective(prod(), both, '2026-12-12');
  assert.equal(e.priceMinor, 300); assert.equal(e.compareAtMinor, 375); assert.equal(e.offer?.id, 'sale-noel');
  assert.equal(effective(prod('other'), both, '2026-12-12').priceMinor, 240, 'the fabrics outside the sale keep the Christmas price');
  const v = validateShopSettings({ samplesOnShop: false, heroSeconds: 10, season: 'auto', flags: {}, xmasPrice: X });
  assert.ok(v.ok); assert.deepEqual(v.ok && v.value.xmasPrice, X);
  assert.equal(validateShopSettings({ samplesOnShop: false, heroSeconds: 10, season: 'auto', flags: {}, xmasPrice: { ...X, pct: 0 } }).ok, false);
  const s = parseShopSettings({ samplesOnShop: false, heroSeconds: 10, season: 'auto', flags: {}, xmasPrice: X });
  const st = shopState(s, 1, undefined, undefined, '2026-12-10', ['a'], true);
  assert.equal(shopState(s, 1, undefined, undefined, '2026-12-10', ['a', 'b'], false).xmas, undefined, 'no fabric at it: the browser gets none');
  assert.deepEqual(st.xmas, { ...X, skip: ['a'] });
  assert.deepEqual(parseShopState(JSON.parse(JSON.stringify(st)))?.xmas, { ...X, skip: ['a'] }, 'the browser keeps it');
  assert.equal(shopState(s, 1, undefined, undefined, '2026-12-25').xmas, undefined, 'gone after its last day');
});

test('C6.5: every owner sale gets the card and the timer: no season, during a season, the last day in hours, the second after, a season with no sale', () => {
  const sale = { from: '2027-03-02', to: '2027-03-08' };
  const now = (d: string, h = 10) => parisStart(d) + h * 3_600_000;
  // a sale with no season
  let t = countdownTarget({ now: now('2027-03-04'), day: '2027-03-04', sales: [sale], paymentLive: true });
  assert.equal(t?.kind, 'sale'); assert.equal(t?.end, parisEndMs('2027-03-08'));
  // a sale during a season: the sale's end, not the season's day
  t = countdownTarget({ now: now('2026-12-12'), day: '2026-12-12', sales: [{ from: '2026-12-10', to: '2026-12-20' }], paymentLive: true, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'sale'); assert.equal(t?.end, parisEndMs('2026-12-20'));
  // the last day: hours left, no day
  t = countdownTarget({ now: now('2027-03-08', 15), day: '2027-03-08', sales: [sale], paymentLive: true });
  assert.ok(t && t.end - now('2027-03-08', 15) < 9 * 3_600_000 + 1);
  // the second after the end: no sale target any more
  t = countdownTarget({ now: parisEndMs('2027-03-08') + 1, day: '2027-03-09', sales: [], paymentLive: true });
  assert.equal(t, null);
  // a season with no sale: the season's own day
  t = countdownTarget({ now: now('2026-12-10'), day: '2026-12-10', sales: [], paymentLive: false, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season'); assert.equal(t?.end, parisStart('2026-12-25'));
  // the Christmas price: never a countdown to its end while its legal check has not said yes (it stands alone)
  t = countdownTarget({ now: now('2026-12-10'), day: '2026-12-10', sales: [], paymentLive: true, xmas: { from: '2026-12-04', to: '2026-12-24' }, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season');
  const card = readFileSync('src/client/season-card.ts', 'utf8');
  assert.match(card, /dialog\.ev-card\[data-ev="sale"\]/, 'a running sale opens the sale\'s card');
  assert.match(card, /fillSale\(card, sale\)/);
  const site = readFileSync('src/views/site.ts', 'utf8');
  assert.match(site, /dialog class="ev-card ev-sale"/);
});

const BANNED = /réduction|remise|promo|soldes|−\s?20\s?%|-\s?20\s?%|au lieu de|prix barré|discount|reduced|was €|instead of|descuento|rebaja|en lugar de|rabatt|reduziert|statt|sconto|ridotto|invece di|خصم|تخفيض|بدلا من/i;

test('C6.6: a built shop during the Christmas price: 2,40 € everywhere, alone, in six languages; 3,75 € before', (t) => {
  // its own folder in the git-ignored .real-test (on D: here), never the OS temp folder (C: on this PC); removed when the
  // test ends, even when an assertion fails, and cleared first in case an interrupted run left it
  const tmp = '.real-test/xmasprice', clean = () => rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  clean(); mkdirSync(tmp, { recursive: true }); t.after(clean);
  const real = join(tmp, 'real'); cpSync('tests/fixtures/real', real, { recursive: true });
  const cat = JSON.parse(readFileSync(join(real, 'catalogue.json'), 'utf8'));
  cat.settings = { ...cat.settings, xmasPrice: X }; cat.xmasSkip = [];
  writeFileSync(join(real, 'catalogue.json'), JSON.stringify(cat));
  const build = (today: string, out: string) => execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none', '--samples=off', `--today=${today}`], { stdio: 'pipe' });
  const during = join(tmp, 'during'), before = join(tmp, 'before');
  build('2026-12-10', during); build('2026-12-03', before);
  const alpha = (root: string, l: string) => {
    const dir = join(root, l); const seg = readdirSync(dir).find(d => ['tissu', 'fabric', 'tela', 'stoff', 'tessuto', 'qumash', 'tissus'].includes(d) && readdirSync(join(dir, d)).some(x => x.startsWith('alpha')));
    const slug = readdirSync(join(dir, seg!)).find(x => x.startsWith('alpha'))!;
    return readFileSync(join(dir, seg!, slug, 'index.html'), 'utf8');
  };
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const h = alpha(during, l);
    assert.match(h, /data-eur="240"/, `${l}: 2,40 €`); assert.doesNotMatch(h, /data-eur="375"/, `${l}: never the normal price beside it`);
    assert.doesNotMatch(h, /class="was"|<s>|badge-offer|omnibus/, `${l}: no crossed-out price`);
    const buy = /<div class="buy[\s\S]*?<\/form>/.exec(h)?.[0] || h;
    assert.doesNotMatch(buy.replace(/<script[\s\S]*?<\/script>/g, ''), BANNED, `${l}: no reduction word by the price`);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]).join('');
    assert.match(ld, /"price":"2\.40"/, `${l}: structured data`); assert.doesNotMatch(ld, /priceValidUntil/, `${l}: no end date for this price (CHRISTMAS_PRICE.md §2.3)`);
    assert.doesNotMatch(ld, /"price":"3\.75"/);
    assert.match(alpha(before, l), /data-eur="375"/, `${l}: before, the normal price`);
    // the page's own product data carries the normal price, so its script prices it at 2,40 €, never 20 % twice (1,54 €)
    const pub = /"normalMinor":375/.exec(h.replace(/&quot;/g, '"'));
    assert.ok(pub, `${l}: the page's product data keeps the normal price`);
  }
  const cata = readFileSync(join(during, 'data', 'catalog.json'), 'utf8');
  assert.match(cata, /"priceMinor":240/); assert.match(cata, /"normalMinor":375/);
});

test('C6.7: the admin Prices and sales panel sets the Christmas price, shows each fabric\'s, says why one keeps its normal price, asks for a missing cost', async () => {
  const { pricingPanel, xmasFromForm } = await import('../src/client/admin-pricing.ts');
  const base = { today: '2026-12-04', markupPct: 25, salePct: 20, paymentLive: false, periods: [], sales: [] };
  const fab = (id: string, costMinor: number | null, xmasSkip?: boolean) => ({ id, ref: id.toUpperCase(), name: id, entered: 300, normal: 375, sale: 300, costMinor, firstSaleDay: null, realDays: 0, xmas: xmasSkip ? 375 : 240, ...(xmasSkip ? { xmasSkip } : {}) });
  const h = pricingPanel({ ...base, xmasPrice: X, products: [fab('a', 250, true), fab('b', 200), fab('c', null, true)] }, true);
  assert.match(h, /name="xmasPct"[^>]*value="20"/); assert.match(h, /name="xmasFrom" value="2026-12-04"/); assert.match(h, /name="xmasTo" value="2026-12-24"/);
  assert.match(h, /name="xmasOn" checked/);
  assert.match(h, /€2\.40/); assert.match(h, /Keeps its normal price: its cost \(€2\.50/); assert.match(h, /L442-5/);
  assert.match(h, /Keeps its normal price: enter on the fabric what one metre cost you/, 'no cost: the normal price (CHRISTMAS_PRICE.md §2.1)');
  assert.match(h, /Keeps its normal price until you confirm its cost \(€2\.00 per metre\)/, 'a cost not confirmed: the normal price');
  // since the January stage (4 Dec 2026) one « Confirmé par la facture » tick per fabric serves every sale and the Christmas price
  assert.match(h, /form="cost-form" name="costChecked" value="b"/, 'one tick per fabric confirms its cost');
  const hc = pricingPanel({ ...base, xmasPrice: X, costChecked: { b: { day: '2026-12-05', costMinor: 200 } }, products: [fab('b', 200)] }, true);
  assert.match(hc, /value="b" checked/); assert.match(hc, /Cost confirmed: sells at the Christmas price/);
  assert.doesNotMatch(pricingPanel({ ...base, xmasPrice: null, products: [] }, true), /name="xmasOn" checked/);
  const fd = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null }) as unknown as FormData;
  assert.deepEqual(xmasFromForm(fd({ xmasOn: 'on', xmasPct: '20', xmasFrom: '2026-12-04', xmasTo: '2026-12-24' })), X);
  const fdc = (o: Record<string, string>, ids: string[]) => ({ get: (k: string) => o[k] ?? null, getAll: (k: string) => k === 'xmasChecked' ? ids : [] }) as unknown as FormData;
  assert.deepEqual(xmasFromForm(fdc({ xmasOn: 'on', xmasPct: '20', xmasFrom: '2026-12-04', xmasTo: '2026-12-24' }, ['b']), { ...X, checked: { b: '2026-12-01' } })?.checked, { b: '2026-12-01' }, 'the first confirmation day is kept');
  assert.equal(xmasFromForm(fd({ xmasPct: '20' })), null, 'unticked: none');
  assert.throws(() => xmasFromForm(fd({ xmasOn: 'on', xmasPct: '70', xmasFrom: '2026-12-04', xmasTo: '2026-12-24' })), /1 to 50/);
});

test('C6.8: the server prices an order, its bill and invoice line at the Christmas price by its own day; the normal price after', async () => {
  const { priceParcel } = await import('../src/worker/delivery.ts');
  const { DEFAULT_DELIVERY } = await import('../src/core/shipping.ts');
  const p = { id: 'fraises-at-000001', material: 'privmat', priceMinor: 375, collections: [], core: false, unit: 'm', widthCm: 110, gsm: 110, real: true, name: { fr: 'Fraises' }, variants: [{ id: 'v1', colour: 'Rouge' }] };
  const at = (day: string, prod: object = p) => priceParcel([{ p: prod as never, v: p.variants[0], qty: 200 }], 'colissimo', { country: 'FR', postcode: '75001' }, day, off(), DEFAULT_DELIVERY.settings, DEFAULT_DELIVERY.prices).lines[0];
  assert.equal(at('2026-12-10').unitPriceMinor, 240); assert.equal(at('2026-12-10').totalMinor, 480);
  assert.equal(at('2026-12-10').onSale, false, 'not a sale: no crossed-out price on the bill');
  assert.equal(at('2026-12-24').unitPriceMinor, 240);
  assert.equal(at('2026-12-25').unitPriceMinor, 375);
  // a product read from a catalogue built during the Christmas price
  assert.equal(at('2026-12-25', { ...p, priceMinor: 240, normalMinor: 375, priceUntil: '2026-12-24' }).unitPriceMinor, 375);
  assert.equal(at('2026-12-10', { ...p, priceMinor: 240, normalMinor: 375, priceUntil: '2026-12-24' }).unitPriceMinor, 240);
  const src = readFileSync('src/worker/delivery.ts', 'utf8');
  assert.match(src, /salesAsOffers\(runningSales\(s\.sales, day\)\), \.\.\.await xmasOffers\(env, s\)/, 'orders use the server\'s Christmas price');
  assert.match(readFileSync('src/worker/chat.ts', 'utf8'), /await xmasOffers\(env, shopNow\)/, 'the advisor quotes it');
});
