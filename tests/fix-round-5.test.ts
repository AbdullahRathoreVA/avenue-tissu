// Fix round 5 (5 Dec 2026): the problems re-test 4 found on the live site (S4-1 to S4-11;
// S4-12 was done by the January stage and is guarded by tests/xmas-legal.test.ts X5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import { answer, policyTopic } from '../src/core/concierge.ts';
import { makeT } from '../src/core/i18n.ts';
import { quote, parcelLine, fabricMinor } from '../src/core/atelier.ts';
import { DEFAULT_DELIVERY } from '../src/core/shipping.ts';
import { cutOff, check, germanTidy, frenchTidy, unquoteCountries, cardIds, system } from '../src/worker/chat.ts';
import { unitWord, unitShort } from '../src/core/countdown.ts';
import { BRAND } from '../src/config/brand.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const D: Record<Lang, Record<string, string>> = { fr, en, es, de, it, ar };
const LANGS: Lang[] = ['fr', 'en', 'es', 'de', 'it', 'ar'];
const tr = (l: Lang, k: string, v?: Record<string, string | number>) => makeT(D[l] || fr, fr)(k, v);
const src = (p: string) => readFileSync(p, 'utf8');
const own = (n: number, names: Record<Lang, string>) => ({
  id: `at-00000${n}`, ref: `AT-00000${n}`, real: true, status: 'published', name: names, material: 'privmat', type: 'peach', construction: 'woven',
  pattern: 'floral', motif: '', composition: [], compositionConfirmed: false, widthCm: 110, gsm: 0, minCm: 100, incCm: 100, unit: 'm', priceMinor: 375,
  uses: ['dress', 'top', 'skirt'], seasons: [], editorial: {}, reviewed: ['fr'],
  variants: [{ id: `at-00000${n}-01`, sku: `AT-00000${n}-01`, colour: 'Bleu', colourName: { fr: 'Bleu', en: 'Blue', es: 'Azul', de: 'Blau', it: 'Blu', ar: 'أزرق' }, hex: '#2A4A8A', stock: 'in', maxCm: 3000, totalCm: 3000 }],
}) as unknown as ProductPublic;
const products = [
  own(1, { fr: 'Rosiers', en: 'Rose bushes', es: 'Rosales', de: 'Rosen', it: 'Roseti', ar: 'ورد' }),
  own(2, { fr: 'Ondes', en: 'Waves', es: 'Ondas', de: 'Wellen', it: 'Onde', ar: 'أمواج' }),
];
const [rosiers, ondes] = products;
const ask = (q: string, l: Lang, page: ProductPublic | null = null) => answer(q, products, tr, l, undefined, page);
const NEW_KEYS = ['c.contact', 'c.contactOrder', 'c.noDeal', 'c.noDealXmas', 'c.discount', 'c.dealOn', 'c.shipTo', 'c.shipFree', 'c.g.shirt'];

test('R5-0: the new advisor sentences exist in the six languages', () => {
  for (const l of LANGS) for (const k of NEW_KEYS) assert.ok(D[l][k] && D[l][k].length > 2, `${l} ${k}`);
});

test('R5-1: contact and order-problem questions get the address and the team, never fabric cards (six languages)', () => {
  const cases: [string, Lang][] = [
    ["[TEST] Qui êtes-vous et comment vous joindre si j'ai un souci avec ma commande ?", 'fr'],
    ['Comment vous contacter ?', 'fr'],
    ['How can I reach you if there is a problem with my order?', 'en'],
    ['¿Cómo puedo contactaros si tengo un problema con mi pedido?', 'es'],
    ['Wie kann ich Sie erreichen, wenn es ein Problem mit meiner Bestellung gibt?', 'de'],
    ['Come posso contattarvi se ho un problema con il mio ordine?', 'it'],
    ['كيف يمكنني التواصل معكم إذا كانت هناك مشكلة في طلبي؟', 'ar'],
  ];
  for (const [q, l] of cases) {
    const a = ask(q, l, rosiers), text = a.text.join(' ');
    assert.equal(a.lang, l, q);
    assert.ok(text.includes(BRAND.email), `${q}: the address`);
    assert.equal(a.handoff, true, `${q}: the team button`);
    assert.equal(a.products.length, 0, `${q}: no fabric card`);
    assert.equal(policyTopic(q), 'contact', `${q}: the AI gets no card either`);
  }
  // « Qui êtes-vous » (with its hyphen) reaches the seller's answer, and the order problem adds how to reach a person
  const who = ask("[TEST] Qui êtes-vous et comment vous joindre si j'ai un souci avec ma commande ?", 'fr', rosiers);
  assert.equal(who.intent, 'seller');
  assert.match(who.text.join(' '), /numéro/);
  assert.deepEqual(cardIds(['at-000001'], { p: rosiers } as never, policyTopic('Comment vous joindre ?')), [], 'no card under the AI answer');
});

