// Blocks to HTML, and the two page templates of the Journal (index, article). Pages go through the shop's own
// page() so header, footer, consent bar and scripts are the shop's; the Journal adds one stylesheet and no script.
import type { Lang, MediaItem, ProductPublic, PublicVariant } from '../core/types.ts';
import { esc, nameOf, page, type Ctx } from '../views/site.ts';
import { CRUMBS_LABEL, LANGS, colourState, pick } from '../core/i18n.ts';
import { path } from '../config/routes.ts';
import { BRAND } from '../config/brand.ts';
import type { Article, Block, Env, FoundPrint, Garment, Quality, Size } from './types.ts';
import { GARMENTS, SIZES } from './types.ts';
import { calculate } from '../core/calculator.ts';
import { lineTotal } from '../core/money.ts';
import { parse, plain, words } from './blocks.ts';
import { FIGURE_RE, PRESETS, costOf, estimate, figure, fmtCm, fmtEur, fmtM, fmtRange, skirtWaistMax } from './figures.ts';
import { jt, journalLabel, moodOf, typo } from './i18n.ts';
import { diagram } from './diagrams.ts';
import { alternatesOf, articlePath, calcHref, journalHome, leadOf, modelOf, photoOf, productHref, productsOf, resolve } from './links.ts';
import { findPrint, printDef, printOf, realFabrics, shown } from './prints.ts';
import { articleLd, indexLd } from './schema.ts';
import { altText } from '../views/media.ts';
import { FABRIC_FAMILIES, fabricFamily, knownFamily } from '../core/fabric-family.ts';
import { captionOf } from './captions.ts';
import { FAMILY_PRAISE } from '../core/family-praise.ts';

