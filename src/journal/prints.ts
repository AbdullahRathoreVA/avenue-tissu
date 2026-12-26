// The nine prints of the first collection, as the Journal knows them. A print is found in the catalogue by its
// design id (stable: it survives a renaming and the renumbering of item numbers), else by its French name.
// `shownAs` is the garment of the approved model image of each colourway (looked at one by one on 2 Dec 2026);
// a `garment` tag on the image itself (contract C1) wins when the catalogue carries one.
import type { ProductPublic, PublicVariant } from '../core/types.ts';
import type { FoundPrint, Garment } from './types.ts';

/** How the motif behaves on the cutting table: decides the shared "placing the motif" section of a print guide. */
export type Family = 'scatter' | 'bloom' | 'tonal' | 'allover' | 'dots';
export interface PrintDef { key: string; designId: string; fr: string; family: Family; shownAs: Garment }

export const PRINTS: PrintDef[] = [
  { key: 'fraises', designId: '71c405fd-ddbb-5ac5-9e27-b2bb69e3a226', fr: 'Fraises', family: 'scatter', shownAs: 'dress' },
  { key: 'ondes', designId: '6118056e-5e98-5a60-9bd3-406c3d0c08b2', fr: 'Ondes', family: 'tonal', shownAs: 'top' },
  { key: 'rosiers', designId: 'f2f7ffd8-1920-5188-9dbd-55f455973298', fr: 'Rosiers', family: 'bloom', shownAs: 'dress' },
  { key: 'fleurs-gravees', designId: 'c1092421-29aa-5aea-bd33-e88a9f767dd0', fr: 'Fleurs gravées', family: 'tonal', shownAs: 'dress' },
  { key: 'cerises', designId: '1c4c1212-75b0-54df-a92f-c178c1965b34', fr: 'Cerises', family: 'scatter', shownAs: 'dress' },
  { key: 'roses', designId: 'bbcb9e6a-7c94-5176-b105-a3c35d0a6d74', fr: 'Roses', family: 'bloom', shownAs: 'dress' },
  { key: 'taches-brossees', designId: 'd76589d0-9f56-5f2c-b7ec-ed28ef6699b8', fr: 'Taches brossées', family: 'allover', shownAs: 'top' },
  { key: 'leopard', designId: '74c20c92-970b-5638-b2c8-59931f82d82c', fr: 'Léopard', family: 'allover', shownAs: 'skirt' },
  { key: 'pois', designId: '321872a6-cef4-5f2d-a3b1-8dbede03ee58', fr: 'Pois', family: 'dots', shownAs: 'dress' },
];
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const printDef = (key: string) => PRINTS.find(x => x.key === key);
/** The colourway a card would show: the owner's default, else the first that can be ordered. */
export const shown = (p: ProductPublic): PublicVariant => p.variants.find(v => v.id === p.defaultVariant && v.stock !== 'out') || p.variants.find(v => v.stock !== 'out') || p.variants[0];
const sellable = (p: ProductPublic) => p.real === true && p.status === 'published' && p.unit === 'm' && p.variants.length > 0;

export function findPrint(products: ProductPublic[], key: string): FoundPrint | undefined {
  const d = printDef(key);
  if (!d) return undefined;
  const p = products.find(x => sellable(x) && x.designId === d.designId) || products.find(x => sellable(x) && fold(x.name.fr || '') === fold(d.fr));
  return p ? { key, p, v: shown(p) } : undefined;
}
/** The print a product is, when the Journal has one for it. */
export const printOf = (p: ProductPublic): PrintDef | undefined => !sellable(p) ? undefined : PRINTS.find(d => d.designId === p.designId) || PRINTS.find(d => fold(d.fr) === fold(p.name.fr || ''));
/** The real fabrics of the catalogue, in shop order. */
export const realFabrics = (products: ProductPublic[]) => products.filter(sellable);
