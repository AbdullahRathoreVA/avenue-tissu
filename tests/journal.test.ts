// The Journal (package B of Project Omega): acceptance tests T-B1 to T-B7, T-B9 and T-B10 of the build plan (T-B8, the
// render in a real browser, is tests/journal-browser.mjs). The pages are built once with scripts/build-journal.ts on a
// catalogue made here from the shop's own fixture: the nine prints of the first collection with the fixture's pictures,
// so every print guide is built without touching tests/fixtures (another package owns it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import type { Ctx } from '../src/views/site.ts';
import { LANG_LIST, LANGS } from '../src/core/i18n.ts';
import { calculate, type CalcInput } from '../src/core/calculator.ts';
import { lineTotal, money, meterFormat } from '../src/core/money.ts';
import { path } from '../src/config/routes.ts';
import { T } from '../src/data/load.ts';
import { ARTICLES } from '../src/journal/articles/index.ts';
import { parse, plain, shape, words } from '../src/journal/blocks.ts';
import { ALL_WORDS, JSEG } from '../src/journal/i18n.ts';
import { GUIDE_SHARED } from '../src/journal/guide.ts';
import { PRINTS } from '../src/journal/prints.ts';
import { IDEA_BADGE } from '../src/journal/render.ts';
import { emitJournal, journalCards, journalForProduct, journalHome, journalLabel, published } from '../src/journal/index.ts';
import { carriesSupplierName } from './supplier-name.ts';

