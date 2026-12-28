// The shop's fabrics as a Meta catalogue (Abdullah, 28 Dec 2026: « हाँ हाँ, डालो अभी डालो », after a MAD ad's « Explore all
// products » panel). Meta reads /meta-catalogue.csv on a schedule (Commerce Manager, a scheduled data feed) and shows these
// items in catalogue ads; the Pixel's ViewContent and AddToCart carry the same ids (each colour's AT- number:
// core/meta.ts pixelCustom), so Meta can show a visitor the colour they looked at.
// One row per colour of a real fabric that has a French page and a JPEG of its roll picture: Meta takes JPEG or PNG only,
// at least 500 × 500 px and under 8 MB (Meta Business Help, « Product data specifications for catalogs in Commerce
// Manager », read 28 Dec 2026), so scripts/meta-images.py makes one from the page's 1200 px WebP at each deploy.
// Every value is one the colour's own page already shows: the fabric's name and the colour's, its praise and facts, the
// price the checkout charges today (worker/delivery.ts priceParcel: core/offers.ts effective with the same offers, then the
// colour's own price or the fabric's), and its availability. No `sale_price`: a reduced price is given as the price, so the
// catalogue never shows a crossed-out reference price outside the page that checks it.
import type { Collection, ProductPublic } from './types.ts';
import { effective } from './offers.ts';
import { galleryOf } from './design.ts';
import { pick } from './i18n.ts';
import { itemNo } from './atelier.ts';
import { FAMILY_PRAISE } from './family-praise.ts';
import { fabricFamily } from './fabric-family.ts';
import { BRAND } from '../config/brand.ts';

export const META_FEED_PATH = '/meta-catalogue.csv';
/** The feed's columns: Meta's required fields, the colour's group (its fabric) and its colour. */
export const META_COLUMNS = ['id', 'item_group_id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand', 'color'] as const;
export type MetaRow = Record<(typeof META_COLUMNS)[number], string>;
/** scripts/meta-images.py's list: the WebP address of a roll picture → its JPEG for Meta. */
export type MetaImages = Record<string, { src: string; w: number; h: number }>;
export type MetaOptions = {
  /** The shop's address (config/brand.ts siteUrl), without a final slash. */ base: string;
  /** The French fabric folder (« tissu ») and the baked pages' addresses (`fr:<product id>` → slug). */ seg: string; paths: Record<string, string>;
  images: MetaImages; /** The offers that price an order today (worker/delivery.ts orderOffers). */ cols: Collection[]; day: string;
  /** The French dictionary, for a colour named by its key (`cn.<colour>`). */ dict: Record<string, string>;
};

/** One line of plain text: no control character, no line break, single spaces. */
const one = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
/** A length in metres as French writes it: 1, 1,5. */
const metres = (cm: number) => String(Math.round(cm) / 100).replace('.', ',');

/** The catalogue's rows, in the shop's order. Pure. */
export function metaRows(products: readonly ProductPublic[], o: MetaOptions): MetaRow[] {
  const rows: MetaRow[] = [];
  if (!o.seg) return rows;
  for (const p of products) {
    if (!p.real || p.sample) continue;
    const slug = o.paths[`fr:${p.id}`], name = one(pick(p.name, 'fr'));
    if (!slug || !name) continue; // a fabric added after the deploy has no page yet: it joins at the next deploy
    const e = effective(p, o.cols, o.day);
    // the facts its praise does not already give (« Laize 150 cm, vendu au mètre. » is often in the owner's own words)
    const said = one([p.editorial?.fr, FAMILY_PRAISE[fabricFamily(p)]?.fr].filter(Boolean).join(' '));
    const sold = p.unit === 'piece' ? `Vendu à la pièce${p.pieceCm ? ` (${metres(p.pieceCm)} m)` : ''}.`
      : /vendu au m[eè]tre/i.test(said) ? `À partir de ${metres(p.minCm || 100)} m.` : `Vendu au mètre, à partir de ${metres(p.minCm || 100)} m.`;
    const width = p.widthCm && !new RegExp(`(?:laize|largeur)\\s*:?\\s*${p.widthCm}\\s*cm`, 'i').test(said) ? `Largeur ${p.widthCm} cm.` : '';
    const description = one([said, sold, width].filter(Boolean).join(' ')).slice(0, 5000);
    for (const v of p.variants) {
      const photo = galleryOf(p, v).find(m => m.kind === 'photo'), jpg = photo ? o.images[photo.src] : undefined;
      if (!jpg || !v.sku) continue;
      const ev = e.variants?.find(x => x.id === v.id), minor = ev?.priceMinor ?? e.priceMinor;
      if (!Number.isInteger(minor) || minor <= 0) continue;
      const colour = one(v.colourName ? pick(v.colourName, 'fr') : o.dict[`cn.${v.colour}`] || v.colour);
      rows.push({
        id: v.sku,
        item_group_id: itemNo(p.ref || p.id),
        title: one(`${name}, ${colour}${p.unit === 'piece' ? '' : ' – au mètre'}`).slice(0, 200),
        description,
        availability: p.comingBack || v.stock === 'out' ? 'out of stock' : 'in stock',
        condition: 'new',
        price: `${(minor / 100).toFixed(2)} EUR`,
        link: `${o.base}/fr/${o.seg}/${slug}/?v=${encodeURIComponent(v.id)}`,
        image_link: `${o.base}${jpg.src}`,
        brand: BRAND.name,
        color: colour,
      });
    }
  }
  return rows;
}

/** The rows as CSV (RFC 4180: every value quoted, a quote doubled), with Meta's column names as the header. */
export const metaCsv = (rows: readonly MetaRow[]) =>
  [META_COLUMNS.join(','), ...rows.map(r => META_COLUMNS.map(k => `"${String(r[k]).replace(/"/g, '""')}"`).join(','))].join('\n') + '\n';
