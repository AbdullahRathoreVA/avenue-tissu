// Operational ledger: every business event posts a balanced, immutable journal entry.
// Corrections are reversal entries, never edits. Account codes follow the French PCG
// (to be validated by the business's accountant).
import type { DB, Entry, EntryLine, Acct, Purchase, Payment, Credit, Order, OrderLine, Expense, Roll, ProductPrivate, Unit } from './types.ts';
import { allocate, costOf, free, reaverage, rollsOf, stockValue, maxPiece, totalFree } from './inventory.ts';
import { offerFor, offerPrice } from './offers.ts';
import { lineTotal, vatOfGross, checkQty, mulDiv } from './money.ts';

type AType = 'asset' | 'liability' | 'equity' | 'revenue' | 'contra' | 'expense';
export const ACCOUNTS: Record<Acct, { code: string; type: AType; en: string; fr: string }> = {
  bank: { code: '512', type: 'asset', en: 'Bank', fr: 'Banque' },
  inventory: { code: '37', type: 'asset', en: 'Fabric stock (at cost)', fr: 'Stock de marchandises' },
  vat_in: { code: '44566', type: 'asset', en: 'VAT deductible', fr: 'TVA déductible' },
  ap: { code: '401', type: 'liability', en: 'Suppliers (payable)', fr: 'Fournisseurs' },
  vat_out: { code: '44571', type: 'liability', en: 'VAT collected', fr: 'TVA collectée' },
  equity: { code: '108', type: 'equity', en: "Owner's capital", fr: "Compte de l'exploitant" },
  sales: { code: '707', type: 'revenue', en: 'Fabric sales (excl. VAT)', fr: 'Ventes de marchandises' },
  shipping_income: { code: '7085', type: 'revenue', en: 'Shipping charged', fr: 'Ports facturés' },
  discounts: { code: '709', type: 'contra', en: 'Discounts given', fr: 'Rabais et remises accordés' },
  refunds: { code: '7091', type: 'contra', en: 'Refunds', fr: 'Remboursements clients' },
  cogs: { code: '607', type: 'expense', en: 'Cost of fabric sold', fr: 'Coût des marchandises vendues' },
  shipping_cost: { code: '6242', type: 'expense', en: 'Shipping labels', fr: 'Transports sur ventes' },
  packaging: { code: '6026', type: 'expense', en: 'Packaging', fr: 'Emballages' },
  fees: { code: '627', type: 'expense', en: 'Payment fees', fr: 'Frais bancaires et de paiement' },
  ads: { code: '6231', type: 'expense', en: 'Advertising', fr: 'Publicité' },
  software: { code: '651', type: 'expense', en: 'Software and hosting', fr: 'Logiciels et hébergement' },
  other: { code: '628', type: 'expense', en: 'Other costs', fr: 'Charges diverses' },
  shrinkage: { code: '658', type: 'expense', en: 'Damaged or lost stock', fr: 'Pertes sur stock' },
};

export function fail(code: string, message?: string, data?: unknown): never {
  const e = new Error(message || code) as Error & { code: string; data?: unknown };
  e.code = code; e.data = data;
  throw e;
}
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const pos = (n: number) => Number.isInteger(n) && n > 0;
export const monthOf = (d: string) => d.slice(0, 7);
export function nextId(db: DB, prefix: string): string {
  db.seq[prefix] = (db.seq[prefix] || 0) + 1;
  return `${prefix}-${String(db.seq[prefix]).padStart(4, '0')}`;
}
export function audit(db: DB, actor: string, action: string, target: string, details = '', role = 'system', at = new Date().toISOString()): void {
  db.audit.push({ at, actor, role, action, target, details });
}
const product = (db: DB, id: string): ProductPrivate => db.products.find(p => p.id === id) || fail('unknown_product', id);
const perPiece = (db: DB) => (r: Roll) => product(db, r.productId).unit === 'piece';

// ---------- journal ----------
export function isClosed(db: DB, date: string): boolean {
  return db.periods.some(p => p.month === monthOf(date) && p.status === 'closed');
}
export function post(db: DB, e: Omit<Entry, 'id' | 'at'>, at = new Date().toISOString()): Entry {
  if (!isDate(e.date)) fail('bad_date', e.date);
  if (isClosed(db, e.date)) fail('period_closed', `${monthOf(e.date)} is closed: post the correction in an open month or reopen it`);
  const lines = e.lines.filter(l => l.dr || l.cr);
  let dr = 0, cr = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.dr) || !Number.isInteger(l.cr) || l.dr < 0 || l.cr < 0) fail('bad_amount', JSON.stringify(l));
    if (!ACCOUNTS[l.a]) fail('bad_account', l.a);
    dr += l.dr; cr += l.cr;
  }
  if (dr !== cr || dr === 0) fail('unbalanced', `${e.memo}: debit ${dr} credit ${cr}`);
  const entry: Entry = { ...e, lines, id: nextId(db, 'JE'), at };
  db.journal.push(entry);
  return entry;
}
export function reverse(db: DB, entryId: string, date: string, by: string, memo: string): Entry {
  const o = db.journal.find(x => x.id === entryId) || fail('unknown_entry', entryId);
  if (o.reversedBy) fail('already_reversed', entryId);
  const r = post(db, { date, memo, kind: o.kind, refId: o.refId, by, reverses: o.id, lines: o.lines.map(l => ({ a: l.a, dr: l.cr, cr: l.dr, party: l.party })) });
  o.reversedBy = r.id;
  return r;
}
/** Sum of debit minus credit for an account, optionally for one party and a date window (inclusive). */
export function bal(db: DB, a: Acct, o: { party?: string; from?: string; to?: string; kind?: Entry['kind'] } = {}): number {
  let s = 0;
  for (const e of db.journal) {
    if (o.from && e.date < o.from) continue;
    if (o.to && e.date > o.to) continue;
    if (o.kind && e.kind !== o.kind) continue;
    for (const l of e.lines) if (l.a === a && (!o.party || l.party === o.party)) s += l.dr - l.cr;
  }
  return s;
}
/** What we owe a supplier (positive) or what they owe us as an advance (negative). */
export const neg = (n: number): number => (n === 0 ? 0 : -n);
export const owed = (db: DB, supplierId: string, to?: string) => neg(bal(db, 'ap', { party: supplierId, to }));

