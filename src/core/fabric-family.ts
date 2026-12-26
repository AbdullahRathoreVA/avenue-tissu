// The shop's fabric families (the public « Tissu » menu). The owner's resolution of 4 Dec 2026 (~10:20 PKT):
// - the admin shows Owner's eight names exactly, in his order: Fibrane peach, Coton dra, Velour, Viscose, Poplin, Satin,
//   Valentino, Johara; there is no other family (no « Privmat », no « Velvet ») until staff add one;
// - each family has a public name per language, editable by the owner (shop settings `families`), with the defaults of
//   research-4dec/FAMILIES.md section 1; the nine current prints are the Peach line, shown in public as « Peau de pêche »,
//   « Peach skin »… (Owner, 10 Dec 2026);
// - a family without a public name (Coton dra, Valentino, Johara today) is never public: no menu entry, page address,
//   structured data, search word or text. Its products still sell under their own names.
// « Valentino » and « Johara » / « Jouhara » are registered marks for fabrics (FAMILIES.md section 5): never a public
// name, so their keys are neutral and a public name containing them is refused.
// Names are trade names, not claims: nothing here says what a fabric is made of.
import type { Lang } from './types.ts';
import { slugify } from './catalog.ts';

const LS: readonly Lang[] = ['fr', 'en', 'es', 'de', 'it', 'ar'];
export type L6 = Record<Lang, string>;
export type FamilyDef = {
  key: string;
  /** The name the back office shows, exactly as Owner wrote it. */
  admin: string;
  /** The default public name per language; absent: the family is not public until the owner gives one. */
  pub?: L6;
  /** Fixed addresses (FAMILIES.md); absent: made from the public name. */
  slug?: L6;
  /** What the admin suggests as the public name when there is none yet. */
  hint?: Partial<L6>;
  /** Other spellings staff may type (and the keys used before 4 Dec 2026). */
  aliases: string[];
};
const all6 = (s: string): L6 => ({ fr: s, en: s, es: s, de: s, it: s, ar: s });
const six = (fr: string, en: string, es: string, de: string, it: string, ar: string): L6 => ({ fr, en, es, de, it, ar });

export const FABRIC_FAMILIES: readonly FamilyDef[] = [
  // Owner, 10 Dec 2026: every language says its own name; the address keeps « peach », and « peach » stays a search word
  // in every language (core/lexicon.ts). The owner can still change these names in the back office.
  { key: 'peach', admin: 'Fibrane peach', pub: six('Peau de pêche', 'Peach skin', 'Piel de melocotón', 'Pfirsichhaut', 'Pelle di pesca', 'جلد الخوخ'), slug: all6('peach'), aliases: ['fibranne-peach', 'fibrane-peach', 'peach'] },
  { key: 'coton-dra', admin: 'Coton dra', hint: six('Toile à drap', 'Sheeting', 'Tela para sábanas', 'Bettwäschestoff', 'Tela per lenzuola', 'قماش ملاءات'), aliases: ['coton-dra', 'coton-drap', 'kotdra'] },
  { key: 'velours', admin: 'Velour', pub: six('Velours', 'Velvet', 'Terciopelo', 'Samt', 'Velluto', 'مخمل'), slug: six('velours', 'velvet', 'terciopelo', 'samt', 'velluto', 'velvet'), aliases: ['velour', 'velours', 'velvet', 'samt', 'terciopelo', 'velluto'] },
  { key: 'viscose', admin: 'Viscose', pub: six('Viscose', 'Viscose', 'Viscosa', 'Viskose', 'Viscosa', 'فسكوز'), slug: six('viscose', 'viscose', 'viscosa', 'viskose', 'viscosa', 'viscose'), aliases: ['viscose', 'viscosa', 'viskose'] },
  { key: 'popeline', admin: 'Poplin', pub: six('Popeline', 'Poplin', 'Popelín', 'Popeline', 'Popeline', 'بوبلين'), slug: six('popeline', 'poplin', 'popelin', 'popeline', 'popeline', 'poplin'), aliases: ['poplin', 'popeline', 'popelin', 'popelina'] },
  { key: 'satin', admin: 'Satin', pub: six('Satin', 'Satin', 'Raso', 'Satin', 'Raso', 'ساتان'), slug: six('satin', 'satin', 'raso', 'satin', 'raso', 'satin'), aliases: ['satin', 'raso', 'saten'] },
  // Owner's fabrics of 18 Dec 2026: the jacquards (cloqué and satin jacquard), broderie anglaise and the crinkled prints
  { key: 'jacquard', admin: 'Jacquard', pub: six('Jacquard', 'Jacquard', 'Jacquard', 'Jacquard', 'Jacquard', 'جاكار'), slug: all6('jacquard'), aliases: ['jacquard', 'jacquart', 'jackor', 'jackord'] },
  { key: 'broderie', admin: 'Broderie anglaise', pub: six('Broderie anglaise', 'Broderie anglaise', 'Bordado inglés', 'Lochstickerei', 'Sangallo', 'تطريز إنجليزي'), slug: six('broderie-anglaise', 'broderie-anglaise', 'bordado-ingles', 'lochstickerei', 'sangallo', 'broderie-anglaise'), aliases: ['broderie-anglaise', 'broder-anglais', 'broderie', 'eyelet'] },
  { key: 'crepon', admin: 'Crépon (crinkle)', pub: six('Crépon', 'Crinkle', 'Crepé arrugado', 'Crinkle', 'Crinkle', 'قماش مجعّد'), slug: six('crepon', 'crinkle', 'crepe-arrugado', 'crinkle', 'crinkle', 'crinkle'), aliases: ['crepon', 'crinkle', 'crush', 'italian-crush'] },
  // Q5 to Owner: what fabric it is decides its public name (« Satin », « Crêpe envers satin » or « Crêpe maille »)
  { key: 'family-7', admin: 'Valentino', aliases: ['valentino'] },
  { key: 'family-8', admin: 'Johara', hint: six('Satin rayé', 'Striped satin', 'Raso a rayas', 'Streifensatin', 'Raso rigato', 'ساتان مقلّم'), aliases: ['johara', 'jouhara', 'jawhara'] },
];
const BY_KEY = new Map(FABRIC_FAMILIES.map(f => [f.key, f]));

