// The family addresses of Part A (4 Dec 2026) that named the Peach fabrics' private material. No public file may carry
// that word (second check, 11 Dec 2026), so they are not written in _redirects: the Worker answers them with a permanent
// redirect to the Peach page (the owner's own address for it when the shop settings give one, else its fixed one), or to
// the shop when there is no Peach page. An address that is a page again is served as a page (asked only after a 404).
import type { Lang } from '../core/types.ts';
import { LANG_LIST } from '../core/i18n.ts';
import { path } from '../config/routes.ts';
import { familyPublicSlug, type FamilyNames } from '../core/fabric-family.ts';

export const OLD_PRIVATE_SLUGS: Record<Lang, string[]> = { fr: ['privmat'], en: ['privmat'], es: ['privmat'], de: ['privmat'], it: ['privmat'], ar: ['privmat'] };
const OLD_PATHS = new Set(LANG_LIST.flatMap(l => OLD_PRIVATE_SLUGS[l].flatMap(s => { const p = path(l, 'fabrics', s); return [p, p.replace(/\/$/, '')]; })));

/** Where an old address leads, or null when `pathname` is not one. `has` says whether the asset layer holds a page there. */
export async function oldFamilyTarget(pathname: string, has: (p: string) => Promise<boolean>, names?: FamilyNames): Promise<string | null> {
  if (!OLD_PATHS.has(pathname)) return null;
  const l = pathname.split('/')[1] as Lang;
  const own = names?.peach ? familyPublicSlug('peach', l, names) : '', fixed = familyPublicSlug('peach', l);
  for (const slug of [own, fixed].filter(Boolean)) { const to = path(l, 'fabrics', slug); if (await has(to)) return to; }
  return path(l, 'fabrics');
}

/** The Worker's answer for a path the asset layer does not hold: a 301 for an old address, else null. */
export async function oldAddress(url: URL, assets: { fetch(r: Request): Promise<Response> }, names: () => Promise<FamilyNames | undefined>): Promise<Response | null> {
  if (!OLD_PATHS.has(url.pathname)) return null;
  const to = await oldFamilyTarget(url.pathname, async p => { const r = await assets.fetch(new Request(new URL(p, url.origin))); await r.body?.cancel(); return r.ok; }, await names().catch(() => undefined));
  return to ? new Response(null, { status: 301, headers: { location: to + url.search, 'cache-control': 'public, max-age=3600' } }) : null;
}
