// The honest fixes from the final viewer buying test (28 Dec 2026: three visitors on the live shop, an iPhone 14 Pro in
// French, a desktop in French and a Pixel 7 in Arabic; 7.7 / 10). One test per fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ensureBuilt } from './dist.ts';
import { boltBox, boltView } from '../src/client/bolt3d.ts';
import { ZONES } from '../src/client/keep-clear.ts';
import { parcelBar, serviceDays, serviceLine, ticketDelivery, type DeliveryWords } from '../src/core/atelier-delivery.ts';
import * as A from '../src/core/atelier.ts';
import { DEFAULT_DELIVERY } from '../src/core/shipping.ts';
import { MARKETS } from '../src/config/markets.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'] as const;
const dict = async (l: string) => (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
/** every built real fabric page of a language */
const fabricPages = (l: string) => {
  const out: { f: string; h: string }[] = [];
  for (const d of readdirSync(`dist/${l}`).filter(d => !d.includes('.'))) {
    const dir = `dist/${l}/${d}`;
    for (const s of readdirSync(dir).filter(s => !s.includes('.'))) {
      const f = `${dir}/${s}/index.html`;
      if (existsSync(f)) { const h = src(f); if (h.includes('data-buy data-real')) out.push({ f, h }); }
    }
  }
  return out;
};

test('fix 1: in the gallery\'s tall frame the roll stands in the middle, whole across, seen from the same place', () => {
  for (const asp of [.8, .75, .5]) {
    const b = boltBox(boltView(asp, { centre: true }));
    assert.ok(Math.abs((b.y0 + b.y1) / 2) < .01, `${asp}: centred top to bottom (${b.y0.toFixed(2)} to ${b.y1.toFixed(2)})`);
    assert.ok(Math.abs((b.x0 + b.x1) / 2) < .01, `${asp}: centred side to side`);
    const before = boltBox(boltView(asp));
    assert.ok(b.x1 - b.x0 >= before.x1 - before.x0 - 1e-9, `${asp}: never drawn smaller than before`);
    if (before.x1 - before.x0 <= 2) assert.ok(b.x0 >= -1 && b.x1 <= 1, `${asp}: a roll that fitted across still fits, sway included`);
  }
  // before the fix the roll's top was at 0.38 and its bottom at -0.67: an empty band of 31 % of the frame above it
  const old = boltBox(boltView(.8));
  assert.ok(old.y1 < .4 && old.y0 < -.6, 'the old framing, measured');
  // wide frames (the home panel, the close view on a computer) and frames without the flag are drawn as before
  assert.deepEqual(boltView(1.25, { centre: true }), boltView(1.25));
  assert.deepEqual(boltView(.8, { centre: false }), boltView(.8));
  assert.match(src('src/client/gallery.ts'), /bolt3d\(cv, \{[^}]*centre: true \}\)/, 'the product gallery asks for it');
  assert.doesNotMatch(src('src/client/model-panel.ts'), /centre: true/, 'the home panel keeps its own framing');
  // the owner's one 4:5 frame for every picture (12 Dec 2026) stays
  assert.match(src('src/styles/site.css'), /\.rg-stage\{[^}]*aspect-ratio:4\/5/);
});

