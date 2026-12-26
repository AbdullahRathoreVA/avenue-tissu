import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyDb } from '../src/core/db.ts';
import type { DB, ProductPrivate } from '../src/core/types.ts';
import * as B from '../src/core/books.ts';
import { allocate } from '../src/core/inventory.ts';

const prod = (id: string, over: Partial<ProductPrivate> = {}): ProductPrivate => ({
  id, type: 'poplin', material: 'cotton', construction: 'woven', composition: [['cotton', 100]], widthCm: 145, gsm: 120, stretchPct: 0, stretchWay: 0,
  opacity: 'opaque', drape: 2, sheen: 0, pattern: 'solid', motif: 'x', scaleCm: 0, repeatCm: 0, direction: 'none', priceMinor: 900, unit: 'm', incCm: 10, minCm: 50,
  uses: [], seasons: [], care: [], certifications: [], collections: [], status: 'published', name: { fr: id }, editorial: {}, reviewed: [], createdAt: '2026-01-01',
  variants: [{ id: 'v1', sku: `${id}-V1`, colour: 'blue', hex: '#3e5f86' }], costMinor: 400, supplierId: 'S1', keywords: '', ...over,
});
function setup(vatBp = 2000): DB {
  const db = emptyDb({ vatBp, feePct: 0, feeFixedMinor: 0 });
  db.suppliers.push({ id: 'S1', name: 'Supplier A', contact: '', email: '', phone: '', address: '', currency: 'EUR', terms: '30 days', notes: '' },
    { id: 'S2', name: 'Supplier B', contact: '', email: '', phone: '', address: '', currency: 'EUR', terms: '', notes: '' });
  db.products.push(prod('P1'), prod('P2'), prod('P3'));
  B.openBooks(db, '2026-01-01', 1_000_000, 't');
  return db;
}
const buy = (db: DB, inv: string, date: string, gross: number, sid = 'S1') => // gross invoice incl. 20 % VAT, one 100 m roll
  B.savePurchase(db, { supplierId: sid, invoiceNo: inv, date, vatMinor: gross / 6, lines: [{ productId: 'P1', variantId: 'v1', rolls: [10000], unitCostMinor: (gross * 5 / 6) / 100 }] }, 't');

test('supplier scenario: 300 opening, 1200 purchase, 100 credit, 900 paid -> 500, then 500 settles to 0 with history kept', () => {
  const db = setup();
  buy(db, 'INV-DEC', '2026-01-10', 30000);
  buy(db, 'INV-FEB', '2026-02-05', 120000);
  B.recordCredit(db, { supplierId: 'S1', date: '2026-02-12', amountMinor: 10000, reason: 'damaged roll' }, 't');
  const r1 = B.recordPayment(db, { supplierId: 'S1', date: '2026-02-20', amountMinor: 90000, method: 'transfer', ref: 'VIR-1', idemKey: 'k1' }, 't');
  assert.equal(r1.before, 140000); assert.equal(r1.after, 50000);
  const feb = B.supplierStatement(db, 'S1', '2026-02-01', '2026-02-28');
  assert.deepEqual([feb.opening, feb.purchases, feb.credits, feb.payments, feb.closing], [30000, 120000, 10000, 90000, 50000]);
  const s = B.settleSupplier(db, 'S1', { date: '2026-02-27', method: 'transfer', ref: 'VIR-2', idemKey: 'k2' }, 't');
  assert.equal(s.payment.amountMinor, 50000); assert.equal(s.after, 0);
  const all = B.supplierStatement(db, 'S1');
  assert.deepEqual([all.opening, all.purchases, all.credits, all.payments, all.closing], [0, 150000, 10000, 140000, 0]);
  assert.equal(all.lines.length, 5);
  assert.equal(B.supplierBalances(db).find(x => x.supplier.id === 'S1')!.status, 'cleared');
  assert.ok(B.trialBalance(db).balanced);
  // payments only move money between bank and the supplier account, never into costs
  assert.ok(db.journal.filter(e => e.kind === 'payment').every(e => e.lines.every(l => l.a === 'ap' || l.a === 'bank')));
});

test('the same payment cannot be recorded twice', () => {
  const db = setup();
  buy(db, 'I1', '2026-01-10', 60000);
  B.recordPayment(db, { supplierId: 'S1', date: '2026-01-11', amountMinor: 10000, method: 'transfer', ref: 'R1', idemKey: 'same' }, 't');
  assert.throws(() => B.recordPayment(db, { supplierId: 'S1', date: '2026-01-11', amountMinor: 10000, method: 'transfer', ref: 'R2', idemKey: 'same' }, 't'), /already recorded/);
  assert.throws(() => B.recordPayment(db, { supplierId: 'S1', date: '2026-01-11', amountMinor: 10000, method: 'transfer', ref: 'r1', idemKey: 'other' }, 't'), /reference/);
  assert.throws(() => buy(db, 'i1', '2026-01-12', 60000), /already recorded/);
});

