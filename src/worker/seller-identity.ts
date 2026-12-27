// The legal seller's identity for the papers (core/seller-identity.ts), read from the Worker's secret SELLER_IDENTITY.
// The Worker's entry (worker/index.ts) hands each request's env here, so every place that draws the invoice or the bill
// reads the same value without passing env down; a secret is the same for every request of a deployment. A secret that
// is not the expected JSON is ignored (the papers stay as without it) and said once in the logs, never its content.
import { parseSellerIdentity, type SellerIdentity } from '../core/seller-identity.ts';

let raw: string | undefined, parsed: SellerIdentity | null = null;
/** Reads the secret of this env (parsed again only when it changed); returns the identity or null. */
export function useSellerIdentity(env: { SELLER_IDENTITY?: string }): SellerIdentity | null {
  const v = typeof env.SELLER_IDENTITY === 'string' ? env.SELLER_IDENTITY : undefined;
  if (v !== raw) {
    raw = v; parsed = parseSellerIdentity(v);
    if (v && !parsed) console.log('SELLER_IDENTITY is set but is not the expected JSON (name, address, vat, siret, naf): the papers print without it');
  }
  return parsed;
}
/** The identity the papers print, or null (no secret). */
export const sellerIdentity = (): SellerIdentity | null => parsed;
