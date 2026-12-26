// The demonstration build's line about the shop on the legal page (views/site.ts legalNotice, demo mode only). Only the
// build reads it (scripts/build.ts passes it to the pages as Ctx.demoLine): the live shop's scripts never ship it
// (make-it-real review, 19 Dec 2026: config/legal.ts, which the checkout loads, carried it to every visitor's browser).
import type { Lang } from '../core/types.ts';

/** What the shop is, true today and needing nothing from the owners; shown while real payment is locked (owner, 11 Dec
 * 2026: no « demonstration », only what is true: no payment is taken yet). */
export const DEMO_NOTE: Record<Lang, string> = {
  fr: 'Avenue Tissu est une boutique en ligne de tissus d’habillement vendus au mètre. Aucun paiement n’est encore encaissé.',
  en: 'Avenue Tissu is an online shop of clothing fabric sold by the metre. No payment is taken yet.',
  es: 'Avenue Tissu es una tienda online de telas de confección vendidas por metros. Todavía no se cobra ningún pago.',
  de: 'Avenue Tissu ist ein Online-Shop für Bekleidungsstoffe als Meterware. Es wird noch keine Zahlung eingezogen.',
  it: 'Avenue Tissu è un negozio online di tessuti per abbigliamento venduti al metro. Non viene ancora incassato alcun pagamento.',
  ar: 'Avenue Tissu متجر إلكتروني لأقمشة الملابس تُباع بالمتر. لا يُحصَّل أي دفع بعد.',
};
export const demoNote = (l: Lang) => DEMO_NOTE[l] || DEMO_NOTE.fr;
