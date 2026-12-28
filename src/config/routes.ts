import type { Lang } from '../core/types.ts';

// Localised URL segments. Arabic uses Latin segments (clean, shareable URLs).
const R = {
  fabrics: { fr: 'tissus', en: 'fabrics', es: 'telas', de: 'stoffe', it: 'tessuti', ar: 'fabrics' },
  fabric: { fr: 'tissu', en: 'fabric', es: 'tela', de: 'stoff', it: 'tessuto', ar: 'fabric' },
  projects: { fr: 'projets', en: 'projects', es: 'proyectos', de: 'projekte', it: 'progetti', ar: 'projects' },
  search: { fr: 'recherche', en: 'search', es: 'buscar', de: 'suche', it: 'cerca', ar: 'search' },
  studio: { fr: 'studio-3d', en: 'studio-3d', es: 'estudio-3d', de: '3d-studio', it: 'studio-3d', ar: 'studio-3d' },
  calc: { fr: 'calculateur', en: 'calculator', es: 'calculadora', de: 'rechner', it: 'calcolatore', ar: 'calculator' },
  cart: { fr: 'panier', en: 'basket', es: 'cesta', de: 'warenkorb', it: 'carrello', ar: 'cart' },
  checkout: { fr: 'commande', en: 'checkout', es: 'pedido', de: 'kasse', it: 'ordine', ar: 'checkout' },
  account: { fr: 'compte', en: 'account', es: 'cuenta', de: 'konto', it: 'account', ar: 'account' },
  wishlist: { fr: 'favoris', en: 'favourites', es: 'favoritos', de: 'favoriten', it: 'preferiti', ar: 'favourites' },
  guides: { fr: 'conseils', en: 'guides', es: 'consejos', de: 'ratgeber', it: 'consigli', ar: 'guides' },
  help: { fr: 'aide', en: 'help', es: 'ayuda', de: 'hilfe', it: 'aiuto', ar: 'help' },
  reviews: { fr: 'avis', en: 'reviews', es: 'opiniones', de: 'bewertungen', it: 'recensioni', ar: 'reviews' },
  about: { fr: 'a-propos', en: 'about', es: 'sobre-nosotros', de: 'ueber-uns', it: 'chi-siamo', ar: 'about' },
  legal: { fr: 'mentions-legales', en: 'legal', es: 'aviso-legal', de: 'impressum', it: 'note-legali', ar: 'legal' },
  collections: { fr: 'collections', en: 'collections', es: 'colecciones', de: 'kollektionen', it: 'collezioni', ar: 'collections' },
  // the « Déstockage » (core/clearance.ts): never « soldes » or « liquidation » (Code de commerce L310-1, L310-3)
  clearance: { fr: 'destockage', en: 'clearance', es: 'fin-de-serie', de: 'restposten', it: 'fine-serie', ar: 'clearance' },
} satisfies Record<string, Record<Lang, string>>;
export type RouteKey = keyof typeof R;
export const seg = (k: RouteKey, l: Lang) => R[k][l];
export const path = (l: Lang, k?: RouteKey, sub?: string) => `/${l}/${k ? `${R[k][l]}/` : ''}${sub ? `${sub}/` : ''}`;