/** The owner may still ask to drop the "Sewing idea" mark from model pictures: one switch for the whole Journal. */
// « Nos tissus » (Abdullah, 20 Dec 2026): every fabric on sale, family by family, each with a short line written from its
// own facts (family, width, colours, uses), so a fabric added in the back office is in the Journal at the next build.
const USE6: Record<string, Record<Lang, string>> = {
  dress: { fr: 'robes', en: 'dresses', es: 'vestidos', de: 'Kleider', it: 'abiti', ar: 'الفساتين' },
  top: { fr: 'blouses', en: 'blouses', es: 'blusas', de: 'Blusen', it: 'bluse', ar: 'البلوزات' },
  skirt: { fr: 'jupes', en: 'skirts', es: 'faldas', de: 'Röcke', it: 'gonne', ar: 'التنانير' },
  evening: { fr: 'tenues de soirée', en: 'evening wear', es: 'ropa de fiesta', de: 'Abendmode', it: 'abiti da sera', ar: 'ملابس السهرة' },
};
const AND6: Record<Lang, string> = { fr: ' et ', en: ' and ', es: ' y ', de: ' und ', it: ' e ', ar: ' و' };
const CUT6: Record<Lang, [string, string]> = {
  fr: ['coupé au mètre', 'vendu en coupon'], en: ['cut by the metre', 'sold as a fixed piece'], es: ['cortado por metros', 'vendido en cupón'],
  de: ['meterweise zugeschnitten', 'als Coupon verkauft'], it: ['tagliato al metro', 'venduto a taglio'], ar: ['يُقص بالمتر', 'يُباع كقطعة'],
};
const CAT6: Record<Lang, (f: string, w: number, n: number, cols: string, uses: string, k: string) => string> = {
  fr: (f, w, n, c, u, k) => `${f}, ${k}. ${n} coloris : ${c}.${u ? ` Idéal pour les ${u}.` : ''}`,
  en: (f, w, n, c, u, k) => `${f}, ${k}. ${n} colours: ${c}.${u ? ` Made for ${u}.` : ''}`,
  es: (f, w, n, c, u, k) => `${f}, ${k}. ${n} colores: ${c}.${u ? ` Ideal para ${u}.` : ''}`,
  de: (f, w, n, c, u, k) => `${f}, ${k}. ${n} Farben: ${c}.${u ? ` Ideal für ${u}.` : ''}`,
  it: (f, w, n, c, u, k) => `${f}, ${k}. ${n} colori: ${c}.${u ? ` Ideale per ${u}.` : ''}`,
  ar: (f, w, n, c, u, k) => `${f}، ${k}. الألوان (${n}): ${c}.${u ? ` يناسب ${u}.` : ''}`,
};
// The blog praises each fabric as a fabric (Abdullah, final test, 23 Dec 2026): each family by what that kind of cloth is
// known for (general knowledge of the cloth, no measured figure and no fibre claim), each fabric by its own kind of
// pattern, with its own picture. Both come from the catalogue at build time: a new fabric is praised at the next build.
const FAM6 = FAMILY_PRAISE;
const PAT6: Record<string, Record<Lang, string>> = {
  floral: { fr: 'Imprimé fleuri', en: 'Floral print', es: 'Estampado floral', de: 'Blumendruck', it: 'Stampa floreale', ar: 'نقشة زهور' },
  fruit: { fr: 'Imprimé fruits', en: 'Fruit print', es: 'Estampado de frutas', de: 'Früchtedruck', it: 'Stampa a frutti', ar: 'نقشة فواكه' },
  geometric: { fr: 'Motif géométrique', en: 'Geometric pattern', es: 'Motivo geométrico', de: 'Geometrisches Muster', it: 'Motivo geometrico', ar: 'نقشة هندسية' },
  abstract: { fr: 'Motif abstrait', en: 'Abstract pattern', es: 'Motivo abstracto', de: 'Abstraktes Muster', it: 'Motivo astratto', ar: 'نقشة تجريدية' },
  animal: { fr: 'Motif animal', en: 'Animal print', es: 'Estampado animal', de: 'Animalprint', it: 'Stampa animalier', ar: 'نقشة جلد الحيوان' },
  dots: { fr: 'Pois', en: 'Polka dots', es: 'Lunares', de: 'Punkte', it: 'Pois', ar: 'منقّط' },
  solid: { fr: 'Uni', en: 'Plain colour', es: 'Liso', de: 'Uni', it: 'Tinta unita', ar: 'لون سادة' },
  embroidered: { fr: 'Brodé', en: 'Embroidered', es: 'Bordado', de: 'Bestickt', it: 'Ricamato', ar: 'مطرّز' },
  check: { fr: 'Carreaux', en: 'Checks', es: 'Cuadros', de: 'Karos', it: 'Quadri', ar: 'مربعات' },
  stripe: { fr: 'Rayures', en: 'Stripes', es: 'Rayas', de: 'Streifen', it: 'Righe', ar: 'مقلّم' },
  other: { fr: 'Motif', en: 'Pattern', es: 'Motivo', de: 'Muster', it: 'Motivo', ar: 'نقشة' },
};
function catalogue(e: Env): string {
  const l = e.lang, order = FABRIC_FAMILIES.map(f => f.key), groups = new Map<string, ProductPublic[]>();
  for (const p of e.c.products.filter(p => p.variants.length)) {
    const k = fabricFamily(p) || 'other'; groups.set(k, [...(groups.get(k) || []), p]);
  }
  const keys = [...groups.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  return keys.map(k => {
    const ps = groups.get(k)!.sort((a, b) => nameOf(a, l).localeCompare(nameOf(b, l), l));
    const fam = pick(knownFamily(k)?.pub, l) || ps[0].familyName || '';
    return `${fam ? `<h3>${esc(fam)}</h3>${FAM6[k] ? `<p class="j-fam">${esc(typo(FAM6[k][l], l))}</p>` : ''}` : ''}${ps.map(p => {
      const cols = p.variants.map(v => pick(v.colourName, l)).filter(Boolean), us = p.uses.map(u => USE6[u]?.[l]).filter(Boolean);
      const list = cols.length > 8 ? `${cols.slice(0, 8).join(', ')}…` : cols.join(', ');
      const uses = us.length > 1 ? `${us.slice(0, -1).join(', ')}${AND6[l]}${us[us.length - 1]}` : us.join('');
      const dv = p.variants.find(v => v.id === p.defaultVariant) || p.variants[0], ph = photoOf(dv), sw = ph?.swatch || ph?.thumb || ph;
      const pic = sw ? `<a class="j-cat-pic" href="${esc(productHref(e.c, p))}" tabindex="-1" aria-hidden="true"><img src="${esc(sw.src)}" alt="${esc(altPhoto(e.c, p, dv))}" width="${sw.w}" height="${sw.h}" loading="lazy" decoding="async"></a>` : '';
      const pat = (PAT6[p.pattern] || PAT6.other)[l];
      return `<p class="j-cat">${pic}<a href="${esc(productHref(e.c, p))}"><strong>${esc(nameOf(p, l))}</strong></a> · <em class="j-pat">${esc(pat)}</em> · ${esc(CAT6[l](fam || nameOf(p, l), p.widthCm, cols.length, list, uses, p.unit === 'piece' ? CUT6[l][1] : CUT6[l][0]))}</p>`;
    }).join('')}`;
  }).join('');
}

// The Journal opens on the shop itself and every fabric it sells (Abdullah, 20 Dec 2026).
const SHOP6: Record<Lang, [string, string, string]> = {
  fr: ['Avenue Tissu et tous ses tissus', 'Avenue Tissu vend du tissu, et seulement du tissu : pas de vêtements tout faits. Nous choisissons l’étoffe, vous lui donnez sa forme.', 'Nos tissus viennent de fabricants de plusieurs pays. Nous les retenons un par un, pour la finesse du motif, la profondeur des couleurs et le tombé une fois cousus. Chaque coloris est présenté sur son propre rouleau, avec son vrai prix, et vous le voyez porté avant de le couper. Voici chacun d’eux, famille par famille.'],
  en: ['Avenue Tissu and all its fabrics', 'Avenue Tissu sells fabric, and only fabric: no ready-made clothes. We choose the cloth, you give it its shape.', 'Our fabrics come from makers in several countries. We pick them one by one, for the fineness of the print, the depth of the colours and the way they fall once sewn. Every colour is shown on its own bolt, with its real price, and you see it worn before you cut it. Here is each of them, family by family.'],
  es: ['Avenue Tissu y todos sus tejidos', 'Avenue Tissu vende tela, y solo tela: nada de ropa hecha. Nosotros elegimos el tejido, usted le da su forma.', 'Nuestros tejidos vienen de fabricantes de varios países. Los elegimos uno a uno, por la finura del estampado, la profundidad de los colores y la caída una vez cosidos. Cada color se presenta en su propio rollo, con su precio real, y lo ve puesto antes de cortarlo. Aquí está cada uno, familia por familia.'],
  de: ['Avenue Tissu und alle seine Stoffe', 'Avenue Tissu verkauft Stoff, und nur Stoff: keine fertige Kleidung. Wir wählen den Stoff, Sie geben ihm seine Form.', 'Unsere Stoffe kommen von Herstellern aus mehreren Ländern. Wir wählen sie einzeln aus, nach der Feinheit des Musters, der Tiefe der Farben und dem Fall, wenn sie genäht sind. Jede Farbe wird auf ihrem eigenen Ballen gezeigt, mit ihrem echten Preis, und Sie sehen sie getragen, bevor Sie zuschneiden. Hier ist jeder einzelne, Familie für Familie.'],
  it: ['Avenue Tissu e tutti i suoi tessuti', 'Avenue Tissu vende tessuto, e solo tessuto: niente abiti già fatti. Noi scegliamo la stoffa, voi le date la sua forma.', 'I nostri tessuti vengono da produttori di diversi paesi. Li scegliamo uno per uno, per la finezza del disegno, la profondità dei colori e la caduta una volta cuciti. Ogni colore è presentato sul suo rotolo, con il suo vero prezzo, e lo vedete indossato prima di tagliarlo. Eccoli tutti, famiglia per famiglia.'],
  ar: ['Avenue Tissu وكل أقمشتها', 'تبيع Avenue Tissu القماش، والقماش فقط: لا ملابس جاهزة. نحن نختار القماش، وأنتِ تمنحينه شكله.', 'تأتي أقمشتنا من مصنّعين في عدة بلدان. نختارها واحدًا واحدًا، لدقة النقش وعمق الألوان وانسدالها بعد الخياطة. يُعرض كل لون على لفّته الخاصة، بسعره الحقيقي، وترينه ملبوسًا قبل أن تقصّيه. إليكِ كل قماش، عائلة بعد عائلة.'],
};

export const IDEA_BADGE = true;
const colourOf = (v: PublicVariant, l: Lang) => pick(v.colourName, l) || v.colour;
const tOr = (c: Ctx, key: string) => { const s = c.t(key); return s === key ? '' : s; };
const ideaMark = (c: Ctx) => IDEA_BADGE && tOr(c, 'card.idea') ? `<span class="j-mark">${esc(c.t('card.idea'))}</span>` : '';
const altModel = (c: Ctx, p: ProductPublic, v: PublicVariant) => altText(nameOf(p, c.lang), colourOf(v, c.lang), modelOf(v) || { kind: 'idea-model' }, c.t);
const altPhoto = (c: Ctx, p: ProductPublic, v: PublicVariant) => `${nameOf(p, c.lang)}, ${colourOf(v, c.lang)}: ${c.t('alt.photo')}`;
const srcset = (m: MediaItem, sizes: string) => m.thumb ? ` srcset="${esc(m.thumb.src)} ${m.thumb.w}w, ${esc(m.src)} ${m.w}w" sizes="${sizes}"` : '';
const lazy = ' loading="lazy" decoding="async"';
/** The lead picture is the page's largest first paint. Beside the text it is drawn 348 px wide; on a phone it takes the
 * screen's width (fix round 1, end test 4 Dec 2026: at 226 px on a 390 px screen the sewing idea could not be judged),
 * so a phone takes the full copy (768 px wide). */
const LEAD_SIZES = '(min-width: 960px) 348px, 100vw';
/** A computed or formatted figure, isolated so it reads left to right inside Arabic text. */
const fig = (key: string, e: Env) => { const f = figure(key, { q: e.q, lang: e.lang, products: e.c.products }); return `<bdi><span class="num"${f.computed ? ` data-fig="${esc(key)}"` : ''}>${esc(f.text)}</span></bdi>`; };
const numHtml = (text: string, key: string) => `<bdi><span class="num" data-fig="${esc(key)}">${esc(text)}</span></bdi>`;

export function inline(md: string, e: Env): string {
  return esc(md)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, target: string) => { const r = resolve(target, e); return r ? `<a href="${esc(r.href)}"${r.product ? ` data-jp="${esc(r.product)}"` : ''}${r.studio ? ' data-jg' : ''}>${text}</a>` : text; })
    .replace(FIGURE_RE, (_m, key: string) => fig(key, e));
}

