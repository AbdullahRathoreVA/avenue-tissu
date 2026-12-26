// DEMO BUSINESS HISTORY (1 June to 29 November 2026). Every figure is produced by running the real
// business logic (purchases, cuts, orders, payments, refunds), so stock, ledger, supplier balances and
// reports agree with each other by construction. Names and e-mails are fictional (example.com).
import type { DB, ProductPrivate, Lang, Customer, AnalyticsDay } from '../core/types.ts';
import { emptyDb } from '../core/db.ts';
import * as B from '../core/books.ts';
import { market } from '../config/markets.ts';
import { channelOf } from '../core/tracking.ts';
import { totalFree, rollsOf } from '../core/inventory.ts';
import { vatOfGross } from '../core/money.ts';

export const DEMO_TODAY = '2026-11-29';
/** The « Nouveautés » collection: the fabrics marked new. The only collection of a production build (scripts/build.ts). */
export const newIn = () => ({ id: 'nouveautes', name: { fr: 'Nouveautés', en: 'New in', es: 'Novedades', de: 'Neuheiten', it: 'Novità', ar: 'وصل حديثًا' }, active: true, order: 1, productIds: [] as string[], nav: true });
const START = '2026-06-01';
function prng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const days = (a: string, b: string) => { const out: string[] = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };

const FIRST = ['Camille', 'Léa', 'Chloé', 'Manon', 'Inès', 'Sarah', 'Julie', 'Emma', 'Clara', 'Lucie', 'Anaïs', 'Mathilde', 'Pauline', 'Laura', 'Marion', 'Élodie', 'Céline', 'Nadia', 'Yasmine',
  'Amina', 'Sofia', 'Nora', 'Claire', 'Sophie', 'Isabelle', 'Nathalie', 'Hélène', 'Agnès', 'Aurélie', 'Justine', 'Margaux', 'Zoé', 'Alice', 'Louise', 'Jeanne', 'Thomas', 'Karim', 'Lucas'];
const ABROAD: [string, Lang, string][] = [['Lotte', 'fr', 'BE'], ['Anke', 'de', 'DE'], ['Hannah', 'de', 'DE'], ['Lucía', 'es', 'ES'], ['Carmen', 'es', 'ES'], ['Giulia', 'it', 'IT'], ['Chiara', 'it', 'IT'],
  ['Sanne', 'en', 'NL'], ['Mariana', 'es', 'PT'], ['Aoife', 'en', 'IE'], ['Élise', 'fr', 'LU'], ['Manon', 'fr', 'BE']];
const SOURCES: [string, string, number][] = [['instagram', 'social', 26], ['facebook', 'social', 13], ['google', 'organic', 21], ['', '', 17], ['tiktok', 'social', 7], ['newsletter', 'email', 6], ['pinterest', 'social', 4], ['blog-couture.example', 'referral', 3], ['chatgpt.com', 'ai', 3]];
const pickW = <T>(r: () => number, items: T[], w: (x: T) => number) => { const tot = items.reduce((s, x) => s + w(x), 0); let k = r() * tot; for (const x of items) { k -= w(x); if (k <= 0) return x; } return items[items.length - 1]; };
const QTY: Record<string, number[]> = { dress: [220, 250, 270, 300], top: [120, 150, 160], trousers: [220, 240], skirt: [130, 150, 200], evening: [250, 300, 350], kids: [80, 100, 120],
  curtains: [450, 520, 600, 800], cushions: [100, 120, 150], upholstery: [300, 400], tablecloth: [200, 250, 300], bags: [70, 100], coat: [250, 300], beginner: [100, 150, 200] };

