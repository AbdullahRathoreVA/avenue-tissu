import type { Lang } from '../core/types.ts';
import { makeT, LANG_LIST, type Dict } from '../core/i18n.ts';
import fr from '../i18n/fr.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import ar from '../i18n/ar.ts';
import { buildCatalog } from './catalog.ts';

export const DICTS: Record<Lang, Dict> = { fr, en, es, de, it, ar };
export const T = Object.fromEntries(LANG_LIST.map(l => [l, makeT(DICTS[l], fr)])) as Record<Lang, ReturnType<typeof makeT>>;
export const tr = (lang: Lang, key: string, vars?: Record<string, string | number>) => T[lang](key, vars);
export function loadCatalog() {
  const typeNames = Object.fromEntries(LANG_LIST.map(l => [l, (t: string) => T[l](`type.${t}`)])) as Record<Lang, (t: string) => string>;
  const coupon = Object.fromEntries(LANG_LIST.map(l => [l, (len: string) => T[l]('coupon', { len })])) as Record<Lang, (len: string) => string>;
  return buildCatalog(typeNames, coupon);
}
