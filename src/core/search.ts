// Catalogue search that needs no AI service: normalisation, a multilingual concept lexicon, typo tolerance,
// German compound splitting, price and width constraints, explainable scoring and graceful relaxation.
import type { Lang, ProductPublic } from './types.ts';
import { CONCEPTS, STOP, type Concept, type Kind } from './lexicon.ts';
import { NO_HEX, family } from './colour.ts';

export function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ًͯ-ٕـ]/g, '')
    .replace(/ß/g, 'ss').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[’'`´]/g, ' ')
    .replace(/[^\p{L}\p{N}\s€$<>.,-]/gu, ' ').replace(/\s+/g, ' ').trim();
}
const arabicVariants = (t: string): string[] => {
  if (!/[؀-ۿ]/.test(t)) return [t];
  const v = new Set([t]);
  let b = t;
  for (const p of ['وال', 'بال', 'لل', 'ال']) if (b.startsWith(p) && b.length > p.length + 2) { b = b.slice(p.length); break; }
  v.add(b);
  for (const s of ['يه', 'ي', 'ات']) if (b.endsWith(s) && b.length > s.length + 2) v.add(b.slice(0, -s.length));
  return [...v];
};
type Hit = { id: string; kind: Kind; langs: Lang[]; term: string; fuzzy?: boolean };
const SINGLE = new Map<string, Hit[]>(), MULTI: { term: string; hit: Hit }[] = [];
for (const c of CONCEPTS) for (const [l, list] of Object.entries(c.terms)) for (const raw of list!) {
  const term = norm(raw);
  if (!term) continue;
  const hit: Hit = { id: c.id, kind: c.kind, langs: [l as Lang], term };
  if (term.includes(' ')) MULTI.push({ term, hit }); else { const a = SINGLE.get(term) || []; const ex = a.find(h => h.id === c.id); if (ex) ex.langs.push(l as Lang); else a.push(hit); SINGLE.set(term, a); }
}
MULTI.sort((a, b) => b.term.length - a.term.length);
const STOPSET = new Map<string, Lang[]>();
for (const [l, ws] of Object.entries(STOP)) for (const w of ws) { const k = norm(w); STOPSET.set(k, [...(STOPSET.get(k) || []), l as Lang]); }
// Everyday words that say which language a message is in without being shop words (owner's point 11, 3 Dec 2026: "What
// are your best products" on an English page was read as German, from one fuzzy match). They count for the language only,
// and a fuzzy match no longer does.
const HINTS: Record<Lang, string> = {
  fr: 'quel quelle quels quelles vous votre vos avez combien pourquoi comment bonjour merci produits produit meilleur meilleurs meilleure livrez livraison suis cest pas puis faut',
  en: 'what are your you do does can how much many which have has this these best products product show would like will there any about where when why who tell thanks thank good long buy sell ship',
  es: 'cual cuales tienen tiene usted ustedes cuanto cuanta cuantos donde productos producto mejor mejores envian envio hola gracias puedo necesito',
  de: 'sind ihre haben habt wie viel viele welche welcher welches bitte ist kann konnen produkte produkt beste besten liefert versand gibt',
  it: 'quale quali avete quanto quanta quanti dove perche prodotti prodotto migliore migliori spedite spedizione ciao grazie sono posso',
  ar: '',
};
// Everyday words of the six languages that are never read as a typo of a shop word (they may still be shop words exactly).
const COMMON = new Set(`faut fait font sont sera etre avoir aussi alors apres avant encore toujours jamais rien tout tous toute toutes chez dans depuis entre pendant sans sous vers voici voila bien beaucoup assez trop peu plus moins quand comme donc parce lequel laquelle autre autres meme memes chaque quelque cela ceci celui celle leur leurs notre votre jours semaine heure demain hier mois adore aime veut voulez serait etait avait avons taille tailles aussi quelle quelles
what want need have does would could should their there where which while with about after again against because before being below between both during each from further here into more most other over same some such than that them then these they this those through under until very were when whom will your yours also just only really still even much many make made take give know like look send long short wide large small thing things
pero tambien porque cuando donde como mucho poco menos tener quiero tengo tiene puede pueden quisiera
mochte brauche habe haben kann konnen wird werden auch aber weil wann warum noch schon sehr viel wenig mehr weniger machen schicken liefern
voglio vorrei hanno puo possono anche pero perche quando dove come quanto molto poco meno fare mandare spedire
knittert knittern knitterfrei stropiccia stropicciano froisse froissent arruga arrugan wrinkles creases
cadeau cadeaux carte cartes vendeur vendeuse societe entreprise adresse gift gifts seller company address regalo regalos vendedor empresa geschenk geschenke verkaufer firma adresse venditore azienda indirizzo`.split(/\s+/).map(norm));
const HINTSET = new Map<string, Lang[]>();
for (const [l, ws] of Object.entries(HINTS)) for (const w of ws.split(' ').filter(Boolean)) { const k = norm(w); HINTSET.set(k, [...(HINTSET.get(k) || []), l as Lang]); }

