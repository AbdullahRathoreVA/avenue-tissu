// Design and colour numbers: the supplier's references written on each roll, so the workshop cuts the right one.
// Private: the back office, the preparation tickets and the workshop screen show them; the shop never does (they are
// not in the public catalogue, and a test scans every public file for them). DEMO numbers until the real list arrives.
export const REFS: Record<string, { design: string; colours: Record<string, string> }> = {
  'cot-prairie': { design: '2300', colours: { 'cot-prairie-ecru': '1', 'cot-prairie-rose': '2' } },
  'cot-plume': { design: '2307', colours: { 'cot-plume-blanc': '1', 'cot-plume-ciel': '2', 'cot-plume-sauge': '3' } },
  'cot-confettis': { design: '2314', colours: { 'cot-confettis-ocre': '1', 'cot-confettis-poudre': '2', 'cot-confettis-menthe': '3' } },
  'cot-guinguette': { design: '2321', colours: { 'cot-guinguette-rouge': '1', 'cot-guinguette-bleu': '2', 'cot-guinguette-vert': '3' } },
  'lin-dune': { design: '2335', colours: { 'lin-dune-naturel': '1', 'lin-dune-blanc': '2', 'lin-dune-sauge': '3', 'lin-dune-terracotta': '4', 'lin-dune-nuit': '5' } },
  'lin-brise': { design: '2342', colours: { 'lin-brise-sable': '1', 'lin-brise-olive': '2', 'lin-brise-rose': '3' } },
  'lin-cote': { design: '2349', colours: { 'lin-cote-bleu': '1', 'lin-cote-noir': '2' } },
  'vis-jardin': { design: '2363', colours: { 'vis-jardin-noir': '1', 'vis-jardin-sauge': '2', 'vis-jardin-terracotta': '3' } },
  'vis-ondine': { design: '2370', colours: { 'vis-ondine-bordeaux': '1', 'vis-ondine-canard': '2', 'vis-ondine-moutarde': '3', 'vis-ondine-noir': '4' } },
  'jer-essentiel': { design: '2377', colours: { 'jer-essentiel-blanc': '1', 'jer-essentiel-gris': '2', 'jer-essentiel-marine': '3', 'jer-essentiel-vieuxrose': '4', 'jer-essentiel-sapin': '5' } },
  'jer-mariniere': { design: '2384', colours: { 'jer-mariniere-marine': '1', 'jer-mariniere-rouge': '2' } },
  'mol-cocon': { design: '2391', colours: { 'mol-cocon-gris': '1', 'mol-cocon-terracotta': '2', 'mol-cocon-sauge': '3', 'mol-cocon-marine': '4' } },
  'soie-aube': { design: '2398', colours: { 'soie-aube-ivoire': '1', 'soie-aube-champagne': '2', 'soie-aube-rosethe': '3', 'soie-aube-noir': '4' } },
  'sat-gala': { design: '2405', colours: { 'sat-gala-ivoire': '1', 'sat-gala-nuit': '2', 'sat-gala-emeraude': '3', 'sat-gala-vieuxrose': '4' } },
  'sat-nacre': { design: '2412', colours: { 'sat-nacre-champagne': '1', 'sat-nacre-sauge': '2', 'sat-nacre-noir': '3' } },
  'vel-sillon': { design: '2419', colours: { 'vel-sillon-camel': '1', 'vel-sillon-bordeaux': '2', 'vel-sillon-olive': '3', 'vel-sillon-marine': '4' } },
  'vel-opera': { design: '2426', colours: { 'vel-opera-noir': '1', 'vel-opera-emeraude': '2', 'vel-opera-bordeaux': '3', 'vel-opera-nuit': '4' } },
  'mou-nuage': { design: '2440', colours: { 'mou-nuage-blanc': '1', 'mou-nuage-poudre': '2', 'mou-nuage-ciel': '3', 'mou-nuage-noir': '4' } },
  'den-indigo': { design: '2447', colours: { 'den-indigo-indigo': '1', 'den-indigo-delave': '2', 'den-indigo-noir': '3' } },
  'den-atlantique': { design: '2454', colours: { 'den-atlantique-ciel': '1', 'den-atlantique-indigo': '2' } },
  'lai-cendre': { design: '2461', colours: { 'lai-cendre-noir': '1', 'lai-cendre-anthracite': '2', 'lai-cendre-camel': '3', 'lai-cendre-bordeaux': '4' } },
  'lai-refuge': { design: '2468', colours: { 'lai-refuge-camel': '1', 'lai-refuge-gris': '2', 'lai-refuge-marine': '3', 'lai-refuge-sapin': '4' } },
  'bro-tonnelle': { design: '2475', colours: { 'bro-tonnelle-blanc': '1', 'bro-tonnelle-ecru': '2', 'bro-tonnelle-ciel': '3' } },
  'den-celeste': { design: '2482', colours: { 'den-celeste-ivoire': '1', 'den-celeste-noir': '2', 'den-celeste-poudre': '3' } },
  'coupon-jardin': { design: '2510', colours: { 'coupon-jardin-noir': '1' } },
  'fil-essentiel': { design: '2517', colours: { 'fil-essentiel-blanc': '1', 'fil-essentiel-noir': '2', 'fil-essentiel-ecru': '3', 'fil-essentiel-marine': '4', 'fil-essentiel-rouge': '5' } },
  'zip-invisible': { design: '2524', colours: { 'zip-invisible-noir': '1', 'zip-invisible-blanc': '2', 'zip-invisible-beige': '3', 'zip-invisible-marine': '4' } },
};
export const refOf = (productId: string, variantId: string) => ({ design: REFS[productId]?.design || '', colour: REFS[productId]?.colours[variantId] || '' });
