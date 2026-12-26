import type { Unit } from './types.ts';

/** round(a*b/c), half away from zero, on integers. */
export function mulDiv(a: number, b: number, c: number): number {
  const q = (a * b) / c;
  return q < 0 ? -Math.round(-q) : Math.round(q);
}
/** VAT contained in a VAT-inclusive amount. rateBp: 2000 = 20 %. */
export const vatOfGross = (gross: number, rateBp: number): number => mulDiv(gross, rateBp, 10000 + rateBp);
/** Line total: price per metre x length in cm, or price per piece x count. */
export const lineTotal = (priceMinor: number, unit: Unit, qty: number): number =>
  unit === 'm' ? mulDiv(priceMinor, qty, 100) : priceMinor * qty;
/** EUR minor units to display currency using a rate stored in millionths (1.0957 -> 1095700). */
export const convert = (minorEur: number, rateMicro: number): number => mulDiv(minorEur, rateMicro, 1_000_000);
export const toMicro = (rate: number): number => Math.round(rate * 1_000_000);

export function money(minor: number, currency: string, intl: string): string {
  return new Intl.NumberFormat(intl, { style: 'currency', currency }).format(minor / 100);
}
/** Metres as the page's language writes them. Arabic takes the figure and « م » (« 2 م »): the short word forms
 * (« متر », « متران ») read wrong after a verb or a preposition (re-test 1: « أضيفي متران إلى السلة »). */
export const meterFormat = (intl: string, max = 2, min = 0) =>
  new Intl.NumberFormat(intl, { style: 'unit', unit: 'meter', unitDisplay: intl.startsWith('ar') ? 'narrow' : 'short', minimumFractionDigits: min, maximumFractionDigits: max });
/** The metre sign beside a length field: « م » in Arabic, else « m ». */
export const meterSign = (intl: string) => intl.startsWith('ar') ? 'م' : 'm';
export function metres(cm: number, intl: string): string {
  return meterFormat(intl).format(cm / 100);
}
export function num(n: number, intl: string, digits = 0): string {
  return new Intl.NumberFormat(intl, { maximumFractionDigits: digits }).format(n);
}

export type QtyCheck = { ok: true } | { ok: false; code: 'int' | 'min' | 'step' | 'max'; limit: number };
/** Sales rules: length must be a whole number of cm, at least minCm, a multiple of incCm, at most max (stock). */
export function checkQty(p: { unit: Unit; incCm: number; minCm: number }, qty: number, max: number): QtyCheck {
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, code: 'int', limit: 0 };
  const min = p.unit === 'm' ? p.minCm : 1;
  const step = p.unit === 'm' ? p.incCm : 1;
  if (qty < min) return { ok: false, code: 'min', limit: min };
  if (qty % step !== 0) return { ok: false, code: 'step', limit: step };
  if (qty > max) return { ok: false, code: 'max', limit: max };
  return { ok: true };
}
/** Nearest valid quantity at or below max (used to clamp steppers). */
export function clampQty(p: { unit: Unit; incCm: number; minCm: number }, qty: number, max: number): number {
  const step = p.unit === 'm' ? p.incCm : 1, min = p.unit === 'm' ? p.minCm : 1;
  let q = Math.max(min, Math.round(qty / step) * step);
  if (q > max) q = Math.floor(max / step) * step;
  return q < min ? 0 : q;
}