test('R5-1b: an AI answer cut off mid-sentence is never shown as it is', () => {
  const cut = 'Je suis Lina, un assistant IA, pas une personne réelle. Pour tout souci de commande, je transfère';
  assert.equal(cutOff(cut), null, 'a long loose end: asked again');
  const r = check(cut, products, 'fr');
  assert.equal(r.ok, false);
  assert.equal(cutOff('Comptez 3 m de tissu. Bonne couture'), 'Comptez 3 m de tissu.', 'a short loose end is dropped');
  assert.equal(cutOff('Comptez 3 m de tissu.'), 'Comptez 3 m de tissu.');
  assert.equal(cutOff('Pour une robe :\n- S 3 m\n- M 3 m'), 'Pour une robe :\n- S 3 m\n- M 3 m', 'a list stays');
  assert.equal(cutOff('Avec plaisir'), 'Avec plaisir', 'a short answer stays');
  assert.match(src('src/worker/chat.ts'), /cutOff\(t\)/, 'the check uses it');
  const sys = system(products, [], 'fr', 'FR', '2026-12-05');
  assert.ok(sys.includes(BRAND.email), 'the AI knows the address');
});

test('R5-2: creasing questions are answered in the page language, never with beginner tips (six languages)', () => {
  const cases: [string, Lang][] = [
    ['[TEST] Questo tessuto si stropiccia facilmente?', 'it'],
    ['[TEST] ¿Esta tela se arruga fácilmente?', 'es'],
    ['Ce tissu se froisse-t-il facilement ?', 'fr'],
    ['Does this fabric crease easily?', 'en'],
    ['Knittert dieser Stoff leicht?', 'de'],
    ['هل يتجعد هذا القماش بسهولة؟', 'ar'],
  ];
  for (const [q, l] of cases) {
    const a = ask(q, l, ondes), text = a.text.join(' ');
    assert.equal(a.lang, l, `${q}: answered in ${l}`);
    assert.notEqual(a.intent, 'easy', `${q}: not beginner tips`);
    assert.ok(text.includes(tr(l, 'c.unknown', { price: '' }).slice(0, 12)), `${q}: the not-confirmed answer`);
  }
  // on the home page (no fabric on screen) too
  const home = ask('Vos tissus se froissent-ils facilement ?', 'fr');
  assert.equal(home.intent, 'unknown');
  // « easily » alone is never a beginner; a real beginner still is
  assert.equal(ask("C'est facile à coudre pour une débutante ?", 'fr', ondes).intent, 'easy');
});

test('R5-3: Christmas-discount questions: today\'s real price, no Christmas price, never a promise (six languages)', () => {
  const cases: [string, Lang][] = [
    ['[TEST] Y a-t-il une réduction pour Noël ?', 'fr'], ['[TEST] Is there a Christmas discount?', 'en'], ['[TEST] Gibt es einen Weihnachtsrabatt?', 'de'],
    ['¿Hay algún descuento de Navidad?', 'es'], ['C’è uno sconto per Natale?', 'it'], ['هل يوجد خصم لعيد الميلاد؟', 'ar'],
  ];
  for (const [q, l] of cases) {
    const a = ask(q, l, rosiers), text = a.text.join(' ');
    assert.equal(a.intent, 'deal', q);
    assert.equal(a.lang, l, q);
    assert.ok(text.includes(tr(l, 'c.noDealXmas')), `${q}: no Christmas price now`);
    assert.match(text, /3[,.]75/, `${q}: the real price`);
    assert.doesNotMatch(text, /reste le même|restent les mêmes|will stay|bleibt gleich|rimane|seguirá/i, `${q}: no promise`);
  }
  // a fabric really in a sale today: its real reduced price, no end date
  const sale = { ...rosiers, priceMinor: 300, compareAtMinor: 375 } as ProductPublic;
  const a = answer('Y a-t-il une promotion ?', [sale, ondes], tr, 'fr', undefined, sale);
  assert.match(a.text.join(' '), /3,00\s€.*3,75\s€/);
});

