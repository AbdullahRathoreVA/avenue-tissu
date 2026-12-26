// SIMULATED SERVER. In the demo it runs in the visitor's own browser, on a private copy of the
// synthetic business (localStorage), so nothing anyone does reaches anyone else. In production this
// module is replaced by HTTP calls to the server API; the storefront only ever receives public fields.
import type { DB, Order, Lang, ProductPublic } from '../core/types.ts';
import * as B from '../core/books.ts';
import { publicCatalog } from '../core/catalog.ts';
import { publicOffers, effective } from '../core/offers.ts';
import { market } from '../config/markets.ts';
import { toMicro } from '../core/money.ts';
import { SERVICES } from '../core/shipping.ts';

const KEY = document.documentElement.dataset.catalogue === 'real' ? 'linore.real.db' : 'linore.db';
let cache: DB | null = null;
export async function loadDb(): Promise<DB> {
  if (cache) return cache;
  const raw = localStorage.getItem(KEY);
  if (raw) { try { cache = JSON.parse(raw) as DB; cache.settings.freeShippingMinor ??= 8000; return await withReal(cache); } catch { localStorage.removeItem(KEY); } }
  cache = await (await fetch('/data/sandbox-seed.json')).json() as DB;
  await withReal(cache);
  save(cache);
  return cache;
}
// ---------- the owner's real fabrics in the demo data (WS1) ----------
// They come from the shop catalogue (core/real-sandbox.ts: no purchase cost, one roll per colourway), so the basket
// and the simulated checkout price and cut them like the samples. Prices and colours follow each new build; the rolls a
// simulated order already cut stay as they are.
async function withReal(db: DB): Promise<DB> {
  try {
    const [{ realSandbox }, { withLive }, { newerLive }, cat] = await Promise.all([import('../core/real-sandbox.ts'), import('../core/design.ts'), import('./live-catalogue.ts'), fetch('/data/catalog.json').then(r => r.json())]);
    // with the designs published after the last bake (live overlay), so their basket lines are priced like the others
    // and today's prices of the live shop state (the Déstockage, the owner's sales, the Christmas price), so the simulated
    // checkout charges what the server would (core/offers.ts effective, one rule)
    const { loadOffers, localDay } = await import('./offers.ts');
    const offers = await loadOffers().catch(() => []), day = localDay();
    const live = withLive(cat.products, cat.realVersion ?? Number.MAX_SAFE_INTEGER, await newerLive()).products.map((p: ProductPublic) => p.real ? effective(p, offers, day) : p);
    const { products, rolls } = realSandbox(live, new Date().toISOString().slice(0, 10));
    for (const p of products) {
      const i = db.products.findIndex(x => x.id === p.id);
      if (i < 0) db.products.push(p); else db.products[i] = { ...db.products[i], ...p };
    }
    for (const r of rolls) if (!db.rolls.some(x => x.productId === r.productId && x.variantId === r.variantId)) db.rolls.push(r);
  } catch { /* offline: the samples still work */ }
  return db;
}
function save(db: DB) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { db.audit = db.audit.slice(-100); db.live = db.live.slice(-100); try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* keep in memory for this visit */ } }
}
/** All-or-nothing: work on a copy, keep it only if every step succeeded. */
export async function tx<T>(fn: (db: DB) => T): Promise<T> {
  const db = structuredClone(await loadDb());
  const r = fn(db);
  cache = db; save(db);
  try { localStorage.setItem('linore.offers', JSON.stringify(publicOffers(db.collections))); } catch { /* storage full */ }
  return r;
}
export async function resetSandbox() { localStorage.removeItem(KEY); localStorage.removeItem('linore.offers'); cache = null; }
export async function publicFromSandbox() { const db = await loadDb(), day = new Date().toISOString().slice(0, 10); return publicCatalog(db.products, db.rolls, db.settings.lowStockCm, db.settings.newDays ?? 28).map(p => effective(p, db.collections, day)); }
const publicOrder = (o: Order) => ({ id: o.id, number: o.number, date: o.date, status: o.status, totalMinor: o.totalMinor, vatMinor: o.vatMinor, shippingMinor: o.shippingMinor, discountMinor: o.discountMinor,
  subtotalMinor: o.subtotalMinor, vatBp: o.vatBp, lang: o.lang, email: o.email, shippingMethod: o.shippingMethod, refundedMinor: o.refundedMinor,
  country: o.country, tracking: o.tracking, lines: o.lines.map(l => ({ productId: l.productId, variantId: l.variantId, name: l.name, unit: l.unit, qty: l.qty, totalMinor: l.totalMinor, unitPriceMinor: l.unitPriceMinor })) });
export async function priceCart(lines: B.CartLine[]) {
  const db = await loadDb(), r = B.priceLines(db, lines);
  // onSale: an offer or a markdown applies to the line (it does not count towards free delivery)
  // a line in Déstockage (core/clearance.ts) is reduced too, as the server counts it
  const sale = (id: string, unit: number, vid = '') => {
    const p = db.products.find(x => x.id === id), d = (p as { clearance?: { colours?: string[] } } | undefined)?.clearance;
    return !!p && (unit < p.priceMinor || (p.compareAtMinor || 0) > unit || (!!d && (!d.colours || d.colours.includes(vid))));
  };
  return { ok: r.ok, discounted: r.discounted, freeShippingMinor: db.settings.freeShippingMinor ?? 8000, subtotalMinor: r.subtotalMinor, lines: r.lines.map(l => ({ productId: l.productId, variantId: l.variantId, qty: l.qty, unitPriceMinor: l.unitPriceMinor, totalMinor: l.totalMinor, onSale: sale(l.productId, l.unitPriceMinor, l.variantId), error: l.error, max: l.max })) };
}
/** shippingMinor: the delivery price shown at checkout from the owner's price table (src/client/delivery-quote.ts), free
 * delivery already applied; without it, the market's flat demo rate and the old free-delivery rule apply. */
