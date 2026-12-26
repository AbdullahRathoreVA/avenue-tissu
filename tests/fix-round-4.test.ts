// Fix round 4 (4 Dec 2026): the four problems re-test 3 found on the live site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import { answer, cardCm } from '../src/core/concierge.ts';
import { orderCm, SIZES } from '../src/core/atelier.ts';
import { wholeMetres } from '../src/core/cut.ts';
import { makeT } from '../src/core/i18n.ts';
import { inCountry } from '../src/core/countries.ts';
import { frenchTidy, system } from '../src/worker/chat.ts';
import { MARKETS } from '../src/config/markets.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const D: Record<Lang, Record<string, string>> = { fr, en, es, de, it, ar };
const tr = (l: Lang, k: string, v?: Record<string, string | number>) => makeT(D[l] || fr, fr)(k, v);
const src = (p: string) => readFileSync(p, 'utf8');
const own = (n: number, names: Record<Lang, string>) => ({
  id: `at-00000${n}`, ref: `AT-00000${n}`, real: true, status: 'published', name: names, material: 'privmat', type: 'peach', construction: 'woven',
  pattern: 'floral', motif: '', composition: [], compositionConfirmed: false, widthCm: 110, gsm: 0, minCm: 100, incCm: 100, unit: 'm', priceMinor: 375,
  uses: ['dress', 'top', 'skirt'], seasons: [], editorial: {}, reviewed: ['fr'],
  variants: [
    { id: `at-00000${n}-01`, sku: `AT-00000${n}-01`, colour: 'Bleu', colourName: { fr: 'Bleu', en: 'Blue', es: 'Azul', de: 'Blau', it: 'Blu', ar: 'أزرق' }, hex: '#2A4A8A', stock: 'in', maxCm: 3000, totalCm: 3000 },
    { id: `at-00000${n}-02`, sku: `AT-00000${n}-02`, colour: 'Bordeaux', colourName: { fr: 'Bordeaux', en: 'Burgundy', es: 'Burdeos', de: 'Bordeaux', it: 'Bordeaux', ar: 'عنابي' }, hex: '#6A2030', stock: 'in', maxCm: 3000, totalCm: 3000 },
  ],
}) as unknown as ProductPublic;
const products = [
  own(1, { fr: 'Fraises', en: 'Strawberries', es: 'Fresas', de: 'Erdbeeren', it: 'Fragole', ar: 'فراولة' }),
  own(2, { fr: 'Ondes', en: 'Waves', es: 'Ondas', de: 'Wellen', it: 'Onde', ar: 'أمواج' }),
  own(5, { fr: 'Cerises', en: 'Cherries', es: 'Cerezas', de: 'Kirschen', it: 'Ciliegie', ar: 'كرز' }),
  own(9, { fr: 'Pois', en: 'Polka dots', es: 'Lunares', de: 'Punkte', it: 'Pois', ar: 'منقّط' }),
];
const [fraises, , cerises, pois] = products;
const DECIMAL_M = /\d[.,]\d+\s?(?:m\b|م|متر)/u;
const MATERIAL = /Privmat|Privmat|Privmat|Privmat|Privmat|privmat/i;
const S_DRESS = wholeMetres(orderCm(cerises, 'dress', 'S'));

