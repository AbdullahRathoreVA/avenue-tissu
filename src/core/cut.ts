// How fabric sold by the metre is cut (Owner's list, 4 Dec 2026, confirmed by the owner): whole metres only, from 1 m
// to 30 m per fabric, never more than the stock. The owners may lower the 30 m in the admin (shop setting maxMetres).
// One source for the product page, the 3D Studio, the Blog's adds, the basket, the checkout and the server's checks.
// Pure and dependency-free.

/** One step of the cut, the shortest cut and the longest one the shop ever sells in one line (cm). */
export const CUT_STEP_CM = 100, CUT_MIN_CM = 100, CUT_MAX_CM = 3000;
/** The longest cut the owners allow, in cm: their whole number of metres from 1 to 30, else 30 m. */
export const maxCutCm = (maxMetres?: unknown): number =>
  typeof maxMetres === 'number' && Number.isInteger(maxMetres) && maxMetres >= 1 && maxMetres <= CUT_MAX_CM / 100 ? maxMetres * 100 : CUT_MAX_CM;
/** A whole number of metres from 1 to 30, else nothing (the admin's setting). */
export const maxMetresOf = (v: unknown): number | undefined => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= CUT_MAX_CM / 100 ? v : undefined;
/**
 * A length as the shop sells it: rounded UP to whole metres (a garment that takes 1,90 m gets 2 m), at least 1 m, at
 * most `maxCm` (the longest cut, or less stock). 0 when not even 1 m can be cut.
 */
export function wholeMetres(cm: number, maxCm = CUT_MAX_CM): number {
  const most = Math.floor(Math.min(maxCm, CUT_MAX_CM) / CUT_STEP_CM) * CUT_STEP_CM;
  if (most < CUT_MIN_CM) return 0;
  const want = Number.isFinite(cm) && cm > 0 ? Math.ceil(Math.round(cm) / CUT_STEP_CM) * CUT_STEP_CM : CUT_MIN_CM;
  return Math.min(most, Math.max(CUT_MIN_CM, want));
}
/** A length the shop accepts for one line of fabric by the metre: whole metres, 1 m to the longest cut. */
export const validCut = (cm: number, maxCm = CUT_MAX_CM): boolean =>
  Number.isInteger(cm) && cm >= CUT_MIN_CM && cm <= Math.min(maxCm, CUT_MAX_CM) && cm % CUT_STEP_CM === 0;
/** A public product cut the shop's way: whole-metre steps from 1 m, and no colourway offering more than the longest cut. */
export function cutRule<P extends { unit: 'm' | 'piece'; incCm: number; minCm: number; variants: { maxCm: number; totalCm: number }[] }>(p: P, maxCm = CUT_MAX_CM): P {
  if (p.unit !== 'm') return p;
  const most = Math.min(maxCm, CUT_MAX_CM);
  return { ...p, incCm: CUT_STEP_CM, minCm: CUT_MIN_CM, variants: p.variants.map(v => ({ ...v, maxCm: Math.min(v.maxCm, most), totalCm: Math.min(v.totalCm, most) })) };
}
/**
 * A basket line written by an older page (1,80 m, 50 cm, or more than the longest cut after two adds): its length the
 * shop's way, and whether it changed (the basket then says so once).
 */
export function wholeLine<L extends { qty: number }>(l: L, unit: 'm' | 'piece', maxCm = CUT_MAX_CM): { line: L; changed: boolean } {
  if (unit !== 'm') return { line: l, changed: false };
  const qty = wholeMetres(l.qty, maxCm) || CUT_MIN_CM;
  return { line: qty === l.qty ? l : { ...l, qty }, changed: qty !== l.qty };
}

/**
 * What the 3D Studio's « Mon métrage » button does with what of that colourway is already in the basket (re-test 1,
 * 4 Dec 2026: 1 m in the basket, then « Ajouter 4 m », left 5 m without a word). The garment takes `want` cm:
 * nothing yet: add it; less than that: bring the colourway to `want` (the tap adds only the difference); as much or
 * more: add another `want` (a second garment), said so on the button.
 */
export function topUp(have: number, want: number): { mode: 'add' | 'set' | 'more'; total: number } {
  const h = Number.isFinite(have) && have > 0 ? have : 0;
  if (!h) return { mode: 'add', total: want };
  if (h < want) return { mode: 'set', total: want };
  return { mode: 'more', total: h + want };
}
