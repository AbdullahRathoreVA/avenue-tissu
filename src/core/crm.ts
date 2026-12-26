// Customer relationships for Avenue Tissu: leads, marketing permission, the lead finder and e-mail campaigns, as data
// and pure functions shared by the Worker, the back office and the tests. The rules follow the research of
// 1 Dec 2026 (CNIL, CPCE L34-5, UWG §7, Belgian CDE XII.13, Danish marketing act §10, RFC 8058, GDPR art. 7(1)):
// - private people: marketing e-mail only after their own opt-in (never a pre-ticked box), with the proof kept
//   (address, language, time, where, the exact wording they accepted);
// - professionals in France: allowed without consent when the offer relates to their trade, naming where their
//   details came from and offering an easy opt-out; Belgium only at impersonal company addresses (info@, contact@);
//   Germany and Denmark need prior consent from everyone, so cold prospect messages are blocked there in code;
// - every message names the sender, says why it arrives and offers a one-click unsubscribe; opt-outs are kept;
// - existing-customer ("soft opt-in") e-mails need a real sale and a notice at checkout, so they stay off until then.
// Nothing here sends anything: sending needs an e-mail provider the owner connects (see docs/EMAIL_SETUP.md).
import type { Lang } from './types.ts';

// ---------- leads ----------
export const STAGES = ['new', 'contacted', 'interested', 'customer', 'not_interested'] as const;
export type Stage = typeof STAGES[number];
export const STAGE_LABEL: Record<Stage, string> = { new: 'New', contacted: 'Contacted', interested: 'Interested', customer: 'Customer', not_interested: 'Not interested' };
// stages of the first CRM (Dec 2026) mapped to the owner's five
const OLD_STAGE: Record<string, Stage> = { quoted: 'interested', won: 'customer', closed: 'not_interested' };
export const stageOf = (v: unknown): Stage => (STAGES as readonly string[]).includes(String(v)) ? v as Stage : OLD_STAGE[String(v)] || 'new';

export const ORIGINS = ['website_form', 'newsletter', 'ai_chat', 'lead_finder', 'whatsapp', 'call', 'shop_visit', 'fair', 'referral', 'email', 'other'] as const;
export type Origin = typeof ORIGINS[number];
/** How the team can say a lead reached them when they add it by hand. */
export const MANUAL_ORIGINS: Origin[] = ['whatsapp', 'call', 'shop_visit', 'fair', 'referral', 'email', 'other'];
export const ORIGIN_LABEL: Record<Origin, string> = {
  website_form: 'Website form', newsletter: 'Newsletter', ai_chat: 'AI chat', lead_finder: 'Lead finder', whatsapp: 'WhatsApp',
  call: 'Phone call', shop_visit: 'Shop visit', fair: 'Fair or market', referral: 'Referral', email: 'E-mail', other: 'Other',
};
export function originOf(origin: unknown, source = ''): Origin {
  if ((ORIGINS as readonly string[]).includes(String(origin))) return origin as Origin;
  if (/^ai chat$/i.test(source)) return 'ai_chat';
  if (source.startsWith('https://www.openstreetmap.org/')) return 'lead_finder';
  return 'other';
}

export type Consent = 'none' | 'opt_in' | 'opted_out';
export const CONSENT_LABEL: Record<Consent, string> = { none: 'Contact only (to answer them)', opt_in: 'Agreed to marketing e-mails', opted_out: 'Unsubscribed' };
export type LeadKind = 'person' | 'business';

export interface Lead {
  id: string; name: string; company: string; email: string; phone: string; website: string; address: string; city: string; country: string; lang: string;
  kind: LeadKind; origin: Origin; source: string; stage: Stage; notes: string; consent: Consent; consentAt: string; consentText: string; consentSource: string;
  followUp: string; created: string; updated: string; osm: string;
}
export const leadName = (l: Pick<Lead, 'name' | 'company' | 'email' | 'phone'>) => l.name || l.company || l.email || l.phone || '—';