export function seedDb(catalog: ProductPrivate[]): DB {
  const r = prng(20261129);
  const db = emptyDb({ feePct: 150, feeFixedMinor: 25, shipCostMinor: 520, freeShippingMinor: 8000, costing: 'roll' });
  db.products = structuredClone(catalog);
  db.suppliers = [
    ['S1', 'Démo · Fournisseur Cotons', '30 jours fin de mois'], ['S2', 'Démo · Fournisseur Lins et Soies', '30 jours'], ['S3', 'Démo · Fournisseur Ameublement et Soirée', '45 jours'],
    ['S4', 'Démo · Fournisseur Mailles et Viscoses', '30 jours'], ['S5', 'Démo · Fournisseur Mercerie', 'comptant'],
  ].map(([id, name, terms], i) => ({ id, name, contact: `Contact fictif ${i + 1}`, email: `commandes@fournisseur-${id.toLowerCase()}.example`, phone: `+33 0 00 00 00 0${i + 1}`,
    address: 'Adresse fictive (démo)', currency: 'EUR' as const, terms, notes: 'Fournisseur fictif pour la démonstration.' }));
  B.openBooks(db, START, 1_200_000, 'seed');

  // ---------- stock arrivals: first delivery when the product is created, restocks when stock runs low ----------
  const receive = (date: string, items: ProductPrivate[], restock = false) => {
    const bySup = new Map<string, ProductPrivate[]>();
    for (const p of items) bySup.set(p.supplierId, [...(bySup.get(p.supplierId) || []), p]);
    for (const [sid, ps] of bySup) {
      const lines = ps.flatMap(p => p.variants.map(v => ({
        productId: p.id, variantId: v.id, unitCostMinor: p.costMinor,
        rolls: p.unit === 'piece' ? [p.pieceCm ? 12 + Math.floor(r() * 10) : 40 + Math.floor(r() * 40)] : Array.from({ length: restock ? 1 : 1 + Math.floor(r() * 2) }, () => (12 + Math.floor(r() * 14)) * 100),
      })));
      const n = db.purchases.length + 1;
      B.savePurchase(db, { supplierId: sid, invoiceNo: `F-${date.replace(/-/g, '').slice(2)}-${String(n).padStart(3, '0')}`, date, dueDate: addDays(date, 30),
        extrasMinor: 1800 + Math.floor(r() * 3200), lines, attachment: r() > 0.08, notes: restock ? 'Réassort' : 'Première livraison' }, 'seed');
    }
  };
  // ---------- customers ----------
  const customers: Customer[] = [];
  const newCustomer = (date: string): Customer => {
    const abroad = r() < 0.2 ? ABROAD[Math.floor(r() * ABROAD.length)] : null;
    const first = abroad ? abroad[0] : FIRST[Math.floor(r() * FIRST.length)];
    const initial = 'ABCDEFGHJKLMNPRSTV'[Math.floor(r() * 18)];
    const id = B.nextId(db, 'C');
    const ascii = first.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const roll = r();
    const src = pickW(r, SOURCES, s => s[2]);
    const c: Customer = {
      id, name: `${first} ${initial}.`, email: `${ascii}.${initial.toLowerCase()}${id.slice(2)}@example.com`, country: abroad ? abroad[2] : 'FR', lang: abroad ? abroad[1] : 'fr',
      currency: 'EUR', createdAt: date, account: r() < 0.45,
      marketing: roll < 0.35 ? { status: 'opted_in', at: date, source: 'checkout_checkbox', wording: 'co.marketing v1' }
        : roll < 0.75 ? { status: 'soft_opt_in', at: date, source: 'existing_customer_notice', wording: 'Information + opposition au moment de la commande (v1)' }
        : roll < 0.8 ? { status: 'withdrawn', at: addDays(date, 20), source: 'unsubscribe_link', wording: '' } : { status: 'none', at: date, source: 'checkout', wording: '' },
      source: channelOf({ source: src[0], medium: src[1] }), addresses: [{ line1: 'Adresse fictive', postcode: abroad ? '0000' : '75000', city: 'Ville fictive', country: abroad ? abroad[2] : 'FR' }],
    };
    customers.push(c); db.customers.push(c);
    return c;
  };
  // ---------- day by day ----------
  const live = (date: string) => db.products.filter(p => p.createdAt <= date && p.status === 'published');
  const received = new Set<string>();
  const analytics: AnalyticsDay[] = [];
  for (const date of days(START, DEMO_TODAY)) {
    const fresh = live(date).filter(p => !received.has(p.id));
    if (fresh.length) { receive(date, fresh); fresh.forEach(p => received.add(p.id)); }
    if (date.endsWith('-15') || date.endsWith('-01')) {
      const low = live(date).filter(p => p.variants.some(v => totalFree(rollsOf(db.rolls, p.id, v.id)) < (p.unit === 'm' ? 600 : 10)));
      if (low.length) receive(date, low, true);
    }
    const month = Number(date.slice(5, 7)), dayIndex = days(START, date).length;
    const mean = 0.35 + dayIndex / 170 + (date.slice(5) >= '11-20' ? 0.6 : 0);
    let n = 0; for (let k = 0; k < 6; k++) if (r() < mean / 6) n++;
    const summer = month <= 8, winter = month >= 10;
    let dayRevenue = 0, dayOrders = 0;
    for (let k = 0; k < n; k++) {
      const repeat = customers.length > 10 && r() < 0.28;
      const c = repeat ? customers[Math.floor(r() * customers.length)] : newCustomer(date);
      const m = market(c.country)!;
      const pool = live(date).filter(p => p.material !== 'notions');
      const lines = [];
      const count = 1 + (r() < 0.35 ? 1 : 0) + (r() < 0.1 ? 1 : 0);
      for (let j = 0; j < count; j++) {
        const p = pickW(r, pool, x => (x.seasons.includes('summer') ? (summer ? 3 : 0.6) : 1) * (x.seasons.includes('winter') ? (winter ? 3 : 0.5) : 1) * (x.isNew ? 1.4 : 1) * (x.priceMinor > 3000 ? 0.4 : 1));
        const v = p.variants[Math.floor(r() * p.variants.length)];
        const use = p.uses[Math.floor(r() * p.uses.length)] || 'top';
        const qty = p.unit === 'piece' ? 1 + Math.floor(r() * 2) : (QTY[use] || [150])[Math.floor(r() * (QTY[use] || [150]).length)];
        const free = totalFree(rollsOf(db.rolls, p.id, v.id));
        if (free >= qty && !lines.some(l => l.variantId === v.id)) lines.push({ productId: p.id, variantId: v.id, qty, split: qty > 400 });
      }
      if (r() < 0.3) { const notion = live(date).filter(p => p.material === 'notions')[Math.floor(r() * 2)]; if (notion) lines.push({ productId: notion.id, variantId: notion.variants[Math.floor(r() * notion.variants.length)].id, qty: 1 + Math.floor(r() * 2) }); }
      if (!lines.length) continue;
      const method = m.methods[r() < 0.55 ? 0 : 1];
      const priced = B.priceLines(db, lines);
      if (!priced.ok) continue;
      const src = pickW(r, SOURCES, s => s[2]);
      const paidAds = month >= 9 && src[1] === 'social' && r() < 0.45;
      const attribution = { source: src[0], medium: paidAds ? 'paid_social' : src[1], campaign: paidAds ? `meta-${date.slice(0, 7)}` : src[1] === 'email' ? 'lettre-bimensuelle' : '', channel: paidAds ? 'paid' : channelOf({ source: src[0], medium: src[1] }) };
      const welcome = !repeat && r() < 0.15 ? Math.round(priced.subtotalMinor * 0.1) : 0;
      const hour = 8 + Math.floor(r() * 14);
      try {
        const o = B.placeOrder(db, { lines, email: c.email, customerId: c.id, name: c.name, country: c.country, lang: c.lang, displayCurrency: 'EUR', fxMicro: 1_000_000,
          shippingMethod: method.id, shippingMinor: method.minor, vatBp: m.vatBp, discountMinor: welcome, attribution, date, at: `${date}T${String(hour).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00Z` }, 'seed');
        dayRevenue += o.totalMinor; dayOrders++;
      } catch { /* stock moved: skip */ }
    }
    // ---------- visitor analytics consistent with the orders of the day ----------
    const sessions = Math.max(12, Math.round(dayOrders / (0.014 + r() * 0.012) + 15 + r() * 25));
    const bySource: Record<string, number> = {};
    for (const s of SOURCES) { const ch = s[1] === 'social' && month >= 9 && s[0] !== 'pinterest' ? (r() < 0.4 ? 'paid' : 'social') : channelOf({ source: s[0], medium: s[1] }); bySource[ch] = (bySource[ch] || 0) + Math.round(sessions * s[2] / 100); }
    const fr = Math.round(sessions * 0.74);
    analytics.push({ date, sessions, users: Math.round(sessions * 0.86), newUsers: Math.round(sessions * 0.62), pageViews: Math.round(sessions * 3.4), productViews: Math.round(sessions * 1.9),
      searches: Math.round(sessions * 0.22), addToCart: Math.max(dayOrders, Math.round(sessions * 0.065)), checkouts: Math.max(dayOrders, Math.round(sessions * 0.032)), orders: dayOrders, revenueMinor: dayRevenue,
      bySource, byCountry: { FR: fr, BE: Math.round(sessions * 0.07), DE: Math.round(sessions * 0.05), ES: Math.round(sessions * 0.04), IT: Math.round(sessions * 0.03), GB: Math.round(sessions * 0.03), other: sessions - fr - Math.round(sessions * 0.22) },
      byDevice: { mobile: Math.round(sessions * 0.68), desktop: Math.round(sessions * 0.27), tablet: sessions - Math.round(sessions * 0.68) - Math.round(sessions * 0.27) } });
    // ---------- fulfilment and after-sales ----------
    for (const o of db.orders) {
      if (o.status === 'paid' && addDays(o.date, 1) <= date) { o.status = 'preparing'; o.history.push({ at: `${date}T09:00:00Z`, status: 'preparing', by: 'seed' }); }
      else if (o.status === 'preparing' && addDays(o.date, 2) <= date) { o.status = 'shipped'; o.tracking = `DEMO${o.id.slice(2)}FR`; o.history.push({ at: `${date}T16:00:00Z`, status: 'shipped', by: 'seed' }); }
      else if (o.status === 'shipped' && addDays(o.date, 6) <= date) { o.status = 'delivered'; o.history.push({ at: `${date}T11:00:00Z`, status: 'delivered', by: 'seed' }); }
    }
    if (date.endsWith('-08') || date.endsWith('-22')) {
      const cand = db.orders.filter(o => o.status === 'delivered' && o.refundedMinor === 0 && o.date >= addDays(date, -20));
      const o = cand[Math.floor(r() * cand.length)];
      if (o) B.refundOrder(db, o.id, { date, amountMinor: Math.min(o.totalMinor, o.lines[0].totalMinor), restock: o.lines[0].unit === 'm' ? [{ line: 0, qty: o.lines[0].qty }] : [], reason: 'Retour client (démo)' }, 'seed');
    }
    // ---------- supplier payments on due dates ----------
    for (const p of db.purchases) if (p.status === 'received' && p.dueDate === date && p.paidMinor < p.grossMinor) {
      const partial = p.supplierId === 'S3' && date >= '2026-10-01' && r() < 0.6;
      const amount = partial ? Math.round((p.grossMinor - p.paidMinor) * 0.5) : p.grossMinor - p.paidMinor;
      B.recordPayment(db, { supplierId: p.supplierId, date, amountMinor: amount, method: 'virement', ref: `VIR-${p.invoiceNo}`, idemKey: `seed-${p.id}`, purchaseIds: [p.id] }, 'seed');
    }
    // ---------- monthly costs ----------
    if (date.endsWith('-05')) {
      const amount = 7200 + Math.floor(r() * 4800);
      B.recordExpense(db, { date, category: 'packaging', amountMinor: amount, vatMinor: vatOfGross(amount, 2000), note: 'Pochettes kraft et papier de soie' }, 'seed');
    }
    if (month >= 9 && month <= 11 && date.endsWith('-28')) B.recordExpense(db, { date, category: 'ads', amountMinor: [0, 0, 0, 0, 0, 0, 0, 0, 15000, 25000, 30000, 0][month - 1], vatMinor: 0, note: 'Meta Ads (autoliquidation TVA à vérifier)' }, 'seed');
  }
  // one damaged roll returned to its supplier, credited
  const roll = db.rolls.find(x => x.productId === 'lin-dune' && x.status === 'available' && x.remainingCm >= 800 && x.remainingCm === x.initialCm && x.receivedAt <= '2026-09-18');
  if (roll) B.recordCredit(db, { supplierId: 'S2', date: '2026-09-18', amountMinor: Math.round(roll.costPerM * 8 * 1.2), reason: 'Rouleau taché à réception (8 m retournés)', rollId: roll.id, qty: 800 }, 'seed');
  for (const x of db.rolls.filter(x => x.status === 'quarantine' && x.receivedAt < '2026-11-20')) B.inspectReturn(db, x.id, true, addDays(x.receivedAt, 3), 'seed');

  db.analytics = analytics;
  db.ads = ['2026-09', '2026-10', '2026-11'].map((m, i) => {
    const orders = db.orders.filter(o => o.date.startsWith(m) && o.attribution.channel === 'paid');
    const spend = [15000, 25000, 30000][i];
    return { month: m, campaign: `Meta · Prospection ${m}`, spendMinor: spend, impressions: Math.round(spend / 650 * 1000), clicks: Math.round(spend / 650 * 1000 * 0.012),
      orders: orders.length, revenueMinor: orders.reduce((s, o) => s + o.totalMinor - o.vatMinor, 0) };
  });
  db.tickets = [
    { id: 'T-0001', at: '2026-11-21T10:12:00Z', customerId: customers[3]?.id || null, email: customers[3]?.email || '', subject: 'Couleur du lin sauge', body: 'Le sauge est-il plutôt gris ou plutôt vert ? (démo)', status: 'answered', channel: 'concierge' },
    { id: 'T-0002', at: '2026-11-25T18:40:00Z', customerId: customers[8]?.id || null, email: customers[8]?.email || '', subject: 'Demande de remboursement : coupe trop courte', body: 'J’ai reçu 2,40 m au lieu de 2,50 m (démo).', status: 'open', channel: 'email' },
    { id: 'T-0003', at: '2026-11-27T09:05:00Z', customerId: null, email: 'prospect@example.com', subject: 'Livraison au Royaume-Uni ?', body: 'Do you ship to London? (demo)', status: 'open', channel: 'concierge' },
  ];
  db.campaigns = [
    { id: 'CA-0001', name: 'Nouveautés d’hiver', kind: 'newsletter', segment: 'all', subject: { fr: 'Velours, laine et soie : l’hiver chez Avenue Tissu', en: 'Velvet, wool and silk: winter at Avenue Tissu' }, body: { fr: 'Découvrez le velours côtelé Sillon, le drap de laine Refuge et nos idées de projets.', en: 'Meet Sillon corduroy, Refuge wool coating and our project ideas.' }, status: 'draft', createdAt: '2026-11-24' },
    { id: 'CA-0002', name: 'Relance clientes lin', kind: 'similar_products', segment: 'linen', subject: { fr: 'Votre lin a un nouveau voisin : le lin rayé Côte', en: 'Your linen has a new neighbour: Côte striped linen' }, body: { fr: 'Vous avez cousu du lin avec nous : voici la nouveauté rayée.', en: 'You sewed linen with us: here is the new stripe.' }, status: 'draft', createdAt: '2026-11-26' },
    { id: 'CA-0003', name: 'Rentrée couture (envoyée, démo)', kind: 'newsletter', segment: 'all', subject: { fr: 'Rentrée : 5 projets faciles' }, body: { fr: 'Cinq projets pour reprendre la couture.' }, status: 'sent_demo', createdAt: '2026-09-02', results: { sent: 41, opens: 22, clicks: 9, orders: 2 } },
  ];
  db.content = [
    ['2026-12-01', 'instagram', 'Reel 9:16', 'Le velours Opéra sous la lumière', 'Comment un velours capte la lumière : 8 secondes, sans musique imposée.', 'vel-opera'],
    ['2026-12-03', 'tiktok', 'Vidéo 9:16', 'Lin ou coton pour une chemise ?', 'Deux tissus, même patron : on compare le tombé.', 'lin-dune'],
    ['2026-12-05', 'facebook', 'Carrousel', 'Calculer le métrage d’une robe en 3 étapes', 'Notre calculateur pas à pas, captures à l’appui.', 'vis-jardin'],
    ['2026-12-08', 'pinterest', 'Épingle 2:3', 'Palette sauge et terracotta', 'Associer lin sauge et viscose terracotta.', 'lin-dune'],
    ['2026-12-10', 'instagram', 'Carrousel', 'Coupon 3 m : une robe longue', 'Ce qu’on coud avec un coupon de 3 m.', 'coupon-jardin'],
  ].map(([date, platform, format, title, caption, pid], i) => ({ id: `CT-${i + 1}`, date, platform: platform as 'instagram', format, title, caption, status: i < 2 ? 'approved' as const : 'draft' as const, productIds: [pid] }));
  db.approvals = [
    { id: 'AP-1', at: '2026-11-28T05:20:00Z', kind: 'translation', title: 'Relire les traductions DE/IT/AR de « Lin rayé Côte »', risk: 'publishes text customers read', proposed: 'Valider les brouillons de traduction', why: 'Produit ajouté le 12 nov., textes allemands, italiens et arabes générés mais non relus.', status: 'pending', auto: false },
    { id: 'AP-2', at: '2026-11-28T05:20:00Z', kind: 'reorder', title: 'Brouillon de réassort pour les variantes en stock bas', risk: 'commits money to a supplier', proposed: 'Créer un bon de commande brouillon (non envoyé)', why: 'Plusieurs variantes passent sous 3 m.', status: 'pending', auto: false },
    { id: 'AP-3', at: '2026-11-29T05:17:00Z', kind: 'sitemap', title: 'Régénérer les sitemaps', risk: 'none: deterministic, reversible', proposed: 'Reconstruire depuis le catalogue publié', why: 'Audit quotidien : 2 produits ajoutés.', status: 'approved', decidedBy: 'auto (sans risque)', decidedAt: '2026-11-29T05:18:00Z', auto: true },
    { id: 'AP-4', at: '2026-11-29T05:21:00Z', kind: 'campaign', title: 'Envoyer « Nouveautés d’hiver »', risk: 'mass e-mail under your name', proposed: 'Planifier l’envoi', why: 'Brouillon prêt depuis le 24 nov.', status: 'pending', auto: false },
  ];
  // core fabrics: sold all year at the same price, left out of offers unless an offer names them
  for (const p of db.products) if (['jer-essentiel', 'den-indigo', 'vel-sillon', 'fil-essentiel', 'zip-invisible'].includes(p.id)) p.core = true;
  db.collections = [
    newIn(),
    { id: 'black-friday', name: { fr: 'Black Friday', en: 'Black Friday', es: 'Black Friday', de: 'Black Friday', it: 'Black Friday', ar: 'الجمعة البيضاء' }, active: true, from: '2026-11-20', to: '2026-11-30', order: 2, productIds: [], nav: true,
      scope: 'manual', perProduct: { 'lin-dune': 12, 'vis-jardin': 13.4, 'mou-nuage': 17.4 }, featured: ['vis-jardin', 'lin-dune', 'mou-nuage'] },
    { id: 'fetes', name: { fr: 'Offre de Noël', en: 'Christmas offer', es: 'Oferta de Navidad', de: 'Weihnachtsangebot', it: 'Offerta di Natale', ar: 'عرض الميلاد' }, active: true, from: '2026-12-01', to: '2026-12-26', order: 3, productIds: [], nav: true,
      discountPct: 20, scope: 'materials', materials: ['velvet', 'satin', 'silk', 'wool', 'lace', 'chiffon'], excludeCore: true, featured: ['vel-opera', 'sat-gala', 'soie-aube', 'lai-refuge'] },
    { id: 'hiver', name: { fr: 'Hiver', en: 'Winter', es: 'Invierno', de: 'Winter', it: 'Inverno', ar: 'الشتاء' }, active: true, from: '2026-10-01', to: '2027-02-28', order: 4, productIds: [], nav: false },
    { id: 'ete', name: { fr: 'Été', en: 'Summer', es: 'Verano', de: 'Sommer', it: 'Estate', ar: 'الصيف' }, active: true, from: '2027-04-01', to: '2027-08-31', order: 5, productIds: [], nav: false },
  ];
  db.site = { announcement: { fr: 'Black Friday : prix barrés = prix le plus bas des 30 derniers jours.', en: 'Black Friday: crossed-out prices are the lowest of the last 30 days.' }, featured: ['vis-jardin', 'lin-dune', 'vel-sillon', 'jer-mariniere'], contactEmail: 'bonjour@linore.example' };
  for (const m of ['2026-06', '2026-07', '2026-08', '2026-09']) B.closeMonth(db, m, 'seed', true, 'owner');
  db.seededAt = DEMO_TODAY;
  db.audit = db.audit.filter(a => !a.action.startsWith('order.')).slice(-400);
  return db;
}
