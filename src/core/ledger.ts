// The owner's account of Avenue Tissu: one internal ledger for the shop and its owner (owner update of 2 December 2026;
// one owner since 19 December 2026, no names and no split of the result). It answers three questions in plain figures:
// what did the shop earn, what did the owner put in or take out, and what does the shop owe the owner today (the
// balance may go negative: the owner then owes the shop).
//
// Entries, each dated and never edited (a correction is a reversal, as in core/books.ts):
//   purchase    cloth bought (amount), paid by the owner out of pocket or by the shop's money
//   sale        an invoice: its amount excl. VAT, and the purchase cost of the metres sold
//   expense     advertising, packaging, postage, software, other; paid by the owner or by the shop
//   withdrawal  the owner takes money out of the shop
//   reversal    cancels one earlier entry, whole
//   transfer    read, never entered any more: before 19 December 2026 the ledger had two partners, and a transfer was
//               one of them paying the other. Both are the one owner now, so a transfer moves no figure.
//
// Result = sales excl. VAT − cost of the metres sold − expenses; all of it is the owner's. The owner's balance =
//   what the owner paid out of pocket (purchases, expenses) + the result − withdrawals.
// Rows written for partner A or B count for the owner (payerOf); what is stored is read, never rewritten.
// Pure functions: the Worker stores the rows, the admin and the Excel export show the same computed figures.

export type Payer = 'owner' | 'shop';
export const ENTRY_KINDS = ['purchase', 'sale', 'expense', 'transfer', 'withdrawal', 'reversal'] as const;
export type EntryKind = typeof ENTRY_KINDS[number];
/** What the back office may enter: a sale comes from its invoice, a reversal from « Cancel », a transfer no more. */
export const TYPED_KINDS = ['purchase', 'expense', 'withdrawal'] as const;
// Meta Ads, Google Ads and delivery have their own lines (Abdullah, 20 Dec 2026); « postage » is every delivery the shop pays
export const EXPENSE_CATEGORIES = ['meta-ads', 'google-ads', 'advertising', 'postage', 'packaging', 'software', 'other'] as const;
export type ExpenseCategory = typeof EXPENSE_CATEGORIES[number];

export interface Entry {
  id: string; day: string; kind: EntryKind; amountMinor: number;
  /** purchase, expense: who paid, the owner out of pocket or the shop. withdrawal: the owner. */
  payer?: Payer;
  category?: ExpenseCategory;
  /** sale: the purchase cost of the metres sold, from each product's private purchase price. */
  cogsMinor?: number;
  /** sale: the invoice number. reversal: the id of the entry it cancels. */
  ref?: string;
  note?: string; at?: string; by?: string;
}
export interface LedgerSettings { /** entries dated in this month or before are refused (YYYY-MM), '' when no month is closed */ closedThrough: string; vatBp: number }
export const DEFAULT_LEDGER_SETTINGS: LedgerSettings = { closedThrough: '', vatBp: 2000 };

/** Who paid, as stored: 'owner' or 'shop'; partner A or B of the two-partner ledger is the owner. Anything else is no one. */
export const payerOf = (v: unknown): Payer | undefined => v === 'shop' ? 'shop' : v === 'owner' || v === 'a' || v === 'b' ? 'owner' : undefined;

const DAY = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/;
const clean = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
/** The settings as stored, checked: the closed month and the VAT rate of new invoices. Anything else (the names and the
 *  part of the result saved by the two-partner ledger) is ignored. */
export function cleanLedgerSettings(v: unknown): LedgerSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, vat = Math.round(Number(o.vatBp));
  return {
    closedThrough: typeof o.closedThrough === 'string' && MONTH.test(o.closedThrough) ? o.closedThrough : '',
    vatBp: Number.isFinite(vat) && vat >= 0 && vat <= 3000 ? vat : DEFAULT_LEDGER_SETTINGS.vatBp,
  };
}
export const isClosed = (day: string, s: Pick<LedgerSettings, 'closedThrough'>) => !!s.closedThrough && day.slice(0, 7) <= s.closedThrough;

export type Checked = { ok: true; entry: Omit<Entry, 'id'> } | { ok: false; error: string };
/** An entry typed in the admin, checked: the server stores nothing outside these bounds. A page opened before the
 *  change sends `partner` A or B: it is read as the owner. */