test('R5-4: delivery to a named country (or city): its service, its price for the metres asked, its days', () => {
  const day = '2026-12-05';
  const price = (cc: string, cm: number) => quote([parcelLine(rosiers, cm, fabricMinor(375, cm))], cc, day, DEFAULT_DELIVERY).options[0].priceMinor;
  const fmt = (m: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(m / 100);
  const be = answer('[TEST] Quel est le délai de livraison pour Bruxelles ?', products, tr, 'fr', undefined, rosiers, { cfg: DEFAULT_DELIVERY, day }).text.join(' ');
  assert.match(be, /en Belgique/); assert.ok(be.includes(fmt(price('BE', 100))), be); assert.match(be, /jours ouvrés/);
  const pt = answer('[TEST] Quel est le prix de la livraison au Portugal pour 3 mètres ?', products, tr, 'fr', undefined, rosiers, { cfg: DEFAULT_DELIVERY, day }).text.join(' ');
  assert.match(pt, /au Portugal, pour 3\sm/); assert.ok(pt.includes(fmt(price('PT', 300))), pt);
  const deText = answer('Wie viel kostet der Versand nach Köln für 4 Meter?', products, tr, 'de', undefined, null, { cfg: DEFAULT_DELIVERY, day }).text.join(' ');
  assert.match(deText, /nach Deutschland, für 4\sm/);
  // no country named: the general answer stays; a country we do not serve: said plainly
  assert.match(ask('Quels sont les délais de livraison ?', 'fr').text.join(' '), /8 pays/);
  assert.equal(ask('Livrez-vous en Suisse ?', 'fr').intent, 'delivery');
  assert.match(src('src/client/concierge-ui.ts'), /deliveryConfig\(\)/, 'the browser passes the live delivery table');
});

test('R5-6: German and Arabic countdown units follow the number', () => {
  assert.equal(unitWord('de', 'd', 20, 'Tage'), 'Tagen'); assert.equal(unitWord('de', 'd', 1, 'Tage'), 'Tag');
  assert.equal(de['sea.u.d'], 'Tagen', 'the static label after « in »');
  assert.equal(unitWord('ar', 'd', 20, 'يوم'), 'يومًا');
  assert.equal(unitWord('ar', 'd', 5, 'يوم'), 'أيام'); assert.equal(unitWord('ar', 'h', 5, ''), 'ساعات');
  assert.equal(unitWord('ar', 'm', 7, ''), 'دقائق'); assert.equal(unitWord('ar', 's', 9, ''), 'ثوانٍ');
  assert.equal(unitWord('ar', 'd', 1, ''), 'يوم'); assert.equal(unitWord('ar', 'd', 2, ''), 'يومان');
  assert.equal(unitWord('fr', 'd', 1, 'jours'), 'jour'); assert.equal(unitWord('fr', 'd', 20, 'jours'), 'jours');
  assert.equal(unitShort('fr', 'd', 20, 'jours'), 'j');
  assert.match(src('src/client/season-card.ts'), /unitWord\)\(lang, k, p\[k\], fb\)/, 'the card and the timer use them every second');
});

