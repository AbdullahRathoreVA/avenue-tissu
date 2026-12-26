// The means of payment a buyer can really use on Stripe's payment page, and the only place they are listed. Stripe shows
// what its Dashboard switches on (Settings › Payment methods, 19 Dec 2026: cards, Apple Pay and Google Pay on, every other
// method off; Abdullah: « only cards, Apple Pay, Google Pay and PayPal »). The terms (L111-1), the checkout's payment step
// (L221-14: the means accepted, at the latest at the start of ordering), the advisor and the back office all name them
// from here, so they never say more than Stripe's page offers.
// PayPal: Owner decided on 22 Dec 2026 that the shop takes no PayPal, and terms v4 dropped its clause. Turning it on would
// need his decision, PayPal enabled in Stripe's Dashboard, and a new terms version that names it (tests/terms-version.test.ts).
import type { Lang } from '../core/types.ts';

export const PAYPAL = false;

const CARD: Record<Lang, string> = { fr: 'carte bancaire', en: 'bank card', es: 'tarjeta bancaria', de: 'Bankkarte', it: 'carta bancaria', ar: 'البطاقة البنكية' };
const OR: Record<Lang, string> = { fr: 'ou', en: 'or', es: 'o', de: 'oder', it: 'o', ar: 'أو' };
const join = (l: Lang, xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(l === 'ar' ? '، ' : ', ')} ${OR[l]} ${xs[xs.length - 1]}`;

/** The wallets beside the bank card, as Stripe names them in every language. */
export const wallets = (paypal = PAYPAL) => ['Apple Pay', 'Google Pay', ...(paypal ? ['PayPal'] : [])];
/** « carte bancaire, Apple Pay ou Google Pay » (and PayPal once it is on), in the reader's language. */
export function payMeans(l: Lang, paypal = PAYPAL): string { return join(l, [CARD[l], ...wallets(paypal)]); }
/** The wallets alone: « Apple Pay ou Google Pay ». */
export function payWallets(l: Lang, paypal = PAYPAL): string { return join(l, wallets(paypal)); }

/** What the buyer paid with, from the charge Stripe made (its payment_method_details): 'card', 'apple_pay' or
 * 'google_pay' (a card in a phone's wallet), 'paypal', or Stripe's own name for any other method; null when Stripe does
 * not say. Never the card's number, brand or owner: the papers and the back office need the means only. */
export function payMethodOf(charge: unknown): string | null {
  const d = (charge && typeof charge === 'object' ? (charge as { payment_method_details?: unknown }).payment_method_details : null) as { type?: unknown; card?: { wallet?: { type?: unknown } | null } } | null | undefined;
  const type = typeof d?.type === 'string' ? d.type : '';
  if (!/^[a-z_]{2,30}$/.test(type)) return null;
  if (type !== 'card') return type;
  const w = d?.card?.wallet?.type;
  return w === 'apple_pay' || w === 'google_pay' ? w : 'card';
}
const LABEL: Record<'fr' | 'en', Record<string, string>> = {
  fr: { card: 'carte bancaire', apple_pay: 'carte bancaire (Apple Pay)', google_pay: 'carte bancaire (Google Pay)', paypal: 'PayPal' },
  en: { card: 'bank card', apple_pay: 'bank card (Apple Pay)', google_pay: 'bank card (Google Pay)', paypal: 'PayPal' },
};
/** The means in words for the bill and the back office (French or English); another method keeps Stripe's name. */
export function payMethodLabel(m: string | null | undefined, l: 'fr' | 'en' = 'fr'): string { return m ? LABEL[l][m] || m : ''; }
