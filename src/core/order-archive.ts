// The written record of a concluded order of 120 € or more (Code de la consommation: L213-1 obliges a seller who
// concludes a contract by electronic means to keep its written record and give the buyer access to it; D213-1 sets the
// amount at 120 €; D213-2 sets 10 years, counted from the delivery when the delivery is not immediate).
// Pure: the end of the keeping from a date, and the printed copy of a frozen order (French, in the invoice's look).
// The worker side (the table, the writes, the purge, the owner's search) is worker/order-archive.ts.
import { Pdf, printable, type RGB } from './pdf.ts';
import { logoMark, dec, paris, SERVICE_FR } from './documents.ts';
import { INVOICE_COLOURS, type Payment } from './invoice-doc.ts';
import { rateText } from './vat.ts';
import { BRAND } from '../config/brand.ts';
import { MARKETS, EXPORT_VAT_NOTE, isExport } from '../config/markets.ts';
import { payMethodLabel } from '../config/payment-means.ts';

/** An order is archived when its total, delivery and tax included, is 120 € or more (D213-1). */
export const ARCHIVE_MIN_MINOR = 12000;
/** Kept for 10 years from the delivery (D213-2). */
export const KEEP_YEARS = 10;
/** Until a delivery is recorded, the end counts from the latest known step (the conclusion, then each hand-over to the
 * carrier) plus this margin. The terms of sale promise the delivery within 30 days of the conclusion (L216-1), but a
 * parcel can still arrive later (a failed attempt and a second one, a lost parcel found again), and nobody may record
 * it: the workshop's « Delivered » lasts as long as its order (30 days). 90 days cover those; the owner records the real
 * date in Order archive whenever it is known. Kept a few weeks longer after ten years is harmless; one day too short is
 * not (review of 19 Dec 2026). */
export const DELIVERY_MARGIN_DAYS = 90;

/** When the record may go: 10 years after the delivery, or, while no delivery is recorded, 10 years and
 * DELIVERY_MARGIN_DAYS after the given step. An ISO date in, an ISO date out (comparable as text). */
export function archiveEnd(iso: string, delivered: boolean): string {
  const t = Date.parse(iso), d = new Date(Number.isFinite(t) ? t : Date.now());
  d.setUTCFullYear(d.getUTCFullYear() + KEEP_YEARS);
  if (!delivered) d.setUTCDate(d.getUTCDate() + DELIVERY_MARGIN_DAYS);
  return d.toISOString();
}

export interface ArchiveLine { name: string; colour: string; sku: string; unit: 'm' | 'piece'; qty: number; unitPriceMinor: number; totalMinor: number; onSale: boolean }
/** Everything the contract states, frozen when the sale is concluded and never changed afterwards. */
export interface ArchiveDoc {
  v: 1;
  /** the order number (CMD-YYMM-NNNN) and, if it had to change, the number the payment was opened with */
  number: string; paymentNumber: string;
  /** when the shopper sent the order, and when the sale was concluded (the payment confirmed) */
  placedAt: string; concludedAt: string; lang: string;
  /** the seller as the shop named itself on that day */
  seller: { name: string; rows: string[] };
  buyer: { name: string; firstName: string; lastName: string; email: string; phone: string };
  delivery: { method: string; country: string; line1: string; line2: string; postcode: string; city: string; relay: string };
  lines: ArchiveLine[];
  subtotalMinor: number; shippingMinor: number; shippingFree: boolean; vatBp: number; vatMinor: number; totalMinor: number;
  /** card: paid online (reference: Stripe's payment); otherwise settled with the buyer outside the site. method: what the
   * buyer used on Stripe's page when Stripe said it ('card', 'apple_pay', 'google_pay', 'paypal': config/payment-means.ts) */
  payment: { means: Payment; online: boolean; reference: string; paidMinor: number; currency: string; method?: string };
  /** the version of the terms of sale the shopper accepted (null for an order sent before the version was recorded), and
   * the SHA-256 of their exact text as the shopper's page showed it (legal-text.ts cgvHtml with the live settings), kept
   * once per text beside the archive (worker/order-archive.ts TERMS_TABLE); absent before the text was kept */
  terms: { version: string | null; hash?: string | null };
}