export function openBooks(db: DB, date: string, cashMinor: number, by: string): Entry {
  return post(db, { date, memo: 'Opening capital', kind: 'opening', refId: 'opening', by, lines: [{ a: 'bank', dr: cashMinor, cr: 0 }, { a: 'equity', dr: 0, cr: cashMinor }] });
}

// ---------- purchases ----------
export interface PurchaseDraft {
  supplierId: string; invoiceNo: string; date: string; dueDate?: string; extrasMinor?: number; vatMinor?: number;
  lines: { productId: string; variantId: string; rolls: number[]; unitCostMinor: number }[]; notes?: string; attachment?: boolean;
}
export function savePurchase(db: DB, d: PurchaseDraft, by: string, receive = true): Purchase {
  if (!db.suppliers.some(s => s.id === d.supplierId)) fail('unknown_supplier', d.supplierId);
  if (!isDate(d.date)) fail('bad_date', d.date);
  const inv = (d.invoiceNo || '').trim();
  if (receive && !inv) fail('invoice_required');
  if (inv && db.purchases.some(p => p.supplierId === d.supplierId && p.status !== 'cancelled' && p.invoiceNo.toLowerCase() === inv.toLowerCase()))
    fail('duplicate_invoice', `invoice ${inv} is already recorded for this supplier`);
  if (!d.lines.length) fail('no_lines');
  const nets = d.lines.map(l => {
    const p = product(db, l.productId);
    if (!p.variants.some(v => v.id === l.variantId)) fail('unknown_variant', l.variantId);
    if (!l.rolls.length || !l.rolls.every(pos)) fail('bad_roll_length');
    if (!Number.isInteger(l.unitCostMinor) || l.unitCostMinor < 0) fail('bad_cost');
    return lineTotal(l.unitCostMinor, p.unit, l.rolls.reduce((s, x) => s + x, 0));
  });
  const net = nets.reduce((s, x) => s + x, 0), extras = d.extrasMinor || 0;
  if (!Number.isInteger(extras) || extras < 0) fail('bad_amount');
  const vat = d.vatMinor ?? mulDiv(net + extras, db.settings.vatBp, 10000);
  const pu: Purchase = {
    id: nextId(db, 'PO'), supplierId: d.supplierId, invoiceNo: inv, date: d.date, dueDate: d.dueDate || d.date, status: 'ordered',
    lines: d.lines.map(l => ({ ...l, rolls: [...l.rolls] })), extrasMinor: extras, vatMinor: vat, netMinor: net + extras,
    grossMinor: net + extras + vat, paidMinor: 0, attachment: !!d.attachment, notes: d.notes || '',
  };
  db.purchases.push(pu);
  if (receive) receivePurchase(db, pu.id, by, d.date);
  else audit(db, by, 'purchase.ordered', pu.id, `${pu.lines.length} lines`);
  return pu;
}
/** Goods and invoice arrive: create one roll per received length, value them at landed cost, owe the supplier. */
export function receivePurchase(db: DB, purchaseId: string, by: string, date: string): Purchase {
  const pu = db.purchases.find(p => p.id === purchaseId) || fail('unknown_purchase', purchaseId);
  if (pu.status !== 'ordered') fail('already_received', `${pu.id} is ${pu.status}`);
  if (!pu.invoiceNo) fail('invoice_required');
  const nets = pu.lines.map(l => lineTotal(l.unitCostMinor, product(db, l.productId).unit, l.rolls.reduce((s, x) => s + x, 0)));
  const net = nets.reduce((s, x) => s + x, 0);
  let left = pu.extrasMinor;
  pu.lines.forEach((l, i) => {
    const p = product(db, l.productId);
    const share = i === pu.lines.length - 1 ? left : (net ? mulDiv(pu.extrasMinor, nets[i], net) : 0);
    left -= share;
    const qty = l.rolls.reduce((s, x) => s + x, 0);
    const costPerM = Math.round(((nets[i] + share) * (p.unit === 'm' ? 100 : 1) / qty) * 10000) / 10000;
    l.rolls.forEach((len, k) => db.rolls.push({
      id: nextId(db, 'R'), productId: l.productId, variantId: l.variantId, initialCm: len, remainingCm: len, reservedCm: 0,
      costPerM, receivedAt: date, dyeLot: `${pu.invoiceNo}-${i + 1}${String.fromCharCode(65 + k)}`, purchaseId: pu.id, status: 'available',
    }));
    if (db.settings.costing === 'wac') reaverage(rollsOf(db.rolls, l.productId, l.variantId));
  });
  const e = post(db, {
    date, memo: `Invoice ${pu.invoiceNo}`, kind: 'purchase', refId: pu.id, by,
    lines: [{ a: 'inventory', dr: pu.netMinor, cr: 0 }, { a: 'vat_in', dr: pu.vatMinor, cr: 0 }, { a: 'ap', dr: 0, cr: pu.grossMinor, party: pu.supplierId }],
  });
  pu.status = 'received'; pu.entryId = e.id;
  audit(db, by, 'purchase.received', pu.id, `${pu.invoiceNo}: ${pu.grossMinor}`);
  return pu;
}
export function cancelPurchase(db: DB, purchaseId: string, date: string, reason: string, by: string): Purchase {
  const pu = db.purchases.find(p => p.id === purchaseId) || fail('unknown_purchase', purchaseId);
  if (pu.status === 'cancelled') fail('already_cancelled');
  if (pu.status === 'received') {
    const rolls = db.rolls.filter(r => r.purchaseId === pu.id);
    if (rolls.some(r => r.remainingCm !== r.initialCm || r.reservedCm)) fail('stock_used', 'some of this fabric was already cut or sold: record a supplier credit instead');
    if (pu.paidMinor) fail('has_payments', 'reverse the payments first, or record a supplier credit');
    reverse(db, pu.entryId!, date, by, `Cancel invoice ${pu.invoiceNo}: ${reason}`);
    rolls.forEach(r => { r.status = 'returned'; r.remainingCm = 0; });
  }
  pu.status = 'cancelled';
  audit(db, by, 'purchase.cancelled', pu.id, reason);
  return pu;
}