test('fix 2: the hero promises only what is true, and a wide screen gets the way to the fabrics beside the words', async () => {
  for (const l of LANGS) {
    const t = await dict(l);
    assert.doesNotMatch(t['hero.text'], /porté|worn|getragen|puesta|indossato|ملبوس/, `${l}: no « every fabric worn » (plain fabrics show their roll only)`);
    const h = src(`dist/${l}/index.html`);
    const copy = /<div class="hero-copy">[\s\S]*?<\/div>/.exec(h)?.[0] || '';
    const go = /<p class="lead at-hero-go"><a class="btn btn-primary" href="([^"]+)" data-hero-go>([^<]+)<\/a><\/p>/.exec(copy);
    assert.ok(go, `${l}: the button in the hero's words`);
    assert.equal(go![2], t['hero.cta'].replace(/’/g, '’'), l);
    assert.ok(existsSync(`dist${go![1]}index.html`), `${l}: ${go![1]} is the fabric list`);
  }
  const css = src('src/styles/site.css');
  assert.match(css, /\.at-hero \.lead\{display:none;/, 'a phone keeps its first screen for the fabric panel (the button goes with the words)');
  assert.match(css, /@media\(min-width:960px\)\{\r?\n\.at-hero\{[^\n]*\n\.at-hero \.hero-copy\{[^\n]*\.at-hero \.lead\{display:block\}/, 'shown beside the words on a wide screen');
});

const WORDS: DeliveryWords = { post: 'Frais de port', total: 'Total', more: 'Encore {len} pour les mêmes frais de port', country: 'Pays', parcel: 'Le colis', upTo: 'Jusqu’à', none: 'Pas de livraison', ladderCap: 'Frais', services: { home: 'À domicile', relay: 'Point relais' }, days: '{a} à {b} jours ouvrés' };
const CONFIRMED: A.ShopDelivery = { ...DEFAULT_DELIVERY, confirmed: true };

test('fix 3: the basket\'s « same postage » hint counts in whole metres, for the fabric in the basket', () => {
  const fabric = { unit: 'm' as const, gsm: 120, widthCm: 145 };
  const lines = [A.parcelLine(fabric, 300, 1500)];
  for (const country of ['FR', 'DE', 'CH']) {
    const html = parcelBar({ lines, subtotalMinor: 1500, country, cfg: CONFIRMED, day: '2026-12-28', lang: 'fr', words: WORDS, extra: fabric, stepCm: 100 });
    const more = /Encore ([\d,\u00a0 ]+)\s*m/.exec(html.replace(/<[^>]+>/g, ''));
    if (more) assert.ok(!/,/.test(more[1]), `${country}: « Encore ${more[1]} m » is a whole number of metres`);
  }
  const pages = src('src/client/pages.ts');
  assert.match(pages, /AD\.parcelBar\(\{ lines: pl, subtotalMinor: priced\.subtotalMinor, country, cfg, day, lang: L, words, \.\.\.more \}\)/);
  assert.match(pages, /stepCm: wholeStep\(lastM\)/);
  assert.match(pages, /const wholeStep = \(p: ProductPublic\) => Math\.max\(100,/, 'never a step under one metre');
});

test('fix 4: the delivery days stand beside the postage before the checkout, from the checkout\'s own figures', () => {
  for (const m of MARKETS.filter(x => x.active)) for (const s of m.methods) assert.deepEqual(serviceDays(m.country, s.id), s.days, `${m.country} ${s.id}`);
  assert.equal(serviceLine(WORDS, 'FR', 'relay'), 'Point relais · 2 à 4 jours ouvrés');
  assert.equal(serviceLine({ services: WORDS.services }, 'FR', 'relay'), 'Point relais', 'no days in the words, none shown');
  const html = ticketDelivery({ lines: [A.parcelLine({ unit: 'm', gsm: 120, widthCm: 145 }, 200, 1000)], subtotalMinor: 1000, country: 'FR', cfg: CONFIRMED, day: '2026-12-28', lang: 'fr', words: WORDS });
  assert.match(html, /<small data-t-days>[^<]* · \d+ à \d+ jours ouvrés<\/small>/, 'the product page ticket');
  assert.match(src('src/client/delivery-shop.ts'), /days: t\('co\.days'\)/);
  assert.match(src('src/client/delivery-quote.ts'), /return serviceDays\(country, o\.service\);/, 'the checkout reads the same figures');
  const pages = src('src/client/pages.ts');
  assert.match(pages, /<small data-cart-days>[^\n]*AD\.serviceLine\(/, 'the basket');
  // under « Commander »: the means of payment only while card payment is live, and the returns
  assert.match(pages, /<p class="note at-pay-line" data-cart-pay>\$\{xf\.pay \? [^\n]*payMeans\(lang\(\)\)[^\n]*<a href="\$\{path\(lang\(\) as 'fr', 'help'\)\}#returns">\$\{esc\(t\('pdp\.returns'\)\)\}<\/a><\/p>/);
});

test('fix 5: Arabic speaks to the visitor as a woman everywhere, the reviews included', async () => {
  const ar = await dict('ar');
  for (const k of ['rv.none', 'rv.write', 'rv.textPh', 'rv.send', 'rv.invited', 'rv.howRefusal', 'su.why', 'pdp.bolt3d', 'hero.see', 'hero.hint', 'ev.cta', 'c.photo', 'search.label'])
    assert.doesNotMatch(ar[k], /خِطتَ|(^|[\s«])(أخبر|أخبرنا|اكتب|أرسل|ابحث|شاهد|المس|اسحب|اطلب|راسلنا|تابع|اعثر|أعد|انتقل)(?=[\s.،؟!»]|$)/u, `ar ${k}: ${ar[k]}`);
  assert.match(ar['rv.write'], /اكتبي/); assert.match(ar['rv.none'], /خِطتِ/);
  const journal = src('src/journal/i18n.ts');
  assert.doesNotMatch(journal, /'(اقرأ|شاهد) /u, 'the Blog\'s links too');
});

test('fix 6: each language\'s own colon on the product ticket and the home page', () => {
  for (const l of LANGS) {
    const pages = fabricPages(l);
    assert.ok(pages.length >= 1, `${l}: real fabric pages built`);
    for (const { f, h } of pages) {
      const tk = /<div class="at-ticket" id="pdp-ticket"><p class="total"><span>([^<]*)<span data-ticket-len>/.exec(h);
      if (!tk) continue;
      assert.equal(tk[1].endsWith(' : '), l === 'fr', `${f}: « ${tk[1]} »`);
      assert.ok(tk[1].endsWith(':') || tk[1].endsWith(': '), f);
    }
    const home = src(`dist/${l}/index.html`), c = /<p class="at-countries"><strong>([^<]*)<\/strong>/.exec(home);
    if (c) assert.equal(c[1].endsWith(' :'), l === 'fr', `${l} home: « ${c[1]} »`);
  }
});

test('fix 7: « Idée couture » in About only for a fabric that has sewing ideas; the others say it is sold unstitched', async () => {
  for (const l of LANGS) {
    const t = await dict(l);
    assert.ok(t['pdp.unstitched']?.length > 8 && t['pdp.idea.note'].endsWith(t['pdp.unstitched']), `${l}: the plain line is the idea note's second sentence`);
    let idea = 0, plain = 0;
    for (const { f, h } of fabricPages(l)) {
      const about = /<section class="about">[\s\S]*?<\/section>/.exec(h)?.[0] || '';
      const note = /<p data-sold-note>([^<]*)<\/p>/.exec(about)?.[1];
      assert.ok(note, `${f}: the line is there`);
      const has = /data-kind="idea-/.test(h);
      const want = (has ? t['pdp.idea.note'] : t['pdp.unstitched']).replace(/&/g, '&amp;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
      assert.equal(note, want, f);
      if (has) idea++; else plain++;
    }
    assert.ok(idea > 0, `${l}: fabrics with ideas checked`);
    if (plain === 0) console.log(`# ${l}: every built fabric has ideas`);
  }
});

test('fix 8: the close view\'s add button stays on one line at phone width', () => {
  const cv = src('src/client/cloth-view.ts');
  assert.match(cv, /\.cv-buy \.btn\{flex:1;min-width:0;min-height:44px;white-space:nowrap\}/);
  assert.match(cv, /@media\(max-width:419px\)\{\.cv-buy \.btn\{padding-inline:10px;font-size:\.9375rem\}\.cv-buy \.btn \.ic\{display:none\}\}/);
});

test('fix 9: the advisor\'s button steps aside from the basket\'s delivery row, parcel bar and length buttons', () => {
  const zones = ZONES.split(',').map(s => s.trim());
  for (const z of ['.at-ship', '.at-parcel', '.at-qty']) assert.ok(zones.includes(z), z);
});

test('fix 10: an order number never breaks across two lines', () => {
  const pages = src('src/client/pages.ts');
  assert.match(pages, /const withNumber = \(s: string, n: string\) => esc\(s\)\.split\(NUM\)\.join\(`<bdi style="white-space:nowrap">\$\{esc\(n\)\}<\/bdi>`\);/);
  for (const k of ['co.reqTitle', 'co.reqText', 'pay.doneTitle', 'done.title']) assert.match(pages, new RegExp(`withNumber\\(t\\('${k.replace('.', '\\.')}', \\{ n: NUM`), k);
  assert.doesNotMatch(pages, /esc\(t\('(co\.reqTitle|pay\.doneTitle|done\.title)', \{ n:/);
});
