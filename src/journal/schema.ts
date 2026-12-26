// Structured data of the Journal: Article and BreadcrumbList on an article, CollectionPage with an ItemList on the
// index. Everything here is also visible on the page (title, description, dates, pictures).
import { metaDesc, type Ctx } from '../views/site.ts';
import { BRAND } from '../config/brand.ts';
import type { Article } from './types.ts';
import { articlePath, journalHome } from './links.ts';
import { jt, journalLabel } from './i18n.ts';

const org = (c: Ctx) => ({ '@type': 'Organization', '@id': `${c.base}/#org`, name: BRAND.name, url: `${c.base}/`, logo: { '@type': 'ImageObject', url: `${c.base}/brand/logo-horizontal.png` } });
export const crumbLd = (c: Ctx, items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${c.base}${href}` })) });

/** `fabrics`: the fabrics the article offers to buy, named as products it mentions (their pages carry the Product data). */
export function articleLd(a: Article, c: Ctx, crumb: [string, string][], images: string[], wordCount: number, fabrics: { name: string; url: string }[] = []): unknown[] {
  const l = c.lang, url = `${c.base}${articlePath(a, l)}`;
  return [{
    '@context': 'https://schema.org', '@type': 'Article', '@id': `${url}#article`, headline: a.t[l].title, description: metaDesc(a.t[l].desc), inLanguage: l,
    ...(images.length ? { image: images.map(s => `${c.base}${s}`) } : {}),
    datePublished: a.date, dateModified: a.updated || a.date, wordCount, articleSection: jt(l, `kind.${a.kind}`),
    author: org(c), publisher: org(c), mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    ...(fabrics.length ? { mentions: fabrics.map(f => ({ '@type': 'Product', name: f.name, url: `${c.base}${f.url}` })) } : {}),
    isPartOf: { '@type': 'Blog', '@id': `${c.base}${journalHome(l)}#journal`, name: `${journalLabel[l]} · ${BRAND.name}` },
  }, crumbLd(c, crumb)];
}
export function indexLd(c: Ctx, all: Article[], crumb: [string, string][]): unknown[] {
  const l = c.lang, url = `${c.base}${journalHome(l)}`;
  return [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', '@id': `${url}#journal`, url, name: jt(l, 'index.title'), description: jt(l, 'index.desc'), inLanguage: l,
    publisher: org(c),
    mainEntity: { '@type': 'ItemList', numberOfItems: all.length, itemListElement: all.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${c.base}${articlePath(a, l)}`, name: a.t[l].title })) },
  }, crumbLd(c, crumb)];
}
