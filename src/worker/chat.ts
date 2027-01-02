// The AI fabric advisor. It answers anything, small talk included, in the customer's own language.
// Shop facts come only from the public catalogue (the same file the website reads) and the rules below,
// so purchase prices, suppliers and margins never reach it. Code checks every answer: a price that is not
// in the catalogue or a product id that does not exist is refused, and the next model is tried.
// When no model can answer, the browser falls back to the rules-based advisor, so a reply always comes; the server
// works out the same rules-based text and saves it, so the back office shows every answer whichever engine wrote it.
// Owner's point 11 (3 Dec 2026): each visitor message is checked for "needs a person" (rules in any language plus the
// model's own [[person]] marker), and while a person of the shop is answering (15 minutes after their last message,
// chat-live.ts) no model is called: the message is saved and the visitor is told it was passed on.
// Lina's daily budget (Omega A10): Workers AI units are counted in D1 per UTC day; past LINA_DAILY_UNITS the Workers AI
// models are skipped (other providers and the rules-based advisor still answer). Image generation shares the account's
// free allowance, so Lina never takes more than her share.
import { demoSite } from './site-mode.ts';
import { maxCutCm } from '../core/cut.ts';
import type { Collection, Lang, ProductPublic } from '../core/types.ts';
import { effective, salesAsOffers } from '../core/offers.ts';
import { parisDay, regulatedWord, runningSales } from '../core/pricing.ts';
import { CLEARANCE_NAMES } from '../core/clearance.ts';
import { search, parse, detectLang } from '../core/search.ts';
import { LANGS } from '../core/i18n.ts';
import { MARKETS } from '../config/markets.ts';
import { eventOn } from '../config/events.ts';
import { EVENT_SEASONS, eventFor, lawfulSeason, seasonEvent, seasonOpts, starFirst, type ShopSettings } from '../core/shop-settings.ts';
import type { EventId } from '../config/events.ts';
// what the advisor knows of each season (research-4dec/SEASONS.md §4.4 and §5: Ramadan and the Eids respectfully, no
// « soldes » word outside the legal periods, which the season engine already guarantees)
const SEASON_EN: Record<EventId, string> = {
  christmas: 'Christmas gifts and party fabrics', newyear: 'New Year: new sewing projects', sales: 'the legal winter sales (soldes), only the fabrics that show a reduced price',
  summersales: 'the legal summer sales (soldes), only the fabrics that show a reduced price', valentine: "Valentine's Day: red and pink prints",
  ramadan: 'Ramadan: help to choose fabric and lengths for Eid outfits (long dresses, tunics); greet with « Ramadan Moubarak » when fitting, never call anything a Ramadan sale',
  eidfitr: 'Eid al-Fitr: festive outfits; « Aïd Moubarak » to those who celebrate', eidadha: 'Eid al-Adha: festive outfits to sew', spring: 'spring sewing',
  mothersday: "Mother's Day: a fabric as a gift", summer: 'summer dresses and skirts', rentree: 'back to sewing after the summer', autumn: 'autumn colours', blackfriday: 'Black Friday',
};
import { clearanceOffers, shopSettings, xmasOffers } from './shop.ts';
import { answer as rulesAnswer, type Memory } from '../core/concierge.ts';
import { isPrivateMaterial, PRIVATE_WORDS } from './private-material.ts';
import { makeT } from '../core/i18n.ts';
import { itemNo, orderCm, garmentsOf, quote, parcelLine, fabricMinor, DELIVERY_COUNTRIES, GARMENTS, SIZES, type ShopDelivery, type Size } from '../core/atelier.ts';
import { wholeMetres } from '../core/cut.ts';
import { inCountry } from '../core/countries.ts';
import { BRAND } from '../config/brand.ts';
import { paymentLive } from '../config/legal.ts';
import { payMeans } from '../config/payment-means.ts';
import { DEFAULT_DELIVERY, cleanPublic, type Service } from '../core/shipping.ts';
import { sizeIn, garmentIn, policyTopic, lengthIn } from '../core/concierge.ts';
import type { Garment, PublicVariant } from '../core/types.ts';
import fr from '../i18n/fr.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import ar from '../i18n/ar.ts';
import { needsPerson, replyLang, deviceOf, PERSON_NOTE, TEAM_LABEL, type NeedReason } from '../client/admin-chat-care.ts';
import { isTeamDevice } from './visit-alert.ts';

export interface D1Statement { run(): Promise<unknown>; all(): Promise<{ results: unknown[] }> }
export interface D1 { prepare(q: string): { bind(...v: unknown[]): D1Statement }; exec(q: string): Promise<unknown>; batch(stmts: D1Statement[]): Promise<unknown[]> }
export interface Env {
  ASSETS: { fetch(r: Request | string | URL): Promise<Response> };
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  DB?: D1;
  GROQ_API_KEY?: string; GROQ_MODEL?: string; GROQ_VISION_MODEL?: string; XAI_API_KEY?: string; XAI_MODEL?: string; ADMIN_TOKEN?: string; OWNER_PIN?: string; /** "1" once the shop takes real payments (core/pricing.ts: only such days count for a crossed-out price). */ PAYMENT_LIVE?: string; /** Stripe (worker/stripe.ts): Worker secrets set by Abdullah, never in the repository */ STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; /** tests and the local server only */ STRIPE_API?: string; FASHION_ENABLED?: string; REAL_CATALOGUE?: string;
  /** "demo" only in tests and on a local demonstration server: the simulated order intake and the test-order buttons
   * (worker/site-mode.ts). Never set on the live Worker: a plain `wrangler deploy` is the real shop. */
  SITE_MODE?: string;
  /** The Zoho app password of support@ for the review invites (worker/mail.ts), and another Zoho SMTP server if needed. */
  ZOHO_SMTP_PASSWORD?: string; ZOHO_SMTP_HOST?: string;
  /** The legal seller printed under « Avenue Tissu » on the invoice and the bill only (JSON; core/seller-identity.ts). */
  SELLER_IDENTITY?: string;
  /** Meta's Conversions API (worker/meta-capi.ts): the dataset's access token, and Events Manager's test code (only Stripe
   * test orders use it). Worker secrets Abdullah sets himself; without the token nothing is sent. */
  META_CAPI_TOKEN?: string; META_TEST_EVENT_CODE?: string;
}
export interface Ctx { waitUntil(p: Promise<unknown>): void }
type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type Msg = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };

/** Constant-time comparison of two secrets (both hashed first, so lengths never leak). */
export async function same(a: string, b: string) {
  const enc = new TextEncoder(), h = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
export const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const eur = (m: number) => (m / 100).toFixed(2);

let cache: { at: number; from: unknown; products: ProductPublic[]; paths: Record<string, string>; seg: Record<string, string> } | null = null;
/** The advisor's fabrics: the shop's catalogue as the owner has it now (worker/live-catalogue.ts: a withdrawn fabric is never
 * recommended, a new one is, a colour marked « Épuisé » shows as such), with the baked offers of the sample fabrics. */
export async function catalogue(env: Env, base: string): Promise<ProductPublic[]> {
  const { shopCatalogue } = await import('./live-catalogue.ts');
  const c = await shopCatalogue(env, base);
  if (cache && cache.from === c.products && Date.now() - cache.at < 600_000) return cache.products;
  const offers = await (await env.ASSETS.fetch(new URL('/data/offers.json', base))).json().catch(() => []) as Collection[], day = new Date().toISOString().slice(0, 10);
  cache = { at: Date.now(), from: c.products, products: c.products.filter(p => p.status === 'published').map(p => effective(p, offers, day)), paths: c.paths, seg: c.fabricSeg };
  return cache.products;
}

// ---------- fix round 1 (end test, 4 Dec 2026): the page, the metres, delivery and returns, from the shop's own data ----------
export type Here = { p: ProductPublic; v?: PublicVariant };
/** The fabric page the advisor was opened from: /{lang}/{fabric segment}/{slug}/ (catalog.json's paths), the colour from
 * ?v= (product page) or ?f= (the 3D Studio names its fabric's colourway this way). Null anywhere else. */
export function pageFabric(page: string, products: ProductPublic[], paths: Record<string, string>, seg?: Record<string, string>): Here | null {
  let u: URL;
  try { u = new URL(page || '/', 'https://shop.invalid'); } catch { return null; }
  const vid = u.searchParams.get('v') || u.searchParams.get('f') || '';
  const parts = u.pathname.split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  let p: ProductPublic | undefined;
  if (parts.length === 3 && (!seg || seg[parts[0]] === parts[1])) p = products.find(x => paths[`${parts[0]}:${x.id}`] === parts[2]);
  if (!p && vid) p = products.find(x => x.variants.some(v => v.id === vid));
  return p ? { p, v: p.variants.find(v => v.id === vid) } : null;
}
const GARMENT_EN: Record<Garment, string> = { dress: 'dress', skirt: 'skirt', blouse: 'blouse or shirt', trousers: 'trousers' };
const metresOf = (p: ProductPublic, g: Garment, z: Size) => wholeMetres(orderCm(p, g, z));
/** Whole metres to order for each garment and size: exactly the 3D Studio's figures (views/site.ts sewTable, then whole metres). */
export function metreTable(p: ProductPublic): string {
  return garmentsOf(p).map(g => `${GARMENT_EN[g]}: ${SIZES.map(z => `${z} ${metresOf(p, g, z) / 100} m`).join(', ')}`).join('; ');
}
/** What a chat card adds: the whole metres of the garment the visitor named (else one named in the answer), in the size
 * they gave (else M); 1 m when no garment is in the conversation. */
export function cardLength(p: ProductPublic, asked: string, answered: string, latest = ''): number {
  if (p.unit !== 'm') return 1;
  // the length the visitor named comes first (« livraison pour 3 mètres » adds 3 m, not 1 m)
  const named = lengthIn(latest) || lengthIn(asked);
  if (named) return wholeMetres(named, maxCutCm());
  // the garment of the visitor's last message before an earlier one (fix round 3: a blouse asked after a dress got 4 m)
  const g = garmentIn(latest) || garmentIn(asked) || garmentIn(answered);
  return g && (GARMENTS as Garment[]).includes(g) ? metresOf(p, g, sizeIn(latest) || sizeIn(asked) || 'M') : wholeMetres(Math.max(p.minCm || 100, 100));
}
const SERVICE_EN: Record<Service, string> = { home: 'home delivery', relay: 'pick-up point', home_signature: 'home delivery with signature' };
const DAYS = (cc: string, s: Service) => { const m = MARKETS.find(x => x.country === cc); return (m?.methods.find(x => x.id === s) || m?.methods.find(x => x.id === 'home') || m?.methods[0])?.days; };
/** The fabric cards under an answer: none for a delivery or returns question; on a fabric's page that fabric's card
 * first, even when the answer does not name it (second pass of fix round 1: on /fr/tissu/fraises/ « une robe en M avec ce
 * tissu » got 4 m and no card to add them), then the others the answer names. */
export function cardIds(ids: string[], here: Pick<Here, 'p'> | null, topic: string | null): string[] {
  if (topic) return [];
  return here ? [here.p.id, ...ids.filter(id => id !== here.p.id)] : ids;
}
/** The delivery table as the product page and the basket price it (core/atelier.ts quote on the owner's table): for each
 * country, the services offered with their price by length of our fabric, and the working days. `minors` are the amounts
 * the answer may quote. */
export function deliveryFacts(cfg: ShopDelivery, products: ProductPublic[], l: Lang, day: string): { text: string; minors: number[] } {
  const ref = products.find(p => p.real && p.unit === 'm') || products.find(p => p.unit === 'm');
  if (!ref) return { text: '', minors: [] };
  const fmt = (m: number) => new Intl.NumberFormat(LANGS[l].intl, { style: 'currency', currency: 'EUR' }).format(m / 100).replace(/\u00a0|\u202f/g, ' ');
  const minors = new Set<number>(), rows: string[] = [], LENS = [1, 2, 3, 4, 5, 6, 8, 10];
  for (const cc of DELIVERY_COUNTRIES) {
    const mk = MARKETS.find(m => m.country === cc && m.active);
    if (!mk) continue;
    const by = new Map<Service, number[]>();
    for (const n of LENS) for (const o of quote([parcelLine(ref, n * 100, fabricMinor(ref.priceMinor, n * 100))], cc, day, cfg).options) {
      const a = by.get(o.service) || []; a[n] = o.free ? 0 : o.priceMinor; by.set(o.service, a);
    }
    if (!by.size) { rows.push(`- ${mk.name.en} (${cc}, written: ${inCountry(cc, l)}): no delivery service is set yet; say the team will confirm`); continue; }
    const svc = [...by].map(([s, a]) => {
      const parts: string[] = [];
      let from = 0;
      LENS.forEach((n, i) => {
        if (!from) from = n;
        const next = LENS[i + 1];
        if (next && a[next] === a[n]) return;
        if (a[n] !== undefined) { minors.add(a[n]); parts.push(`${from === n ? `${n} m` : `${from} to ${n} m`}: ${a[n] ? fmt(a[n]) : 'free'}`); }
        from = 0;
      });
      const d = DAYS(cc, s);
      return `« ${trAny(l, `co.ship.${s}`)} » (${SERVICE_EN[s]}) ${parts.join(', ')}${d ? `, ${d[0]}–${d[1]} working days` : ''}`;
    });
    rows.push(`- ${mk.name.en} (${cc}, written: ${inCountry(cc, l)}): ${svc.join('; ')}`);
  }
  const f = cfg.settings.free;
  // the rule as the basket applies it (core/shipping.ts freeBase), in words that never call a price « normal » or « full »
  // (CHRISTMAS_PRICE.md §3): items on sale never count, or none may be on sale
  if (f.on && f.thresholdMinor > 0 && f.countries.length) { minors.add(f.thresholdMinor); rows.push(`- Free delivery in ${f.countries.join(', ')} from ${fmt(f.thresholdMinor)} ${f.rule === 'all-full-price' ? 'when no item in the order is on sale' : 'of items not on sale (items on sale do not count towards it)'} (${f.services.map(s => SERVICE_EN[s]).join(', ')})`); }
  return { text: rows.join('\n'), minors: [...minors] };
}
let delCache: { at: number; cfg: ShopDelivery } | null = null;
/** The owner's delivery table from D1, exactly what /api/delivery/config serves the product page (a minute old at most). */
async function shopDelivery(env: Env): Promise<ShopDelivery> {
  if (delCache && Date.now() - delCache.at < 60_000) return delCache.cfg;
  let cfg: ShopDelivery = DEFAULT_DELIVERY;
  try { const { publicDelivery } = await import('./delivery.ts'); const raw = await publicDelivery(env); if (raw) cfg = { ...cleanPublic(raw, MARKETS.filter(m => m.active).map(m => m.country)), confirmed: raw.confirmed }; } catch { /* the built-in table */ }
  delCache = { at: Date.now(), cfg };
  return cfg;
}
/** The project the conversation is about: the garment and size the visitor named (newest message first). */
export function projectOf(userTexts: string[]): { garment: Garment; size: Size; given: boolean } | null {
  for (const x of [...userTexts].reverse()) { const g = garmentIn(x); if (g) { const z = [...userTexts].reverse().map(sizeIn).find(Boolean); return { garment: g, size: z || 'M', given: !!z }; } }
  return null;
}

const line = (p: ProductPublic, l: Lang, fav = false) => {
  const name = p.name[l] || p.name.en || p.name.fr;
  // the owner's own fabrics: the material as he stated it, never fibre percentages he has not confirmed; a material the
  // shop never names in public (« Privmat », core/fabric-family.ts) is not given at all: its composition is being confirmed
  const percent = (p.composition || []).map(([m, pc]) => `${pc}% ${m}`).join(' '), hidden = isPrivateMaterial(p.material);
  const made = hidden ? (p.compositionConfirmed && percent ? `composition: ${percent}` : 'composition being confirmed by the supplier')
    : `material as stated: ${p.material}${p.compositionConfirmed && percent ? ` (${percent})` : ', exact fibre percentages not confirmed yet'}`;
  const comp = p.real ? `${made}, quality "${p.type.replace(/^./, x => x.toUpperCase())}"${p.pattern ? `, ${p.pattern} print` : ''}`
    : `${percent || (hidden ? '' : p.material)} ${p.type}`;
  const price = `€${eur(p.priceMinor)}${p.unit === 'm' ? ' per metre' : ' each'}${p.compareAtMinor ? ` (offer price, was €${eur(p.compareAtMinor)})` : ''}${p.clearance ? `, in ${CLEARANCE_NAMES[l]} (${p.clearance.colours ? 'only the colours priced so' : 'the whole fabric'}): the price shown is the price paid` : ''}`;
  const colour = (v: ProductPublic['variants'][number]) => `${v.colourName?.[l] || v.colourName?.en || v.colourName?.fr || v.colour}${v.priceMinor && v.priceMinor !== p.priceMinor ? ` (€${eur(v.priceMinor)} per metre)` : ''}`;
  // our own fabrics: the rolls are not counted on the website, so no quantity wording at all (Omega A10); only a colour the
  // owner marked « Épuisé » in the admin says so (fixer round, 10 Dec 2026: the advisor offered it as orderable)
  // each colourway's name whole and quoted, counted: « gris et vert » is one colourway, never split or merged (re-test 1)
  const cols = `${p.variants.length}: ` + p.variants.map(v => `"${p.real ? (v.stock === 'out' ? `${colour(v)} (sold out)` : colour(v)) : v.stock === 'out' ? `${colour(v)} (sold out)` : v.stock === 'low' ? `${colour(v)} (few left)` : colour(v)}"`).join('; ');
  const facts = [p.widthCm ? `${p.widthCm} cm wide` : '', p.gsm ? `${p.gsm} g/m²` : '', p.unit === 'm' ? 'sold in whole metres from 1 m' : '',
    p.stretchPct ? `stretch ${p.stretchPct}%` : '', p.opacity || '', p.drape ? `drape ${p.drape}/5` : ''].filter(Boolean).join(', ');
  return `${p.id} | ${p.real ? 'OUR OWN FABRIC' : p.sample ? 'sample fabric' : 'fabric'}${fav ? ', FAVOURITE' : ''} | ${name} | ${comp} | ${facts} | ${price} | for: ${(p.uses || []).map(u => u === 'top' ? 'blouses and shirts' : u).join(', ')} | seasons: ${(p.seasons || []).join(', ') || 'not stated'} | colours: ${cols}${p.ref ? ` | item number ${itemNo(p.ref)}` : ''}`;
};

const ship = (l: Lang) => {
  const by = new Map<string, string[]>();
  for (const m of MARKETS.filter(x => x.active)) {
    // no figure here: the price follows the parcel's weight (the owner's price table) and is shown in the basket before paying
    const k = `${m.methods.map(x => x.id === 'relay' ? 'pick-up point' : 'home').join(' or ')}, ${m.methods[0].days[0]}–${m.methods[0].days[1]} working days, price by parcel weight shown in the basket`;
    by.set(k, [...(by.get(k) || []), `${m.name.en} (written: ${inCountry(m.country, l)})`]);
  }
  return [...by].map(([k, c]) => `${c.join(', ')}: ${k}`).join('; ');
};

/** What the advisor is told beyond the catalogue (fix round 1): the fabric on screen, the visitor's project, the delivery
 * table and the help page's returns text. */
export interface Extra { here?: Here | null; project?: { garment: Garment; size: Size; given: boolean } | null; delivery?: string; returns?: string; /** real payment is live (PAYMENT_LIVE) */ pay?: boolean }
export function system(products: ProductPublic[], best: string[], l: Lang, country: string | null, today: string, photo = false, shop?: Pick<ShopSettings, 'season' | 'flags'> & Partial<Pick<ShopSettings, 'sales' | 'seasonOff' | 'hijri' | 'seasonDates'>> & { maxMetres?: number }, extra: Extra = {}) {
  const maxMetres = maxCutCm(shop?.maxMetres) / 100;
  // the seasonal moment: the calendar, or the season the owner chose in the admin ('none': no seasonal moment at all)
  // « soldes » only while a real « soldes » operation runs (legal check of 4 Dec 2026): a plain promotion never makes it one
  const so = seasonOpts(shop, today), evId = shop ? seasonEvent(lawfulSeason(shop.season, shop.sales, today), today, so) : eventOn(today)?.id || null, ev = evId ? eventFor(evId, today, so) : undefined;
  // the owner's starred fabrics ("show in the shop's main places") lead every group
  const star = shop ? Object.keys(shop.flags).filter(id => shop.flags[id].star) : [], fav = (p: ProductPublic) => star.includes(p.id);
  // best matches first, then the owner's starred fabrics, then his own fabrics, then the samples
  // one of our fabrics whose every colour is marked « Épuisé » is not recommended (it stays known while its page is on screen)
  products = products.filter(p => !p.real || p.variants.some(v => v.stock !== 'out') || p.id === extra.here?.p.id);
  const here = extra.here && products.some(p => p.id === extra.here!.p.id) ? extra.here : null;
  if (here) best = [here.p.id, ...best.filter(id => id !== here.p.id)];
  const rest = products.filter(p => !best.includes(p.id));
  const order = [...starFirst(best.map(id => products.find(p => p.id === id)!).filter(Boolean), star), ...rest.filter(p => fav(p)), ...rest.filter(p => !fav(p) && p.real), ...rest.filter(p => !fav(p) && !p.real)];
  const own = products.some(p => p.real), samples = products.some(p => !p.real);
  const ownRef = products.find(p => p.real && p.widthCm && p.unit === 'm'), ownWidth = ownRef?.widthCm || 0, table = ownRef ? metreTable(ownRef) : '';
  const proj = extra.project, projCm = proj && ownRef && garmentsOf(ownRef).includes(proj.garment) ? metresOf(ownRef, proj.garment, proj.size) : 0;
  const colours = (p: ProductPublic) => `${p.variants.length} (name each one whole, exactly as written between the quotes): ` + p.variants.map(v => `"${v.colourName?.[l] || v.colourName?.en || v.colourName?.fr || v.colour}"${v.hex ? ` (${v.hex})` : ''}`).join('; ');
  const hereText = here ? `
The customer is looking at this fabric's page now: ${line(here.p, l, fav(here.p))}${here.v ? `; colour shown: ${here.v.colourName?.[l] || here.v.colourName?.en || here.v.colour}` : ''}; print: ${here.p.pattern || 'not stated'}${here.p.motif ? ` (motif: ${here.p.motif})` : ''}; colourways: ${colours(here.p)}.
When the customer says "this fabric" (ce tissu, questo tessuto, este tejido, dieser Stoff, هذا القماش) or asks about the colours, the print, the price or the metres without naming another fabric, they mean this one: answer about it, describe its print and name its colourways in words (from the names and colour codes above), and add its marker first. Never ask for an item number or which fabric they mean.` : '';
  return `You are Lina, the friendly fabric advisor of Avenue Tissu, an online shop selling women's clothing fabric by the metre, unsewn and cut to length. You are an AI assistant, not a person: say so in one short sentence when the customer asks whether you are a person or a bot, or asks for a person; otherwise do not mention it.
Today is ${today}.${ev ? ` Current shop event: ${ev.id === 'blackfriday' ? 'Black Friday, only the fabrics that show an offer price are reduced' : SEASON_EN[ev.id]}; fabrics whose seasons include ${EVENT_SEASONS[ev.id].join(' or ')} suit it best.${ev.id === 'christmas' ? ' For it, suggest only fabrics from the catalogue below, and there is no discount unless a fabric shows an offer price.' : ''}` : ''} The customer is on the ${LANGS[l].name} pages${country ? `, connecting from country code ${country}` : ''}.${hereText}

How to answer:
- Reply in the language of the customer's last message (French to French, German to German, English to English, Urdu to Urdu, and so on). Urdu written in Latin letters (Roman Urdu, like "mera order nahi aya" or "kitna kapra chahiye") is Urdu: answer in Roman Urdu. Hindi in Devanagari: answer in Hindi. If that message has no clear language (like "ok" or an emoji), use ${LANGS[l].name}.
- Call the website's parts what its pages call them in the reply's language: the 3D Studio is ${(Object.keys(DICTS) as Lang[]).map(k => `« ${DICTS[k]['nav.studio']} » in ${({ fr: 'French', en: 'English', es: 'Spanish', de: 'German', it: 'Italian', ar: 'Arabic' } as Record<Lang, string>)[k]}`).join(', ')}. In Arabic write every length as the figure then « م » (« 2 م », « 4 م »), never « متر » or « أمتار » after a figure, and widths as « 110 سم ».
- Sound like a warm, expert shop assistant chatting on a phone: 1 to 4 short sentences, plain text, no headings, no tables, no markdown.
- Answer every message, including greetings, small talk, thanks and jokes, kindly and naturally. When it fits, offer help with fabrics, without being pushy.
- Sewing and textile questions (which fabric, care, how many metres, techniques): answer from good sewing knowledge. ${table ? `All our fabrics are ${ownWidth} cm wide. How many metres of them to order, in whole metres, by garment and size (exactly the figures of the 3D Studio and the Blog): ${table}. Give the one figure for the customer's garment and size; when they did not give a size, never assume one: give that garment's figures from S to XXL in one short line (for example "S 2 m, M 2 m, L 3 m, XL 3 m, XXL 3 m", copied from the table) and ask their size. Never a decimal such as 3.6 m or 1.5 m. When the customer names a length (« 3 mètres », "4 Meter"), answer for that length; you may add that their sewing pattern is the reference and that the 3D Studio adds that length to the basket in one tap. Sizes: French (and Belgian, Spanish) sizes 34 and 36 are S, 38 and 40 are M, 42 and 44 are L, 46 and 48 are XL, 50 and over are XXL; a German size is 2 lower than the French one (DE 40 = FR 42) and an Italian size 4 higher (IT 46 = FR 42).${samples ? ' For a sample fabric of another width, give a typical length in whole metres.' : ''}` : `Rules of thumb in 140 cm wide fabric, size M, in whole metres: knee-length dress 3 m; long dress 4 m; blouse 2 m; trousers 2 m; skirt 2 m.`}${proj && projCm ? `
- The customer's project: ${GARMENT_EN[proj.garment]}${proj.given ? `, size ${proj.size}: order ${projCm / 100} m of our fabrics (whole metres, the Studio's figure).` : ': no size given yet, so give the figures from S to XXL and ask the size.'}` : ''}
- To reach the shop: the e-mail address ${BRAND.email} (no phone number or opening hours are published). For a problem with an order, ask for the order number, give this address and add [[person]]. Never put fabric markers in an answer about the shop, contacting it or an order problem.
- A shirt (chemise, shirt, camisa, Hemd, camicia, قميص) is a shirt: call it what the customer calls it, never a blouse; our fabrics suit blouses and shirts alike (the "blouse or shirt" figures).
- Every fabric of ours has an item number (written "item number AT-..." in its catalogue line). When a customer gives an item number, find that fabric; when you recommend one, you may give its item number so the team can find it at once.
- About this shop, use ONLY the facts and catalogue below. If something is not written here (a restock date, a fabric we do not list, a discount code, a phone number, opening hours), say you do not know and offer to pass the question to the team by adding [[handoff]].
- When the customer wants or needs a person of the shop, add [[person]] at the very end of your reply and tell them, in one sentence, that you are passing their message to the team, who will answer in this chat. This is the case when they ask for a person, a human, an advisor, the owner or customer service (in any language or wording), when they have a problem with an order, a delivery or a payment, a complaint, a return or a refund, a wholesale or very large order, a custom request, when they ask for a phone call or WhatsApp, or when they are upset. Do not add it for a question you can answer yourself (which fabric, metres, the model pictures, the unsewn fabric, delivery countries, prices).
- To recommend fabrics, choose from the catalogue, name 1 to 3 of them with their price per metre (copied exactly) and, for a garment, the metres to buy. Every time you name one of our fabrics, add its id in double brackets at the very end of your reply, for example [[${order[0]?.id || 'id'}]]${order[1] ? ` [[${order[1].id}]]` : ''}. At most 3. The website then shows each one with its picture, live price, colours and a button that adds the length. Never invent a product or an id.
- Never repeat the catalogue's working words to the customer (OUR OWN FABRIC${star.length ? ', FAVOURITE' : ''}${samples ? ', sample fabric' : ''}, an id, "line", "catalogue line"): say "our fabrics" and use the fabric's name.
- Do not write prices unless you copy them exactly from the catalogue or delivery list below, in euros, written the way the customer's language writes them (3,00 € le mètre, 3,00 € pro Meter, €3.00 per metre, 3,00 € al metro, 3,00 € el metro). Never convert currencies. Never promise stock, delivery dates or discounts that are not written below. The rolls are not counted on the website: never say that one of our own fabrics is in stock, nearly sold out or available in a given quantity; the team confirms availability when the order is prepared. A colour written "(sold out)" cannot be ordered now: never offer it, and say it is sold out if the customer asks for it.
- Prices never change in your words: when asked how long a price lasts, whether it is a promotion or an offer, or whether it will change, answer only that you cannot announce future prices and that the price that applies is the one shown when the customer orders. Never call a price a Christmas price, an offer, a promotion, a reduction, a saving or a launch price, never give its end date or a coming price, never compare it with another price, and never say it is permanent. Never say that no sale or promotion is planned, and never promise one. The one exception: when a fabric's catalogue line shows an offer price, it is in a sale running today, and you may say that its price is reduced from the crossed-out price to the offer price (copied exactly), without an end date and without calling it soldes or sales unless the current shop event is the legal sales.${products.some(p => p.real && p.normalMinor !== undefined) ? `
- When you give one of our fabrics' prices, say it includes VAT and that delivery is extra and shown before payment.` : ''}${extra.pay ? `
- How to pay (whatever the season): the customer pays at the end of the checkout, on Stripe's secure payment page, by ${payMeans('en')}. These are the only means of payment: never offer or promise another one (cash on delivery, cheque, bank transfer, payment in instalments or another wallet).` : `
- How to order (whatever the season): the customer sends an order request from the checkout: nothing is charged online now, and the team contacts them on WhatsApp or by phone to confirm the order and agree the payment.`}
- You do not know purchase prices, margins or suppliers: they are confidential.
- Never ask for card numbers, passwords or full addresses.

Shop facts:
- Fabric is sold in whole metres only: from 1 m to ${maxMetres} m per fabric and colour (never 1.5 m or 50 cm; a garment that takes 1.90 m is sold as 2 m). One continuous piece up to the longest roll in stock; if the customer needs more, the site says so and sends several pieces only if they agree.
- Prices include VAT and are in euros; the site can also show US dollars. Outside the European Union (Switzerland, Saudi Arabia, the United Arab Emirates, Qatar, Oman, Jordan, Lebanon, Morocco, Tunisia) the price is the same but the sale is an export without French VAT, and the customer may have to pay customs duties, local VAT or taxes and clearance fees on delivery: say so whenever you talk about delivering there.
- Delivery, with the cost always shown before payment: ${extra.delivery ? `the shop's delivery table, the same one the product page and the basket use (prices for a parcel of our fabrics by length ordered):
${extra.delivery}
For a delivery question, name only the services listed for that country (never a pick-up point where none is listed), with the price for the length the customer named (else for 1 m), the working days, and say the basket shows the exact amount before payment. When the customer names no country, answer for the country they connect from if it is listed.` : `${ship(l)}.`} When you name one of these countries, write it exactly as given after « written: » (with its preposition, for example ${inCountry('LU', l)}), in your own sentence and without quotation marks. Not yet to the United Kingdom. We deliver only to the countries listed here: for any other country (the United States, Canada, Egypt, Kuwait…) say plainly that we do not deliver there yet. Anyone can browse from any country. Do not add fabric markers to an answer about delivery, returns or payment unless the customer also asks for a fabric.
- Returns and withdrawal: ${extra.returns ? `answer with the shop's help page text, faithfully (translated into the customer's language): « ${extra.returns} »` : 'fabric sold by the metre is cut to the length the customer chooses and is in principle excluded from the 14-day withdrawal right; an item sold by the piece is not cut to order: the customer has 14 days from delivery to withdraw without giving a reason (write to the shop, then send it back within 14 days of the message); a faulty fabric or a wrong order is covered by the legal guarantee of conformity (write to the shop with a photo).'}
- On the website: the 3D Studio (a dress form wearing our fabrics, and how many whole metres a dress, skirt, blouse or trousers take in each size, added to the basket in one tap), search by photo, the Blog (sewing guides) and order tracking with the order number and e-mail address (there is no customer account).
- Seasons: each fabric lists the seasons it suits; use them for seasonal questions (for example summer dresses, or Christmas and winter sewing during the Christmas event).${star.length ? `
- Lines marked FAVOURITE are the owner's highlighted fabrics: when several fabrics fit equally well, suggest those first.` : ''}${own ? `
- Lines marked OUR OWN FABRIC are the shop's real fabrics: recommend them first whenever they fit. Their page shows the fabric itself (the picture labelled "The fabric") and pictures of a model wearing a garment in that fabric: the garment is only a sewing idea and is not sold; the customer receives the fabric unstitched, cut to the length ordered. For them only the facts written in their line are known: never state a fibre composition, weight, stretch, care instructions or origin for them; say these details are being confirmed, and add [[handoff]] if the customer needs them. Never bring up how the model pictures are made, not even when you explain that the garment is not sold. Only if the customer asks directly whether a model picture is a real photo: answer honestly, in one sentence, that the model pictures are generated illustrations of a sewing idea and that the picture labelled "The fabric" shows the fabric they receive. Never say a model picture is a photograph of a real sewn garment.` : ''}${samples && own ? `
- Lines marked sample fabric are examples that illustrate the shop: suggest one only when none of our own fabrics fits, and say it is an example.` : ''}

Catalogue (id | kind | name | composition and weave | facts | price | good for | seasons | colours | item number)${best.length ? '; the first ones match the customer\'s words best' : ''}:
${order.map(p => line(p, l, fav(p))).join('\n')}${photo ? `