test('overpayment shows as an advance; reversal restores the balance', () => {
  const db = setup();
  buy(db, 'I1', '2026-01-10', 60000);
  const p = B.recordPayment(db, { supplierId: 'S1', date: '2026-01-11', amountMinor: 70000, method: 'transfer', ref: 'R1', idemKey: 'a' }, 't');
  assert.equal(p.after, -10000);
  assert.equal(B.supplierBalances(db)[0].advance, 10000);
  B.reversePayment(db, p.payment.id, '2026-01-12', 'typed wrong amount', 't');
  assert.equal(B.owed(db, 'S1'), 60000);
  assert.equal(db.purchases[0].paidMinor, 0);
  assert.equal(db.journal.filter(e => e.kind === 'payment').length, 2); // original and its reversal are both kept
});

test('profit: 100 m at 4 EUR, 60 m sold at 9 EUR -> revenue 540, COGS 240, GP 300, stock 160 (no VAT)', () => {
  const db = setup(0);
  db.products[0].priceMinor = 900;
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'A', date: '2026-03-01', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [10000], unitCostMinor: 400 }] }, 't');
  B.placeOrder(db, { lines: [{ productId: 'P1', variantId: 'v1', qty: 6000 }], email: 'a@example.com', country: 'FR', lang: 'fr', displayCurrency: 'EUR', fxMicro: 1_000_000,
    shippingMethod: 'pickup', shippingMinor: 0, vatBp: 0, attribution: { source: '', medium: '', campaign: '', channel: 'direct' }, date: '2026-03-05' });
  const m = B.monthReport(db, '2026-03');
  assert.deepEqual([m.netSales, m.cogs, m.grossProfit, m.inventoryClosing, m.metresSold], [54000, 24000, 30000, 16000, 60]);
  const rec = B.reconcile(db);
  assert.equal(rec.stockDiff, 0); assert.ok(rec.balanced);
});

test('a later, more expensive purchase does not rewrite earlier profit', () => {
  const db = setup(0);
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'A', date: '2026-03-01', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [1000], unitCostMinor: 400 }] }, 't');
  const sale = (date: string) => B.placeOrder(db, { lines: [{ productId: 'P1', variantId: 'v1', qty: 500 }], email: 'a@example.com', country: 'FR', lang: 'fr', displayCurrency: 'EUR',
    fxMicro: 1_000_000, shippingMethod: 'pickup', shippingMinor: 0, vatBp: 0, attribution: { source: '', medium: '', campaign: '', channel: 'direct' }, date });
  sale('2026-03-05');
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'B', date: '2026-04-01', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [1000], unitCostMinor: 600 }] }, 't');
  assert.equal(B.monthReport(db, '2026-03').cogs, 2000);
});

test('weighted average costing revalues stock on receipt', () => {
  const db = setup(0);
  db.settings.costing = 'wac';
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'A', date: '2026-03-01', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [1000], unitCostMinor: 400 }] }, 't');
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'B', date: '2026-03-02', vatMinor: 0, lines: [{ productId: 'P1', variantId: 'v1', rolls: [1000], unitCostMinor: 600 }] }, 't');
  assert.ok(db.rolls.every(r => r.costPerM === 500));
  assert.equal(B.reconcile(db).stockDiff, 0);
});

test('continuous cut: 8 m + 3 m rolls cannot give one 10 m piece, can give two pieces when accepted', () => {
  const rolls = [8, 3].map((m, i) => ({ id: `r${i}`, productId: 'P', variantId: 'v', initialCm: m * 100, remainingCm: m * 100, reservedCm: 0, costPerM: 400, receivedAt: `2026-01-0${i + 1}`, dyeLot: '', status: 'available' as const }));
  const a = allocate(rolls, 1000, { split: false, costing: 'roll' });
  assert.equal(a.ok, false); assert.equal(a.ok ? '' : a.reason, 'no_continuous'); assert.equal(a.ok ? 0 : a.max, 800);
  const b = allocate(rolls, 1000, { split: true, costing: 'roll' });
  assert.ok(b.ok); assert.deepEqual(b.ok && b.picks.map(p => p.qty), [800, 200]);
  const c = allocate(rolls, 250, { split: false, costing: 'roll' });
  assert.deepEqual(c.ok && c.picks, [{ rollId: 'r1', qty: 250 }]); // best fit keeps the long roll whole
  assert.equal(allocate(rolls, 1200, { split: true, costing: 'roll' }).ok, false);
});

