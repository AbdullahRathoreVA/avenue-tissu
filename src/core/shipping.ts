// Delivery: what a parcel weighs, what each delivery service costs the customer, and when delivery is free.
// One module for the basket, the checkout, the simulated back end and the server; the server recomputes every price
// when an order arrives, so a price sent by a browser is never trusted.
// - Prices: a table of service × zone × maximum weight → price paid by the customer, each row valid from a date (the
//   newest row that has started wins). Seeded with La Poste's public « Colissimo en ligne » and Colissimo International
//   prices; the owner edits it.
// - Weight: g/m² × width when both are known, otherwise the owner's estimate per metre (to check), plus packaging.
// - Free delivery: only full-price articles count towards the threshold; articles in an offer or marked down never do.

export const SERVICES = ['home', 'relay', 'home_signature'] as const;
export type Service = typeof SERVICES[number];
/** FR = metropolitan France (Corsica included, Monaco too), OM = French overseas (97x / 98x postcodes), EU = Colissimo's
 * « Union européenne et Suisse » zone, B and C = Colissimo International's zones B (« Europe de l'Est (hors UE, Suisse et
 * Russie), Norvège et Maghreb ») and C (« Autres destinations »), outside the EU (22 Dec 2026). */
export const ZONES = ['FR', 'EU', 'OM', 'B', 'C'] as const;
export type Zone = typeof ZONES[number];
export interface PriceRow { id: string; service: Service; zone: string; maxGrams: number; priceMinor: number; validFrom: string; note?: string }
/** How the threshold is reached: 'full-price-lines' = the full-price articles add up to it (articles on sale never
 * count); 'all-full-price' = the basket reaches it and holds no article on sale at all. The owner picks one. */
export const FREE_RULES = ['full-price-lines', 'all-full-price'] as const;
export type FreeRuleKind = typeof FREE_RULES[number];
export interface FreeRule { on: boolean; thresholdMinor: number; countries: string[]; services: Service[]; rule?: FreeRuleKind }
/** Packaging by parcel size: a padded bag up to `boxFromGrams` of contents, a box above. Absent: `packagingGrams` for every parcel. */
export interface Packaging { bagGrams: number; boxGrams: number; boxFromGrams: number }
export interface DeliverySettings { free: FreeRule; services: Service[]; gramsPerMetre: number; gramsPerPiece: number; packagingGrams: number; packaging?: Packaging }

export const DEFAULT_SETTINGS: DeliverySettings = {
  free: { on: true, thresholdMinor: 8000, countries: ['FR'], services: ['home', 'relay'], rule: 'full-price-lines' },
  services: ['home', 'relay', 'home_signature'],
  // an estimate until the owner weighs a metre of each fabric: g/m² × width replaces it as soon as both are known
  gramsPerMetre: 200, gramsPerPiece: 30, packagingGrams: 150,
};

const EU = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'CH'];
/** Zone B (« Europe de l'Est (hors UE, Suisse et Russie), Norvège et Maghreb »): the countries of it the shop delivers to. */
const ZONE_B = ['MA', 'TN'];
/** Zone C, « autres destinations »: the countries the shop delivers to there. Oman's code is also the overseas zone's name
 * (OM): Oman is priced with zone C's rows, never with own rows (a row « OM » is French overseas). */
const ZONE_C = ['AE', 'JO', 'LB', 'OM', 'QA', 'SA'];
export function zoneOf(country: string, postcode = ''): Zone | null {
  const c = String(country || '').toUpperCase();
  if (c === 'FR') return /^\s*9[78]/.test(postcode) ? 'OM' : 'FR';
  if (c === 'MC') return 'FR';
  return EU.includes(c) ? 'EU' : ZONE_B.includes(c) ? 'B' : ZONE_C.includes(c) ? 'C' : null;
}
/** A country that may have its own price rows (they win over its zone's rows): outside France, never a zone's name. */
const ownRows = (c: string) => [...EU, ...ZONE_B, ...ZONE_C].includes(c) && c !== 'FR' && !(ZONES as readonly string[]).includes(c);

