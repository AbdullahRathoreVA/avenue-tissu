// Fix round 1 after the end test of 4 Dec 2026 (docs OMEGA_END_TEST.md, problems 1 to 12), written before the fixes.
// 4 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ProductPublic } from '../src/core/types.ts';
import { sizeIn, policyTopic } from '../src/core/concierge.ts';

const own = (n: number, fr: string, en: string, it: string, o: Partial<ProductPublic> = {}) => ({
  id: `at-00000${n}`, ref: `AT-00000${n}`, real: true, status: 'published', name: { fr, en, es: en, de: en, it, ar: en }, material: 'privmat', type: 'peach',
  pattern: 'dots', motif: fr.toLowerCase(), composition: [], compositionConfirmed: false, widthCm: 110, gsm: 0, minCm: 100, incCm: 100, unit: 'm', priceMinor: 375,
  uses: ['dress', 'top', 'skirt'], seasons: [], editorial: {}, reviewed: ['fr'],
  variants: [
    { id: `at-00000${n}-01`, sku: `AT-00000${n}-01`, colour: 'Marine', colourName: { fr: 'Marine', en: 'Navy', it: 'Blu notte' }, hex: '#1F2A44', stock: 'in', maxCm: 3000, totalCm: 3000 },
    { id: `at-00000${n}-02`, sku: `AT-00000${n}-02`, colour: 'Rouge', colourName: { fr: 'Rouge', en: 'Red', it: 'Rosso' }, hex: '#B22222', stock: 'in', maxCm: 3000, totalCm: 3000 },
  ], ...o,
}) as unknown as ProductPublic;
const products = [own(1, 'Fraises', 'Strawberries', 'Fragole', { pattern: 'fruit' }), own(2, 'Ondes', 'Waves', 'Onde', { pattern: 'abstract' }), own(3, 'Pois', 'Dots', 'Pois')];
const paths = Object.fromEntries(products.flatMap(p => [['fr', 'fraises'], ['it', 'fragole']].map(([l, s]) => [`${l}:${p.id}`, p.id === 'at-000001' ? s : p.id === 'at-000002' ? (l === 'fr' ? 'ondes' : 'onde') : 'pois'])));
const delivery = JSON.parse(readFileSync('tests/fixtures/delivery-live-2026-12-04.json', 'utf8'));