// ---------- computed tables ----------
const usesOf = (c: Ctx) => { const real = realFabrics(c.products); return (g: Garment) => !real.length || real.some(p => p.uses.includes(g)); };
const cell = (e: Env, preset: string, size?: string) => {
  const k = size ? `${preset}:${size}` : preset, r = estimate(e.q, preset, size);
  return `<td>${numHtml(fmtM(r.buyCm, e.lang), `buy:${k}`)}<small>${numHtml(fmtEur(costOf(e.q, r.buyCm), e.lang), `cost:${k}`)}</small></td>`;
};
const tableWrap = (caption: string, head: string[], rows: string[], e: Env) =>
  `<figure class="j-table"><table><caption>${esc(caption)}</caption><thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table><figcaption>${esc(jt(e.lang, 'tc.note'))}</figcaption></figure>`;
/** Rows of one preset: its name, the calculator's range, the length to buy and what that length costs. */
const optionRows = (e: Env, presets: string[]) => presets.map(p => { const r = estimate(e.q, p, 'M'), k = PRESETS[p].project === 'skirt' ? p : `${p}:M`;
  return `<tr><th scope="row">${esc(jt(e.lang, `ps.${p}`))}</th><td>${numHtml(fmtRange(r.lowCm, r.highCm, e.lang), `range:${k}`)}</td><td>${numHtml(fmtM(r.buyCm, e.lang), `buy:${k}`)}</td><td>${numHtml(fmtEur(costOf(e.q, r.buyCm), e.lang), `cost:${k}`)}</td></tr>`; });
