// The fabric concierge. Deterministic: it reads the public catalogue and the approved knowledge only,
// so it cannot invent a price, a stock level or a policy. It never sees purchase prices.
import type { Lang, ProductPublic } from './types.ts';
import { parse, search, detectLang, norm } from './search.ts';
import { CONCEPTS } from './lexicon.ts';
import { metres } from './money.ts';
import { LANGS } from './i18n.ts';
import { orderCm, garmentOfUse, useOf, SIZES, type Garment, type Size } from './atelier.ts';
import { wholeMetres } from './cut.ts';
import { quote, parcelLine, fabricMinor, type ShopDelivery } from './atelier.ts';
import { DEFAULT_DELIVERY, freeWords } from './shipping.ts';
import { inCountry } from './countries.ts';
import { MARKETS } from '../config/markets.ts';
import { BRAND } from '../config/brand.ts';

export type Tr = (lang: Lang, key: string, vars?: Record<string, string | number>) => string;
export interface Memory { uses: string[]; materials: string[] }
export interface Reply {
  lang: Lang; unsupported: boolean; intent: string; text: string[];
  products: { id: string; variantId?: string; why: string[] }[];
  estimate?: { cm: number; productId: string }; chips: string[]; handoff?: boolean; memory: Memory;
}
const RX = {
  secret: /prix d achat|prix achat|marge|fournisseur|purchase price|cost price|wholesale|margin|supplier|precio de compra|margen|proveedor|einkaufspreis|lieferant|prezzo d acquisto|margine|fornitore|سعر الشراء|هامش|مورد/,
  human: /conseill|humain|parler a |quelqu un|human|real person|someone|talk to|hablar con|persona real|mensch|mitarbeiter|operatore|parlare con|شخص|موظف/,
  delivery: /livr|expedi|envoy|delai|delivery|shipping|ship to|envio|entrega|versand|lieferung|spedizione|consegna|شحن|توصيل/,
  returns: /retour|rembours|echange|retractation|return|refund|exchange|devolucion|reembolso|ruckgabe|erstattung|reso|rimborso|ارجاع|استرجاع/,
  qty: /combien|quel metrage|quelle quantite|quantite de tissu|how much fabric|how many met|how many yard|cuantos metros|cuanta tela|wie viel stoff|wie viele meter|quanti metri|quanto tessuto|كم متر/,
  compare: /difference|differences|versus| vs |compar| ou | or | o | oder | oppure |unterschied|diferencia|differenza|الفرق/,
  hello: /^(bonjour|bonsoir|salut|hello|hi|hey|hola|buenas|hallo|guten tag|ciao|buongiorno|مرحبا|السلام عليكم)\b/,
  thanks: /^(merci|thanks|thank you|gracias|danke|grazie|شكرا)\b/,
  // who sells, where the shop is, how to reach it (re-test 2, 4 Dec 2026: « Qui est le vendeur et où êtes-vous basés ? » got fabric cards)
  // how to reach the shop and a problem with an order (re-test 4, S4-1: « comment vous joindre si j'ai un souci avec ma
  // commande » got the colourways of the page's fabric)
  contact: /joindre|nous contacter|vous contacter|vous ecrire|souci (avec|sur) (ma|la|une|votre|mon) commande|probleme (avec|sur) (ma|la|une|votre|mon) commande|reclamation|service client|reach you|get in touch|contact (you|the shop|us)|(problem|issue|trouble) with (my|an|the) order|customer service|contactaros|contactarte|problema con (mi|el|un) pedido|atencion al cliente|erreichen|kontaktieren|problem mit (meiner|der|einer) bestellung|kundenservice|kundendienst|contattarvi|contattare|raggiungervi|problema con (il mio|l|un) ordine|assistenza clienti|التواصل معكم|اتواصل|مشكله (في|مع) (طلبي|الطلب)|خدمه العملاء/,
  // a reduction, an offer, a Christmas price (re-test 4, S4-3: « Y a-t-il une réduction pour Noël ? » got the colourways)
  deal: /reduction|reduit|remise|rabais|\bpromo|soldes?\b|code promo|bon de reduction|prix de noel|prix special|discount|on sale|any sales?\b|black friday|promo code|voucher|coupon|descuento|rebaja|oferta|cupon|rabatt|sonderangebot|gutschein|sonderpreis|reduziert|weihnachtspreis|sconto|saldi|offerta|promozion|prezzo di natale|خصم|تخفيض|كوبون|عرض خاص/,
  xmas: /noel|christmas|xmas|navidad|weihnacht|natale|الميلاد|الكريسماس/,
  seller: /vendeur|qui (etes|est|sont) (vous|derriere)|qui vend|ou etes.vous|vous etes ou|societe|entreprise|siret|siren|mentions legales|contacter|telephone|\bseller\b|who (are you|is behind|runs)|where are you (based|located)|company|contact you|phone number|vendedor|quien(es)? (sois|son|vende)|donde estais|empresa|contactar|verkaufer|wer (seid|sind) (ihr|sie)|wo (seid|sind) (ihr|sie)|firma|impressum|venditore|chi siete|dove siete|azienda|contattar|البايع|من انتم|اين انتم|مقركم|الشركه|تواصل/,
};
// Facts a buyer asks about (panels and reviews, 4 Dec 2026): answered from the shop's own data, never "nothing in stock".
const FACTS = {
  sample: /echantillon|swatch|\bsamples?\b|muestra|stoffmuster|\bmuster|campion|عين/,
  care: /\blav(e|er|ez|age|able|ant)\b|entretien|repass|retreci|\bwash|\bcare\b|\biron|shrink|\blava(r|do|rla|rlo)?\b|planch|encog|wasch|pflege|bugel|einlauf|lavagg|\bstir(o|are)\b|restring|غسل|كوي|انكماش|عناي/,
  facts: /composition|compose|grammage|\bpoids\b|epais|transparen|opaci|opaque|made of|weight|\bgsm\b|see.?through|sheer|thick|composicion|gramaje|grosor|zusammensetzung|gewicht|durchsichtig|blickdicht|composizione|grammatura|spessore|trasparen|coprente|تركيب|وزن|شفاف|معتم|سماك|%|pourcent|percent|porcentaje|prozent|percentual|نسبه/,
  piece: /seul tenant|seule piece|d un seul|un seul morceau|one piece|single piece|una (sola )?pieza|un solo pezzo|einem stuck|am stuck|قطعه واحده/,
  price: /\bprix\b|\bcout|\bcoute|\bprice\b|\bcost|precio|cuesta|\bpreis|kostet|prezzo|\bcosta\b|سعر|ثمن/,
  metre: /\bm(e|è)tres?\b|\bmeters?\b|\bmetres\b|\bmetros?\b|\bmetri\b|\bmeter\b|متر|امتار/,
  easy: /debut|jamais cousu|never sewn|never sewed|nunca he cosido|noch nie genaht|mai cucito|لم اخيط|facile a coudre|premier projet|premiere (robe|jupe|blouse|fois|couture)|beginner|easy to sew|first (dress|skirt|blouse|time|project)|principiante|facil de coser|primer proyecto|anfanger|einfach zu nahen|erstes (kleid|projekt)|facile da cucire|primo progetto|prima volta|مبتدئ|سهل/,
};
/** « ce tissu »: the visitor means the fabric on screen (re-test 3, 4 Dec 2026: on Cerises « ce tissu » got Fraises first). */
const THIS = /\bce tissu\b|\bcette (?:etoffe|matiere)\b|\bce (?:motif|coloris|modele|tissu.ci)\b|\bthis (?:fabric|print|one|material)\b|\b(?:este|ese) (?:tejido|estampado)\b|\besta tela\b|\bdiese[mnrs]? (?:stoff|druck)\b|\bquesto (?:tessuto|stampato)\b|\bquesta stoffa\b|هذا القماش|هذه القماشه|هذا النقش/;
/** A property the supplier has not confirmed in writing (creasing, warmth, weight, stretch, drape): said plainly, never guessed. */
const PROP = /froiss|chiffonn|wrinkl|creas|crumpl|arrug|knitter|stropicc|spiegazz|تجعد|يتجعد|كرمش|\bchaud|chaleur|respir|\bleger|\blegere|\bfrais\b|fraiche|\bwarm|breath|lightweight|\blight\b|fresc|transpir|ligera?\b|\bleicht|atmungsaktiv|\bkuhl|legger|traspir|خفيف|الحر|حار|يتنفس|stretch|elast|extensib|dehnbar|مطاط|\btombe|tombant|drape|caida|\bfallt|انسدال/;
/** The visitor's own word for a shirt (re-test 4, S4-8: « chemise taille XL » was answered « pour une blouse »). */
const SHIRT = /\bchemises?\b|\bshirts?\b|\bcamisas?\b|\bhemd|\bcamici[ae]\b|قميص/;
/** The shop's delivery countries and their main cities, for « le délai de livraison pour Bruxelles » (re-test 4, S4-4). */
const SERVED: [string, RegExp][] = [
  ['FR', /\bfrance\b|frankreich|\bfrancia\b|فرنسا|\bparis\b|\blyon\b|marseille|toulouse|\blille\b|bordeaux|\bnantes\b|strasbourg|\brennes\b|\bnice\b/],
  ['BE', /belgique|belgium|belgica|belgien|belgio|بلجيكا|bruxelles|brussels|bruselas|brussel\b|bruxelas|\bliege\b|anvers|antwerp|\bgand\b|ghent/],
  ['LU', /luxembourg|luxemburg|lussemburgo|لوكسمبورغ/],
  ['DE', /allemagne|germany|alemania|deutschland|germania|المانيا|berlin|munich|munchen|cologne|\bkoln\b|hamburg|hambourg|frankfurt|francfort/],
  ['ES', /espagne|\bspain\b|espana|spanien|spagna|اسبانيا|madrid|barcelon|valencia|valence|sevill/],
  ['IT', /italie|\bitaly\b|\bitalia\b|italien|ايطاليا|\brome\b|\broma\b|\bmilan|milano|naples|napoli|turin|torino/],
  ['NL', /pays bas|netherlands|holland|paises bajos|niederlande|paesi bassi|olanda|هولندا|amsterdam|rotterdam|la haye|the hague/],
  ['PT', /portugal|portogallo|البرتغال|lisbonne|lisbon|lisboa|\bporto\b/],
  ['IE', /irlande|ireland|irlanda|\birland\b|ايرلندا|dublin/],
  // outside the EU (22 Dec 2026)
  ['CH', /suisse|switzerland|schweiz|svizzera|suiza|سويسرا|geneve|geneva|genf|zurich|lausanne|\bbale\b|basel|\bberne?\b/],
  ['SA', /arabie|saudi|saudita|السعوديه|riyad|jeddah|djeddah|\bjedda\b|dammam|\bmecque|\bmecca|medine|medina\b|الرياض|جده/],
  ['AE', /emirats|emirates|emiratos|emirate|emirati|الامارات|dubai|duba[iï]|abu dhabi|abou dhabi|sharjah|charjah|دبي|ابوظبي|ابو ظبي/],
  ['QA', /\bqatar\b|\bkatar\b|\bcatar\b|قطر|\bdoha\b|الدوحه/],
  ['OM', /\boman\b|سلطنة عمان|muscat|mascate|مسقط/],
  ['JO', /jordanie|\bjordan\b|jordania|jordanien|giordania|الاردن/],
  ['LB', /\bliban\b|lebanon|libano|libanon|لبنان|beyrouth|beirut|بيروت/],
  ['MA', /maroc|morocco|marruecos|marokko|marocco|المغرب|casablanca|\brabat\b|marrakech|marrakesh|tanger|الدار البيضاء/],
  ['TN', /tunisie|tunisia|tunez|tunesien|تونس|\btunis\b|\bsfax\b|sousse/],
];
/** A child's garment: the Studio's sizes are women's, so the S length is a maximum. */
const KID = /enfant|fillette|petite fille|\bma fille\b|garcon|\bbebe|\bkids?\b|child|toddler|\bgirl|\bbaby|\bnin[oa]s?\b|\bkinder|\bkind\b|madchen|bambin|\bbimb[oa]|طفل|اطفال|بنت/;
/** Countries a visitor may name, by ISO code; the shop delivers only where MARKETS is active. */
const PLACES: [string, RegExp][] = [
  ['CH', /suisse|switzerland|schweiz|svizzera|suiza|سويسرا/], ['AT', /autriche|austria|osterreich|oesterreich|النمسا/],
  ['GB', /royaume uni|angleterre|united kingdom|\buk\b|england|reino unido|inghilterra|grossbritannien|britain|بريطانيا/],
  ['US', /etats unis|\busa\b|united states|estados unidos|stati uniti|vereinigte staaten|amerika|امريكا/], ['CA', /canada|kanada|كندا/],
  ['MA', /maroc|morocco|marruecos|marokko|marocco|المغرب/], ['DZ', /algerie|algeria|argelia|algerien|الجزائر/], ['TN', /tunisie|tunisia|tunez|tunesien|تونس/],
  ['PL', /pologne|poland|polonia|polen|بولندا/], ['GR', /grece|greece|grecia|griechenland|اليونان/], ['SE', /suede|sweden|suecia|schweden|svezia|السويد/],
  ['DK', /danemark|denmark|dinamarca|danemark|danimarca|الدنمارك/],
];
const SIZE_WORD = /(?:taille|size|talla|grosse|groesse|taglia|مقاسي|مقاس)\s*:?\s*(xxl|xl|xs|s|m|l|\d{2})\b/;
/** The garment size a message names ("taille 42", "size L", "en 44"), as the shop's letters. French sizes (end test, 4 Dec
 * 2026, matched to the calculator's waists): 34–36 S, 38–40 M, 42–44 L, 46–48 XL, 50 and over XXL. */