export function checkEntry(v: unknown, s: LedgerSettings, today: string): Checked {
  const no = (error: string): Checked => ({ ok: false, error });
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const kind = String(o.kind) as EntryKind, day = String(o.day || ''), amountMinor = Number(o.amountMinor);
  if (kind === 'sale') return no('sales come from invoices: issue the invoice and the sale is entered');
  if (!(TYPED_KINDS as readonly string[]).includes(kind)) return no('choose what the entry is');
  if (!DAY.test(day) || Number.isNaN(Date.parse(day)) || new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) !== day) return no('the date must be a real day (YYYY-MM-DD)');
  if (day > today) return no('the date is in the future');
  if (isClosed(day, s)) return no(`the month ${day.slice(0, 7)} is closed: date the entry in an open month`);
  if (!Number.isInteger(amountMinor) || amountMinor <= 0 || amountMinor > 100_000_000) return no('the amount must be above zero');
  const note = clean(o.note, 200), payer = payerOf(o.payer ?? o.partner);
  if (kind === 'withdrawal') {
    if (payer === 'shop') return no('a withdrawal is money the owner takes out of the shop');
    return { ok: true, entry: { day, kind, amountMinor, payer: 'owner', ...(note ? { note } : {}) } };
  }
  if (!payer) return no('say who paid: the owner or the shop');
  if (kind === 'expense' && !(EXPENSE_CATEGORIES as readonly string[]).includes(String(o.category))) return no('choose the kind of expense');
  return { ok: true, entry: { day, kind, amountMinor, payer, ...(kind === 'expense' ? { category: o.category as ExpenseCategory } : {}), ...(note ? { note } : {}) } };
}
/** May this entry be reversed? Once, never a reversal itself, never in a closed month (the reversal is dated today). */
export function checkReversal(entries: Entry[], id: string, s: LedgerSettings, today: string): { ok: true; target: Entry } | { ok: false; error: string } {
  const target = entries.find(e => e.id === id);
  if (!target) return { ok: false, error: 'no such entry' };
  if (target.kind === 'reversal') return { ok: false, error: 'a reversal cannot be reversed: enter the entry again' };
  if (entries.some(e => e.kind === 'reversal' && e.ref === id)) return { ok: false, error: 'this entry is already reversed' };
  if (isClosed(today, s)) return { ok: false, error: 'this month is closed' };
  return { ok: true, target };
}

/** The owner's line: paid out of pocket, taken out, and the balance (paid in + the result − taken out). */
export interface OwnerLine { paidInMinor: number; withdrawnMinor: number; balanceMinor: number }
export interface Summary {
  salesMinor: number; cogsMinor: number; expensesMinor: number; resultMinor: number; purchasesMinor: number;
  /** cloth bought and not yet sold, at purchase price */
  stockMinor: number;
  expenses: Record<ExpenseCategory, number>;
  /** what the shop owes the owner; negative: what the owner owes the shop */
  owner: OwnerLine;
  /** the shop's own money: sales received − what the shop itself paid − withdrawals (VAT aside: this is the owner's view, excl. VAT) */
  shopMinor: number;
  entries: number; reversed: number;
}
/** One month: its result, and the owner's balance at its end. */
export interface MonthRow { month: string; salesMinor: number; cogsMinor: number; expensesMinor: number; resultMinor: number; balanceMinor: number }
/** The live entries: reversed ones and their reversals taken out. */
export function liveEntries(entries: Entry[]): Entry[] {
  const gone = new Set(entries.filter(e => e.kind === 'reversal' && e.ref).map(e => e.ref!));
  return entries.filter(e => e.kind !== 'reversal' && !gone.has(e.id));
}
export function summarise(entries: Entry[], through = '9999-12-31'): Summary {
  const live = liveEntries(entries).filter(e => e.day <= through);
  const out: Summary = { salesMinor: 0, cogsMinor: 0, expensesMinor: 0, resultMinor: 0, purchasesMinor: 0, stockMinor: 0, expenses: Object.fromEntries(EXPENSE_CATEGORIES.map(c => [c, 0])) as Summary['expenses'],
    owner: { paidInMinor: 0, withdrawnMinor: 0, balanceMinor: 0 }, shopMinor: 0, entries: live.length, reversed: entries.filter(e => e.kind === 'reversal').length };
  for (const e of live) {
    const byOwner = payerOf(e.payer) === 'owner';
    if (e.kind === 'purchase') { out.purchasesMinor += e.amountMinor; if (byOwner) out.owner.paidInMinor += e.amountMinor; else out.shopMinor -= e.amountMinor; }
    else if (e.kind === 'sale') { out.salesMinor += e.amountMinor; out.cogsMinor += e.cogsMinor || 0; out.shopMinor += e.amountMinor; }
    else if (e.kind === 'expense') { out.expensesMinor += e.amountMinor; out.expenses[e.category || 'other'] += e.amountMinor; if (byOwner) out.owner.paidInMinor += e.amountMinor; else out.shopMinor -= e.amountMinor; }
    else if (e.kind === 'withdrawal' && byOwner) { out.owner.withdrawnMinor += e.amountMinor; out.shopMinor -= e.amountMinor; }
    // a transfer went from one partner to the other, both the one owner now: it moves no figure
  }
  out.resultMinor = out.salesMinor - out.cogsMinor - out.expensesMinor;
  out.stockMinor = out.purchasesMinor - out.cogsMinor;
  out.owner.balanceMinor = out.owner.paidInMinor + out.resultMinor - out.owner.withdrawnMinor;
  return out;
}
/** Month by month (YYYY-MM): the result of the month and the owner's balance at its end. */
export function monthly(entries: Entry[]): MonthRow[] {
  const months = [...new Set(liveEntries(entries).map(e => e.day.slice(0, 7)))].sort();
  let prev = summarise([]);
  return months.map(month => {
    const end = summarise(entries, month + '-31');
    const row = { month, salesMinor: end.salesMinor - prev.salesMinor, cogsMinor: end.cogsMinor - prev.cogsMinor, expensesMinor: end.expensesMinor - prev.expensesMinor, resultMinor: end.resultMinor - prev.resultMinor, balanceMinor: end.owner.balanceMinor };
    prev = end;
    return row;
  });
}
/** The cost of the metres an invoice sold: each line's length × the product's private purchase price per metre (or per piece). */
/** One product line of an invoice: its item number without the colour, what was sold and the purchase price of its fabric. */
export interface ProductLine { ref: string; name: string; unit: 'm' | 'piece'; qty: number; htMinor: number; buyMinor: number | null }
export interface ProductProfit { ref: string; name: string; cm: number; pieces: number; lines: number; salesMinor: number; cogsMinor: number; profitMinor: number; costKnown: boolean }
/** The product lines of an invoice as it is kept (label, « colour · AT-000010-03 », « 2,50 m » or « 2 »): a line without an
 * item number (the delivery) is not a product. `costOf` gives a design's purchase price, null when it is not entered. */