const optionHead = (e: Env) => [jt(e.lang, 'th.project'), jt(e.lang, 'th.range'), jt(e.lang, 'th.buy'), jt(e.lang, 'th.cost')].map(esc);
function table(name: string, e: Env): string {
  const l = e.lang, w = fmtCm(e.q.widthCm, l), uses = usesOf(e.c);
  if (name === 'garments') {
    const cols = (['dress', 'top', 'trousers'] as Garment[]).filter(uses);
    return tableWrap(jt(l, 'tc.garments', { w }), ['', ...cols.map(g => esc(jt(l, `g.${g}`)))],
      SIZES.map(s => `<tr><th scope="row">${esc(jt(l, 'th.size', { s }))}</th>${cols.map(g => cell(e, g, s)).join('')}</tr>`), e);
  }
  if (name === 'options') return tableWrap(jt(l, 'tc.options', { w }), optionHead(e), optionRows(e, ['dress-short', 'dress', 'dress-midi', 'dress-maxi', 'dress-sl', 'top', 'top-sl', ...(uses('trousers') ? ['trousers'] : [])]), e);
  if (name === 'skirt') return tableWrap(jt(l, 'tc.skirt', { waist: fmtCm(skirtWaistMax(e.q), l) }), optionHead(e), optionRows(e, ['skirt-short', 'skirt', 'skirt-midi', 'skirt-long']), e);
  if (name === 'print') {
    const p = e.print?.p, has = (g: Garment) => p ? p.uses.includes(g) : uses(g);
    return tableWrap(jt(l, 'tc.print'), optionHead(e), optionRows(e, [...(has('dress') ? ['dress', 'dress-sl'] : []), ...(has('skirt') ? ['skirt'] : []), ...(has('top') ? ['top'] : []), ...(has('trousers') ? ['trousers'] : [])]), e);
  }
  throw new Error(`journal: unknown table "${name}" in ${e.a.id}`);
}

// ---------- pictures ----------
/** A model picture of a print in the brand's arch, linked to the fabric. */
function archFigure(f: FoundPrint, e: Env, o: { lead?: boolean; garment?: Garment; caption?: string } = {}): string {
  const c = e.c, m = modelOf(f.v);
  if (!m) return '';
  const href = productHref(c, f.p, { garment: o.garment }), ph = photoOf(f.v), sw = ph?.swatch || ph?.thumb;
  const name = `${nameOf(f.p, c.lang)}, ${colourOf(f.v, c.lang)}`;
  return `<figure class="j-fig${o.lead ? ' j-lead' : ''}"><a class="j-arch" href="${esc(href)}" data-jp="${esc(f.p.id)}"><img src="${esc(m.src)}"${srcset(m, o.lead ? LEAD_SIZES : '(min-width: 720px) 300px, 70vw')} alt="${esc(altModel(c, f.p, f.v))}" width="${m.w}" height="${m.h}"${o.lead ? ' fetchpriority="high"' : lazy}>${ideaMark(c)}</a>`
    + `<figcaption>${sw ? `<img class="j-sw" src="${esc(sw.src)}" alt="${esc(altPhoto(c, f.p, f.v))}" width="${sw.w}" height="${sw.h}"${lazy}>` : ''}<span><a href="${esc(href)}" data-jp="${esc(f.p.id)}">${esc(name)}</a>${o.caption ? ` · ${inline(o.caption, e)}` : ''}<small>${esc(jt(c.lang, 'cap.unsewn'))}</small></span></figcaption></figure>`;
}
/** The fabric itself: the shop's product picture of a colourway (square, the fabric folded on its bolt), labelled
 * "The fabric" as on the product page and linked to it, where a tap opens it full screen. Never a crop of a roll photo. */
function fabricFigure(f: FoundPrint, e: Env, caption: string): string {
  const c = e.c, ph = photoOf(f.v);
  if (!ph) return '';
  const href = productHref(c, f.p, { variant: f.v }), t = ph.thumb || ph;
  return `<figure class="j-fabric"><a href="${esc(href)}" data-jp="${esc(f.p.id)}"><img src="${esc(t.src)}"${srcset(ph, '(min-width: 760px) 420px, 92vw')} alt="${esc(altPhoto(c, f.p, f.v))}" width="${t.w}" height="${t.h}"${lazy}></a>`
    + `<figcaption><span class="j-real">${esc(c.t('card.photo'))}</span> ${esc(jt(c.lang, 'cap.fabric', { name: nameOf(f.p, c.lang), colour: colourOf(f.v, c.lang) }))}${caption ? `, ${inline(caption, e)}` : ''}</figcaption></figure>`;
}
/** Every colourway of the article's print: the fabric itself, big (Owner, 10 Dec 2026: « fabric first, everywhere »), its
 * sewing idea in the round bubble of the corner (marked « Idée couture »), its name and what it goes with. The whole tile
 * opens the colourway's page, where the sewing idea is one tap away. */
function colourways(e: Env): string {
  const f = e.print, c = e.c;
  if (!f) return '';
  const items = f.p.variants.map(v => {
    const m = modelOf(v), ph = photoOf(v), pt = ph?.thumb || ph, t = m?.thumb || m, mood = moodOf(pick(v.colourName, 'fr') || v.colour), href = productHref(c, f.p, { variant: v });
    const own = captionOf(f.key, pick(v.colourName, 'fr') || v.colour, c.lang);
    const bubble = t ? `<span class="j-cw-bubble"><img src="${esc(t.src)}" alt="${esc(altModel(c, f.p, v))}" width="${t.w}" height="${t.h}"${lazy}>${ideaMark(c)}</span>` : '';
    return `<li><a class="j-cw" href="${esc(href)}" data-jp="${esc(f.p.id)}">${pt ? `<span class="j-cw-fabric"><img src="${esc(pt.src)}" alt="${esc(altPhoto(c, f.p, v))}" width="${pt.w}" height="${pt.h}"${lazy}>${bubble}</span>` : bubble}`
      + `<span class="j-cw-body">${pt ? '' : `<i class="j-sw" style="background:${esc(v.hex)}"></i>`}<strong>${esc(colourOf(v, c.lang))}</strong></span></a>${own ? `<p>${esc(typo(own, c.lang))}</p>` : mood ? `<p>${esc(jt(c.lang, `mood.${mood}`))}</p>` : ''}</li>`;
  }).join('');
  return `<section class="j-cws j-cws-${f.p.variants.length}" aria-label="${esc(jt(c.lang, 'cw.title', { n: f.p.variants.length }))}"><ul role="list">${items}</ul><p class="j-cws-note">${esc(jt(c.lang, 'cap.unsewn'))}</p></section>`;
}

