// Static build: data + templates -> dist/. Zero dependencies (TypeScript is stripped by Node itself).
import { cutRule, maxCutCm } from '../src/core/cut.ts';
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync, existsSync, cpSync } from 'node:fs';
import { join, dirname, relative, extname, resolve, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { shipJs } from './ship-js.ts';
import { createHash } from 'node:crypto';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import { LANG_LIST, LANGS, PLANNED } from '../src/core/i18n.ts';
import { loadCatalog, T, DICTS } from '../src/data/load.ts';
import { seedDb, DEMO_TODAY, newIn } from '../src/data/business.ts';
import { emptyDb, withoutDemo } from '../src/core/db.ts';
import { newestOnly, publicCatalog, productSlug } from '../src/core/catalog.ts';
import { effective, isOffer, offerLabel, pctFor, publicOffers } from '../src/core/offers.ts';
import { swatchSvg } from '../src/core/swatch.ts';
import { BRAND } from '../src/config/brand.ts';
import { demoNote } from '../src/config/demo-note.ts';
import { FALLBACK_RATES, MARKETS } from '../src/config/markets.ts';
import { cleanPublic, DEFAULT_DELIVERY } from '../src/core/shipping.ts';
import type { ShopDelivery } from '../src/core/atelier.ts';
import { path, MAT_SLUG, USE_SLUG, MATERIALS, USES, seg } from '../src/config/routes.ts';
import * as V from '../src/views/site.ts';
import { GUIDES } from '../src/data/guides.ts';
import { adminHtml, adminManifest } from '../src/views/admin-shell.ts';
import { screenHtml } from '../src/views/screen.ts';
import { designToProduct, bakedMediaUrl, type PublishedDesign } from '../src/core/design.ts';
import { publicFacts, publicFamilyNames } from '../src/worker/private-material.ts';
import { OLD_FAMILY_SLUGS, fabricFamily, familyPublicName, familyPublicSlug, isPublicFamily, publicFamiliesIn } from '../src/core/fabric-family.ts';
import { parseShopSettings, shopState } from '../src/core/shop-settings.ts';
import { markupOf, parisDay } from '../src/core/pricing.ts';
import { xmasAsOffer } from '../src/core/xmas.ts';
import { clearanceAsOffers, clearanceIndexable, clearanceShown, parsePublicClearance } from '../src/core/clearance.ts';
import { panelSecs } from '../src/core/atelier.ts';
import { staffHtml, staffManifest } from '../src/views/staff.ts';
import { PIXEL_CSP } from '../src/core/meta.ts';

const arg = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const MODE = arg('mode', process.env.SITE_MODE || 'demo') as 'demo' | 'production';
const REAL = arg('catalogue', 'demo') === 'real';
// the live shop (owner, 18 Dec 2026: make it real): no sample fabric, simulated back end, made-up business or demo date
const PROD = MODE === 'production';
// texts that only the demonstration shop shows (its simulated orders, account, newsletter and sample fabrics): a production
// build's language files leave them out
const DEMO_KEYS = ['demo', 'at.demo', 'news.ok', 'co.demoPay', 'co.pay', 'done.title', 'done.text', 'c.handoffOk', 'card.sample', 'card.sampleTitle', 'tryon.samples', 'acc.demo', 'acc.deleted', 'sample.off', 'sample.offList'];
const OUT = arg('out', 'dist');
const BASE = (process.env.SITE_URL || BRAND.siteUrl).replace(/\/$/, '');
const ROOT = process.cwd();
//   --today=YYYY-MM-DD    the Paris day the prices are baked for (tests; default today in Paris)
const today = (a => /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : parisDay())(process.argv.find(x => x.startsWith('--today='))?.slice(8) || '');
// the day the shop's own content is dated (footer year, sitemap, guides, catalogue): a demo keeps its fixed story day
const CONTENT_DAY = REAL || PROD ? today : DEMO_TODAY;
const t0 = performance.now();
rmSync(OUT, { recursive: true, force: true });
const w = (p: string, s: string | Buffer) => { const f = join(OUT, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); };

// ---------- data ----------
// production: the shop's real fabrics only, with the « Nouveautés » collection (no made-up business, offer or sample)
const db = REAL || PROD ? emptyDb({ feePct: 150, feeFixedMinor: 25, shipCostMinor: 520, freeShippingMinor: 8000, costing: 'roll' }) : seedDb(loadCatalog());
if (PROD) db.collections = [newIn()];
// ---------- the owner's real fabrics first (baked by scripts/pull-real.ts into .real/), then the sample fabrics ----------
//   --real=<dir>           real catalogue folder (default .real when it exists; under node --test or LINORE_FIXTURES=1 tests/fixtures/real; none = samples only)
//   --samples=on|off       overrides the owner's switch shop_settings.samplesOnShop (off: no sample page, card, sitemap entry,
//                          search entry or advisor line at all)
//   --sample-models=<dir>  AI model images for the sample fabrics (index.json + files; default: the private media folder)
// under `node --test` (or LINORE_FIXTURES=1, the browser journeys) the default is the test fixtures, never the shop's own
// pulled rows: tests do not depend on what the live database holds today (release 10 Dec 2026)
const REAL_DIR = arg('real', process.env.NODE_TEST_CONTEXT || process.env.LINORE_FIXTURES === '1' ? 'tests/fixtures/real' : existsSync('.real/catalogue.json') ? '.real' : 'none');
type RealCat = { version?: number; settings?: unknown; settingsUpdated?: string; flags?: unknown; designs: PublishedDesign[]; /** fabrics under cost that keep their normal price at Christmas (scripts/pull-real.ts) */ xmasSkip?: string[];
  /** the Déstockage as the shop applies it on the day of the pull, vetted by scripts/pull-real.ts with the Worker's rule */ clearance?: unknown;
  /** when the owner removed the demonstration data (scripts/pull-real.ts, D1 demo_removals) */ demoRemovedAt?: string };
const realCat: RealCat | null = !REAL && REAL_DIR !== 'none' && existsSync(join(REAL_DIR, 'catalogue.json')) ? JSON.parse(readFileSync(join(REAL_DIR, 'catalogue.json'), 'utf8')) : null;
const settings = parseShopSettings(realCat?.settings ?? realCat?.flags ?? null);
// the owner's public family names, never one that names the private material (the server refuses them: src/worker/shop.ts)
settings.families = publicFamilyNames(settings.families);
if (!settings.families) delete settings.families;
if (arg('samples', '')) settings.samplesOnShop = arg('samples', '') !== 'off';
// the Christmas price (core/xmas.ts) on the day of the build: pages, structured data and the catalogue carry it, with the
// normal price kept apart (never shown) so every browser, the basket and the server give the normal price back after it
const XMAS_SKIP = Array.isArray(realCat?.xmasSkip) ? realCat!.xmasSkip.filter(x => typeof x === 'string') : [];
const xmasOffer = xmasAsOffer(settings.xmasPrice, markupOf(settings), XMAS_SKIP);
// the Déstockage (core/clearance.ts, Owner's order of 10 Dec 2026): the vetted list baked by scripts/pull-real.ts; it wins over
// the Christmas price for its fabrics, and the browser follows the owner's changes live (client/shop-state.ts)
// (their facts as anything public is made from them: the Peach fabrics' material by its neutral key, src/worker/private-material.ts)
const realDesigns = (realCat?.designs || []).map(d => designToProduct(publicFacts(d), bakedMediaUrl, today, db.settings.newDays ?? 28, markupOf(settings))).filter((p): p is ProductPublic => !!p);
// A crossed-out price allowed on the day of the pull (`was`) is not baked: a static page would keep it past its 30 days until
// the next deploy; the browser adds it from the live shop state (finisher review of 10 Dec 2026)
const CLEARANCE = (parsePublicClearance(realCat?.clearance) || []).filter(e => realDesigns.some(p => p.id === e.id)).map(({ was: _was, ...e }) => e);
const realPub = newestOnly(realDesigns.map(p => effective(p, [...clearanceAsOffers(CLEARANCE), ...xmasOffer], today)));
// at least one fabric really sells at the Christmas price today (its cost checked, research-4dec/CHRISTMAS_PRICE.md): then the
// prices say « TTC », the price terms show, and there is no Christmas countdown; none: the browser gets no Christmas price at all
const XMAS_LIVE = realPub.some(p => p.normalMinor !== undefined);
const samplePub: ProductPublic[] = publicCatalog(db.products, db.rolls, db.settings.lowStockCm, db.settings.newDays ?? 28).map(p => ({ ...effective(p, db.collections, today), sample: true as const }));
// model images for the sample fabrics (shown exactly like the real ones), when the private folder has them
const SAMPLE_MODELS = arg('sample-models', process.env.LINORE_SAMPLE_MODELS || 'D:/projects/linore-private-media/sample-models');
type SampleModel = { productId: string; variantId: string; display: { file: string; w: number; h: number }; thumb: { file: string; w: number; h: number } };
const sampleModels: { from: string; to: string }[] = [];
if (!REAL && !PROD && existsSync(join(SAMPLE_MODELS, 'index.json'))) {
  const safe = (f: string | undefined) => !!f && /^[\w.-]+\.(webp|jpe?g|png)$/i.test(f) && existsSync(join(SAMPLE_MODELS, f));
  for (const e of JSON.parse(readFileSync(join(SAMPLE_MODELS, 'index.json'), 'utf8')) as SampleModel[]) {
    const p = samplePub.find(x => x.id === e.productId), v = p?.variants.find(x => x.id === e.variantId);
    if (!p || !v || !safe(e.display?.file) || !safe(e.thumb?.file) || v.media?.length) continue;
    const name = (f: string, k: string) => `sm-${v.id}-${k}${extname(f).toLowerCase()}`;
    sampleModels.push({ from: e.display.file, to: name(e.display.file, 'display') }, { from: e.thumb.file, to: name(e.thumb.file, 'thumb') });
    v.media = [{ kind: 'idea-model', src: `/media/${name(e.display.file, 'display')}`, w: e.display.w, h: e.display.h, thumb: { src: `/media/${name(e.thumb.file, 'thumb')}`, w: e.thumb.w, h: e.thumb.h } },
      { kind: 'drawing', src: `/img/sw/${v.id}.svg`, w: 400, h: 400 }];
    p.cover = 'model';
  }
  for (const p of samplePub) if (p.variants.some(v => v.media)) p.defaultVariant = (p.variants.find(v => v.media && v.stock !== 'out') || p.variants.find(v => v.media))!.id;
}
// ---------- delivery (contract C2): the owners' table as baked by scripts/pull-real.ts, else the defaults, unconfirmed ----------
// `confirmed` is the owners' tick "delivery prices confirmed"; while it is not true no postage figure is drawn on the shop.
const deliveryRaw = REAL_DIR !== 'none' && existsSync(join(REAL_DIR, 'delivery.json')) ? JSON.parse(readFileSync(join(REAL_DIR, 'delivery.json'), 'utf8')) as { prices?: unknown; confirmed?: unknown } : null;
const deliveryClean = deliveryRaw ? cleanPublic(deliveryRaw, MARKETS.filter(m => m.active).map(m => m.country)) : DEFAULT_DELIVERY;
const delivery: ShopDelivery = { ...deliveryClean, confirmed: deliveryClean !== DEFAULT_DELIVERY && deliveryRaw?.confirmed === true };
// Owner's rule (4 Dec 2026): whole metres, 1 m to 30 m a fabric, or less when the owners lowered it (core/cut.ts)
const pub: ProductPublic[] = [...realPub, ...(settings.samplesOnShop ? samplePub : [])].map(p => cutRule(p, maxCutCm(settings.maxMetres)));
const slugs = new Map<string, string>();
for (const l of LANG_LIST) {
  const used = new Set<string>();
  for (const p of pub) { let s = productSlug(p, l); if (used.has(s)) s = `${s}-${p.id}`; used.add(s); slugs.set(`${l}:${p.id}`, s); }
}
const productPath = (p: ProductPublic, l: Lang) => path(l, 'fabric', slugs.get(`${l}:${p.id}`));
let rates = FALLBACK_RATES;
try {
  const r = await fetch('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,GBP', { signal: AbortSignal.timeout(6000) });
  if (r.ok) { const j = await r.json() as { date: string; rates: { USD: number; GBP: number } }; rates = { date: j.date, USD: j.rates.USD, GBP: j.rates.GBP, source: 'ECB via frankfurter.dev' }; }
} catch { /* offline: fallback rate, its date is shown */ }
// every switched-on collection gets its page; dates only decide when it shows in the menu (the browser checks the day)
const activeCollections = db.collections.filter(c => c.active).sort((a, b) => a.order - b.order);
const inCollection = (id: string) => {
  const c = db.collections.find(x => x.id === id);
  if (id === 'nouveautes') return pub.filter(p => p.isNew);
  if (c && isOffer(c)) { const f = c.featured || []; return pub.filter(p => !p.real && pctFor(c, { ...p, priceMinor: p.offer ? p.compareAtMinor! : p.priceMinor }) > 0).sort((a, b) => (f.includes(a.id) ? f.indexOf(a.id) : 99) - (f.includes(b.id) ? f.indexOf(b.id) : 99)); }
  return pub.filter(p => p.collections.includes(id));
};

// ---------- scripts and styles ----------
const SRC_DIRS = ['src/core', 'src/client', 'src/i18n', 'src/config', 'src/views'];
const hash = createHash('sha256');
const compiled: [string, string][] = [];
for (const dir of [...SRC_DIRS, 'src/data']) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter(x => x.endsWith('.ts') && (dir !== 'src/data' || x === 'guides.ts'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    // shipped without the source's types and comments, the code untouched and checked (scripts/ship-js.ts; under node --test
    // the check runs once per file in tests/ship-js.test.ts instead of in every test build)
    let js = shipJs(src, join(dir, f), undefined, !process.env.NODE_TEST_CONTEXT);
    js = js.replace(/(from\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3').replace(/(import\(\s*['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3')
      // a bare side-effect import too (« import './x.ts' »): without it the browser asks for a .ts file and gets a 404
      .replace(/(\bimport\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3');
    compiled.push([`${dir.replace('src/', '')}/${f.replace(/\.ts$/, '.js')}`, js]);
    hash.update(js);
  }
}
// carriage returns first: a Windows checkout (CRLF) must give the same stylesheet bytes as any other (T-S17)
const css = (f: string) => readFileSync(f, 'utf8').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s+/g, '\n').replace(/\n{2,}/g, '\n');
const siteCss = css('src/styles/site.css'), adminCss = existsSync('src/styles/admin.css') ? css('src/styles/admin.css') : '', screenCss = css('src/styles/screen.css'), staffCss = css('src/styles/staff.css');
hash.update(siteCss + adminCss + screenCss + staffCss);
const VERSION = hash.digest('hex').slice(0, 10);
// production: only the modules the pages can load (shop, back office, TV and staff app), never the demonstration's
// in-browser server, its back-office sandbox or its demo-data tools; the language files without the demo-only texts
// (owner, 18 Dec 2026: nothing simulated on the live site)
const DEMO_ONLY = ['client/backend.js', 'client/admin-sandbox.js', 'client/admin-fr-demo.js', 'client/admin-demo.js', 'client/admin-label.js', 'core/real-sandbox.js'];
const shipped = (() => {
  if (!PROD) return compiled;
  const byPath = new Map(compiled), seen = new Set<string>();
  // client/journal.js is named by the blog articles' own pages (journal/render.ts), not imported by site.js
  const todo = ['client/site.js', 'client/admin.js', 'client/screen.js', 'client/staff-app.js', 'client/staff-sw.js', 'client/admin-sw.js', 'client/journal.js', ...compiled.map(([p]) => p).filter(p => p.startsWith('i18n/'))];
  while (todo.length) {
    const p = todo.pop()!;
    if (seen.has(p) || DEMO_ONLY.includes(p) || !byPath.has(p)) continue;
    seen.add(p);
    for (const m of byPath.get(p)!.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+?\.js)\1/g)) todo.push(posix.join(posix.dirname(p), m[2]));
  }
  return compiled.filter(([p]) => seen.has(p)).map(([p, js]): [string, string] => {
    const l = /^i18n\/([a-z]{2})\.js$/.exec(p)?.[1] as Lang | undefined;
    return l && DICTS[l] ? [p, `export default ${JSON.stringify(Object.fromEntries(Object.entries(DICTS[l]).filter(([k]) => !DEMO_KEYS.includes(k))))};\n`] : [p, js];
  });
})();
for (const [p, js] of shipped) w(`js/${VERSION}/${p}`, js);
w('js/root.js', shipJs(readFileSync('src/root.js', 'utf8'), 'src/root.js', undefined, !process.env.NODE_TEST_CONTEXT));
w('css/site.css', siteCss);
if (adminCss) w('css/admin.css', adminCss);
w('css/screen.css', screenCss);
w('css/staff.css', staffCss);

// ---------- images ----------
// the sample fabrics' drawings are written even when the shop hides them: the back office's demonstration inventory shows them
for (const p of settings.samplesOnShop ? pub : [...pub, ...samplePub]) for (const v of p.variants) w(`img/sw/${v.id}.svg`, swatchSvg({ id: v.id, pattern: p.pattern, type: p.type, hex: v.hex, hex2: v.hex2, scaleCm: p.scaleCm, sheen: p.sheen, opacity: p.opacity }));
w('img/studio-poster.svg', readFileSync('src/assets/studio-poster.svg', 'utf8'));
// real photos and AI images (named by photo id: a new photo gets a new name, so browsers keep them for good)
if (realCat && existsSync(join(REAL_DIR, 'media'))) cpSync(join(REAL_DIR, 'media'), join(OUT, 'media'), { recursive: true });
for (const m of sampleModels) w(`media/${m.to}`, readFileSync(join(SAMPLE_MODELS, m.from)));
if (existsSync('brand/out')) cpSync('brand/out', join(OUT, 'brand'), { recursive: true });
// the shop's two font files (self-hosted: no third-party host in the page or in the security policy)
for (const f of readdirSync('src/assets/fonts').filter(x => x.endsWith('.woff2'))) w(`fonts/${f}`, readFileSync(join('src/assets/fonts', f)));

// ---------- pages ----------
const urls: { lang: Lang; path: string; alternates: Partial<Record<Lang, string>>; lastmod: string; images?: string[]; xdefault?: string }[] = [];
V.setSprite(readFileSync('src/assets/icons.svg', 'utf8').replace(/<defs>[\s\S]*?<\/defs>/, '').replace(/<symbol id="/g, '<symbol id="i-').replace(/^<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">').replace(/\n/g, ''));
// the owner's switches as baked here (GET /api/shop-state gives the same view live); `u` is when he last saved them
const BAKED_STATE = shopState(settings, realCat?.version || 0, id => pub.some(p => p.id === id), typeof realCat?.settingsUpdated === 'string' ? realCat.settingsUpdated : undefined, today, XMAS_SKIP, XMAS_LIVE, CLEARANCE);
// the first script of every shop page applies them before the first paint (its hash is allowed in the CSP below)
const STATE_JS = V.stateScript(BAKED_STATE);
// plug-ins of other packages, loaded only when their file exists (contracts C3 and C4); a real error in one still fails the build
type EmitFn = (p: string, html: string, l: Lang, alternates: Partial<Record<Lang, string>>, index?: boolean, images?: string[], lastmod?: string) => void;
type JournalModule = { journalLabel: Record<Lang, string>; journalHome(l: Lang): string; journalCards(c: V.Ctx, limit?: number): V.JournalCard[]; journalForProduct(p: ProductPublic, c: V.Ctx, limit?: number): V.JournalCard[];
  emitJournal(api: { langs: Lang[]; ctxFor(l: Lang): V.Ctx; emit: EmitFn; write(path: string, content: string | Buffer): void }): { pages: number };
  journalRedirects?(): { fixed: string[]; splat: string[] } };
type FormsModule = { contactForm(c: V.Ctx): string; newsletterForm(c: V.Ctx): string; formsPrivacy(c: V.Ctx): string };
const plug = async <M>(file: string): Promise<M | null> => (!REAL && existsSync(file) ? await import(pathToFileURL(resolve(file)).href) as M : null);
// contract C5: the pages send the Atelier steps only to a Worker whose list of visit events knows them
const EVENTS2 = /'select_garment'/.test(readFileSync(join(ROOT, 'src/worker/visits.ts'), 'utf8'));
const journalMod = await plug<JournalModule>('src/journal/index.ts'), formsMod = await plug<FormsModule>('src/views/contact.ts');
const ctxs = new Map<Lang, V.Ctx>();
const ctxFor = (l: Lang): V.Ctx => {
  let c = ctxs.get(l);
  if (c) return c;
  c = { lang: l, t: T[l], mode: MODE, ...(MODE === 'demo' ? { demoLine: demoNote(l) } : {}), realCatalogue: REAL, base: BASE, products: pub, now: CONTENT_DAY, collections: activeCollections.filter(col => inCollection(col.id).length), productPath, version: VERSION, shop: settings, day: today, xmasLive: XMAS_LIVE, panelSecs: panelSecs(BAKED_STATE), stateJs: STATE_JS, delivery, events2: EVENTS2, dstShown: clearanceShown(settings.clearanceMenu, CLEARANCE.length) };
  const cx = c;
  if (journalMod) c.journal = { home: journalMod.journalHome(l), label: journalMod.journalLabel[l], cards: n => journalMod.journalCards(cx, n), forProduct: (p, n) => journalMod.journalForProduct(p, cx, n) };
  if (formsMod) c.forms = { contactForm: () => formsMod.contactForm(cx), newsletterForm: () => formsMod.newsletterForm(cx), formsPrivacy: () => formsMod.formsPrivacy(cx) };
  ctxs.set(l, c);
  return c;
};
/** The day a page that lists fabrics last changed: the newest of them (never before the shop's own content day). */
const newest = (ps: { createdAt: string }[]) => ps.reduce((d, p) => p.createdAt.slice(0, 10) > d ? p.createdAt.slice(0, 10) : d, CONTENT_DAY);
const emitted = new Set<string>(), famHomes = new Map<string, Record<Lang, string>>();
const emit: EmitFn = (p, html, l, alternates, index = true, images, lastmod = CONTENT_DAY) => {
  emitted.add(p);
  w(`${p.replace(/^\//, '')}index.html`, html.replace(/\/js\/client\/site\.js\?v=[^"]+/g, `/js/${VERSION}/client/site.js`).replace(/\/js\/root\.js\?v=[^"]+/g, '/js/root.js'));
  if (index) urls.push({ lang: l, path: p, alternates, lastmod, images });
};
const all = (fn: (l: Lang) => string) => Object.fromEntries(LANG_LIST.map(l => [l, fn(l)])) as Record<Lang, string>;
for (const l of LANG_LIST) {
  const c = ctxFor(l), t = T[l];
  if (REAL) {
    const i = all(x => path(x)), f = all(x => path(x, 'fabrics'));
    emit(i[l], V.realLanding(c, i, false), l, i, false);
    emit(f[l], V.realLanding(c, f, true), l, f, false);
    emit(path(l, 'fabric'), V.clientShell(c, 'fabric', t('pdp.about'), 'product-app'), l, {}, false);
    const privacy = all(x => path(x, 'legal'));
    emit(privacy[l], V.realPrivacy(c, privacy), l, privacy, false);
    for (const k of ['cart', 'checkout', 'account', 'search'] as const) emit(path(l, k), V.realLanding(c, {}, true), l, {}, false);
    w(`${l}/404.html`, V.notFound(c).replace(/\/js\/client\/site\.js\?v=[^"]+/g, `/js/${VERSION}/client/site.js`));
    continue;
  }
  const home = all(x => path(x));
  emit(path(l), V.home(c, home), l, home, true, undefined, newest(pub));
  const allF = all(x => path(x, 'fabrics'));
  // shop order in the page; the owner's starred fabrics lead it by CSS (baked, then live: see V.starCss and client/listing.ts)
  emit(allF[l], V.listing({ kind: 'all', key: 'all', title: t('at.h1'), intro: t('at.listLead'), products: pub, path: allF[l], alternates: allF }, c), l, allF, true, undefined, newest(pub));
  // the « Tissu » families (core/fabric-family.ts): a page each once a fabric is in it; a family takes its address over
  // from a material page of the same slug (Privmat, Velours, Viscose, Satin)
  const famPaths = new Set<string>();
  const names = settings.families;
  for (const f of publicFamiliesIn(pub, names)) {
    const ps = pub.filter(p => fabricFamily(p) === f.key), alts = all(x => path(x, 'fabrics', familyPublicSlug(f.key, x, names, f.typed)));
    LANG_LIST.forEach(x => famPaths.add(alts[x]));
    famHomes.set(f.key, alts);
    const name = familyPublicName(f.key, l, names, f.typed);
    emit(alts[l], V.listing({ kind: 'family', key: f.key, title: name, intro: t('fam.intro', { name }), products: ps, path: alts[l], alternates: alts }, c), l, alts, true, undefined, newest(ps));
  }
  for (const m of MATERIALS) {
    // a material whose fabrics all sit in a public family has no page of its own (its old address goes to the family)
    const ps = pub.filter(p => p.material === m);
    if (!ps.length || famPaths.has(path(l, 'fabrics', MAT_SLUG[m][l])) || ps.every(p => isPublicFamily(fabricFamily(p), names, p.familyName))) continue;
    const alts = all(x => path(x, 'fabrics', MAT_SLUG[m][x]));
    emit(alts[l], V.listing({ kind: 'material', key: m, title: t(`mat.${m}`), intro: t(`mat.${m}.d`), products: ps, path: alts[l], alternates: alts }, c), l, alts, true, undefined, newest(ps));
  }
  for (const u of USES) {
    const ps = pub.filter(p => p.uses.includes(u));
    if (!ps.length) continue;
    const alts = all(x => path(x, 'projects', USE_SLUG[u][x]));
    emit(alts[l], V.listing({ kind: 'use', key: u, title: ['dress', 'skirt', 'top', 'trousers'].includes(u) ? t(`at.listFor.${u}`) : t(`use.${u}`), intro: t(`use.${u}.d`), products: ps, path: alts[l], alternates: alts }, c), l, alts, true, undefined, newest(ps));
  }
  for (const col of activeCollections) {
    const ps = inCollection(col.id);
    if (!ps.length) continue;
    const alts = all(x => path(x, 'collections', col.id));
    emit(alts[l], V.listing({ kind: 'collection', key: col.id, title: offerLabel(col, l, t), intro: col.id === 'black-friday' ? t('card.was') : t('home.new'), products: ps, path: alts[l], alternates: alts }, c), l, alts, true, undefined, newest(ps));
  }
  for (const p of pub) {
    const alts = all(x => productPath(p, x));
    // real fabrics first: the owner's own prints that share a material, a pattern or a use, then the samples
    const near = (x: ProductPublic) => x.id !== p.id && x.material !== 'notions' && (x.material === p.material || x.pattern === p.pattern || x.uses.some(u => p.uses.includes(u)));
    const related = p.material === 'notions' ? pub.filter(x => x.isNew && x.material !== 'notions').slice(0, 4) : [...pub.filter(x => x.real && near(x)), ...pub.filter(x => !x.real && near(x))].slice(0, 4);
    const images = p.variants.some(v => v.media?.length) ? p.variants.flatMap(v => (v.media || []).filter(m => m.kind !== 'drawing').map(m => m.src)) : p.variants.map(v => `/img/sw/${v.id}.svg`);
    emit(alts[l], V.product(p, c, alts, related), l, alts, true, images, p.createdAt > CONTENT_DAY ? p.createdAt : CONTENT_DAY);
  }
  // the Déstockage page (Owner's order 3 of 10 Dec 2026): every real fabric's card baked, those in it shown; while it is empty
  // or the owner hides it, a short honest page out of search engines (noindex, no sitemap entry). It is always written, so a
  // fabric the owner puts in it shows there at once, without a deployment.
  const dstAlts = all(x => path(x, 'clearance')), dstIndex = clearanceIndexable(settings.clearanceMenu, CLEARANCE.length);
  emit(dstAlts[l], V.clearancePage(pub.filter(p => p.real), c, dstAlts, { ids: new Set(CLEARANCE.map(e => e.id)), indexable: dstIndex }), l, dstAlts, dstIndex);
  emit(path(l, 'search'), V.searchPage(c), l, all(x => path(x, 'search')), false);
  emit(path(l, 'studio'), V.studioPage(c), l, all(x => path(x, 'studio')));
  // the three old guides stay only while there is no Journal; with one, their addresses redirect to it (see _redirects)
  if (!journalMod) emit(path(l, 'guides'), V.guidesIndex(c), l, all(x => path(x, 'guides')));
  if (!journalMod && ['fr', 'en', 'es'].includes(l)) for (const g of GUIDES) emit(path(l, 'guides', g.slug[l]), V.guidePage(g, c), l, Object.fromEntries(Object.entries(g.slug).map(([k, s]) => [k, path(k as Lang, 'guides', s)])));
  emit(path(l, 'help'), V.helpPage(c), l, all(x => path(x, 'help')));
  emit(path(l, 'reviews'), V.reviewsPage(c), l, all(x => path(x, 'reviews')));
  emit(path(l, 'about'), V.aboutPage(c), l, all(x => path(x, 'about')));
  emit(path(l, 'legal'), V.legalPage(c), l, all(x => path(x, 'legal')), false);
  for (const [k, title, id] of [['cart', t('cart.title'), 'cart'], ['checkout', t('co.title'), 'checkout'], ['account', t('acc.title'), 'account']] as const)
    emit(path(l, k), V.clientShell(c, k, title, id), l, {}, false);
  emit(path(l, 'fabric'), V.clientShell(c, 'fabric', t('pdp.about'), 'product-app'), l, {}, false);
  w(`${l}/404.html`, V.notFound(c).replace(/\/js\/client\/site\.js\?v=[^"]+/g, `/js/${VERSION}/client/site.js`));
}
const journalPages = journalMod ? journalMod.emitJournal({ langs: [...LANG_LIST], ctxFor, emit, write: w }).pages : 0;
w('index.html', V.rootPage(ctxFor('fr')).replace(/\/js\/root\.js\?v=[^"]+/g, '/js/root.js'));
w('404.html', V.notFound(ctxFor('fr')).replace(/\/js\/client\/site\.js\?v=[^"]+/g, `/js/${VERSION}/client/site.js`));
w('admin/index.html', adminHtml(VERSION, REAL, MODE === 'production'));
// the back office on a phone's Home Screen and its order notifications: manifest and a service worker scoped to /admin/
w('admin/manifest.webmanifest', adminManifest());
w('admin/sw.js', compiled.find(([p]) => p === 'client/admin-sw.js')![1].replace("'__VERSION__'", `'${VERSION}'`));
// the workshop TV (private: noindex, never linked from the shop): /display/<TV link> and /display (served by the Worker
// from this file with private headers), and the older /atelier/ address
w('atelier/index.html', screenHtml(VERSION, MODE === 'production'));
w('display/index.html', screenHtml(VERSION, MODE === 'production'));
// the staff phone app: page, manifest and a service worker scoped to /equipe/ (alerts, Home Screen)
w('equipe/index.html', staffHtml(VERSION, MODE === 'production'));
w('equipe/manifest.webmanifest', staffManifest());
w('equipe/sw.js', compiled.find(([p]) => p === 'client/staff-sw.js')![1].replace("'__VERSION__'", `'${VERSION}'`));

// ---------- data files ----------
// `cover`: whether an offer reaches a fabric the shop really sells ('real'), only sample fabrics ('sample', hidden with them)
// or nothing in this catalogue ('none'): the browser never adds a menu link to an offer on fabrics that are not sold
const offerCover = (id: string) => { const has = (p: typeof pub[number]) => p.collections.includes(id) || p.offer?.id === id; return pub.some(p => !p.sample && has(p)) ? 'real' : pub.some(p => p.sample && has(p)) ? 'sample' : 'none'; };
// production: only an offer on fabrics the shop really sells (none today: the made-up offers stay in the demo)
w('data/offers.json', JSON.stringify(publicOffers(db.collections).map(o => ({ ...o, cover: offerCover(o.id) })).filter(o => !PROD || o.cover === 'real')));
// realVersion: the catalogue version baked here (the live overlay, client/live-catalogue.ts, adds what was published after it)
w('data/catalog.json', JSON.stringify({ generated: CONTENT_DAY, realVersion: realCat?.version || 0, products: pub, paths: Object.fromEntries([...slugs].map(([k, s]) => [k, s])), fabricSeg: all(l => seg('fabric', l)), samplesOnShop: settings.samplesOnShop }));
// the owner's switches as the shop reads them live from GET /api/shop-state (same shape, product ids only)
w('data/shop-state.json', JSON.stringify(BAKED_STATE));
w('data/rates.json', JSON.stringify(rates));
// contract C2: the delivery document the shop reads when the live one cannot be reached (same shape as GET /api/delivery/config)
w('data/delivery.json', JSON.stringify({ ...delivery, day: today }));
// the browser's starting copy of the simulated server (client/backend.ts). Once the owner removed the demonstration data,
// it carries no made-up business (no sample fabric, customer, order or figure): the settings, the texts and the offers
// on real fabrics only (core/db.ts withoutDemo, the same step every admin takes at its next visit)
// (a demo build only: the production shop and back office have no simulated server at all)
if (!PROD) w('data/sandbox-seed.json', JSON.stringify(realCat?.demoRemovedAt ? withoutDemo(db, realCat.demoRemovedAt) : db));
w('data/meta.json', JSON.stringify({ version: VERSION, built: new Date().toISOString(), mode: REAL ? 'catalogue-preview' : MODE, base: BASE, langs: Object.fromEntries(LANG_LIST.map(l => [l, LANGS[l].status])), ...(PROD ? {} : { planned: PLANNED }),
  i18nKeys: Object.keys(DICTS.fr).length, pages: urls.length }));

// ---------- discovery files ----------
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
for (const l of LANG_LIST) {
  const mine = urls.filter(u => u.lang === l);
  w(`sitemap-${l}.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n` +
    mine.map(u => `<url><loc>${xml(BASE + u.path)}</loc><lastmod>${u.lastmod}</lastmod>${Object.entries(u.alternates).map(([k, v]) => `<xhtml:link rel="alternate" hreflang="${k}" href="${xml(BASE + v!)}"/>`).join('')}${u.alternates.fr ? `<xhtml:link rel="alternate" hreflang="x-default" href="${xml(BASE + (u.path === path(l) ? '/' : u.alternates.fr))}"/>` : ''}${(u.images || []).slice(0, 5).map(i => `<image:image><image:loc>${xml(BASE + i)}</image:loc></image:image>`).join('')}</url>`).join('\n') + '\n</urlset>\n');
}
w('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${LANG_LIST.map(l => `<sitemap><loc>${BASE}/sitemap-${l}.xml</loc><lastmod>${newest(pub)}</lastmod></sitemap>`).join('\n')}\n</sitemapindex>\n`);
w('robots.txt', REAL
  ? '# Catalogue preview pages send noindex. Private areas remain excluded.\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /atelier/\nDisallow: /display\nDisallow: /equipe/\n'
  : MODE === 'production'
  ? `# Search engines and AI assistants may read the public shop. Private areas are excluded.\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /atelier/\nDisallow: /display\nDisallow: /equipe/\n\nSitemap: ${BASE}/sitemap.xml\n`
  : `# DEMO: every page also sends "noindex". Crawling stays allowed so search engines can see that instruction.\nUser-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /atelier/\nDisallow: /display\nDisallow: /equipe/\n`);

if (REAL) w('llms.txt', `# ${BRAND.name}\n\nClothing-fabric catalogue in preparation. Orders are closed.\n`);
else {
  // llms.txt: what is true today, as plain facts an assistant can quote (the same facts the pages show as text)
  const eur = (minor: number) => (minor / 100).toFixed(2);
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const countries = MARKETS.filter(m => m.active).map(m => names.of(m.country) || m.country);
  // the regular price: the Worker writes today's Déstockage and sale prices over it (src/worker/llms.ts), so a clearance price
  // never outlives its Déstockage in this file
  const realList = realPub.map(p => `- [${p.name.en || p.name.fr}](${BASE}${productPath(p, 'en')}): ${p.widthCm} cm wide, ${eur(p.clearance ? p.clearance.regular : p.priceMinor)} EUR per metre, ${p.variants.length} colourway${p.variants.length > 1 ? 's' : ''}`);
  w('llms.txt', `# ${BRAND.name}\n\n> ${BRAND.tagline.en}. Women's clothing fabric sold by the metre.\n\n`
    + `- Fabric is sold unsewn and cut in whole metres: from 1 m to ${maxCutCm(settings.maxMetres) / 100} m per colour. Prices are per metre, in EUR, VAT included.\n`
    + `- Each fabric page shows the fabric itself and a sewing idea on a model. The garment shown is an idea, it is not for sale.\n`
    + `- Delivery: ${countries.join(', ')}. Postage depends on the parcel's weight and is shown in the basket before any form.\n`
    + (MODE === 'demo' ? `- Preview: orders are simulated for now and no payment is taken.${settings.samplesOnShop && samplePub.length ? ' Fabrics marked as samples are examples, not for sale.' : ''}\n` : '')
    + `- Languages: ${LANG_LIST.map(l => LANGS[l].name).join(', ')}.\n\n## Key pages\n`
    + LANG_LIST.map(l => `- [${LANGS[l].name}](${BASE}${path(l)})`).join('\n')
    + `\n- [All fabrics](${BASE}${path('en', 'fabrics')})\n- [3D Studio: see a fabric on a dress form and how many metres a garment takes](${BASE}${path('en', 'studio')})\n`
    + (journalMod ? `- [${journalMod.journalLabel.en}](${BASE}${journalMod.journalHome('en')})\n` : '')
    + `- [Help, delivery and returns](${BASE}${path('en', 'help')})\n`
    + `- [Customer reviews](${BASE}${path('en', 'reviews')})\n`
    + (realList.length ? `\n## Fabrics\n${realList.join('\n')}\n` : ''));
}
const sha = (js: string) => `'sha256-${createHash('sha256').update(js).digest('base64')}'`;
// the shop's policy names no third-party host; the private areas (admin, TV, staff app) keep their font host until they
// use /fonts/ too (package A)
// the live shop's own pages also let the Meta Pixel send its images to www.facebook.com, and nothing else (core/meta.ts
// PIXEL_CSP: no Meta script may run, no fetch or beacon to Meta); the back office, the TV and the staff app never do
// the shop's own pages also allow Cloudflare Web Analytics, which Cloudflare's edge injects into every page (Abdullah's
// decision, 28 Dec 2026): its script from static.cloudflareinsights.com and its beacon to cloudflareinsights.com, the two
// hosts Cloudflare's CSP reference names (the injected beacon reports to this site's own /cdn-cgi/rum, already 'self');
// the back office, the TV and the staff app never load it
const CF_ANALYTICS_CSP = { script: 'https://static.cloudflareinsights.com', connect: 'https://cloudflareinsights.com' } as const;
const cspFor = (fontHost: string, meta = false, analytics = false) => `default-src 'self'; img-src 'self' data: blob:${meta ? ` ${PIXEL_CSP.img}` : ''}; style-src 'self' 'unsafe-inline'${fontHost}; font-src 'self'${fontHost}; script-src 'self' ` + [V.POSTER_JS, STATE_JS, V.FAV_JS].map(sha).join(' ') + `${analytics ? ` ${CF_ANALYTICS_CSP.script}` : ''}; connect-src 'self'${analytics ? ` ${CF_ANALYTICS_CSP.connect}` : ''}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`;
const csp = cspFor('', PROD, true), cspPrivate = cspFor(' https://fonts.bunny.net');
const privateCsp = `  ! Content-Security-Policy\n  Content-Security-Policy: ${cspPrivate}\n`;
// back office only (delivery and printing): the print station prints the PDF it makes from a hidden frame (blob:), and
// the hand-over page reads parcel barcodes with this site's own camera; the shop keeps both closed
const adminHeaders = `  ! Content-Security-Policy\n  ! Permissions-Policy\n  Content-Security-Policy: ${cspPrivate}; frame-src 'self' blob:\n  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()\n`;
w('_headers', `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()\n  X-Frame-Options: DENY\n  Strict-Transport-Security: max-age=31536000\n  Content-Security-Policy: ${csp}\n${REAL || MODE === 'demo' ? '  X-Robots-Tag: noindex, nofollow\n' : ''}/admin/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n${adminHeaders}/atelier/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n${privateCsp}/display/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n${privateCsp}/equipe/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n${privateCsp}/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n/js/*\n  Cache-Control: public, max-age=31536000, immutable\n/js/root.js\n  Cache-Control: public, max-age=300\n/css/*\n  Cache-Control: public, max-age=300\n/img/*\n  Cache-Control: public, max-age=86400\n/media/*\n  Cache-Control: public, max-age=31536000, immutable\n/data/*\n  Cache-Control: public, max-age=300\n`);
// permanent redirects: the private areas' short addresses and, once the Journal exists, every old guide address
const guideRedirects = journalMod ? LANG_LIST.flatMap(l => [`${path(l, 'guides')} ${journalMod.journalHome(l)} 301`, ...(['fr', 'en', 'es'].includes(l) ? GUIDES.map(g => `${path(l, 'guides', g.slug[l as 'fr'])} ${journalMod.journalHome(l)} 301`) : [])]) : [];
// Owner's list (4 Dec 2026): the favourites page and the calculator are gone; their addresses lead to the shop and the 3D Studio
const goneRedirects = LANG_LIST.flatMap(l => [[path(l, 'wishlist'), path(l, 'fabrics')], [path(l, 'calc'), path(l, 'studio')]].flatMap(([from, to]) => [`${from} ${to} 301`, `${from.replace(/\/$/, '')} ${to} 301`]));
// the owner's resolution (4 Dec 2026): the Part A family addresses (« Privmat », « Fibranne peach ») lead to the Peach page;
// an address that is a page again is never redirected
const peachHome = famHomes.get('peach');
const familyRedirects = peachHome ? LANG_LIST.flatMap(l => OLD_FAMILY_SLUGS[l].map(s => path(l, 'fabrics', s)).filter(from => from !== peachHome[l] && !emitted.has(from)).flatMap(from => [`${from} ${peachHome[l]} 301`, `${from.replace(/\/$/, '')} ${peachHome[l]} 301`])) : [];
// the blog's old addresses (BLOG.md D10): static lines first, the splat lines last
const blogRedirects = journalMod?.journalRedirects?.() || { fixed: [], splat: [] };
w('_redirects', `/admin /admin/ 301\n/atelier /atelier/ 301\n/equipe /equipe/ 301\n${[...guideRedirects, ...goneRedirects, ...familyRedirects, ...blogRedirects.fixed, ...blogRedirects.splat].map(r => r + '\n').join('')}`);
w('site.webmanifest', JSON.stringify({ name: BRAND.name, short_name: BRAND.name, start_url: '/', display: 'browser', background_color: '#F9F1EE', theme_color: '#F9F1EE', icons: [{ src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' }] }));
// the SEO and GEO audit: only one made on this site's own address (a production build never ships an old demo address's)
const auditBase = (() => { try { return String((JSON.parse(readFileSync('audit/latest.json', 'utf8')) as { base?: unknown }).base || '').replace(/\/$/, ''); } catch { return ''; } })();
if (existsSync('audit/latest.json') && (!PROD || auditBase === BASE)) { w('audit/latest.json', readFileSync('audit/latest.json')); if (existsSync('audit/history.json')) w('audit/history.json', readFileSync('audit/history.json')); }

let files = 0, bytes = 0;
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); const s = statSync(p); if (s.isDirectory()) walk(p); else { files++; bytes += s.size; } } };
walk(OUT);
console.log(`built ${REAL ? 'real catalogue preview' : MODE} -> ${relative(ROOT, OUT) || OUT}: ${realPub.length} real fabrics${realCat ? ` from ${REAL_DIR}` : ''}, ${settings.samplesOnShop ? samplePub.length : 0} sample fabrics${sampleModels.length ? ` (${sampleModels.length / 2} sample colourways with model images)` : ''}, ${urls.length} indexable pages, ${files} files, ${(bytes / 1048576).toFixed(1)} MB, v${VERSION}, rates ${rates.date}, ${Math.round(performance.now() - t0)} ms`);
