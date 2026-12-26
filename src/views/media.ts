// Pictures of a colourway, shared by the static pages (views/site.ts) and the browser (client/pdp.ts, client/pages.ts),
// so a page drawn by the build and one redrawn after a colour change are the same: the model (marked
// "Sewing idea") leads and the real photo of the roll is one hover, swipe or tap away. Pure string builders, no DOM.
import type { MediaItem, ProductPublic, PublicVariant } from '../core/types.ts';
import { galleryOf, isIdea } from '../core/design.ts';

/** The visible labels, in the page's language. `idea` marks a model picture ("Sewing idea"): no public text says how the
 * picture was made (owner decision, 3 December 2026; tests/no-ai-label.test.ts). */
export type MediaLabels = { idea: string; photo: string; drawing: string };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const CARD_SIZES = '(min-width: 1100px) 22vw, (min-width: 720px) 30vw, 46vw';
export const GALLERY_SIZES = '(min-width: 960px) 52vw, 100vw';
const srcset = (m: MediaItem, sizes: string) => m.thumb ? ` srcset="${esc(m.thumb.src)} ${m.thumb.w}w, ${esc(m.src)} ${m.w}w" sizes="${sizes}"` : '';
export const kindLabel = (m: Pick<MediaItem, 'kind'>, L: MediaLabels) => isIdea(m) ? L.idea : m.kind === 'drawing' ? L.drawing : L.photo;
/** A picture's alt text: the print, the colour, then what the picture shows. A model picture names the garment it shows
 * as a sewing idea (fix round 1, end test 4 Dec 2026: "donna che indossa un capo..." named no garment). */
export function altText(name: string, colour: string, m: Pick<MediaItem, 'kind' | 'garment'>, t: (key: string, vars?: Record<string, string>) => string): string {
  if (!isIdea(m)) return `${name}, ${colour}: ${t(m.kind === 'drawing' ? 'alt.drawing' : 'alt.photo')}`;
  const g = t(`alt.g.${m.garment || 'any'}`);
  return `${name}, ${colour}: ${t('alt.model', { garment: g === `alt.g.${m.garment}` ? t('alt.g.any') : g })}`;
}
/** The colourway a card shows: the one the owner chose first, else the first that can be ordered. */
export const shownVariant = (p: Pick<ProductPublic, 'variants' | 'defaultVariant'>) => p.variants.find(v => v.id === p.defaultVariant && v.stock !== 'out') || p.variants.find(v => v.stock !== 'out') || p.variants[0];

/**
 * The picture area of a product card, or null when the colourway has no picture (a sample keeps its drawn swatch).
 * Cover first (model, "Sewing idea"), then the real photo: it fades in on hover with a mouse, and is the second slide of a
 * swipe on phones. The link is hidden from screen readers (the title link names the product).
 */
export function cardMediaHtml(p: Pick<ProductPublic, 'cover' | 'variants' | 'defaultVariant'>, v: PublicVariant, href: string, L: MediaLabels, eager = false): string | null {
  // the fabric itself first, then its sewing idea one hover or swipe away (Owner, 10 Dec 2026: « fabric first, everywhere »)
  const all = galleryOf(p, v), cover = all[0], second = all.find((m, i) => i > 0 && isIdea(m)) || all[1];
  if (!cover) return null;
  const img = (m: MediaItem, cls: string, load: string) => {
    const t = m.thumb || m;
    return `<img class="${cls}${m.kind === 'photo' ? ' cm-photo' : ''}" src="${esc(t.src)}"${srcset(m, CARD_SIZES)} alt="" width="${t.w}" height="${t.h}" ${load}>`;
  };
  return `<a class="card-media pinked cm" href="${esc(href)}" tabindex="-1" aria-hidden="true"><span class="cm-track">${img(cover, 'cm-cover', eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"')}${second ? img(second, 'cm-alt', 'loading="lazy" decoding="async"') : ''}</span>`
    + `${isIdea(cover) ? `<span class="idea-mark">${esc(L.idea)}</span>` : ''}${second ? `<span class="cm-alt-mark${isIdea(second) ? ' cm-alt-idea' : ''}">${esc(kindLabel(second, L))}</span><span class="cm-dots"><i></i><i></i></span>` : ''}</a>`;
}