// ---------- "the fabrics in this article": each fabric big, its price per metre and a one-tap add ----------
/** What to order of a fabric for a garment: the shop's calculator at the fabric's own width (the product page runs the
 * same function), rounded up to the fabric's cutting step and never under its minimum cut. A gathered skirt has no size. */
export function orderCm(p: Pick<ProductPublic, 'widthCm' | 'minCm' | 'incCm'>, g: Garment, size?: Size): number {
  const r = calculate({ ...PRESETS[g], fabricWidthCm: p.widthCm || 140, ...(g !== 'skirt' && size ? { garmentSize: size } : {}) });
  const step = p.incCm || 10;
  return Math.max(p.minCm || 50, Math.ceil(r.buyCm / step) * step);
}
/** The garment a fabric is offered for in an article: the article's own, else the garment its pictures show, else its first use. */
export function garmentFor(a: Article, f: FoundPrint): Garment {
  const ok = (g?: Garment): g is Garment => !!g && f.p.uses.includes(g);
  const own = printDef(f.key)?.shownAs;
  return ok(a.garment) ? a.garment : ok(own) ? own : GARMENTS.find(g => f.p.uses.includes(g)) || 'dress';
}
const unitPrice = (p: ProductPublic, v: PublicVariant) => v.priceMinor ?? p.priceMinor;
const set = (m: MediaItem | undefined) => m?.thumb ? `${m.thumb.src} ${m.thumb.w}w, ${m.src} ${m.w}w` : '';
/** One fabric, ready to buy: the fabric itself and its sewing idea side by side (the fabric first: Owner, 10 Dec 2026), the colourways, the length for the
 * garment by size, and a button that puts that length in the basket (client/journal.ts). Without the script the form
 * opens the fabric's page on the chosen colourway. */