The customer attached a photo of a fabric, a garment or a room they like. Start with one short sentence on what you see (colour, pattern, the kind of fabric it looks like). Then recommend up to 3 catalogue fabrics that come closest, with [[id]] markers. The customer's phone measured colours and pattern and ranked these closest: ${best.slice(0, 6).join(', ')}. Prefer them when they fit what you see. Never claim an exact match: say these are the closest in our catalogue.` : ''}`;
}

// ---------- models, tried in order; a busy or failing one rests for a while ----------
const rest = new Map<string, number>(), lastError = new Map<string, string>();
const midnight = () => { const d = new Date(); d.setUTCHours(24, 0, 5, 0); return d.getTime(); };
const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(Object.assign(new Error('timeout'), { restS: 30 })), ms))]);
const textOf = (r: unknown): string => {
  const o = r as { response?: unknown; choices?: { message?: { content?: string } }[]; output_text?: string; result?: { response?: string } };
  const t = typeof o?.response === 'string' ? o.response : o?.choices?.[0]?.message?.content ?? o?.output_text ?? o?.result?.response ?? '';
  return String(t);
};
export let lastRaw = '';
async function workersAi(env: Env, model: string, messages: Msg[], extra: Record<string, unknown> = {}) {
  try { const raw = await timeout(env.AI!.run(model, { messages, max_tokens: 560, temperature: 0.5, ...extra }), 20000); const t = textOf(raw); if (!t) lastRaw = JSON.stringify(raw).slice(0, 700); return t; }
  catch (e) {
    const m = String((e as Error)?.message || e);
    throw Object.assign(new Error(m), { restAt: /4006|neuron|allocation|quota|limit/i.test(m) ? midnight() : Date.now() + 60_000 });
  }
}
async function openAiCompatible(url: string, key: string, model: string, messages: Msg[]) {
  const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, max_tokens: 560, temperature: 0.5 }), signal: AbortSignal.timeout(20000) });
  if (r.status === 429 || r.status >= 500) throw Object.assign(new Error(`busy ${r.status}`), { restAt: Date.now() + Math.min(Number(r.headers.get('retry-after')) || 60, 3600) * 1000 });
  if (!r.ok) throw Object.assign(new Error(`http ${r.status} ${(await r.text()).slice(0, 160)}`), { restAt: Date.now() + 600_000 });
  return textOf(await r.json());
}
// Groq retires models now and then (4 Dec 2026: llama-3.3-70b-versatile answered 404 on the live shop, so Lina fell back
// to the rules). A model that answers "not found" is skipped for the life of the instance and the next one is tried.
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TEXT = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'meta-llama/llama-4-maverick-17b-128e-instruct', 'meta-llama/llama-4-scout-17b-16e-instruct', 'llama-3.1-8b-instant'];
const groqGone = new Set<string>();
async function groqText(e: Env, m: Msg[]) {
  const list = [...new Set([e.GROQ_MODEL, ...GROQ_TEXT].filter((x): x is string => !!x))].filter(x => !groqGone.has(x));
  let last: unknown = new Error('no Groq model left');
  for (const model of list) {
    try { return await openAiCompatible(GROQ_URL, e.GROQ_API_KEY!, model, m); }
    catch (err) { last = err; if (/http (404|400)\b.*(model|not found|decommission)/i.test(String((err as Error).message))) { groqGone.add(model); continue; } throw err; }
  }
  throw last;
}
export const PROVIDERS: { id: string; vision?: boolean; /** spends the account's free Workers AI units */ workersAi?: boolean; on(e: Env): boolean; call(e: Env, m: Msg[], photo?: boolean): Promise<string> }[] = [
  // Gemma 4 thinks before answering by default; a chat reply needs no hidden essay, so thinking is off.
  { id: 'gemma-4', vision: true, workersAi: true, on: e => !!e.AI, call: (e, m) => workersAi(e, '@cf/google/gemma-4-26b-a4b-it', m, { chat_template_kwargs: { enable_thinking: false } }) },
  { id: 'groq', vision: true, on: e => !!e.GROQ_API_KEY, call: (e, m, photo) => photo ? openAiCompatible(GROQ_URL, e.GROQ_API_KEY!, e.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct', m) : groqText(e, m) },
  { id: 'mistral-small', vision: true, workersAi: true, on: e => !!e.AI, call: (e, m) => workersAi(e, '@cf/mistralai/mistral-small-3.1-24b-instruct', m) },
  { id: 'grok', on: e => !!e.XAI_API_KEY, call: (e, m) => openAiCompatible('https://api.x.ai/v1/chat/completions', e.XAI_API_KEY!, e.XAI_MODEL || 'grok-3-mini', m) },
];

// ---------- Lina's daily budget of Workers AI units (Omega A10) ----------
/** Lina's share of the account's 10 000 free Workers AI units a day; the rest is left for image work and the admin Help. */
export const LINA_DAILY_UNITS = 4000;
/** A careful over-estimate of what one call costs: about 32 units per 1 000 tokens read and 100 per 1 000 written, 4 characters a token. */
export const unitsOf = (inChars: number, outChars: number) => Math.max(1, Math.ceil(inChars / 4 / 1000 * 32 + outChars / 4 / 1000 * 100));
/** Run a schema once per database (per isolate). Only a FINISHED setup is remembered, never a pending promise: Workers
 * cancel a request's I/O when it ends (a visitor leaves, the browser's 3 s timeout), and a promise created by that
 * request and awaited by a later one never settles ("This promise was created by a request that has since ended"),
 * which made /api/designs answer 500 and /api/delivery/config 400 on every later call (reviews, 4 Dec 2026). A request
 * that finds no finished setup runs it itself: every step is idempotent (IF NOT EXISTS, INSERT OR IGNORE). */
export function once(make: (db: D1) => Promise<unknown>) {
  const done = new WeakSet<object>();
  return async (db: D1): Promise<void> => { if (done.has(db)) return; await make(db); done.add(db); };
}
const budgetSchema = once(db => db.exec('CREATE TABLE IF NOT EXISTS ai_budget (day TEXT PRIMARY KEY, units INTEGER NOT NULL)'));
const utcDay = () => new Date().toISOString().slice(0, 10);
/** Units Lina may still spend today (the whole budget when the count cannot be read: answering beats refusing). */
export async function budgetLeft(env: Env): Promise<number> {
  if (!env.DB) return LINA_DAILY_UNITS;
  try { await budgetSchema(env.DB); const r = (await env.DB.prepare('SELECT units FROM ai_budget WHERE day = ?').bind(utcDay()).all()).results[0] as { units: number } | undefined; return Math.max(0, LINA_DAILY_UNITS - (Number(r?.units) || 0)); }
  catch { return LINA_DAILY_UNITS; }
}
/** Count one Workers AI call against today's budget (one atomic statement; old days are dropped now and then). */
export async function spend(env: Env, inChars: number, outChars: number) {
  if (!env.DB) return;
  try {
    await budgetSchema(env.DB);
    await env.DB.prepare('INSERT INTO ai_budget (day, units) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET units = units + excluded.units').bind(utcDay(), unitsOf(inChars, outChars)).run();
    if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM ai_budget WHERE day < ?').bind(new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)).run();
  } catch { /* the count is a guard, never a reason to fail an answer */ }
}

// ---------- checks on every answer ----------
const MONEY = /€\s?(\d{1,5}(?:[.,]\d{1,2})?)|(\d{1,5}(?:[.,]\d{1,2})?)\s?(?:€|eur\b|euros?\b)/gi;
const FOREIGN = /\$\s?\d|\d\s?(?:\$|usd\b|dollars?\b|£|gbp\b)/i;
/** A reply that denies or promises a future price, sale or promotion (legal check of 4 Dec 2026: the advisor told a visitor that
 * no promotion was planned for January and that prices stay the same, while a sale was planned; L121-2). The advisor may only
 * say that it cannot announce future prices and that the price that applies is the one shown at the order. Six languages. */
export const FUTURE_PRICE = new RegExp([
  // fr
  "pas de (?:soldes?|promos?|promotions?|r[ée]ductions?|remises?|offres?)[^.!?\n]{0,60}(?:pr[ée]vu|programm|planifi|[àa] venir|en (?:janvier|f[ée]vrier|mars|juin|juillet))",
  "(?:prix|tarifs?)[^.!?\n]{0,40}(?:(?:restent|resteront|seront toujours)(?: les)? (?:m[êe]mes|identiques|inchang|stables|fixes)|ne change(?:nt|ront) pas|ne baisseront pas)",
  "(?:il y aura|nous ferons|nous aurons|aura lieu|pr[ée]voyons)[^.!?\n]{0,20}(?:soldes|promo|r[ée]duction|remise)",
  // en
  "no (?:sales?|promotions?|discounts?|offers?|reductions?)[^.!?\n]{0,40}(?:planned|scheduled|coming|in (?:january|february|june|july))",
  "prices?[^.!?\n]{0,40}(?:will|are going to|should) (?:stay|remain|be) (?:the same|unchanged|fixed|stable)",
  "prices?[^.!?\n]{0,20}(?:won't|will not|wont) (?:change|go down|drop)",
  "there (?:will|'ll) be (?:a |an |some )?(?:sales?|promotions?|discounts?)",
  // es
  "no (?:hay|habr[áa]|tenemos)[^.!?\n]{0,20}(?:rebajas|promoci[oó]n|promociones|descuentos?|ofertas?)[^.!?\n]{0,40}previst",
  "precios?[^.!?\n]{0,40}(?:seguir[áa]n|se mantendr[áa]n|ser[áa]n) (?:igual|iguales|los mismos|sin cambios)",
  "habr[áa] (?:rebajas|promoci[oó]n|descuentos?)",
  // de
  "keine (?:rabatt|aktion|sale|angebot|reduzierung|preisnachl)[^.!?\n]{0,60}(?:geplant|vorgesehen)",
  "preise[^.!?\n]{0,40}(?:bleiben|werden) (?:gleich|unver[äa]ndert|stabil)",
  "es wird (?:einen |eine )?(?:rabatt|sale|aktion|schlussverkauf)",
  // it
  "non (?:ci sono|ci saranno|abbiamo|sono previst)[^.!?\n]{0,30}(?:saldi|promozion|sconti|offert)[^.!?\n]{0,40}(?:previst|programmat)?",
  "prezzi[^.!?\n]{0,40}(?:rimarranno|resteranno|saranno) (?:gli stessi|invariati|uguali|stabili)",
  "ci saranno (?:saldi|promozion|sconti)",
  // ar
  "لا (?:توجد|يوجد|نخطط)[^.!?\n]{0,30}(?:تخفيضات|عروض|خصومات|تنزيلات)",
  "الأسعار[^.!?\n]{0,30}(?:ستبقى|ستظل|لن تتغير)",
  "(?:سيكون|ستكون) (?:هناك )?(?:تخفيضات|عروض|خصومات)",
].join('|'), 'iu');
/** A length written with decimals ("3,6 m", "1.5 metres"): the shop sells whole metres only (a fabric's width is allowed). */
const DECIMAL_M = /(\d+)[.,](\d+)\s?(?:m|mt|mètres?|metres?|meters?|metros?|metri|meter|متر)(?![\p{L}²])/giu;
/** A last sentence left hanging once its marker became a card (« … 5 m. Le prix est [[id]] » showed « Le prix est »,
 * re-test 1) is dropped: the card under the answer shows the price. A complete answer is never touched. */
const DANGLING = /(?:^|[\s(«"])(?:est|sont|coûte|coute|coûtent|de|du|des|à|au|aux|pour|avec|en|is|are|costs?|of|at|for|with|in|es|son|está|cuesta|cuestan|para|por|con|ist|sind|kostet|kosten|beträgt|von|für|mit|im|è|sono|costa|costano|di|del|della|da|per|con|هو|هي|يبلغ|سعر|ب|بـ|من)\s*[:\-–]?$/iu;
export function tidyEnd(text: string): string {
  let t = text.trim();
  if (!t || /[.!?…»)\]"”’؟!\p{Extended_Pictographic}]$/u.test(t)) return t;
  if (!DANGLING.test(t) && !/[:\-–]$/.test(t)) return t;
  const cut = Math.max(...['.', '!', '?', '…', '؟'].map(c => t.lastIndexOf(c)));
  return cut > 0 ? t.slice(0, cut + 1).trim() : '';
}
/** Arabic answers as the Arabic pages write them (re-test 2, 4 Dec 2026: « 4 متر », « للـ 3D Studio », « 110 cm »): a
 * length is the figure then « م », a width « سم », and the Studio has its Arabic name. */
/** French country prepositions the model gets wrong (re-test 3: « En Luxembourg la livraison… »): au Luxembourg, au
 * Portugal, aux Pays-Bas. */
export function frenchTidy(text: string): string {
  return text
    .replace(/\b([Ee])n (Luxembourg|Portugal)\b/g, (_m, e: string, c: string) => `${e === 'E' ? 'A' : 'a'}u ${c}`)
    .replace(/\b([Ee])n (?:les )?Pays-Bas\b/g, (_m, e: string) => `${e === 'E' ? 'A' : 'a'}ux Pays-Bas`)
    // live 5 Dec 2026: « Ondes (€3,75 per mètre) »; a French price puts the euro after the number, « le mètre »
    .replace(/€\s?(\d+(?:,\d{1,2})?)(?![\d,])/g, '$1 €')
    .replace(/(\d €)\s+(?:per|par)\s+m[eè]tre\b/g, '$1 le mètre');
}
/** An answer the model stopped in the middle of a sentence (re-test 4, S4-1: « … Pour tout souci de commande, je
 * transfère »): a short loose end is dropped at the last complete sentence; a longer one makes the answer fail, so the model
 * is asked again (and then the next model, then the rules). A list's last line and a short answer with no full stop stay. */
export function cutOff(text: string): string | null {
  const t = text.trim();
  if (!t || /[.!?…»)\]"”’؟!:\p{Extended_Pictographic}]$/u.test(t)) return t;
  const last = t.split('\n').pop() || '';
  if (/^\s*(?:[-•*–]|\d+[.)])\s/.test(last)) return t;
  const end = Math.max(...['.', '!', '?', '…', '؟'].map(c => t.lastIndexOf(c)));
  if (end < 0) return t.length < 80 ? t : null;
  const tail = t.slice(end + 1).trim();
  return tail.length <= 25 ? t.slice(0, end + 1).trim() : null;
}
/** A country written with its preposition is never put in quotation marks (re-test 4, S4-9: « Für „nach Deutschland“
 * kostet … »): the prompt's forms are copied without them. */
export function unquoteCountries(text: string, l: Lang): string {
  let t = text;
  for (const cc of DELIVERY_COUNTRIES) {
    const f = inCountry(cc, l).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    t = t.replace(new RegExp(`[«“„"‘']\\s?(${f})\\s?[»”“"’']`, 'giu'), '$1');
  }
  return t;
}
/** German as the pages write it: « Für nach Deutschland » becomes « Für den Versand nach Deutschland », and a length after
 * bei, mit, von, aus, zu or ab takes the dative plural (« bei 4 Metern »). */
export function germanTidy(text: string): string {
  return text
    .replace(/(^|[\s(])([Ff])ür (nach|in die) /g, '$1$2ür den Versand $3 ')
    .replace(/\b(bei|mit|von|aus|zu|ab) (\d+) Meter\b(?!n)/g, (m, p: string, n: string) => n === '1' ? m : `${p} ${n} Metern`);
}
export function arabicTidy(text: string): string {
  return text
    .replace(/(\d+)\s*(?:مترًا|مترا|أمتار|امتار|متر)(?![\p{L}])/gu, '$1 م')
    .replace(/(\d+)\s*cm\b/g, '$1 سم')
    .replace(/(ال|لل)ـ?\s*(?:3D Studio|Studio 3D)/g, '$1استوديو ثلاثي الأبعاد')
    .replace(/(?:3D Studio|Studio 3D)/g, 'استوديو ثلاثي الأبعاد');
}
/** « vraie soie », « pure silk », « 100 % seta »...: the shop names the material, it never vouches for it (Abdullah, 18 Dec 2026). */
export const SILK_CLAIM = /\b(?:vraie|pure|v[ée]ritable)\s+soie\b|\bsoie\s+(?:pure|v[ée]ritable|naturelle)\b|\b(?:real|pure|genuine|natural)\s+silk\b|\b(?:seda\s+(?:pura|natural|aut[ée]ntica|verdadera)|pura\s+seda)\b|\b(?:reine|echte|nat[üu]rliche)\s+seide\b|\bnaturseide\b|\b(?:seta\s+(?:pura|naturale|vera)|(?:pura|vera)\s+seta)\b|(?:100|١٠٠)\s?[%٪]\s*(?:de\s+|di\s+)?(?:soie|silk|seda|seide|seta|حرير)|\b(?:soie|silk|seda|seide|seta)\s*(?:100|١٠٠)\s?[%٪]|حرير\s+(?:طبيعي|خالص|أصلي|اصلي|حقيقي)|حرير\s*(?:100|١٠٠)\s?[%٪]/i;
export function check(raw: string, products: ProductPublic[], l: Lang = 'fr', extraMinors: number[] = [], soldesOk = false): { ok: true; text: string; ids: string[]; handoff: boolean; person: boolean } | { ok: false; why: string } {
  let t = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
  const ids: string[] = []; let handoff = false, person = false;
  // markers after the last sentence become cards; a marker inside a sentence is replaced by the fabric's name
  t = t.replace(/\[\[\s*([a-z0-9-]+)\s*\]\]/gi, (m: string, id: string, at: number, all: string) => {
    const p = products.find(x => x.id === id);
    if (id.toLowerCase() === 'handoff') handoff = true;
    else if (id.toLowerCase() === 'person') person = true;
    else if (p && !ids.includes(id)) ids.push(id);
    else if (!p) ids.push('?');
    const tail = !/[\p{L}\p{N}]/u.test(all.slice(at + m.length).replace(/\[\[[^\]]*\]\]/g, ''));
    if (tail || !p) return '';
    // a marker right after the fabric's own name ("Waves [[lsv-000002]]") is dropped, never written twice
    const nm = p.name[l] || p.name.en || p.name.fr, before = all.slice(Math.max(0, at - 90), at).toLowerCase();
    return Object.values(p.name).some(n => n && before.includes(String(n).toLowerCase())) ? '' : nm;
  });
  if (ids.includes('?')) return { ok: false, why: 'unknown product id' };
  // prices of the catalogue, totals of whole metres (1 to 30 m) at those prices, and the delivery table's amounts
  const units = products.flatMap(p => [p.priceMinor, p.compareAtMinor || 0, ...p.variants.map(v => v.priceMinor || 0)]).filter(Boolean);
  const allowed = new Set<number>([...units, ...units.flatMap(u => Array.from({ length: 30 }, (_, i) => fabricMinor(u, (i + 1) * 100))), ...MARKETS.flatMap(m => m.methods.map(x => x.minor)), ...extraMinors]);
  for (const m of t.matchAll(DECIMAL_M)) { const cm = Math.round(parseFloat(`${m[1]}.${m[2]}`) * 100); if (cm % 100 && !products.some(p => p.widthCm === cm)) return { ok: false, why: `decimal length ${m[0]}` }; }
  for (const m of t.matchAll(MONEY)) { const v = Math.round(parseFloat((m[1] || m[2]).replace(',', '.')) * 100); if (!allowed.has(v)) return { ok: false, why: `price ${v} not in catalogue` }; }
  if (FOREIGN.test(t)) return { ok: false, why: 'foreign currency' };
  if (FUTURE_PRICE.test(t)) return { ok: false, why: 'future price' };
  // « Privmat » is never said to a customer, in any language, even when a model knows the word (owner's rule, 5 Dec 2026)
  if (PRIVATE_WORDS.test(t)) return { ok: false, why: 'private material word' };
  // silk is « soie » and nothing more: never real, pure, natural or 100 % silk, in any language (Abdullah, 18 Dec 2026)
  if (SILK_CLAIM.test(t)) return { ok: false, why: 'silk claim' };
  // « liquidation » never, « soldes » (and their translations) only while a real « soldes » operation runs (L310-1, L310-3;
  // finisher review of 10 Dec 2026: the shop's one rule, core/pricing.ts regulatedWord)
  const reg = regulatedWord(t);
  if (reg && (reg.kind === 'liquidation' || !soldesOk)) return { ok: false, why: `regulated word ${reg.word}` };
  t = t.replace(/^\s*(?:AT|at)-\d{6}(?:-\d{2})?\s*[|:]\s*/, '');
  t = t.replace(/\*\*|__|^#+\s*/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([.,])/g, '$1').replace(/([:;,])\s*\.(?=\s|$)/g, '$1').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  t = tidyEnd(t);
  const whole = cutOff(t);
  if (whole === null) return { ok: false, why: 'cut off' };
  t = unquoteCountries(whole, l);
  if (l === 'ar') t = arabicTidy(t);
  if (l === 'fr') t = frenchTidy(t);
  if (l === 'de') t = germanTidy(t);
  if (!t && !ids.length) return { ok: false, why: 'empty' };
  // A fabric named in the text but not tagged still gets its card: match the quoted name, e.g. « Dune ».
  for (const p of products) {
    if (ids.length >= 3 || ids.includes(p.id)) continue;
    const names = Object.values(p.name).map(n => /[«“„‘"']\s?([^»”“’"']{3,})\s?[»”“’"']/.exec(n || '')?.[1]).filter((x): x is string => !!x);
    if (names.some(n => new RegExp(`[«“„‘"']\\s?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?[»”“’"']`).test(t))) ids.push(p.id);
  }
  return { ok: true, text: t.slice(0, 1200), ids: ids.slice(0, 3), handoff, person };
}

// ---------- request ----------
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string) {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 600_000) { hits.set(ip, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > 40;
}
// additive columns (owner's point 11): need = why this message needs a person, device = phone / tablet / computer,
// vlang = the language the visitor wrote in, miss = 1 when the answer could not help (a hand-off, nothing found)
const CHAT_ADD = ['need TEXT', 'device TEXT', 'vlang TEXT', 'miss INTEGER'];
export const chatSchema = once(db => db.exec('CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, sid TEXT, lang TEXT, country TEXT, page TEXT, q TEXT, a TEXT, products TEXT, engine TEXT)')
  .then(async () => {
    const have = new Set(((await db.prepare("SELECT name FROM pragma_table_info('chats')").bind().all()).results as { name: string }[]).map(c => c.name));
    for (const c of CHAT_ADD) if (!have.has(c.split(' ')[0])) await db.exec(`ALTER TABLE chats ADD COLUMN ${c}`).catch((e: Error) => { if (!/duplicate column/i.test(String(e?.message))) throw e; });
    await db.exec('CREATE INDEX IF NOT EXISTS chats_sid ON chats (sid, id)');
  }));
type Extra = { need?: NeedReason | null; device?: string; vlang?: string; miss?: boolean };
function save(env: Env, row: unknown[], x: Extra = {}) {
  if (!env.DB) return Promise.resolve();
  return chatSchema(env.DB).then(() => env.DB!.prepare('INSERT INTO chats (at, sid, lang, country, page, q, a, products, engine, need, device, vlang, miss) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...row, x.need || null, x.device || null, x.vlang || null, x.miss ? 1 : 0).run())
    .then(() => Math.random() < 0.02 ? env.DB!.prepare("DELETE FROM chats WHERE at < datetime('now', '-90 days')").bind().run() : null)
    .catch(e => { console.log('chat not saved', String((e as Error)?.message || e).slice(0, 120)); });
}
const DICTS: Record<Lang, Record<string, string>> = { fr, en, es, de, it, ar };
const trAny = (l: Lang, k: string, v?: Record<string, string | number>) => makeT(DICTS[l] || fr, fr)(k, v);
/**
 * The rules-based advisor's answer as the visitor's browser works it out (core/concierge.ts, the same function and the
 * same catalogue), with the memory rebuilt from the earlier rules-based answers of this conversation. Saved so the
 * back office shows the words, not "(rules-based answer)".
 */
export function rulesText(q: string, products: ProductPublic[], pageLang: Lang, earlier: string[] = [], here: ProductPublic | null = null, delivery?: { cfg: ShopDelivery; day: string }): { text: string; ids: string[]; miss: boolean } {
  try {
    let mem: Memory = { uses: [], materials: [] };
    for (const old of earlier.slice(-12)) mem = rulesAnswer(old, products, trAny, pageLang, mem).memory;
    const a = rulesAnswer(q, products, trAny, pageLang, mem, here, delivery);
    return { text: a.text.join(' ').slice(0, 1200), ids: a.products.map(p => p.id).slice(0, 3), miss: a.intent === 'none' || a.unsupported || (a.intent === 'clarify' && q.trim().split(/\s+/).length >= 4) };
  } catch { return { text: '', ids: [], miss: false }; }
}
/** Flag the conversation and wake the team's phones; never a reason to fail the visitor's answer. */
async function flag(env: Env, ctx: Ctx, origin: string, sid: string, need: NeedReason | null, at: string) {
  if (!need || !sid || !env.DB) return;
  try {
    const { flagNeed } = await import('./chat-live.ts');
    if (await flagNeed(env.DB, sid, need, at)) {
      ctx.waitUntil(import('./workshop.ts').then(m => m.notifyTeam(env, env.DB!, origin)).catch(() => null));
      // the owner's devices in the back office (worker/team-push.ts), once per request for a person
      ctx.waitUntil(import('./team-push.ts').then(m => m.notifyDevices(env, m.chatEvent(sid, at), origin)).catch(() => null));
    }
  } catch { /* the log itself is saved; the flag is recomputed on the next message */ }
}

export async function chat(req: Request, env: Env, ctx: Ctx) {
  const url = new URL(req.url);
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const origin = req.headers.get('origin');
  if (origin && origin !== url.origin) return json({ error: 'forbidden' }, 403);
  if (limited(req.headers.get('cf-connecting-ip') || 'local')) return json({ fallback: true, why: 'rate' }, 429);
  const body = await req.text();
  if (body.length > 600_000) return json({ error: 'too large' }, 413);
  let input: { lang?: string; page?: string; sid?: string; messages?: { role: string; content: string }[]; image?: string; candidates?: string[] };
  try { input = JSON.parse(body); } catch { return json({ error: 'bad json' }, 400); }
  const pageLang = (input.lang && input.lang in LANGS ? input.lang : 'fr') as Lang;
  const history: Msg[] = (input.messages || []).filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-8).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, 800) }));
  const q = history.filter(m => m.role === 'user').at(-1)?.content.trim() || '';
  if (!q) return json({ error: 'empty' }, 400);
  // the owner's switches, live (a minute old at most): no sample fabric once he turns them off, his stars, his season
  const shopNow = await shopSettings(env);
  // the owner's sales running today (Paris) price the real fabrics the advisor quotes, as the checkout does
  // and the Christmas price (core/xmas.ts), a plain price the advisor quotes as the price, never as a reduction
  // and the Déstockage (core/clearance.ts), which wins over both for its fabrics
  const sales = [...await clearanceOffers(env, shopNow), ...salesAsOffers(runningSales(shopNow.sales, parisDay())), ...await xmasOffers(env, shopNow)];
  // the live shop has no sample fabric (scripts/build.ts leaves them out of a production build); a demonstration server may
  const products = (await catalogue(env, url.origin)).filter(p => !p.sample || (demoSite(env) && shopNow.samplesOnShop)).map(p => p.real ? effective(p, sales, parisDay()) : p);
  // a photo is used for this one answer only: never stored, never sent to a model that cannot see
  const image = typeof input.image === 'string' && input.image.length < 450_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(input.image) ? input.image : null;
  let best: string[] = image ? (input.candidates || []).filter(id => typeof id === 'string' && products.some(p => p.id === id)).slice(0, 6) : [];
  try { for (const m of search(products, q).matches.slice(0, 6)) if (!best.includes(m.product.id)) best.push(m.product.id); } catch { /* odd input: no ranking */ }
  best = best.slice(0, 8);
  let cardLang: Lang = pageLang;
  try { const d = detectLang(parse(q), pageLang); if (d !== 'unsupported') cardLang = d; } catch { /* keep page language */ }
  const country = ((req as unknown as { cf?: { country?: string } }).cf?.country) || null;
  const today = new Date().toISOString().slice(0, 10);
  // owner's point 11: who is writing (device, the language they really use) and whether they need a person
  const sid = /^[A-Za-z0-9-]{8,40}$/.test(String(input.sid || '')) ? String(input.sid) : String(input.sid || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
  const page = String(input.page || '').slice(0, 200), device = deviceOf(req.headers.get('user-agent') || '');
  const vlang = replyLang(history.filter(m => m.role === 'user').map(m => String(m.content)), pageLang);
  const asked = image ? null : needsPerson(q), logQ = image ? `[photo] ${q}` : q;
  // a person of the shop is answering this conversation: no model is called, the message is saved and passed on
  if (env.DB && sid.length >= 8) {
    try {
      const { personState, markSeen } = await import('./chat-live.ts');
      const st = await personState(env.DB, sid);
      if (st.person) {
        const at = new Date().toISOString(), team = TEAM_LABEL[vlang] || TEAM_LABEL[pageLang] || TEAM_LABEL.fr;
        // a page that does not show the team's replies by itself gets the unread ones here, in the answer
        const text = st.unseen.length ? st.unseen.map(u => `${team} : ${u.text}`).join('\n') : PERSON_NOTE[vlang] || PERSON_NOTE[pageLang] || PERSON_NOTE.fr;
        ctx.waitUntil(Promise.all([save(env, [at, sid, cardLang, country, page, logQ, '', '', 'person'], { device, vlang }), markSeen(env.DB, st.unseen.map(u => u.id), at)]));
        return json({ text, products: [], handoff: false, lang: cardLang, engine: 'person', person: true });
      }
    } catch { /* the care tables are unavailable: Lina answers as usual */ }
  }
  // the owner's devices get the conversation itself after each answer (worker/chat-alert.ts), never a team device's own test
  const cf = (req as unknown as { cf?: { country?: string; city?: string } }).cf, team = isTeamDevice(req);
  const tell = (at: string, a: string, need: unknown) => { if (env.DB && !team) ctx.waitUntil(import('./chat-alert.ts').then(m => m.chatAlert(env, url.origin, { sid, at, q: logQ, a, city: cf?.city, country: cf?.country, rang: !!need })).catch(() => undefined)); };
  const left = await budgetLeft(env);
  // fix round 1: the fabric on screen, the visitor's project, the delivery table and the help page's returns text
  const here = image ? null : pageFabric(page, products, cache?.paths || {}, cache?.seg);
  const userTexts = history.filter(m => m.role === 'user').map(m => String(m.content));
  const project = projectOf(userTexts), topic = image ? null : policyTopic(q);
  const del = deliveryFacts(await shopDelivery(env), products, cardLang, today);
  // a real « soldes » operation today: the season engine's legal sales (core/shop-settings.ts lawfulSeason), as in system()
  const evNow = seasonEvent(lawfulSeason(shopNow.season, shopNow.sales, today), today, seasonOpts(shopNow, today)), soldesOk = evNow === 'sales' || evNow === 'summersales';
  const sys = system(products, best, cardLang, country, today, !!image, shopNow, { here, project, delivery: del.text, returns: trAny(cardLang, 'c.policyReturns'), pay: paymentLive(env) });
  const messages: Msg[] = [{ role: 'system', content: sys }, ...history];
  if (image) { const last = messages[messages.length - 1]; last.content = [{ type: 'text', text: String(last.content) }, { type: 'image_url', image_url: { url: image } }]; }
  const tried: string[] = [];
  // the owner can try one model on its own: ?provider=groq with the owner key (used to check a new key)
  const force = url.searchParams.get('provider'), auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const only = force && env.ADMIN_TOKEN && auth && await same(auth, env.ADMIN_TOKEN) ? force : null;
  for (const p of PROVIDERS) {
    if (only && p.id !== only) continue;
    if (!p.on(env) || (!only && (rest.get(p.id) || 0) > Date.now()) || (image && !p.vision)) continue;
    if (!only && p.workersAi && left <= 0) { tried.push(`${p.id}: daily budget used`); continue; }
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const extra: Msg[] = attempt ? [{ role: 'system', content: 'Your previous answer broke a rule (a price not in the catalogue or the delivery table, another currency, an unknown id, a length with decimals, a statement about future prices, sales or promotions, the words soldes or liquidation, or an answer cut off in the middle of a sentence). Answer again, complete and in at most four short sentences: whole metres only, prices only copied from the catalogue or the delivery table (else none), only ids from the catalogue; about future prices, sales or promotions say only that you cannot announce future prices and that the price that applies is the one shown when the customer orders.' }] : [];
        const answered = await p.call(env, [...messages, ...extra], !!image);
        if (p.workersAi && !only) ctx.waitUntil(spend(env, messages.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : 1200), 0), answered.length));
        const r = check(answered, products, cardLang, del.minors, soldesOk);
        if (r.ok) {
          r.ids = cardIds(r.ids, here, topic);
          // needs a person: the visitor's own words first, then the model's judgement, then two answers that could not help
          let need: NeedReason | null = asked || (r.person ? 'ai' : null);
          const at = new Date().toISOString();
          if (!only && !need && r.handoff && env.DB && sid) {
            try { await chatSchema(env.DB); if ((await env.DB.prepare('SELECT 1 FROM chats WHERE sid = ? AND miss = 1 LIMIT 1').bind(sid).all()).results.length) need = 'unanswered'; } catch { /* no flag */ }
          }
          const said = userTexts.slice(-4).join(' ');
          const out = { text: r.text, products: r.ids.map(id => { const p = products.find(x => x.id === id)!; return { id, cm: cardLength(p, said, r.text, q) }; }), handoff: r.handoff || !!need, lang: cardLang, engine: p.id, ...(need ? { person: true } : {}), ...(only ? { tried, lastRaw } : {}) };
          if (!only) { await flag(env, ctx, url.origin, sid, need, at); ctx.waitUntil(save(env, [at, sid, cardLang, country, page, logQ, r.text, r.ids.join(' '), p.id], { need, device, vlang, miss: r.handoff })); tell(at, r.text, need); }
          return json(out);
        }
        tried.push(`${p.id}: ${r.why}`); lastError.set(p.id, `${new Date().toISOString()} ${r.why}`);
      } catch (e) {
        tried.push(`${p.id}: ${String((e as Error).message).slice(0, 120)}`); lastError.set(p.id, `${new Date().toISOString()} ${String((e as Error).message).slice(0, 200)}`);
        rest.set(p.id, (e as { restAt?: number }).restAt || Date.now() + 60_000);
        break;
      }
    }
  }
  console.log('advisor fallback', JSON.stringify(tried));
  if (only) return json({ fallback: true, tried });
  // no model answered: the browser answers by the rules; the same text is worked out here and saved
  const at = new Date().toISOString();
  let earlier: string[] = [], missed = false;
  if (env.DB && sid) {
    try { await chatSchema(env.DB); const prior = (await env.DB.prepare("SELECT q, engine, miss FROM chats WHERE sid = ? ORDER BY id DESC LIMIT 30").bind(sid).all()).results as { q: string; engine: string; miss: number }[]; earlier = prior.filter(r => r.engine === 'rules').map(r => r.q).reverse(); missed = prior.some(r => r.miss === 1); } catch { /* no memory */ }
  }
  const rules = image ? { text: '', ids: [], miss: false } : rulesText(q, products, pageLang, earlier, here?.p || null, { cfg: await shopDelivery(env), day: today });
  const need: NeedReason | null = asked || (rules.miss && missed ? 'unanswered' : null);
  await flag(env, ctx, url.origin, sid, need, at);
  ctx.waitUntil(save(env, [at, sid, cardLang, country, page, logQ, rules.text, rules.ids.join(' '), 'rules'], { need, device, vlang, miss: rules.miss }));
  tell(at, rules.text, need);
  return json({ fallback: true, ...(need ? { person: true } : {}) });
}

export const providers = (env: Env) => PROVIDERS.filter(p => p.on(env)).map(p => ({ id: p.id, resting: (rest.get(p.id) || 0) > Date.now(), lastError: lastError.get(p.id) || null }));