// ---------- supplier payments and credits ----------
export interface PaymentDraft { supplierId: string; date: string; amountMinor: number; method: string; ref: string; idemKey: string; purchaseIds?: string[]; note?: string }
export function recordPayment(db: DB, d: PaymentDraft, by: string): { payment: Payment; before: number; after: number } {
  if (!db.suppliers.some(s => s.id === d.supplierId)) fail('unknown_supplier', d.supplierId);
  if (!d.idemKey) fail('idem_required');
  if (db.payments.some(p => p.idemKey === d.idemKey)) fail('duplicate_payment', 'this payment was already recorded');
  const ref = (d.ref || '').trim();
  if (ref && db.payments.some(p => !p.reversed && p.supplierId === d.supplierId && p.ref.toLowerCase() === ref.toLowerCase()))
    fail('duplicate_reference', `a payment with reference ${ref} already exists`);
  if (!pos(d.amountMinor)) fail('bad_amount');
  const before = owed(db, d.supplierId);
  const open = db.purchases.filter(p => p.supplierId === d.supplierId && p.status === 'received' && p.grossMinor > p.paidMinor &&
    (!d.purchaseIds?.length || d.purchaseIds.includes(p.id))).sort((a, b) => a.date.localeCompare(b.date));
  let left = d.amountMinor;
  const alloc: Payment['alloc'] = [];
  for (const p of open) {
    if (!left) break;
    const take = Math.min(left, p.grossMinor - p.paidMinor);
    alloc.push({ purchaseId: p.id, amountMinor: take });
    left -= take;
  }
  const e = post(db, { date: d.date, memo: `Payment ${ref || ''}`.trim(), kind: 'payment', refId: '', by,
    lines: [{ a: 'ap', dr: d.amountMinor, cr: 0, party: d.supplierId }, { a: 'bank', dr: 0, cr: d.amountMinor }] });
  const payment: Payment = { id: nextId(db, 'PAY'), supplierId: d.supplierId, date: d.date, amountMinor: d.amountMinor, method: d.method, ref, idemKey: d.idemKey, alloc, entryId: e.id, by, note: d.note || '' };
  e.refId = payment.id;
  for (const a of alloc) db.purchases.find(p => p.id === a.purchaseId)!.paidMinor += a.amountMinor;
  db.payments.push(payment);
  const after = owed(db, d.supplierId);
  audit(db, by, 'payment.recorded', payment.id, `${d.supplierId}: ${before} -> ${after}`);
  return { payment, before, after };
}
/** Pay exactly what is outstanding. The history stays; the balance becomes zero. */
export function settleSupplier(db: DB, supplierId: string, d: Omit<PaymentDraft, 'supplierId' | 'amountMinor'>, by: string) {
  const due = owed(db, supplierId, d.date);
  if (due <= 0) fail('nothing_due', 'this supplier has no outstanding balance');
  return recordPayment(db, { ...d, supplierId, amountMinor: due }, by);
}
export function reversePayment(db: DB, paymentId: string, date: string, reason: string, by: string): Payment {
  const p = db.payments.find(x => x.id === paymentId) || fail('unknown_payment', paymentId);
  if (p.reversed) fail('already_reversed');
  reverse(db, p.entryId, date, by, `Reverse payment ${p.ref}: ${reason}`);
  for (const a of p.alloc) db.purchases.find(x => x.id === a.purchaseId)!.paidMinor -= a.amountMinor;
  p.reversed = true;
  audit(db, by, 'payment.reversed', p.id, reason);
  return p;
}
export interface CreditDraft { supplierId: string; date: string; amountMinor: number; vatMinor?: number; reason: string; purchaseId?: string; rollId?: string; qty?: number }
/** Supplier credit note. With returned goods, stock leaves at cost and any price difference adjusts cost of sales. */
export function recordCredit(db: DB, d: CreditDraft, by: string): Credit {
  if (!db.suppliers.some(s => s.id === d.supplierId)) fail('unknown_supplier', d.supplierId);
  if (!pos(d.amountMinor)) fail('bad_amount');
  const vat = d.vatMinor ?? vatOfGross(d.amountMinor, db.settings.vatBp), net = d.amountMinor - vat;
  const lines: EntryLine[] = [{ a: 'ap', dr: d.amountMinor, cr: 0, party: d.supplierId }, { a: 'vat_in', dr: 0, cr: vat }];
  if (d.rollId && d.qty) {
    const r = db.rolls.find(x => x.id === d.rollId) || fail('unknown_roll', d.rollId);
    if (r.remainingCm - r.reservedCm < d.qty) fail('not_enough_stock');
    const cost = costOf(db.rolls, [{ rollId: r.id, qty: d.qty }], perPiece(db)(r));
    r.remainingCm -= d.qty;
    if (!r.remainingCm) r.status = 'returned';
    lines.push({ a: 'inventory', dr: 0, cr: cost });
    const diff = net - cost;
    lines.push(diff >= 0 ? { a: 'cogs', dr: 0, cr: diff } : { a: 'cogs', dr: -diff, cr: 0 });
  } else lines.push({ a: 'cogs', dr: 0, cr: net });
  const c: Credit = { id: nextId(db, 'CR'), supplierId: d.supplierId, date: d.date, amountMinor: d.amountMinor, vatMinor: vat, reason: d.reason, purchaseId: d.purchaseId, entryId: '', by };
  c.entryId = post(db, { date: d.date, memo: `Supplier credit: ${d.reason}`, kind: 'credit', refId: c.id, by, lines }).id;
  db.credits.push(c);
  audit(db, by, 'credit.recorded', c.id, `${d.supplierId}: ${d.amountMinor}`);
  return c;
}