function buyBox(f: FoundPrint, e: Env, o: { quick?: boolean } = {}): string {
  const c = e.c, l = e.lang, p = f.p, v = f.v, g = garmentFor(e.a, f), sized = g !== 'skirt';
  const cms = sized ? SIZES.map(z => orderCm(p, g, z)) : [orderCm(p, g)], cm0 = sized ? cms[SIZES.indexOf('M')] : cms[0];
  const m = modelOf(v), ph = photoOf(v), mt = m?.thumb || m, pt = ph?.thumb || ph, ppm = unitPrice(p, v), name = nameOf(p, l);
  const pageHref = productHref(c, p, { variant: v, garment: g }), id = `${o.quick ? 'jq' : 'jb'}-${esc(p.id)}`;
  // the colour chosen first: the article's own unless it is sold out (then the first that sells, or none: the button is off)
  const first = v.stock !== 'out' ? v.id : p.variants.find(x => x.stock !== 'out')?.id;
  const chips = p.variants.map(x => {
    const xm = modelOf(x), xp = photoOf(x), sw = xp?.swatch || xp?.thumb, col = colourOf(x, l);
    const data = `data-model="${esc((xm?.thumb || xm)?.src || '')}" data-model-set="${esc(set(xm))}" data-photo="${esc((xp?.thumb || xp)?.src || '')}" data-photo-set="${esc(set(xp))}" data-name="${esc(col)}" data-ppm="${unitPrice(p, x)}" data-max="${x.maxCm}" data-sku="${esc(x.sku)}" data-href="${esc(productHref(c, p, { variant: x, garment: g }))}" data-alt-model="${esc(altModel(c, p, x))}" data-alt-photo="${esc(altPhoto(c, p, x))}"`;
    // a sold-out colour is named so, as on the product page (« Gris : Épuisé »); client/sale-now.ts keeps it true afterwards
    const said = x.stock === 'out' ? colourState(l, col, c.t('pdp.stock.out')) : col;
    return `<label class="j-chip" title="${esc(said)}"><input type="radio" name="v" value="${esc(x.id)}"${x.id === first ? ' checked' : ''}${x.stock === 'out' ? ' disabled' : ''} ${data}>${sw ? `<img src="${esc(sw.src)}" alt="" width="${sw.w}" height="${sw.h}"${lazy}>` : `<i style="background:${esc(x.hex)}"></i>`}<span class="sr">${esc(said)}</span></label>`;
  }).join('');
  const len = `<bdi><span class="num" data-jlen>${esc(fmtM(cm0, l))}</span></bdi>`, amt = `<bdi><span class="num" data-jamt>${esc(fmtEur(lineTotalOf(ppm, cm0), l))}</span></bdi>`;
  // the garments the owners ticked for this fabric (fix round 4: a reader sewing a shirt or a child's skirt could only add a
  // dress length): each carries the Studio's whole metres by size; the article's own garment is chosen first
  const opts = (['dress', 'skirt', 'top'] as Garment[]).filter(x => p.uses.includes(x));
  const cmsOf = (x: Garment) => SIZES.map(z => orderCm(p, x, x === 'skirt' ? undefined : z));
  const gField = opts.length > 1 ? `<fieldset class="j-buy-g"><legend>${esc(jt(l, 'buy.what'))}</legend><div class="j-gs">${opts.map(x => `<label class="j-g"><input type="radio" name="jg" value="${x === 'top' ? 'blouse' : x}" data-cms="${cmsOf(x).join(',')}" data-for="${esc(jt(l, 'buy.for', { garment: jt(l, `bg.${x}`) }))}"${x === g ? ' checked' : ''}><span>${esc(jt(l, `bk.${x}`))}</span></label>`).join('')}</div></fieldset>` : '';
  const sizeField = sized || opts.length > 1 ? `<label class="j-buy-size"${sized ? '' : ' hidden'}><span>${esc(jt(l, 'buy.size'))}</span><select name="size" data-jsize>${SIZES.map((z, i) => `<option value="${z}"${sized ? ` data-cm="${cms[i]}"` : ''}${z === 'M' ? ' selected' : ''}>${z}</option>`).join('')}</select></label>` : '';
  return `<li class="j-buy${o.quick ? ' j-buy-quick' : ''}" id="${id}">${o.quick ? `<p class="j-quick-h">${esc(jt(l, 'buy.quick'))}</p>` : ''}<div class="j-buy-pics">`
    + (ph && pt ? `<a class="j-buy-fabric" href="${esc(pageHref)}" data-jp="${esc(p.id)}"><img data-jimg="photo" src="${esc(pt.src)}" srcset="${esc(set(ph))}" sizes="(min-width: 960px) 260px, 46vw" alt="${esc(altPhoto(c, p, v))}" width="${pt.w}" height="${pt.h}"${lazy}><span class="j-real">${esc(c.t('card.photo'))}</span></a>` : '')
    + (m && mt && !o.quick ? `<a class="j-buy-model" href="${esc(pageHref)}" data-jp="${esc(p.id)}" tabindex="-1" aria-hidden="true"><img data-jimg="model" src="${esc(mt.src)}" srcset="${esc(set(m))}" sizes="(min-width: 960px) 260px, 46vw" alt="" width="${mt.w}" height="${mt.h}"${lazy}>${ideaMark(c)}</a>` : '')
    + `</div><div class="j-buy-body"><h3 class="j-buy-name"><a href="${esc(pageHref)}" data-jp="${esc(p.id)}" data-jhref>${esc(name)}</a> <span data-jcol>${esc(colourOf(v, l))}</span></h3>`
    + `<p class="j-buy-price"><bdi><strong class="num" data-jppm>${esc(fmtEur(ppm, l))}</strong></bdi> ${esc(jt(l, 'buy.ppm'))} · ${esc(jt(l, 'buy.width', { w: '' })).replace('', `<bdi><span class="num">${esc(fmtCm(p.widthCm, l))}</span></bdi>`)}</p>`
    + `<form class="j-buy-form" action="${esc(c.productPath(p, l))}" method="get" data-jbuy data-pid="${esc(p.id)}" data-ppm="${ppm}" data-cart="${esc(path(l, 'cart'))}" data-tpl="${esc(jt(l, 'buy.add', { len: '{len}' }))}" data-tpl-have="${esc(jt(l, 'buy.have', { len: '{len}' }))}" data-tpl-total="${esc(jt(l, 'buy.total', { len: '{len}' }))}" data-tpl-set="${esc(jt(l, 'buy.set', { len: '{len}' }))}" data-tpl-more="${esc(jt(l, 'buy.more', { len: '{len}' }))}" data-name="${esc(name)}">`
    + `<fieldset class="j-buy-cw"><legend>${esc(jt(l, 'buy.colour'))}</legend><div class="j-chips">${chips}</div></fieldset>${gField}`
    + `<div class="j-buy-calc"><p class="j-buy-for">${esc(jt(l, 'buy.for', { garment: jt(l, `bg.${g}`) }))}</p>${sizeField}<p class="j-buy-sum">${len} · ${amt}</p></div>`
    + `<input type="hidden" name="g" value="${g === 'top' ? 'blouse' : g}"><input type="hidden" name="cm" value="${cm0}" data-jcm>`
    + `<button class="btn btn-primary j-buy-add" type="submit" data-jadd>${esc(jt(l, 'buy.add', { len: '' })).replace('', `<bdi>${esc(fmtM(cm0, l))}</bdi>`)}</button>`
    + `<p class="j-buy-have" data-jhave hidden></p><p class="j-buy-out" data-jout hidden>${esc(jt(l, 'buy.out'))}</p></form>`
    + `<a class="j-buy-page" href="${esc(pageHref)}" data-jp="${esc(p.id)}" data-jhref>${esc(jt(l, 'buy.page'))}</a></div></li>`;
}
const lineTotalOf = (ppm: number, cm: number) => lineTotal(ppm, 'm', cm);
/** The fabrics of an article as buy boxes, with the shop's cutting rule and the note that a garment shown is an idea. */
function buySection(fs: FoundPrint[], e: Env, o: { inline?: boolean } = {}): string {
  if (!fs.length) return '';
  const l = e.lang, lead = jt(l, 'buy.lead', { min: fmtM(e.q.minCm, l), inc: fmtCm(e.q.incCm, l) });
  const list = `<ul class="j-buys" role="list">${fs.map(f => buyBox(f, e)).join('')}</ul><p class="j-buy-note">${esc(jt(l, 'cap.unsewn'))}</p>`;
  if (o.inline) return `<div class="j-buys-inline" id="j-tissus-in">${list}</div>`;
  return `<section class="wrap section j-shop" id="j-tissus" aria-labelledby="j-tissus-h"><div class="section-head"><h2 id="j-tissus-h">${esc(jt(l, 'buy.title'))}</h2><a href="${esc(path(l, 'fabrics'))}">${esc(jt(l, 'see.all'))}</a></div><p class="j-shop-lead">${esc(lead)}</p>${list}</section>`;
}
/** The prints an article sells: its own print first, then its list, then real fabrics that suit its garment. */
export function fabricsOf(a: Article, c: Ctx, limit = 4): FoundPrint[] {
  return productsOf(a, c, limit).map(p => { const d = printOf(p); return d ? findPrint(c.products, d.key) : { key: '', p, v: shown(p) }; }).filter((x): x is FoundPrint => !!x);
}