export function sizeIn(text: string): Size | null {
  const n = ` ${norm(text)} `;
  const m = SIZE_WORD.exec(n) || /\b(?:en|du|in|una?|im|nella?|in taglia)\s+(3[4-9]|4[0-9]|5[0-4])\b(?!\s*(?:cm|€|eur|m\b))/.exec(n);
  if (!m) return null;
  const v = m[1];
  if (/^\d+$/.test(v)) { const x = Number(v) < 30 ? Number(v) + 28 : Number(v); return x <= 36 ? 'S' : x <= 40 ? 'M' : x <= 44 ? 'L' : x <= 48 ? 'XL' : 'XXL'; }
  return v === 'xs' ? 'S' : (v.toUpperCase() as Size);
}
/** The message as the rules read it: normalised, hyphens as spaces (« êtes-vous », « Pays-Bas »; re-test 4: « Qui
 * êtes-vous » never reached the seller's answer). */
const said = (msg: string) => norm(msg).replace(/-/g, ' ');
/** A question about delivery or returns that names no fabric, garment, colour or print: answered without fabric cards. */
export function policyTopic(msg: string): 'delivery' | 'returns' | 'contact' | null {
  const n = ` ${said(msg)} `;
  const topic = RX.returns.test(n) ? 'returns' : RX.contact.test(n) || RX.seller.test(n) ? 'contact' : RX.delivery.test(n) || PLACES.some(([, rx]) => rx.test(n)) ? 'delivery' : null;
  if (!topic) return null;
  return parse(msg).concepts.some(c => c.kind === 'use' || c.kind === 'material' || c.kind === 'pattern' || c.kind === 'colour') ? null : topic;
}
/** The garment a message is about (dress, skirt, blouse, trousers), from the shop's vocabulary. */
export function garmentIn(text: string) {
  for (const c of parse(text).concepts) if (c.kind === 'use') { const g = garmentOfUse(c.id); if (g) return g; }
  return null;
}
/** A length the visitor names in whole or part metres (« 3 mètres », « 4 Meter », « 1m50 », « 2 metri », « 3 م »,
 * « متران »), in cm; the last one named wins. Never a width (cm), an area (m²) or a size. Re-test 1, 4 Dec 2026:
 * « livraison à Lille pour 3 mètres » got a card « Ajouter 1 m ». */
