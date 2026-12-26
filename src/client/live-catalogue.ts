// The live overlay in the browser (PLAN "Catalogue architecture" 3). Pages are baked at each deploy; a design the owner
// publishes in the admin afterwards shows at once as a card drawn here (it opens in the product shell, /fr/tissu/?id=…),
// and a design he withdraws is hidden. The Worker's public GET /api/designs is read at most once every 10 minutes per
// visit (sessionStorage), so the Workers Free request budget is barely touched; without the Worker (a static preview,
// offline, a slow answer) nothing changes. The live shop switches (GET /api/shop-state) are in client/shop-state.ts.
// Fix round 6 (5 Dec 2026, checkers' problem 9): the menus' « Tissu » lists follow the same live data (overlayMenus), and a
// renamed fabric's card takes its new name, so cards and menus keep matching.
import { designToProduct, liveMediaUrl, productIdOf, type LiveCatalogue } from '../core/design.ts';
import { fabricFamily } from '../core/fabric-family.ts';
import type { ProductPublic } from '../core/types.ts';
import { path } from '../config/routes.ts';
import { esc, lang, loadT } from './store.ts';
import { isProd } from './site-mode.ts';

const KEY = 'linore.live', TTL = 600_000;
let liveP: Promise<LiveCatalogue | null> | null = null, liveMin = -1;
/** The published designs as the Worker has them now, or null. Never throws, never waits more than 2.5 s. `minV`: the
 * catalogue version the live shop state says is current: a copy kept in this tab from an older version is never used
 * (fixer round, 10 Dec 2026: a 10-minute copy brought back a colour marked « Épuisé » since), and the address carries the
 * version so no HTTP cache answers with an older list either. */
export function liveDesigns(minV = 0): Promise<LiveCatalogue | null> {
  if (liveP && liveMin >= minV) return liveP;
  liveMin = minV;
  return liveP = (async () => {
    try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.at < TTL && (!minV || (c.live && c.live.version >= minV))) return c.live as LiveCatalogue | null; } catch { /* storage blocked */ }
    let live: LiveCatalogue | null = null;
    try {
      const r = await fetch(minV ? `/api/designs?v=${minV}` : '/api/designs', { signal: AbortSignal.timeout(2500) });
      const j = r.ok && /json/.test(r.headers.get('content-type') || '') ? await r.json() : null;
      live = j && typeof j.version === 'number' && Array.isArray(j.designs) ? j as LiveCatalogue : null;
    } catch { live = null; }
    try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), live })); } catch { /* storage full or blocked */ }
    return live;
  })();
}
/** The published designs at the version the live shop state names (or newer), whatever the bake: for a reader that must
 * map any design, baked or not (fixer round 3, 11 Dec 2026: pages.ts asked without a version and could use an older copy). */
export async function currentLive(): Promise<LiveCatalogue | null> {
  let minV = 0;
  try { const s = await (await import('./shop-state.ts')).liveState(); if (s) minV = s.v; } catch { /* the designs decide */ }
  return liveDesigns(minV);
}
let bakedP: Promise<number> | null = null;
/** The catalogue version this build was baked from (data/shop-state.json); unknown means "no overlay". */
export const bakedVersion = () => bakedP ||= fetch('/data/shop-state.json').then(r => r.json()).then(j => Number(j.v) || 0).catch(() => Number.MAX_SAFE_INTEGER);
/** The live catalogue when it is newer than this build, else null. The live shop state (GET /api/shop-state, read once a
 * minute anyway) carries the catalogue version: when nothing was published or withdrawn since the bake, /api/designs is
 * not asked at all (fewer Worker requests); without that state, /api/designs decides as before. */
export async function newerLive(): Promise<LiveCatalogue | null> {
  const v = await bakedVersion();
  let minV = 0;
  try { const s = await (await import('./shop-state.ts')).liveState(); if (s && s.v <= v) return null; if (s) minV = s.v; } catch { /* ask the designs */ }
  const live = await liveDesigns(minV);
  return live && live.version > v ? live : null;
}
/** Is this real fabric still published? (false only when the live catalogue is newer and no longer has it) */
export async function stillPublished(id: string): Promise<boolean> {
  const live = await newerLive();
  return !live || live.designs.some(d => productIdOf(d) === id);
}

/** This real fabric as the owner has it now (release 10 Dec 2026): undefined while nothing changed since this build;
 * else the catalogue version it comes from and the product (null once withdrawn; each colour « in » or « out »). The page
 * takes only each colour's availability from it (its prices stay the baked ones until the next deploy). */
export async function liveProduct(id: string): Promise<{ version: number; product: ProductPublic | null } | undefined> {
  const live = await newerLive();
  if (!live) return undefined;
  const d = live.designs.find(x => productIdOf(x) === id);
  return { version: live.version, product: d ? designToProduct(d, liveMediaUrl, new Date().toISOString().slice(0, 10), 28, (window as unknown as { lnShop?: { markupPct?: number } }).lnShop?.markupPct ?? 25) || null : null };
}

