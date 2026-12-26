import type { Lang } from './types.ts';

// Language registry (BCP 47). `status` is honest coverage, shown in the admin and the report.
export const LANGS: Record<Lang, { name: string; intl: string; dir: 'ltr' | 'rtl'; status: 'complete' | 'draft'; og: string }> = {
  fr: { name: 'Français', intl: 'fr-FR', dir: 'ltr', status: 'complete', og: 'fr_FR' },
  en: { name: 'English', intl: 'en-GB', dir: 'ltr', status: 'complete', og: 'en_GB' },
  es: { name: 'Español', intl: 'es-ES', dir: 'ltr', status: 'complete', og: 'es_ES' },
  de: { name: 'Deutsch', intl: 'de-DE', dir: 'ltr', status: 'draft', og: 'de_DE' },
  it: { name: 'Italiano', intl: 'it-IT', dir: 'ltr', status: 'draft', og: 'it_IT' },
  ar: { name: 'العربية', intl: 'ar-u-nu-latn', dir: 'rtl', status: 'draft', og: 'ar_AR' },
};
export const LANG_LIST = Object.keys(LANGS) as Lang[];
export const DEFAULT_LANG: Lang = 'fr';
// Ready in the architecture, not offered to customers until translated and reviewed.
export const PLANNED = ['nl', 'pt', 'pl', 'ur', 'tr', 'el', 'ro', 'sv', 'da', 'nb', 'fi', 'cs', 'hu', 'ja', 'ko', 'zh-Hans', 'fa', 'he', 'hi'];
// Languages we serve in each country, best first. The country decides the first page (the owner's rule:
// Germany opens in German, France in French); the browser only breaks ties inside a multilingual country.
// A choice the visitor made always wins, and every page links to every language.
export const COUNTRY_LANGS: Record<string, Lang[]> = {
  FR: ['fr'], MC: ['fr'], MA: ['fr', 'ar'], TN: ['fr', 'ar'], DZ: ['fr', 'ar'], SN: ['fr'], CI: ['fr'],
  BE: ['fr', 'de', 'en'], LU: ['fr', 'de'], CH: ['de', 'fr', 'it'], CA: ['en', 'fr'],
  DE: ['de'], AT: ['de'], LI: ['de'], IT: ['it'], SM: ['it'], VA: ['it'],
  ES: ['es'], MX: ['es'], AR: ['es'], CO: ['es'], CL: ['es'], PE: ['es'], UY: ['es'], EC: ['es'], VE: ['es'],
  GB: ['en'], IE: ['en'], US: ['en'], AU: ['en'], NZ: ['en'], MT: ['en'], PK: ['en'], IN: ['en'], NL: ['en', 'de'],
  SE: ['en'], DK: ['en', 'de'], NO: ['en'], FI: ['en'], PT: ['es', 'en'],
  SA: ['ar'], AE: ['ar', 'en'], QA: ['ar', 'en'], KW: ['ar'], BH: ['ar'], OM: ['ar'], EG: ['ar'], JO: ['ar'], LB: ['ar', 'fr'], IQ: ['ar'],
};
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k); // older Safari lacks Object.hasOwn
/** One of the six languages (own keys only: a cookie or Accept-Language saying « constructor » is no language). */
export const isLang = (x?: string | null): x is Lang => typeof x === 'string' && own(LANGS, x);
/** The first of the browser's languages (« fr-CH », « de ») that the shop speaks, or null. */
export function browserLang(browser: readonly string[] = []): Lang | null {
  for (const b of browser) { const base = String(b).toLowerCase().split('-')[0]; if (isLang(base)) return base; }
  return null;
}
/**
 * Pick a language. Order: explicit choice, saved choice, language in the URL, the visitor's country
 * (browser languages only choose inside that country's list), then browser languages, then French,
 * the owner's default (5 Dec 2026), when neither the country nor the browser names one of the six.
 */
export function negotiate(s: { explicit?: string | null; saved?: string | null; url?: string | null; browser?: readonly string[]; country?: string | null }): Lang {
  if (isLang(s.explicit)) return s.explicit;
  if (isLang(s.saved)) return s.saved;
  if (isLang(s.url)) return s.url;
  const bases = (s.browser || []).map(b => String(b).toLowerCase().split('-')[0]).filter(Boolean);
  const cc = s.country ? s.country.toUpperCase() : '';
  const list = cc && own(COUNTRY_LANGS, cc) ? COUNTRY_LANGS[cc] : undefined;
  if (list) return (bases.find(b => (list as string[]).includes(b)) as Lang | undefined) || list[0];
  return browserLang(s.browser) || DEFAULT_LANG;
}
export type Dict = Record<string, string>;
/** Translate with {placeholders}; falls back to French then to the key so a gap is visible, never blank. */
export function makeT(d: Dict, fallback: Dict) {
  return (key: string, vars?: Record<string, string | number>): string => {
    let s = d[key] ?? fallback[key] ?? key;
    if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
    return s;
  };
}
export const pick = (l: Partial<Record<Lang, string>> | undefined, lang: Lang): string => (l && (l[lang] || l.en || l.fr)) || '';
/** « Gris : Épuisé » (French puts a space before the colon), « Grey: Sold out » in the other languages: a colour with its
 * state, the same words in the built page, in the Worker's live patch and in the page script (release check of 11 Dec 2026:
 * a sold-out swatch gave only its colour name to its tooltip and to a screen reader). */
/** The colon after a label: French puts a space before it (« Couleur : »), the other languages do not (« Farbe: »). */
export const labelColon = (lang: string): string => lang === 'fr' ? ' : ' : ': ';
/** The name a screen reader gives the breadcrumb trail, in the page's language. */
export const CRUMBS_LABEL: Record<Lang, string> = { fr: 'Fil d’Ariane', en: 'Breadcrumb', es: 'Ruta de navegación', de: 'Brotkrümelnavigation', it: 'Percorso di navigazione', ar: 'مسار التنقل' };
export const colourState = (lang: string, colour: string, state: string): string => `${colour}${lang === 'fr' ? ' : ' : ': '}${state}`;