const LEN_RX = /(?<![\d.,])(\d{1,2})(?:[.,](\d{1,2}))?\s?(?:m|mt|mts|m[eè]tres?|meters?|metres?|metros?|metri|metro|م|متر|أمتار|امتار)(?:\s?(\d{2}))?(?![\p{L}\d²])/giu;
export function lengthIn(text: string): number | null {
  let cm: number | null = null;
  for (const m of String(text || '').toLowerCase().matchAll(LEN_RX)) {
    const whole = Number(m[1]), part = m[2] ?? m[3];
    const v = whole * 100 + (part ? Number(part.padEnd(2, '0')) : 0);
    if (v >= 100 && v <= 3000) cm = v;
  }
  if (/(?:^|\s)(?:متران|مترين)(?:\s|$|[.,؟?!])/u.test(String(text || ''))) cm = cm ?? 200;
  return cm;
}
/** What a chat card adds for a fabric: the length the visitor named, else the metres of the garment the conversation
 * names (size M unless one is named), else 1 m. */
export function cardCm(p: ProductPublic, text: string): number {
  if (p.unit !== 'm') return 1;
  // whole metres only, whatever the conversation says (re-test 3: a card added 2,1 m)
  const named = lengthIn(text);
  if (named) return wholeMetres(named);
  const g = garmentIn(text);
  return g ? wholeMetres(orderCm(p, g, KID.test(` ${norm(text)} `) ? 'S' : sizeIn(text) || 'M')) : wholeMetres(Math.max(p.minCm, 100));
}
const labelKey = (id: string) => { const k = CONCEPTS.find(c => c.id === id)?.kind; return k === 'material' ? `mat.${id}` : k === 'colour' ? `col.${id}` : k === 'pattern' ? `pat.${id}` : k === 'use' ? `use.${id}` : k === 'season' ? `season.${id}` : `prop.${id}`; };