// ---------- seed: La Poste's public prices (https://www.laposte.fr/colissimo-en-ligne/tarifs), euros TTC ----------
const SRC_FR26 = 'La Poste, Colissimo en ligne, tarif public 2026';
const SRC_FR27 = 'La Poste, Colissimo en ligne, tarif public 2027';
const SRC_SIG = 'La Poste 2026 : tarif domicile + option signature 3,30 €';
const SRC_EU26 = 'La Poste, Colissimo International 2026, zone Union européenne et Suisse (avec signature)';
// Colissimo International outside the EU: La Poste's public tariff (https://www.laposte.fr/tarif-colissimo, « Tarifs
// Colissimo international », read on 22 Dec 2026), euros, no French VAT on an export; up to 20 kg, its heaviest band
const SRC_B = (y: number) => `La Poste, Colissimo International ${y}, zone B (laposte.fr/tarif-colissimo, lu le 22/12/2026)`;
const SRC_C = (y: number) => `La Poste, Colissimo International ${y}, zone C (laposte.fr/tarif-colissimo, lu le 22/12/2026)`;
const BANDS_INT = [500, 1000, 2000, 5000, 10000, 15000, 20000];
const band = (prices: number[]): [number, number][] => BANDS_INT.map((g, i) => [g, prices[i]]);
const rows = (service: Service, zone: Zone, validFrom: string, note: string, list: [number, number][]): PriceRow[] =>
  list.map(([maxGrams, priceMinor]) => ({ id: `${service}-${zone}-${maxGrams}-${validFrom}`, service, zone, maxGrams, priceMinor, validFrom, note }));
const HOME_FR_26: [number, number][] = [[250, 549], [500, 759], [750, 929], [1000, 959], [2000, 1119], [5000, 1739], [10000, 2529], [15000, 3199], [30000, 3959]];
export const SEED_PRICES: PriceRow[] = [
  ...rows('home', 'FR', '2026-01-01', SRC_FR26, HOME_FR_26),
  ...rows('relay', 'FR', '2026-01-01', SRC_FR26, [[250, 479], [500, 689], [750, 859], [1000, 889], [2000, 1049], [5000, 1669]]),
  ...rows('home_signature', 'FR', '2026-01-01', SRC_SIG, HOME_FR_26.filter(([g]) => g <= 5000).map(([g, p]) => [g, p + 330])),
  ...rows('home_signature', 'EU', '2026-01-01', SRC_EU26, [[500, 1499], [1000, 1939], [2000, 2219], [5000, 2859], [10000, 4699], [15000, 6799], [20000, 8799], [30000, 8799]]),
  ...rows('home', 'FR', '2027-01-01', SRC_FR27, [[250, 579], [500, 799], [750, 979], [1000, 1009], [2000, 1179]]),
  ...rows('relay', 'FR', '2027-01-01', SRC_FR27, [[250, 509], [500, 729], [750, 909], [1000, 939], [2000, 1109]]),
  ...INTL_PRICES(),
];
/** Zones B and C, 2026 and from 1 January 2027 (seeded into the live table once: worker/delivery.ts seedIntl). */
export function INTL_PRICES(): PriceRow[] {
  return [
    ...rows('home', 'B', '2026-01-01', SRC_B(2026), band([2379, 2839, 3109, 3989, 6609, 8959, 10949])),
    ...rows('home', 'C', '2026-01-01', SRC_C(2026), band([3519, 3919, 5399, 7869, 14899, 21079, 25689])),
    ...rows('home', 'B', '2027-01-01', SRC_B(2027), band([2499, 2979, 3269, 4189, 6949, 9399, 11499])),
    ...rows('home', 'C', '2027-01-01', SRC_C(2027), band([3709, 4129, 5689, 8299, 15699, 22199, 27049])),
  ];
}