export const MAT_SLUG: Record<string, Record<Lang, string>> = {
  cotton: { fr: 'coton', en: 'cotton', es: 'algodon', de: 'baumwolle', it: 'cotone', ar: 'cotton' },
  linen: { fr: 'lin', en: 'linen', es: 'lino', de: 'leinen', it: 'lino', ar: 'linen' },
  viscose: { fr: 'viscose', en: 'viscose', es: 'viscosa', de: 'viskose', it: 'viscosa', ar: 'viscose' },
  jersey: { fr: 'jersey-maille', en: 'jersey-knits', es: 'punto', de: 'jersey-strick', it: 'jersey-maglia', ar: 'jersey' },
  silk: { fr: 'soie', en: 'silk', es: 'seda', de: 'seide', it: 'seta', ar: 'silk' },
  satin: { fr: 'satin', en: 'satin', es: 'raso', de: 'satin', it: 'raso', ar: 'satin' },
  velvet: { fr: 'velours', en: 'velvet', es: 'terciopelo', de: 'samt', it: 'velluto', ar: 'velvet' },
  chiffon: { fr: 'mousseline-voile', en: 'chiffon-voile', es: 'gasa-muselina', de: 'chiffon-voile', it: 'chiffon-voile', ar: 'chiffon' },
  denim: { fr: 'denim', en: 'denim', es: 'denim', de: 'denim', it: 'denim', ar: 'denim' },
  wool: { fr: 'laine', en: 'wool', es: 'lana', de: 'wolle', it: 'lana', ar: 'wool' },
  lace: { fr: 'dentelle-broderie', en: 'lace-embroidery', es: 'encaje-bordado', de: 'spitze-stickerei', it: 'pizzo-ricamo', ar: 'lace' },
  home: { fr: 'ameublement', en: 'home-furnishing', es: 'tapiceria-hogar', de: 'dekostoffe', it: 'arredamento', ar: 'home' },
  notions: { fr: 'mercerie', en: 'haberdashery', es: 'merceria', de: 'kurzwaren', it: 'merceria', ar: 'haberdashery' },
  // 18 Dec 2026: woven-pattern and crinkled fabrics whose fibre the supplier does not give (no fibre is ever named)
  jacquard: { fr: 'jacquard', en: 'jacquard', es: 'jacquard', de: 'jacquard', it: 'jacquard', ar: 'jacquard' },
  crinkle: { fr: 'crepon', en: 'crinkle', es: 'crepe-arrugado', de: 'crinkle', it: 'crinkle', ar: 'crinkle' },
  // the Peach fabrics' material: a neutral key and the addresses of its public name (the supplier's word is never public)
  peachskin: { fr: 'peau-de-peche', en: 'peach-skin', es: 'piel-de-melocoton', de: 'pfirsichhaut', it: 'pelle-di-pesca', ar: 'peach-skin' },
};
export const USE_SLUG: Record<string, Record<Lang, string>> = {
  dress: { fr: 'robe', en: 'dress', es: 'vestido', de: 'kleid', it: 'abito', ar: 'dress' },
  top: { fr: 'haut-chemise', en: 'top-shirt', es: 'top-camisa', de: 'oberteil-hemd', it: 'top-camicia', ar: 'top' },
  trousers: { fr: 'pantalon', en: 'trousers', es: 'pantalon', de: 'hose', it: 'pantaloni', ar: 'trousers' },
  skirt: { fr: 'jupe', en: 'skirt', es: 'falda', de: 'rock', it: 'gonna', ar: 'skirt' },
  evening: { fr: 'soiree-ceremonie', en: 'evening-occasion', es: 'fiesta-ceremonia', de: 'abend-anlass', it: 'sera-cerimonia', ar: 'evening' },
  kids: { fr: 'enfant', en: 'children', es: 'infantil', de: 'kinder', it: 'bambini', ar: 'kids' },
  coat: { fr: 'veste-manteau', en: 'jacket-coat', es: 'chaqueta-abrigo', de: 'jacke-mantel', it: 'giacca-cappotto', ar: 'coat' },
  curtains: { fr: 'rideaux', en: 'curtains', es: 'cortinas', de: 'vorhaenge', it: 'tende', ar: 'curtains' },
  cushions: { fr: 'coussins', en: 'cushions', es: 'cojines', de: 'kissen', it: 'cuscini', ar: 'cushions' },
  upholstery: { fr: 'fauteuil', en: 'upholstery', es: 'tapizado', de: 'polster', it: 'rivestimenti', ar: 'upholstery' },
  tablecloth: { fr: 'linge-de-table', en: 'table-linen', es: 'manteleria', de: 'tischwaesche', it: 'tovagliato', ar: 'table-linen' },
  bags: { fr: 'sacs', en: 'bags', es: 'bolsos', de: 'taschen', it: 'borse', ar: 'bags' },
  beginner: { fr: 'debutant', en: 'beginner', es: 'principiante', de: 'anfaenger', it: 'principianti', ar: 'beginner' },
};
export const MATERIALS = Object.keys(MAT_SLUG);
export const USES = Object.keys(USE_SLUG);