/** A fabric the message names by its own name (not a colour): « Fraises », « Cherries ». */
function namesProduct(n: string, products: ProductPublic[]): boolean {
  return products.some(p => Object.values(p.name).some(x => { const k = x ? norm(x).trim() : ''; return k.length >= 3 && n.includes(` ${k} `); }));
}
/** A fabric or colourway the message names by its own name (« Cerises », « Bleu nuit »), in any of the six languages. */
function namesFabric(n: string, products: ProductPublic[]): boolean {
  const has = (x?: string) => { const k = x ? norm(x).trim() : ''; return k.length >= 3 && n.includes(` ${k} `); };
  return products.some(p => Object.values(p.name).some(has) || p.variants.some(v => has(v.colour) || Object.values(v.colourName || {}).some(has)));
}

/** The rules advisor (the browser answers with it when the server cannot). `here` is the fabric whose page the visitor is
 * on (its product page, or the 3D Studio opened on it): « ce tissu » means that one (re-test 2, 4 Dec 2026: on Fleurs
 * gravées a beginner got three other fabrics). */
export function answer(msg: string, products: ProductPublic[], tr: Tr, pageLang: Lang, mem: Memory = { uses: [], materials: [] }, onPage: ProductPublic | null = null, delivery?: { cfg: ShopDelivery; day: string }): Reply {
  const p = parse(msg);
  const det = detectLang(p, pageLang);
  const lang: Lang = det === 'unsupported' ? 'en' : det;
  const t = (k: string, v?: Record<string, string | number>) => tr(lang, k, v);
  const n = ` ${said(msg)} `;
  const base = { lang, unsupported: det === 'unsupported', products: [], chips: [] as string[], memory: mem };
  const out = (intent: string, text: string[], extra: Partial<Reply> = {}): Reply => ({ ...base, intent, text: base.unsupported ? [t('c.langNote'), ...text] : text, ...extra });
  const mats = p.concepts.filter(c => c.kind === 'material').map(c => c.id);
  const uses = p.concepts.filter(c => c.kind === 'use').map(c => c.id);

  if (RX.secret.test(n)) return out('confidential', [t('c.refuse')], { chips: [t('c.chip1'), t('c.chip3')] });
  if (RX.human.test(n)) return out('handoff', [t('c.human')], { handoff: true });
  if (RX.returns.test(n)) return out('returns', [t('c.policyReturns')]);
  const sep = lang === 'ar' ? '، ' : ', ';
  const region = (cc: string) => { try { return new Intl.DisplayNames([LANGS[lang].intl], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
  // the seller: what the About and legal pages say, nothing more (contact details, delivery countries), and the team; never a
  // « no payment yet » line: the shop takes orders (make-it-real review, 19 Dec 2026)
  if (RX.seller.test(n)) return out('seller', [t('c.seller', { email: BRAND.email, countries: MARKETS.filter(m => m.active).map(m => region(m.country)).join(sep) }), ...(RX.contact.test(n) ? [t('c.contactOrder', { button: t('c.handoff') })] : [])], { handoff: true, chips: [t('c.chip4'), t('c.chip3')] });
  // how to reach a person, a problem with an order: the address and the team button, never fabric cards
  if (RX.contact.test(n)) return out('contact', [t('c.contact', { email: BRAND.email, button: t('c.handoff') })], { handoff: true, chips: [t('c.chip4'), t('c.chip3')] });
  // the shop's facts, from its own data: the fabric on screen, else one fabric sold by the metre, stands for the width and the price
  const here = onPage ? products.find(x => x.id === onPage.id) || null : null;
  const ref = here || products.find(x => x.unit === 'm' && x.variants.some(v => v.stock !== 'out')) || products[0];
  const money = (minor: number) => new Intl.NumberFormat(LANGS[lang].intl, { style: 'currency', currency: 'EUR' }).format(minor / 100);
  const pname = (x: ProductPublic) => x.name[lang] || x.name.fr;
  /** the fabric on screen first, then the shop's other fabrics for that garment */
  // on a fabric's page only that fabric (re-test 3: other prints under « ce tissu » sent visitors elsewhere)
  const cardsFor = (g: string | null) => here ? [here] : products.filter(x => x.unit === 'm' && x.variants.some(v => v.stock !== 'out') && (!g || x.uses.includes(g === 'blouse' ? 'top' : g))).slice(0, 3);
  /** a garment's whole metres from S to XXL, when the visitor gave no size: never assume one (re-test 2) */
  const sizeList = (g: Garment, x: ProductPublic = ref) => SIZES.map(z => `${z} ${metres(wholeMetres(orderCm(x, g, z)), LANGS[lang].intl)}`).join(sep);
  const half = ref ? money(Math.round(ref.priceMinor * Math.max(ref.minCm || 100, 100) / 100)) : '';
  const place = PLACES.find(([, rx]) => rx.test(n))?.[0];
  // the delivery policy, and the free-delivery rule from the owner's settings (its condition, its services), as the help page says it
  const policy = () => [t('c.policyDelivery'), freeWords((delivery?.cfg || DEFAULT_DELIVERY).settings, t, LANGS[lang].intl, sep)].filter(Boolean).join(' ');
  if (place && !MARKETS.some(m => m.active && m.country === place)) return out('delivery', [t('c.notServed', { country: region(place) }), policy()]);
  if (FACTS.sample.test(n) && ref) return out('sample', [t('c.sample', { price: half })], { chips: [t('c.chip4'), t('c.chip3')] });
  if (RX.delivery.test(n)) {
    // a country (or one of its cities) the shop delivers to: that country's services, price for the metres asked and days,
    // from the same table and weighing as the product page and the basket (re-test 4, S4-4)
    const cc = SERVED.find(([, rx]) => rx.test(n))?.[0];
    const shipRef = here || products.find(x => x.real && x.unit === 'm') || (ref?.unit === 'm' ? ref : null);
    if (cc && shipRef && MARKETS.some(m => m.active && m.country === cc)) {
      const g = garmentIn(msg);
      const cm = wholeMetres(lengthIn(msg) || (g && g !== 'trousers' ? orderCm(shipRef, g, sizeIn(msg) || 'M') : 100));
      const cfg = delivery?.cfg || DEFAULT_DELIVERY, day = delivery?.day || new Date().toISOString().slice(0, 10);
      const opts = quote([parcelLine(shipRef, cm, fabricMinor(shipRef.priceMinor, cm))], cc, day, cfg).options;
      if (opts.length) {
        const mk = MARKETS.find(m => m.country === cc)!;
        const list = opts.map(o => {
          const d = (mk.methods.find(x => x.id === o.service) || mk.methods.find(x => x.id === 'home') || mk.methods[0])?.days;
          return `${t(`co.ship.${o.service}`)} ${o.free ? t('c.shipFree') : money(o.priceMinor)}${d ? ` (${t('co.days', { a: d[0], b: d[1] })})` : ''}`;
        }).join(lang === 'ar' ? '؛ ' : '; ');
        return out('delivery', [t('c.shipTo', { to: inCountry(cc, lang), len: metres(cm, LANGS[lang].intl), list })], { chips: [t('c.chip4'), t('c.chip3')] });
      }
    }
    return out('delivery', [policy()]);
  }
  if (FACTS.piece.test(n)) return out('piece', [t('pdp.oneP')], { chips: [t('c.chip4'), t('c.chip3')] });
  const mine = here ? [{ id: here.id, why: [] }] : [];
  // a reduction or a Christmas price: today's real price, the one the basket charges; never a future price, never « stays the same »
  if (RX.deal.test(n) && ref) {
    const x = here || ref, was = x.compareAtMinor && x.compareAtMinor > x.priceMinor ? x.compareAtMinor : 0;
    const text = was ? t('c.dealOn', { name: pname(x), ppm: money(x.priceMinor), was: money(was) })
      : t('c.discount', { lead: t(RX.xmas.test(n) ? 'c.noDealXmas' : 'c.noDeal'), ppm: money(x.priceMinor) });
    return out('deal', [text], { products: mine, chips: [t('c.chip4'), t('c.chip3')] });
  }
  if (FACTS.care.test(n)) return out('care', [t('c.care')], { products: mine, chips: [t('c.chip4'), t('c.chip3')] });
  if (FACTS.facts.test(n) && ref) return out('facts', [t('c.facts', { w: ref.widthCm, price: half })], { products: mine, chips: [t('c.chip4'), t('c.chip1')] });
  const garment = garmentIn(msg) || (mem.uses.map(garmentOfUse).find(Boolean) ?? null);
  if (garment === 'trousers') {
    const ok = products.filter(x => x.variants.some(v => v.stock !== 'out') && x.uses.some(u => u === 'dress' || u === 'skirt' || u === 'top')).slice(0, 3);
    return out('trousers', [t('c.noTrousers')], { products: ok.map(x => ({ id: x.id, why: [] })), chips: [t('c.chip1'), t('c.chip2')] });
  }
  const kid = KID.test(n) || uses.includes('kids');
  /** the garment in the visitor's own word: a shirt stays a shirt */
  const gw = (g: Garment) => t(g === 'blouse' && SHIRT.test(n) ? 'c.g.shirt' : `c.g.${g}`);
  /** whole metres only (the Studio's figures): for the size given, else S to XXL and a question; a child's garment: the S
   * length is a maximum (re-test 3: « une jupe de petite fille » got 1,5 m) */
  const metresFor = (g: Garment, x: ProductPublic = ref, fits = cardsFor(g)) => {
    const size = sizeIn(msg);
    if (kid) { const cm = wholeMetres(orderCm(x, g, 'S')); return { text: [t('c.kids', { garment: gw(g), len: metres(cm, LANGS[lang].intl) }), t('c.verify')], fits, estimate: { cm, productId: x.id } }; }
    if (!size) return { text: [t('c.sizes', { garment: gw(g), list: sizeList(g, x) }), t('c.verify')], fits, estimate: undefined };
    const cm = wholeMetres(orderCm(x, g, size));
    return { text: [t('c.metres', { garment: gw(g), size, len: metres(cm, LANGS[lang].intl), w: x.widthCm, price: money(Math.round(x.priceMinor * cm / 100)) }), t('c.verify')], fits, estimate: { cm, productId: fits[0]?.id || x.id } };
  };
  // a first project: the fabric on screen (else ours), what it is, how to sew it, and the metres by size
  if ((FACTS.easy.test(n) || uses.includes('beginner')) && ref && ref.unit === 'm') {
    const name = here ? pname(here) : t('c.ourFabric');
    const text = [t(ref.type === 'peach' ? 'c.easy' : 'c.easyAny', { name: ref.type === 'peach' ? name : pname(ref), w: ref.widthCm, ppm: money(ref.priceMinor) }), t('c.easyTips')];
    const g = garment && garment !== 'trousers' ? garment : null, m = g ? metresFor(g) : null;
    if (m) text.push(m.text[0]);
    return out('easy', text, { products: (m?.fits || cardsFor(null)).map(x => ({ id: x.id, why: [] })), estimate: m?.estimate, chips: [t('c.chip4'), t('c.chip3')], memory: { uses: g ? [g === 'blouse' ? 'top' : g] : mem.uses, materials: mem.materials } });
  }
  if ((RX.qty.test(n) || FACTS.metre.test(n)) && garment && ref && ref.unit === 'm') {
    const m = metresFor(garment);
    return out('metres', m.text, { products: m.fits.map(x => ({ id: x.id, why: [] })), estimate: m.estimate, chips: [t('c.chip3'), t('c.chip2')], memory: { uses: [garment === 'blouse' ? 'top' : garment], materials: mem.materials } });
  }
  // « ce tissu » on a fabric's page (a garment, a property or a season asked, no other fabric or material named): that fabric
  // alone, what the shop knows of it, what is not confirmed yet, and the Studio's whole metres (re-test 3, 4 Dec 2026)
  const otherFabric = here ? namesProduct(n, products.filter(x => x.id !== here.id)) : true;
  const asksProp = PROP.test(n) || p.concepts.some(c => c.kind === 'season' || c.kind === 'prop');
  if (here && !otherFabric && !mats.length && (garment || asksProp) && (THIS.test(n) || !p.concepts.some(c => c.kind === 'pattern' || c.kind === 'colour'))) {
    const name = pname(here), g = garment && garment !== 'trousers' ? garment : null;
    const text = [here.type === 'peach' ? t('c.suits', { name, w: here.widthCm, ppm: money(here.priceMinor) }) : t('c.suitsBasic', { name, w: here.widthCm, ppm: money(here.priceMinor) })];
    if (g) text.push(t(here.uses.includes(useOf(g)) ? 'c.suitsFor' : 'c.suitsNot', { garment: gw(g) }));
    if (asksProp) text.push(t('c.unknown', { price: money(Math.round(here.priceMinor * Math.max(here.minCm || 100, 100) / 100)) }));
    const m = g && here.unit === 'm' ? metresFor(g, here, [here]) : null;
    if (m) text.push(...m.text); else text.push(t('c.askSew'));
    return out('suits', text, { products: [{ id: here.id, why: [] }], estimate: m?.estimate, chips: [t('c.chip4'), t('c.chip3')], memory: { uses: g ? [useOf(g)] : mem.uses, materials: mem.materials } });
  }
  // creasing, warmth, weight… asked about our fabrics in general (not on a fabric's page): not confirmed, never guessed
  if (!here && asksProp && !mats.length && !garment && ref?.real && !namesFabric(n, products)) return out('unknown', [t('c.unknown', { price: money(Math.round(ref.priceMinor * Math.max(ref.minCm || 100, 100) / 100)) })], { chips: [t('c.chip4'), t('c.chip3')] });
  if (FACTS.price.test(n) && !garment && ref) return out('price', [t('c.price', { ppm: money(ref.priceMinor), half })], { chips: [t('c.chip4'), t('c.chip3')] });
  if ((FACTS.metre.test(n) || /metrage|how much fabric|cuanta tela|wie viel stoff|quanto tessuto|كم متر/.test(n)) && !garment && !p.concepts.some(c => c.kind !== 'use')) return out('clarify', [t('c.metresAsk')], { chips: [t('c.chip1'), t('c.chip2')] });
  if (mats.length >= 2 && (RX.compare.test(n) || mats.length === 2 && !uses.length)) {
    const [a, b] = mats;
    return out('compare', [t('c.compare', { a: t(`mat.${a}`), b: t(`mat.${b}`) }), `${t(`mat.${a}`)} : ${t(`mat.${a}.d`)}`, `${t(`mat.${b}`)} : ${t(`mat.${b}.d`)}`],
      { chips: [t('c.chip1'), t('c.chip4')], memory: { uses: mem.uses, materials: [a, b] } });
  }
  if (RX.thanks.test(n.trim()) && !p.concepts.length && !namesFabric(n, products)) return out('thanks', [t('c.thanks')], { chips: [t('c.chip1'), t('c.chip4')] });
  if (!p.concepts.length && !p.words.length) {
    if (RX.qty.test(n) && mem.uses.length) return recommend('');
    return out(RX.hello.test(n.trim()) ? 'hello' : 'clarify', [t(RX.hello.test(n.trim()) ? 'c.hello' : 'c.ask')], { chips: [t('c.chip1'), t('c.chip2'), t('c.chip3'), t('c.chip4')] });
  }
  // a question that asks for no fabric (no material, colour, print, garment or fabric name): never « Voici ce qui correspond
  // le mieux » (re-test 2). On a fabric's page it is about that fabric; else Lina says what she can do and offers the team.
  if (!p.concepts.length && !namesFabric(n, products) && !(RX.qty.test(n) && mem.uses.length)) {
    if (here) {
      const cols = here.variants.map(v => v.colourName?.[lang] || v.colourName?.fr || v.colour);
      return out('here', [t('c.here', { name: pname(here), n: cols.length, colours: cols.join(sep), w: here.widthCm, ppm: money(here.priceMinor) })], { products: [{ id: here.id, why: [] }], chips: [t('c.chip4'), t('c.chip3')] });
    }
    return out('clarify', [t('c.notSure')], { handoff: true, chips: [t('c.chip1'), t('c.chip4'), t('c.chip3')] });
  }
  return recommend(msg);

  function recommend(query: string): Reply {
    const useList = uses.length ? uses : mem.uses;
    const q = [query, ...(!uses.length ? mem.uses : []), ...(!mats.length && !p.concepts.some(c => c.kind === 'colour' || c.kind === 'pattern') ? mem.materials : [])].join(' ');
    const r = search(products, q);
    const top = r.matches.filter(m => m.product.variants.some(v => v.stock !== 'out')).slice(0, 3);
    if (!top.length) {
      // never "nothing in stock" while the shop has fabrics: the closest are its fabrics for the garment, else its first three
      const g = useList.find(u => u === 'dress' || u === 'skirt' || u === 'top');
      const near = products.filter(x => x.variants.some(v => v.stock !== 'out') && (!g || x.uses.includes(g))).slice(0, 3);
      if (!near.length) return out('none', [t('c.noMatch')], { chips: [t('c.chip1'), t('c.chip2')] });
      return out('near', [t('c.noMatch')], { products: near.map(x => ({ id: x.id, why: [] })), chips: [t('c.chip4'), t('c.chip3')], memory: { uses: useList, materials: mem.materials } });
    }
    // the fabrics by their names, never a material name first (re-test 3: « je regarderais du côté de : Privmat »)
    const names = top.map(m => pname(m.product)).join(sep);
    const use = useList.find(u => garmentOfUse(u)) || useList[0];
    const text = [use ? t('c.rec', { project: t(`uc.${use}`), mats: names }) : t('c.recAny', { mats: names })];
    const known = r.relaxed.filter(x => x === 'price' || CONCEPTS.some(c => c.id === x));
    if (known.length) text.push(t('c.relaxed', { c: known.map(x => x === 'price' ? t('f.price') : t(labelKey(x))).join(', ') }));
    const why = [...new Set(top[0].why.filter(w => !w.startsWith('"') && w !== 'price' && CONCEPTS.some(c => c.id === w)))].map(w => t(labelKey(w)));
    if (why.length) text.push(t('c.why', { reasons: why.join(' · ') }));
    // the Studio's whole metres for the garment (never the old calculator's 3,6 m): the size given, else S to XXL
    let estimate: Reply['estimate'];
    const g = use ? garmentOfUse(use) : null, first = top[0].product;
    if (g && g !== 'trousers' && first.unit === 'm') {
      const m = metresFor(g, first, top.map(x => x.product));
      text.push(...m.text); estimate = m.estimate;
    }
    return out('recommend', text, {
      products: top.map(m => ({ id: m.product.id, variantId: m.variantId, why: m.why })), estimate,
      chips: [t('c.chip4'), t('c.chip3')], memory: { uses: useList, materials: mats.length ? mats : mem.materials },
    });
  }
}
