// Addresses of the Journal and the targets an article may link to. A target that this build cannot honour (a print
// that is not in the catalogue, an article that is not published) resolves to null and the text stays plain: a
// Journal page never carries a dead link.
import type { Lang, MediaItem, ProductPublic, PublicVariant } from '../core/types.ts';
import type { Ctx } from '../views/site.ts';
import { path } from '../config/routes.ts';
import { isIdea } from '../core/design.ts';
import { JSEG } from './i18n.ts';
import type { Article, Env, FoundPrint, Garment } from './types.ts';
import { findPrint, printDef, realFabrics } from './prints.ts';

export const journalHome = (l: Lang) => `/${l}/${JSEG[l]}/`;
export const articlePath = (a: Article, l: Lang) => `${journalHome(l)}${a.t[l].slug}/`;
export const alternatesOf = (a: Article) => Object.fromEntries((Object.keys(a.t) as Lang[]).map(l => [l, articlePath(a, l)])) as Record<Lang, string>;
/** The metre estimate, which lives in the 3D Studio since 4 Dec 2026 (the calculator page is gone): opened on the
 * article's garment when it names one, so the reader gets the same figure in whole metres and adds it in one tap. */
const STUDIO_G: Record<string, string> = { dress: 'dress', skirt: 'skirt', top: 'blouse', blouse: 'blouse', trousers: 'trousers' };
export const calcHref = (e: Pick<Env, 'lang' | 'q'>, project?: string) => `${path(e.lang, 'studio')}${project && STUDIO_G[project] ? `?g=${STUDIO_G[project]}` : ''}`;
/** Contract C1 calls the blouse image `blouse`; the calculator and the shop's uses call the garment `top`. */
const garmentParam = (g: Garment) => g === 'top' ? 'blouse' : g;
export const productHref = (c: Ctx, p: ProductPublic, o: { garment?: Garment; variant?: PublicVariant } = {}) => {
  const q = [o.variant ? `v=${encodeURIComponent(o.variant.id)}` : '', o.garment ? `g=${garmentParam(o.garment)}` : ''].filter(Boolean).join('&');
  return c.productPath(p, c.lang) + (q ? `?${q}` : '');
};
export type Resolved = { href: string; product?: string; studio?: boolean } | null;
export function resolve(target: string, e: Env): Resolved {
  const [kind, a, b] = target.split(':');
  switch (kind) {
    case 'calc': return { href: calcHref(e, a), studio: true };
    case 'fabrics': return { href: path(e.lang, 'fabrics') };
    case 'help': return { href: path(e.lang, 'help') };
    case 'journal': return { href: journalHome(e.lang) };
    case 'art': { const x = e.all.find(y => y.id === a); return x ? { href: articlePath(x, e.lang) } : null; }
    case 'print': {
      if (!printDef(a)) throw new Error(`journal: unknown print "${a}" in a link of ${e.a.id}`);
      const f = findPrint(e.c.products, a);
      return f ? { href: productHref(e.c, f.p, { garment: (b as Garment) || undefined }), product: f.p.id } : null;
    }
  }
  throw new Error(`journal: unknown link target "${target}" in ${e.a.id}`);
}
export const modelOf = (v: Pick<PublicVariant, 'media'>): MediaItem | undefined => (v.media || []).find(m => m.kind === 'idea-model') || (v.media || []).find(m => isIdea(m));
export const photoOf = (v: Pick<PublicVariant, 'media'>): MediaItem | undefined => (v.media || []).find(m => m.kind === 'photo');
/** The picture that leads an article: the model of the first of its `lead` prints found, else of its own print, else none. */
export function leadOf(a: Article, c: Ctx): FoundPrint | undefined {
  for (const k of [...(a.print ? [a.print] : []), ...(a.lead || [])]) { const f = findPrint(c.products, k); if (f && modelOf(f.v)) return f; }
  return undefined;
}
/** The fabrics shown as cards under an article: its own prints first, then real fabrics that suit its garment. */
export function productsOf(a: Article, c: Ctx, limit = 4): ProductPublic[] {
  const own = [...(a.print ? [a.print] : []), ...(a.products || [])].map(k => findPrint(c.products, k)?.p).filter((p): p is ProductPublic => !!p);
  const rest = realFabrics(c.products).filter(p => !own.includes(p) && (!a.garment || p.uses.includes(a.garment)));
  return [...new Set([...own, ...rest])].slice(0, limit);
}