function directive(b: Extract<Block, { k: 'x' }>, e: Env): string {
  const [a, g] = b.args;
  switch (b.name) {
    case 'table': return table(a, e);
    case 'figure': { if (!printDef(a)) throw new Error(`journal: unknown print "${a}" in ${e.a.id}`); const f = findPrint(e.c.products, a); return f ? archFigure(f, e, { garment: g as Garment, caption: b.text }) : ''; }
    case 'fabric': { const f = a ? findPrint(e.c.products, a) : e.print; return f ? fabricFigure(f, e, b.text) : ''; }
    case 'diagram': { const d = diagram(a, e); return `<figure class="j-diagram">${d.svg}<figcaption>${b.text ? inline(b.text, e) : esc(d.title)}</figcaption></figure>`; }
    case 'colourways': return colourways(e);
    case 'catalogue': return catalogue(e);
    case 'products': return buySection(b.args.map(k => findPrint(e.c.products, k)).filter((x): x is FoundPrint => !!x), e, { inline: true });
    case 'calc': return `<aside class="j-calc"><div><strong>${esc(jt(e.lang, 'calc.title'))}</strong><p>${b.text ? inline(b.text, e) : esc(jt(e.lang, 'calc.text'))}</p></div><a class="btn btn-ghost" href="${esc(calcHref(e, a))}" data-jg><span>${esc(jt(e.lang, 'calc.cta', { w: '{w}' })).replace('{w}', fig('width', e))}</span></a></aside>`;
  }
  throw new Error(`journal: unknown directive "::${b.name}" in ${e.a.id}`);
}
export function renderBlocks(bs: Block[], e: Env): string {
  return bs.map(b => {
    switch (b.k) {
      case 'p': return `<p>${inline(b.md, e)}</p>`;
      case 'h2': return `<h2 id="${b.id}">${inline(b.md, e)}</h2>`;
      case 'h3': return `<h3>${inline(b.md, e)}</h3>`;
      case 'note': return `<p class="j-note">${inline(b.md, e)}</p>`;
      case 'ul': return `<ul>${b.items.map(i => `<li>${inline(i, e)}</li>`).join('')}</ul>`;
      case 'ol': return `<ol>${b.items.map(i => `<li>${inline(i, e)}</li>`).join('')}</ol>`;
      case 'x': return directive(b, e);
    }
  }).join('\n');
}

// ---------- pages ----------
const date = (iso: string, l: Lang) => `<time datetime="${iso}">${esc(new Intl.DateTimeFormat(LANGS[l].intl, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)))}</time>`;
export const minutesOf = (a: Article, l: Lang) => Math.max(1, Math.round(words(plain(parse(a.t[l].body))) / 200));
const stylesheet = (c: Ctx) => `<link rel="stylesheet" href="/css/journal.css?v=${c.version}">`;
const crumbs = (items: [string, string?][], l: Lang) => `<nav class="crumbs wrap" aria-label="${esc(CRUMBS_LABEL[l])}"><ol>${items.map(([name, href]) => `<li>${href ? `<a href="${esc(href)}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`}</li>`).join('')}</ol></nav>`;
const homeWord = (c: Ctx) => tOr(c, 'home') || BRAND.name;