// ---------- the shop's own carrier grid: La Poste Expéditions Pro, read in the account on 2 Dec 2026 ----------
// Euros excl. VAT, France to France, one parcel; where a band has sub-bands the upper value is kept so the shop never
// undercharges. The customer pays the price with VAT (delivery follows the sale: × 1.2), rounded to the cent.
const SRC_PRO = 'La Poste Expéditions Pro, grille du compte lue le 2 déc. 2026 : HT × 1,2 (valeur haute de la tranche)';
export const PRO_HT: Record<Service, [number, number][]> = {
  home: [[250, 686], [500, 773], [1000, 935], [2000, 1048], [3000, 1148], [5000, 1353]],
  home_signature: [[250, 790], [500, 877], [1000, 1040], [2000, 1153], [3000, 1254], [5000, 1458]],
  relay: [[250, 481], [500, 499], [1000, 528], [2000, 614], [3000, 721], [5000, 1095]],
};
export const PRO_VALID_FROM = '2026-12-02';
export const withVat = (htMinor: number, vatBp = 2000) => Math.round(htMinor * (10000 + vatBp) / 10000);
export const EXPEDITIONS_PRO_PRICES: PriceRow[] = SERVICES.flatMap(service => PRO_HT[service].map(([maxGrams, ht]) =>
  ({ id: `pro-${service}-FR-${maxGrams}-${PRO_VALID_FROM}`, service, zone: 'FR', maxGrams, priceMinor: withVat(ht), validFrom: PRO_VALID_FROM, note: SRC_PRO })));
/** A padded bag (60 g) up to 1 kg of fabric, a box (250 g) above: the shop's packing, to be weighed by the owners. */
export const PRO_PACKAGING: Packaging = { bagGrams: 60, boxGrams: 250, boxFromGrams: 1000 };
/** A price row's zone: FR, EU, OM, B, C, or the two letters of one country of the EU, B or C zones (its own row set). */
export const isPriceZone = (zone: string) => (ZONES as readonly string[]).includes(zone) || ownRows(zone);

// ---------- prices ----------
/** The rows in force on a day. For each service and zone the newest grid that has started (its rows share one
 * validFrom) replaces the older grids as a whole up to its heaviest band: an old band the new grid does not have (the
 * 2026 public 750 g row inside the Expéditions Pro grid) never survives inside it, so 3 m never cost more than 4 m.
 * Older rows heavier than the newest grid's heaviest band still price heavy parcels. Last, a band dearer than a heavier
 * band of the same service and zone is dropped (the parcel takes the heavier, cheaper band): postage never goes down
 * when the parcel gets heavier, whatever the owner enters. */
export function rowsOn(list: PriceRow[], day: string): PriceRow[] {
  const best = new Map<string, PriceRow>();
  for (const r of list) {
    if (r.validFrom > day) continue;
    const k = `${r.service}|${r.zone}|${r.maxGrams}`, b = best.get(k);
    if (!b || r.validFrom > b.validFrom || (r.validFrom === b.validFrom && r.id > b.id)) best.set(k, r);
  }
  const groups = new Map<string, PriceRow[]>();
  for (const r of best.values()) { const k = `${r.service}|${r.zone}`; groups.set(k, [...(groups.get(k) || []), r]); }
  const out: PriceRow[] = [];
  for (const g of groups.values()) {
    const newest = g.reduce((m, r) => r.validFrom > m ? r.validFrom : m, '');
    const top = Math.max(...g.filter(r => r.validFrom === newest).map(r => r.maxGrams));
    const kept = g.filter(r => r.validFrom === newest || r.maxGrams > top).sort((a, b) => b.maxGrams - a.maxGrams);
    let floor = Infinity;
    for (const r of kept) if (r.priceMinor <= floor) { out.push(r); floor = r.priceMinor; }
  }
  return out;
}
/** The price row for a parcel: the smallest weight band that holds it, among the rows in force that day. */
export function priceRow(list: PriceRow[], service: Service, zone: string, grams: number, day: string): PriceRow | null {
  let hit: PriceRow | null = null;
  for (const r of rowsOn(list, day)) if (r.service === service && r.zone === zone && r.maxGrams >= grams && (!hit || r.maxGrams < hit.maxGrams)) hit = r;
  return hit;
}
/** Lowest price of a service in a zone on a day (for "from …" texts). */
export function fromPrice(list: PriceRow[], zone: string, day: string): number | null {
  const ps = rowsOn(list, day).filter(r => r.zone === zone).map(r => r.priceMinor);
  return ps.length ? Math.min(...ps) : null;
}

