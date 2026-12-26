// The short `x` field of a measurement event (Project Omega, contract C5): a few pairs from fixed keys, nothing typed by
// the visitor. Kept apart from core/atelier.ts so every page can load it without the delivery and calculator rules.
// p: the product's id and c: the colour's id (release 10 Dec 2026: per product and per colour counts in the admin; ids only,
// nothing about the visitor)
export const X_KEYS = ['g', 's', 'cm', 'val', 'n', 'pos', 'cty', 'exp', 'p', 'c'] as const;
export type XKey = typeof X_KEYS[number];
export const X_RE = /^[a-z]{1,4}=[\w.,-]{1,24}(;[a-z]{1,4}=[\w.,-]{1,24}){0,5}$/;
/** "g=dress;s=M;cm=360": fixed keys only, at most six pairs; '' when nothing valid is left. */
export function xField(x: Partial<Record<XKey, string | number | undefined>> | undefined): string {
  if (!x) return '';
  const s = X_KEYS.filter(k => x[k] !== undefined && x[k] !== '' && /^[\w.,-]{1,24}$/.test(String(x[k]))).slice(0, 6).map(k => `${k}=${x[k]}`).join(';');
  return X_RE.test(s) ? s : '';
}