// ---------- the printed copy ----------
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const C = Object.fromEntries(Object.entries(INVOICE_COLOURS).map(([k, v]) => [k, hex(v)])) as Record<keyof typeof INVOICE_COLOURS, RGB>;
const NBSP = String.fromCharCode(160);
const money = (minor: number) => `${dec(minor / 100)}${NBSP}€`;
/** The VAT line; an export (delivery outside the EU, at 0 %) names the article that exempts it. */
const vatLine = (d: Pick<ArchiveDoc, 'vatBp' | 'vatMinor' | 'delivery'>) => d.vatBp === 0 && isExport(d.delivery.country) ? `TVA : ${money(d.vatMinor)} (${EXPORT_VAT_NOTE})` : `dont TVA (${rateText(d.vatBp)}) : ${money(d.vatMinor)}`;
const pad = (n: number) => String(n).padStart(2, '0');
const day = (iso: string) => { const p = paris(iso); return `${pad(p.d)}/${pad(p.m + 1)}/${p.y}`; };
const when = (iso: string) => { const p = paris(iso); return `${day(iso)} à ${pad(p.h)}:${pad(p.min)}`; };
const MEANS: Record<string, string> = { card: 'carte bancaire', transfer: 'virement', paypal: 'PayPal', cash: 'espèces', other: 'autre moyen' };
/** A means of payment in French (« virement »), '' when not said. */
export const meansFr = (m: string) => MEANS[m] || '';
const qtyText = (l: ArchiveLine) => (l.unit === 'm' ? `${dec(l.qty / 100)} m` : `${l.qty}`);
/** How the money came: online on Stripe's page with its reference (and the means, when Stripe said it), or settled with
 * the buyer outside the site and by what means. */
export function paymentText(p: ArchiveDoc['payment']): string {
  if (p.online) return `Payé en ligne par ${p.method ? payMethodLabel(p.method) : MEANS[p.means] || 'carte bancaire'}${p.reference ? ` · réf. ${p.reference}` : ''}`;
  return p.means ? `Payé par ${MEANS[p.means] || 'autre moyen'}, réglé avec l’acheteur hors du site` : 'Paiement réglé avec l’acheteur hors du site (moyen non précisé)';
}
export const termsText = (version: string | null) => `Conditions générales de vente : ${version ? `version du ${version}` : 'version en ligne à la date de la commande'}`;
/** The line that ties the copy to the exact terms kept beside it, or '' when their text was not kept. */
export const termsHashText = (hash?: string | null) => (hash ? `Texte exact de ces conditions conservé avec l’archive (SHA-256 : ${hash})` : '');
/** The note a printed copy carries when its standard fonts cannot draw some of the buyer's characters (another alphabet):
 * they print as « ? » there, and the text copy keeps them exactly. */
export const NOT_PRINTABLE = 'Certains caractères de cet exemplaire (une autre écriture que l’alphabet latin) ne s’impriment pas dans ce PDF et y figurent en « ? » : la copie texte (.txt) de l’archive les reproduit exactement.';
/** Every text of the record a copy prints, for the check above. */
const recordTexts = (d: ArchiveDoc) => [d.buyer.name, d.buyer.firstName, d.buyer.lastName, d.buyer.email, d.buyer.phone, d.delivery.line1, d.delivery.line2, d.delivery.postcode, d.delivery.city, d.delivery.relay,
  ...d.lines.flatMap(l => [l.name, l.colour, l.sku])];
/** Whether the PDF draws every character of the record (else it carries NOT_PRINTABLE). */
export const pdfExact = (d: ArchiveDoc) => recordTexts(d).every(s => printable(String(s ?? '')));

