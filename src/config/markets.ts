// Where we deliver. Browsing is open to every country (EU geo-blocking rules); only delivery is limited.
// The flat `minor` rates are the demonstration back end's only (the owner's price table, core/shipping.ts, prices real
// orders); the VAT rates are each EU country's standard rate, 0 for an export.
export interface ShipMethod { id: string; key: string; minor: number; days: [number, number] }
/** export: a delivery outside the EU's VAT territory (22 Dec 2026). The sale is an export: no French VAT (art. 262 I du CGI),
 * the same price as in France, a CN23 customs form on the parcel, and the buyer may pay duties and local taxes on delivery. */
export interface Market { country: string; name: Record<string, string>; active: boolean; vatBp: number; methods: ShipMethod[]; note?: string; postcode: RegExp; export?: true }

const eu = (country: string, fr: string, en: string, es: string, vatBp: number, home: number, postcode: RegExp, days: [number, number] = [3, 6]): Market => ({
  country, name: { fr, en, es }, active: true, vatBp, postcode,
  methods: [{ id: 'relay', key: 'ship.relay', minor: home - 200, days }, { id: 'home', key: 'ship.home', minor: home, days }],
});
export const MARKETS: Market[] = [
  eu('FR', 'France', 'France', 'Francia', 2000, 690, /^\d{5}$/, [2, 4]),
  eu('BE', 'Belgique', 'Belgium', 'Bélgica', 2100, 990, /^\d{4}$/),
  eu('LU', 'Luxembourg', 'Luxembourg', 'Luxemburgo', 1700, 990, /^(L-?)?\d{4}$/i),
  eu('DE', 'Allemagne', 'Germany', 'Alemania', 1900, 1190, /^\d{5}$/, [3, 7]),
  eu('ES', 'Espagne', 'Spain', 'España', 2100, 1190, /^\d{5}$/, [3, 7]),
  eu('IT', 'Italie', 'Italy', 'Italia', 2200, 1190, /^\d{5}$/, [3, 7]),
  eu('NL', 'Pays-Bas', 'Netherlands', 'Países Bajos', 2100, 1190, /^\d{4}\s?[A-Z]{2}$/i, [3, 7]),
  eu('PT', 'Portugal', 'Portugal', 'Portugal', 2300, 1290, /^\d{4}-?\d{3}$/, [4, 8]),
  eu('IE', 'Irlande', 'Ireland', 'Irlanda', 2300, 1290, /^[A-Z]\d{2}\s?[A-Z0-9]{4}$/i, [4, 8]),
  // outside the EU (owner, 20-22 Dec 2026: « we will ship to Saudi Arabia, no problem; La Poste offers it », and the other
  // countries the site speaks to): only where Colissimo International delivers (colissimo.entreprise.laposte.fr, country
  // pages read 22 Dec 2026), at La Poste's public Colissimo International tariff (core/shipping.ts zones EU, B and C) and
  // where the shop needs no tax registration (the buyer pays the import duties and taxes). Days: from the first day the
  // Colissimo country page gives (« à partir de J + n ») to the 8 days laposte.fr/tarif-colissimo gives for Colissimo
  // international. Left out, with the reason: Kuwait, Bahrain, Iraq and Yemen (no Colissimo International), Egypt (ACI
  // pre-registration of air shipments since 1 Jan 2026), Algeria (law 18-05 ties online sales to a registration in
  // Algeria), Libya, Sudan, Syria, Mauritania and the other Arabic-speaking countries (not checked), the United Kingdom
  // (UK VAT registration for goods up to £135) and the United States (La Poste stopped goods to the US on 25 Aug 2025).
  ex('CH', 'Suisse', 'Switzerland', 'Suiza', 1939, /^\d{4}$/, [3, 8]),
  ex('SA', 'Arabie saoudite', 'Saudi Arabia', 'Arabia Saudí', 3919, /^\d{5}(-?\d{4})?$/, [5, 8]),
  // the Emirates and Qatar have no postcodes in daily use: any short value (« 00000 », a P.O. box) is taken
  ex('AE', 'Émirats arabes unis', 'United Arab Emirates', 'Emiratos Árabes Unidos', 3919, /^[A-Z0-9][A-Z0-9 -]{0,9}$/i, [5, 8]),
  ex('QA', 'Qatar', 'Qatar', 'Catar', 3919, /^[A-Z0-9][A-Z0-9 -]{0,9}$/i, [5, 8]),
  ex('OM', 'Oman', 'Oman', 'Omán', 3919, /^\d{3}$/, [6, 8]),
  ex('JO', 'Jordanie', 'Jordan', 'Jordania', 3919, /^\d{5}$/, [5, 8]),
  ex('LB', 'Liban', 'Lebanon', 'Líbano', 3919, /^\d{4}(\s?\d{4})?$/, [5, 8]),
  ex('MA', 'Maroc', 'Morocco', 'Marruecos', 2839, /^\d{5}$/, [4, 8]),
  ex('TN', 'Tunisie', 'Tunisia', 'Túnez', 2839, /^\d{4}$/, [4, 8]),
  { country: 'GB', name: { fr: 'Royaume-Uni', en: 'United Kingdom', es: 'Reino Unido' }, active: false, vatBp: 2000, methods: [], postcode: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i, note: 'needs UK VAT registration (goods up to £135) and a customs process' },
];
/** An export market: home delivery only (Colissimo Domicile International), no French VAT; `home` is La Poste's public
 * 1 kg price of its zone in 2026, the fallback of the demonstration back end only (the price table prices real orders). */
function ex(country: string, fr: string, en: string, es: string, home: number, postcode: RegExp, days: [number, number]): Market {
  return { country, name: { fr, en, es }, active: true, vatBp: 0, export: true, postcode, methods: [{ id: 'home', key: 'ship.home', minor: home, days }],
    note: 'outside the EU: export without French VAT (art. 262 I du CGI), CN23 customs form, duties and local taxes paid by the buyer' };
}
export const market = (country: string) => MARKETS.find(m => m.country === country);
/** A sale delivered there is an export: no French VAT, the exemption named on the papers, duties paid by the buyer. */
export const isExport = (country: string) => market(String(country || '').toUpperCase())?.export === true;
/** The mention an export's invoice and receipt carry: an exempt sale names the article of the tax code that exempts it. */
export const EXPORT_VAT_NOTE = 'Exonération de TVA, art. 262 I du CGI';
export const CURRENCIES = ['EUR', 'USD'] as const;
export type DisplayCurrency = typeof CURRENCIES[number];
// ECB reference rate via frankfurter.dev, refreshed at each build; this is the offline fallback.
export const FALLBACK_RATES = { date: '2026-11-27', USD: 1.0957, GBP: 0.83504, source: 'ECB via frankfurter.dev' };