/** Words that may never be a public family name: registered marks for fabrics (FAMILIES.md section 5). Checked on every
 * public name, the owner's included; the server also refuses the private material's name (src/worker/private-material.ts). */
export const MARK_WORDS = /valentino|j[oa]u?w?hara|armani|فالنتينو|جوهر|[أا]رماني/i;
export const familyNameAllowed = (s: string) => !MARK_WORDS.test(s);
/** Owner's own name for his printed silk, « Soie Armani », is the one public exception to the marks (Abdullah, 18 Dec 2026),
 * in its six languages and in its web addresses; « Armani » anywhere else, and every other mark, stays off the shop. */
export const ALLOWED_MARK_NAMES = /soie[ -]armani|armani[ -]silk|seda[ -]armani|armani[ -]seide|seta[ -]armani|حرير[ -]أرماني/gi;
export const withoutAllowedMarks = (s: string) => s.replace(ALLOWED_MARK_NAMES, ' ');
/** A product's public name: no registered mark but Owner's own « Soie Armani » (a family or a quality: never). */
export const productNameAllowed = (s: string) => !MARK_WORDS.test(withoutAllowedMarks(s));

// The owner's rule (checked 5 Dec 2026): the Peach fabrics' private material is never named on the public site, in any
// language; what they are made of is said only once the supplier confirms it in writing. The shop knows them by a neutral
// key (`peachskin`, the public name « Peau de pêche »). Since the release check of 11 Dec 2026 no shipped file can recognise
// the word either: the server and the build turn it into the key before anything public is made
// (src/worker/private-material.ts, never shipped; tests/public-files.test.ts P7).
export const PRIVATE_MATERIALS: readonly string[] = ['peachskin'];
export const isPrivateMaterial = (m?: string | null) => !!m && PRIVATE_MATERIALS.includes(m);

/** The family key for what staff chose or typed: a known family by its key, its admin name, an alias or a public name
 * in any language (« Velvet », « velours », « Fibranne peach »), otherwise the typed name as a slug. Empty stays empty. */
export function familyKey(typed: string): string {
  const k = slugify(typed || '');
  if (!k) return '';
  for (const f of FABRIC_FAMILIES) {
    if (f.key === k || slugify(f.admin) === k || f.aliases.includes(k)) return f.key;
    if (f.pub && Object.values(f.pub).some(n => slugify(n) === k)) return f.key;
    if (f.slug && Object.values(f.slug).includes(k)) return f.key;
  }
  return k.slice(0, 60);
}
export const knownFamily = (key: string) => BY_KEY.get(key);

/** A product's family: the one staff chose; the current prints (quality « Peach », no family chosen) are the Peach line. */
export const fabricFamily = (p: { family?: string; material?: string; type?: string }) => p.family ? (BY_KEY.has(p.family) ? p.family : familyKey(p.family)) : p.type === 'peach' ? 'peach' : '';
/** The name the back office shows: Owner's own words for the eight, the typed name for one staff added. */
export const familyAdminName = (key: string, typed = '') => BY_KEY.get(key)?.admin || typed || key;

