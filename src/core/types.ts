// Shared data shapes. Money is always an integer in minor units (cents).
// Length is always an integer in centimetres; for unit 'piece' the same
// fields count pieces.

export type Lang = 'fr' | 'en' | 'es' | 'de' | 'it' | 'ar';
export type L10n = Partial<Record<Lang, string>>;
export type Unit = 'm' | 'piece';
export type Opacity = 'opaque' | 'semi' | 'sheer';
export type Direction = 'none' | 'one-way' | 'nap';
export type Costing = 'roll' | 'fifo' | 'wac';

export interface Variant { id: string; sku: string; colour: string; hex: string; hex2?: string; colourNo?: string; /** A colourway priced apart from its product (real catalogue). */ priceMinor?: number; /** its normal price while a plain lower price applies */ normalMinor?: number }

export interface ProductCore {
  id: string; type: string; material: string; construction: 'woven' | 'knit' | 'lace' | 'notion';
  composition: [string, number][]; widthCm: number; gsm: number; stretchPct: number; stretchWay: 0 | 2 | 4;
  opacity: Opacity; drape: number; sheen: number; pattern: string; motif: string; scaleCm: number; repeatCm: number; direction: Direction;
  priceMinor: number; compareAtMinor?: number; lowest30Minor?: number;
  /** While a plain lower price applies (core/xmas.ts): the normal price it replaces (never shown) and its last day. */ normalMinor?: number; priceUntil?: string;
  unit: Unit; incCm: number; minCm: number; pieceCm?: number;
  uses: string[]; seasons: string[]; care: string[]; origin?: string; certifications: string[];
  collections: string[]; isNew?: boolean; core?: boolean; status: 'published' | 'draft' | 'archived';
  /** Sold out but coming back: stays on the site, cannot be ordered. */ comingBack?: boolean;
  /** The supplier's design number written on the roll (private). */ designNo?: string;
  name: L10n; editorial: L10n; reviewed: Lang[]; createdAt: string;
  variants: Variant[];
}
export interface ProductPrivate extends ProductCore {
  costMinor: number; supplierId: string; keywords: string; notes?: string; seoTitle?: L10n; seoDesc?: L10n;
}
/** A picture of one colourway: a real photo, a model picture (kind ai-*, shown as "Sewing idea"), or (sample fabrics only) the drawn swatch ('drawing').
 * `thumb` is a smaller copy for cards and lists; `swatch` a small square of the real fabric for colour pickers. */
export interface MediaItem {
  src: string; w: number; h: number; kind: 'photo' | 'drawing' | 'idea-model' | 'idea-fabric' | 'idea-detail' | 'idea-alt' | 'idea-hybrid'; alt?: L10n;
  thumb?: { src: string; w: number; h: number }; swatch?: { src: string; w: number; h: number };
  /** The garment a model image shows (contract C1): the shop's "Voir en" choice. Only on kind 'idea-model'. */
  garment?: GarmentTag;
  /** A larger copy for the full-screen viewer (up to 2000 px, only when the source is bigger than the page picture). */
  zoom?: { src: string; w: number; h: number };
  /** Real fabrics: the flat fabric as a seamless tile at TILE_PX_PER_CM (src/core/tryon.ts), worn by the 3D dress form;
   *  never shown as a picture. */
  tile?: { src: string; w: number; h: number };
}
/** The four garments of "Voir en" and "Idéal pour"; 'blouse' is the use 'top' (shown as "Blouse et chemise"). */
export type Garment = 'dress' | 'skirt' | 'blouse' | 'trousers';
/** What a model picture shows (contract C1): a Studio garment, or a camisole (a shameez: poplin makes only that, Abdullah
 * 18 Dec 2026), which the Studio, the cut lengths and « Voir en » count as the top family ('blouse'). */
