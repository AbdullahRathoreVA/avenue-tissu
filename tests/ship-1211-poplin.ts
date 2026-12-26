// Test fixture (not a test): the two Poplin products of 11 Dec 2026 as published snapshots, with their 23 colourways'
// real names (six languages) and hexes, built on the synthetic fixture design (tests/fixtures/real). No price or cost
// of the real products is here: the fixture's own price stands in.
import { readFileSync } from 'node:fs';
import { designToProduct, liveMediaUrl } from '../src/core/design.ts';
import type { ProductPublic } from '../src/core/types.ts';

const C: [string, string, string, string, string, string, string][] = [
  ['#06C1B7', 'Turquoise', 'Turquoise', 'Turquesa', 'Türkis', 'Turchese', 'فيروزي'],
  ['#89102E', 'Bordeaux', 'Burgundy', 'Burdeos', 'Bordeauxrot', 'Bordeaux', 'عنابي'],
  ['#FC988B', 'Saumon', 'Salmon', 'Salmón', 'Lachsrosa', 'Salmone', 'سلموني'],
  ['#9FECC9', "Vert d'eau", 'Pale mint', 'Verde agua', 'Mintgrün', 'Verde acqua', 'أخضر مائي'],
  ['#E41928', 'Rouge', 'Red', 'Rojo', 'Rot', 'Rosso', 'أحمر'],
  ['#D2B1F4', 'Lilas', 'Lilac', 'Lila', 'Flieder', 'Lilla', 'ليلكي'],
  ['#96CBF9', 'Bleu ciel', 'Sky blue', 'Azul cielo', 'Himmelblau', 'Azzurro cielo', 'أزرق سماوي'],
  ['#E9207A', 'Fuchsia', 'Fuchsia', 'Fucsia', 'Fuchsia', 'Fucsia', 'فوشيا'],
  ['#9451BE', 'Violet', 'Purple', 'Morado', 'Violett', 'Viola', 'بنفسجي'],
  ['#FCEA8C', 'Jaune pâle', 'Pale yellow', 'Amarillo pálido', 'Hellgelb', 'Giallo chiaro', 'أصفر فاتح'],
  ['#046C2D', 'Vert bouteille', 'Bottle green', 'Verde botella', 'Flaschengrün', 'Verde bottiglia', 'أخضر غامق'],
  ['#E9D8B4', 'Crème', 'Cream', 'Crema', 'Creme', 'Crema', 'كريمي'],
  ['#92929B', 'Gris moyen', 'Mid grey', 'Gris medio', 'Mittelgrau', 'Grigio medio', 'رمادي متوسط'],
  ['#E7E6EF', 'Blanc', 'White', 'Blanco', 'Weiß', 'Bianco', 'أبيض'],
  ['#F8734D', 'Corail', 'Coral', 'Coral', 'Koralle', 'Corallo', 'مرجاني'],
  ['#F3C51B', "Jaune d'or", 'Golden yellow', 'Amarillo oro', 'Goldgelb', 'Giallo oro', 'أصفر ذهبي'],
  ['#263FA0', 'Bleu roi', 'Royal blue', 'Azul real', 'Königsblau', 'Blu reale', 'أزرق ملكي'],
  ['#EF93B6', 'Rose', 'Pink', 'Rosa', 'Rosa', 'Rosa', 'وردي'],
  ['#93C749', 'Vert pomme', 'Apple green', 'Verde manzana', 'Apfelgrün', 'Verde mela', 'أخضر تفاحي'],
  ['#755856', 'Taupe', 'Taupe', 'Topo', 'Taupe', 'Talpa', 'بني رمادي'],
  ['#494B50', 'Gris anthracite', 'Charcoal grey', 'Gris antracita', 'Anthrazitgrau', 'Grigio antracite', 'رمادي فحمي'],
  ['#D4CFCC', 'Gris perle', 'Pearl grey', 'Gris perla', 'Perlgrau', 'Grigio perla', 'رمادي لؤلؤي'],
  ['#848695', 'Gris ardoise', 'Slate grey', 'Gris pizarra', 'Schiefergrau', 'Grigio ardesia', 'رمادي أردوازي'],
];
export const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
export const POPLIN_COLOURS = C.map(([hex, fr, en, es, de, it, ar]) => ({ hex, names: { fr, en, es, de, it, ar } }));
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs as Record<string, any>[];

/** A published snapshot of « Popeline {w} cm » (family and type popeline, the private material key, plain). */
export function poplinDesign(w: 110 | 150, n: number) {
  const d = structuredClone(fixture[0]), id = `0f1ce5e0-0000-4000-8000-00000000${w}${n}`.slice(0, 36);
  const c0 = d.colours[0];
  const names = { fr: `Popeline ${w} cm`, en: `Poplin ${w} cm`, es: `Popelín ${w} cm`, de: `Popeline ${w} cm`, it: `Popeline ${w} cm`, ar: `بوبلين ${w} سم` };
  return { ...d, id, ref: `LSV-9000${w}`, type: 'popeline', family: 'popeline', material: 'peachskin', pattern: 'solid', cover: 'photo',
    composition: '', compositionConfirmed: false, widthCm: w, name: names.fr, nameI18n: names,
    colours: POPLIN_COLOURS.map((c, i) => ({ ...structuredClone(c0), id: `${id.slice(0, 30)}${String(100 + i).padStart(6, '0')}`,
      sku: `LSV-9000${w}-${String(i + 1).padStart(2, '0')}`, name: c.names.fr, nameI18n: c.names, hex: c.hex, hex2: undefined, isDefault: i === 0 })) };
}
/** The fixture's two Peach prints and the two poplins, as the shop's products. */
export function shopProducts(extra: Record<string, unknown>[] = []): ProductPublic[] {
  return [...fixture, poplinDesign(110, 1), poplinDesign(150, 2), ...extra].map(d => designToProduct(d as never, liveMediaUrl, '2026-12-11')!).filter(Boolean);
}