/** The small card of an article (index, "read next", and what the shop's own pages get through contract C3). */
export function jcard(a: Article, c: Ctx, o: { eager?: boolean; big?: boolean } = {}): string {
  const l = c.lang, f = leadOf(a, c), m = f && modelOf(f.v), t = o.big ? m : m?.thumb || m;
  return `<article class="j-card${o.big ? ' j-card-big' : ''}">${f && m && t ? `<a class="j-card-media" href="${esc(articlePath(a, l))}" tabindex="-1" aria-hidden="true"><img src="${esc(t.src)}"${o.big ? srcset(m, '(min-width: 960px) 420px, 92vw') : ''} alt="" width="${t.w}" height="${t.h}"${o.eager ? ' fetchpriority="high"' : lazy}>${ideaMark(c)}</a>` : ''}`
    + `<div class="j-card-body"><p class="j-eyebrow">${esc(jt(l, `kind.${a.kind}`))}</p><${o.big ? 'h2' : 'h3'} class="j-card-title"><a href="${esc(articlePath(a, l))}">${esc(a.t[l].title)}</a></${o.big ? 'h2' : 'h3'}><p class="j-card-desc">${esc(a.t[l].desc)}</p><p class="j-card-meta">${esc(jt(l, 'min', { n: minutesOf(a, l) }))}</p></div></article>`;
}
export function envOf(a: Article, c: Ctx, all: Article[], q: Quality): Env {
  return { c, lang: c.lang, q, a, all, print: a.print ? findPrint(c.products, a.print) : undefined };
}
/** The pictures of an article for the sitemap and the structured data: the fabric's picture first, then the sewing idea. */
export function imagesOf(a: Article, c: Ctx): string[] {
  const f = leadOf(a, c);
  return f ? [photoOf(f.v)?.src, modelOf(f.v)?.src].filter((s): s is string => !!s) : [];
}
export function articlePage(a: Article, c: Ctx, all: Article[], q: Quality): string {
  const l = c.lang, t = a.t[l], e = envOf(a, c, all, q), bs = parse(t.body), f = leadOf(a, c), m = f && modelOf(f.v), alternates = alternatesOf(a);
  // the answer comes first: the opening paragraph sits with the title, above the contents list
  const answer = bs[0]?.k === 'p' ? bs[0] : undefined, rest = answer ? bs.slice(1) : bs;
  const toc = bs.filter((b): b is Extract<Block, { k: 'h2' }> => b.k === 'h2');
  const next = a.next.map(id => all.find(x => x.id === id)).filter((x): x is Article => !!x).slice(0, 3);
  // an article that already shows its fabrics in the text does not repeat them under it
  const inText = bs.some(b => b.k === 'x' && b.name === 'products'), fabrics = inText ? [] : fabricsOf(a, c);
  const crumb: [string, string][] = [[homeWord(c), path(l)], [journalLabel[l], journalHome(l)], [t.title, articlePath(a, l)]];
  return page({
    title: `${t.title} · ${BRAND.name}`, desc: t.desc, path: articlePath(a, l), alternates, xdefault: alternates.fr, page: 'article', og: (f && photoOf(f.v)?.src) || m?.src, // a shared link shows the fabric (finisher review of 10 Dec 2026)
    extraHead: stylesheet(c) + (fabrics.length || inText || (f && m) ? `<script type="module" src="/js/${c.version}/client/journal.js"></script>` : '') + (m ? `<link rel="preload" as="image" href="${esc(m.src)}"${m.thumb ? ` imagesrcset="${esc(m.thumb.src)} ${m.thumb.w}w, ${esc(m.src)} ${m.w}w" imagesizes="${LEAD_SIZES}"` : ''} fetchpriority="high">` : ''),
    jsonld: articleLd(a, c, crumb, imagesOf(a, c), words(plain(bs)), (inText ? bs.filter((b): b is Extract<Block, { k: 'x' }> => b.k === 'x' && b.name === 'products').flatMap(b => b.args.map(k => findPrint(c.products, k)).filter((x): x is FoundPrint => !!x)) : fabrics).map(f => ({ name: nameOf(f.p, l), url: productHref(c, f.p) }))),
  }, c, `${crumbs(crumb.map(([n, h], i) => i < crumb.length - 1 ? [n, h] : [n]), l)}
<article class="wrap j-article${f && m ? '' : ' j-plain'}" data-journal-article="${esc(a.id)}">
<header class="j-head"><p class="j-eyebrow"><a href="${esc(journalHome(l))}">${esc(journalLabel[l])}</a> · ${esc(jt(l, `kind.${a.kind}`))}</p><h1>${esc(t.title)}</h1><p class="lead">${esc(t.desc)}</p>
<p class="j-meta">${esc(jt(l, 'min', { n: minutesOf(a, l) }))} · ${esc(jt(l, 'published'))} ${date(a.date, l)}${a.updated && a.updated !== a.date ? ` · ${esc(jt(l, 'updated'))} ${date(a.updated, l)}` : ''}</p>${fabrics.length || inText ? `<p class="j-jump"><a href="#${inText ? 'j-tissus-in' : 'j-tissus'}">${esc(jt(l, 'buy.jump'))}</a></p>` : ''}</header>
${answer ? `<div class="j-answer">${renderBlocks([answer], e)}</div>` : ''}
<aside class="j-side">${f && m ? archFigure(f, e, { lead: true, garment: a.garment }) + `<ul class="j-buys j-quick" role="list">${buyBox(f, e, { quick: true })}</ul>` : ''}${toc.length > 2 ? `<nav class="j-toc" aria-label="${esc(jt(l, 'toc'))}"><p class="j-toc-title">${esc(jt(l, 'toc'))}</p><ol>${toc.map(h => `<li><a href="#${h.id}">${inline(h.md, e)}</a></li>`).join('')}</ol></nav>` : ''}</aside>
<div class="prose j-body">${renderBlocks(rest, e)}</div>
</article>
${buySection(fabrics, e)}
${next.length ? `<section class="wrap section j-more"><div class="section-head"><h2>${esc(jt(l, 'next'))}</h2><a href="${esc(journalHome(l))}">${esc(jt(l, 'all'))}</a></div><div class="j-cards">${next.map(x => jcard(x, c)).join('')}</div></section>` : ''}`);
}
function shopSection(c: Ctx): string {
  const [h, p1, p2] = SHOP6[c.lang];
  return `<section class="wrap section j-sec j-shop"><div class="section-head"><h2>${esc(h)}</h2></div><div class="prose j-body"><p>${esc(p1)}</p><p>${esc(p2)}</p>${catalogue({ c, lang: c.lang } as unknown as Env)}</div></section>`;
}
/** `lead`: the article of the season while its window is open; it then opens the page instead of the first core article. */
export function indexPage(c: Ctx, all: Article[], lead?: Article): string {
  const l = c.lang, alternates = Object.fromEntries((Object.keys(LANGS) as Lang[]).map(x => [x, journalHome(x)])) as Record<Lang, string>;
  const first = lead || all.find(a => a.kind === 'core'), others = all.filter(a => a !== first);
  const rest = others.filter(a => a.kind === 'core'), prints = others.filter(a => a.kind === 'print'), more = others.filter(a => a.kind === 'season' || a.kind === 'project');
  const crumb: [string, string][] = [[homeWord(c), path(l)], [journalLabel[l], journalHome(l)]];
  const sec = (key: string, list: Article[]) => list.length ? `<section class="wrap section j-sec"><div class="section-head"><h2>${esc(jt(l, key))}</h2></div><div class="j-cards">${list.map(a => jcard(a, c)).join('')}</div></section>` : '';
  return page({ title: `${jt(l, 'index.title')} · ${BRAND.name}`, desc: jt(l, 'index.desc'), path: journalHome(l), alternates, xdefault: alternates.fr, page: 'journal', extraHead: stylesheet(c), jsonld: indexLd(c, all, crumb) }, c,
    `${crumbs([[homeWord(c), path(l)], [journalLabel[l]]], l)}
<section class="wrap j-index"><header class="j-head"><h1>${esc(jt(l, 'index.title'))}</h1><p class="lead">${esc(jt(l, 'index.lead'))}</p></header>${first ? jcard(first, c, { eager: true, big: true }) : ''}</section>
${shopSection(c)}${sec('sec.core', rest)}${sec('sec.print', prints)}${sec('sec.more', more)}`);
}
