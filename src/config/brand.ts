// One place for everything brand- and domain-dependent. Renaming the business = editing this file, then
// `node scripts/brand-art.ts` (letter shapes of the logo) and `node scripts/brand.ts` (logo files).
// Legal facts the owners have not supplied yet are empty: never a guess (owner update, 2 December 2026). Nothing prints a
// placeholder for them (owner, 18 Dec 2026: nothing unfinished on show); the admin says which ones are missing, and the
// server issues no invoice while one is (worker/accounts.ts, 409 seller-identity-missing).
// (JSDoc types, not inline ones: this file has no import, and `node --check` reads such a .ts file as plain JavaScript)
/** @param {string} _what what the owners still have to give (a note for the reader only) */
const TODO = _what => '';
/** @param {string} v */
export const isTodo = v => !v;
export const BRAND = {
  name: 'Avenue Tissu',
  slug: 'avenuetissu',
  // the seller's legal identity is still to be decided by the owners (owner update, 2 December 2026). The public pages show
  // none of it (Abdullah, 10 Dec 2026: contact details only), and no invoice is issued without it. Real payment stays
  // locked until legalName, address, siren and vatNumber are filled in here (config/legal.ts paymentGate)
  legalName: TODO('raison sociale'),
  tradeName: 'Avenue Tissu',
  siren: TODO('SIREN'),
  legalForm: TODO('forme juridique'),
  shareCapital: TODO('capital social'),
  address: TODO('adresse du siège social'),
  rcs: TODO('ville du greffe (RCS)'),
  // the VAT status: the intra-EU VAT number, or under the franchise « TVA non applicable, art. 293 B du CGI »
  vatNumber: TODO('n° de TVA intracommunautaire'),
  publicationDirector: TODO('directeur de la publication'),
  // the shop's phone for the legal notice: empty hides the row; Abdullah's number goes here when he sends it (one line)
  phone: '',
  // the shop's Zoho Mail mailbox (Zoho EU, live 5 Dec 2026: MX, SPF, DKIM and DMARC pass). contact@ cannot be used:
  // Zoho refused it as an alias, « already taken by a user in a different organization », so the site shows support@
  email: 'support@avenuetissu.com',
  // the shop's address; a build can still override it with SITE_URL
  siteUrl: 'https://avenuetissu.com',
  // host named in the legal notice (address and phone as published on cloudflare.com/privacypolicy, December 2026)
  host: { name: 'Cloudflare, Inc.', address: '101 Townsend St., San Francisco, CA 94107, USA', phone: '+1 (650) 319-8930', url: 'https://www.cloudflare.com' },
  // palette sampled from the brand board; gold and rose are accents (never small text on a light background)
  colors: { burgundy: '#692B2A', deepBurgundy: '#521D1D', rose: '#D29289', blush: '#EAC7BB', cream: '#EEDDCC', gold: '#D4A265', page: '#F9F1EE' },
  tagline: {
    fr: 'Le tissu pour toutes vos créations', en: 'Fabric for all your creations', es: 'La tela para todas tus creaciones',
    de: 'Stoffe für all Ihre Kreationen', it: 'Il tessuto per tutte le tue creazioni', ar: 'القماش لكل إبداعاتك',
  },
  descriptor: { fr: 'Tissus au mètre', en: 'Fabric by the metre', es: 'Telas por metros', de: 'Stoffe als Meterware', it: 'Tessuti al metro', ar: 'أقمشة بالمتر' },
  social: { instagram: 'avenuetissu', facebook: 'avenuetissu', tiktok: 'avenuetissu', pinterest: 'avenuetissu', note: 'planned handles, not yet verified or reserved' },
};
