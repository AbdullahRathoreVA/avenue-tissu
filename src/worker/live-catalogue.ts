// The shop's catalogue as the owner has it NOW (release of 10 Dec 2026, « every admin change reaches the site »).
// Pages are baked at each deploy (dist/data/catalog.json); the owner publishes, withdraws, re-prices, renames or marks a
// colour « Épuisé » in the admin afterwards (D1 published snapshots). Fixer round (10 Dec 2026): on a baked fabric only the
// availability of its colours (and a withdrawal) applies before the next deploy, so the price charged is the price its
// page shows; its other changes are listed in `pending` for the admin (« waiting for the next update of the site »). Every server reader that decides what a shopper may
// buy or is told uses this one function: orders and checkout (workshop.ts variants, delivery.ts), the advisor (chat.ts),
// llms.txt, reviews and the product pages the Worker patches (live-page.ts). The rule is core/design.ts withLive, the
// same one the browser applies (cards, basket).
// Cost: one tiny SELECT of the catalogue version at most every 30 s per isolate; the published snapshots are read again
// only when that version moved. Any failure (no database, a table missing) gives the baked catalogue, as before.
import type { ProductPublic } from '../core/types.ts';
import { withLive, type PublishedDesign } from '../core/design.ts';
import { markupOf } from '../core/pricing.ts';
import type { Env } from './chat.ts';

export type Baked = { realVersion: number; products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
export type ShopCatalogue = { version: number; bakedVersion: number; products: ProductPublic[]; added: string[]; gone: string[]; changed: string[]; pending: string[]; paths: Record<string, string>; fabricSeg: Record<string, string> };

const BAKED_TTL = 600_000, VERSION_TTL = 30_000;
// per origin asked (the shop's own, and the price checks' fixed one: worker/prices.ts bakedPrices), so neither reads it again for the other
const baked = new Map<string, { at: number; data: Baked }>();
let versionSeen: { at: number; v: number } | null = null;
let built: { key: string; data: ShopCatalogue } | null = null;

/** The catalogue baked into this deploy (kept 10 minutes in this isolate, as before). */
export async function bakedCatalogue(env: Pick<Env, 'ASSETS'>, base: string): Promise<Baked> {
  const origin = new URL(base).origin, hit = baked.get(origin);
  if (hit && Date.now() - hit.at < BAKED_TTL) return hit.data;
  const j = await (await env.ASSETS.fetch(new Request(new URL('/data/catalog.json', origin)))).json().catch(() => null) as Partial<Baked> | null;
  const data: Baked = { realVersion: Number(j?.realVersion) || 0, products: Array.isArray(j?.products) ? j!.products : [], paths: j?.paths || {}, fabricSeg: j?.fabricSeg || {} };
  if (baked.size > 4) baked.clear();
  baked.set(origin, { at: Date.now(), data });
  return data;
}
/** The catalogue version in D1 (apparel_seq 'published'), read at most every 30 s; 0 without storage. */
export async function liveVersion(env: Pick<Env, 'DB'>): Promise<number> {
  if (!env.DB) return 0;
  if (versionSeen && Date.now() - versionSeen.at < VERSION_TTL) return versionSeen.v;
  try {
    const r = await env.DB.prepare("SELECT value FROM apparel_seq WHERE name = 'published'").bind().all();
    versionSeen = { at: Date.now(), v: Number((r.results as { value?: number }[])[0]?.value) || 0 };
  } catch { versionSeen = { at: Date.now(), v: 0 }; }
  return versionSeen.v;
}
/** For the tests and after the owner's own change in this isolate: read the version again at the next request. */
export const forgetLive = () => { versionSeen = null; built = null; baked.clear(); };

/** The published snapshots, as /api/designs gives them (not archived, newest first, at most 200). */
async function snapshots(env: Pick<Env, 'DB'>): Promise<PublishedDesign[]> {
  const { publishedDesigns } = await import('./designs.ts');
  // their facts as anything public is made from them (the Peach fabrics' material by its neutral key: private-material.ts)
  const { publicFacts } = await import('./private-material.ts');
  return (await publishedDesigns(env.DB!)).map(s => publicFacts(JSON.parse(s) as PublishedDesign));
}

/** The products a shopper can see and buy right now: the baked ones, and once the owner changed something after the bake,
 * each baked fabric with its colours' live availability, withdrawn ones gone, new ones added (at the live price and markup:
 * no baked page shows them). */
export async function shopCatalogue(env: Env, base: string): Promise<ShopCatalogue> {
  const b = await bakedCatalogue(env, base);
  const plain = (): ShopCatalogue => ({ version: b.realVersion, bakedVersion: b.realVersion, products: b.products, added: [], gone: [], changed: [], pending: [], paths: b.paths, fabricSeg: b.fabricSeg });
  const v = await liveVersion(env);
  if (!(v > b.realVersion)) return plain();
  try {
    const { shopSettings } = await import('./shop.ts');
    const s = await shopSettings(env), markup = markupOf(s), day = new Date().toISOString().slice(0, 10);
    const key = `${v}|${b.realVersion}|${markup}|${day}|${b.products.length}`;
    if (built?.key === key) return built.data;
    const r = withLive(b.products, b.realVersion, { version: v, designs: await snapshots(env) }, day, markup);
    const data: ShopCatalogue = { version: v, bakedVersion: b.realVersion, products: r.products, added: r.added.map(p => p.id), gone: r.gone, changed: r.changed, pending: r.pending, paths: b.paths, fabricSeg: b.fabricSeg };
    built = { key, data };
    return data;
  } catch (err) {
    console.error('live catalogue unavailable', (err as Error)?.name);
    return plain();
  }
}