/** The copy of an archived order, for the owner to print or send to the buyer who asks for it (L213-1). */
export function archivePdf(d: ArchiveDoc, o: { keepUntil: string; shippedAt?: string | null; deliveredAt?: string | null; printedAt?: string }): string {
  const p = new Pdf(`Commande ${d.number}`, BRAND.name);
  const L = 18, R = 192, WIDE = R - L, colQty = 118, colUnit = 152, PAGE_END = 262;
  let y = 0, page = 0;
  const footer = () => {
    p.line(L, 270, R, 270, 0.4, C.gold);
    p.text(`Exemplaire de l’écrit archivé · commande ${d.number}`, L, 277, { size: 9.5, font: 'B', color: C.deep, maxWidth: WIDE - 24 });
    p.text(`${BRAND.tradeName} · ${BRAND.email} · ${BRAND.siteUrl.replace(/^https?:\/\//, '')}`, L, 282.5, { size: 7.5, color: C.muted, maxWidth: WIDE - 24 });
    p.text(`Page ${page}`, R, 282.5, { size: 7, color: C.muted, align: 'right' });
  };
  const head = () => {
    p.page(210, 297); page++;
    p.rect(0, 0, 210, 5, { fill: C.deep });
    logoMark(p, L - 1, 11, 58);
    p.text(BRAND.tagline.fr, L, 30, { size: 9, color: C.muted });
    p.text(page > 1 ? 'COMMANDE (suite)' : 'COMMANDE', R, 21, { size: 20, font: 'B', color: C.deep, align: 'right', spacing: 0.4 });
    p.text('EXEMPLAIRE ARCHIVÉ', R, 27, { size: 7.5, font: 'B', color: C.burgundy, align: 'right', spacing: 0.3 });
    p.line(L, 34, R, 34, 0.4, C.gold);
    p.text(`N° ${d.number}`, R, 42, { size: 11.5, font: 'B', color: C.deep, align: 'right' });
    y = 38;
  };
  const tableHead = () => {
    p.rect(L, y, WIDE, 9, { fill: C.burgundy });
    p.text('Désignation', L + 4, y + 6, { size: 8.5, font: 'B', color: C.white });
    p.text('Qté', colQty, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    p.text('Prix unitaire TTC', colUnit, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    p.text('Total TTC', R - 4, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    y += 9;
  };
  head();
  // the seller on the left, the dates on the right
  p.text(d.seller.name || BRAND.tradeName, L, 42, { size: 11, font: 'B', color: C.deep, maxWidth: 96 });
  let sy = 47.5;
  for (const row of d.seller.rows) { p.text(row, L, sy, { size: 8.5, color: C.muted, maxWidth: 96 }); sy += 4.4; }
  const dates = [`Commande passée le ${when(d.placedAt)}`, `Vente conclue le ${when(d.concludedAt)}`,
    ...(o.shippedAt ? [`Remise au transporteur le ${day(o.shippedAt)}`] : []), ...(o.deliveredAt ? [`Livrée le ${day(o.deliveredAt)}`] : []),
    ...(d.paymentNumber && d.paymentNumber !== d.number ? [`Ouverte sous le n° ${d.paymentNumber}`] : [])];
  let ry = 48;
  for (const t of dates) { p.text(t, R, ry, { size: 8.5, color: ry < 49 ? C.ink : C.muted, align: 'right', maxWidth: 84 }); ry += 4.6; }
  // the buyer and the delivery, side by side
  y = Math.max(sy, ry) + 3;
  const half = (WIDE - 6) / 2, b = d.buyer, a = d.delivery;
  const country = MARKETS.find(m => m.country === a.country)?.name.fr || a.country;
  const buyerLines = [b.email, b.phone].filter(Boolean);
  const shipLines = [`${SERVICE_FR[a.method] || a.method}${a.relay ? ` · ${a.relay}` : ''}`, a.line1, a.line2, `${a.postcode} ${a.city}`.trim(), country].filter(Boolean);
  const boxH = 13 + Math.max(buyerLines.length + 1, shipLines.length) * 4.6;
  const box = (x: number, title: string, first: string, rest: string[]) => {
    p.roundRect(x, y, half, boxH, 2, { fill: C.soft });
    p.text(title, x + 5, y + 6.5, { size: 7.5, font: 'B', color: C.deep, spacing: 0.4 });
    p.text(first || '—', x + 5, y + 12.5, { size: 10, color: C.ink, maxWidth: half - 10 });
    rest.forEach((line, i) => p.text(line, x + 5, y + 17.5 + i * 4.6, { size: 8.5, color: C.muted, maxWidth: half - 10 }));
  };
  box(L, 'ACHETEUR', b.name || [b.firstName, b.lastName].filter(Boolean).join(' '), buyerLines);
  box(L + half + 6, 'LIVRAISON', shipLines[0], shipLines.slice(1));
  y += boxH + 7;
  // another alphabet: the standard fonts print it as « ? », so the copy says where every character is kept
  if (!pdfExact(d)) y = p.para(NOT_PRINTABLE, L, y - 1, WIDE, { size: 8, color: C.burgundy, lineHeight: 3.8 }) + 2;
  tableHead();
  const row = (label: string, detail: string, qty: string, unit: string, total: string) => {
    const rowH = detail ? 12.5 : 9.5;
    if (y + rowH > PAGE_END) { footer(); head(); y += 6; tableHead(); }
    p.text(label, L + 4, y + 6.2, { size: 9.5, color: C.ink, maxWidth: colQty - L - 24 });
    if (detail) p.text(detail, L + 4, y + 10.4, { size: 7.5, color: C.muted, maxWidth: colQty - L - 24 });
    p.text(qty, colQty, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    if (unit) p.text(unit, colUnit, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    p.text(total, R - 4, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    y += rowH;
    p.line(L, y, R, y, 0.3, C.line);
  };
  for (const l of d.lines) row(l.name, [l.colour, l.sku, l.onSale ? 'prix soldé' : ''].filter(Boolean).join(' · '), qtyText(l), `${money(l.unitPriceMinor)}${l.unit === 'm' ? ' / m' : ''}`, money(l.totalMinor));
  row(`Livraison · ${SERVICE_FR[a.method] || a.method}`, d.shippingFree || !d.shippingMinor ? 'Offerte' : '', '1', '', money(d.shippingMinor));
  // totals, payment, terms and the keeping: together on one page
  if (y + 68 > PAGE_END) { footer(); head(); y += 6; }
  y += 9;
  const TL = 112;
  p.text('Sous-total des articles', TL, y, { size: 9.5, color: C.ink }); p.text(money(d.subtotalMinor), R - 4, y, { size: 9.5, color: C.ink, align: 'right' });
  y += 6.5;
  p.text('Livraison', TL, y, { size: 9.5, color: C.ink }); p.text(money(d.shippingMinor), R - 4, y, { size: 9.5, color: C.ink, align: 'right' });
  y += 5;
  p.roundRect(TL - 5, y, R - TL + 5, 14, 1.6, { fill: C.deep });
  p.text('TOTAL TTC', TL, y + 9, { size: 10.5, font: 'B', color: C.white, spacing: 0.3 });
  p.text(money(d.totalMinor), R - 4, y + 9.4, { size: 14, font: 'B', color: C.white, align: 'right' });
  y += 19.5;
  p.text(vatLine(d), R, y, { size: 8.5, color: C.muted, align: 'right' });
  y += 8;
  p.text(paymentText(d.payment), L, y, { size: 9, color: C.ink, maxWidth: WIDE });
  if (d.payment.paidMinor !== d.totalMinor) { y += 4.8; p.text(`Montant encaissé : ${money(d.payment.paidMinor)}`, L, y, { size: 8.5, color: C.muted, maxWidth: WIDE }); }
  y += 5.2;
  p.text(termsText(d.terms.version), L, y, { size: 9, color: C.ink, maxWidth: WIDE });
  if (d.terms.hash) { y += 4.4; p.text(termsHashText(d.terms.hash), L, y, { size: 6.5, color: C.muted, maxWidth: WIDE }); }
  y += 7;
  p.para(keepText(o.keepUntil, o.printedAt), L, y, WIDE, { size: 7.5, color: C.muted, lineHeight: 3.6 });
  footer();
  return p.toString();
}
const keepText = (keepUntil: string, printedAt?: string) => `Écrit constatant le contrat, conservé jusqu’au ${day(keepUntil)} au titre des articles L213-1, D213-1 et D213-2 du Code de la consommation. L’acheteur en obtient une copie sur simple demande à ${BRAND.email}. Copie établie le ${day(printedAt || new Date().toISOString())}.`;

const escHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** The owner's page of the terms of sale an archived order was placed under: their text exactly as kept (the shop's own
 * HTML, legal-text.ts cgvHtml), under a heading naming the order, the version and the fingerprint, and saying whether the
 * text still matches the fingerprint the order recorded. */
export function termsCopyHtml(t: { number: string; placedAt: string; version: string; hash: string; html: string; intact: boolean }): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CGV acceptées · commande ${escHtml(t.number)}</title>
<style>body{font:16px/1.55 Georgia,'Times New Roman',serif;color:#2a211d;max-width:46rem;margin:2rem auto;padding:0 1.2rem}header{border-bottom:2px solid #b0894f;margin-bottom:1.6rem;padding-bottom:.9rem}header h1{font-size:1.25rem;margin:0 0 .5rem}header p{margin:.25rem 0;font:14px/1.45 system-ui,sans-serif;color:#5e534c}code{font-size:12.5px;word-break:break-all}.bad{color:#8a1c2b;font-weight:700}</style></head><body>
<header><h1>Conditions générales de vente acceptées · commande ${escHtml(t.number)}</h1>
<p>Version du ${escHtml(t.version)}, telles que la page de l’acheteur les affichait lors de sa commande du ${day(t.placedAt)}.</p>
<p>Empreinte SHA-256 enregistrée avec la commande : <code>${escHtml(t.hash)}</code></p>
${t.intact ? '<p>Le texte ci-dessous correspond à cette empreinte.</p>' : '<p class="bad">Attention : le texte conservé ne correspond plus à cette empreinte.</p>'}
</header>
<main>${t.html}</main>
</body></html>`;
}

/** The same copy as plain text (UTF-8), every character as the buyer typed it: a name or an address in another alphabet
 * reads exactly here, where the PDF's standard fonts print « ? » (review of 19 Dec 2026). */
export function archiveText(d: ArchiveDoc, o: { keepUntil: string; shippedAt?: string | null; deliveredAt?: string | null; printedAt?: string }): string {
  const b = d.buyer, a = d.delivery, country = MARKETS.find(m => m.country === a.country)?.name.fr || a.country, service = SERVICE_FR[a.method] || a.method;
  const lines = [
    `COMMANDE N° ${d.number} · exemplaire archivé (copie texte)`, '',
    d.seller.name || BRAND.tradeName, ...d.seller.rows, '',
    `Commande passée le ${when(d.placedAt)}`, `Vente conclue le ${when(d.concludedAt)}`,
    ...(o.shippedAt ? [`Remise au transporteur le ${day(o.shippedAt)}`] : []), ...(o.deliveredAt ? [`Livrée le ${day(o.deliveredAt)}`] : []),
    ...(d.paymentNumber && d.paymentNumber !== d.number ? [`Ouverte sous le n° ${d.paymentNumber}`] : []), '',
    'ACHETEUR', b.name || [b.firstName, b.lastName].filter(Boolean).join(' ') || '—', ...[b.email, b.phone].filter(Boolean), '',
    'LIVRAISON', `${service}${a.relay ? ` · ${a.relay}` : ''}`, ...[a.line1, a.line2, `${a.postcode} ${a.city}`.trim(), country].filter(Boolean), '',
    'ARTICLES',
    ...d.lines.map(l => `- ${[l.name, l.colour, l.sku, l.onSale ? 'prix soldé' : ''].filter(Boolean).join(' · ')} : ${qtyText(l)} × ${money(l.unitPriceMinor)}${l.unit === 'm' ? ' / m' : ''} = ${money(l.totalMinor)}`),
    `- Livraison · ${service} : ${d.shippingFree || !d.shippingMinor ? 'offerte' : money(d.shippingMinor)}`, '',
    `Sous-total des articles : ${money(d.subtotalMinor)}`, `Livraison : ${money(d.shippingMinor)}`, `TOTAL TTC : ${money(d.totalMinor)}`, vatLine(d), '',
    paymentText(d.payment), ...(d.payment.paidMinor !== d.totalMinor ? [`Montant encaissé : ${money(d.payment.paidMinor)}`] : []),
    termsText(d.terms.version), ...(d.terms.hash ? [termsHashText(d.terms.hash)] : []), '',
    keepText(o.keepUntil, o.printedAt),
  ];
  // a byte-order mark and Windows line ends: it opens as UTF-8 in any editor, the old ones included
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
