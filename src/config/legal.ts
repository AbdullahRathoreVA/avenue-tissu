// Legal notice (LCEN art. 6) in the six shop languages. The facts come from BRAND only; the French text is the authoritative one.
// Abdullah, 10 Dec 2026 ~22:15: the public pages show contact details only (the e-mail, and the phone once he gives it) and a
// short true text about the shop; no seller-identity row and no blank left to fill in. The seller's identity comes back on
// these pages from the details Owner gives Stripe, and real payment stays locked until it does (paymentGate).
import type { Lang } from '../core/types.ts';
import { BRAND, isTodo } from './brand.ts';
import { path } from './routes.ts';

type Labels = { publisher: string; host: string; email: string; phone: string; authoritative: string };
export const LEGAL: Record<Lang, Labels> = {
  fr: { publisher: 'Éditeur du site', host: 'Hébergeur', email: 'E-mail', phone: 'Téléphone', authoritative: '' },
  en: { publisher: 'Site publisher', host: 'Hosting provider', email: 'E-mail', phone: 'Telephone', authoritative: 'The French version of this page is the authoritative one.' },
  es: { publisher: 'Editor del sitio', host: 'Proveedor de alojamiento', email: 'Correo electrónico', phone: 'Teléfono', authoritative: 'La versión francesa de esta página es la que da fe.' },
  de: { publisher: 'Anbieter', host: 'Hosting', email: 'E-Mail', phone: 'Telefon', authoritative: 'Maßgeblich ist die französische Fassung dieser Seite.' },
  it: { publisher: 'Editore del sito', host: 'Hosting', email: 'E-mail', phone: 'Telefono', authoritative: 'Fa fede la versione francese di questa pagina.' },
  ar: { publisher: 'ناشر الموقع', host: 'الاستضافة', email: 'البريد الإلكتروني', phone: 'الهاتف', authoritative: 'النسخة الفرنسية من هذه الصفحة هي المعتمدة.' },
};

/** The publisher's contact rows: the e-mail, and the phone once BRAND.phone is set. */
export function contactRows(l: Lang): [string, string][] {
  const t = LEGAL[l] || LEGAL.fr;
  return [[t.email, BRAND.email], ...(BRAND.phone ? [[t.phone, BRAND.phone] as [string, string]] : [])];
}

type Identity = Pick<typeof BRAND, 'legalName' | 'address' | 'siren' | 'vatNumber'>;
/** The payment go-live gate: real payment needs the seller's name, geographic address, SIREN and VAT status on the legal pages
 *  (Code de la consommation L221-5 and L111-1, LCEN art. 6-III). It reads BRAND, never the pages: removing a row never opens it. */
export function paymentGate(b: Identity = BRAND): { open: boolean; missing: ('name' | 'address' | 'siren' | 'vat')[] } {
  const missing = ([['name', b.legalName], ['address', b.address], ['siren', b.siren], ['vat', b.vatNumber]] as const).filter(([, v]) => !v || isTodo(v)).map(([k]) => k);
  return { open: missing.length === 0, missing };
}

/** How the seller is named at checkout and in the terms: the trade name until the identity is back, then
 *  « <raison sociale> (Avenue Tissu), SIREN … ». */
export function seller(_l: Lang): string {
  return paymentGate().open ? `${BRAND.legalName} (${BRAND.tradeName}), SIREN ${BRAND.siren}` : BRAND.tradeName;
}
/** The company name for structured data, or null while it is still to be supplied. */
export const legalName = () => (isTodo(BRAND.legalName) ? null : BRAND.legalName);
/** The checkout's terms line (make-it-real review, 19 Dec 2026): its words « conditions générales de vente » (co.cgv) link to
 * the terms of sale on the legal page (#cgv) in the page's language. `t` gives the page's texts; returns HTML. */
export function termsLine(t: (k: string) => string, l: Lang): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const line = esc(t('co.terms'));
  return line.includes('{cgv}') ? line.split('{cgv}').join(`<a href="${path(l, 'legal')}#cgv">${esc(t('co.cgv'))}</a>`) : line;
}
export const hostLine = () => `${BRAND.host.name}, ${BRAND.host.address} · ${BRAND.host.phone}`;
/** Whether the shop takes real payment: the Worker's PAYMENT_LIVE switch AND the go-live gate. The switch alone never opens it. */
// Abdullah, 18 Dec 2026 evening: « no need for sellers name adress or SIRET just make it live ». Card payment opens with
// PAYMENT_LIVE and a live Stripe key, the legal notice keeping its contact details only; this replaces « identity before
// payments ». Without a key, the switch still needs the identity (the rule the January-sale tests keep), and a sandbox key
// never counts as real payment.
/** A Worker secret is read trimmed: one pasted with `Get-Clipboard | wrangler secret put …` ends with a line break. */
const isOn = (v: unknown) => String(v ?? '').trim() === '1';
export const paymentLive = (env: { PAYMENT_LIVE?: string; STRIPE_SECRET_KEY?: string }) => {
  const m = stripeMode(env);
  return isOn(env.PAYMENT_LIVE) && m !== 'test' && (m === 'live' || paymentGate().open);
};
/** The Stripe key's mode (worker/stripe.ts): a live key takes money, a sandbox (test) key never does. */
export const stripeMode = (env: { STRIPE_SECRET_KEY?: string }): 'live' | 'test' | null => {
  const k = String(env.STRIPE_SECRET_KEY || '').trim();
  return /^(?:sk|rk)_live_[A-Za-z0-9]{10,}$/.test(k) ? 'live' : /^(?:sk|rk)_test_[A-Za-z0-9]{10,}$/.test(k) ? 'test' : null;
};
/** Whether the checkout sends shoppers to Stripe's payment page: PAYMENT_LIVE and a key ('test': a sandbox key, whose orders
 * stay demonstration orders). Null: the demonstration checkout, as before. */
export function checkoutMode(env: { PAYMENT_LIVE?: string; STRIPE_SECRET_KEY?: string }): 'live' | 'test' | null {
  const m = stripeMode(env);
  return m && isOn(env.PAYMENT_LIVE) ? m : null;
}