test('R4-1: on a fabric page the rules advisor answers « ce tissu » about that fabric, in whole metres, with no material name', () => {
  const ask = (q: string, l: Lang, page: ProductPublic | null) => answer(q, products, tr, l, undefined, page);
  const cases: [string, Lang, ProductPublic, RegExp][] = [
    // the four questions of re-test 3, as the visitors asked them
    ["[TEST] Je n'ai jamais cousu : quelle quantité pour une robe en taille S avec ce tissu ?", 'fr', cerises, new RegExp(`taille S, comptez ${S_DRESS / 100}\\s?m`)],
    ['[TEST] Ce tissu froisse-t-il beaucoup pour une chemise ?', 'fr', pois, /froissage/],
    ['[TEST] Ce tissu convient-il pour une jupe de petite fille ?', 'fr', fraises, /enfant/],
    ['هل يناسب هذا القماش بلوزة صيفية؟', 'ar', cerises, /كرز/],
    ["Ce tissu convient-il pour une blouse d'été ?", 'fr', cerises, /Cerises/],
    // the same in Arabic and English
    ['لم أخيط من قبل: كم مترًا لفستان بمقاس S من هذا القماش؟', 'ar', cerises, new RegExp(`${S_DRESS / 100} م`)],
    ['هل يتجعد هذا القماش كثيرًا لقميص؟', 'ar', pois, /منقّط/],
    ['هل يناسب هذا القماش تنورة لطفلة صغيرة؟', 'ar', fraises, /فراولة/],
    ['Is this fabric good for a summer blouse?', 'en', cerises, /Cherries/],
    ['Does this fabric crease a lot for a shirt?', 'en', pois, /creas/i],
  ];
  for (const [q, l, page, must] of cases) {
    const a = ask(q, l, page), text = a.text.join(' ');
    assert.equal(a.products[0]?.id, page.id, `${q}: the fabric on screen comes first (${a.intent}: ${text})`);
    assert.ok(a.products.every(x => x.id === page.id), `${q}: no other fabric is suggested`);
    assert.doesNotMatch(text, MATERIAL, `${q}: it never leads with a material name`);
    assert.doesNotMatch(text, DECIMAL_M, `${q}: no part-metre length (${text})`);
    assert.doesNotMatch(text, /je regarderais du côté de|Voici ce qui correspond|I would look at|أنصح بالنظر/);
    assert.match(text, must, `${q}: ${text}`);
    if (a.estimate) assert.equal(a.estimate.cm % 100, 0, `${q}: the card's length is whole metres`);
  }
  // an unconfirmed property is said plainly, with the 1 m trial and a washed test square
  const crease = ask('[TEST] Ce tissu froisse-t-il beaucoup pour une chemise ?', 'fr', pois).text.join(' ');
  assert.match(crease, /pas encore confirm/); assert.match(crease, /1\s?m/); assert.match(crease, /carré/);
  assert.match(crease, /S 3\s?m.*XXL 3\s?m/, 'no size given: the whole metres S to XXL');
  assert.match(crease, /\?/, 'and a question');
  // a child's garment: the women's sizes are a maximum, the card adds the S length
  const kid = ask('[TEST] Ce tissu convient-il pour une jupe de petite fille ?', 'fr', fraises);
  assert.equal(kid.estimate?.cm, wholeMetres(orderCm(fraises, 'skirt', 'S')));
  // the size given is used (S dress = the Studio's figure)
  assert.equal(ask("[TEST] Je n'ai jamais cousu : quelle quantité pour une robe en taille S avec ce tissu ?", 'fr', cerises).estimate?.cm, S_DRESS);
});

test('R4-1b: off a fabric page the advisor names fabrics, never a material, and never a part-metre length', () => {
  const qs: [string, Lang][] = [['Je cherche un tissu pour une robe d’été', 'fr'], ['Quel tissu pour une blouse ?', 'fr'], ['A fabric for a summer dress in size L', 'en'], ['قماش لفستان صيفي', 'ar'], ['Stoff für einen Rock', 'de'], ['tela para una falda', 'es'], ['tessuto per un abito estivo', 'it']];
  for (const [q, l] of qs) {
    const a = answer(q, products, tr, l, undefined, null), text = a.text.join(' ');
    assert.doesNotMatch(text, MATERIAL, `${q}: ${text}`);
    assert.doesNotMatch(text, DECIMAL_M, `${q}: ${text}`);
    if (a.estimate) assert.equal(a.estimate.cm % 100, 0, q);
    assert.ok(a.products.length > 0, `${q}: fabric cards`);
  }
  const sized = answer('A fabric for a summer dress in size L', products, tr, 'en', undefined, null);
  assert.equal(sized.estimate?.cm, wholeMetres(orderCm(products[0], 'dress', 'L')));
  // a broad sweep: every page, garment, size and language, never a decimal length in the text or on a card
  const words: Record<Lang, string[]> = {
    fr: ['Ce tissu pour une robe ?', 'ce tissu pour une jupe en taille 46', 'Ce tissu convient-il pour une blouse légère ?', 'pour une jupe enfant'],
    en: ['Is this fabric ok for a dress?', 'this fabric for a skirt size XL', 'this one for a light blouse', 'a skirt for my daughter'],
    es: ['¿Esta tela sirve para un vestido?', 'este tejido para una falda talla L'], de: ['Ist dieser Stoff gut für ein Kleid?', 'dieser Stoff für einen Rock Größe M'],
    it: ['Questo tessuto va bene per un abito?', 'questo tessuto per una gonna taglia S'], ar: ['هل هذا القماش مناسب لفستان؟', 'هذا القماش لتنورة مقاس L'],
  };
  for (const page of [null, ...products]) for (const l of Object.keys(words) as Lang[]) for (const q of words[l]) {
    const a = answer(q, products, tr, l, undefined, page), text = a.text.join(' ');
    assert.doesNotMatch(text, DECIMAL_M, `${l} ${page?.id}: ${q}: ${text}`);
    assert.doesNotMatch(text, MATERIAL, `${l} ${page?.id}: ${q}: ${text}`);
    for (const x of a.products) { const p = products.find(y => y.id === x.id)!, cm = a.estimate?.productId === p.id ? a.estimate.cm : cardCm(p, q); assert.equal(cm % 100, 0, `${q}: card ${cm}`); }
    if (page && /tissu|fabric|this one|tela|tejido|Stoff|tessuto|القماش/.test(q)) assert.equal(a.products[0]?.id, page.id, `${l} ${page.id}: ${q}`);
  }
});

