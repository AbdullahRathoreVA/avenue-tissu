// The Peach fabrics' private material (the owner's rule, 5 Dec 2026: its name never appears on the public site, in any
// language; what the Peach fabrics are made of is said only once the supplier confirms it in writing). Everything that
// recognises the word lives here, on the server and in the build only: src/worker is not among the scripts the shop ships
// (scripts/build.ts ships src/core, src/client, src/i18n, src/config and src/views to every shopper). Release check of
// 11 Dec 2026: core/lexicon.ts kept the spellings a visitor might type backwards (and the search answered « Nous avons
// compris : Peau de pêche », which told anyone what the Peach fabrics are), core/fabric-family.ts held this pattern and
// core/design.ts the one that turned the word into the Peach key; tests/public-files.test.ts P7 now reads every shipped
// script for it. The shop itself only ever sees the neutral key (`peachskin`, shown as « Peau de pêche »): the server and
// the build turn what staff typed into it before anything public is made (publicFacts). The patterns themselves are in
// ./private-words.ts (23 Dec 2026), the one file the public copy of this repository replaces with a stand-in.
import { materialKey, type PublishedDesign } from '../core/design.ts';
import { familyKey, familyNamesError, isPrivateMaterial as isPeachKey, PRIVATE_MATERIALS, type FamilyNames } from '../core/fabric-family.ts';
import { slugify } from '../core/catalog.ts';
import { PRIVATE_SLUG, PRIVATE_TYPED, PRIVATE_WORDS } from './private-words.ts';

export { PRIVATE_WORDS };

/** True for what staff or a model wrote that names the private material: one of its spellings, or a material typed as
 * the supplier writes it (« Priv-mat », « Privmat. »). */
export const isPrivateWord = (s?: string | null) => !!s && (PRIVATE_WORDS.test(s) || PRIVATE_TYPED.test(s) || PRIVATE_SLUG.test(slugify(s)));
/** True for the Peach fabrics' material: its neutral key, or a key or typed word from before (core/fabric-family.ts
 * isPrivateMaterial knows the key only). */
export const isPrivateMaterial = (m?: string | null) => isPeachKey(m) || isPrivateWord(m);
/** The shop's material key for what staff typed: the private material's words give the Peach fabrics' neutral key. */
export const shopMaterialKey = (typed: string) => isPrivateWord(typed) ? PRIVATE_MATERIALS[0] : materialKey(typed || '');
/** The family key for what staff typed: the private material's word (a snapshot from before 4 Dec 2026) is the Peach family. */
export const shopFamilyKey = (typed: string) => isPrivateWord(typed) ? 'peach' : familyKey(typed || '');

/** A published snapshot's facts as anything public is made from them (the /api/designs answer, the build, the Worker's own
 * catalogue and pages, the owner's shop preview): the material by its shop key, no composition that names the private
 * material, the family by its key. Nothing else changes. */
export function publicFacts<T extends Pick<PublishedDesign, 'material' | 'composition'> & { family?: string }>(d: T): T {
  const out = { ...d, material: shopMaterialKey(d.material || ''), composition: isPrivateWord(d.composition || '') ? '' : d.composition };
  if (d.family) out.family = shopFamilyKey(d.family);
  return out;
}

/** The owner's public family names without any that names the private material (the build reads them so: a name stored
 * before the server refused it never reaches a page). */
export function publicFamilyNames(names?: FamilyNames): FamilyNames | undefined {
  if (!names) return names;
  const out: FamilyNames = {};
  for (const [k, ns] of Object.entries(names)) {
    const keep = Object.fromEntries(Object.entries(ns).filter(([, n]) => n && !isPrivateWord(n)));
    if (Object.keys(keep).length) out[k] = keep;
  }
  return Object.keys(out).length ? out : undefined;
}
/** The owner's public family names (PUT shop settings): the shop's checks (core/fabric-family.ts familyNamesError), and
 * never the private material's name. */
export function familyNamesProblem(v: unknown): string | null {
  const e = familyNamesError(v);
  if (e) return e;
  for (const names of Object.values(v as Record<string, Record<string, string>>)) {
    for (const n of Object.values(names)) if (isPrivateWord(n)) return `« ${n.slice(0, 40)} » cannot be a public name (the private material's name)`;
  }
  return null;
}