// ---------- the build under test ----------
const FX = '.real-test/journal-fx', OUT = '.real-test/journal';
const NAMES: Record<string, Record<Lang, string>> = {
  fraises: { fr: 'Fraises', en: 'Strawberries', es: 'Fresas', de: 'Erdbeeren', it: 'Fragole', ar: 'فراولة' },
  ondes: { fr: 'Ondes', en: 'Waves', es: 'Ondas', de: 'Wellen', it: 'Onde', ar: 'أمواج' },
  rosiers: { fr: 'Rosiers', en: 'Rose bushes', es: 'Rosales', de: 'Rosenranken', it: 'Roseti', ar: 'شجيرات الورد' },
  'fleurs-gravees': { fr: 'Fleurs gravées', en: 'Engraved flowers', es: 'Flores grabadas', de: 'Gravierte Blüten', it: 'Fiori incisi', ar: 'زهور محفورة' },
  cerises: { fr: 'Cerises', en: 'Cherries', es: 'Cerezas', de: 'Kirschen', it: 'Ciliegie', ar: 'كرز' },
  roses: { fr: 'Roses', en: 'Roses', es: 'Rosas', de: 'Rosen', it: 'Rose', ar: 'ورود' },
  'taches-brossees': { fr: 'Taches brossées', en: 'Brushstrokes', es: 'Pinceladas', de: 'Pinselstriche', it: 'Pennellate', ar: 'ضربات فرشاة' },
  leopard: { fr: 'Léopard', en: 'Leopard', es: 'Leopardo', de: 'Leopard', it: 'Leopardo', ar: 'نمر' },
  pois: { fr: 'Pois', en: 'Polka dots', es: 'Lunares', de: 'Punkte', it: 'Pois', ar: 'منقّط' },
};
{
  const src = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8'));
  const base = src.designs[0];
  const designs = PRINTS.map((d, i) => ({ ...base, id: d.designId, ref: `LSV-91000${i + 1}`, name: d.fr, nameI18n: NAMES[d.key], uses: ['dress', 'top', 'skirt'],
    // the second colourway gets the model picture too, so every colourway of a guide is drawn with its sewing idea
    colours: base.colours.map((c: Record<string, unknown>, j: number) => ({ ...c, id: `${d.designId.slice(0, 30)}${i}${j}aaaa`.slice(0, 36), sku: `LSV-91000${i + 1}-0${j + 1}`, images: base.colours[0].images, priceMinor: undefined })) }));
  mkdirSync(FX, { recursive: true });
  cpSync('tests/fixtures/real/media', join(FX, 'media'), { recursive: true });
  writeFileSync(join(FX, 'catalogue.json'), JSON.stringify({ ...src, settings: { ...src.settings, samplesOnShop: false, flags: {} }, designs }));
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build-journal.ts', `--out=${OUT}`, `--real=${FX}`, '--sample-models=none', '--now=2026-12-03'], { stdio: 'pipe' });
}
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');
type Page = { lang: Lang; path: string; alternates: Record<Lang, string>; images?: string[]; lastmod?: string };
const preview = JSON.parse(read('data/journal-preview.json')) as { pages: Page[]; cards: { id: string }[]; forProduct: Record<string, string[]> };
const cat = JSON.parse(read('data/catalog.json')) as { products: ProductPublic[]; paths: Record<string, string> };
const meta = JSON.parse(read('data/meta.json')) as { version: string; base: string };
const isIndex = (p: Page) => p.path === journalHome(p.lang);
const html = (p: Page) => read(`${p.path.slice(1)}index.html`);
const main = (h: string) => /<main[^>]*>([\s\S]*)<\/main>/.exec(h)![1];
const text = (h: string) => h.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');
/** The Journal's part of a page without the shop's own product cards (they print the catalogue's facts themselves). */
const noCards = (m: string) => m.replace(/<article class="card[\s\S]*?<\/article>/g, ' ');
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const unesc = (s: string) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
/** A site address resolves when the build holds its file (a page is a folder with index.html). */
const resolves = (href: string) => { const p = href.replace(/[?#].*$/, ''); return existsSync(join(OUT, p.endsWith('/') ? `${p}index.html` : p)); };
const ctxFor = (l: Lang, now = '2026-12-03'): Ctx => ({ lang: l, t: T[l], mode: 'demo', base: meta.base, products: cat.products, now, collections: [],
  productPath: (p, x) => path(x, 'fabric', cat.paths[`${x}:${p.id}`]), version: meta.version });
const fr = ctxFor('fr'), all = published(fr);
const articlePages = preview.pages.filter(p => !isIndex(p));

// ---------- T-B1 ----------
test('T-B1: at least 8 articles, each complete in six languages, 800 to 1 300 words in French, full translations', () => {
  assert.ok(ARTICLES.length >= 8, `${ARTICLES.length} articles`);
  assert.equal(all.length, ARTICLES.length, 'with the nine prints in the catalogue every article is published');
  assert.equal(new Set(ARTICLES.map(a => a.id)).size, ARTICLES.length);
  assert.equal(new Set(ARTICLES.map(a => a.order)).size, ARTICLES.length, 'one place in the reading order each');
  for (const l of LANG_LIST) assert.equal(new Set(ARTICLES.map(a => a.t[l].slug)).size, ARTICLES.length, `${l}: one address per article`);
  const sentences = (s: string) => (s.match(/[.!?؟。](?:\s|$)/g) || []).length;
  for (const a of all) {
    assert.match(a.date, /^\d{4}-\d\d-\d\d$/);
    const n = {} as Record<Lang, number>, sn = {} as Record<Lang, number>;
    for (const l of LANG_LIST) {
      const t = a.t[l], at = `${a.id} ${l}`;
      assert.ok(t.title.length >= 20 && t.title.length <= 110, `${at}: title length ${t.title.length}`);
      assert.ok(t.desc.length >= 90 && t.desc.length <= 230, `${at}: description length ${t.desc.length}`);
      assert.match(t.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${at}: slug`);
      assert.doesNotMatch(t.title + t.desc, /[{}]/, `${at}: a figure of the title or description was not computed`);
      const bs = parse(t.body);
      assert.equal(shape(bs), shape(parse(a.t.fr.body)), `${at}: the same blocks in the same order as the French text`);
      assert.equal(bs[0].k, 'p', `${at}: the answer comes first`);
      assert.ok(bs.filter(b => b.k === 'h2').length >= 4, `${at}: sections`);
      n[l] = words(plain(bs)); sn[l] = sentences(plain(bs));
    }
    assert.ok(n.fr >= 800 && n.fr <= 1300, `${a.id}: ${n.fr} words in French`);
    // A full translation, not a summary. The four Latin-script versions hold at least 85 % of the French word count.
    // Arabic writes articles, prepositions and pronouns attached to the word and no short vowels, so the same text has
    // about 70 % of the French words: it is held to the same blocks (above), 85 % of the French sentences and 62 % of its words.
    for (const l of ['en', 'es', 'de', 'it'] as Lang[]) assert.ok(n[l] >= n.fr * 0.85, `${a.id} ${l}: ${n[l]} words for ${n.fr} in French`);
    assert.ok(n.ar >= n.fr * 0.62 && sn.ar >= sn.fr * 0.85, `${a.id} ar: ${n.ar} words, ${sn.ar} sentences for ${n.fr} and ${sn.fr} in French`);
  }
  assert.ok(all.filter(a => a.kind === 'print').length >= 4 && all.some(a => a.kind === 'season') && all.filter(a => a.kind === 'core').length >= 3);
  assert.equal(preview.pages.length, LANG_LIST.length * (all.length + 1));
});

// ---------- T-B2 ----------
/** Countries, nationalities, cities and continents, in the six languages (the Journal names no place: delivery is linked). */
const PLACES = new RegExp([
  String.raw`\b(?:France|Fran[cç]ais\w*|French|Franc[eé]s\w*|Franz[oö]s\w*|Frankreich|Francia|Frances[ei]|Itali\w+|Italy|Ital[iy]en\w*|Espa[gñ]\w+|Spain|Spanish|Spani\w+|Spagn\w+|Allema\w+|German\w*|Deutsch\w*|Alemani?\w*|Alem[aá]n\w*|Tedesc\w+|Belgi\w+|Belg[ae]s?|Luxemb\w+|Pays-Bas|Netherlands|Dutch|Holland\w*|N[ée]erland\w*|Niederl\w+|Paesi Bassi|Pa[ií]ses Bajos|Olanda|Olandes\w+|Portug\w+|Autrich\w+|Austria\w*|[ÖO]sterreich\w*|Irland\w*|Ireland|Irish|Royaume-Uni|United Kingdom|Britain|British|Britanni\w+|Anglais\w*|English|England|Angleterre|Ingl[eé]s\w*|Inglaterra|Ingles[ei]|Inghilterra|Englisch\w*|Europ\w+|Asi[ae]\w*|Asiat\w+|Afri[ck]\w+|Am[eé]ri[ck]\w+|Chin[aeo]\w*|Japon\w*|Japan\w*|Giappon\w+|Jap[oó]n\w*|Ind(?:ia|ien|ienne|iens|isch\w*)|Turquie|Turquía|Turques?|Turkey|Turkish|T[üu]rk(?!is\b)\w+|Turc(?!hes)\w*|Pakistan\w*|Maroc\w*|Morocc\w+|Marruecos|Marok\w+|Paris\w*|Lyon|Marseille|London|Londres|Berlin|Madrid|Rom[ae]|Milan\w*|Bruxelles|Brussels)\b`,
  // Arabic: whole words only (an optional attached particle and article before, nothing after), since «ترك» is also “to leave”
  String.raw`(?<![\p{L}\p{M}])[وبلكف]?(?:ال|لل)?(?:فرنسا|فرنسي\p{L}*|إيطالي\p{L}*|إسباني\p{L}*|ألماني\p{L}*|بلجيك\p{L}*|هولند\p{L}*|برتغال\p{L}*|أوروب\p{L}*|آسيا|آسيوي\p{L}*|أفريقي\p{L}*|أمريك\p{L}*|صين|صيني\p{L}*|يابان|ياباني\p{L}*|هند|هندي\p{L}*|تركيا|تركي|تركية|باكستان\p{L}*|مغرب|مغربي\p{L}*|باريس|بريطاني\p{L}*|إنجلتر\p{L}*|إنجليزي\p{L}*)(?![\p{L}\p{M}])`,
].join('|'), 'iu');
const WORLDWIDE = /worldwide|world-wide|all over the world|around the world|international(?:ly)? (?:delivery|shipping)|dans le monde entier|partout dans le monde|livraison mondiale|\bmondial\w*|en todo el mundo|\bmundial\w*|weltweit|in alle welt|in tutto il mondo|\bmondiale\b|حول العالم|كل أنحاء العالم|عالمي/iu;
/** The two old shop names, curtains and furnishing, and claims the shop does not make (superlatives, reviews, stock, deadlines, green claims). */
const FORBIDDEN = new RegExp([
  String.raw`lisiavelle|linor[ée]\b`,
  String.raw`\brideaux?\b|\bvoilages?\b|ameublement|\bcurtains?\b|upholster\w*|furnishing|\bcortinas?\b|tapicer[ií]a|\bGardinen?\b|\bVorh[aä]ng\w*|Polsterstoff\w*|\btend[ae]\b(?! a)|tappezzeria|arredamento|ستائر|ستارة|تنجيد`,
  String.raw`\ble moins cher\b|\bla moins chère\b|\bles meilleurs?\b|\bla meilleure\b|\bimbattable\w*|\bcheapest\b|\bthe best\b|\bunbeatable\b|\bm[aá]s barat\w+|\bel mejor\b|\bla mejor\b|\bam günstigsten\b|\bbilligste\w*|\bdie beste\w*\b|\bil migliore\b|\bla migliore\b|\bpiù economic\w+|الأرخص|الأفضل`,
  String.raw`\béco-?responsable\w*|\bécologique\w*|\bdurable\b(?! et)|\bsustainab\w+|\beco-?friendly\b|\borganic\b|\bbio(?:logique)?\b|\bsostenible\w*|\becol[oó]gic\w+|\bnachhaltig\w*|\bumweltfreundlich\w*|\bsostenibil\w+|\becologic\w+|صديق للبيئة|مستدام`,
  String.raw`\bavis clients?\b|\bnos clientes? (?:adorent|disent)|\b\d+ ?étoiles\b|\bcustomer reviews?\b|\bfive stars?\b|\breseñas\b|\bKundenbewertung\w*|\brecensioni\b|تقييمات العملاء`,
  String.raw`\ben stock\b|\bderni[eè]res? pi[eè]ces?\b|\bplus que \d+ (?:pi[eè]ces?|m[eè]tres?|rouleaux?|coupons?)\b|\bstock limité\b|\brupture de stock\b|\ben rupture\b|\bin stock\b|\bonly \d+ left\b|\blast pieces\b|\bselling fast\b|\bquedan \d|\búltimas unidades\b|\bauf Lager\b|\bnur noch \d+ (?:Stück|Meter|Rollen)\b|\bnur noch wenige\b|\bultimi pezzi\b|\bdisponibilità limitata\b|الكمية محدودة|آخر القطع`,
  String.raw`\bcommandez avant\b|\bavant le \d|\bdate limite\b|\bdernier jour\b|\border by\b|\bdeadline\b|\blast day\b|\bpide antes\b|\bfecha límite\b|\bbestellen Sie bis\b|\bletzter Tag\b|\bordina entro\b|\bultimo giorno\b|اطلبي قبل|آخر موعد`,
  String.raw`\bcoupé d[’']une seule pièce\b|\bcut in one piece\b|\ben una sola pieza\b|\bam Stück geschnitten\b|\bin un unico pezzo\b|قطعة واحدة متصلة`,
].join('|'), 'iu');
/** Composition percentages, weights and shrinkage rates of the cloth: not confirmed, so never printed. */
const INVENTED = /\d+\s?%\s?(?:de |di |)?(?:polyester|poliéster|poliestere|coton|cotton|algodón|baumwolle|cotone|viscose|viscosa|élasthanne|elastane|قطن|بوليستر|فيسكوز)|\d+\s?g\s?\/\s?m|\d+\s?gsm/iu;
/** The guard patterns of the shop's own tests (tests/no-ai-label.test.ts, tests/fabric-picture.test.ts), kept in step here. */
const AI_IMAGE_LABEL = new RegExp([
  String.raw`\bAI[- ](?:images?|pictures?|photos?|models?|generated|made|inspiration)\b`, String.raw`\b(?:generated|made|created) (?:by|with) AI\b`,
  String.raw`\b(?:images?|photos?|mod[èe]les?|inspirations?|illustrations?) (?:couture )?(?:(?:g[ée]n[ée]r[ée]e?s?|cr[ée][ée]e?s?) par (?:l[’'])?)?IA\b`, String.raw`\b(?:g[ée]n[ée]r[ée]e?s?|cr[ée][ée]e?s?) par (?:l[’'])?IA\b`,
  String.raw`\bim[aá]gen(?:es)? (?:de |con |por )?IA\b`, String.raw`\b(?:generad|cread)[ao]s? (?:con|por) (?:la )?IA\b`, String.raw`\bKI-(?:Bild|Bilder|Foto|Fotos|Modell|Inspiration|generiert|erzeugt|erstellt)`,
  String.raw`\b(?:mit|von|durch) KI (?:erzeugt|generiert|erstellt)`, String.raw`\bimmagin[ei] (?:di |con )?IA\b`, String.raw`\b(?:generat|creat)[aoie] (?:con|da|dall[’']) ?(?:l[’'])?IA\b`,
  String.raw`(?:صورة|صور|مولّد|مولد|مُولَّد|مُنشأ|منشأ|إلهام)[^.،<"']{0,60}بالذكاء الاصطناعي`, String.raw`\bintelligence artificielle\b|\bartificial intelligence\b|\binteligencia artificial\b|\bkünstliche\w* Intelligenz\b|\bintelligenza artificiale\b|الذكاء الاصطناعي`,
].join('|'), 'u');
const ROLL_PHOTO = new RegExp([
  String.raw`real photo of the (?:fabric )?roll`, String.raw`real fabric photo`, String.raw`photo of the [^"<.]{1,60}? roll\b`, String.raw`in its protective film`, String.raw`protective film`,
  String.raw`photo réelle du (?:rouleau|tissu)`, String.raw`photo du rouleau`, String.raw`photo réelle de (?:son|chaque) rouleau`, String.raw`le tissu en photo`, String.raw`film de protection`,
  String.raw`foto real del rollo`, String.raw`foto real de (?:la tela|su rollo|cada rollo)`, String.raw`foto del rollo`, String.raw`la tela en foto`, String.raw`film protector`,
  String.raw`echte[sn]? Foto (?:der|ihrer|jeder) (?:Stoffrolle|Rolle)`, String.raw`echtes Stofffoto`, String.raw`Foto der Rolle`, String.raw`Schutzfolie`,
  String.raw`foto reale del (?:rotolo|tessuto|suo rotolo)`, String.raw`foto reale di ogni rotolo`, String.raw`foto del rotolo`, String.raw`il tessuto in foto`, String.raw`pellicola protettiva`,
  String.raw`صورة حقيقية للفافة`, String.raw`صورة حقيقية للقماش`, String.raw`صورة لفّ?ة`, String.raw`الصورة الحقيقية`, String.raw`بصورة حقيقية`, String.raw`غلافها الواقي`,
].join('|'), 'iu');
/** What the storefront's own word test (T-S8, tests/omega-words.test.ts) refuses on any shop page, the Journal included: kept in step here,
 *  so a sentence such as « todo el mundo », « tende a » or « zu messen » fails in the Journal's own test and not at the merge. */
const SHOP_WORDS = new RegExp([
  String.raw`\badmin(?![a-z]*@)|interrupteur`,
  String.raw`à confirmer|to be confirmed|por confirmar|pendientes? de confirmar|zu bestätigen|da confermare|بانتظار التأكيد`,
  String.raw`à mesurer|to be measured|por medir|zu messen|da misurare`,
  String.raw`monde entier|partout dans le monde|worldwide|world-wide|todo el mundo|weltweit|tutto il mondo|حول العالم|جميع أنحاء العالم`,
  String.raw`rideau|curtain|cortina|vorh[aä]ng|gardine|\btend[ae]\b|ستائر|ameublement|furnishing|upholster|tapicer|polster|arredamento|tappezz|مفروشات`,
  String.raw`à compléter|to be completed|por completar|zu ergänzen|da completare|يُستكمل|تُستكمل`,
].join('|'), 'iu');

test('T-B2: no place name, no "worldwide", no forbidden word, no invented fact, no AI or roll-photo wording, in six languages', () => {
  assert.match('Livraison en France', PLACES); assert.match('ein französisches Kleid', PLACES); assert.match('توصيل إلى فرنسا', PLACES); assert.match('قماش من الصين', PLACES); assert.match('والتركية', PLACES);
  // the colour turquoise is not the country (one colourway of the Engraved flowers print carries the name)
  for (const w of ['turquoise', 'turquesa', 'Türkis', 'turchese']) assert.doesNotMatch(`fond ${w} franc`, PLACES);
  for (const w of ['Turquie', 'Turquía', 'Türkei', 'türkisch', 'Turchia', 'turco']) assert.match(`tissu ${w}`, PLACES);
  assert.doesNotMatch('يترك الخلفية تتكلم، والتركيبة الدقيقة', PLACES); assert.match('weltweit', WORLDWIDE); assert.match('en rupture de stock', FORBIDDEN); assert.match('nur noch 3 Meter', FORBIDDEN);
  assert.match('une image IA', AI_IMAGE_LABEL); assert.match('la photo réelle du rouleau', ROLL_PHOTO); assert.match('100 % coton', INVENTED); assert.match('rideaux', FORBIDDEN); assert.match('que todo el mundo espera', SHOP_WORDS); assert.match('il lampone tende a un rosa', SHOP_WORDS); assert.match('um das Einlaufen zu messen', SHOP_WORDS);
  // every sentence of the Journal at its source: articles, shared guide sections, interface words
  const sources: [string, string][] = [];
  for (const a of ARTICLES) for (const l of LANG_LIST) sources.push([`${a.id} ${l}`, `${a.t[l].title}\n${a.t[l].desc}\n${a.t[l].body}`]);
  for (const [i, w] of GUIDE_SHARED.entries()) for (const l of LANG_LIST) sources.push([`guide shared ${i} ${l}`, w[l]]);
  for (const [k, w] of Object.entries(ALL_WORDS)) for (const l of LANG_LIST) sources.push([`word ${k} ${l}`, w[l]]);
  // and as built: what the Journal itself puts on a page (the header and footer are the shop's)
  for (const p of preview.pages) { const h = html(p); sources.push([p.path, `${/<title>([^<]*)/.exec(h)![1]} ${attr(/<meta name="description"[^>]*>/.exec(h)![0], 'content')} ${text(main(h))} ${[...main(h).matchAll(/\salt="([^"]*)"/g)].map(m => m[1]).join(' ')} ${[...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => m[1]).join(' ')}`]); }
  const hits: string[] = [];
  for (const [at, s0] of sources) {
    const s = unesc(s0);
    for (const [name, re] of [['place', PLACES], ['worldwide', WORLDWIDE], ['forbidden', FORBIDDEN], ['invented', INVENTED], ['AI label', AI_IMAGE_LABEL], ['roll photo', ROLL_PHOTO], ['shop word', SHOP_WORDS]] as [string, RegExp][]) {
      const m = re.exec(s); if (m) hits.push(`${at}: ${name}: “${s.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ')}”`);
    }
    if (carriesSupplierName(s)) hits.push(`${at}: a name the shop never shows`);
  }
  assert.deepEqual(hits, []);
});

// ---------- T-B3 ----------
test('T-B3: structured data is valid, matches the page, and every page names its six versions and x-default', () => {
  for (const p of preview.pages) {
    const h = html(p), at = p.path;
    const lds = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : j['@graph'] || [j]; }) as Record<string, any>[];
    const canonical = attr(/<link rel="canonical"[^>]*>/.exec(h)![0], 'href')!;
    assert.equal(canonical, `${meta.base}${p.path}`, at);
    const alts = Object.fromEntries([...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(m => [m[1], m[2]]));
    assert.deepEqual(Object.keys(alts).sort(), [...LANG_LIST, 'x-default'].sort(), `${at}: hreflang`);
    for (const l of LANG_LIST) { assert.equal(alts[l], `${meta.base}${p.alternates[l]}`, at); assert.ok(resolves(p.alternates[l]), `${at}: ${l} version exists`); }
    assert.equal(alts['x-default'], alts.fr, at);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${at}: one h1`);
    const sp = (s: string) => s.replace(/\s+/g, ' ').trim();   // a narrow or non-breaking space of the source is still the same title
    const h1 = sp(text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(h)![1])), desc = unesc(attr(/<meta name="description"[^>]*>/.exec(h)![0], 'content')!);
    const crumb = lds.find(x => x['@type'] === 'BreadcrumbList');
    assert.ok(crumb && crumb.itemListElement.length === (isIndex(p) ? 2 : 3), `${at}: breadcrumb`);
    crumb!.itemListElement.forEach((it: any, i: number) => { assert.equal(it.position, i + 1); assert.ok(it.name && String(it.item).startsWith(meta.base) && resolves(String(it.item).slice(meta.base.length)), `${at}: crumb ${i}`); });
    assert.equal(crumb!.itemListElement.at(-1).item, canonical, at);
    if (isIndex(p)) {
      const c = lds.find(x => x['@type'] === 'CollectionPage');
      assert.ok(c, `${at}: CollectionPage`);
      assert.equal(c!.inLanguage, p.lang); assert.equal(sp(c!.name), h1); assert.equal(c!.mainEntity['@type'], 'ItemList');
      assert.equal(c!.mainEntity.numberOfItems, all.length); assert.equal(c!.mainEntity.itemListElement.length, all.length);
      for (const it of c!.mainEntity.itemListElement) assert.ok(resolves(String(it.url).slice(meta.base.length)) && it.name, `${at}: ${it.url}`);
    } else {
      const a = lds.find(x => x['@type'] === 'Article');
      assert.ok(a, `${at}: Article`);
      assert.equal(sp(a!.headline), h1, at); assert.equal(a!.description, desc, at); assert.equal(a!.inLanguage, p.lang);
      assert.match(a!.datePublished, /^\d{4}-\d\d-\d\d$/); assert.ok(a!.dateModified >= a!.datePublished);
      assert.ok(h.includes(`<time datetime="${a!.datePublished}">`), `${at}: the date is on the page`);
      assert.equal(a!.mainEntityOfPage['@id'], canonical);
      for (const k of ['author', 'publisher']) { assert.equal(a![k]['@type'], 'Organization'); assert.equal(a![k].name, 'Avenue Tissu'); }
      assert.ok(Array.isArray(a!.image) && a!.image.length >= 1, `${at}: image`);
      for (const src of a!.image) assert.ok(resolves(String(src).slice(meta.base.length)), `${at}: ${src}`);
      // the fabric's own picture first, then the sewing idea
      const lead = cat.products.flatMap(x => x.variants).find(v => (v.media || []).some(m => a!.image[0].endsWith(m.src)));
      assert.equal(lead?.media?.find(m => a!.image[0].endsWith(m.src))?.kind, 'photo', `${at}: the fabric picture leads the structured data`);
      assert.ok(a!.wordCount > 400, at);
      assert.deepEqual(p.images?.map(s => `${meta.base}${s}`), a!.image, `${at}: the sitemap gets the same pictures`);
      assert.match(p.lastmod || '', /^\d{4}-\d\d-\d\d$/);
    }
  }
});

// ---------- T-B4 ----------
test('T-B4: each article links to at least two fabrics, the metre estimate (3D Studio since 4 Dec 2026) and another article; every link resolves', () => {
  for (const p of preview.pages) {
    const m = main(html(p)), at = p.path, hrefs = [...m.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map(x => unesc(x[1]));
    for (const href of hrefs) { if (href.startsWith('#')) { assert.ok(m.includes(`id="${href.slice(1)}"`), `${at}: ${href}`); continue; } assert.ok(href.startsWith('/'), `${at}: ${href} leaves the site`); assert.ok(resolves(href), `${at}: ${href} does not resolve`); }
    if (isIndex(p)) { assert.equal(new Set(hrefs.filter(h => articlePages.some(a => a.path === h))).size, all.length, `${at}: every article is listed`); continue; }
    const fabric = path(p.lang, 'fabric', 'x').replace(/x\/?$/, ''), products = new Set(hrefs.filter(h => h.startsWith(fabric)).map(h => h.replace(/\?.*$/, '')));
    assert.ok(products.size >= 2, `${at}: ${products.size} fabrics linked`);
    assert.ok((m.match(/<li class="j-buy"/g) || []).length >= 2, `${at}: the fabrics in this article, ready to buy`);
    assert.ok(hrefs.some(h => h.startsWith(path(p.lang, 'studio'))), `${at}: the metre estimate in the 3D Studio`);
    assert.ok(hrefs.some(h => h !== p.path && articlePages.some(a => a.lang === p.lang && a.path === h)), `${at}: another article`);
    assert.ok(hrefs.includes(journalHome(p.lang)), `${at}: back to the Journal`);
  }
  // an article about one garment opens its fabrics with that garment chosen
  const robe = articlePages.find(p => p.lang === 'fr' && p.path.includes('quel-tissu'))!;
  assert.match(main(html(robe)), /href="\/fr\/[^"]+\?(?:[^"]*&amp;)?g=dress"/);
  // for a product page: the guide of its print, then one core article
  for (const d of PRINTS) {
    const prod = cat.products.find(x => x.designId === d.designId)!, cards = journalForProduct(prod, fr, 2);
    assert.equal(cards.length, 2, d.key);
    if (ARTICLES.some(a => a.print === d.key)) assert.equal(cards[0].id, d.key, `${d.key}: its own guide first`);
    assert.equal(all.find(a => a.id === cards[1].id)?.kind, 'core', `${d.key}: then a core article`);
  }
});

// ---------- T-B5 ----------
const PRESETS: Record<string, Omit<CalcInput, 'fabricWidthCm'>> = {
  dress: { project: 'dress' }, 'dress-sl': { project: 'dress', sleeves: false }, 'dress-short': { project: 'dress', garmentLength: 'short' }, 'dress-midi': { project: 'dress', garmentLength: 'midi' },
  'dress-maxi': { project: 'dress', garmentLength: 'maxi' }, top: { project: 'top' }, 'top-sl': { project: 'top', sleeves: false }, trousers: { project: 'trousers' },
  skirt: { project: 'skirt' }, 'skirt-short': { project: 'skirt', lengthCm: 45 }, 'skirt-midi': { project: 'skirt', lengthCm: 75 }, 'skirt-long': { project: 'skirt', lengthCm: 90 },
};
test('T-B5: every figure on every page equals the calculator’s result and the catalogue’s price, recomputed here', () => {
  const real = cat.products.filter(p => p.real), W = real[0].widthCm, PRICE = real[0].priceMinor, MIN = real[0].minCm, INC = real[0].incCm;
  assert.ok(real.every(p => p.widthCm === W && p.priceMinor === PRICE), 'one quality in the test catalogue');
  let checked = 0;
  for (const p of preview.pages) {
    const l = p.lang, intl = LANGS[l].intl, m = main(html(p));
    const unit = (u: string, d = 2) => new Intl.NumberFormat(intl, { style: 'unit', unit: u, maximumFractionDigits: d });
    const M = (cm: number) => meterFormat(intl).format(cm / 100), CM = (cm: number) => unit('centimeter', 1).format(cm), EUR = (minor: number) => money(minor, 'EUR', intl);
    const est = (preset: string, size?: string) => { assert.ok(PRESETS[preset], `${p.path}: project ${preset}`); const c = calculate({ ...PRESETS[preset], fabricWidthCm: W, ...(PRESETS[preset].project !== 'skirt' && size ? { garmentSize: size as 'M' } : {}) });
      // the length to buy is what the shop cuts: whole metres, rounded up (Owner's list, 4 Dec 2026)
      return { ...c, buyCm: Math.max(MIN, Math.ceil(c.buyCm / INC) * INC) }; };
    const expected = (key: string): string => {
      const [name, a, b] = key.split(':');
      switch (name) {
        case 'price': return EUR(PRICE);
        case 'width': return CM(W);
        case 'halfwidth': return CM(W / 2);
        case 'min': return M(MIN);
        case 'inc': return INC >= 100 ? M(INC) : CM(INC);
        case 'mincost': return EUR(lineTotal(PRICE, 'm', MIN));
        case 'buy': return M(est(a, b).buyCm);
        case 'low': return M(est(a, b).lowCm);
        case 'range': { const r = est(a, b); return r.lowCm === r.highCm ? M(r.lowCm) : meterFormat(intl).formatRange(r.lowCm / 100, r.highCm / 100); }
        case 'cost': return EUR(lineTotal(PRICE, 'm', est(a, b).buyCm));
        case 'costm': return EUR(lineTotal(PRICE, 'm', Number(a)));
        case 'waistmax': { const base = calculate({ project: 'skirt', fabricWidthCm: W }).buyCm; let w = 72; while (w < 200 && calculate({ project: 'skirt', fabricWidthCm: W, waistCm: w + 1 }).buyCm === base) w++; return CM(w); }
        case 'count': { const n = a === 'prints' ? real.length : b ? cat.products.find(x => x.designId === PRINTS.find(d => d.key === b)!.designId)!.variants.length : real.reduce((s, x) => s + x.variants.length, 0); return new Intl.NumberFormat(intl).format(n); }
      }
      throw new Error(`${p.path}: a figure the test cannot recompute: {${key}}`);
    };
    for (const f of m.matchAll(/<span class="num" data-fig="([^"]+)">([^<]*)<\/span>/g)) { assert.equal(unesc(f[2]), expected(f[1]), `${p.path}: {${f[1]}}`); checked++; }
    if (!isIndex(p)) {
      const art = /<article class="wrap j-article[\s\S]*?<\/article>/.exec(noCards(m))![0];
      assert.doesNotMatch(text(art), /\{[a-z]+(?::[\w.-]+){0,2}\}/, `${p.path}: a placeholder was left in the text`);
      // no length or amount typed by hand: outside the computed and formatted figures (<bdi>), the text holds no number with a unit
      // (the shop's own product cards print the catalogue's width themselves; the standfirst and the table captions are sentences whose figures are computed before they are escaped: checked at the source below)
      const typed = text(art.replace(/<bdi>[\s\S]*?<\/bdi>/g, ' ').replace(/<time[\s\S]*?<\/time>/g, ' ').replace(/<p class="lead">[\s\S]*?<\/p>/, ' ').replace(/<caption>[\s\S]*?<\/caption>/g, ' ')).match(/\d+(?:[.,]\d+)?\s?(?:€|EUR|cm\b|mm\b|m\b|%|°|سم|متر)/u);
      assert.equal(typed, null, `${p.path}: a figure typed by hand: ${typed?.[0]}`);
    }
  }
  assert.ok(checked > 1000, `${checked} figures recomputed`);
  // at the source: outside the {placeholders}, no article holds a number with a unit, and none names a price
  for (const a of ARTICLES) for (const l of LANG_LIST) {
    const raw = `${a.t[l].title}\n${a.t[l].desc}\n${a.t[l].body}`.replace(/\{[^}]*\}/g, ' ');
    const typed = raw.match(/\d+(?:[.,]\d+)?\s?(?:€|EUR|euros?|cm\b|mm\b|m\b|%|°|سم|متر|يورو)/u);
    assert.equal(typed, null, `${a.id} ${l}: a figure typed by hand: ${typed?.[0]}`);
  }
  // the same for the sentences the guides share and for the Journal's interface words (their figures arrive as {parameters})
  for (const [k, w] of [...GUIDE_SHARED.map((x, i) => [`guide ${i}`, x] as [string, Record<Lang, string>]), ...Object.entries(ALL_WORDS)]) for (const l of LANG_LIST) {
    const typed = w[l].replace(/\{[^}]*\}/g, ' ').match(/\d+(?:[.,]\d+)?\s?(?:€|EUR|euros?|cm\b|mm\b|m\b|%|°|سم|متر|يورو)/u);
    assert.equal(typed, null, `${k} ${l}: a figure typed by hand: ${typed?.[0]}`);
  }
  // the description's figures are computed too: the published text holds no placeholder, and the page prints that text
  for (const p of articlePages) {
    const a = published(ctxFor(p.lang)).find(x => `${journalHome(p.lang)}${x.t[p.lang].slug}/` === p.path)!;
    assert.ok(a && !/[{}]/.test(a.t[p.lang].desc), p.path);
    assert.equal(unesc(/<p class="lead">([\s\S]*?)<\/p>/.exec(html(p))![1]), a.t[p.lang].desc, `${p.path}: the standfirst`);
  }
});

// ---------- T-B6 ----------
test('T-B6: every picture has its alt text; model pictures are marked as sewing ideas, the fabric picture as the fabric', () => {
  const media = new Map(cat.products.flatMap(p => p.variants.flatMap(v => (v.media || []).flatMap(m => [m, m.thumb, m.swatch].filter(Boolean).map(x => [x!.src, m.kind] as [string, string])))));
  for (const p of preview.pages) {
    const h = html(p), m = main(h), at = p.path, idea = T[p.lang]('card.idea'), fabric = T[p.lang]('card.photo');
    const ownImgs = [...noCards(m).matchAll(/<img\s[^>]*>/g)].map(x => x[0]);
    assert.ok(ownImgs.length >= (isIndex(p) ? all.length : 3), `${at}: ${ownImgs.length} pictures`);
    for (const img of ownImgs) {
      const alt = attr(img, 'alt'), src = attr(img, 'src')!;
      assert.ok(alt !== undefined && attr(img, 'width') && attr(img, 'height'), `${at}: alt and size on ${src}`);
      assert.ok(resolves(src), `${at}: ${src}`);
      const kind = media.get(src);
      assert.ok(kind, `${at}: ${src} is one of the catalogue's pictures`);
      if (alt === '') continue;   // a decorative copy inside a card whose title link names the article
      // fix round 1: the model alt names the garment shown ({garment}), so only the words around it are fixed
      if (kind === 'idea-model') assert.ok(T[p.lang]('alt.model').split('{garment}').every(part => unesc(alt!).includes(part)) && !alt!.includes('{garment}'), `${at}: model alt “${alt}”`);
      else assert.ok(unesc(alt!).endsWith(T[p.lang]('alt.photo')), `${at}: fabric alt “${alt}”`);
    }
    // an empty alt only on a link hidden from assistive technology
    for (const x of m.matchAll(/<a\s([^>]*)>\s*<img\s[^>]*alt=""/g)) assert.ok(x[1].includes('aria-hidden="true"'), `${at}: an unnamed picture link`);
    if (IDEA_BADGE) {
      // every model picture the Journal draws carries the mark (the same words as on the shop's cards)
      const marked = [...m.matchAll(/<(?:a|span) class="(?:j-arch|j-cw-bubble|j-card-media|j-buy-model)"[^>]*>\s*<img\s[^>]*>(<span class="j-mark">[^<]*<\/span>)?/g)];
      assert.ok(marked.length >= 1, `${at}: model pictures`);
      for (const x of marked) assert.equal(x[1], `<span class="j-mark">${idea}</span>`, `${at}: a model picture without its mark`);
    }
    if (!isIndex(p)) {
      assert.ok(m.includes(T[p.lang]('pdp.cutNotice') === 'pdp.cutNotice' ? '' : '') && /class="j-fig j-lead"[\s\S]*?<small>[^<]{20,}<\/small>/.test(m), `${at}: the unsewn notice sits under the lead picture`);
      if (m.includes('class="j-fabric"')) assert.ok(m.includes(`<span class="j-real">${fabric}</span>`), `${at}: the fabric picture is labelled “${fabric}”`);
    }
  }
  // a print guide shows the fabric's own picture and every colourway
  for (const a of all.filter(x => x.kind === 'print')) {
    const m = main(read(`fr/${JSEG.fr}/${a.t.fr.slug}/index.html`)), prod = cat.products.find(x => x.designId === PRINTS.find(d => d.key === a.print)!.designId)!;
    assert.ok(m.includes('class="j-fabric"'), `${a.id}: the fabric picture`);
    assert.equal((m.match(/class="j-cw"/g) || []).length, prod.variants.length, `${a.id}: every colourway`);
  }
});

// ---------- T-B7 ----------
test('T-B7: an article page is light and brings one small script of its own, for its buy boxes only', () => {
  const gz = (f: string) => gzipSync(readFileSync(join(OUT, f))).length;
  const shop = read('fr/index.html'), scripts = (h: string) => [...h.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1].replace(/\?.*$/, '')).sort();
  const css = gz('css/journal.css');
  assert.ok(css < 6 * 1024, `journal.css is ${css} bytes compressed`);
  for (const p of preview.pages) {
    const h = html(p), at = p.path;
    // the shop's scripts, plus the Journal's one module on a page that sells fabrics (client/journal.ts)
    const own = `/js/${meta.version}/client/journal.js`, buys = main(h).includes('data-jbuy');
    assert.deepEqual(scripts(h).filter(s => s !== own), scripts(shop), `${at}: only the shop's scripts`);
    assert.equal(scripts(h).includes(own), buys, `${at}: the buy script exactly where fabrics are sold`);
    // 2.5 KB since fix round 4 (the garment chips « Robe / Jupe / Blouse et chemise » in every buy box; 2 KB before)
    if (buys) assert.ok(gz(own.slice(1)) < 2.5 * 1024, `${at}: client/journal.js is small`);
    const sheets = [...h.matchAll(/<link rel="stylesheet" href="(\/[^"]+)"/g)].map(m => m[1].replace(/\?.*$/, ''));
    assert.deepEqual(sheets.filter(s => !shop.includes(`href="${s}`)), ['/css/journal.css'], `${at}: one stylesheet more than a shop page`);
    assert.doesNotMatch(main(h), /<script|<style|\son[a-z]+="|style="[^"]*url\(/, `${at}: no inline script, style block or handler in the Journal's part`);
    const eager = [...main(h).matchAll(/<img\s[^>]*>/g)].map(m => m[0]).filter(i => !i.includes('loading="lazy"'));
    assert.ok(eager.length <= 1, `${at}: ${eager.length} eager pictures`);
    if (eager.length) assert.ok(eager[0].includes('fetchpriority="high"') && eager[0].includes('srcset='), `${at}: the lead picture is the LCP candidate`);
    const htmlGz = gzipSync(Buffer.from(h)).length;
    assert.ok(htmlGz < 40 * 1024, `${at}: HTML is ${htmlGz} bytes compressed`);
    // HTML, both stylesheets, the shop's script and the eager picture, compressed: far under the 250 KB of the plan
    const first = htmlGz + css + gz('css/site.css') + scripts(h).reduce((n, s) => n + gz(s.slice(1)), 0) + eager.reduce((n, i) => n + statSync(join(OUT, attr(i, 'src')!.slice(1))).size, 0);
    assert.ok(first < 250 * 1024, `${at}: ${first} bytes before the first tap`);
  }
});

// ---------- T-B11 ----------
test('T-B11: the fabrics in each article are shown big and sold in one tap, with the product page\'s own length and price', () => {
  const SZ = ['S', 'M', 'L', 'XL', 'XXL'] as const;
  // the product page's rule (core/atelier.ts orderCm on the storefront), recomputed here from the calculator
  const order = (p: ProductPublic, g: string, z?: string) => { const r = calculate({ project: g as CalcInput['project'], fabricWidthCm: p.widthCm, ...(g !== 'skirt' && z ? { garmentSize: z as CalcInput['garmentSize'] } : {}) }); return Math.max(p.minCm, Math.ceil(r.buyCm / p.incCm) * p.incCm); };
  const kinds = new Map(cat.products.flatMap(p => p.variants.flatMap(v => (v.media || []).flatMap(m => [m, m.thumb].filter(Boolean).map(x => [x!.src, m.kind] as [string, string])))));
  let boxes = 0;
  for (const p of articlePages) {
    const h = html(p), m = main(h), at = p.path, intl = LANGS[p.lang].intl;
    const EUR = (minor: number) => money(minor, 'EUR', intl), M = (cm: number) => meterFormat(intl).format(cm / 100);
    const list = [...m.matchAll(/<li class="j-buy" id="jb-([^"]+)">([\s\S]*?)<\/li>(?=<li class="j-buy"|<\/ul>)/g)];
    assert.ok(list.length >= 2 && list.length <= 4, `${at}: ${list.length} fabrics to buy`);
    // the jump link of the head leads to them
    assert.match(m, /<p class="j-jump"><a href="#(j-tissus(?:-in)?)">/, `${at}: the jump link`);
    assert.ok(m.includes(`id="${/<p class="j-jump"><a href="#([^"]+)"/.exec(m)![1]}"`), `${at}: the jump link's target`);
    for (const [, id, box] of list) {
      const prod = cat.products.find(x => x.id === id)!;
      assert.ok(prod && prod.real, `${at}: ${id} is a real fabric`);
      // the two pictures: the sewing idea (marked) and the fabric itself (labelled), both the catalogue's, never a roll crop
      const model = /<img data-jimg="model" src="([^"]+)"/.exec(box)?.[1], photo = /<img data-jimg="photo" src="([^"]+)"/.exec(box)?.[1];
      assert.equal(kinds.get(model!), 'idea-model', `${at} ${id}: the sewing idea`);
      assert.equal(kinds.get(photo!), 'photo', `${at} ${id}: the fabric picture is the colourway's product picture`);
      assert.ok(box.includes(`<span class="j-mark">${T[p.lang]('card.idea')}</span>`) === IDEA_BADGE, `${at} ${id}: the sewing idea's mark`);
      assert.ok(box.includes(`<span class="j-real">${T[p.lang]('card.photo')}</span>`), `${at} ${id}: the fabric's label`);
      // a colourway chooser with every colourway of the fabric, the shown one checked
      const radios = [...box.matchAll(/<input type="radio" name="v" value="([^"]+)"([^>]*)>/g)];
      assert.deepEqual(radios.map(r => r[1]), prod.variants.map(v => v.id), `${at} ${id}: every colourway`);
      assert.equal(radios.filter(r => r[2].includes(' checked')).length, 1, `${at} ${id}: one colourway chosen`);
      for (const r of radios) { const v = prod.variants.find(x => x.id === r[1])!; assert.equal(attr(r[2], 'data-ppm'), String(v.priceMinor ?? prod.priceMinor), `${at} ${id}: price of ${v.id}`); assert.equal(kinds.get(unesc(attr(r[2], 'data-photo')!)), 'photo', `${at} ${id}: picture of ${v.id}`); }
      // price per metre, length and amount for the garment: the product page's own rule
      const shownV = prod.variants.find(v => v.id === radios.find(r => r[2].includes(' checked'))![1])!, ppm = shownV.priceMinor ?? prod.priceMinor;
      assert.ok(box.includes(`data-jppm>${EUR(ppm)}</strong>`), `${at} ${id}: price per metre`);
      const g = unesc(/<input type="hidden" name="g" value="([^"]+)">/.exec(box)![1]).replace('blouse', 'top');
      assert.ok(prod.uses.includes(g), `${at} ${id}: ${g} is a use the owners ticked`);
      const opts = [...box.matchAll(/<option value="([A-Z]+)" data-cm="(\d+)"/g)];
      if (g === 'skirt') assert.equal(opts.length, 0, `${at} ${id}: a gathered skirt has no size`);
      else assert.deepEqual(opts.map(o => [o[1], Number(o[2])]), SZ.map(z => [z, order(prod, g, z)]), `${at} ${id}: length by size`);
      const cm = order(prod, g, g === 'skirt' ? undefined : 'M');
      assert.ok(box.includes(`data-jlen>${M(cm)}</span>`) && box.includes(`data-jamt>${EUR(lineTotal(ppm, 'm', cm))}</span>`), `${at} ${id}: length and amount (${M(cm)})`);
      assert.ok(box.includes(`<bdi>${M(cm)}</bdi>`) && box.includes('data-jadd>'), `${at} ${id}: the button names the length`);
      assert.equal(attr(/<input type="hidden" name="cm"[^>]*>/.exec(box)![0], 'value'), String(cm));
      // without the script the form opens the fabric's page; with it the button adds that length
      assert.equal(unesc(attr(/<form class="j-buy-form"[^>]*>/.exec(box)![0], 'action')!), path(p.lang, 'fabric', cat.paths[`${p.lang}:${prod.id}`]), `${at} ${id}: the form's page`);
      assert.ok(resolves(unesc(attr(/<form class="j-buy-form"[^>]*>/.exec(box)![0], 'data-cart')!)), `${at} ${id}: the basket's page`);
      boxes++;
    }
    // the structured data names the fabrics it offers
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(x => JSON.parse(x[1])).find(x => x['@type'] === 'Article');
    assert.ok(ld && ld.headline && ld.image?.length && ld.datePublished && ld.author && ld.publisher, `${at}: Article`);
    assert.deepEqual(new Set(ld.mentions.map((x: { url: string }) => x.url.replace(meta.base, ''))), new Set(list.map(([, id]) => path(p.lang, 'fabric', cat.paths[`${p.lang}:${id}`]))), `${at}: the fabrics it mentions`);
  }
  assert.ok(boxes >= articlePages.length * 2, `${boxes} buy boxes checked`);
  // the script does what the page promises: one module, the cart's own add, no other storage key than the basket and the size
  const js = readFileSync('src/client/journal.ts', 'utf8');
  assert.match(js, /cart\.add\(/); assert.doesNotMatch(js, /fetch\(|innerHTML/);
});

// ---------- T-B9 ----------
// Owner's order of 10 Dec 2026 (« fabric first, everywhere »): a picture that shows a fabric shows the fabric first; the
// pictures that illustrate a sewing idea (the article's lead and figures, the article cards) stay the model.
test('T-B12: the fabrics to buy and the colourways show the fabric first, the sewing idea in its bubble; sewing-idea figures stay', () => {
  const kinds = new Map(cat.products.flatMap(p => p.variants.flatMap(v => (v.media || []).flatMap(m => [m, m.thumb].filter(Boolean).map(x => [x!.src, m.kind] as [string, string])))));
  let cws = 0;
  for (const p of articlePages) {
    const m = main(html(p)), at = p.path, idea = T[p.lang]('card.idea');
    for (const [, box] of m.matchAll(/<div class="j-buy-pics">([\s\S]*?)<\/div>/g)) {
      const f = box.indexOf('class="j-buy-fabric"'), mo = box.indexOf('class="j-buy-model"');
      assert.ok(f >= 0, `${at}: the fabric to buy is shown`);
      if (mo >= 0) assert.ok(f < mo, `${at}: the fabric before its sewing idea`);
    }
    for (const [, li] of m.matchAll(/<a class="j-cw"[^>]*>([\s\S]*?)<\/a>/g)) {
      cws++;
      const big = /^<span class="j-cw-fabric"><img src="([^"]+)"/.exec(li);
      assert.ok(big, `${at}: a colourway starts with its fabric: ${li.slice(0, 120)}`);
      assert.equal(kinds.get(big![1]), 'photo', `${at}: the colourway's fabric picture`);
      const b = /<span class="j-cw-bubble"><img src="([^"]+)"[^>]*>(<span class="j-mark">[^<]*<\/span>)?<\/span>/.exec(li);
      if (b) { assert.equal(kinds.get(b[1]), 'idea-model', `${at}: the bubble is the sewing idea`); if (IDEA_BADGE) assert.equal(b[2], `<span class="j-mark">${idea}</span>`); }
    }
    // the lead picture illustrates the article's sewing idea: it stays the model, marked
    const lead = /<figure class="j-fig j-lead"><a class="j-arch"[^>]*><img src="([^"]+)"/.exec(m);
    if (lead) assert.equal(kinds.get(lead[1]), 'idea-model', `${at}: the lead stays a sewing idea`);
    // but a shared link shows the fabric (finisher review of 10 Dec 2026: « fabric first » for og:image, as on the product page)
    const og = /<meta property="og:image" content="https:\/\/[^/]+([^"]+)"/.exec(html(p))?.[1];
    if (lead && og) assert.equal(kinds.get(og), 'photo', `${at}: og:image is the fabric ${og}`);
  }
  assert.ok(cws > 20, `${cws} colourways checked`);
});