/** Whether a product belongs on a listing page (the results' data-list: all, material:<m>, use:<u>, collection:<id>). */
const inList = (p: ProductPublic, list: string) => {
  const [kind, key] = list.split(':');
  return kind === 'all' || (kind === 'material' && p.material === key) || (kind === 'family' && fabricFamily(p) === key) || (kind === 'use' && p.uses.includes(key)) || (kind === 'collection' && key === 'nouveautes' && !!p.isNew);
};
/** A listing page: withdrawn real fabrics leave it, new ones that belong to it join it after the real fabrics.
 * Returns true when the cards changed (the filters then count again). */
export async function overlayListing(grid: Element): Promise<boolean> {
  const live = await newerLive();
  if (!live) return false;
  const ids = new Set(live.designs.map(productIdOf)), list = (grid.closest('[data-list]') as HTMLElement | null)?.dataset.list || 'all';
  let changed = false;
  for (const c of grid.querySelectorAll<HTMLElement>('.card[data-real]')) if (!ids.has(c.dataset.id!)) { c.dataset.gone = '1'; c.hidden = true; changed = true; }
  const today = new Date().toISOString().slice(0, 10), products = liveProducts(live, today);
  // a baked fabric's name, price and pictures stay as its page shows them until the next deploy (fixer round, 10 Dec 2026:
  // the card took a new name its page, the basket and the bill did not); only availability changes here
  const byId = new Map(products.map(p => [p.id, p]));
  // the « in stock » filter counts a card marked « Épuisé » here out (cardStock)
  if (await cardStock([...grid.querySelectorAll<HTMLElement>('.card[data-real]')], byId)) changed = true;
  const shown = new Set([...grid.querySelectorAll<HTMLElement>('.card[data-id]')].map(c => c.dataset.id!));
  const added = products.filter(p => !shown.has(p.id) && inList(p, list));
  if (!added.length) return changed;
  const [V, t] = await Promise.all([import('../views/site.ts'), loadT()]);
  // a plain fabric published since the build comes as its colour cards, as the build lists it (views/site.ts listingItems); a
  // colour a baked card already shows in another width of the same fabric (Popeline 110 and 150 cm) joins that card at the
  // next deploy instead of showing twice, unless that card is sold out (reviews of 18 Dec 2026)
  const baked = new Set([...grid.querySelectorAll<HTMLElement>('.card[data-vid]:not([data-gone]):not([data-stock="out"])')].flatMap(c => { const p = byId.get(c.dataset.id!), v = p?.variants.find(x => x.id === c.dataset.vid); return p && v ? [V.widthKey(p, v)] : []; }));
  const ctx = shellCtx(lang(), t, added, today), html = V.listingItems(added).filter(x => !x.v || !baked.has(V.widthKey(x.p, x.v))).map(x => V.card(x.p, ctx, { v: x.v, also: x.also })).join('');
  if (!html) return changed;
  const lastReal = [...grid.querySelectorAll('.card[data-real]')].pop();
  if (lastReal) lastReal.insertAdjacentHTML('afterend', html); else grid.insertAdjacentHTML('afterbegin', html);
  return true;
}

/** A card leaves its list with its own list-item wrapper (the home's sideways row: no empty slot, review of 18 Dec 2026),
 * never with a wrapper that holds other cards. */
const hideCard = (c: HTMLElement) => { const h = c.closest<HTMLElement>('[role="listitem"]'); (h && h.querySelectorAll('.card').length === 1 ? h : c).hidden = true; };

/** A fabric whose every colour the owner marked « Épuisé » (or « bientôt de retour ») since this build: its card says so,
 * as a baked sold-out card does (views/site.ts card); sold again, the mark leaves. Only availability changes: a baked
 * fabric's name, price and pictures stay as its page shows them until the next deploy (fixer round, 10 Dec 2026). */
async function cardStock(cards: HTMLElement[], byId: Map<string, ProductPublic>): Promise<boolean> {
  let t0: Awaited<ReturnType<typeof loadT>> | null = null, changed = false;
  // a card that shows its colour in other widths too (data-also, « aussi en 150 cm ») stays in stock while one of them has it
  const V = cards.some(c => c.dataset.also) ? await import('../views/site.ts') : null;
  for (const c of cards) {
    const p = byId.get(c.dataset.id!);
    if (!p) continue;
    // a colour card follows its own colour (Owner's colour cards, 17 Dec 2026); a colour taken off the fabric leaves the list
    const vs = c.dataset.vid ? p.variants.filter(v => v.id === c.dataset.vid) : p.variants;
    if (!vs.length) { if (!c.dataset.gone) { c.dataset.gone = '1'; hideCard(c); changed = true; } continue; }
    const also = V && c.dataset.vid ? (c.dataset.also || '').split(' ').flatMap(id => byId.get(id) || []) : [];
    const all = also.length ? V!.cardColours(p, vs[0], also) : vs;
    const stock = all.every(v => v.stock === 'out') ? 'out' : all.some(v => v.stock === 'low') ? 'low' : 'in';
    if ((c.dataset.stock === 'out') === (stock === 'out')) continue;
    t0 ||= await loadT();
    c.dataset.stock = stock;
    c.querySelector('.badge-out')?.remove();
    if (stock === 'out') c.querySelector('.card-badges')?.insertAdjacentHTML('beforeend', `<span class="badge badge-out">${esc(t0(p.comingBack ? 'card.soon' : 'card.out'))}</span>`);
    changed = true;
  }
  return changed;
}

