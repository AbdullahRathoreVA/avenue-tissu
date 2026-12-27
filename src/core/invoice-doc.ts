// The customer's invoice in the brand's layout (owner update of 2 December 2026, design system section 10):
// a deep burgundy band, the logo with the tagline on the left and FACTURE on the right, N° AT-YYYY-NNNN with the
// dates, the seller block (every legal fact a marked blank until the owners supply it), FACTURÉ À in a soft box,
// a table with a burgundy header (Désignation, Qté, Prix HT, Total HT), the delivery line, Total HT, TVA and
// TOTAL TTC in a deep burgundy block, the payment method and « Merci pour votre commande ! ». French and English.
// Pure: an order's bill in, a document out; the PDF is drawn with the shop's own writer (core/pdf.ts).
import { Pdf, type RGB } from './pdf.ts';
import { logoMark, dec, type BillLine } from './documents.ts';
import { BRAND, isTodo } from '../config/brand.ts';
import { allocateHt, splitTtc, rateText, DEFAULT_VAT_BP } from './vat.ts';
import { EXPORT_VAT_NOTE } from '../config/markets.ts';
import { invoiceMentions, isBusinessBuyer } from './invoice-mentions.ts';
import { parseSellerIdentity, sellerRows, type SellerIdentity } from './seller-identity.ts';

export type InvoiceLang = 'fr' | 'en';
// DEMO-YYYY-NNNN is the separate series of Stripe test orders (paid with a Stripe test key, no money): it never takes a real number
export const INVOICE_NO = /^(?:AT|DEMO)-(\d{4})-(\d{4,})$/;
/** AT-2026-0001: the year of issue and a running number that starts again at 1 each year, with no gap. */
export const invoiceNo = (year: number, seq: number) => `AT-${year}-${String(seq).padStart(4, '0')}`;

