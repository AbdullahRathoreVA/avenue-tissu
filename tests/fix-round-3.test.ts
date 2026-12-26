// Fix round 3 (4 Dec 2026): the six problems re-test 2 found on the live site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import { answer, sizeIn } from '../src/core/concierge.ts';
import { buyInView, mayAdvance, pinnedBy, type ShowState } from '../src/core/studio-show.ts';
import { makeT } from '../src/core/i18n.ts';
import { arabicTidy, cardLength, check, rulesText, system } from '../src/worker/chat.ts';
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
    { id: `at-00000${n}-01`, sku: `AT-00000${n}-01`, colour: 'Mauve', colourName: { fr: 'Mauve', en: 'Mauve', es: 'Malva', de: 'Mauve', it: 'Malva', ar: 'بنفسجي فاتح' }, hex: '#9A7A9A', stock: 'in', maxCm: 3000, totalCm: 3000 },
    { id: `at-00000${n}-02`, sku: `AT-00000${n}-02`, colour: 'Bordeaux', colourName: { fr: 'Bordeaux', en: 'Burgundy', es: 'Burdeos', de: 'Bordeaux', it: 'Bordeaux', ar: 'عنابي' }, hex: '#6A2030', stock: 'in', maxCm: 3000, totalCm: 3000 },
  ],
}) as unknown as ProductPublic;
const products = [
  own(1, { fr: 'Fraises', en: 'Strawberries', es: 'Fresas', de: 'Erdbeeren', it: 'Fragole', ar: 'فراولة' }),
  own(4, { fr: 'Fleurs gravées', en: 'Engraved flowers', es: 'Flores grabadas', de: 'Gravierte Blumen', it: 'Fiori incisi', ar: 'زهور محفورة' }),
  own(5, { fr: 'Cerises', en: 'Cherries', es: 'Cerezas', de: 'Kirschen', it: 'Ciliegie', ar: 'كرز' }),
];
const here = products[1];

