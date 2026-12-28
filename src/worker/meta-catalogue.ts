// GET /meta-catalogue.csv: the data feed of the Meta catalogue (core/meta-catalogue.ts, 28 Dec 2026), from the catalogue a
// shopper can buy now (worker/live-catalogue.ts shopCatalogue: a colour marked « Épuisé » in the admin reads out of stock
// at once) and the offers that price an order today (worker/delivery.ts orderOffers: a sale or a Déstockage reprices it).
// Never an empty answer: Meta replaces the catalogue with each fetch, so a feed without a row would withdraw every product
// from the ads; any failure answers 503 and Meta keeps the catalogue of its last good fetch.
import type { Env } from './chat.ts';
import { BRAND } from '../config/brand.ts';
import { metaCsv, metaRows, type MetaImages, type MetaRow } from '../core/meta-catalogue.ts';
import { parisDay, parisDayEnd } from '../core/pricing.ts';
import { productNameAllowed } from '../core/fabric-family.ts';
import { PRIVATE_WORDS, SPELLED } from './private-words.ts';
import fr from '../i18n/fr.ts';

/** scripts/meta-images.py's list, kept 10 minutes in this isolate (it changes only with a deploy). */
let images: { at: number; origin: string; map: MetaImages } | null = null;
async function metaImages(env: Pick<Env, 'ASSETS'>, base: string): Promise<MetaImages> {
  const origin = new URL(base).origin;
  if (images && images.origin === origin && Date.now() - images.at < 600_000) return images.map;
  const r = await env.ASSETS.fetch(new Request(new URL('/data/meta-images.json', origin)));
  const map = r.ok ? await r.json().catch(() => null) as MetaImages | null : null;
  if (!map || typeof map !== 'object') return {};
  images = { at: Date.now(), origin, map };
  return map;
}
/** For the tests: read the list again. */
export const forgetMetaImages = () => { images = null; };

/** A row any public text check would refuse never leaves (the pages' own checks already passed this text: a second lock). */
export const rowAllowed = (r: MetaRow) => {
  const all = Object.values(r).join(' ');
  return !PRIVATE_WORDS.test(all) && !SPELLED.test(all) && productNameAllowed(r.title) && productNameAllowed(r.description);
};

export async function metaCatalogue(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const fail = (why: string) => {
    console.error('meta catalogue unavailable', why);
    return new Response('Catalogue temporarily unavailable.\n', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '600' } });
  };
  try {
    const day = parisDay();
    const [{ shopCatalogue }, { orderOffers }] = await Promise.all([import('./live-catalogue.ts'), import('./delivery.ts')]);
    const [cat, cols, map] = await Promise.all([shopCatalogue(env, req.url), orderOffers(env, req.url, day), metaImages(env, req.url)]);
    const all = metaRows(cat.products, { base: BRAND.siteUrl, seg: cat.fabricSeg.fr || '', paths: cat.paths, images: map, cols, day, dict: fr as Record<string, string> });
    const rows = all.filter(rowAllowed);
    if (rows.length < all.length) console.error('meta catalogue: rows withheld', all.filter(r => !rowAllowed(r)).map(r => r.id).join(' '));
    if (!rows.length) return fail(`no row (${cat.products.length} products, ${Object.keys(map).length} pictures)`);
    // kept at most to the end of the Paris day, so a sale's price never outlives its last day in a cache (as llms.txt)
    const left = Math.max(0, Math.floor((Date.parse(parisDayEnd(day)) - Date.now()) / 1000));
    const headers = { 'content-type': 'text/csv; charset=utf-8', 'cache-control': `public, max-age=${Math.min(300, left)}`, 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff' };
    return new Response(req.method === 'HEAD' ? null : metaCsv(rows), { status: 200, headers });
  } catch (err) {
    return fail((err as Error)?.name || 'error');
  }
}
