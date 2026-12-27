// The legal seller behind « Avenue Tissu » (owner decision of 27 December 2026): the company's name, address, VAT number,
// SIRET and NAF code, copied character for character from the company's own invoice, printed in small type under
// « Avenue Tissu » on the customer's invoice and the parcel's bill, and nowhere else. The values are never in this
// repository, the public mirror, a public page or a static file (the supplier-name guard, tests/supplier-name.ts): the
// Worker reads them from its secret SELLER_IDENTITY (JSON, uploaded from a private file; docs/GO_LIVE.md) and the papers
// print them; the signed-in back office may receive them with a paper. Without the secret the papers stay as they were.
// No e-mail address is accepted here: the shop's own support@ and phone stay the contact on every paper.

export interface SellerIdentity { name: string; address: string[]; vat?: string; siret?: string; naf?: string }

const TEXT = /^[^\u0000-\u001f\u007f<>@]+$/;
const ok = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max && TEXT.test(v);

/** The secret's JSON (or the object) checked field by field; null when absent or not exactly the expected shape. */
export function parseSellerIdentity(raw: unknown): SellerIdentity | null {
  let v = raw;
  if (typeof v === 'string') { if (!v.trim()) return null; try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some(k => !['name', 'address', 'vat', 'siret', 'naf'].includes(k))) return null;
  if (!ok(o.name, 80) || !Array.isArray(o.address) || !o.address.length || o.address.length > 3 || !o.address.every(a => ok(a, 120))) return null;
  for (const k of ['vat', 'siret', 'naf'] as const) if (o[k] !== undefined && !ok(o[k], 40)) return null;
  return { name: o.name, address: [...o.address as string[]], ...(o.vat ? { vat: o.vat as string } : {}), ...(o.siret ? { siret: o.siret as string } : {}), ...(o.naf ? { naf: o.naf as string } : {}) };
}

/** The small-type rows under « Avenue Tissu », with the labels of the company's own invoice (French, the binding text). */
export function sellerRows(s: SellerIdentity): string[] {
  const ids = [s.siret ? `N° SIRET : ${s.siret}` : '', s.naf ? `Code NAF : ${s.naf}` : ''].filter(Boolean).join(' · ');
  return [s.name, ...s.address, ...(s.vat ? [`N° TVA Intracommunautaire : ${s.vat}`] : []), ...(ids ? [ids] : [])];
}
