// What the 3D dress form (src/client/tryon3d.ts) wears, from public catalogue facts only: a colourway's name, its
// swatch colour and its public pictures (never a cost, a supplier or a private photo). Shared by the build (the 3D
// Studio's fabric list) and the product page (src/client/tryon-pdp.ts reads the page's own product JSON), so both
// dress the form the same way. Pure: no DOM, no fetch.

/** A public picture of a colourway (the catalogue's MediaItem, or the subset a product page carries). */
export interface TryOnMediaIn { src: string; w?: number; h?: number; kind: string; thumb?: { src: string }; swatch?: { src: string }; tile?: { src: string; w: number } }
export interface TryOnVariantIn { id: string; hex?: string; media?: TryOnMediaIn[] }
/** One colourway as the viewer takes it: `texture` is the fabric image (a real fabric's seamless tile, of `tileCm`
 *  centimetres; else its photo, which the viewer turns into a tile; else the drawn swatch), `model` the model picture
 *  shown when 3D is not available, `thumb` a small picture of the fabric for lists. */
export interface TryOnVariantOut { id: string; name: string; hex: string; texture: string; tileCm?: number; model?: string; thumb: string }
export interface TryOnItem { id: string; title: string; href: string; real: boolean; sheen: number; cloth?: Cloth; variants: TryOnVariantOut[] }
/** How the 3D Studio lights a fabric (release 10 Dec 2026): satin shines along its threads (an anisotropic highlight and a
 * clear coat), velours is a soft pile (a darker core, light caught at the edges), popeline is matte; the rest as before. */
export type Cloth = 'plain' | 'satin' | 'velvet' | 'matte';
export const CLOTH_CODE: Record<Cloth, number> = { plain: 0, satin: 1, velvet: 2, matte: 3 };
const CLOTH_OF_FAMILY: Record<string, Cloth> = { satin: 'satin', velours: 'velvet', popeline: 'matte' };
export const clothOf = (familyKey?: string): Cloth => CLOTH_OF_FAMILY[familyKey || ''] || 'plain';
/** The sheen the form uses for a cloth: satin at least 0.6, velours 0.5 (its pile sheen), popeline at most 0.05. */
export const clothSheen = (cloth: Cloth | undefined, sheen: number) => cloth === 'satin' ? Math.max(.6, sheen) : cloth === 'velvet' ? .5 : cloth === 'matte' ? Math.min(.05, sheen) : sheen;

/** A real fabric's tile is made at this many pixels per centimetre (peach/bolts/make_tiles.py), so its width gives its size.
 *  Since 3 December 2026 a real colourway's photo is its product picture (the fabric on a bolt, on white): the 3D form
 *  wears the tile, never that picture. */
export const TILE_PX_PER_CM = 20;
/** The drawn demo swatch of a colourway (scripts/build.ts writes one per sample colourway). */
export const swatchSrc = (id: string) => `/img/sw/${id}.svg`;
const pics = (v: TryOnVariantIn) => (v.media || []).filter(m => m && typeof m.src === 'string' && /^(\/|https:\/\/)/.test(m.src));

export function tryOnVariant(v: TryOnVariantIn, name: string): TryOnVariantOut {
  const m = pics(v);
  // the fabric itself: the real roll photo first, then an AI flat-fabric picture, then the drawing
  const fabric = m.find(x => x.kind === 'photo') || m.find(x => x.kind === 'idea-fabric') || m.find(x => x.kind === 'drawing');
  const model = m.find(x => x.kind === 'idea-model'), tile = fabric?.tile && /^(\/|https:\/\/)/.test(fabric.tile.src) && fabric.tile.w > 0 ? fabric.tile : null;
  return {
    id: v.id, name, hex: /^#[0-9a-f]{6}$/i.test(v.hex || '') ? v.hex! : '#C8B9A6',
    texture: tile ? tile.src : fabric ? fabric.src : swatchSrc(v.id), ...(tile ? { tileCm: Math.round(tile.w / TILE_PX_PER_CM * 10) / 10 } : {}), ...(model ? { model: model.src } : {}),
    // lists show the fabric to choose (its small square, else its picture); the model only when there is no fabric picture
    thumb: fabric?.swatch?.src || fabric?.thumb?.src || fabric?.src || model?.thumb?.src || model?.src || swatchSrc(v.id),
  };
}

/** Uses that a dress, a blouse and skirt or a shirt dress can show. */
export const GARMENT_USES = ['dress', 'top', 'skirt', 'evening'];
/** Fabrics the dress form wears: the real fabrics (the shop sells clothing fabric only) and the sample fabrics made
 *  for garments. Notions, furnishing fabrics and samples meant only for curtains, bags or coats are left out. */
export function wearable(p: { material?: string; uses?: string[]; real?: boolean; variants?: unknown[] }): boolean {
  if (!p || !p.variants?.length || p.material === 'notions' || p.material === 'home') return false;
  return !!p.real || !p.uses || p.uses.some(u => GARMENT_USES.includes(u));
}
/** The product's sheen (0 to 3 in the catalogue) as the viewer's 0..1. */
export const sheenOf = (s: unknown) => Math.round(Math.min(1, Math.max(0, Number(s) || 0) / 3) * 100) / 100;
/** The studio's order: real fabrics first, then the samples, each in catalogue order. */
export const realBeforeSamples = <T extends { real: boolean }>(xs: T[]) => xs.map((x, i) => [x, i] as const).sort((a, b) => Number(b[0].real) - Number(a[0].real) || a[1] - b[1]).map(([x]) => x);
