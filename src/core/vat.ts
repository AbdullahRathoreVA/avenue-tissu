// VAT arithmetic for invoices and the sales ledger. Money in cents, rates in basis points (2000 = 20 %).
// The shop's prices are VAT-inclusive (TTC), so every amount excl. VAT (HT) is derived from what the customer
// paid: Total HT + TVA = TOTAL TTC to the cent, always, and the HT of the lines adds up to the Total HT.
// Which rate applies to buyers in the other EU countries is the accountant's decision: the rate used is stored
// on each invoice and comes from one setting (French 20 % by default).
export const DEFAULT_VAT_BP = 2000;
export const cleanVatBp = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 3000 ? n : DEFAULT_VAT_BP; };

/** A VAT-inclusive amount split: HT rounded to the cent, VAT the remainder (so the two always add up). */
export function splitTtc(ttcMinor: number, vatBp = DEFAULT_VAT_BP): { htMinor: number; vatMinor: number; ttcMinor: number } {
  const htMinor = Math.round((ttcMinor * 10000) / (10000 + vatBp));
  return { htMinor, vatMinor: ttcMinor - htMinor, ttcMinor };
}
/**
 * The HT of several VAT-inclusive amounts so that their sum is exactly the HT of the total (largest remainders):
 * each line is within one cent of its own exact value, and the column adds up.
 */
export function allocateHt(ttcMinors: number[], vatBp = DEFAULT_VAT_BP): number[] {
  const total = splitTtc(ttcMinors.reduce((a, b) => a + b, 0), vatBp).htMinor;
  const exact = ttcMinors.map(t => (t * 10000) / (10000 + vatBp)), base = exact.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - base[i] })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) base[order[k].i]++;
  // a negative remainder cannot happen with non-negative amounts; with refunds (negative lines) settle on the first line
  if (left !== 0 && base.length) base[0] += left;
  return base;
}
export interface Totals { htMinor: number; vatMinor: number; ttcMinor: number; vatBp: number }
export const totalsOf = (ttcMinors: number[], vatBp = DEFAULT_VAT_BP): Totals => ({ ...splitTtc(ttcMinors.reduce((a, b) => a + b, 0), vatBp), vatBp });

/** One invoice as the sales and VAT ledger keeps it. */
export interface VatLine { number: string; day: string; htMinor: number; vatMinor: number; ttcMinor: number; vatBp: number }
export interface VatMonth { month: string; vatBp: number; invoices: number; htMinor: number; vatMinor: number; ttcMinor: number }
/** The monthly table: one row per month and per rate, oldest first. */
export function monthlyVat(lines: VatLine[]): VatMonth[] {
  const by = new Map<string, VatMonth>();
  for (const l of lines) {
    const month = l.day.slice(0, 7), k = `${month}|${l.vatBp}`;
    const m = by.get(k) || { month, vatBp: l.vatBp, invoices: 0, htMinor: 0, vatMinor: 0, ttcMinor: 0 };
    m.invoices++; m.htMinor += l.htMinor; m.vatMinor += l.vatMinor; m.ttcMinor += l.ttcMinor;
    by.set(k, m);
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month) || a.vatBp - b.vatBp);
}
export const rateText = (vatBp: number) => `${(vatBp / 100).toFixed(vatBp % 100 ? 1 : 0).replace('.', ',')} %`;