// ---------- weight ----------
/** Grams of packaging for a parcel whose contents weigh `contents` grams: bag or box by size, else the flat value. */
export const packagingFor = (contents: number, s: Pick<DeliverySettings, 'packagingGrams' | 'packaging'>) =>
  s.packaging ? (contents <= s.packaging.boxFromGrams ? s.packaging.bagGrams : s.packaging.boxGrams) : s.packagingGrams;
/** weightGm: grams per running metre, weighed by the owner (contract C1); it wins over g/m² × width and over the default. */
export interface WeighLine { unit: 'm' | 'piece'; qty: number; gsm?: number; widthCm?: number; weightGm?: number }
/** Estimated parcel weight in grams (rounded up to 10 g); `estimated` when a line had no g/m² and width. */
export function parcelWeight(lines: WeighLine[], s: Pick<DeliverySettings, 'gramsPerMetre' | 'gramsPerPiece' | 'packagingGrams' | 'packaging'>): { grams: number; estimated: boolean } {
  let g = 0, estimated = false;
  for (const l of lines) {
    const q = Math.max(0, Number(l.qty) || 0);
    if (l.unit === 'piece') { g += s.gramsPerPiece * q; estimated = true; }
    else if ((l.weightGm || 0) > 0) g += (l.weightGm! * q) / 100;
    else if ((l.gsm || 0) > 0 && (l.widthCm || 0) > 0) g += (l.gsm! * l.widthCm! * q) / 10000;
    else { g += (s.gramsPerMetre * q) / 100; estimated = true; }
  }
  g += packagingFor(g, s);
  return { grams: Math.max(10, Math.ceil(g / 10) * 10), estimated };
}

// ---------- free delivery ----------
/** A line counts as "on sale" when an offer applies to it or it is marked down by hand. */
export const onSale = (p: { priceMinor: number; compareAtMinor?: number; offer?: unknown }) => !!p.offer || (p.compareAtMinor || 0) > p.priceMinor;
/** What counts towards free delivery: the full-price lines only. */
export const fullPriceTotal = (lines: { totalMinor: number; onSale?: boolean }[]) => lines.reduce((s, l) => s + (l.onSale ? 0 : l.totalMinor), 0);
/** The amount compared with the free-delivery threshold under the owner's rule: the full-price lines, or the whole
 * basket when no line is on sale (0 as soon as one is, under 'all-full-price'). */
export function freeBase(lines: { totalMinor: number; onSale?: boolean }[], rule: FreeRuleKind = 'full-price-lines'): number {
  if (rule === 'all-full-price') return lines.some(l => l.onSale) ? 0 : lines.reduce((s, l) => s + l.totalMinor, 0);
  return fullPriceTotal(lines);
}
/** Whether the free-delivery rule covers this destination and service (whatever the basket). */
export function freeCovers(s: DeliverySettings, country: string, postcode: string, service: Service): boolean {
  const z = zoneOf(country, postcode);
  return s.free.on && s.free.thresholdMinor > 0 && !!z && z !== 'OM' && s.free.countries.includes(String(country).toUpperCase()) && s.free.services.includes(service);
}
export const isFree = (s: DeliverySettings, country: string, postcode: string, service: Service, fullPriceMinor: number, ok = true) =>
  ok && freeCovers(s, country, postcode, service) && fullPriceMinor >= s.free.thresholdMinor;