/** The owner's public names (shop settings `families`): per family key, a name per language. */
export type FamilyNames = Record<string, Partial<Record<Lang, string>>>;
/** The public name of a family in a language, or '' when it has none (then it is never shown). The owner's name wins,
 * then the default; a language left empty takes the French; a family staff added takes the name they typed unless it is
 * a banned word. */
export function familyPublicName(key: string, l: Lang, names?: FamilyNames, typed = ''): string {
  const own = names?.[key], f = BY_KEY.get(key);
  const pick = own?.[l]?.trim() || own?.fr?.trim() || f?.pub?.[l] || (!f ? typed.trim() : '');
  return pick && familyNameAllowed(pick) ? pick : '';
}
/** The materials the search page's note names for its matches (« Aucun tissu en coton pour l'instant. Voici nos tissus, en
 * … »): each material's label; a private material by the product's public family instead (Poplin LOAD.md hard stop 3, 11 Dec
 * 2026: a poplin is never « peau de pêche »; the Peach prints keep it, their family's name), or nothing. */
export function materialsSaid(ps: readonly { material?: string; family?: string; familyName?: string; type?: string }[], t: (k: string) => string, l: Lang): string[] {
  const said = (p: (typeof ps)[number]) => {
    if (isPrivateMaterial(p.material)) { const f = fabricFamily(p); return f ? familyPublicName(f, l, undefined, p.familyName || '') : ''; }
    const s = p.material ? t(`mat.${p.material}`) : '';
    return s.startsWith('mat.') ? '' : s;
  };
  return [...new Set(ps.map(said).filter(Boolean))];
}
export const isPublicFamily = (key: string, names?: FamilyNames, typed = '') => !!key && !!familyPublicName(key, 'fr', names, typed);
/** The address segment of a public family: the fixed one of FAMILIES.md, else made from its public name (Arabic pages
 * use the English, as every other Arabic address does). '' when the family is not public. */
export function familyPublicSlug(key: string, l: Lang, names?: FamilyNames, typed = ''): string {
  if (!isPublicFamily(key, names, typed)) return '';
  const f = BY_KEY.get(key), own = names?.[key];
  if (f?.slug && !own) return f.slug[l];
  const base = l === 'ar' ? familyPublicName(key, 'en', names, typed) : familyPublicName(key, l, names, typed);
  return slugify(base) || slugify(familyPublicName(key, 'fr', names, typed)) || key;
}

/** The public families that have at least one product: known ones in Owner's order, then the ones staff added (A to Z).
 * A family without a public name is left out. */
export function publicFamiliesIn(products: { family?: string; familyName?: string; material?: string; type?: string }[], names?: FamilyNames): { key: string; typed: string }[] {
  const seen = new Map<string, string>();
  for (const p of products) { const k = fabricFamily(p); if (k && !seen.has(k)) seen.set(k, p.familyName || ''); }
  const known = FABRIC_FAMILIES.filter(f => seen.has(f.key)).map(f => ({ key: f.key, typed: '' }));
  const added = [...seen].filter(([k]) => !BY_KEY.has(k)).map(([key, typed]) => ({ key, typed })).sort((a, b) => (a.typed || a.key).localeCompare(b.typed || b.key, 'fr'));
  return [...known, ...added].filter(f => isPublicFamily(f.key, names, f.typed));
}

/** The addresses the families had before the owner's resolution (Part A, 4 Dec 2026, a « Privmat » family holding the
 * nine prints), each with where it now goes: the Peach page. */
// The ones that named the private material are answered by the Worker (src/worker/old-addresses.ts), never written here.
export const OLD_FAMILY_SLUGS: Record<Lang, string[]> = { fr: ['fibranne-peach'], en: ['fibranne-peach'], es: ['fibrana-peach'], de: ['fibranne-peach'], it: ['fibranna-peach'], ar: ['fibranne-peach'] };