export function productLinesOf(lines: { label: string; detail?: string; qty: string; htMinor: number }[], costOf: (ref: string) => number | null): ProductLine[] {
  const out: ProductLine[] = [];
  for (const l of lines) {
    const sku = (l.detail || '').split(' · ').map(x => x.trim()).find(x => /^AT-\d{6}(-\d{2,})?$/.test(x));
    if (!sku) continue;
    const ref = sku.replace(/^(AT-\d{6}).*$/, '$1'), q = String(l.qty || '').replace(/[\s\u00a0\u202f]/g, ''), m = /^([\d.,]+)m$/.exec(q);
    const qty = m ? Math.round(Number(m[1].replace(',', '.')) * 100) : Math.round(Number(q.replace(',', '.')));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    out.push({ ref, name: l.label, unit: m ? 'm' : 'piece', qty, htMinor: l.htMinor, buyMinor: costOf(ref) });
  }
  return out;
}
/** Profit per product (owner, 23 Dec 2026): sales excl. VAT − purchase price of what was sold, the most profitable first.
 * A product whose purchase price is missing says so (costKnown false): its cost counts as 0, never a guess. */
export function profitByProduct(lines: ProductLine[]): ProductProfit[] {
  const by = new Map<string, ProductProfit>();
  for (const l of lines) {
    const r = by.get(l.ref) ?? { ref: l.ref, name: l.name, cm: 0, pieces: 0, lines: 0, salesMinor: 0, cogsMinor: 0, profitMinor: 0, costKnown: true };
    if (l.unit === 'm') r.cm += l.qty; else r.pieces += l.qty;
    r.lines++; r.salesMinor += l.htMinor; r.cogsMinor += l.buyMinor ? Math.round(l.unit === 'm' ? (l.buyMinor * l.qty) / 100 : l.buyMinor * l.qty) : 0;
    if (!(l.buyMinor !== null && l.buyMinor > 0)) r.costKnown = false;
    r.profitMinor = r.salesMinor - r.cogsMinor;
    by.set(l.ref, r);
  }
  return [...by.values()].sort((a, b) => b.profitMinor - a.profitMinor || a.ref.localeCompare(b.ref));
}
export function costOfLines(lines: { unit: 'm' | 'piece'; qty: number; costMinor?: number | null }[]): number {
  return lines.reduce((sum, l) => sum + (l.costMinor ? Math.round(l.unit === 'm' ? (l.costMinor * l.qty) / 100 : l.costMinor * l.qty) : 0), 0);
}