/** Every other card of a real fabric on the page (the home page's « La sélection du moment », a product page's related
 * fabrics, the Déstockage page): one withdrawn since this build leaves, one sold out since says « Épuisé », as the list of
 * fabrics does (release check of 11 Dec 2026: only that list did). The list itself (overlayListing) and « Nos coups de
 * cœur » (client/model-panel.ts, which leaves a sold-out fabric out) are not touched here. */
export async function overlayCards(root: ParentNode = document): Promise<boolean> {
  const cards = [...root.querySelectorAll<HTMLElement>('.card[data-real]')].filter(c => !c.closest('.results, [data-favs]'));
  if (!cards.length) return false;
  const live = await newerLive();
  if (!live) return false;
  const ids = new Set(live.designs.map(productIdOf));
  let changed = false;
  for (const c of cards) if (!ids.has(c.dataset.id!)) { c.dataset.gone = '1'; hideCard(c); changed = true; }
  return await cardStock(cards, new Map(liveProducts(live, new Date().toISOString().slice(0, 10)).map(p => [p.id, p]))) || changed;
}

/** The real fabrics a shopper can order now, once the owner changed something since this build: id -> true while at least
 * one colour is orderable, false when every colour is « Épuisé »; a withdrawn fabric is absent. null: nothing changed. */
export async function liveAvailability(): Promise<Map<string, boolean> | null> {
  const live = await newerLive();
  if (!live) return null;
  return new Map(liveProducts(live, new Date().toISOString().slice(0, 10)).map(p => [p.id, p.variants.some(v => v.stock !== 'out')]));
}
/** The live catalogue's fabrics as storefront products (the owner's price rule applied, as the cards show them). */
const liveProducts = (live: LiveCatalogue, today: string) => live.designs.map(d => designToProduct(d, liveMediaUrl, today, 28, (window as unknown as { lnShop?: { markupPct?: number } }).lnShop?.markupPct ?? 25)).filter((p): p is ProductPublic => !!p);
/** The views' context for fabrics drawn here: they open in the product shell (/fr/tissu/?id=…), which reads the live catalogue. */
const shellCtx = (l: ReturnType<typeof lang>, t: Awaited<ReturnType<typeof loadT>>, products: ProductPublic[], today: string) => ({ lang: l, t, mode: isProd() ? 'production' as const : 'demo' as const, base: location.origin, products, now: today, collections: [], version: '',
  productPath: (p: ProductPublic) => `${path(l, 'fabric')}?id=${encodeURIComponent(p.id)}` });

/** The « Tissu » lists of the drop-down and the phone menu (views/site.ts tissuBlock, baked at each deploy) as the live
 * catalogue has them, when it is newer than this build (core/menu-live.ts famPicsPlan): each family's small pictures lose
 * a withdrawn fabric and fill up again from its live fabrics by number, with the build's own markup; a family left without
 * fabrics hides. Called the first time a menu opens (client/site.ts). Returns true when a list changed. */
export async function overlayMenus(doc: Document = document): Promise<boolean> {
  const blocks = [...doc.querySelectorAll<HTMLElement>('[data-tissu]')];
  if (!blocks.length) return false;
  const live = await newerLive();
  if (!live) return false;
  const today = new Date().toISOString().slice(0, 10), products = liveProducts(live, today), l = lang();
  const [{ famPicsPlan, menuItemOf }, V] = await Promise.all([import('../core/menu-live.ts'), import('../views/site.ts')]);
  const byId = new Map(products.map(p => [p.id, p])), now = products.map(p => menuItemOf(p, l));
  let changed = false;
  for (const b of blocks) {
    const entries = [...b.querySelectorAll<HTMLElement>('.tissu-fam[data-fam]')];
    const baked = entries.map(e => ({ fam: e.dataset.fam!, ids: [...e.querySelectorAll<HTMLElement>('.tissu-pic[data-id], .tissu-dot[data-id]')].map(x => x.dataset.id!) }));
    for (const a of famPicsPlan(baked, now, V.FAMILY_PICS)) {
      const e = entries.find(x => x.dataset.fam === a.fam), box = e?.querySelector<HTMLElement>('.tissu-pics');
      if (!e || !box) continue;
      // the family's pictures, in the build's own markup
      box.innerHTML = a.ids.map(id => byId.get(id)).filter((p): p is ProductPublic => !!p).map(p => V.tissuPic(p)).join('');
      e.hidden = !a.ids.length;
      changed = true;
    }
  }
  return changed;
}
