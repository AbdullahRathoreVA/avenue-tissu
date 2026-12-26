// Fix round 2 (4 Dec 2026): the problems re-test 1 found on the live site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/shipping.ts';

// The rows live in D1 on 4 Dec 2026: La Poste's public 2026 and 2027 rows plus the shop's Expéditions Pro grid.
const LIVE = [...S.SEED_PRICES, ...S.EXPEDITIONS_PRO_PRICES];
const proSet: S.DeliverySettings = { ...S.DEFAULT_SETTINGS, free: { ...S.DEFAULT_SETTINGS.free, on: false }, packaging: S.PRO_PACKAGING };

test('R2-1: a newer grid replaces the older grid of its service and zone as a whole (no 2026 public 750 g band inside the Pro grid)', () => {
  const on = S.rowsOn(LIVE, '2026-12-04').filter(r => r.service === 'relay' && r.zone === 'FR').sort((a, b) => a.maxGrams - b.maxGrams);
  assert.deepEqual(on.map(r => [r.maxGrams, r.priceMinor]), [[250, 577], [500, 599], [1000, 634], [2000, 737], [3000, 865], [5000, 1314]]);
  // older rows heavier than the newest grid's heaviest band still price heavy parcels
  const home = S.rowsOn(LIVE, '2026-12-04').filter(r => r.service === 'home' && r.zone === 'FR').map(r => r.maxGrams);
  assert.ok(home.includes(10000) && !home.includes(750));
  assert.equal(S.priceRow(LIVE, 'relay', 'FR', 660, '2026-12-04')?.priceMinor, 634, '3 m of Peach (600 g + 60 g bag): the 1 kg band');
});

test('R2-1: postage never goes down when the length goes up (every zone, service and day the live rows cover)', () => {
  const days = ['2026-12-04', '2026-12-31', '2027-01-01', '2027-06-01'];
  for (const day of days) for (const [country, postcode] of [['FR', '75011'], ['BE', '1000'], ['DE', '10115'], ['IT', '00100'], ['NL', '1011']]) {
    const last: Record<string, number> = {};
    for (let cm = 100; cm <= 3000; cm += 50) {
      const lines: S.BasketLine[] = [{ unit: 'm', qty: cm, weightGm: 200, totalMinor: cm * 375 / 100 }];
      const d = S.basketDelivery(lines, { country, postcode }, day, { settings: proSet, prices: LIVE });
      for (const o of d.options) {
        if (last[o.service] !== undefined) assert.ok(o.priceMinor >= last[o.service], `${day} ${country} ${o.service}: ${cm} cm costs ${o.priceMinor}, less than ${last[o.service]}`);
        last[o.service] = o.priceMinor;
      }
    }
  }
});