/**
 * The shape of the frame a picture is shown in (width / height): its own shape, kept between 3:4 and 4:3 so a model
 * (4:5) and a product photo (1:1) show whole, while a long strip cut from a roll photo fills the frame instead of
 * standing as a thin band in an empty box (owner, 3 December 2026).
 */
export const frameRatio = (m: Pick<MediaItem, 'w' | 'h'>) => Math.round(Math.min(4 / 3, Math.max(3 / 4, (m.w || 1) / (m.h || 1))) * 1000) / 1000;
/** The best copy of a picture for the full-screen viewer: the zoom rendition when there is one, else the page picture. */
export const fullOf = (m: MediaItem) => m.zoom || { src: m.src, w: m.w, h: m.h };
/** The slides of a product page gallery (one per picture of the colourway), in gallery order. */
export function slidesHtml(p: Pick<ProductPublic, 'cover'>, v: PublicVariant, alt: (m: MediaItem) => string, L: MediaLabels): string {
  return galleryOf(p, v).map((m, i) => { const f = fullOf(m); return `<li class="rg-slide${m.kind === 'photo' ? ' rg-photo' : ''}" data-kind="${m.kind}" data-ar="${frameRatio(m)}"${m.garment ? ` data-garment="${m.garment}"` : ''}${m.kind === 'photo' && m.tile ? ` data-tile="${esc(m.tile.src)}" data-tw="${m.tile.w}" data-th="${m.tile.h}"` : ''}><img src="${esc(m.src)}"${srcset(m, GALLERY_SIZES)} alt="${esc(alt(m))}" width="${m.w}" height="${m.h}" data-full="${esc(f.src)}" data-fw="${f.w}" data-fh="${f.h}"${i ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}>`
    + `<span class="${isIdea(m) ? 'idea-mark' : 'real-mark'}">${esc(kindLabel(m, L))}</span></li>`; }).join('');
}
/** The small dots under the picture on phones (where the thumbnails are hidden): one per picture, the shown one filled. */
export function dotsHtml(p: Pick<ProductPublic, 'cover'>, v: PublicVariant): string {
  const n = galleryOf(p, v).length;
  return n > 1 ? Array.from({ length: n }, (_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('') : '';
}
/** The thumbnails under the gallery (buttons that open a slide). */
export function thumbsHtml(p: Pick<ProductPublic, 'cover'>, v: PublicVariant, L: MediaLabels): string {
  return galleryOf(p, v).map((m, i) => { const t = m.thumb || m; return `<button type="button" class="rg-th${isIdea(m) ? ' rg-th-idea' : ''}" data-go="${i}" aria-pressed="${i === 0}"><img src="${esc(t.src)}" alt="" width="${t.w}" height="${t.h}" loading="lazy" decoding="async"><span class="sr">${esc(kindLabel(m, L))}</span></button>`; }).join('');
}
/** A small picture standing for a product among names (search suggestions): its cover (the fabric), else its swatch. */
export function coverThumb(p: Pick<ProductPublic, 'cover' | 'variants' | 'defaultVariant'>): string {
  const v = shownVariant(p), m = galleryOf(p, v)[0];
  return m ? (m.thumb || m).src : `/img/sw/${v.id}.svg`;
}
/** A small picture for lines (basket, checkout, the advisor): the real photo of the roll, the fabric bought. */
export function lineThumb(v: Pick<PublicVariant, 'id' | 'media'>): string {
  const m = (v.media || []).find(x => x.kind === 'photo');
  return m ? (m.swatch || m.thumb || m).src : `/img/sw/${v.id}.svg`;
}