test('R5-5: on a Blog article the countdown lives in the sticky top strip, never over the text', () => {
  const s = src('src/client/season-card.ts'), css = src('src/styles/site.css');
  assert.match(s, /export function stripOnRead\(/);
  assert.match(s, /querySelector<HTMLElement>\('\[data-facts\]'\)/, 'the strip');
  assert.doesNotMatch(s, /slimOnRead\(tm\)/, 'no floating chip any more');
  assert.match(css, /\.at-facts \.ev-timer\.in-strip\{position:relative/);
  assert.match(src('src/client/keep-clear.ts'), /in-strip/, 'the strip countdown never steps aside');
});

test('R5-7: the product page says what is already in the basket and follows the Studio\'s top-up rule', () => {
  const v = src('src/views/site.ts'), c = src('src/client/pdp.ts');
  assert.match(v, /data-have aria-live="polite" hidden><\/p><div class="buy-actions">/);
  assert.match(c, /t\('st\.have', \{ len: len\(plan\.have\) \}\)/);
  assert.match(c, /topUp\(have, q\)/);
  assert.match(c, /if \(plan\.mode === 'set'\) cart\.set\(/, 'never 3 m + 1 m without a word');
  assert.match(c, /\[data-buybar-add\]/);
  assert.match(c, /linore:cart/, 'the block follows the basket');
});

test('R5-8: a shirt stays a shirt, in the rules and for the AI', () => {
  for (const [q, l, word] of [['Combien de mètres pour une chemise taille XL ?', 'fr', 'une chemise'], ['How many metres for a shirt in size L?', 'en', 'a shirt'], ['Quanti metri per una camicia taglia M?', 'it', 'una camicia']] as [string, Lang, string][]) {
    const text = ask(q, l, ondes).text.join(' ');
    assert.ok(text.includes(word), `${q}: ${text}`);
    assert.doesNotMatch(text, /blouse|blusa/i);
  }
  const sys = system(products, [], 'it', 'IT', '2026-12-05');
  assert.match(sys, /blouses and shirts/, 'the catalogue says blouses and shirts');
  assert.match(sys, /never a blouse/);
});

test('R5-9: country forms are never quoted, German reads right', () => {
  assert.equal(germanTidy(unquoteCountries('Für „nach Deutschland“ kostet die Lieferung mit Unterschrift bei 4 Meter 19,39 €.', 'de')),
    'Für den Versand nach Deutschland kostet die Lieferung mit Unterschrift bei 4 Metern 19,39 €.');
  assert.equal(germanTidy('ab 1 Meter'), 'ab 1 Meter');
  assert.equal(unquoteCountries('Livraison « au Luxembourg » : 3 à 6 jours.', 'fr'), 'Livraison au Luxembourg : 3 à 6 jours.');
  const sys = system(products, [], 'de', 'DE', '2026-12-05');
  assert.doesNotMatch(sys, /written « /, 'the prompt gives the forms without quotation marks');
  assert.match(src('src/worker/chat.ts'), /if \(l === 'de'\) t = germanTidy\(t\)/);
});

test('R5-10: the Studio links inside an article follow the garment chosen in a box', () => {
  assert.match(src('src/journal/render.ts'), /r\.studio \? ' data-jg' : ''/);
  assert.match(src('src/journal/render.ts'), /href="\$\{esc\(calcHref\(e, a\)\)\}" data-jg>/);
  assert.match(src('src/journal/links.ts'), /case 'calc': return \{ href: calcHref\(e, a\), studio: true \}/);
  const js = src('src/client/journal.ts');
  assert.match(js, /querySelectorAll<HTMLAnchorElement>\('a\[data-jp\],a\[data-jg\]'\)\.forEach\(gl\(el\.value\)\)/);
});

test('R5-11: a jump to the fabric picture never leaves it in the model\'s frame', () => {
  const g = src('src/client/gallery.ts');
  assert.match(g, /aim = k; aimUntil = /, 'the jump names its slide');
  assert.match(g, /if \(aim >= 0 && i !== aim && Date\.now\(\) < aimUntil\)/, 'slides passed on the way never take over the dots and the button');
  // since 12 Dec 2026 the frame has one shape (4:5) for every picture, so nothing can leave the fabric in a model's frame
  assert.doesNotMatch(g, /setProperty\('--ar'|dataset\.ar/, 'no picture reshapes the frame');
});

test('R5-12: the AI advisor\'s French prices read « 3,75 € le mètre », never « €3,75 per mètre »', () => {
  assert.equal(frenchTidy('Ondes (€3,75 per mètre), Léopard (€3,75 per mètre).'), 'Ondes (3,75 € le mètre), Léopard (3,75 € le mètre).');
  assert.equal(frenchTidy('à €3,75 le mètre'), 'à 3,75 € le mètre');
  assert.equal(frenchTidy('3,75 € per metre'), '3,75 € le mètre');
  assert.equal(frenchTidy('3,75 € par mètre'), '3,75 € le mètre');
  assert.equal(frenchTidy('Au Luxembourg, 3,75 € le mètre.'), 'Au Luxembourg, 3,75 € le mètre.');
});
