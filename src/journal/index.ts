// The Journal plug-in (contract C3 of the Omega build plan; package B).
// The storefront build loads this module when the file exists, fills Ctx.journal from journalHome, journalLabel,
// journalCards and journalForProduct, and calls emitJournal once. Nothing here edits a shop file.
import { readFileSync } from 'node:fs';
import type { Lang, ProductPublic } from '../core/types.ts';
import type { Ctx } from '../views/site.ts';
import { nameOf } from '../views/site.ts';
import { altText } from '../views/media.ts';
import { LANG_LIST, pick } from '../core/i18n.ts';
import { fabricFamily } from '../core/fabric-family.ts';
import type { Article } from './types.ts';
import { ARTICLES } from './articles/index.ts';
import { JSEG, JSEG_OLD, journalLabel, typo } from './i18n.ts';
import { alternatesOf, articlePath, leadOf, modelOf } from './links.ts';
import { findPrint, printOf } from './prints.ts';
import { FIGURE_RE, figure, qualityOf } from './figures.ts';
import { articlePage, imagesOf, indexPage, minutesOf } from './render.ts';

export type JournalCard = { id: string; href: string; title: string; excerpt: string; minutes: number; date: string;
  image?: { src: string; w: number; h: number; alt: string; idea: boolean } };
export { journalLabel };
export const journalHome = (lang: Lang) => `/${lang}/${JSEG[lang]}/`;
/** The old addresses (/journal/, /diario/) to the blog, 301, for ever: six fixed lines, then six splat lines (BLOG.md D10). */
export const journalRedirects = () => ({
  fixed: LANG_LIST.map(l => `/${l}/${JSEG_OLD[l]} /${l}/${JSEG[l]}/ 301`),
  splat: LANG_LIST.map(l => `/${l}/${JSEG_OLD[l]}/* /${l}/${JSEG[l]}/:splat 301`),
});

/** The articles this catalogue can carry, in reading order: a print guide exists only while its print is sold. */
export function published(c: Pick<Ctx, 'products'>): Article[] {
  // a title or a description may quote a figure too ({width}, {price}): it is computed here, once, for each language
  const q = qualityOf(c.products), fill = (s: string, l: Lang) => typo(s, l).replace(FIGURE_RE, (_m, k: string) => figure(k, { q, lang: l, products: c.products }).text);
  return ARTICLES.filter(a => !a.print || !!findPrint(c.products, a.print)).sort((a, b) => a.order - b.order)
    .map(a => ({ ...a, t: Object.fromEntries(LANG_LIST.map(l => [l, { ...a.t[l], title: fill(a.t[l].title, l), desc: fill(a.t[l].desc, l), body: typo(a.t[l].body, l) }])) as Article['t'] }));
}
const inWindow = (a: Article, now: string) => { const d = now.slice(5, 10), f = a.featured; return !!f && (f.from <= f.to ? d >= f.from && d <= f.to : d >= f.from || d <= f.to); };
function toCard(a: Article, c: Ctx): JournalCard {
  const l = c.lang, f = leadOf(a, c), m = f && modelOf(f.v), t = m?.thumb || m;
  return { id: a.id, href: articlePath(a, l), title: a.t[l].title, excerpt: a.t[l].desc, minutes: minutesOf(a, l), date: a.updated || a.date,
    ...(f && t ? { image: { src: t.src, w: t.w, h: t.h, alt: altText(nameOf(f.p, l), pick(f.v.colourName, l) || f.v.colour, m!, c.t), idea: true } } : {}) };
}
/** Cards for the shop's own pages (home, footer): the article of the season first, then the core guides, then the rest. */
export function journalCards(c: Ctx, limit = 3): JournalCard[] {
  const all = published(c), rank = (a: Article) => inWindow(a, c.now) ? 0 : a.kind === 'core' ? 1 : 2;
  return [...all].sort((a, b) => rank(a) - rank(b) || a.order - b.order).slice(0, limit).map(a => toCard(a, c));
}
/** For a product page: the guide of its print, then the article that answers the doubt left at that point (care), then length. */
export function journalForProduct(p: ProductPublic, c: Ctx, limit = 2): JournalCard[] {
  // the care article is about the peach-skin quality: another family (popeline, satin, velours) never links it as its care
  // guide (fixer round, 10 Dec 2026)
  const all = published(c), d = printOf(p), ids = [all.find(a => d && a.print === d.key)?.id, ...(fabricFamily(p) === 'peach' ? ['entretien'] : []), 'metrage', 'robe'];
  return ids.map(id => all.find(a => a.id === id)).filter((a): a is Article => !!a).slice(0, limit).map(a => toCard(a, c));
}
const css = () => readFileSync(new URL('./journal.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim() + '\n';

export function emitJournal(api: { langs: Lang[]; ctxFor(l: Lang): Ctx;
  emit(path: string, html: string, lang: Lang, alternates: Partial<Record<Lang, string>>, index?: boolean, images?: string[], lastmod?: string): void;
  write(path: string, content: string | Buffer): void }): { pages: number } {
  let pages = 0;
  const only = (alts: Record<Lang, string>) => Object.fromEntries(api.langs.map(l => [l, alts[l]])) as Partial<Record<Lang, string>>;
  for (const l of api.langs) {
    const c = api.ctxFor(l), all = published(c), q = qualityOf(c.products);
    const home = Object.fromEntries(api.langs.map(x => [x, journalHome(x)])) as Partial<Record<Lang, string>>;
    const latest = all.map(a => a.updated || a.date).sort().pop();
    api.emit(journalHome(l), indexPage(c, all, all.find(a => inWindow(a, c.now))), l, home, true, undefined, latest);
    pages++;
    for (const a of all) { api.emit(articlePath(a, l), articlePage(a, c, all, q), l, only(alternatesOf(a)), true, imagesOf(a, c), a.updated || a.date); pages++; }
  }
  api.write('css/journal.css', css());
  return { pages };
}