// ---------- 1. the advisor knows the fabric page it was opened from ----------
test('1: the page path and ?v= name the fabric and colour the visitor is looking at, first in the prompt', async () => {
  const { pageFabric, system } = await import('../src/worker/chat.ts');
  const here = pageFabric('/it/tessuto/pois/?v=at-000003-02', products, paths)!;
  assert.equal(here.p.id, 'at-000003');
  assert.equal(here.v?.id, 'at-000003-02');
  assert.equal(pageFabric('/fr/tissu/fraises/', products, paths)?.p.id, 'at-000001');
  assert.equal(pageFabric('/fr/studio-3d/?f=at-000002-01', products, paths)?.p.id, 'at-000002', 'the Studio names its fabric with ?f=');
  assert.equal(pageFabric('/fr/', products, paths), null);
  assert.equal(pageFabric('/fr/tissu/inconnu/', products, paths), null);
  const s = system(products, [], 'it', 'IT', '2026-12-04', false, { season: 'auto', flags: {} } as never, { here });
  const at = s.indexOf('looking at');
  assert.ok(at > 0 && at < s.indexOf('Catalogue ('), 'the fabric on screen comes before the catalogue');
  assert.match(s, /The customer is looking at this fabric's page now: at-000003 \| OUR OWN FABRIC \| Pois/);
  assert.match(s, /colour shown: Rosso/);
  assert.match(s, /colourways: 2 \(name each one whole, exactly as written between the quotes\): "Blu notte" \(#1F2A44\); "Rosso" \(#B22222\)/, 'fix round 2: each colourway whole, quoted and counted');
  assert.match(s, /never ask for an item number/i);
  const lines = s.split('\n').filter(x => /^at-\d+ \| /.test(x));
  assert.equal(lines[0].split(' | ')[0], 'at-000003', 'its catalogue line leads');
});

// ---------- 2. whole metres, the Studio's own figures ----------
test('2: the advisor gives the Studio\'s whole-metre figures for each garment and size, French 42 is L', async () => {
  const { system, check, cardLength } = await import('../src/worker/chat.ts');
  const { wholeMetres } = await import('../src/core/cut.ts');
  const { orderCm } = await import('../src/core/atelier.ts');
  const s = system(products, [], 'fr', 'FR', '2026-12-04');
  const want = (g: 'dress' | 'skirt', z: 'S' | 'M' | 'L') => wholeMetres(orderCm(products[0], g, z)) / 100;
  assert.match(s, new RegExp(`dress: S ${want('dress', 'S')} m, M ${want('dress', 'M')} m, L ${want('dress', 'L')} m`));
  assert.match(s, new RegExp(`skirt: S ${want('skirt', 'S')} m, M ${want('skirt', 'M')} m`));
  const table = s.slice(s.indexOf('by garment and size'), s.indexOf('Give the one figure'));
  assert.ok(table.length > 40 && !/\d[.,]\d+ m\b/.test(table), 'whole metres only in the table');
  assert.match(s, /42 and 44 are L/);
  assert.equal(sizeIn('une jupe en taille 42'), 'L');
  assert.equal(sizeIn('robe taille 38'), 'M');
  assert.equal(sizeIn('size 36'), 'S');
  assert.equal(sizeIn('taille 46'), 'XL');
  // an answer with a decimal length is refused (the next model, or the rules, answer)
  assert.equal(check('Pour une robe, comptez environ 3,6 m de tissu.', products, 'fr').ok, false);
  assert.equal(check('Il faut 1.5 m pour une jupe.', products, 'fr').ok, false);
  assert.ok(check('Nos tissus font 1,10 m de large ; pour une robe, comptez 4 m, soit 15,00 €.', products, 'fr').ok, 'the width and a whole-metre total pass');
  // every card adds the length of the garment the conversation is about
  assert.equal(cardLength(products[1], 'Combien pour une jupe taille 42 ?', ''), wholeMetres(orderCm(products[1], 'skirt', 'L')));
  assert.equal(cardLength(products[1], 'Quel tissu ?', 'Pour une robe, je vous conseille Ondes.'), wholeMetres(orderCm(products[1], 'dress', 'M')), 'a garment named in the answer');
  assert.equal(cardLength(products[1], 'Quels coloris ?', 'Il existe en Marine et Rouge.'), 100);
  const g = system(products, [], 'fr', 'FR', '2026-12-04', false, undefined, { project: { garment: 'skirt', size: 'L', given: true } });
  assert.match(g, new RegExp(`The customer's project: skirt, size L: order ${want('skirt', 'L')} m`));
});

// ---------- 3. delivery and returns, from the shop's own table and help page ----------
test('3: delivery answers come from the delivery table the product page uses; returns from the help page', async () => {
  const { deliveryFacts, system, check } = await import('../src/worker/chat.ts');
  const d = deliveryFacts(delivery, products, 'fr', '2026-12-04');
  const be = d.text.split('\n').find(x => /^- Belgium/.test(x))!;
  assert.match(be, /« À domicile contre signature »/);
  assert.doesNotMatch(be, /Point relais|pick-up/i, 'Belgium has no pick-up point in the table');
  assert.match(be, /1 to 2 m: 14,99 €, 3 to 4 m: 19,39 €/);
  assert.match(be, /3–6 working days/);
  const fr = d.text.split('\n').find(x => /^- France/.test(x))!;
  assert.match(fr, /« Point relais »/);
  assert.match(d.text, /Free delivery/);
  assert.ok(d.minors.includes(1499));
  const s = system(products, [], 'fr', 'BE', '2026-12-04', false, undefined, { delivery: d.text, returns: 'Coupé à votre longueur : en principe exclu du droit de rétractation de 14 jours.' });
  assert.match(s, /1 to 2 m: 14,99 €/);
  assert.match(s, /exclu du droit de rétractation de 14 jours/);
  assert.doesNotMatch(s, /checked by a lawyer/);
  // a delivery price from the table passes the price check; one that is not in it is refused
  assert.ok(check('Pour la Belgique : à domicile contre signature, 14,99 € pour 1 m.', products, 'fr', d.minors).ok);
  assert.equal(check('Pour la Belgique : 12,34 €.', products, 'fr', d.minors).ok, false);
  // a delivery or returns question gets no fabric cards
  assert.equal(policyTopic('Vous livrez en Belgique ? Combien ça coûte ?'), 'delivery');
  assert.equal(policyTopic('¿Cuánto tarda el envío a Madrid?'), 'delivery');
  assert.equal(policyTopic('Puis-je retourner le tissu ?'), 'returns');
  assert.equal(policyTopic('Quel tissu pour une robe, livré en Belgique ?'), null);
});

test('1-3: the chat panel sends the page with its ?v= and adds the server\'s length on every card', () => {
  const ui = readFileSync('src/client/concierge-ui.ts', 'utf8');
  assert.match(ui, /page: location\.pathname \+ location\.search/);
  assert.match(ui, /x\.cm \|\| cardCm\(p, asked\(q\)\)/);
});

// ---------- 4, 5, 6, 10, 12 on a built shop ----------
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';
const OUT = '.real-test/fix1';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const DICTS: Record<string, Record<string, string>> = { fr, en, es, de, it, ar };
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (f: string) => f.slice(OUT.length).replace(/\\/g, '/');
const shopPages = walk(OUT).filter(f => f.endsWith('index.html') && /^\/(fr|en|es|de|it|ar)\/((tissus?|fabrics?|telas?|stoffe?|tessuti|tessuto)\/|index\.html$)/.test(rel(f)));

test('6: no garment, size or metre estimate outside the 3D Studio (home, fabric lists, product pages)', () => {
  assert.ok(shopPages.length >= 30, `${shopPages.length} pages`);
  for (const f of shopPages) {
    const h = readFileSync(f, 'utf8');
    assert.doesNotMatch(h, /card-sew|data-sewbox|name="sew-g"|data-mp-ticket|at-q-row" data-sewbox/, f);
    const l = /^\/(fr|en|es|de|it|ar)\//.exec(rel(f))![1];
    // "Robe en taille M : 4 m" and the like: a garment followed by the words of the estimate line
    const mid = DICTS[l]['at.forGarment'].split('{size}')[0].split('{garment}')[1].trim();
    for (const g of ['dress', 'skirt', 'blouse']) assert.ok(!h.includes(`${DICTS[l][`at.g.${g}`]} ${mid}`), `${f}: ${g} estimate`);
  }
  assert.ok(!existsSync('src/client/sew.ts'), 'the « Je couds » script is gone');
});

test('12: one name for the fabric picture, « Le tissu », in six languages', () => {
  for (const l of LANGS) {
    assert.equal(DICTS[l]['mp.real'], DICTS[l]['card.photo'], l);
    assert.ok(DICTS[l]['at.legend'].includes(DICTS[l]['card.photo']), `${l} legend`);
    // the panel chip's accessible name still contains its visible words (WCAG 2.5.3)
    assert.ok(DICTS[l]['mp.realLink'].toLowerCase().includes(DICTS[l]['card.photo'].toLowerCase().replace(/^(le|the|la|der|il) /, '')), `${l} realLink`);
  }
  assert.doesNotMatch(readFileSync(join(OUT, 'fr/index.html'), 'utf8'), /<span>Tissu réel<\/span>/);
});

test('4, 5, 10: corner buttons step aside from the panel and the buy block; the bar never covers the buy block; the card stays whole on short screens', () => {
  const kc = readFileSync('src/client/keep-clear.ts', 'utf8');
  for (const z of ['.mp-nav', '.mp-info', '.at-ticket', '.buy-actions', '.buy .qty']) assert.ok(kc.includes(z), z);
  assert.match(readFileSync('src/client/site.ts', 'utf8'), /import\('\.\/keep-clear\.ts'\)\.then\(m => m\.keepClear\(\)\)/);
  const pdp = readFileSync('src/client/pdp.ts', 'utf8');
  assert.match(pdp, /const hide = \(wide\.matches \? formIn : btnIn\) \|\| covers\(\)/);
  const css = readFileSync('src/styles/site.css', 'utf8').replace(/\r\n/g, '\n');
  assert.match(css, /\.ev-timer\.off-zone,\.concierge-launch\.off-zone\{opacity:0!important;visibility:hidden/);
  assert.match(css, /body\.has-buybar \.concierge-launch\{z-index:46\}/);
  assert.match(css, /@media\(max-height:600px\)\{\n  :root\{--facts:28px;--hdr:44px\}/);
  // owner, 4 Dec 2026 ~12:10 PKT (Part C overrides problem 10's small card): a centred dialog over a soft backdrop on phones
  // and desktops alike (by itself only on the home page, once per visit, since Owner's rule of 18 Dec 2026); on short
  // screens (200 % zoom) it stays whole and scrolls inside itself
  assert.match(css, /@media\(max-height:640px\)\{\n  dialog\.ev-card\[open\]\{place-items:start center\}/);
  assert.ok(walk(join(OUT, 'js')).some(f => /keep-clear/.test(f)), 'keep-clear is built');
});