import { readFileSync } from 'node:fs';
import { topUp } from '../src/core/cut.ts';
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const dict = async (l: string) => (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;

test('R2-3: the Studio\'s « Mon métrage » never adds on top of the basket without a word', async () => {
  assert.deepEqual(topUp(0, 400), { mode: 'add', total: 400 });
  assert.deepEqual(topUp(100, 400), { mode: 'set', total: 400 }, '1 m in the basket, the garment takes 4 m: 4 m in all, not 5');
  assert.deepEqual(topUp(400, 400), { mode: 'more', total: 800 }, 'as much already: the button says « encore »');
  assert.deepEqual(topUp(600, 400), { mode: 'more', total: 1000 });
  const s = src('src/client/studio.ts');
  assert.match(s, /topUp\(/, 'the Studio asks topUp');
  assert.match(s, /data-s3-have/, 'it says what is already in the basket before the tap');
  assert.match(s, /st\.total/, 'and the total after it');
  assert.match(s, /cart\.set\(/, 'it can bring a colourway to the garment\'s length');
  for (const l of LANGS) { const d = await dict(l); for (const k of ['st.have', 'st.set', 'st.more', 'st.total']) assert.ok(d[k]?.includes('{len}'), `${l} ${k}`); }
});

import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { lengthIn, cardCm } from '../src/core/concierge.ts';
import { tidyEnd, check, cardLength } from '../src/worker/chat.ts';
import { meterFormat } from '../src/core/money.ts';
import type { ProductPublic } from '../src/core/types.ts';

const peach = { id: 'at-x', real: true, type: 'peach', material: 'privmat', compositionConfirmed: false, unit: 'm', widthCm: 110, minCm: 100, uses: ['dress', 'skirt', 'top', 'trousers'], priceMinor: 375, name: { fr: 'Roses' }, variants: [] } as unknown as ProductPublic;

test('R2-5: the advisor\'s cards add the length the visitor named; no size is assumed', () => {
  assert.equal(lengthIn('[TEST] Combien coûte la livraison à Lille pour 3 mètres ?'), 300);
  assert.equal(lengthIn('Versand nach Berlin für 4 Meter'), 400);
  assert.equal(lengthIn('ho bisogno di 2 metri'), 200);
  assert.equal(lengthIn('I need 1m50 please'), 150);
  assert.equal(lengthIn('أريد 3 م'), 300);
  assert.equal(lengthIn('أحتاج مترين من هذا القماش'), 200);
  for (const q of ['une robe en taille 42', 'largeur 110 cm', 'surface 5 m²', 'en 2 mois', 'taille M', 'il me faut 5 min']) assert.equal(lengthIn(q), null, q);
  assert.equal(cardLength(peach, '[TEST] Combien coûte la livraison à Lille pour 3 mètres ?', 'La livraison coûte 8,59 €.'), 300);
  assert.equal(cardLength(peach, 'Versand nach Berlin für 4 Meter', ''), 400);
  assert.equal(cardCm(peach, 'livraison pour 3 mètres'), 300, 'the browser\'s rules answer too');
  const s = src('src/worker/chat.ts');
  assert.match(s, /when they did not give a size, never assume one/);
  assert.doesNotMatch(s, /size M when they did not give one/);
  assert.doesNotMatch(s, /say you counted size M/);
});

test('R2-4: an answer never ends on a hanging « Le prix est », and colourways are listed whole', () => {
  assert.equal(tidyEnd('Pour une robe portefeuille en 46 (XL), prévoyez 5 m. Le prix est'), 'Pour une robe portefeuille en 46 (XL), prévoyez 5 m.');
  assert.equal(tidyEnd('Für ein Kleid in L brauchen Sie 4 m. Der Preis beträgt'), 'Für ein Kleid in L brauchen Sie 4 m.');
  assert.equal(tidyEnd('Les coloris sont :'), '');
  for (const ok of ['Prévoyez 5 m.', 'Bonne couture !', 'Quelle est votre taille ?', 'Wunderbar 😊', 'Il vous faut 3 m de Pois']) assert.equal(tidyEnd(ok), ok);
  const p = { ...peach, variants: [{ id: 'at-x-01', colour: 'a', colourName: { fr: 'gris et vert' } }, { id: 'at-x-02', colour: 'b', colourName: { fr: 'violet et vert' } }] } as unknown as ProductPublic;
  const r = check('Pour une robe en XL, prévoyez 5 m. Le prix est [[at-x]]', [p], 'fr');
  assert.ok(r.ok && r.text === 'Pour une robe en XL, prévoyez 5 m.' && r.ids[0] === 'at-x', JSON.stringify(r));
});

// one test build of the site from the omega fixtures
const OUT = '.real-test/fix2';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pdps = walk(OUT).filter(f => /[\\/](fr|en|es|de|it|ar)[\\/](tissu|fabric|tejido|stoff|tessuto|qamash|[^\\/]+)[\\/][^\\/]+[\\/]index\.html$/.test(f) && readFileSync(f, 'utf8').includes('class="buy-form" data-buy data-real'));

test('R2-2: on a real fabric\'s page the add button comes right under the length, before the delivery ticket; no « En stock »', async () => {
  assert.ok(pdps.length >= 6, `real product pages built: ${pdps.length}`);
  const ins = new Set<string>();
  for (const l of LANGS) ins.add((await dict(l))['pdp.stock.in']);
  for (const f of pdps) {
    const h = readFileSync(f, 'utf8'), form = h.slice(h.indexOf('data-buy data-real'), h.indexOf('</form>', h.indexOf('data-buy data-real')));
    const qty = form.indexOf('class="qty"'), add = form.indexOf('data-add>'), ticket = form.indexOf('class="at-ticket"');
    assert.ok(qty > 0 && add > qty && ticket > add, `${f}: length, then the add button, then the delivery ticket`);
    const stock = /<p class="stock" data-stock( hidden)?>([^<]*)<\/p>/.exec(form);
    assert.ok(stock, f);
    assert.ok(!ins.has(stock![2]), `${f}: no « ${stock![2]} » for a fabric whose rolls are not counted`);
    if (/[\\/]ar[\\/]/.test(f)) assert.match(form, /<span class="suffix">م<\/span>/, `${f}: the Arabic metre sign`);
  }
});

test('R2-6: no green on the public site; R2-9: the sale card\'s captions wrap instead of being cut', () => {
  const css = src('src/styles/site.css');
  assert.doesNotMatch(css, /#2E5E3E|#E3F0E7|#BFD6C5/i, 'the success tokens use the theme');
  const root = /:root\{[^}]*\}/.exec(css)![0];
  assert.match(root, /--at-success:#692B2A/);
  const cap = /\.evc-prints span\{[^}]*\}/.exec(css)![0];
  assert.doesNotMatch(cap, /nowrap|ellipsis/);
  assert.match(cap, /line-clamp:2/);
});

test('R2-7: the Blog names the 3D Studio (Mon métrage), never « le calculateur de la boutique », in six languages, and links to it', () => {
  const rx = /calculateur|calculator|calculadora|Rechner|calcolatore|حاسبة/i;
  const pages = walk(OUT).filter(f => /[\\/](fr|en|es|de|it|ar)[\\/]blog[\\/].+index\.html$/.test(f));
  assert.ok(pages.length >= 30, `blog pages: ${pages.length}`);
  for (const f of pages) {
    const text = readFileSync(f, 'utf8').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(text, rx, f);
  }
  assert.ok(pages.filter(f => /[\\/]fr[\\/]/.test(f)).some(f => /<a [^>]*href="\/fr\/studio-3d\/\?g=dress"[^>]*>Studio 3D \(Mon métrage\)<\/a>/.test(readFileSync(f, 'utf8'))), 'the words link to the Studio');
});

test('R2-8: Arabic writes « 2 م », never « متران » or « متر » after a verb or a preposition', () => {
  const sp = (x: string) => x.replace(/\s/g, ' ');
  assert.equal(sp(meterFormat('ar-u-nu-latn').format(2)), '2 م');
  assert.equal(sp(meterFormat('fr').format(2)), '2 m');
  const ar = walk(OUT).filter(f => /[\\/]ar[\\/]/.test(f) && f.endsWith('.html'));
  for (const f of ar) {
    const h = readFileSync(f, 'utf8');
    assert.doesNotMatch(h, /متران|بـمتر|إلى متر\b|أضيفي متر/, f);
  }
});
