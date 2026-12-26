// The « Tissu » lists of the drop-down and the phone menu follow the live catalogue (fix round 6, 5 Dec 2026, checkers'
// problem 9). They are baked at each deploy (views/site.ts tissuBlock); a fabric the owner publishes or withdraws in the
// admin afterwards changed the cards at once (client/live-catalogue.ts) but not the menus' pictures, on every page, until
// the next deploy. This is what the menus must change, worked out from the same live data as the cards; the browser applies
// it (client/live-catalogue.ts overlayMenus). Pure: no page, no network.
import type { Lang, ProductPublic } from './types.ts';
import { fabricFamily } from './fabric-family.ts';
import { plaqueNo } from './atelier.ts';
import { pick } from './i18n.ts';

/** One real fabric of a menu: its id (the cards' data-id), its family's key, its number (N° …) and its shown name. */
export type MenuItem = { id: string; fam: string; n: number | null; name: string };
/** A live fabric as a menu entry: its family, its number and its name in this language, as the build writes them. */
export const menuItemOf = (p: ProductPublic, l: Lang): MenuItem => ({ id: p.id, fam: fabricFamily(p), n: plaqueNo(p.ref), name: pick(p.name, l) });
/** A family's small pictures as a menu shows them: the family's key and its fabrics' ids, in order. */
export type FamPics = { fam: string; ids: string[] };

/** Since Owner's order of 10 Dec 2026 the menus list each family once with up to `max` small pictures of its fabrics
 * (views/site.ts tissuBlock). `baked`: each family entry as the page has it; `live`: the live catalogue's fabrics. A
 * family keeps the pictures of its fabrics still live in it, in their order, then fills up to `max` with its other live
 * fabrics by number (without a number last). Only the families that change are returned; one left with no fabric has
 * no picture and hides. A family the menus do not list yet waits for the next deploy, which also brings its page. */
export function famPicsPlan(baked: readonly FamPics[], live: readonly MenuItem[], max = 3): FamPics[] {
  const now = new Map(live.map(x => [x.id, x])), order = (x: MenuItem) => x.n ?? Infinity;
  return baked.flatMap(b => {
    const ids = b.ids.filter(id => now.get(id)?.fam === b.fam).slice(0, max);
    for (const x of live.filter(x => x.fam === b.fam && !ids.includes(x.id)).sort((a, c) => order(a) - order(c))) { if (ids.length >= max) break; ids.push(x.id); }
    return ids.join() === b.ids.join() ? [] : [{ fam: b.fam, ids }];
  });
}