test('orders: server price, VAT split, cancel restocks, refund to quarantine, closed month refuses postings', () => {
  const db = setup();
  B.savePurchase(db, { supplierId: 'S1', invoiceNo: 'A', date: '2026-05-01', lines: [{ productId: 'P1', variantId: 'v1', rolls: [500, 300], unitCostMinor: 400 }] }, 't');
  const base = { email: 'b@example.com', country: 'FR', lang: 'fr' as const, displayCurrency: 'EUR', fxMicro: 1_000_000, shippingMethod: 'home', shippingMinor: 690, vatBp: 2000, attribution: { source: '', medium: '', campaign: '', channel: 'direct' } };
  assert.throws(() => B.placeOrder(db, { ...base, lines: [{ productId: 'P1', variantId: 'v1', qty: 600 }], date: '2026-05-02' }), /changed/);
  assert.throws(() => B.placeOrder(db, { ...base, lines: [{ productId: 'P1', variantId: 'v1', qty: 155 }], date: '2026-05-02' }), /changed/);
  const o = B.placeOrder(db, { ...base, lines: [{ productId: 'P1', variantId: 'v1', qty: 250 }], date: '2026-05-02' });
  assert.equal(o.totalMinor, 2250 + 690);
  assert.equal(o.lines[0].picks[0].rollId, db.rolls[1].id);
  B.cancelOrder(db, o.id, '2026-05-03', 'customer changed mind', 't');
  assert.equal(db.rolls[1].remainingCm, 300);
  const o2 = B.placeOrder(db, { ...base, lines: [{ productId: 'P1', variantId: 'v1', qty: 200 }], date: '2026-05-04' });
  B.refundOrder(db, o2.id, { date: '2026-05-10', amountMinor: 1800, restock: [{ line: 0, qty: 200 }], reason: 'return' }, 't');
  assert.equal(db.rolls.at(-1)!.status, 'quarantine');
  assert.equal(o2.status, 'partially_refunded');
  assert.equal(B.reconcile(db).stockDiff, 0);
  assert.ok(B.trialBalance(db).balanced);
  B.closeMonth(db, '2026-05', 't', true, 'owner');
  assert.throws(() => B.recordExpense(db, { date: '2026-05-20', category: 'packaging', amountMinor: 1200, vatMinor: 200, note: 'boxes' }, 't'), /closed/);
  assert.throws(() => B.reopenMonth(db, '2026-05', 'fix', 'u', 'operations'), /owner/);
  B.reopenMonth(db, '2026-05', 'late invoice', 'u', 'owner');
  B.recordExpense(db, { date: '2026-05-20', category: 'packaging', amountMinor: 1200, vatMinor: 200, note: 'boxes' }, 't');
  assert.equal(B.monthReport(db, '2026-05').opex.packaging, 1000);
});

test('a received purchase whose stock was cut cannot be cancelled; an untouched one can', () => {
  const db = setup();
  const p = B.savePurchase(db, { supplierId: 'S2', invoiceNo: 'X', date: '2026-06-01', lines: [{ productId: 'P2', variantId: 'v1', rolls: [1000], unitCostMinor: 300 }] }, 't');
  B.cancelPurchase(db, p.id, '2026-06-02', 'wrong supplier', 't');
  assert.equal(B.owed(db, 'S2'), 0);
  assert.equal(db.rolls.find(r => r.purchaseId === p.id)!.status, 'returned');
  const q = B.savePurchase(db, { supplierId: 'S2', invoiceNo: 'Y', date: '2026-06-03', lines: [{ productId: 'P2', variantId: 'v1', rolls: [1000], unitCostMinor: 300 }] }, 't');
  B.placeOrder(db, { lines: [{ productId: 'P2', variantId: 'v1', qty: 100 }], email: 'c@example.com', country: 'FR', lang: 'fr', displayCurrency: 'EUR', fxMicro: 1_000_000,
    shippingMethod: 'home', shippingMinor: 0, vatBp: 2000, attribution: { source: '', medium: '', campaign: '', channel: 'direct' }, date: '2026-06-04' });
  assert.throws(() => B.cancelPurchase(db, q.id, '2026-06-05', 'x', 't'), /already cut/);
});