export const PAYMENTS = ['card', 'transfer', 'paypal', 'cash', 'other', ''] as const;
export type Payment = typeof PAYMENTS[number];
export interface InvoiceLine { label: string; detail?: string; qty: string; unitHtMinor: number | null; htMinor: number }
export interface InvoiceBuyer { name: string; lines: string[] }
/** What is kept for ever with the number: everything the paper shows, so a reprint is the same paper. */
export interface InvoiceDoc {
  number: string; date: string; orderNumber: string; deliveryDate?: string; buyer: InvoiceBuyer; lines: InvoiceLine[];
  htMinor: number; vatMinor: number; ttcMinor: number; vatBp: number; payment: Payment; demo: boolean;
  /** the admin's example invoice (Item numbers): no order, no number taken, marked « EXEMPLE » */
  example?: boolean;
  /** an export (delivery outside the EU, 22 Dec 2026): VAT 0 and the article of the tax code that exempts the sale */
  vatNote?: string;
  /** A business invoice (the buyer gave a company name or VAT number): it adds the late-payment terms. */
  business?: boolean;
  /** The legal seller when the invoice was issued (the Worker's secret SELLER_IDENTITY, 27 Dec 2026), kept with the number
   * so a reprint is the same paper: printed in small type under « Avenue Tissu ». */
  seller?: SellerIdentity;
}
/** The exemption an export invoice prints, in the invoice's language (the French text is the legal one). */
export const EXPORT_NOTE: Record<InvoiceLang, string> = { fr: `${EXPORT_VAT_NOTE} (exportation hors de l’Union européenne)`, en: `VAT exempt: export outside the European Union (${EXPORT_VAT_NOTE})` };
export interface InvoiceSource {
  orderNumber: string; lines: BillLine[]; shippingMinor: number; service: string; free?: boolean;
  buyer: { name: string; line1?: string; line2?: string; postcode?: string; city?: string; countryName?: string; company?: string; vatId?: string }; demo?: boolean; example?: boolean;
}
const qtyText = (l: BillLine) => l.unit === 'm' ? `${dec(l.qty / 100, 2)} m` : String(l.qty);
const SERVICE: Record<InvoiceLang, Record<string, string>> = {
  fr: { home: 'Livraison Colissimo à domicile', relay: 'Livraison Colissimo en point de retrait', home_signature: 'Livraison Colissimo contre signature' },
  en: { home: 'Colissimo home delivery', relay: 'Colissimo pick-up point delivery', home_signature: 'Colissimo delivery against signature' },
};
/** The invoice of an order: the lines excl. VAT (their sum is the Total HT), the delivery line, the three totals. */
export function buildInvoice(src: InvoiceSource, number: string, date: string, o: { vatBp?: number; payment?: Payment; deliveryDate?: string; lang?: InvoiceLang; exportSale?: boolean; seller?: SellerIdentity | null } = {}): InvoiceDoc {
  // an export carries no French VAT whatever the ledger's rate (art. 262 I du CGI): the price paid is the total excl. VAT
  const vatBp = o.exportSale ? 0 : o.vatBp ?? DEFAULT_VAT_BP, lang = o.lang || 'fr';
  const ttc = [...src.lines.map(l => l.totalMinor), src.shippingMinor], ht = allocateHt(ttc, vatBp);
  const lines: InvoiceLine[] = src.lines.map((l, i) => ({ label: l.name, ...(l.detail ? { detail: l.detail } : {}), qty: qtyText(l), unitHtMinor: splitTtc(l.unitPriceMinor, vatBp).htMinor, htMinor: ht[i] }));
  lines.push({ label: SERVICE[lang][src.service] || (lang === 'fr' ? 'Livraison' : 'Delivery'), ...(src.free || !src.shippingMinor ? { detail: lang === 'fr' ? 'Offerte' : 'Free' } : {}), qty: '1', unitHtMinor: ht[ht.length - 1], htMinor: ht[ht.length - 1] });
  const total = splitTtc(ttc.reduce((a, b) => a + b, 0), vatBp);
  const b = src.buyer, town = [b.postcode, b.city].filter(Boolean).join(' ');
  return {
    number, date, orderNumber: src.orderNumber, ...(o.deliveryDate ? { deliveryDate: o.deliveryDate } : {}),
    buyer: { name: b.name || '', lines: [b.line1, b.line2, town, b.countryName].filter((x): x is string => !!x && !!x.trim()) },
    lines, htMinor: total.htMinor, vatMinor: total.vatMinor, ttcMinor: total.ttcMinor, vatBp, payment: o.payment || '', demo: !!src.demo,
    ...(src.example ? { example: true } : {}), ...(o.exportSale ? { vatNote: EXPORT_NOTE[lang] } : {}), ...(isBusinessBuyer(b) ? { business: true } : {}), ...(o.seller ? { seller: o.seller } : {}),
  };
}

// ---------- words ----------
const W: Record<InvoiceLang, Record<string, string>> = {
  fr: { title: 'FACTURE', demo: 'TEST STRIPE - NON VALABLE', example: 'EXEMPLE - NON VALABLE', trade: 'Nom commercial', date: 'Date', delivery: 'Date de livraison', order: 'Commande', billed: 'FACTURÉ À',
    what: 'Désignation', qty: 'Qté', unit: 'Prix HT', total: 'Total HT', ht: 'Total HT', vat: 'TVA', ttc: 'TOTAL TTC', thanks: 'Merci pour votre commande !',
    paid: 'Payé par', pay_card: 'carte bancaire', pay_transfer: 'virement', pay_paypal: 'PayPal', pay_cash: 'espèces', pay_other: 'autre moyen',
    round: 'Prix unitaires HT arrondis au centime ; les totaux font foi.', page: 'Page', next: 'suite', seller: 'Vendeur',
    siren: 'SIREN', form: 'Forme juridique', capital: 'Capital social', seat: 'Siège social', rcs: 'RCS', vatNo: 'N° de TVA' },
  en: { title: 'INVOICE', demo: 'STRIPE TEST - NOT VALID', example: 'EXAMPLE - NOT VALID', trade: 'Trading name', date: 'Date', delivery: 'Delivery date', order: 'Order', billed: 'BILLED TO',
    what: 'Description', qty: 'Qty', unit: 'Price excl. VAT', total: 'Total excl. VAT', ht: 'Total excl. VAT', vat: 'VAT', ttc: 'TOTAL incl. VAT', thanks: 'Thank you for your order!',
    paid: 'Paid by', pay_card: 'bank card', pay_transfer: 'bank transfer', pay_paypal: 'PayPal', pay_cash: 'cash', pay_other: 'another means',
    round: 'Unit prices excl. VAT are rounded to the cent; the totals prevail.', page: 'Page', next: 'continued', seller: 'Seller',
    siren: 'SIREN', form: 'Legal form', capital: 'Share capital', seat: 'Registered office', rcs: 'RCS', vatNo: 'VAT number' },
};
const NBSP = String.fromCharCode(160);
const money = (minor: number) => `${dec(minor / 100)}${NBSP}€`;
const day = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };
/** The seller's legal facts as the paper prints them: only the facts the owners gave (config/brand.ts), never a
 * placeholder. `blanks` counts the facts still missing: the server issues no AT- invoice while it is above 0. */