test('R4-1c: a chat card and the basket take whole metres only for fabric sold by the metre', () => {
  for (const p of products) for (const g of ['dress', 'skirt', 'blouse'] as const) for (const z of SIZES) {
    const cm = cardCm(p, `une ${g === 'dress' ? 'robe' : g === 'skirt' ? 'jupe' : 'blouse'} taille ${z}`);
    assert.equal(cm % 100, 0, `${g} ${z}: ${cm}`);
  }
  assert.equal(cardCm(cerises, 'livraison pour 2,5 mètres'), 300, 'a part-metre length named is rounded up');
  const store = src('src/client/store.ts');
  assert.match(store, /add\(l: CartLine, unit\?: string\)/, 'cart.add knows the unit');
  assert.match(store, /unit === 'm'[^;]*wholeMetres/, 'and refuses a part-metre length for fabric by the metre');
  const ui = src('src/client/concierge-ui.ts');
  assert.match(ui, /cart\.add\(\{[^}]*\}, p\.unit\)/, 'the advisor card passes the unit');
  assert.match(ui, /p\.unit === 'm' \? wholeMetres\(/, 'the advisor card shows whole metres');
});

test('R4-2: every Blog buy box offers the dress, the skirt and the blouse, with the Studio\'s whole metres, and carries the garment into its links', () => {
  const r = src('src/journal/render.ts'), js = src('src/client/journal.ts');
  assert.match(r, /class="j-buy-g"/, 'a garment chooser in each box');
  assert.match(r, /name="jg"/);
  assert.match(r, /data-cms="/, 'each garment carries its lengths by size');
  assert.match(r, /jt\(l, `bk\.\$\{x\}`\)/, 'short garment names');
  assert.match(js, /name === 'jg'/, 'choosing a garment updates the box');
  assert.match(js, /LS\.set\('sew'/, 'and is remembered in the shop\'s « sew » setting');
  assert.match(js, /searchParams\.set\('g'/, 'the box\'s and the article\'s fabric links carry the chosen garment');
  // the gathered skirt has no size: the size field really disappears (live check: display:inline-flex beat [hidden])
  assert.match(src('src/journal/journal.css'), /\.j-buy-size\[hidden\]\{display:none\}/);
  const words = src('src/journal/i18n.ts');
  for (const k of ['bk.dress', 'bk.skirt', 'bk.top', 'buy.what']) assert.match(words, new RegExp(`'${k.replace('.', '\\.')}': w\\(`), k);
});

// R4-3's slim chip still covered article lines and buttons (re-test 4, S4-5): fix round 5 moved the article's countdown into
// the sticky top strip (tests/fix-round-5.test.ts R5-5)
test('R4-3 (superseded by R5-5): on a Blog article the timer no longer floats over the text', () => {
  const s = src('src/client/season-card.ts');
  assert.match(s, /export function stripOnRead\(/);
  assert.match(s, /stripOnRead\(tm\)/, 'the timer uses it');
  assert.match(s, /data-page[^\n]*article/, 'only on articles');
});

test('R4-4: the AI advisor is given each country with its preposition, and French « en Luxembourg » is corrected', () => {
  assert.equal(inCountry('LU', 'fr'), 'au Luxembourg'); assert.equal(inCountry('NL', 'fr'), 'aux Pays-Bas'); assert.equal(inCountry('PT', 'fr'), 'au Portugal');
  assert.equal(inCountry('BE', 'fr'), 'en Belgique'); assert.equal(inCountry('IE', 'fr'), 'en Irlande');
  assert.equal(inCountry('NL', 'en'), 'in the Netherlands'); assert.equal(inCountry('NL', 'de'), 'in die Niederlande');
  assert.equal(inCountry('NL', 'es'), 'a los Países Bajos'); assert.equal(inCountry('NL', 'it'), 'nei Paesi Bassi'); assert.equal(inCountry('NL', 'ar'), 'إلى هولندا');
  for (const m of MARKETS.filter(x => x.active)) for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as Lang[]) assert.ok(inCountry(m.country, l).length > 3, `${m.country} ${l}`);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as Lang[]) {
    const sys = system(products, [], l, 'LU', '2026-12-04');
    assert.ok(sys.includes(inCountry('LU', l)), `${l}: the prompt carries « ${inCountry('LU', l)} »`);
  }
  assert.equal(frenchTidy('En Luxembourg la livraison se fait à domicile. Livraison en Portugal et en Pays-Bas.'), 'Au Luxembourg la livraison se fait à domicile. Livraison au Portugal et aux Pays-Bas.');
  assert.equal(frenchTidy('Livraison en France et en Belgique.'), 'Livraison en France et en Belgique.');
  assert.match(src('src/worker/chat.ts'), /if \(l === 'fr'\) t = frenchTidy\(t\)/, 'the check applies it to French answers');
});
