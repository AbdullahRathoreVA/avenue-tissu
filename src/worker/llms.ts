// /llms.txt (built by scripts/build.ts: plain facts an assistant can quote, at each fabric's regular price) with today's facts:
// on the days a sale runs (the planned sale starts by itself, with no update of the site), each fabric in it reads
// « 3.00 EUR per metre until <last day> (−20 % off the normal 3.75 EUR) »; a fabric in Déstockage reads its clearance price
// with the shop's word (finisher review of 10 Dec 2026: the price follows the Déstockage live, never the last bake); once the
// owner changed the catalogue after the deploy (release of 10 Dec 2026), the « Fabrics » list is the live one
// (worker/live-catalogue.ts): a withdrawn fabric leaves it, a new one joins it, a fabric sold out says so, and a baked fabric
// keeps its baked price and name until the next deploy (one price everywhere). Otherwise the built file goes out unchanged.
import { type Env } from './chat.ts';
import { clearanceOffers, shopSettings } from './shop.ts';
import { parisDay, parisDayEnd, runningSales, saleMinor, type Sale } from '../core/pricing.ts';
import { CLEARANCE_NAMES } from '../core/clearance.ts';
import type { Collection, ProductPublic } from '../core/types.ts';

type Dst = NonNullable<Collection['clearance']>;
const eur = (m: number) => (m / 100).toFixed(2);

/** The « Fabrics » lines for the live real fabrics, in the build's own wording (the regular price, like the build). */
export function fabricLines(products: ProductPublic[], base: string, paths: Record<string, string>, seg: string): string[] {
  return products.filter(p => p.real).map(p => {
    const slug = paths[`en:${p.id}`], href = slug ? `/en/${seg}/${slug}/` : `/en/${seg}/?id=${encodeURIComponent(p.id)}`;
    const out = p.variants.every(v => v.stock === 'out');
    return `- [${p.name.en || p.name.fr}](${base}${href}): ${p.widthCm} cm wide, ${eur(p.clearance ? p.clearance.regular : p.priceMinor)} EUR per metre, ${p.variants.length} colourway${p.variants.length > 1 ? 's' : ''}${out ? ', sold out' : ''}`;
  });
}

/** The built file with today's prices: the Déstockage first (it wins over every sale), then the sales. Pure. */
export function rewriteLlms(text: string, bySlug: ReadonlyMap<string, string>, sales: readonly Sale[], dst: Dst = {}): string {
  return text.replace(/^(- \[[^\]]+\]\([^)]*\/en\/[^/]+\/([^/)]+)\/\): .*?)(\d+\.\d\d) EUR per metre/gm, (line, head: string, slug: string, price: string) => {
    const id = bySlug.get(slug);
    if (!id) return line;
    const d = dst[id];
    if (d) return d.colours?.length ? `${line} (some colours in ${CLEARANCE_NAMES.en} at ${eur(d.minor)} EUR per metre; the price shown is the price paid)`
      : `${head}${eur(d.minor)} EUR per metre (${CLEARANCE_NAMES.en}${d.was ? `, was ${eur(d.was)} EUR` : ''}; the price shown is the price paid)`;
    const s = sales.find(x => x.ids.includes(id));
    if (!s) return line;
    const normal = Math.round(Number(price) * 100);
    return `${head}${eur(saleMinor(normal, s.pct))} EUR per metre until ${s.to} (−${s.pct} % off the normal ${price} EUR)`;
  });
}

export async function llms(req: Request, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(req);
  if (!res.ok || req.method !== 'GET') return res;
  const st = await shopSettings(env).catch(() => null);
  const sales = runningSales(st?.sales, parisDay());
  const dst: Dst = st?.clearance?.length ? (await clearanceOffers(env, st).catch(() => []))[0]?.clearance || {} : {};
  const { shopCatalogue } = await import('./live-catalogue.ts');
  const live = await shopCatalogue(env, req.url).catch(() => null);
  const moved = !!live && (live.added.length + live.gone.length + live.changed.length) > 0;
  if (!sales.length && !Object.keys(dst).length && !moved) return res;
  let text = await res.text();
  if (moved && live) {
    const base = /\]\((https?:\/\/[^/)]+)\/en\//.exec(text)?.[1] || new URL(req.url).origin;
    const lines = fabricLines(live.products, base, live.paths, live.fabricSeg.en || 'fabric');
    const at = text.indexOf('\n## Fabrics\n');
    text = (at >= 0 ? text.slice(0, at) : text.replace(/\n*$/, '\n')) + (lines.length ? `\n## Fabrics\n${lines.join('\n')}\n` : '');
  }
  if (sales.length || Object.keys(dst).length) {
    let paths = live?.paths;
    if (!paths) { try { paths = ((await (await env.ASSETS.fetch(new Request(new URL('/data/catalog.json', req.url)))).json()) as { paths?: Record<string, string> }).paths || {}; } catch { return res; } }
    const bySlug = new Map(Object.entries(paths).filter(([k]) => k.startsWith('en:')).map(([k, slug]) => [slug, k.slice(3)]));
    text = rewriteLlms(text, bySlug, sales, dst);
  }
  // kept at most to the end of the Paris day, so a sale never outlives its last day in a cache (legal check of 4 Dec 2026)
  const left = Math.max(0, Math.floor((Date.parse(parisDayEnd(parisDay())) - Date.now()) / 1000));
  const h = new Headers(res.headers); h.set('cache-control', `public, max-age=${Math.min(300, left)}`); h.delete('content-length'); h.delete('etag');
  return new Response(text, { status: 200, headers: h });
}