/** The Peach fabrics' material as the supplier states it, « privmat / fibranne viscose », while the exact composition is
 * not confirmed: a search for viscose on them is answered with the supplier's two descriptions (fix round 1, third pass). */
export const peachSaid = (mat: string, matches: { product: Pick<ProductPublic, 'real' | 'type' | 'compositionConfirmed'> }[]): boolean =>
  mat === 'viscose' && matches.some(m => m.product.real && m.product.type === 'peach' && !m.product.compositionConfirmed);

/** Damerau–Levenshtein distance with early exit above `max`. */
export function dl(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}
export interface Parsed {
  concepts: Hit[]; words: string[]; priceMax?: number; priceMin?: number; widthMin?: number; currency: 'EUR' | 'USD';
  langScores: Partial<Record<Lang, number>>; script: 'latin' | 'arabic' | 'urdu' | 'other';
  /** words read as a concept that may also be a print's own name (« roses » is a colour and the Roses print) */ terms?: string[];
  /** every word of the query but prices, widths and stop words, to find a colourway by its own name */ toks?: string[];
}
const NUM = '(\\d+(?:[.,]\\d+)?)';
const toMinor = (s: string) => Math.round(parseFloat(s.replace(',', '.')) * 100);
export function parse(q: string): Parsed {
  const raw = q;
  let s = ` ${norm(q)} `;
  const out: Parsed = { concepts: [], words: [], currency: /\$|usd|dollar/i.test(raw) ? 'USD' : 'EUR', langScores: {},
    script: /[ٹڈڑںے]/.test(raw) ? 'urdu' : /[؀-ۿ]/.test(raw) ? 'arabic' : /[Ѐ-ӿͰ-Ͽ぀-ヿ一-鿿가-힯]/.test(raw) ? 'other' : 'latin' };
  const between = s.match(new RegExp(`(?:entre|between|zwischen|tra|بين)\\s*[€$]?\\s*${NUM}\\D{1,6}?(?:et|and|y|und|e|و)\\s*[€$]?\\s*${NUM}`));
  if (between) { out.priceMin = toMinor(between[1]); out.priceMax = toMinor(between[2]); s = s.replace(between[0], ' '); }
  const max = s.match(new RegExp(`(?:moins de|moins d|inferieur a|max(?:imum)?|less than|under|below|cheaper than|up to|menos de|hasta|unter|bis|meno di|sotto|fino a|اقل من|حتى|<)\\s*[€$]?\\s*${NUM}`));
  if (max) { out.priceMax = toMinor(max[1]); s = s.replace(max[0], ' '); }
  const width = s.match(new RegExp(`(?:largeur|large|width|wide|ancho|breite|larghezza|عرض)?\\s*${NUM}\\s*cm`));
  if (width && parseFloat(width[1]) >= 100) { out.widthMin = Math.round(parseFloat(width[1])); s = s.replace(width[0], ' '); }
  s = ' ' + s.replace(/\d+(?:[.,]\d+)?\s*(?:€|eur|euros?|\$|usd|dollars?|يورو)?/g, ' ').replace(/[€$<>.,-]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  out.toks = s.split(' ').filter(t => t.length > 1 && !STOPSET.get(t) && !/^(cm|mm|m|g|gsm|kg|oz)$/.test(t));
  for (const m of MULTI) if (s.includes(` ${m.term} `)) { out.concepts.push(m.hit); s = s.replace(` ${m.term} `, ' '); }
  const score = (langs: Lang[], w: number) => { for (const l of langs) out.langScores[l] = (out.langScores[l] || 0) + w; };
  for (const m of out.concepts) score(m.langs, 2);
  for (const tok of s.split(' ').filter(Boolean)) {
    const hint = HINTSET.get(tok);
    if (hint) score(hint, 1);
    const stop = STOPSET.get(tok);
    if (stop || /^(cm|mm|m|g|gsm|kg|oz)$/.test(tok)) { if (stop) score(stop, 1); continue; }
    let found: Hit[] | undefined;
    for (const v of arabicVariants(tok)) if ((found = SINGLE.get(v))) break;
    // an adverb is never a compound (re-test 4, S4-2: « facilmente » was read as « facil », so an Italian question about
    // creasing got Spanish beginner tips)
    if (!found && tok.length >= 7 && !COMMON.has(tok) && !/(?:mente|ement|amment|emment)$/.test(tok)) { // compound words (Baumwollstoff, Sommerkleid): longest term from the left
      const parts: Hit[] = [];
      for (let i = 0; i < tok.length;) {
        let best = '';
        for (const term of SINGLE.keys()) if (term.length >= 4 && term.length > best.length && tok.startsWith(term, i)) best = term;
        if (best) { parts.push(...SINGLE.get(best)!); i += best.length; } else i++;
      }
      if (parts.length) found = parts;
    }
    // typo tolerance only for words that are not everyday words (fix round 1, third pass: « il me faut » was read as
    // « haut », so a skirt's card added a blouse's 3 m; « plus », « sans », « this », « short » named colours and garments)
    if (!found && tok.length >= 5 && !hint && !COMMON.has(tok)) {
      const maxD = tok.length >= 7 ? 2 : 1;
      let best = maxD + 1;
      for (const [term, hits] of SINGLE) {
        if (term.length < 5) continue;
        const d = dl(tok, term, maxD);
        if (d < best) { best = d; found = hits.map(h => ({ ...h, fuzzy: true })); }
      }
    }
    if (found) { for (const h of found) if (!out.concepts.some(c => c.id === h.id)) out.concepts.push(h); if (!found[0].fuzzy) score(found.flatMap(h => h.langs), 2); if (tok.length >= 4 && found.some(h => h.kind === 'colour' || h.kind === 'pattern')) (out.terms ||= []).push(tok); }
    else if (tok.length > 1) out.words.push(tok);
  }
  if (out.script === 'arabic') out.langScores.ar = (out.langScores.ar || 0) + 10;
  return out;
}
export function detectLang(p: Parsed, fallback: Lang): Lang | 'unsupported' {
  if (p.script === 'urdu' || p.script === 'other') return 'unsupported';
  const e = Object.entries(p.langScores).sort((a, b) => b[1] - a[1]);
  if (!e.length) return fallback;
  if (e.length > 1 && e[0][1] === e[1][1] && e.some(x => x[0] === fallback && x[1] === e[0][1])) return fallback;
  // the page's language wins unless the message is clearly another one (re-test 4, S4-2: one shared word moved an Italian
  // question to Spanish): another language needs at least two points more than the page's
  if (e[0][0] !== fallback && p.script !== 'arabic' && e[0][1] - (p.langScores[fallback] || 0) < 2) return fallback;
  return e[0][0] as Lang;
}

// ---------- matching ----------
const NATURAL = new Set(['cotton', 'linen', 'silk', 'wool']);
export function propHolds(p: ProductPublic, id: string): boolean {
  // a fact nobody stated (weight 0, drape 0, no fibre percentages: the owner's real fabrics) never counts as a match
  const known = p.composition.length > 0, gsm = p.gsm > 0, drape = p.drape > 0;
  const natural = known && p.composition.every(([f]) => NATURAL.has(f) || f === 'viscose');
  switch (id) {
    case 'flowy': return p.drape >= 4;
    case 'light': return gsm && p.gsm <= 130;
    case 'heavy': return p.gsm >= 250;
    case 'stretch': return p.stretchPct > 0;
    case 'soft': return p.drape >= 3 || ['velvet', 'silk', 'jersey'].includes(p.material);
    case 'breathable': return natural && gsm && p.gsm <= 220 && p.stretchPct < 10;
    case 'sheer': return p.opacity === 'sheer';
    case 'opaque': return p.opacity === 'opaque';
    case 'crisp': return drape && p.drape <= 2;
    case 'sheen': return p.sheen >= 2;
    case 'elegant': return p.sheen >= 2 || p.material === 'silk' || p.uses.includes('evening') || p.priceMinor >= 2500;
    case 'cheap': return p.priceMinor <= 1200;
    case 'natural': return known && p.composition.every(([f]) => NATURAL.has(f));
    // a print sold all year round is not a warm fabric: only a sample's stated season counts
    case 'warm': return p.gsm >= 250 || p.material === 'wool' || (!p.real && p.seasons.includes('winter'));
    case 'crepe': return p.type.includes('crepe');
    case 'peach': return p.type === 'peach';
    case 'popeline': return p.family === 'popeline' || p.type === 'popeline' || p.type === 'poplin';
    default: return false;
  }
}
export interface Match { product: ProductPublic; score: number; why: string[]; variantId?: string }
/** The colour words of each colour (all languages, normalised): a colourway's own name that holds one says that colour. */
const COLOUR_WORDS = new Map(CONCEPTS.filter(c => c.kind === 'colour').map(c => [c.id, Object.values(c.terms).flat().map(w => norm(w)).filter(Boolean)]));
const saysColour = (name: string, id: string) => (COLOUR_WORDS.get(id) || []).some(w => ` ${name} `.includes(` ${w} `));
export function score(p: ProductPublic, q: Parsed, names: string): Match | null {
  if (q.priceMax !== undefined && p.priceMinor > q.priceMax) return null;
  if (q.priceMin !== undefined && p.priceMinor < q.priceMin) return null;
  if (q.widthMin !== undefined && p.widthCm < q.widthMin) return null;
  let s = 0, variantId: string | undefined;
  const why: string[] = [];
  const kinds = new Set(q.concepts.map(c => c.kind));
  // the colourway whose own name (any of its languages) holds the most words of the query opens, the shortest name first,
  // before the first colourway whose hex falls in the colour's family (Poplin LOAD.md hard stop 6, 11 Dec 2026: « gris
  // perle » opens Gris perle, « gris » the first « Gris … », « rose » Rose, where the family opened Turquoise or Saumon)
  const vnames = p.variants.map(v => Object.values(v.colourName || {}).map(n => norm(n || '')).filter(Boolean));
  let named = -1, best = 0, extra = Infinity;
  for (const [i, ns] of vnames.entries()) for (const n of ns) {
    const ws = n.split(' '), hit = (q.toks || []).filter(t => ws.includes(t)).length;
    if (hit && (hit > best || (hit === best && ws.length - hit < extra))) { named = i; best = hit; extra = ws.length - hit; }
  }
  if (named >= 0) variantId = p.variants[named].id;
  for (const c of q.concepts) {
    let ok = false;
    if (c.kind === 'material') ok = p.material === c.id || (c.id === 'chiffon' && p.type.includes('voile'));
    else if (c.kind === 'pattern') ok = p.pattern === c.id;
    else if (c.kind === 'use') ok = p.uses.includes(c.id);
    else if (c.kind === 'season') ok = p.seasons.includes(c.id);
    else if (c.kind === 'prop') ok = propHolds(p, c.id);
    else if (c.kind === 'colour') {
      // a colour word is found on a colourway whose own name says that colour (« Gris perle » says grey), else by its hex; a
      // real colour saved without its colour (NO_HEX) is no colour, as the listing files it (review of 18 Dec 2026)
      const says = (i: number) => vnames[i].some(n => saysColour(n, c.id)), iv = named >= 0 && says(named) ? named : vnames.findIndex((_, i) => says(i));
      const v = iv >= 0 ? p.variants[iv] : p.variants.find(x => !(p.real && x.hex?.toUpperCase() === NO_HEX) && family(x.hex) === c.id) || p.variants.find(x => x.hex2 && family(x.hex2) === c.id);
      if (v) { ok = true; variantId = variantId || v.id; }
    }
    const w = { material: 6, colour: 5, pattern: 4, use: 4, prop: 2, season: 1, price: 0 }[c.kind];
    if (ok) { s += w; why.push(c.id); }
    else if (c.kind === 'material' || c.kind === 'colour' || c.kind === 'pattern') s -= 3;
  }
  for (const w of q.words) if (names.includes(w)) {
    s += 3; why.push(`"${w}"`);
    // a word naming one colourway ("framboise") opens that colourway
    variantId ||= p.variants.find(v => Object.values(v.colourName || {}).some(n => norm(n || '').split(' ').includes(w)))?.id;
  }
  // a print named by the visitor comes before the colour the same word also names (panels, 4 Dec 2026: « roses » and
  // « Rosen » showed Léopard first, the Roses print nowhere near the top)
  if (q.terms?.length) {
    const ws = norm([...Object.values(p.name), p.motif].join(' ')).split(' ');
    for (const w of q.terms) if (ws.some(n => n.length >= 4 && (n.startsWith(w) || (w.startsWith(n) && w.length - n.length <= 2)))) { s += ws.includes(w) ? 10 : 9; why.push(`"${w}"`); }
  }
  if (q.priceMax !== undefined) why.push('price');
  if (!q.concepts.length && !q.words.length) s = 1;
  if (s <= 0) return null;
  if (kinds.has('material') && !why.some(w => CONCEPTS.find(c => c.id === w)?.kind === 'material')) return null;
  if (p.variants.every(v => v.stock === 'out')) s -= 2;
  // the owner's real fabrics come first among equally good matches (never above a better-matching sample)
  return { product: p, score: s + (p.isNew ? 0.2 : 0) + (p.real ? 0.5 : 0), why, variantId };
}
export interface Result { matches: Match[]; parsed: Parsed; relaxed: string[] }
/** Search, then relax constraints one by one (least important first) so a search never ends empty without saying why. */
export function search(products: ProductPublic[], query: string, opts: { usdRate?: number } = {}): Result {
  const parsed = parse(query);
  if (parsed.currency === 'USD' && opts.usdRate) {
    if (parsed.priceMax) parsed.priceMax = Math.round(parsed.priceMax / opts.usdRate);
    if (parsed.priceMin) parsed.priceMin = Math.round(parsed.priceMin / opts.usdRate);
  }
  // the colour names the owner typed for each colourway (six languages) are searchable too ("framboise", "ocre")
  const names = new Map(products.map(p => [p.id, norm([...Object.values(p.name), p.motif, p.id, p.collection || '', ...p.variants.flatMap(v => [v.sku, ...Object.values(v.colourName || {})])].join(' '))]));
  const run = (q: Parsed) => products.map(p => score(p, q, names.get(p.id)!)).filter((m): m is Match => !!m).sort((a, b) => b.score - a.score);
  let matches = run(parsed);
  const relaxed: string[] = [];
  const q = { ...parsed, concepts: [...parsed.concepts], words: [...parsed.words] };
  const order: (() => string | null)[] = [
    () => { const i = q.concepts.findIndex(c => c.kind === 'season'); return i < 0 ? null : q.concepts.splice(i, 1)[0].id; },
    () => { const i = q.concepts.findIndex(c => c.kind === 'prop'); return i < 0 ? null : q.concepts.splice(i, 1)[0].id; },
    () => (q.words.length ? q.words.splice(0, 1)[0] : null),
    () => { const i = q.concepts.findIndex(c => c.kind === 'pattern'); return i < 0 ? null : q.concepts.splice(i, 1)[0].id; },
    () => { const i = q.concepts.findIndex(c => c.kind === 'colour'); return i < 0 ? null : q.concepts.splice(i, 1)[0].id; },
    () => { if (q.priceMax === undefined) return null; q.priceMax = undefined; return 'price'; },
    // last, a material the shop does not have (« viscose », « satin »): its fabrics are shown, and the page says so
    () => { const i = q.concepts.findIndex(c => c.kind === 'material'); return i < 0 ? null : q.concepts.splice(i, 1)[0].id; },
  ];
  for (const step of order) {
    if (matches.length) break;
    let r: string | null;
    while (!matches.length && (r = step()) !== null) { relaxed.push(r); matches = run(q); }
  }
  return { matches, parsed, relaxed };
}
/** Autocomplete: products by name start, then matching concepts. */
export function suggest(products: ProductPublic[], query: string, lang: Lang, limit = 6) {
  const q = norm(query);
  if (q.length < 2) return { products: [], concepts: [] };
  const prods = products.filter(p => norm(p.name[lang] || p.name.fr || '').split(' ').some(w => w.startsWith(q)) || norm(p.name[lang] || '').includes(q)).slice(0, limit);
  const concepts: { id: string; kind: Kind }[] = [];
  // only words that find a fabric (fix round 1: « Viscose » was offered, then the page was empty)
  const finds = (c: Concept) => products.some(p => !!score(p, { concepts: [{ id: c.id, kind: c.kind, langs: [], term: c.id }], words: [], currency: 'EUR', langScores: {}, script: 'latin' }, ''));
  for (const c of CONCEPTS) for (const t of c.terms[lang] || []) if (norm(t).startsWith(q) && !concepts.some(x => x.id === c.id) && finds(c)) concepts.push({ id: c.id, kind: c.kind });
  return { products: prods.length ? prods : search(products, query).matches.slice(0, limit).map(m => m.product), concepts: concepts.slice(0, 4) };
}