export interface CheckoutForm { shipTo?: B.CheckoutInput['shipTo']; payMethod?: string; email: string; name: string; country: string; method: string; shippingMinor?: number; lang: Lang; currency: string; usdRate: number; createAccount: boolean; marketing: boolean; marketingWording: string; attribution: Order['attribution'] }
export async function checkout(lines: B.CartLine[], f: CheckoutForm) {
  const m = market(f.country);
  if (!m || !m.active) B.fail('no_shipping');
  const method = m!.methods.find(x => x.id === f.method) || m!.methods[0];
  const priced = Number.isInteger(f.shippingMinor) && f.shippingMinor! >= 0 && f.shippingMinor! <= 100_000 && (SERVICES as readonly string[]).includes(f.method);
  const today = new Date().toISOString().slice(0, 10);
  return tx(db => {
    const o = B.placeOrder(db, { lines, email: f.email, name: f.name, country: f.country, shipTo: f.shipTo, payMethod: f.payMethod, lang: f.lang, displayCurrency: f.currency, fxMicro: f.currency === 'USD' ? toMicro(f.usdRate) : 1_000_000,
      shippingMethod: priced ? f.method : method.id, shippingMinor: priced ? f.shippingMinor! : method.minor, shippingFixed: priced, vatBp: m!.vatBp, attribution: f.attribution, date: today });
    const c = db.customers.find(x => x.id === o.customerId)!;
    if (f.createAccount) c.account = true;
    if (f.marketing) c.marketing = { status: 'opted_in', at: new Date().toISOString(), source: 'checkout_checkbox', wording: f.marketingWording };
    if (!c.name && f.name) c.name = f.name;
    return publicOrder(o);
  });
}
/** A customer creates an account without ordering. Marketing consent only with the box ticked, wording kept. */
export async function signup(f: { email: string; name: string; country: string; lang: Lang; marketing: boolean; wording: string }) {
  return tx(db => {
    const now = new Date().toISOString();
    let c = db.customers.find(x => x.email.toLowerCase() === f.email.toLowerCase() && !x.deleted);
    if (!c) {
      c = { id: B.nextId(db, 'C'), name: f.name, email: f.email, country: f.country, lang: f.lang, currency: 'EUR', createdAt: now.slice(0, 10), account: true,
        marketing: { status: 'none', at: now, source: 'signup', wording: '' }, source: 'signup', addresses: [] } as DB['customers'][number];
      db.customers.push(c);
    }
    c.account = true; if (!c.name && f.name) c.name = f.name;
    if (f.marketing) c.marketing = { status: 'opted_in', at: now, source: 'signup_form', wording: f.wording };
    B.audit(db, f.email, 'account.created', c.id, f.marketing ? 'with marketing consent' : 'no marketing', 'customer');
    return { name: c.name };
  });
}
export async function ordersFor(email: string) {
  const db = await loadDb(), e = email.trim().toLowerCase();
  return db.orders.filter(o => o.email.toLowerCase() === e).sort((a, b) => b.date.localeCompare(a.date)).map(publicOrder);
}
export async function customerFor(email: string) {
  const db = await loadDb(), c = db.customers.find(x => x.email.toLowerCase() === email.trim().toLowerCase() && !x.deleted);
  return c ? { name: c.name, email: c.email, marketing: c.marketing.status, createdAt: c.createdAt, addresses: c.addresses, lang: c.lang } : null;
}
export async function setMarketing(email: string, on: boolean, wording: string) {
  return tx(db => {
    const c = db.customers.find(x => x.email.toLowerCase() === email.toLowerCase());
    if (!c) return false;
    c.marketing = on ? { status: 'opted_in', at: new Date().toISOString(), source: 'account_settings', wording } : { status: 'withdrawn', at: new Date().toISOString(), source: 'account_settings', wording: '' };
    B.audit(db, email, on ? 'consent.granted' : 'consent.withdrawn', c.id, 'marketing e-mail', 'customer');
    return true;
  });
}
export async function exportData(email: string) {
  const db = await loadDb(), c = db.customers.find(x => x.email.toLowerCase() === email.toLowerCase());
  return { exportedAt: new Date().toISOString(), customer: c ? { ...c } : null, orders: (await ordersFor(email)), note: 'Demo export of the data held about you (GDPR art. 15 and 20).' };
}
export async function requestDeletion(email: string) {
  return tx(db => {
    db.tickets.push({ id: B.nextId(db, 'T'), at: new Date().toISOString(), customerId: db.customers.find(x => x.email === email)?.id || null, email, subject: 'Demande de suppression de compte (RGPD art. 17)', body: 'Demande envoyée depuis « Mes données ».', status: 'open', channel: 'account' });
    return true;
  });
}
export async function ticket(email: string, subject: string, body: string, channel: string) {
  return tx(db => { const id = B.nextId(db, 'T'); db.tickets.push({ id, at: new Date().toISOString(), customerId: null, email, subject, body, status: 'open', channel }); return id; });
}