/** The seller's legal facts (config/brand.ts; empty until the owners give them). */
export type SellerFacts = { legalName: string; legalForm: string; shareCapital: string; address: string; rcs: string; siren: string; vatNumber: string };
let testSeller: SellerFacts | null = null;
/** Tests only: invoice as a seller whose facts are given (null: the shop's own, from config/brand.ts). */
export function useSeller(s: SellerFacts | null) { testSeller = s; }
const seller = (): SellerFacts => testSeller || BRAND;

export function sellerBlock(lang: InvoiceLang): { name: string; rows: string[]; blanks: number } {
  const S = seller(), w = W[lang], facts: [string, string][] = [[w.siren, S.siren], [w.form, S.legalForm], [w.capital, S.shareCapital], [w.seat, S.address], [w.rcs, S.rcs], [w.vatNo, S.vatNumber]];
  const named = !isTodo(S.legalName);
  return { name: named ? S.legalName : BRAND.tradeName, rows: [...(named ? [`${w.trade} : ${BRAND.tradeName}`] : []), ...facts.filter(([, v]) => !isTodo(v)).map(([k, v]) => `${k} : ${v}`)],
    blanks: [S.legalName, ...facts.map(f => f[1])].filter(isTodo).length };
}
/** True while a fact the invoice must carry is missing (the issue route answers 409 seller-identity-missing). */
export const sellerIncomplete = () => sellerBlock('fr').blanks > 0;

// ---------- the brand's colours (design system, section 2) ----------
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const INVOICE_COLOURS = { deep: '#521D1D', burgundy: '#692B2A', ink: '#2E1716', muted: '#6F4E4A', gold: '#D4A265', soft: '#F4E6E0', line: '#E9D3CB', white: '#FFFFFF', danger: '#A12A22' };
const C = Object.fromEntries(Object.entries(INVOICE_COLOURS).map(([k, v]) => [k, hex(v)])) as Record<keyof typeof INVOICE_COLOURS, RGB>;