// ---------- clean input (the server never trusts a form, even the owner's) ----------
/** One line of text: no control characters or angle brackets, spaces collapsed, cut to n characters. */
export const clean = (v: unknown, n = 120) => typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
/** Several lines of text (a message, a note): line breaks kept, at most one empty line in a row. */
export const cleanText = (v: unknown, n = 2000) => typeof v === 'string'
  ? v.replace(/\r\n?/g, '\n').replace(/[<>]/g, ' ').replace(/[^\P{C}\n]/gu, ' ').split('\n').map(s => s.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '';
const EMAIL_RE = /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\]+\.[^\s@<>()[\]",;:\\.]{2,}$/;
export const email = (v: unknown) => { const s = clean(v, 254).toLowerCase(); return EMAIL_RE.test(s) && !s.includes('..') ? s : ''; };
export const phone = (v: unknown) => { const s = clean(v, 40), d = s.replace(/\D/g, ''); return /^[+\d(][\d\s().\/-]*$/.test(s) && d.length >= 8 && d.length <= 15 ? s : ''; };
/** The last nine digits: +33 6 12 34 56 78 and 06 12 34 56 78 are the same number. */
export const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-9);
export function website(v: unknown) {
  let s = clean(v, 260);
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try { const u = new URL(s); return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password && u.hostname.includes('.') ? u.href : ''; }
  catch { return ''; }
}
export const countryCode = (v: unknown) => { const s = String(v || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(s) ? s : ''; };
export const isoDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '';
export const LANG_CODES: Lang[] = ['fr', 'en', 'es', 'de', 'it', 'ar'];
export const langOf = (v: unknown): Lang | '' => (LANG_CODES as string[]).includes(String(v)) ? v as Lang : '';

/** E-mail addresses and phone numbers a visitor typed in a message (a chat with Lina). */
export function contactsIn(text: string) {
  const emails = [...new Set((text.match(/[^\s@<>()[\]",;:]+@[^\s@<>()[\]",;:]+\.[a-z]{2,}/gi) || []).map(email).filter(Boolean))];
  // a phone starts with + or 0 and has 9 to 15 digits: "140 150 160" (sizes) or "3 m 50" never match
  const phones = [...new Set((text.match(/(?:\+|(?<![\d.,])0)\d[\d\s().-]{7,}\d/g) || []).map(p => p.trim()).filter(p => { const d = p.replace(/\D/g, '').length; return d >= 9 && d <= 15; }))];
  return { emails, phones };
}
/** A number WhatsApp can open (international digits): a French 06… becomes 336…. */
export function waNumber(p: string, country = '') {
  let d = p.replace(/\D/g, '');
  if (p.trim().startsWith('00')) d = d.slice(2);
  else if (!p.trim().startsWith('+') && d.startsWith('0')) { const cc = { FR: '33', BE: '32', DE: '49', DK: '45', IT: '39', ES: '34', GB: '44', NL: '31', CH: '41', LU: '352' }[country] || '33'; d = cc + d.slice(1); }
  return d.length >= 10 && d.length <= 15 ? d : '';
}
/** Prospects are kept 3 years from collection or their last contact (CNIL référentiel). */
export const overdue = (l: Pick<Lead, 'stage' | 'updated' | 'created'>, today: string) => l.stage !== 'customer' && Date.parse(today) - Date.parse((l.updated || l.created).slice(0, 10)) > 3 * 365.25 * 864e5;

// ---------- requests from the « Mon compte » page (18 Dec 2026) ----------
// A question about an order, or one of the three requests about personal data (GDPR art. 15, 20 and 17). A data request
// is answered by a deadline: 30 days after it arrived, or the end of the calendar month GDPR art. 12(3) allows when that
// comes first (a request of 31 January is due on 28 February, never on 2 March).
export const DATA_REQUESTS = ['data_access', 'data_export', 'data_delete'] as const;
export const REQUEST_TYPES = ['order', ...DATA_REQUESTS] as const;
export type RequestType = typeof REQUEST_TYPES[number];
export const isDataRequest = (v: unknown) => (DATA_REQUESTS as readonly string[]).includes(String(v));
export const REQUEST_LABEL: Record<RequestType, string> = { order: 'About an order', data_access: 'Wants to see their data', data_export: 'Wants a copy of their data', data_delete: 'Wants their data deleted' };
/** The last day to answer a data request received at `receivedIso` (UTC day of receipt; never later than either rule). */
export function requestDue(receivedIso: string): string {
  const d = new Date(`${receivedIso.slice(0, 10)}T00:00:00Z`), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const thirty = new Date(Date.UTC(y, m, day + 30)), month = new Date(Date.UTC(y, m + 1, Math.min(day, new Date(Date.UTC(y, m + 2, 0)).getUTCDate())));
  return (thirty < month ? thirty : month).toISOString().slice(0, 10);
}

// ---------- lead finder (OpenStreetMap) ----------
type Tags = Record<string, string>;
const has = (t: Tags, re: RegExp) => re.test(t.name || '');
export const FINDER_KINDS = {
  dressmakers: { label: 'Dressmakers', fr: 'couturières et couturiers', en: 'dressmakers', osm: ['nwr["craft"="dressmaker"]["name"]'], match: (t: Tags) => t.craft === 'dressmaker', phrase: 'couturière' },
  alterations: { label: 'Tailors and alteration shops', fr: 'tailleurs et retoucheries', en: 'tailors and alteration shops',
    osm: ['nwr["craft"="tailor"]["name"]', 'nwr["shop"="tailor"]["name"]', 'nwr["shop"]["name"~"retouche|alteration|änderungsschneid",i]'],
    match: (t: Tags) => t.craft === 'tailor' || t.shop === 'tailor' || (!!t.shop && has(t, /retouche|alteration|änderungsschneid/i)), phrase: 'retouche' },
  workshops: { label: 'Sewing workshops and classes', fr: 'ateliers et cours de couture', en: 'sewing workshops and classes',
    osm: ['nwr["name"~"atelier (de )?couture|cours de couture|couture caf|sewing (class|studio|workshop|caf|school)|nähkurs|nähcaf|naaiatelier",i]'],
    match: (t: Tags) => has(t, /atelier (de )?couture|cours de couture|couture caf|sewing (class|studio|workshop|caf|school)|nähkurs|nähcaf|naaiatelier/i), phrase: 'cours de couture' },
  schools: { label: 'Fashion and costume schools', fr: 'écoles de mode et de costume', en: 'fashion and costume schools',
    osm: ['nwr["amenity"~"^(school|college|university)$"]["name"~"mode|fashion|couture|stylisme|modélisme|costum|textile|esmod|duperré",i]'],
    match: (t: Tags) => /^(school|college|university)$/.test(t.amenity || '') && has(t, /\bmode\b|fashion|couture|stylisme|modélisme|costum|textile|esmod|duperré/i), phrase: 'école de mode' },
  theatres: { label: 'Theatres (costume departments)', fr: 'théâtres (ateliers costumes)', en: 'theatres (costume departments)',
    osm: ['nwr["amenity"="theatre"]["name"]'], match: (t: Tags) => t.amenity === 'theatre', phrase: 'théâtre' },
  brands: { label: 'Small fashion brands', fr: 'créateurs et petites marques de mode', en: 'independent fashion designers',
    osm: ['nwr["shop"~"^(clothes|boutique|fashion)$"]["name"][!"brand"][!"brand:wikidata"]["name"~"atelier|créat|creat|design|couture|studio|maison",i]'],
    match: (t: Tags) => /^(clothes|boutique|fashion)$/.test(t.shop || '') && !t.brand && !t['brand:wikidata'] && has(t, /atelier|créat|creat|design|couture|studio|maison/i), phrase: 'créatrice de mode' },
  haberdashery: { label: 'Haberdasheries (merceries)', fr: 'merceries', en: 'haberdasheries',
    osm: ['nwr["shop"="haberdashery"]["name"]', 'nwr["shop"="sewing"]["name"]', 'nwr["shop"="craft"]["name"~"mercerie|couture|tissu|laine",i]'],
    match: (t: Tags) => t.shop === 'haberdashery' || t.shop === 'sewing' || (t.shop === 'craft' && has(t, /mercerie|couture|tissu|laine/i)), phrase: 'mercerie' },
  quilting: { label: 'Patchwork and quilting clubs', fr: 'clubs de patchwork', en: 'patchwork and quilting clubs',
    osm: ['nwr["club"]["name"~"patchwork|quilt|courtepointe|boutis",i]', 'nwr["office"="association"]["name"~"patchwork|quilt|boutis|couture",i]'],
    match: (t: Tags) => (!!t.club || t.office === 'association') && has(t, /patchwork|quilt|courtepointe|boutis|couture/i), phrase: 'patchwork' },
} as const;
export type FinderKind = keyof typeof FINDER_KINDS;
export const FINDER_LIST = Object.keys(FINDER_KINDS) as FinderKind[];
export const finderKinds = (v: unknown): FinderKind[] => [...new Set(String(v || '').split(',').filter(k => (FINDER_LIST as string[]).includes(k)))] as FinderKind[];
/** Quick picks for the "Where" box (no geocoding needed). */
export const PLACES: Record<string, [number, number, string]> = {
  Paris: [48.8566, 2.3522, 'FR'], Lyon: [45.764, 4.8357, 'FR'], Marseille: [43.2965, 5.3698, 'FR'], Lille: [50.6292, 3.0573, 'FR'], Toulouse: [43.6047, 1.4442, 'FR'],
  Bordeaux: [44.8378, -0.5792, 'FR'], Nantes: [47.2184, -1.5536, 'FR'], Strasbourg: [48.5734, 7.7521, 'FR'], Nice: [43.7102, 7.262, 'FR'], Roubaix: [50.6942, 3.1746, 'FR'],
  Bruxelles: [50.8503, 4.3517, 'BE'], Liège: [50.6326, 5.5797, 'BE'], Anvers: [51.2194, 4.4025, 'BE'],
};
/** Overpass QL for the chosen kinds around a point (radius in metres). */
export function overpassQuery(kinds: FinderKind[], lat: number, lon: number, radius: number, timeout = 20) {
  const at = `(around:${Math.round(radius)},${lat.toFixed(5)},${lon.toFixed(5)})`;
  return `[out:json][timeout:${Math.round(timeout)}];(${kinds.flatMap(k => FINDER_KINDS[k].osm.map(f => `${f}${at};`)).join('')});out center tags 150;`;
}
export interface Candidate { osm: string; name: string; kind: FinderKind; email: string; phone: string; website: string; address: string; city: string; postcode: string; country: string; lat: number | null; lon: number | null }
const first = (t: Tags, ...keys: string[]) => { for (const k of keys) if (t[k]) return t[k].split(';')[0].trim(); return ''; };
/** One map record as a candidate, if it is named and fits one of the chosen kinds (or `fallback`, for a business whose
 * name matched the words the map was searched with). */
export function fromOsm(el: { type?: string; id?: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags }, kinds: FinderKind[], near: { city?: string; country?: string } = {}, fallback?: FinderKind): Candidate | null {
  if (!el || !['node', 'way', 'relation'].includes(String(el.type)) || !Number.isSafeInteger(el.id)) return null;
  const t = el.tags || {}, name = clean(t.name, 120);
  if (!name) return null;
  const business = !!(t.craft || t.shop || t.office || t.club || /^(school|college|university|theatre|arts_centre|community_centre)$/.test(t.amenity || ''));
  const kind = kinds.find(k => FINDER_KINDS[k].match(t)) || (fallback && business ? fallback : undefined);
  if (!kind) return null;
  const street = clean([t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), 120), city = clean(t['addr:city'] || near.city || '', 80);
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  return {
    osm: `${el.type}/${el.id}`, name, kind,
    email: email(first(t, 'email', 'contact:email')), phone: phone(first(t, 'phone', 'contact:phone', 'contact:mobile', 'mobile')),
    website: website(first(t, 'website', 'contact:website', 'url')), address: street, city, postcode: clean(t['addr:postcode'], 12),
    country: countryCode(t['addr:country']) || countryCode(near.country), lat: Number.isFinite(lat) ? Number(lat) : null, lon: Number.isFinite(lon) ? Number(lon) : null,
  };
}
/** Words for the bounded Nominatim fallback, used when every Overpass server is busy (Nominatim searches names and a
 * few known types: "tailor" finds craft=tailor, "couture" finds names with couture). One request per word, 1 per second. */
export const FINDER_WORDS: Record<FinderKind, string> = {
  dressmakers: 'couture', alterations: 'retouche', workshops: 'atelier couture', schools: 'école de mode', theatres: 'théâtre', brands: 'créatrice', haberdashery: 'mercerie', quilting: 'patchwork',
};
/** The kinds the finder starts with: the shop's likeliest professional buyers. */
export const FINDER_DEFAULT: FinderKind[] = ['dressmakers', 'alterations', 'workshops', 'haberdashery'];
export const osmUrl = (osm: string) => /^(node|way|relation)\/\d+$/.test(osm) ? `https://www.openstreetmap.org/${osm}` : '';
export interface NominatimRow { osm_type?: string; osm_id?: number; name?: string; lat?: string; lon?: string; category?: string; type?: string; extratags?: Tags | null; address?: Record<string, string> }
/** One Nominatim search result as a candidate (its class tag and address rebuilt as map tags). */
export function fromNominatim(r: NominatimRow, kinds: FinderKind[], word: FinderKind, near: { city?: string; country?: string } = {}) {
  const a = r.address || {}, tags: Tags = { ...(r.extratags || {}), name: r.name || '' };
  if (r.category && r.type && /^[a-z_:]+$/.test(r.category)) tags[r.category] = r.type;
  const put = (k: string, v?: string) => { if (v && !tags[k]) tags[k] = v; };
  put('addr:housenumber', a.house_number); put('addr:street', a.road); put('addr:postcode', a.postcode);
  put('addr:city', a.city || a.town || a.village || a.municipality); put('addr:country', (a.country_code || '').toUpperCase());
  return fromOsm({ type: r.osm_type, id: Number(r.osm_id), lat: Number(r.lat), lon: Number(r.lon), tags }, kinds, near, word);
}
/** Merge results: one per map record and per website (or name and city); reachable ones first. */
export function mergeCandidates(list: (Candidate | null)[]) {
  const seen = new Set<string>(), out: Candidate[] = [];
  for (const c of list) {
    if (!c) continue;
    const host = c.website ? new URL(c.website).hostname.replace(/^www\./, '') : '', key = host || `${c.name.toLowerCase()}|${c.city.toLowerCase()}`;
    if (seen.has(c.osm) || seen.has(key)) continue;
    seen.add(c.osm); seen.add(key); out.push(c);
  }
  const reach = (c: Candidate) => (c.email ? 4 : 0) + (c.phone ? 2 : 0) + (c.website ? 1 : 0);
  return out.sort((a, b) => reach(b) - reach(a) || a.name.localeCompare(b.name, 'fr'));
}

// ---------- prospect messages: what the law allows per country ----------
const IMPERSONAL = /^(info|contact|hello|bonjour|accueil|atelier|boutique|shop|magasin|admin|office|bureau|mail|commande|commandes|orders|vente|ventes|sales|service|team|equipe|équipe|secretariat|secrétariat|direction|reception|réception)([._-]?\w{0,12})?@/i;
export type ProspectRule = 'ok' | 'impersonal_only' | 'blocked' | 'unknown';
/** May the team write first, by e-mail or WhatsApp, to a business that never asked? */
export function prospectRule(country: string, address = ''): ProspectRule {
  if (country === 'FR') return 'ok';
  if (country === 'BE') return !address || IMPERSONAL.test(address) ? 'ok' : 'impersonal_only';
  if (['DE', 'DK', 'AT'].includes(country)) return 'blocked';
  return 'unknown';
}
export const PROSPECT_RULE_TEXT: Record<ProspectRule, string> = {
  ok: 'France: you may write to a business about fabric for its trade. Say where you found it and how to say stop.',
  impersonal_only: 'Belgium: write only to a general company address (such as “info” or “contact”), never to a person’s own address.',
  blocked: 'Germany, Austria and Denmark: no e-mail or WhatsApp to a business without its prior consent. Call or visit instead.',
  unknown: 'Check this country’s rules before writing first. A phone call or a visit is always fine.',
};
export interface Sender { name: string; email: string; address: string; legalName: string }
export const senderIncomplete = (s: Sender) => [s.name, s.email, s.address, s.legalName].some(v => !v || /\[|\]|\.example\b/i.test(v));
const signature = (s: Sender) => [s.name, s.legalName && !/\[/.test(s.legalName) ? s.legalName : '', s.address && !/\[/.test(s.address) ? s.address : '', s.email].filter(Boolean).join('\n');
/** A first message the owner can send himself (copy, e-mail or WhatsApp): honest, short, with the opt-out. */
export function firstMessage(o: { name: string; kind: FinderKind | ''; city: string; lang: 'fr' | 'en'; shop: string; sender: Sender; fromOsm: boolean }) {
  const k = o.kind ? FINDER_KINDS[o.kind] : null;
  if (o.lang === 'en') return {
    subject: `Clothing fabric by the metre for ${o.name} – ${o.sender.name}`,
    body: [`Hello,`, ``, `I am writing from ${o.sender.name}, an online shop selling clothing fabric by the metre, cut to the length you need.`, ``,
      `${o.fromOsm && k ? `I found ${o.name} on OpenStreetMap among the ${k.en}${o.city ? ` in ${o.city}` : ''}. ` : ''}If fabric for your work could be useful, you can see our selection here: ${o.shop}`, ``,
      `I will gladly answer any questions.`, ``, `Kind regards,`, signature(o.sender), ``,
      `You are receiving this message because your business is related to sewing. To stop receiving messages from us, simply reply “STOP”.`,
      ...(o.fromOsm ? [`Contact details found on OpenStreetMap (© OpenStreetMap contributors, ODbL).`] : [])].join('\n'),
  };
  return {
    subject: `Tissus d’habillement au mètre pour ${o.name} – ${o.sender.name}`,
    body: [`Bonjour,`, ``, `Je vous écris de la part de ${o.sender.name}, une boutique en ligne de tissus d’habillement vendus au mètre et coupés à la longueur demandée.`, ``,
      `${o.fromOsm && k ? `J’ai trouvé ${o.name} sur OpenStreetMap, parmi les ${k.fr}${o.city ? ` de ${o.city}` : ''}. ` : ''}Si des tissus pour vos créations peuvent vous être utiles, vous pouvez voir notre sélection ici : ${o.shop}`, ``,
      `Je répondrai volontiers à vos questions.`, ``, `Bien cordialement,`, signature(o.sender), ``,
      `Vous recevez ce message car votre activité est liée à la couture. Pour ne plus recevoir de message de notre part, répondez simplement « STOP ».`,
      ...(o.fromOsm ? [`Coordonnées trouvées sur OpenStreetMap (© contributeurs OpenStreetMap, ODbL).`] : [])].join('\n'),
  };
}

// ---------- e-mail campaigns ----------
export const CAMPAIGN_KINDS = ['newsletter', 'b2b'] as const;
export type CampaignKind = typeof CAMPAIGN_KINDS[number];
export const CAMPAIGN_KIND_LABEL: Record<CampaignKind, string> = { newsletter: 'Newsletter: people who subscribed', b2b: 'Professional offer: dressmakers, workshops, schools and shops' };
export interface Campaign { id: string; name: string; kind: CampaignKind; subject: Partial<Record<Lang, string>>; body: Partial<Record<Lang, string>>; created: string; updated: string }
export type Basis = 'opt_in' | 'b2b';
export const EXCLUDED = ['no_email', 'opted_out', 'no_permission', 'needs_confirmation', 'not_business', 'blocked_country', 'be_personal_address', 'unknown_country', 'other_country'] as const;
export type Excluded = typeof EXCLUDED[number];
export const EXCLUDED_LABEL: Record<Excluded, string> = {
  no_email: 'No e-mail address',
  opted_out: 'Unsubscribed',
  no_permission: 'No permission for marketing e-mails',
  needs_confirmation: 'Germany: needs a confirmed sign-up (double opt-in) first',
  not_business: 'Private person: professional offers go to professionals only',
  blocked_country: 'Germany, Austria or Denmark: no e-mail without prior consent',
  be_personal_address: 'Belgium: only general company addresses (such as “info” or “contact”)',
  unknown_country: 'Country unknown: add it to the lead',
  other_country: 'Outside France and Belgium: check that country’s rules first',
};
/** Who may receive a campaign, and on what basis (or why not). */
export function eligibility(l: Pick<Lead, 'email' | 'consent' | 'kind' | 'country'>, kind: CampaignKind, suppressed = false): { ok: true; basis: Basis } | { ok: false; reason: Excluded } {
  if (!email(l.email)) return { ok: false, reason: 'no_email' };
  if (suppressed || l.consent === 'opted_out') return { ok: false, reason: 'opted_out' };
  if (kind === 'b2b' && l.kind !== 'business') return { ok: false, reason: 'not_business' };
  if (l.consent === 'opt_in') return l.country === 'DE' ? { ok: false, reason: 'needs_confirmation' } : { ok: true, basis: 'opt_in' };
  if (kind === 'newsletter') return { ok: false, reason: 'no_permission' };
  const rule = prospectRule(l.country, l.email);
  if (rule === 'ok') return { ok: true, basis: 'b2b' };
  if (rule === 'impersonal_only') return { ok: false, reason: 'be_personal_address' };
  if (rule === 'blocked') return { ok: false, reason: 'blocked_country' };
  return { ok: false, reason: l.country ? 'other_country' : 'unknown_country' };
}
/** The audience of a campaign: one row per address (an address with permission wins over a duplicate without). */
export function audience<T extends Pick<Lead, 'email' | 'consent' | 'kind' | 'country'>>(leads: T[], kind: CampaignKind, suppressed: (address: string) => boolean = () => false) {
  const included = new Map<string, { lead: T; basis: Basis }>(), excluded: Partial<Record<Excluded, number>> = {}, reasonOf = new Map<string, Excluded>();
  let anon = 0;
  for (const l of leads) {
    const address = email(l.email), e = eligibility(l, kind, !!address && suppressed(address)), key = address || `#${anon++}`;
    if (e.ok) { if (!included.has(key) || included.get(key)!.basis === 'b2b') included.set(key, { lead: l, basis: e.basis }); reasonOf.delete(key); }
    else if (!included.has(key)) reasonOf.set(key, e.reason);
  }
  for (const r of reasonOf.values()) excluded[r] = (excluded[r] || 0) + 1;
  return { included: [...included.values()], excluded };
}
// the footer every message carries, in the recipient's language
const FOOT: Record<Lang, { why: string; optIn: string; b2b: string; osm: string; unsub: string; from: string }> = {
  fr: { why: 'Pourquoi ce message ?', optIn: 'Vous avez accepté de recevoir les e-mails de {shop} le {date}.', b2b: 'Votre activité professionnelle est liée à la couture et nous écrivons aux professionnels au sujet de tissus pour leur travail.', osm: 'Vos coordonnées professionnelles sont publiques sur OpenStreetMap.', unsub: 'Se désinscrire en un clic', from: 'Expéditeur' },
  en: { why: 'Why this message?', optIn: 'You agreed to receive {shop} e-mails on {date}.', b2b: 'Your business is related to sewing and we write to professionals about fabric for their work.', osm: 'Your business contact details are public on OpenStreetMap.', unsub: 'Unsubscribe in one click', from: 'Sender' },
  es: { why: '¿Por qué este mensaje?', optIn: 'Aceptó recibir los correos de {shop} el {date}.', b2b: 'Su actividad profesional está relacionada con la costura y escribimos a profesionales sobre telas para su trabajo.', osm: 'Sus datos profesionales son públicos en OpenStreetMap.', unsub: 'Darse de baja con un clic', from: 'Remitente' },
  de: { why: 'Warum diese Nachricht?', optIn: 'Sie haben am {date} zugestimmt, E-Mails von {shop} zu erhalten.', b2b: 'Ihr Unternehmen hat mit dem Nähen zu tun, und wir schreiben Fachleuten über Stoffe für ihre Arbeit.', osm: 'Ihre geschäftlichen Kontaktdaten sind auf OpenStreetMap öffentlich.', unsub: 'Mit einem Klick abmelden', from: 'Absender' },
  it: { why: 'Perché questo messaggio?', optIn: 'Ha accettato di ricevere le e-mail di {shop} il {date}.', b2b: 'La sua attività professionale riguarda il cucito e scriviamo ai professionisti sui tessuti per il loro lavoro.', osm: 'I suoi recapiti professionali sono pubblici su OpenStreetMap.', unsub: 'Annulla l’iscrizione con un clic', from: 'Mittente' },
  ar: { why: 'لماذا هذه الرسالة؟', optIn: 'وافقتم على تلقي رسائل {shop} بتاريخ {date}.', b2b: 'نشاطكم المهني مرتبط بالخياطة، ونكتب إلى المحترفين بشأن أقمشة لعملهم.', osm: 'بيانات الاتصال المهنية الخاصة بكم منشورة على OpenStreetMap.', unsub: 'إلغاء الاشتراك بنقرة واحدة', from: 'المرسل' },
};
export const footText = (lang: string) => FOOT[langOf(lang) || 'fr'];
/** Why this person receives the message, in their language (shown in every e-mail and kept in the export). */
export function reasonText(l: Pick<Lead, 'consentAt' | 'origin' | 'lang'>, basis: Basis, shop: string, lang = l.lang) {
  const f = footText(lang);
  if (basis === 'opt_in') return f.optIn.replace('{shop}', shop).replace('{date}', (l.consentAt || '').slice(0, 10));
  return l.origin === 'lead_finder' ? `${f.b2b} ${f.osm}` : f.b2b;
}
/** The language a recipient gets: theirs when the campaign has it, French otherwise. */
export const campaignLang = (c: Pick<Campaign, 'subject' | 'body'>, lang: string): Lang => { const l = langOf(lang); return l && c.subject[l]?.trim() && c.body[l]?.trim() ? l : 'fr'; };

/** The e-mail as a recipient reads it (plain text): the campaign's words in their language (French when missing), then
 * why they receive it, who sends it and the one-click unsubscribe link. Never a tracking pixel (CNIL, April 2026). */
export function renderMail(c: Pick<Campaign, 'subject' | 'body'>, lang: string, o: { reason: string; sender: Sender; unsubscribe: string }) {
  const l = campaignLang(c, lang), f = footText(l), colon = l === 'fr' ? ' : ' : ': ', s = o.sender;
  const who = [s.name, s.legalName && !/\[/.test(s.legalName) ? s.legalName : '', s.address && !/\[/.test(s.address) ? s.address : '', s.email].filter(Boolean).join(' · ');
  const footer = [`${f.why} ${o.reason}`.trim(), `${f.from}${colon}${who}`, `${f.unsub}${colon}${o.unsubscribe}`];
  return { lang: l, subject: (c.subject[l] || '').trim(), body: (c.body[l] || '').trim(), footer, text: `${(c.body[l] || '').trim()}\n\n—\n${footer.join('\n')}\n` };
}

// ---------- CSV for Zoho Campaigns (Contacts → Import contacts) ----------
export const ZOHO_HEADERS = ['Contact Email', 'First Name', 'Last Name', 'Company Name', 'Phone', 'City', 'Country', 'Language', 'Consent basis', 'Consent date', 'Consent source', 'Consent wording', 'Why you receive this', 'Unsubscribe link'];
/** RFC 4180 (comma, CRLF, quotes doubled); a cell that a spreadsheet could run as a formula starts with an apostrophe. */
export const toCsv = (rows: (string | number)[][]) => rows.map(r => r.map(c => {
  let s = String(c ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(',')).join('\r\n') + '\r\n';
export function splitName(l: Pick<Lead, 'name' | 'kind' | 'company'>) {
  if (l.kind === 'business') return { first: '', last: '', company: l.company || l.name };
  const [a, ...b] = (l.name.includes('@') ? '' : l.name).split(' ');
  return { first: a || '', last: b.join(' '), company: l.company };
}