// ---------- orders ----------
export interface CartLine { productId: string; variantId: string; qty: number; split?: boolean }
export interface CheckoutInput {
  shipTo?: Order['shipTo']; payMethod?: string;
  lines: CartLine[]; email: string; customerId?: string | null; name?: string; country: string; lang: Order['lang'];
  displayCurrency: string; fxMicro: number; shippingMethod: string; shippingMinor: number; vatBp: number; discountMinor?: number;
  attribution: Order['attribution']; date: string; at?: string;
  /** The delivery price comes from the owner's price table with the free-delivery rule already applied: kept as is. */
  shippingFixed?: boolean;
}
/** Server-side pricing and stock check. Never trust prices sent by a browser. */
export function priceLines(db: DB, lines: CartLine[], day = new Date().toISOString().slice(0, 10)): { lines: (OrderLine & { error?: string; max: number })[]; subtotalMinor: number; ok: boolean; discounted: boolean } {
  let ok = true, subtotal = 0, discounted = false;
  const out = lines.map(l => {
    const p = db.products.find(x => x.id === l.productId && x.status === 'published');
    const v = p?.variants.find(x => x.id === l.variantId);
    if (!p || !v) { ok = false; return { productId: l.productId, variantId: l.variantId, sku: '', name: '', unit: 'm' as Unit, qty: l.qty, unitPriceMinor: 0, totalMinor: 0, cogsMinor: 0, picks: [], split: !!l.split, error: 'unavailable', max: 0 }; }
    const rolls = rollsOf(db.rolls, p.id, v.id);
    const split = p.unit === 'piece' || !!l.split;
    const max = split ? totalFree(rolls) : maxPiece(rolls);
    const chk = checkQty(p, l.qty, max);
    const base = v.priceMinor ?? p.priceMinor, off = offerFor(p, db.collections, day), unit = off ? offerPrice(base, off.pct) : base;
    if (unit < base || (p.compareAtMinor || 0) > unit) discounted = true;
    const totalMinor = lineTotal(unit, p.unit, l.qty);
    const line = { productId: p.id, variantId: v.id, sku: v.sku, name: p.name.fr || p.id, unit: p.unit, qty: l.qty, unitPriceMinor: unit, totalMinor, cogsMinor: 0, picks: [], split, max } as OrderLine & { error?: string; max: number };
    if (p.comingBack) { ok = false; line.error = 'unavailable'; }
    else if (!chk.ok) { ok = false; line.error = chk.code === 'max' && !split && totalFree(rolls) >= l.qty ? 'no_continuous' : chk.code; }
    subtotal += totalMinor;
    return line;
  });
  return { lines: out, subtotalMinor: subtotal, ok, discounted };
}
export function shippingFor(country: string, standardFee: number, threshold: number, priced: Pick<ReturnType<typeof priceLines>, 'ok' | 'subtotalMinor' | 'discounted'>) {
  return country === 'FR' && priced.ok && threshold > 0 && priced.subtotalMinor >= threshold && !priced.discounted ? 0 : standardFee;
}
export function placeOrder(db: DB, c: CheckoutInput, by = 'storefront'): Order {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) fail('bad_email');
  if (!c.lines.length) fail('empty_cart');
  const priced = priceLines(db, c.lines, c.date);
  if (!priced.ok) fail('cart_invalid', 'some lines changed', priced.lines.filter(l => l.error));
  const lines: OrderLine[] = [];
  for (const l of priced.lines) {
    const p = product(db, l.productId);
    const rolls = rollsOf(db.rolls, l.productId, l.variantId);
    const a = allocate(rolls, l.qty, { split: l.split, costing: db.settings.costing });
    if (!a.ok) fail('stock', a.reason, l);
    for (const pk of a.picks) {
      const r = db.rolls.find(x => x.id === pk.rollId)!;
      r.remainingCm -= pk.qty;
      if (p.unit === 'm' && r.remainingCm > 0 && r.remainingCm < db.settings.remnantCm) r.status = 'remnant';
    }
    const { error, max, ...clean } = l as OrderLine & { error?: string; max: number };
    lines.push({ ...clean, picks: a.picks, cogsMinor: costOf(db.rolls, a.picks, p.unit === 'piece') });
  }
  const subtotal = priced.subtotalMinor, discount = Math.min(c.discountMinor || 0, subtotal), ship = c.discountMinor || c.shippingFixed ? c.shippingMinor : shippingFor(c.country, c.shippingMinor, db.settings.freeShippingMinor ?? 0, priced);
  const total = subtotal - discount + ship, bp = c.vatBp;
  const salesNet = subtotal - vatOfGross(subtotal, bp), discNet = discount - vatOfGross(discount, bp), shipNet = ship - vatOfGross(ship, bp);
  const vat = total + discNet - salesNet - shipNet;
  let cust = c.customerId ? db.customers.find(x => x.id === c.customerId) : db.customers.find(x => x.email.toLowerCase() === c.email.toLowerCase() && !x.deleted);
  if (!cust) {
    cust = { id: nextId(db, 'C'), name: c.name || '', email: c.email, country: c.country, lang: c.lang, currency: c.displayCurrency, createdAt: c.date, account: false,
      marketing: { status: 'none', at: c.date, source: 'checkout', wording: '' }, source: c.attribution.channel, addresses: [] };
    db.customers.push(cust);
  }
  const at = c.at || new Date().toISOString();
  const o: Order = {
    id: nextId(db, 'O'), number: '', customerId: cust.id, email: c.email, date: c.date, lang: c.lang, displayCurrency: c.displayCurrency, fxMicro: c.fxMicro,
    country: c.country, lines, subtotalMinor: subtotal, discountMinor: discount, shippingMinor: ship, vatMinor: vat, vatBp: bp, totalMinor: total,
    shippingMethod: c.shippingMethod, status: 'paid', refundedMinor: 0, attribution: c.attribution, demo: true, history: [{ at, status: 'paid', by }],
    ...(c.shipTo ? { shipTo: c.shipTo } : {}), ...(c.payMethod ? { payMethod: c.payMethod } : {}),
  };
  o.number = `LN-${o.date.slice(2, 4)}${o.date.slice(5, 7)}-${o.id.slice(2)}`;
  const cogs = lines.reduce((s, l) => s + l.cogsMinor, 0);
  post(db, { date: c.date, memo: `Order ${o.number}`, kind: 'sale', refId: o.id, by, lines: [
    { a: 'bank', dr: total, cr: 0 }, { a: 'discounts', dr: discNet, cr: 0 }, { a: 'sales', dr: 0, cr: salesNet },
    { a: 'shipping_income', dr: 0, cr: shipNet }, { a: 'vat_out', dr: 0, cr: vat }] }, at);
  if (cogs) post(db, { date: c.date, memo: `Cost of ${o.number}`, kind: 'cogs', refId: o.id, by, lines: [{ a: 'cogs', dr: cogs, cr: 0 }, { a: 'inventory', dr: 0, cr: cogs }] }, at);
  const fee = mulDiv(total, db.settings.feePct, 10000) + db.settings.feeFixedMinor;
  if (fee) post(db, { date: c.date, memo: `Payment fee ${o.number}`, kind: 'fee', refId: o.id, by, lines: [{ a: 'fees', dr: fee, cr: 0 }, { a: 'bank', dr: 0, cr: fee }] }, at);
  if (db.settings.shipCostMinor && ship >= 0) post(db, { date: c.date, memo: `Shipping label ${o.number}`, kind: 'expense', refId: o.id, by,
    lines: [{ a: 'shipping_cost', dr: db.settings.shipCostMinor, cr: 0 }, { a: 'bank', dr: 0, cr: db.settings.shipCostMinor }] }, at);
  db.orders.push(o);
  audit(db, by, 'order.placed', o.id, `${o.number} ${total}`, 'customer', at);
  return o;
}
const FLOW: Record<string, string[]> = { paid: ['preparing', 'shipped', 'cancelled'], preparing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [], refunded: [], partially_refunded: ['shipped', 'delivered'] };
export function setOrderStatus(db: DB, orderId: string, status: Order['status'], by: string, tracking?: string): Order {
  const o = db.orders.find(x => x.id === orderId) || fail('unknown_order', orderId);
  if (!FLOW[o.status]?.includes(status)) fail('bad_transition', `${o.status} -> ${status}`);
  if (status === 'cancelled') return cancelOrder(db, orderId, new Date().toISOString().slice(0, 10), 'cancelled before shipping', by);
  o.status = status;
  if (tracking) o.tracking = tracking;
  o.history.push({ at: new Date().toISOString(), status, by, note: tracking });
  audit(db, by, 'order.status', o.id, status);
  return o;
}
/** Cancellation before shipping: refund everything and put the cut lengths back on their rolls. */
export function cancelOrder(db: DB, orderId: string, date: string, reason: string, by: string): Order {
  const o = db.orders.find(x => x.id === orderId) || fail('unknown_order', orderId);
  if (!['paid', 'preparing'].includes(o.status)) fail('cannot_cancel', o.status);
  refundOrder(db, orderId, { date, amountMinor: o.totalMinor - o.refundedMinor, restock: [], reason }, by);
  for (const l of o.lines) for (const pk of l.picks) {
    const r = db.rolls.find(x => x.id === pk.rollId)!;
    r.remainingCm += pk.qty;
    if (r.status === 'remnant' && r.remainingCm >= db.settings.remnantCm) r.status = 'available';
  }
  const cost = o.lines.reduce((s, l) => s + l.cogsMinor, 0);
  if (cost) post(db, { date, memo: `Restock ${o.number}`, kind: 'cogs', refId: o.id, by, lines: [{ a: 'inventory', dr: cost, cr: 0 }, { a: 'cogs', dr: 0, cr: cost }] });
  o.status = 'cancelled';
  o.history.push({ at: new Date().toISOString(), status: 'cancelled', by, note: reason });
  return o;
}
export interface RefundDraft { date: string; amountMinor: number; restock: { line: number; qty: number }[]; reason: string }
/** Refund money; returned pieces come back as separate pieces in quarantine until inspected. */
export function refundOrder(db: DB, orderId: string, d: RefundDraft, by: string): Order {
  const o = db.orders.find(x => x.id === orderId) || fail('unknown_order', orderId);
  if (!pos(d.amountMinor) || d.amountMinor > o.totalMinor - o.refundedMinor) fail('bad_refund_amount', `max ${o.totalMinor - o.refundedMinor}`);
  const vat = vatOfGross(d.amountMinor, o.vatBp);
  post(db, { date: d.date, memo: `Refund ${o.number}: ${d.reason}`, kind: 'refund', refId: o.id, by,
    lines: [{ a: 'refunds', dr: d.amountMinor - vat, cr: 0 }, { a: 'vat_out', dr: vat, cr: 0 }, { a: 'bank', dr: 0, cr: d.amountMinor }] });
  for (const rs of d.restock) {
    const l = o.lines[rs.line] || fail('bad_line');
    if (!pos(rs.qty) || rs.qty > l.qty) fail('bad_qty');
    const src = db.rolls.find(x => x.id === l.picks[0].rollId)!;
    const cost = Math.round(l.cogsMinor * rs.qty / l.qty);
    db.rolls.push({ id: nextId(db, 'R'), productId: l.productId, variantId: l.variantId, initialCm: rs.qty, remainingCm: rs.qty, reservedCm: 0,
      costPerM: Math.round((cost * (l.unit === 'm' ? 100 : 1) / rs.qty) * 10000) / 10000, receivedAt: d.date, dyeLot: src.dyeLot, status: 'quarantine' });
    if (cost) post(db, { date: d.date, memo: `Returned goods ${o.number}`, kind: 'cogs', refId: o.id, by, lines: [{ a: 'inventory', dr: cost, cr: 0 }, { a: 'cogs', dr: 0, cr: cost }] });
  }
  o.refundedMinor += d.amountMinor;
  o.status = o.refundedMinor >= o.totalMinor ? 'refunded' : 'partially_refunded';
  o.history.push({ at: new Date().toISOString(), status: o.status, by, note: d.reason });
  audit(db, by, 'order.refund', o.id, `${d.amountMinor}: ${d.reason}`);
  return o;
}
/** After inspection a returned piece is either resold as a remnant or written off. */
export function inspectReturn(db: DB, rollId: string, resaleable: boolean, date: string, by: string): Roll {
  const r = db.rolls.find(x => x.id === rollId) || fail('unknown_roll', rollId);
  if (r.status !== 'quarantine') fail('not_in_quarantine');
  if (resaleable) { r.status = 'remnant'; audit(db, by, 'stock.inspected', r.id, 'resaleable'); return r; }
  return writeOff(db, rollId, r.remainingCm, date, 'damaged on return', by, true);
}
export function writeOff(db: DB, rollId: string, qty: number, date: string, reason: string, by: string, anyStatus = false): Roll {
  const r = db.rolls.find(x => x.id === rollId) || fail('unknown_roll', rollId);
  const avail = anyStatus ? r.remainingCm - r.reservedCm : free(r);
  if (!pos(qty) || qty > avail) fail('bad_qty', `max ${avail}`);
  const cost = costOf(db.rolls, [{ rollId, qty }], perPiece(db)(r));
  r.remainingCm -= qty;
  if (!r.remainingCm) r.status = 'damaged';
  if (cost) post(db, { date, memo: `Write-off ${r.id}: ${reason}`, kind: 'writeoff', refId: r.id, by, lines: [{ a: 'shrinkage', dr: cost, cr: 0 }, { a: 'inventory', dr: 0, cr: cost }] });
  audit(db, by, 'stock.writeoff', r.id, `${qty}: ${reason}`);
  return r;
}
export const EXPENSE_ACCT: Record<Expense['category'], Acct> = { ads: 'ads', packaging: 'packaging', shipping: 'shipping_cost', fees: 'fees', software: 'software', other: 'other' };
export function recordExpense(db: DB, d: Omit<Expense, 'id' | 'entryId'>, by: string): Expense {
  if (!pos(d.amountMinor) || d.vatMinor < 0 || d.vatMinor >= d.amountMinor) fail('bad_amount');
  const x: Expense = { ...d, id: nextId(db, 'EX'), entryId: '' };
  x.entryId = post(db, { date: d.date, memo: d.note || d.category, kind: 'expense', refId: x.id, by,
    lines: [{ a: EXPENSE_ACCT[d.category], dr: d.amountMinor - d.vatMinor, cr: 0 }, { a: 'vat_in', dr: d.vatMinor, cr: 0 }, { a: 'bank', dr: 0, cr: d.amountMinor }] }).id;
  db.expenses.push(x);
  audit(db, by, 'expense.recorded', x.id, `${d.category} ${d.amountMinor}`);
  return x;
}