/** Full-price amount still missing for free delivery (0 once reached). */
export const freeMissing = (s: DeliverySettings, fullPriceMinor: number) => Math.max(0, s.free.thresholdMinor - Math.max(0, fullPriceMinor));
/** The free-delivery rule in the shop's words, for the help page and the advisors (views/site.ts helpPage, core/concierge.ts,
 * worker/chat.ts rulesText): the rule the basket applies (freeCovers, freeBase) from the owner's settings, its condition
 * (items on sale never count) and the services it covers when not all of them; '' when it is off or not for France (the
 * words name France, as the checkout's note does). Never « prix normal » (CHRISTMAS_PRICE.md §3). `intl` formats the
 * amount (« 80 € »), `sep` joins the services. */
export function freeWords(s: DeliverySettings | undefined, t: (k: string, v?: Record<string, string>) => string, intl: string, sep = ', '): string {
  const set = s || DEFAULT_SETTINGS, f = set.free, on = f.services.filter(x => set.services.includes(x));
  if (!f.on || !(f.thresholdMinor > 0) || !f.countries.includes('FR') || !on.length) return '';
  const digits = f.thresholdMinor % 100 ? 2 : 0;
  const total = new Intl.NumberFormat(intl, { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(f.thresholdMinor / 100);
  const line = t(f.rule === 'all-full-price' ? 'c.policyFreeAll' : 'c.policyFree', { total });
  return on.length < set.services.length ? `${line} ${t('c.policyFreeOn', { list: on.map(x => t(`co.ship.${x}`)).join(sep) })}` : line;
}

// ---------- the options shown at checkout and charged by the server ----------
export interface DeliveryOption { service: Service; priceMinor: number; regularMinor: number; free: boolean; maxGrams: number; zone: Zone }
/** fullPriceMinor: the amount that counts towards free delivery, from `freeBase()` under the owner's rule. */
export interface Quote { country: string; postcode?: string; grams: number; fullPriceMinor: number; ok?: boolean; day: string }
export function deliveryOptions(q: Quote, s: DeliverySettings, list: PriceRow[]): DeliveryOption[] {
  const zone = zoneOf(q.country, q.postcode);
  if (!zone) return [];
  const out: DeliveryOption[] = [];
  for (const service of s.services) {
    // a country's own rows (zone = its two letters) win over the zone's rows, service by service (never in France, nor for
    // Oman, whose code names the overseas zone)
    const own = String(q.country || '').toUpperCase(), day = rowsOn(list, q.day);
    const row = zone !== 'FR' && zone !== 'OM' && ownRows(own) && day.some(r => r.service === service && r.zone === own) ? priceRow(list, service, own, q.grams, q.day) : priceRow(list, service, zone, q.grams, q.day);
    if (!row) continue;
    const free = isFree(s, q.country, q.postcode || '', service, q.fullPriceMinor, q.ok !== false);
    out.push({ service, priceMinor: free ? 0 : row.priceMinor, regularMinor: row.priceMinor, free, maxGrams: row.maxGrams, zone });
  }
  return out;
}
export const quoteFor = (service: string, q: Quote, s: DeliverySettings, list: PriceRow[]) => deliveryOptions(q, s, list).find(o => o.service === service) || null;

// ---------- owner input, checked (the server never stores anything outside these bounds) ----------
const int = (v: unknown, min: number, max: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const isService = (v: unknown): v is Service => (SERVICES as readonly string[]).includes(String(v));
export function cleanSettings(v: unknown, countries: string[]): DeliverySettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<DeliverySettings> & { free?: Partial<FreeRule> };
  const f = (o.free && typeof o.free === 'object' ? o.free : {}) as Partial<FreeRule>;
  const list = (x: unknown) => (Array.isArray(x) ? x : []);
  const services = [...new Set(list(o.services).filter(isService))];
  return {
    free: {
      on: f.on === undefined ? DEFAULT_SETTINGS.free.on : f.on === true,
      thresholdMinor: int(f.thresholdMinor, 0, 1_000_000, DEFAULT_SETTINGS.free.thresholdMinor),
      countries: f.countries === undefined ? [...DEFAULT_SETTINGS.free.countries] : [...new Set(list(f.countries).map(c => String(c).toUpperCase()).filter(c => countries.includes(c)))],
      services: f.services === undefined ? [...DEFAULT_SETTINGS.free.services] : [...new Set(list(f.services).filter(isService))],
      rule: (FREE_RULES as readonly string[]).includes(String(f.rule)) ? f.rule as FreeRuleKind : DEFAULT_SETTINGS.free.rule,
    },
    // at least one service always stays on, or the checkout could never deliver anything
    services: o.services === undefined ? [...DEFAULT_SETTINGS.services] : services.length ? services : ['home'],
    gramsPerMetre: int(o.gramsPerMetre, 1, 5000, DEFAULT_SETTINGS.gramsPerMetre),
    gramsPerPiece: int(o.gramsPerPiece, 0, 5000, DEFAULT_SETTINGS.gramsPerPiece),
    packagingGrams: int(o.packagingGrams, 0, 5000, DEFAULT_SETTINGS.packagingGrams),
    ...(o.packaging && typeof o.packaging === 'object' ? { packaging: { bagGrams: int(o.packaging.bagGrams, 0, 5000, PRO_PACKAGING.bagGrams), boxGrams: int(o.packaging.boxGrams, 0, 5000, PRO_PACKAGING.boxGrams), boxFromGrams: int(o.packaging.boxFromGrams, 0, 30000, PRO_PACKAGING.boxFromGrams) } } : {}),
  };
}
/** A price row typed by the owner, or null when it does not make sense. */
export function cleanRow(v: unknown): Omit<PriceRow, 'id'> | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const service = String(o.service), zone = String(o.zone).toUpperCase(), validFrom = String(o.validFrom || '');
  const maxGrams = Number(o.maxGrams), priceMinor = Number(o.priceMinor);
  if (!isService(service) || !isPriceZone(zone) || !/^\d{4}-\d{2}-\d{2}$/.test(validFrom) || Number.isNaN(Date.parse(validFrom))) return null;
  if (!Number.isInteger(maxGrams) || maxGrams < 10 || maxGrams > 50000 || !Number.isInteger(priceMinor) || priceMinor < 0 || priceMinor > 100000) return null;
  const note = String(o.note ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return { service, zone, maxGrams, priceMinor, validFrom, ...(note ? { note } : {}) };
}

/** What the shop needs to price delivery itself (never the sender's details). */
/** confirmed (contract C2): the owner ticked "delivery prices confirmed"; absent means false, and the shop shows no postage figure outside the basket and checkout. */
export interface PublicDelivery { settings: DeliverySettings; prices: PriceRow[]; confirmed?: boolean }
export const DEFAULT_DELIVERY: PublicDelivery = { settings: DEFAULT_SETTINGS, prices: SEED_PRICES };
/** The public delivery configuration as the server sent it, checked again (a broken answer falls back to the defaults). */
export function cleanPublic(v: unknown, countries: string[]): PublicDelivery {
  const o = (v && typeof v === 'object' ? v : {}) as { settings?: unknown; prices?: unknown };
  const prices = (Array.isArray(o.prices) ? o.prices : []).slice(0, 500).flatMap(r => {
    const c = cleanRow(r), id = String((r as { id?: unknown })?.id ?? '');
    return c && /^[\w.-]{1,80}$/.test(id) ? [{ id, ...c }] : [];
  });
  return prices.length ? { settings: cleanSettings(o.settings, countries), prices, ...((o as { confirmed?: unknown }).confirmed === true ? { confirmed: true } : {}) } : DEFAULT_DELIVERY;
}

// ---------- a basket's delivery: the same sum in the checkout and on the server ----------
/** A priced basket line: what it weighs (unit, quantity, g/m² and width when known), its price today and whether an
 * offer or a markdown applies to it. */
export interface BasketLine extends WeighLine { totalMinor: number; onSale?: boolean }
/** The parcel's weight, the amount that counts towards free delivery under the owner's rule, and the options with
 * their prices for a destination on a day. `ok` false (a line that cannot be ordered) never gets free delivery. */
export function basketDelivery(lines: BasketLine[], dest: { country: string; postcode?: string }, day: string, cfg: PublicDelivery, ok = true) {
  const { grams, estimated } = parcelWeight(lines, cfg.settings);
  const fullPriceMinor = freeBase(lines, cfg.settings.free.rule);
  const options = deliveryOptions({ country: dest.country, postcode: dest.postcode, grams, fullPriceMinor, ok, day }, cfg.settings, cfg.prices);
  return { grams, estimated, fullPriceMinor, options, missingMinor: freeMissing(cfg.settings, fullPriceMinor) };
}

// ---------- several price rows pasted at once (a spreadsheet's lines, or a carrier's grid) ----------
const SERVICE_WORDS: [RegExp, Service][] = [[/sign/i, 'home_signature'], [/relais|relay|retrait|pickup|point/i, 'relay'], [/dom|home/i, 'home']];
const ZONE_WORDS: [RegExp, Zone][] = [[/^(fr|france|m[ée]tropole)/i, 'FR'], [/^(eu|ue|europe|union)/i, 'EU'], [/^(om|dom|outre)/i, 'OM'], [/^zone\s*b$/i, 'B'], [/^zone\s*c$/i, 'C']];
/** One pasted line as a price row: columns split by tabs, semicolons or « | » (or by spaces, the note last): service
 * (home, relay, home_signature, or the words Domicile, Point relais, Signature), zone (FR, EU, OM, or France, Europe,
 * Outre-mer), up to (grams, or « 1,5 kg »), price in euros (« 8,23 » or « 8.23 € »), from (2026-12-02 or 02/12/2026),
 * and a note. Null when the line is not a row. */
export function priceLine(line: string): Omit<PriceRow, 'id'> | null {
  const text = String(line ?? '').trim();
  if (!text) return null;
  const cells = /[\t;|]/.test(text) ? text.split(/\s*[\t;|]\s*/) : (() => { const w = text.split(/\s+/); return [...w.slice(0, 5), w.slice(5).join(' ')]; })();
  if (cells.length < 5) return null;
  const service = (SERVICES as readonly string[]).includes(cells[0]) ? cells[0] : SERVICE_WORDS.find(([re]) => re.test(cells[0]))?.[1];
  const zone = (ZONES as readonly string[]).includes(cells[1].toUpperCase()) ? cells[1].toUpperCase() : ZONE_WORDS.find(([re]) => re.test(cells[1]))?.[1];
  const w = /^(\d+(?:[.,]\d+)?)\s*(kg|g)?$/i.exec(cells[2].replace(/\s/g, ''));
  const grams = w ? Math.round(Number(w[1].replace(',', '.')) * (/kg/i.test(w[2] || '') ? 1000 : 1)) : NaN;
  const pr = /^(\d+(?:[.,]\d{1,2})?)\s*€?$/.exec(cells[3].replace(/\s/g, ''));
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cells[4]) || /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cells[4]);
  const validFrom = !d ? '' : d[1].length === 4 ? `${d[1]}-${d[2]}-${d[3]}` : `${d[3]}-${d[2]}-${d[1]}`;
  return cleanRow({ service, zone, maxGrams: grams, priceMinor: pr ? Math.round(Number(pr[1].replace(',', '.')) * 100) : NaN, validFrom, note: cells.slice(5).join(' ') });
}
/** Every line of a paste: the rows understood, and the numbers of the lines that were not (a header line is skipped). */
export function priceLines(text: string): { rows: Omit<PriceRow, 'id'>[]; bad: number[] } {
  const rows: Omit<PriceRow, 'id'>[] = [], bad: number[] = [];
  String(text ?? '').split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    const r = priceLine(l);
    if (r) rows.push(r); else if (i > 0 || /\d/.test(l)) bad.push(i + 1);
  });
  return { rows, bad };
}

/** The owner's tick « delivery prices are confirmed » as it is kept: { on: true, at } from the back office (worker/delivery.ts),
 * and the older shapes true and { confirmed: true }. Anything else is not a tick. */
export const tickOn = (v: unknown): boolean => v === true || (!!v && typeof v === 'object' && ((v as { on?: unknown }).on === true || (v as { confirmed?: unknown }).confirmed === true));