test('T-B9: the plug-in keeps contract C3 (label, home, cards, cards for a product, emit)', () => {
  assert.deepEqual(Object.keys(journalLabel).sort(), [...LANG_LIST].sort());
  for (const l of LANG_LIST) { assert.equal(journalHome(l), `/${l}/${JSEG[l]}/`); assert.ok(resolves(journalHome(l))); assert.ok(journalLabel[l].length > 3); }
  const isCard = (c: ReturnType<typeof journalCards>[number], l: Lang) => {
    assert.ok(typeof c.id === 'string' && c.title.length > 10 && c.excerpt.length > 40 && Number.isInteger(c.minutes) && c.minutes >= 1, c.id);
    assert.match(c.date, /^\d{4}-\d\d-\d\d$/); assert.ok(c.href.startsWith(journalHome(l)) && resolves(c.href), c.href);
    assert.ok(c.image && resolves(c.image.src) && c.image.w > 0 && c.image.h > 0 && c.image.alt.length > 10 && typeof c.image.idea === 'boolean', `${c.id}: image`);
    assert.doesNotMatch(c.image!.alt, AI_IMAGE_LABEL);
  };
  for (const l of LANG_LIST) { const cards = journalCards(ctxFor(l)); assert.equal(cards.length, 3, l); cards.forEach(c => isCard(c, l)); }
  assert.equal(journalCards(fr, 1).length, 1); assert.equal(journalCards(fr, 99).length, all.length);
  // the article of the season leads while its window is open, and steps back after it
  const season = all.find(a => a.kind === 'season' && a.featured)!;
  assert.equal(journalCards(ctxFor('fr', '2026-12-03'))[0].id, season.id);
  assert.notEqual(journalCards(ctxFor('fr', '2027-02-10'))[0].id, season.id);
  assert.equal(all.find(a => a.id === journalCards(ctxFor('fr', '2027-02-10'))[0].id)!.kind, 'core');
  // a product the Journal has no print for still gets the core articles; a sample fabric too
  const cards = journalForProduct({ ...cat.products[0], designId: 'none', name: { fr: 'Autre' }, real: true } as ProductPublic, fr);
  assert.deepEqual(cards.map(c => c.id), ['entretien', 'metrage']);
  // the peach-skin care article is never the care guide of another family (fixer round, 10 Dec 2026)
  assert.equal(cat.products[0].type, 'peach');
  for (const family of ['popeline', 'satin', 'velours']) assert.deepEqual(journalForProduct({ ...cat.products[0], designId: 'none', name: { fr: 'Autre' }, family, real: true } as ProductPublic, fr).map(c => c.id), ['metrage', 'robe'], family);
  // a guide exists only while its print is sold: with an empty catalogue no guide, and no dead link to one
  const empty = published({ products: [] });
  assert.ok(empty.length >= 4 && empty.every(a => !a.print));
  // emit: one index and every article per language, six alternates each, the stylesheet written once
  const emitted: { path: string; lang: Lang; alts: string[]; index?: boolean; lastmod?: string }[] = [], written: string[] = [];
  const r = emitJournal({ langs: LANG_LIST, ctxFor: l => ctxFor(l), write: p => { written.push(p); },
    emit: (p, h, lang, alternates, index, _images, lastmod) => { assert.ok(h.startsWith('<!doctype html>') || h.startsWith('<!DOCTYPE html>')); emitted.push({ path: p, lang, alts: Object.keys(alternates), index, lastmod }); } });
  assert.equal(r.pages, LANG_LIST.length * (all.length + 1)); assert.equal(emitted.length, r.pages);
  assert.deepEqual(written, ['css/journal.css']);
  for (const e of emitted) { assert.deepEqual(e.alts.sort(), [...LANG_LIST].sort(), e.path); assert.equal(e.index, true); assert.match(e.lastmod || '', /^\d{4}-\d\d-\d\d$/); assert.ok(e.path.startsWith(journalHome(e.lang))); }
  assert.equal(new Set(emitted.map(e => e.path)).size, emitted.length, 'one address per page');
  // a build limited to some languages links only to those
  const two: string[][] = [];
  emitJournal({ langs: ['fr', 'en'], ctxFor: l => ctxFor(l), write: () => {}, emit: (_p, _h, _l, alternates) => { two.push(Object.keys(alternates)); } });
  assert.ok(two.every(a => a.join() === 'fr,en'));
});

