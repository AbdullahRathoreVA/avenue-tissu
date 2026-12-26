// Preview harness of the Journal (package B). It builds the shop as it is, then emits the Journal into the same
// folder with a context made the way scripts/build.ts makes it, so the pages can be looked at and tested before the
// storefront build calls emitJournal itself (contract C3). It edits nothing in the shop.
//   node scripts/build-journal.ts [--out=dist] [--real=<dir>] [--samples=on|off] [--sample-models=<dir>] [--skip-build]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Lang, ProductPublic } from '../src/core/types.ts';
import { LANG_LIST } from '../src/core/i18n.ts';
import { loadCatalog, T } from '../src/data/load.ts';
import { seedDb, DEMO_TODAY } from '../src/data/business.ts';
import { path } from '../src/config/routes.ts';
import { parseShopSettings, type ShopState } from '../src/core/shop-settings.ts';
import * as V from '../src/views/site.ts';
import { emitJournal, journalCards, journalForProduct, journalHome, journalLabel, published } from '../src/journal/index.ts';

const arg = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const OUT = arg('out', 'dist'), REAL_DIR = arg('real', existsSync('.real/catalogue.json') ? '.real' : 'none');
const t0 = performance.now();
if (!process.argv.includes('--skip-build')) {
  const pass = process.argv.slice(2).filter(a => /^--(out|real|samples|sample-models|mode)=/.test(a));
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', ...pass], { stdio: ['ignore', 'ignore', 'inherit'] });
}
const json = <X,>(f: string) => JSON.parse(readFileSync(join(OUT, f), 'utf8')) as X;
const cat = json<{ products: ProductPublic[]; paths: Record<string, string> }>('data/catalog.json');
const meta = json<{ version: string; base: string; mode: 'demo' | 'production' }>('data/meta.json');
const state = json<ShopState>('data/shop-state.json');
// the same sources as scripts/build.ts: the owner's switches from the baked catalogue, the menu's collections from the seed
const realCat = REAL_DIR !== 'none' && existsSync(join(REAL_DIR, 'catalogue.json')) ? JSON.parse(readFileSync(join(REAL_DIR, 'catalogue.json'), 'utf8')) as { settings?: unknown; flags?: unknown } : null;
const settings = parseShopSettings(realCat?.settings ?? realCat?.flags ?? null);
if (arg('samples', '')) settings.samplesOnShop = arg('samples', '') !== 'off';
const collections = seedDb(loadCatalog()).collections.filter(c => c.active).sort((a, b) => a.order - b.order);
const productPath = (p: ProductPublic, l: Lang) => path(l, 'fabric', cat.paths[`${l}:${p.id}`]);
V.setSprite(readFileSync('src/assets/icons.svg', 'utf8').replace(/<defs>[\s\S]*?<\/defs>/, '').replace(/<symbol id="/g, '<symbol id="i-').replace(/^<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">').replace(/\n/g, ''));
const ctxFor = (l: Lang): V.Ctx => ({ lang: l, t: T[l], mode: meta.mode === 'production' ? 'production' : 'demo', realCatalogue: false, base: meta.base, products: cat.products, now: arg('now', DEMO_TODAY),
  collections, productPath, version: meta.version, shop: settings, stateJs: V.stateScript(state) });
const pages: { lang: Lang; path: string; alternates: Partial<Record<Lang, string>>; images?: string[]; lastmod?: string }[] = [];
const write = (p: string, s: string | Buffer) => { const f = join(OUT, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); };
const r = emitJournal({
  langs: LANG_LIST, ctxFor, write,
  emit: (p, html, lang, alternates, _index, images, lastmod) => {
    write(`${p.replace(/^\//, '')}index.html`, html.replace(/\/js\/client\/site\.js\?v=[^"]+/g, `/js/${meta.version}/client/site.js`));
    pages.push({ lang, path: p, alternates, images, lastmod });
  },
});
// what the storefront will receive through the contract, written beside the pages so a test or a person can read it
const fr = ctxFor('fr');
write('data/journal-preview.json', JSON.stringify({ label: journalLabel, home: Object.fromEntries(LANG_LIST.map(l => [l, journalHome(l)])), pages,
  cards: journalCards(fr, 3), forProduct: Object.fromEntries(cat.products.filter(p => p.real).map(p => [p.id, journalForProduct(p, fr, 2).map(c => c.id)])) }, null, 1));
console.log(`journal -> ${OUT}: ${r.pages} pages, ${published(fr).length} articles in ${LANG_LIST.length} languages, ${Math.round(performance.now() - t0)} ms (open ${journalHome('fr')})`);