/** Checks the owner's public names (PUT shop settings): known or staff keys, at most 40 characters, no banned word. */
export function familyNamesError(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'families must be an object';
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > 80) return 'at most 80 families';
  for (const [key, names] of entries) {
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(key)) return `not a family key: ${key.slice(0, 40)}`;
    if (!names || typeof names !== 'object' || Array.isArray(names)) return `names of ${key} must be an object`;
    for (const [l, n] of Object.entries(names as Record<string, unknown>)) {
      if (!(LS as string[]).includes(l)) return `unknown language ${l.slice(0, 5)} for ${key}`;
      if (typeof n !== 'string' || n.length > 40) return `the ${l} name of ${key} must be text of at most 40 characters`;
      if (!familyNameAllowed(n)) return `« ${n.slice(0, 40)} » cannot be a public name (a registered fabric mark)`;
    }
  }
  return null;
}
/** The owner's public names from anything: unknown or banned entries dropped, empty names dropped. Never throws. */
export function parseFamilyNames(v: unknown): FamilyNames | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: FamilyNames = {};
  for (const [key, names] of Object.entries(v as Record<string, unknown>).slice(0, 80)) {
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(key) || !names || typeof names !== 'object') continue;
    const keep: Partial<Record<Lang, string>> = {};
    for (const l of LS) { const n = (names as Record<string, unknown>)[l]; if (typeof n === 'string' && n.trim() && n.length <= 40 && familyNameAllowed(n)) keep[l] = n.trim(); }
    if (Object.keys(keep).length) out[key] = keep;
  }
  return Object.keys(out).length ? out : undefined;
}

// ---------- the in-season family first (Abdullah, 10 Dec 2026: « velvet is in season: put the velours family at the very top
// of the shop now (menu, listings, home), as an owner setting per season (winter and Christmas: velours first) ») ----------
/** The parts of the year (Paris; December to February is winter) and the Christmas season of config/events.ts. */
export const FAMILY_ORDER_KEYS = ['winter', 'spring', 'summer', 'autumn', 'christmas'] as const;
export type FamilyOrderKey = typeof FAMILY_ORDER_KEYS[number];
/** Per part of the year, the families that lead the shop, in order. The owner's entries replace the defaults one by one;
 * an empty list means no family leads then. */
export type FamilyOrder = Partial<Record<FamilyOrderKey, string[]>>;
// owner, 11 Dec 2026: velours in winter, at Christmas and in autumn; poplin, then peach in spring and summer
export const DEFAULT_FAMILY_ORDER: FamilyOrder = { winter: ['velours'], christmas: ['velours'], autumn: ['velours'], spring: ['popeline', 'peach'], summer: ['popeline', 'peach'] };
export const yearPart = (day: string): Exclude<FamilyOrderKey, 'christmas'> => { const m = Number(day.slice(5, 7)); return m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn'; };
/** The families that lead the shop on a day: Christmas's list while the Christmas season shows, else the part of the year's.
 * A family with no product leaves no empty place: the lead only reorders what the shop has. */
export function familyLead(day: string, order?: FamilyOrder, event?: string | null): string[] {
  const o = { ...DEFAULT_FAMILY_ORDER, ...(order || {}) };
  return [...(o[familyLeadKey(day, order, event)] || [])];
}
/** Which of the owner's lists applies that day (the admin says which one is in force today). */
export function familyLeadKey(day: string, order?: FamilyOrder, event?: string | null): FamilyOrderKey {
  const o = { ...DEFAULT_FAMILY_ORDER, ...(order || {}) };
  return event === 'christmas' && o.christmas ? 'christmas' : yearPart(day);
}
/** Stable: the items whose family leads come first, in the lead's order; the others keep their order. */
export function leadFirst<T>(xs: readonly T[], familyOf: (x: T) => string, lead: readonly string[]): T[] {
  if (!lead.length) return [...xs];
  const at = (x: T) => { const i = lead.indexOf(familyOf(x)); return i < 0 ? lead.length : i; };
  return xs.map((x, i) => ({ x, i, k: at(x) })).sort((a, b) => a.k - b.k || a.i - b.i).map(e => e.x);
}
const FAMILY_KEY = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** Checks the owner's order (PUT shop settings). */
export function familyOrderError(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'familyOrder must be an object of seasons';
  for (const [k, list] of Object.entries(v as Record<string, unknown>)) {
    if (!(FAMILY_ORDER_KEYS as readonly string[]).includes(k)) return `familyOrder: unknown season ${k.slice(0, 20)} (${FAMILY_ORDER_KEYS.join(', ')})`;
    if (!Array.isArray(list) || list.length > 20 || !list.every(x => typeof x === 'string' && FAMILY_KEY.test(x))) return `familyOrder ${k}: a list of at most 20 family keys`;
  }
  return null;
}
/** The owner's order from anything (keys normalised, « Velour » → velours); undefined when nothing is left. */
export function parseFamilyOrder(v: unknown): FamilyOrder | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: FamilyOrder = {};
  for (const k of FAMILY_ORDER_KEYS) {
    const list = (v as Record<string, unknown>)[k];
    if (Array.isArray(list)) out[k] = [...new Set(list.filter((x): x is string => typeof x === 'string').map(familyKey).filter(x => FAMILY_KEY.test(x)))].slice(0, 20);
  }
  return Object.keys(out).length ? out : undefined;
}