test('R3-1: the Studio\'s slideshow never moves off the fabric the visitor came for or is reading about', () => {
  const items = products.map(p => ({ id: p.id, variants: p.variants.map(v => ({ id: v.id })) }));
  assert.equal(pinnedBy('at-000005-02', items), true, 'opened from Cerises\' « Mon métrage » link (?f=colourway)');
  assert.equal(pinnedBy('at-000005', items), true);
  assert.equal(pinnedBy(null, items), false);
  assert.equal(pinnedBy('at-999999-01', items), false, 'an unknown ?f= is not a choice');
  // 30 idle seconds, one tick a second (the owner's 5 to 30 s steps all fall inside): count the moves
  const run = (s: Partial<ShowState>) => { let moves = 0; for (let now = 0; now <= 30000; now += 1000) if (mayAdvance({ playing: true, pinned: false, buySeen: false, stageSeen: true, hidden: false, dialog: false, holdUntil: 0, now, ...s })) moves++; return moves; };
  assert.equal(run({ pinned: true }), 0, 'pinned (?f= or a choice): the variant added after 30 s is the one the block names');
  assert.equal(run({ buySeen: true }), 0, '« Mon métrage » on screen: no move while it is read');
  assert.equal(run({ holdUntil: 40000 }), 0);
  assert.ok(run({}) > 0, 'a visitor who chose nothing, block off screen, still sees the fabrics go by');
  const s = src('src/client/studio.ts');
  assert.match(s, /mayAdvance\(/, 'the Studio asks core/studio-show.ts');
  assert.match(s, /pinned = pinnedBy\(pre, items\)/, 'opened with ?f=: pinned from the start');
  assert.match(s, /if \(user\) \{ pinned = true;/, 'a fabric chosen in the list pins it');
  assert.match(s, /onVariant: id => \{ variantId = id; pinned = true;/, 'a colourway chosen on the form pins it');
  assert.match(s, /const choice = \(\) => \{ pinned = true;/, 'any touch, key or change in « Mon métrage » pins it');
  assert.match(s, /buyInView\(\[\.\.\.document\.querySelectorAll<HTMLElement>\('\[data-s3-buy\] \[data-s3-what\], \[data-s3-buy\] \[data-s3-est\], \[data-s3-buy\] \[data-s3-add\]'\)\]\.map\(e => e\.getBoundingClientRect\(\)\)/, 'the block\'s fabric line, length and price, and button hold it');
  assert.match(s, /buySeen: buySeen\(\)/, 'measured when each step is due (the block is redrawn for each fabric)');
  assert.doesNotMatch(s, /observe\(buyBox\)/, 'the whole block (its heading included) no longer holds it');
  assert.match(s, /data-s3-what/, 'the block names the fabric and colourway (« Cerises · Bleu »)');
  // where the block sits (measured 5 Dec 2026): the stage fills the window but for its last 24 px, so a desktop window
  // shows the heading's top edge and nothing that names the fabric; a hidden block has no size
  const box = (top: number, h: number) => ({ top, bottom: top + h, left: 700, right: 1100 });
  const at = (vh: number) => [box(vh + 25, 27), box(vh + 152, 26), box(vh + 194, 48)];
  for (const vh of [657, 720, 864, 900, 960, 1080, 1300]) assert.equal(buyInView(at(vh), 1366, vh), false, `a ${vh} px high window at the top of the page: the slideshow may turn`);
  assert.equal(buyInView(at(900).map(b => ({ ...b, top: b.top - 40, bottom: b.bottom - 40 })), 1366, 900), true, 'scrolled 40 px: the fabric line shows, it waits');
  assert.equal(buyInView([box(-300, 27), box(-173, 26), box(880, 48)], 1366, 900), true, 'only the button on screen: it waits');
  assert.equal(buyInView([box(-300, 27), box(-173, 26), box(-131, 48)], 1366, 900), false, 'scrolled past the block');
  assert.equal(buyInView([{ top: 0, bottom: 0, left: 0, right: 0 }], 1366, 900), false, 'a hidden block');
  assert.match(s, /add\.dataset\.variant = variantId/, 'the button carries the colourway it adds');
});

test('R3-2: the rules advisor answers about the fabric on screen, names the seller, never assumes a size', () => {
  const ask = (q: string, l: Lang = 'fr', page: ProductPublic | null = here) => answer(q, products, tr, l, undefined, page);
  // a beginner on Fleurs gravées: that fabric first, its known facts, sewing tips, the dress lengths S to XXL
  for (const [q, l, name] of [['[TEST] Je débute : ce tissu est-il facile à coudre pour une première robe ?', 'fr', 'Fleurs gravées'], ['[TEST] I am a beginner: is this fabric easy to sew for a first dress?', 'en', 'Engraved flowers']] as const) {
    const a = ask(q, l), text = a.text.join(' ');
    assert.equal(a.intent, 'easy', q);
    assert.equal(a.products[0]?.id, here.id, `${l}: the card of the fabric on screen comes first`);
    assert.ok(text.includes(name), `${l}: it names ${name}`);
    assert.match(text, /110/);
    assert.match(text, /S \d.*XXL \d/, `${l}: the lengths from S to XXL`);
    assert.doesNotMatch(text, /taille M|size M\b|Privmat|Privmat/, `${l}: no size assumed, no material list`);
  }
  // who is the seller: the About and legal pages' facts, the contact address, the countries served, the team; no fabric card
  for (const [q, l] of [['[TEST] Qui est le vendeur et où êtes-vous basés ?', 'fr'], ['Wer ist der Verkäufer und wo sind Sie?', 'de'], ['Who is the seller?', 'en'], ['من البائع؟', 'ar']] as const) {
    const a = ask(q, l, null), text = a.text.join(' ');
    assert.equal(a.intent, 'seller', q);
    assert.equal(a.products.length, 0, `${l}: no fabric cards`);
    assert.equal(a.handoff, true, `${l}: the team is offered`);
    assert.ok(text.includes('support@avenuetissu.com'), `${l}: the contact address`);
    assert.doesNotMatch(text, /Voici ce qui correspond|Here is what fits/);
  }
  // metres for a blouse with no size: the whole metres S to XXL and a question, never « en taille M »
  for (const [q, l] of [['[TEST] Combien de mètres pour une blouse avec ce tissu ?', 'fr'], ['Wie viele Meter brauche ich für eine Bluse aus diesem Stoff?', 'de']] as const) {
    const a = ask(q, l), text = a.text.join(' ');
    assert.equal(a.intent, 'metres', q);
    assert.match(text, /S 3\s?m.*XXL 3\s?m/, `${l}: ${text}`);
    assert.match(text, /\?/, `${l}: it asks the size`);
    assert.doesNotMatch(text, /taille M|Größe M/);
    assert.equal(a.products[0]?.id, here.id, `${l}: the fabric on screen first`);
    assert.equal(a.estimate, undefined, `${l}: no estimate for a size nobody gave`);
  }
  assert.equal(sizeIn('كم مترًا أحتاج لفستان طويل؟ مقاسي M'), 'M', 'Arabic « my size » is read');
  const sized = ask('Combien de mètres pour une robe en taille 42 ?');
  assert.match(sized.text.join(' '), /taille L, comptez 4\s?m/, 'a size given is used (42 = L)');
  // a question that asks for no fabric: never « Voici ce qui correspond le mieux »
  const odd = ask('Est-ce que vous faites des cartes cadeaux ?', 'fr', null);
  assert.equal(odd.intent, 'clarify'); assert.equal(odd.handoff, true); assert.equal(odd.products.length, 0);
  assert.doesNotMatch(odd.text.join(' '), /Voici ce qui correspond/);
  const onPage = ask("c'est quoi ce tissu ?");
  assert.equal(onPage.intent, 'here'); assert.match(onPage.text.join(' '), /Fleurs gravées existe en 2 coloris : Mauve, Bordeaux/);
  assert.equal(ask('merci beaucoup', 'fr', null).intent, 'thanks');
  // a fabric or colour asked for still gets fabrics
  assert.equal(ask('avez-vous des cerises ?', 'fr', null).intent, 'recommend');
  // the Worker logs the same rules answer, with the page's fabric
  assert.match(rulesText('[TEST] Je débute : ce tissu est-il facile à coudre pour une première robe ?', products, 'fr', [], here).text, /Fleurs gravées/);
  // the card adds the garment of the visitor's last message (live: a blouse asked after a dress got « Ajouter 4 m »)
  assert.equal(cardLength(here, '[TEST] Je débute pour une première robe ? Qui est le vendeur ? Combien de mètres pour une blouse ?', '', 'Combien de mètres pour une blouse ?'), 300);
  assert.equal(cardLength(here, 'Je fais du 46. Et pour une robe ?', '', 'Et pour une robe ?'), 500, 'the size said earlier still counts');
  assert.equal(check('AT-000006 | Pour une robe en M, 4 m.', products).ok && (check('AT-000006 | Pour une robe en M, 4 m.', products) as { text: string }).text, 'Pour une robe en M, 4 m.', 'an echoed catalogue line is dropped');
  const ui = src('src/client/concierge-ui.ts');
  assert.match(ui, /answer\(q, cat\.products, tr, lang\(\), mem, pageProduct\(cat\.products\)[,)]/, 'the browser passes the page\'s fabric');
  for (const l of Object.keys(D) as Lang[]) for (const k of ['c.seller', 'c.easy', 'c.easyAny', 'c.ourFabric', 'c.easyTips', 'c.sizes', 'c.here', 'c.notSure', 'c.thanks']) assert.ok(D[l][k], `${l} ${k}`);
});

test('R3-3: the Blog buy boxes follow the Studio\'s top-up rule (never 4 m + 4 m without a word)', () => {
  const j = src('src/client/journal.ts');
  assert.match(j, /topUp\(inCart\(\), len\)/, 'the button reads the basket');
  assert.match(j, /cart\.set\(/, '« Mettre 4 m » brings the colourway to the length');
  assert.match(j, /plan\.mode === 'more'\) \? d\.tplMore|plan\.mode === 'more' \? d\.tplMore/, 'already there: « Ajouter encore »');
  assert.match(j, /btn-ghost', plan\.mode === 'more'/, '« Ajouter encore » is only secondary');
  assert.match(src('src/client/studio.ts'), /btn-ghost', plan\.mode === 'more'/, 'the Studio « Ajouter encore » is secondary too');
  const r = src('src/journal/render.ts');
  assert.match(r, /data-tpl-set=/); assert.match(r, /data-tpl-more=/);
  const ji = src('src/journal/i18n.ts');
  for (const k of ['buy.set', 'buy.more']) assert.match(ji, new RegExp(`'${k.replace('.', '\\.')}': w\\(('[^']*\\{len\\}[^']*',\\s*){5}'[^']*\\{len\\}[^']*'\\)`), `${k} in six languages with {len}`);
});

test('R3-4: the About page no longer calls the pictures demo images, and never a photo of the roll', () => {
  for (const l of Object.keys(D) as Lang[]) {
    const line = D[l]['home.trust.2'];
    assert.ok(line.includes(D[l]['card.photo']), `${l}: names the « ${D[l]['card.photo']} » picture`);
    assert.doesNotMatch(line, /démonstration|demo|demostraci|تجريبية|photo|foto|Foto|photograph|rouleau|roll|rollo|Rolle|rotolo|لفة|IA\b|AI\b|KI/i, `${l}: ${line}`);
  }
});

test('R3-5: phones: the gallery\'s buttons stay on one line; the model frame is never cut for the buy bar (owner, 12 Dec 2026)', () => {
  const css = src('src/styles/site.css');
  assert.match(css, /\.rg-bar\{width:100%;gap:6px;flex-wrap:nowrap\}/);
  // fix round 3 capped the frame from the first picture's shape: once the square fabric came first, every model was cut
  // short, and the cap moved with the buy bar, so the page jumped while scrolling on the owner's iPhone
  assert.doesNotMatch(css, /--rg-cap/); assert.doesNotMatch(src('src/client/pdp.ts'), /function fold\(\)|--rg-cap/);
  assert.match(css, /\.rg-stage\{[^}]*aspect-ratio:4\/5;/, 'one 4:5 frame for every picture');
  assert.doesNotMatch(src('src/client/gallery.ts'), /setProperty\('--ar'/, 'the frame never changes shape');
});

test('R3-6: the advisor\'s Arabic: « 4 م », the Studio\'s Arabic name, « سم » on the cards', () => {
  assert.equal(arabicTidy('تحتاج إلى 4 متر كامل'), 'تحتاج إلى 4 م كامل');
  assert.equal(arabicTidy('11 مترًا و3 أمتار'), '11 م و3 م');
  assert.equal(arabicTidy('يمكن للـ 3D Studio إضافتها'), 'يمكن للاستوديو ثلاثي الأبعاد إضافتها');
  assert.equal(arabicTidy('بعرض 110 cm'), 'بعرض 110 سم');
  assert.equal(arabicTidy('المتر الواحد'), 'المتر الواحد', 'a word without a figure stays');
  const sys = system(products, [], 'ar', 'FR', '2026-12-04');
  assert.ok(sys.includes('« استوديو ثلاثي الأبعاد » in Arabic'), 'the prompt gives the Studio\'s Arabic name');
  assert.ok(sys.includes('« 4 م »'), 'and the Arabic length form');
  assert.match(src('src/worker/chat.ts'), /if \(l === 'ar'\) t = arabicTidy\(t\);/, 'every Arabic answer is tidied');
  const ui = src('src/client/concierge-ui.ts');
  assert.match(ui, /unit: 'centimeter'/, 'the card writes the width in the card\'s language');
  assert.doesNotMatch(ui, /\$\{p\.widthCm\} cm/);
  assert.equal(new Intl.NumberFormat('ar-u-nu-latn', { style: 'unit', unit: 'centimeter' }).format(110), '110 سم');
});