export type GarmentTag = Garment | 'camisole';
export interface PublicVariant extends Variant { maxCm: number; totalCm: number; stock: 'in' | 'low' | 'out'; colourName?: L10n; media?: MediaItem[]; isDefault?: boolean }
export interface ProductPublic extends Omit<ProductCore, 'variants'> {
  variants: PublicVariant[]; offer?: { id: string; pct: number };
  /** In Déstockage (core/clearance.ts): its clearance price, the colours it applies to (absent: all), and the prices it had
   * before (`regular`, and `vreg` per colour priced apart: 0 = none of its own), so a page baked during it gives them back. */
  clearance?: { minor: number; colours?: string[]; regular: number; vreg?: Record<string, number> };
  /** Real catalogue (owner's fabrics, from D1) or sample fabrics (the demo catalogue, behind the samplesOnShop switch). */
  real?: true; sample?: true; ref?: string; cover?: 'model' | 'photo'; defaultVariant?: string;
  /** Composition as stated, not yet verified: no fibre percentages are shown. */ compositionConfirmed?: boolean;
  careNote?: string; collection?: string; designId?: string;
  /** The fabric family (core/fabric-family.ts): a known key, or one staff added (then familyName is what they typed). */ family?: string; familyName?: string;
  /** Grams per running metre as the owner weighed it (contract C1); absent when unknown. */
  weightGm?: number;
}

export interface Roll {
  id: string; productId: string; variantId: string; initialCm: number; remainingCm: number; reservedCm: number;
  costPerM: number; receivedAt: string; dyeLot: string; purchaseId?: string;
  status: 'available' | 'remnant' | 'quarantine' | 'damaged' | 'returned';
}

export interface Supplier { id: string; name: string; contact: string; email: string; phone: string; address: string; currency: 'EUR'; terms: string; notes: string }
export interface PurchaseLine { productId: string; variantId: string; rolls: number[]; unitCostMinor: number }
export interface Purchase {
  id: string; supplierId: string; invoiceNo: string; date: string; dueDate: string; status: 'ordered' | 'received' | 'cancelled';
  lines: PurchaseLine[]; extrasMinor: number; vatMinor: number; netMinor: number; grossMinor: number; paidMinor: number;
  attachment: boolean; notes: string; entryId?: string;
}
export interface Payment { id: string; supplierId: string; date: string; amountMinor: number; method: string; ref: string; idemKey: string; alloc: { purchaseId: string; amountMinor: number }[]; entryId: string; by: string; reversed?: boolean; note: string }
export interface Credit { id: string; supplierId: string; date: string; amountMinor: number; vatMinor: number; reason: string; purchaseId?: string; entryId: string; by: string }

export type Consent = 'opted_in' | 'soft_opt_in' | 'none' | 'withdrawn';
export interface Customer {
  id: string; name: string; email: string; country: string; lang: Lang; currency: string; createdAt: string; account: boolean;
  marketing: { status: Consent; at: string; source: string; wording: string };
  source: string; addresses: { line1: string; postcode: string; city: string; country: string }[]; deleted?: boolean;
}
export interface OrderLine { productId: string; variantId: string; sku: string; name: string; unit: Unit; qty: number; unitPriceMinor: number; totalMinor: number; cogsMinor: number; picks: { rollId: string; qty: number }[]; split: boolean }
export interface Order {
  id: string; number: string; customerId: string | null; email: string; date: string; lang: Lang; displayCurrency: string; fxMicro: number;
  country: string; lines: OrderLine[]; subtotalMinor: number; discountMinor: number; shippingMinor: number; vatMinor: number; vatBp: number; totalMinor: number;
  shippingMethod: string; status: 'paid' | 'preparing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded' | 'partially_refunded';
  refundedMinor: number; attribution: { source: string; medium: string; campaign: string; channel: string }; demo: true;
  history: { at: string; status: string; by: string; note?: string }[]; tracking?: string;
  shipTo?: { name: string; address: string; postcode: string; city: string; country: string; phone: string }; payMethod?: string;
}
export interface Expense { id: string; date: string; category: 'ads' | 'packaging' | 'shipping' | 'fees' | 'software' | 'other'; amountMinor: number; vatMinor: number; note: string; entryId: string }

export type Acct = 'bank' | 'inventory' | 'vat_in' | 'ap' | 'vat_out' | 'equity' | 'sales' | 'shipping_income' | 'discounts' | 'refunds' |
  'cogs' | 'shipping_cost' | 'packaging' | 'fees' | 'ads' | 'software' | 'other' | 'shrinkage';