/** Draws the invoice on A4 pages (more than one when the order is long). */
export function drawInvoice(p: Pdf, d: InvoiceDoc, lang: InvoiceLang = 'fr') {
  const w = W[lang], L = 18, R = 192, WIDE = R - L, sold = sellerBlock(lang);
  const colQty = 128, colUnit = 160, PAGE_END = 244;
  let y = 0, page = 0;
  const footer = () => {
    // the legal small print (owner decision of 27 Dec 2026; French, the binding text), above the gold rule
    let my = 250;
    for (const m of invoiceMentions(!!d.business)) my = p.para(m, L, my, WIDE, { size: 6.5, color: C.muted, lineHeight: 2.8, maxLines: 3 }) + 0.6;
    p.line(L, 270, R, 270, 0.4, C.gold);
    p.text(w.thanks, L, 277, { size: 11, font: 'B', color: C.deep });
    p.text(`${BRAND.tradeName} · ${BRAND.email} · ${BRAND.siteUrl.replace(/^https?:\/\//, '')}`, L, 282.5, { size: 7.5, color: C.muted, maxWidth: WIDE - 24 });
    if (d.seller) p.text([`${w.seller} : ${d.seller.name}`, ...(d.seller.siret ? [`SIRET ${d.seller.siret}`] : []), ...(d.seller.vat ? [`${w.vatNo} ${d.seller.vat}`] : [])].join(' · '), L, 286.5, { size: 7, color: C.muted, maxWidth: WIDE - 24 });
    else p.text([`${w.seller} : ${sold.name}`, ...(isTodo(seller().siren) ? [] : [`${w.siren} ${seller().siren}`]), ...(isTodo(seller().vatNumber) ? [] : [`${w.vatNo} ${seller().vatNumber}`])].join(' · '), L, 286.5, { size: 7, color: C.muted, maxWidth: WIDE - 24 });
    p.text(`${w.page} ${page}`, R, 286.5, { size: 7, color: C.muted, align: 'right' });
  };
  const tableHead = () => {
    p.rect(L, y, WIDE, 9, { fill: C.burgundy });
    p.text(w.what, L + 4, y + 6, { size: 8.5, font: 'B', color: C.white });
    p.text(w.qty, colQty, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    p.text(w.unit, colUnit, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    p.text(w.total, R - 4, y + 6, { size: 8.5, font: 'B', color: C.white, align: 'right' });
    y += 9;
  };
  const head = () => {
    p.page(210, 297); page++;
    p.rect(0, 0, 210, 5, { fill: C.deep });
    logoMark(p, L - 1, 11, 58);
    p.text(BRAND.tagline[lang], L, 30, { size: 9, color: C.muted });
    p.text(page > 1 ? `${w.title} (${w.next})` : w.title, R, 21, { size: 20, font: 'B', color: C.deep, align: 'right', spacing: 0.4 });
    if (d.demo || d.example) p.text(d.example ? w.example : w.demo, R, 27, { size: 7.5, font: 'B', color: C.danger, align: 'right', spacing: 0.3 });
    p.line(L, 34, R, 34, 0.4, C.gold);
    p.text(`N° ${d.number}`, R, 42, { size: 11.5, font: 'B', color: C.deep, align: 'right' });
    y = 38;
  };
  head();
  // the seller on the left, the dates on the right
  let sy = 47.5;
  if (d.seller) {
    // « Avenue Tissu », then the legal seller in small type, as the company's own invoice writes it (27 Dec 2026)
    p.text(BRAND.tradeName, L, 42, { size: 11, font: 'B', color: C.deep, maxWidth: 100 });
    sy = 46.6;
    for (const row of sellerRows(d.seller)) { p.text(row, L, sy, { size: 7.5, color: C.muted, maxWidth: 104 }); sy += 3.6; }
  } else {
    p.text(sold.name, L, 42, { size: 11, font: 'B', color: C.deep, maxWidth: 100 });
    for (const row of sold.rows) { p.text(row, L, sy, { size: 8.5, color: sy < 48 ? C.ink : C.muted, maxWidth: 104 }); sy += 4.4; }
  }
  p.text(`${w.date} : ${day(d.date)}`, R, 48, { size: 9.5, color: C.ink, align: 'right' });
  let ry = 53;
  if (d.deliveryDate) { p.text(`${w.delivery} : ${day(d.deliveryDate)}`, R, ry, { size: 8.5, color: C.muted, align: 'right' }); ry += 4.6; }
  p.text(`${w.order} : ${d.orderNumber}`, R, ry, { size: 8.5, color: C.muted, align: 'right' });
  // billed to
  y = Math.max(sy, ry) + 4;
  const boxH = 13 + Math.max(1, d.buyer.lines.length) * 4.6;
  p.roundRect(L, y, WIDE, boxH, 2, { fill: C.soft });
  p.text(w.billed, L + 5, y + 6.5, { size: 7.5, font: 'B', color: C.deep, spacing: 0.4 });
  p.text(d.buyer.name || '—', L + 5, y + 12.5, { size: 10.5, color: C.ink, maxWidth: WIDE - 10 });
  d.buyer.lines.forEach((line, i) => p.text(line, L + 5, y + 17.5 + i * 4.6, { size: 9, color: C.muted, maxWidth: WIDE - 10 }));
  y += boxH + 8;
  tableHead();
  for (const l of d.lines) {
    const rowH = l.detail ? 12.5 : 9.5;
    if (y + rowH > PAGE_END) { footer(); head(); y += 6; tableHead(); }
    p.text(l.label, L + 4, y + 6.2, { size: 9.5, color: C.ink, maxWidth: colQty - L - 26 });
    if (l.detail) p.text(l.detail, L + 4, y + 10.4, { size: 7.5, color: C.muted, maxWidth: colQty - L - 26 });
    p.text(l.qty, colQty, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    if (l.unitHtMinor !== null) p.text(money(l.unitHtMinor), colUnit, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    p.text(money(l.htMinor), R - 4, y + 6.2, { size: 9.5, color: C.ink, align: 'right' });
    y += rowH;
    p.line(L, y, R, y, 0.3, C.line);
  }
  // totals: kept together on one page
  if (y + (d.vatNote ? 56 : 48) > PAGE_END) { footer(); head(); y += 6; }
  y += 9;
  const TL = 112;
  p.text(w.ht, TL, y, { size: 9.5, color: C.ink }); p.text(money(d.htMinor), R - 4, y, { size: 9.5, color: C.ink, align: 'right' });
  y += 6.5;
  p.text(`${w.vat} (${rateText(d.vatBp)})`, TL, y, { size: 9.5, color: C.ink }); p.text(money(d.vatMinor), R - 4, y, { size: 9.5, color: C.ink, align: 'right' });
  y += 5;
  p.roundRect(TL - 5, y, R - TL + 5, 14, 1.6, { fill: C.deep });
  p.text(w.ttc, TL, y + 9, { size: 10.5, font: 'B', color: C.white, spacing: 0.3 });
  p.text(money(d.ttcMinor), R - 4, y + 9.4, { size: 14, font: 'B', color: C.white, align: 'right' });
  y += 20;
  if (d.payment) p.text(`${w.paid} ${w['pay_' + d.payment]}`, R, y, { size: 8.5, color: C.muted, align: 'right' });
  p.text(w.round, L, y, { size: 7, color: C.muted, maxWidth: TL - L - 10 });
  if (d.vatNote) p.text(d.vatNote, L, y + 7, { size: 8.5, font: 'B', color: C.ink, maxWidth: R - L });
  footer();
}
export function invoicePdf(d: InvoiceDoc, lang: InvoiceLang = 'fr'): string {
  const p = new Pdf(`${W[lang].title} ${d.number}`, BRAND.name);
  drawInvoice(p, d, lang);
  return p.toString();
}
/** A stored document read back: the shape checked, nothing else trusted. */
export function parseInvoice(raw: unknown): InvoiceDoc | null {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  const o = v as Partial<InvoiceDoc> | null;
  if (!o || typeof o !== 'object' || typeof o.number !== 'string' || !INVOICE_NO.test(o.number) || !Array.isArray(o.lines) || !o.buyer || !Array.isArray(o.buyer.lines)) return null;
  if (![o.htMinor, o.vatMinor, o.ttcMinor, o.vatBp].every(n => Number.isInteger(n)) || o.htMinor! + o.vatMinor! !== o.ttcMinor) return null;
  if (o.vatNote !== undefined && (typeof o.vatNote !== 'string' || o.vatBp !== 0)) return null;
  if (o.business !== undefined && o.business !== true) return null;
  if (o.seller !== undefined && !parseSellerIdentity(o.seller)) return null;
  return o as InvoiceDoc;
}