// ---------- T-B10 ----------
test('T-B10: the Journal edits no file of another package', () => {
  // a statement about the branch omega/b: on an integration branch the same comparison would list the other packages' files
  const git = (...a: string[]) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return null; } };
  if (git('rev-parse', '--abbrev-ref', 'HEAD') === 'omega/b' && git('rev-parse', '--verify', '--quiet', 'feature/lisiavelle-rebuild') !== null) {
    const changed = (git('diff', '--name-only', 'feature/lisiavelle-rebuild...HEAD') || '').split('\n').filter(Boolean);
    const mine = /^(?:src\/journal\/|src\/client\/journal\.ts$|scripts\/build-journal\.ts$|tests\/journal[\w.-]*\.(?:ts|mjs)$|docs\/PLAN_OMEGA_B\.md$)/;
    assert.ok(changed.length > 0, 'the comparison with the feature branch lists the Journal');
    assert.deepEqual(changed.filter(f => !mine.test(f)), []);
  }
  // and the Journal reads nothing from the old guides data (the storefront deletes it)
  for (const f of ['index.ts', 'render.ts', 'links.ts', 'figures.ts', 'guide.ts', 'prints.ts', 'schema.ts', 'i18n.ts', 'diagrams.ts', 'blocks.ts'])
    assert.doesNotMatch(readFileSync(`src/journal/${f}`, 'utf8'), /data\/guides/, f);
});