// ---------- reports ----------
const within = (month: string) => ({ from: `${month}-01`, to: `${month}-31` });
const prevDay = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
export function monthReport(db: DB, month: string) {
  const w = within(month), cr = (a: Acct) => neg(bal(db, a, w)), dr = (a: Acct) => bal(db, a, w);
  const salesNet = cr('sales'), discounts = dr('discounts'), refunds = dr('refunds'), shippingIncome = cr('shipping_income');
  const netSales = salesNet - discounts - refunds, cogs = dr('cogs'), grossProfit = netSales - cogs;
  const opex = { shipping: dr('shipping_cost'), packaging: dr('packaging'), fees: dr('fees'), ads: dr('ads'), software: dr('software'), other: dr('other'), shrinkage: dr('shrinkage') };
  const contribution = grossProfit + shippingIncome - opex.shipping - opex.packaging - opex.fees;
  const netOperating = contribution - opex.ads - opex.software - opex.other - opex.shrinkage;
  const orders = db.orders.filter(o => o.date.startsWith(month));
  const live = orders.filter(o => o.status !== 'cancelled');
  const firstOrder = new Map<string, string>();
  for (const o of [...db.orders].sort((a, b) => a.date.localeCompare(b.date))) if (o.customerId && !firstOrder.has(o.customerId)) firstOrder.set(o.customerId, o.date);
  const custs = new Set(live.map(o => o.customerId));
  const newCust = [...custs].filter(id => id && firstOrder.get(id)!.startsWith(month)).length;
  const sumKind = (a: Acct, kind: Entry['kind'], sign: 1 | -1) => sign * bal(db, a, { ...w, kind });
  return {
    month, salesNet, discounts, refunds, netSales, shippingIncome, cogs, grossProfit, grossMarginPct: netSales ? Math.round(grossProfit * 1000 / netSales) / 10 : 0,
    opex, contribution, netOperating,
    vatCollected: cr('vat_out'), vatDeductible: dr('vat_in'),
    purchasesNet: sumKind('inventory', 'purchase', 1), purchasesGross: sumKind('ap', 'purchase', -1),
    supplierPayments: sumKind('ap', 'payment', 1), supplierCredits: sumKind('ap', 'credit', 1),
    apOpening: neg(bal(db, 'ap', { to: prevDay(w.from) })), apClosing: neg(bal(db, 'ap', { to: w.to })),
    inventoryClosing: bal(db, 'inventory', { to: w.to }), cashClosing: bal(db, 'bank', { to: w.to }),
    orders: live.length, cancelled: orders.length - live.length, customers: custs.size, newCustomers: newCust, returningCustomers: custs.size - newCust,
    metresSold: live.reduce((s, o) => s + o.lines.filter(l => l.unit === 'm').reduce((t, l) => t + l.qty, 0), 0) / 100,
    unitsSold: live.reduce((s, o) => s + o.lines.filter(l => l.unit === 'piece').reduce((t, l) => t + l.qty, 0), 0),
    paidByCustomers: live.reduce((s, o) => s + o.totalMinor, 0),
    aovMinor: live.length ? Math.round(live.reduce((s, o) => s + o.totalMinor, 0) / live.length) : 0,
  };
}
export type Statement = { opening: number; purchases: number; payments: number; credits: number; closing: number; lines: { date: string; kind: string; memo: string; debit: number; credit: number; balance: number }[] };
/** Closing = opening + purchases - payments - credits. Reversals appear as their own lines. */
export function supplierStatement(db: DB, supplierId: string, from = '0000-01-01', to = '9999-12-31'): Statement {
  const opening = from <= '0000-01-01' ? 0 : owed(db, supplierId, prevDay(from));
  let bal2 = opening, purchases = 0, payments = 0, credits = 0;
  const lines: Statement['lines'] = [];
  for (const e of [...db.journal].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    if (e.date < from || e.date > to) continue;
    for (const l of e.lines) {
      if (l.a !== 'ap' || l.party !== supplierId) continue;
      const delta = l.cr - l.dr;
      if (e.kind === 'purchase') purchases += delta; else if (e.kind === 'payment') payments -= delta; else if (e.kind === 'credit') credits -= delta;
      bal2 += delta;
      lines.push({ date: e.date, kind: e.kind, memo: e.memo, debit: l.dr, credit: l.cr, balance: bal2 });
    }
  }
  return { opening, purchases, payments, credits, closing: bal2, lines };
}
export function supplierBalances(db: DB) {
  return db.suppliers.map(s => {
    const due = owed(db, s.id);
    const pays = db.payments.filter(p => p.supplierId === s.id && !p.reversed).sort((a, b) => b.date.localeCompare(a.date));
    const overdue = db.purchases.filter(p => p.supplierId === s.id && p.status === 'received' && p.grossMinor > p.paidMinor && p.dueDate < new Date().toISOString().slice(0, 10)).length;
    return { supplier: s, due: Math.max(0, due), advance: Math.max(0, -due), lastPayment: pays[0]?.date || null, overdue,
      status: due > 0 ? 'outstanding' : due < 0 ? 'advance' : 'cleared' };
  });
}
export function trialBalance(db: DB, to?: string) {
  const rows = (Object.keys(ACCOUNTS) as Acct[]).map(a => {
    let dr = 0, cr = 0;
    for (const e of db.journal) if (!to || e.date <= to) for (const l of e.lines) if (l.a === a) { dr += l.dr; cr += l.cr; }
    return { a, ...ACCOUNTS[a], dr, cr, balance: dr - cr };
  });
  const tdr = rows.reduce((s, r) => s + r.dr, 0), tcr = rows.reduce((s, r) => s + r.cr, 0);
  return { rows, dr: tdr, cr: tcr, balanced: tdr === tcr };
}
/** Physical rolls at cost against the ledger; small differences are rounding on cut lengths. */
export function reconcile(db: DB) {
  const tb = trialBalance(db);
  const ledgerStock = bal(db, 'inventory'), rollStock = stockValue(db.rolls, perPiece(db));
  const apLedger = neg(bal(db, 'ap'));
  const apDocs = db.purchases.filter(p => p.status === 'received').reduce((s, p) => s + p.grossMinor, 0)
    - db.payments.filter(p => !p.reversed).reduce((s, p) => s + p.amountMinor, 0) - db.credits.reduce((s, c) => s + c.amountMinor, 0);
  return { balanced: tb.balanced, ledgerStock, rollStock, stockDiff: ledgerStock - rollStock, apLedger, apDocs, apDiff: apLedger - apDocs,
    negativeStock: db.rolls.filter(r => r.remainingCm < 0).length };
}
export function checklist(db: DB, month: string) {
  const w = within(month), items: { id: string; level: 'error' | 'warn' | 'info'; count: number }[] = [];
  const add = (id: string, level: 'error' | 'warn' | 'info', count: number) => { if (count) items.push({ id, level, count }); };
  const rec = reconcile(db);
  add('unbalanced', 'error', rec.balanced ? 0 : 1);
  add('negative_stock', 'error', rec.negativeStock);
  add('stock_mismatch', 'warn', Math.abs(rec.stockDiff) > db.rolls.length ? 1 : 0);
  add('missing_invoice', 'warn', db.purchases.filter(p => p.date >= w.from && p.date <= w.to && p.status === 'received' && !p.attachment).length);
  add('payment_no_ref', 'warn', db.payments.filter(p => p.date >= w.from && p.date <= w.to && !p.ref && !p.reversed).length);
  add('refund_open', 'warn', db.tickets.filter(t => t.status === 'open' && /rembours|refund/i.test(t.subject)).length);
  add('missing_cost', 'error', db.products.filter(p => p.status === 'published' && !p.costMinor).length);
  add('price_below_cost', 'warn', db.products.filter(p => p.status === 'published' && p.costMinor && p.priceMinor <= p.costMinor * (1 + db.settings.vatBp / 10000)).length);
  add('unclassified_expense', 'warn', db.expenses.filter(x => x.date >= w.from && x.date <= w.to && x.category === 'other' && !x.note).length);
  const seen = new Map<string, number>();
  for (const p of db.payments) if (!p.reversed) { const k = `${p.supplierId}|${p.amountMinor}|${p.date}`; seen.set(k, (seen.get(k) || 0) + 1); }
  add('possible_duplicate', 'warn', [...seen.values()].filter(n => n > 1).length);
  add('supplier_outstanding', 'info', supplierBalances(db).filter(s => s.due > 0).length);
  add('quarantine_stock', 'info', db.rolls.filter(r => r.status === 'quarantine').length);
  return items;
}
export function closeMonth(db: DB, month: string, by: string, acknowledged: boolean, role: string) {
  if (role !== 'owner' && role !== 'operations') fail('forbidden');
  const items = checklist(db, month);
  if (items.some(i => i.level === 'error')) fail('checklist_errors', 'fix the errors before closing', items);
  if (items.some(i => i.level === 'warn') && !acknowledged) fail('needs_ack', 'review the warnings, then confirm', items);
  let p = db.periods.find(x => x.month === month);
  if (!p) { p = { month, status: 'open', notes: [] }; db.periods.push(p); }
  if (p.status === 'closed') fail('already_closed');
  p.status = 'closed'; p.closedAt = new Date().toISOString(); p.closedBy = by; p.snapshot = monthReport(db, month);
  p.notes.push(`closed by ${by}${items.length ? ` with ${items.length} reviewed items` : ''}`);
  audit(db, by, 'period.closed', month, '', role);
  return p;
}
export function reopenMonth(db: DB, month: string, reason: string, by: string, role: string) {
  if (role !== 'owner') fail('forbidden', 'only the owner can reopen a closed month');
  if (!reason.trim()) fail('reason_required');
  const p = db.periods.find(x => x.month === month && x.status === 'closed') || fail('not_closed');
  p.status = 'open'; p.notes.push(`reopened by ${by}: ${reason}`);
  audit(db, by, 'period.reopened', month, reason, role);
  return p;
}
export function productPerformance(db: DB, from = '0000-01-01', to = '9999-12-31') {
  const m = new Map<string, { productId: string; qty: number; unit: Unit; revenueNet: number; cogs: number; orders: number }>();
  for (const o of db.orders) {
    if (o.date < from || o.date > to || o.status === 'cancelled') continue;
    for (const l of o.lines) {
      const r = m.get(l.productId) || { productId: l.productId, qty: 0, unit: l.unit, revenueNet: 0, cogs: 0, orders: 0 };
      r.qty += l.qty; r.revenueNet += l.totalMinor - vatOfGross(l.totalMinor, o.vatBp); r.cogs += l.cogsMinor; r.orders++;
      m.set(l.productId, r);
    }
  }
  return [...m.values()].map(r => ({ ...r, gp: r.revenueNet - r.cogs, marginPct: r.revenueNet ? Math.round((r.revenueNet - r.cogs) * 1000 / r.revenueNet) / 10 : 0 }))
    .sort((a, b) => b.gp - a.gp);
}
export function lowStock(db: DB) {
  const out: { productId: string; variantId: string; free: number; max: number; unit: Unit }[] = [];
  for (const p of db.products) for (const v of p.variants) {
    if (p.status !== 'published') continue;
    const rs = rollsOf(db.rolls, p.id, v.id), f = totalFree(rs);
    if (f < (p.unit === 'm' ? db.settings.lowStockCm : 5)) out.push({ productId: p.id, variantId: v.id, free: f, max: maxPiece(rs), unit: p.unit });
  }
  return out;
}