export interface EntryLine { a: Acct; dr: number; cr: number; party?: string }
export interface Entry {
  id: string; date: string; memo: string; kind: 'opening' | 'purchase' | 'payment' | 'credit' | 'sale' | 'cogs' | 'fee' | 'refund' | 'expense' | 'writeoff' | 'adjustment';
  refId: string; lines: EntryLine[]; by: string; at: string; reverses?: string; reversedBy?: string;
}
export interface Period { month: string; status: 'open' | 'closed'; closedAt?: string; closedBy?: string; snapshot?: unknown; notes: string[] }

export interface AuditEvent { at: string; actor: string; role: string; action: string; target: string; details: string }
export interface Approval { id: string; at: string; kind: string; title: string; risk: string; proposed: string; why: string; status: 'pending' | 'approved' | 'rejected'; decidedBy?: string; decidedAt?: string; auto: boolean }
export interface Ticket { id: string; at: string; customerId: string | null; email: string; subject: string; body: string; status: 'open' | 'answered' | 'closed'; channel: string }
export interface Campaign { id: string; name: string; kind: 'similar_products' | 'newsletter'; segment: string; subject: L10n; body: L10n; status: 'draft' | 'scheduled' | 'sent_demo'; scheduledFor?: string; createdAt: string; results?: { sent: number; opens: number; clicks: number; orders: number } }
export interface ContentItem { id: string; date: string; platform: 'instagram' | 'facebook' | 'tiktok' | 'pinterest'; format: string; title: string; caption: string; status: 'idea' | 'draft' | 'approved' | 'published_ref'; productIds: string[] }
export interface AnalyticsDay {
  date: string; sessions: number; users: number; newUsers: number; pageViews: number; productViews: number; searches: number;
  addToCart: number; checkouts: number; orders: number; revenueMinor: number;
  bySource: Record<string, number>; byCountry: Record<string, number>; byDevice: Record<string, number>;
}
export interface AdMonth { month: string; campaign: string; spendMinor: number; impressions: number; clicks: number; orders: number; revenueMinor: number }
export interface LiveEvent { at: string; kind: string; label: string; path: string; valueMinor?: number; consent: string; channel: string; team: boolean }
export interface Collection {
  id: string; name: L10n; active: boolean; from?: string; to?: string; order: number; productIds: string[]; nav: boolean;
  // an offer: a discount for the whole offer, by material or hand-picked, core fabrics left out, a % per fabric, best items first
  /** A sale the owner set on the server (core/pricing.ts): the only offers that reach the real fabrics. */
  real?: boolean;
  /** A plain lower price (core/xmas.ts, the Christmas price): no crossed-out price, no percentage, no label; `markupPct` gives
   * the entered price back from the normal one. */
  plain?: boolean; markupPct?: number;
  /** The Déstockage (core/clearance.ts): per real fabric, the price shoppers pay per metre, the colours it applies to (absent:
   * the whole fabric) and the earlier price, only when the 30-day rule allows it to be crossed out. Wins over every offer. */
  clearance?: Record<string, { minor: number; colours?: string[]; was?: number }>;
  discountPct?: number; scope?: 'all' | 'materials' | 'manual'; materials?: string[]; excludeCore?: boolean; perProduct?: Record<string, number>; featured?: string[];
}

export interface Settings {
  freeShippingMinor?: number;
  costing: Costing; vatBp: number; lowStockCm: number; remnantCm: number; accountRequired: boolean; baseCurrency: 'EUR';
  feePct: number; feeFixedMinor: number; packagingMinor: number; shipCostMinor: number; newDays?: number;
}
export interface DB {
  version: number; seededAt: string; settings: Settings;
  products: ProductPrivate[]; rolls: Roll[]; suppliers: Supplier[]; purchases: Purchase[]; payments: Payment[]; credits: Credit[];
  customers: Customer[]; orders: Order[]; expenses: Expense[]; journal: Entry[]; periods: Period[];
  campaigns: Campaign[]; content: ContentItem[]; tickets: Ticket[]; approvals: Approval[]; audit: AuditEvent[];
  analytics: AnalyticsDay[]; live: LiveEvent[]; ads: AdMonth[]; collections: Collection[];
  site: { announcement: L10n; featured: string[]; contactEmail: string };
  seq: Record<string, number>;
}
