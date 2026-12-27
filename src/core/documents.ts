// The papers of an order, as PDF files printed in the workshop (the print station page, or a local print agent):
// - the cutting ticket, 10 × 15 cm: the item number (AT-…) and the supplier's design and colour numbers in large print,
//   the length to cut with scissors marks, and one stub per line, cut off along the dotted line and pinned on the cut;
// - the address label, 10 × 15 cm (sender, recipient, our order code as a Code 128 barcode, weight and service), stuck
//   on top of the parcel; until a carrier account is connected it is not postage: the carrier's label is added when
//   the parcel is handed over;
// - the box sticker: the brand's selvedge frame (rounded border, pinked edge, selvedge band with its colour dots and
//   the tagline), the order number with its Code 128 barcode and the item numbers inside; 10 × 15 cm for a thermal
//   printer, or on A4 sticker sheets (8 stickers of 99.1 × 67.7 mm, or 4 of 105 × 148.5 mm);
// - the A4 bill that goes inside the parcel (same content as the shop's invoice: lines, delivery, VAT, total).
// French throughout (the shop and its papers are French); plain data in, a PDF string out. Each paper can also be drawn
// into a shared document, so one print dialog prints every paper of a batch in the order of the work.
// The brand on the papers comes from the logo module and the brand file alone (its marks, colours, descriptor): renaming
// the shop or redrawing its logo changes every paper with no change here.
import { Pdf, type RGB, type Paint } from './pdf.ts';
import { horizontal, symbolOnly, wordmarkOnly, LIGHT, DARK, MONO_BLACK } from './logo.ts';
import { drawSvg, color } from './svg-pdf.ts';
import { BRAND } from '../config/brand.ts';
import { payMethodLabel } from '../config/payment-means.ts';
import { isExport } from '../config/markets.ts';
import { invoiceMentions, isBusinessBuyer, acquitted } from './invoice-mentions.ts';
import { sellerRows, type SellerIdentity } from './seller-identity.ts';

export interface Sender { name: string; line1: string; line2?: string; postcode: string; city: string; country: string; phone?: string; email?: string; legal?: string }
export interface Address { name: string; line1: string; line2?: string; postcode: string; city: string; country: string; countryName?: string; phone?: string; relay?: string; company?: string; vatId?: string }
/** `demo`: a Stripe test payment (no money); `example`: one of the admin's example papers (Item numbers), no order at all. */
export interface LabelDoc { brand: string; number: string; service: string; createdAt: string; grams: number; estimated: boolean; sender: Sender | null; to: Address; demo: boolean; example?: boolean }
export interface BillLine { name: string; detail?: string; unit: 'm' | 'piece'; qty: number; unitPriceMinor: number; totalMinor: number; onSale?: boolean }
export interface BillDoc {
  brand: string; number: string; createdAt: string; seller: Sender | null; sellerEmail?: string; buyer: Address; service: string; lines: BillLine[];
  subtotalMinor: number; discountMinor: number; shippingMinor: number; shippingFree?: boolean; vatBp: number; vatMinor: number; totalMinor: number; demo: boolean; example?: boolean;
  /** what the buyer paid with, when Stripe said it (config/payment-means.ts): 'card', 'apple_pay', 'google_pay', 'paypal' */
  payMethod?: string | null;
  /** when the money came (the payment's paid_at; an order request settled later is paid that day), and, for a request
   * settled outside the site, its means in French (« virement »): the « Facture acquittée » stamp says both */
  paidAt?: string | null; paidMeans?: string;
  /** the legal seller (the Worker's secret SELLER_IDENTITY, 27 Dec 2026), in small type under the shop's name */
  identity?: SellerIdentity;
}
/** sku: the shop's item number of the colour (AT-000123-01); design and colourNo: the supplier's numbers on the roll. */
export interface TicketLine { name: string; colour: string; hex?: string; hex2?: string; sku?: string; design?: string; colourNo?: string; material?: string; unit: 'm' | 'piece'; qty: number; split?: boolean; widthCm?: number; direction?: string; rolls?: string[] }
export interface TicketDoc { brand: string; number: string; createdAt: string; shipBy: string; service: string; who: string; postcode: string; city: string; country: string; lines: TicketLine[]; demo: boolean; example?: boolean }
export interface BoxItem { sku?: string; name: string; colour?: string; unit: 'm' | 'piece'; qty: number }
export interface BoxDoc { brand: string; tagline: string; number: string; createdAt: string; service: string; grams?: number; items: BoxItem[]; demo: boolean; example?: boolean }

type T = (key: string, vars?: Record<string, string | number>) => string;
// ---------- the papers' colours, from the logo's own (light logo: ink, petal, heart; dark logo: the same on a dark ground) ----------
// the admin's documents (French, staff only) keep their gap warning; the public dictionaries carry none (Abdullah, 10 Dec 2026)
const BLACK: RGB = [0, 0, 0], WHITE: RGB = [1, 1, 1], GREY: RGB = [0.42, 0.38, 0.32], RED: RGB = [0.612, 0.231, 0.165], GREEN: RGB = [0.184, 0.478, 0.29];
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v * (1 - t) + b[i] * t) as RGB;
const lum = (c: RGB) => { const l = c.map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
const contrast = (a: RGB, b: RGB) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
/** The colour, darkened just enough to read at `ratio` on `bg` (small type on paper). */
const legible = (c: RGB, bg: RGB, ratio = 4.5) => { let x = c; for (let i = 0; i < 20 && contrast(x, bg) < ratio; i++) x = mix(x, BLACK, 0.1); return x; };
const rgbOf = (h: string, d: RGB) => color(h) || d;
const L_INK = rgbOf(LIGHT.ink, [0.133, 0.118, 0.102]), L_PETAL = rgbOf(LIGHT.petal, [0.243, 0.373, 0.525]), L_HEART = rgbOf(LIGHT.heart, [0.604, 0.431, 0.231]);
const D_INK = rgbOf(DARK.ink, [0.965, 0.945, 0.906]), D_PETAL = rgbOf(DARK.petal, [0.663, 0.741, 0.839]), D_HEART = rgbOf(DARK.heart, [0.839, 0.667, 0.416]);
/** INK: the brand's dark colour (bands, the sticker's text); GOLD: its accent on that dark; SAND: quiet text on it; CREAM:
 * the light ground colour; ZEBRA: every other bill line; LINE: rules; ACCENT: the stripe under the bill's band; HEAD: the
 * table header (the accent when white type reads on it, else the dark colour); LABEL: small titles on white. */
const INK = L_INK, GOLD = D_HEART, CREAM = D_INK, SAND = mix(D_INK, L_INK, 0.2), ZEBRA = mix(D_INK, WHITE, 0.35), LINE = mix(L_INK, WHITE, 0.82);
// the shop's burgundy and gold (the invoice's, design system section 2): the cutting ticket and the box sticker in the shop's
// colours (Abdullah, 20 Dec 2026); a thermal printer prints them in black and grey, while the barcode and the lengths stay black
const BURG = rgbOf('#692B2A', [0.412, 0.169, 0.165]), BURG_DEEP = rgbOf('#521D1D', [0.322, 0.114, 0.114]), GOLD_HAIR = rgbOf('#D4A265', [0.831, 0.635, 0.396]);
const ACCENT = L_PETAL, HEAD = contrast(WHITE, L_PETAL) >= 4.5 ? L_PETAL : L_INK, LABEL = legible(L_HEART, WHITE);
const DORE = L_HEART, CHANVRE = legible(mix(L_INK, WHITE, 0.25), WHITE, 4.5), TOILE = LINE, ECRU = mix(D_INK, WHITE, 0.55);
/** The selvedge's colour dots: the logo's colours, each once, repeated to five. */
const DOTS: RGB[] = (() => { const u: RGB[] = []; for (const c of [L_PETAL, L_HEART, D_INK, D_PETAL, D_HEART]) if (!u.some(x => x.every((v, i) => Math.abs(v - c[i]) < 0.02))) u.push(c); return Array.from({ length: 5 }, (_, i) => u[i % u.length]); })();
const DESCRIPTOR = BRAND.descriptor.fr.toUpperCase();
export const SERVICE_FR: Record<string, string> = { home: 'Colissimo Domicile', relay: 'Colissimo Point relais', home_signature: 'Colissimo Domicile contre signature' };
const SERVICE_TAG: Record<string, string> = { home: 'DOMICILE', relay: 'POINT RELAIS', home_signature: 'DOMICILE · SIGNATURE' };

// French numbers and Paris dates written by hand: the first Intl formatter of a fresh Worker can cost more CPU than the
// whole document, and these papers only ever need these few forms.
const NBSP = String.fromCharCode(160);
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
/** 1234.5 → « 1 234,50 » (d decimals). */
export const dec = (v: number, d = 2) => { const s = Math.abs(v).toFixed(d), [i, f] = s.split('.'); return `${v < 0 && Number(s) !== 0 ? '-' : ''}${group(i)}${f ? `,${f}` : ''}`; };
/** Cents → « 1 234,50 € ». */
export const euro = (minor: number) => `${dec(minor / 100)}${NBSP}€`;
const kg = (g: number) => dec(g / 1000, 2).replace(/,?0+$/, '') || '0';
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const pad = (x: number) => String(x).padStart(2, '0');
// Paris: UTC+1, and UTC+2 from the last Sunday of March to the last Sunday of October (01:00 UTC both times)
const lastSunday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay(), 1); };
/** Wall-clock date and time in Paris for an instant. */
export function paris(iso: string | number) {
  const t = typeof iso === 'number' ? iso : Date.parse(iso), y = new Date(t).getUTCFullYear();
  const d = new Date(t + (t >= lastSunday(y, 2) && t < lastSunday(y, 9) ? 2 : 1) * 3600e3);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}
const day = (iso: string) => { const p = paris(iso); return `${p.d} ${MONTHS[p.m]} ${p.y}`; };
const shortDate = (iso: string) => { const p = paris(iso); return `${pad(p.d)}/${pad(p.m + 1)}/${p.y}`; };
const hour = (iso: string) => { const p = paris(iso); return `${pad(p.h)}:${pad(p.min)}`; };
const stamp = (iso: string) => { const p = paris(iso); return `${DAYS[p.wd].slice(0, 3)}. ${p.d} ${MON[p.m]}, ${pad(p.h)}:${pad(p.min)}`; };
const longDay = (iso: string) => { const p = paris(iso); return `${DAYS[p.wd]} ${p.d} ${MONTHS[p.m]}`; };
const len = (unit: string, qty: number) => (unit === 'm' ? `${dec(qty / 100)} m` : `× ${qty}`);
export const invoiceNumber = (number: string) => `F-${number.replace(/^[A-Z]+-/, '')}`;
const hex = (h?: string): RGB | null => (h && /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as RGB : null);
/** A sender is complete when it has a name, a street, a postcode and a town. */
export const senderReady = (s: Sender | null | undefined): s is Sender => !!s && !!s.name.trim() && !!s.line1.trim() && !!s.postcode.trim() && !!s.city.trim();

// ---------- brand marks, drawn as vectors from the logo's own SVG (no image, no font licence) ----------
type Mark = { mono?: RGB; dark?: boolean; align?: 'left' | 'center' | 'right' };
const colours = (o: Mark) => (o.mono ? MONO_BLACK : o.dark ? DARK : LIGHT);
/** The logo's symbol fitted in a `size` mm square centred on (cx, cy); one ink (`mono`) for thermal printers, `dark` on
 * a dark ground. */
export function symbolMark(p: Pdf, cx: number, cy: number, size: number, o: Mark = {}) {
  drawSvg(p, symbolOnly(colours(o)), cx - size / 2, cy - size / 2, size, size, { mono: o.mono });
}
/** The horizontal logo (symbol and wordmark, brand/out/logo-horizontal.svg) fitted in a box `width` mm wide and
 * width × 160 / 760 tall, top-left at (x, y), vertically centred in it, on the left unless `align` says otherwise. */
export function logoMark(p: Pdf, x: number, y: number, width: number, o: Mark = {}) {
  drawSvg(p, horizontal(colours(o)), x, y, width, (width * 160) / 760, { mono: o.mono, align: o.align || 'left' });
}
/** The wordmark alone, fitted in the box (x, y, w, h), centred. */
const wordMark = (p: Pdf, x: number, y: number, w: number, h: number, o: Mark = {}) => drawSvg(p, wordmarkOnly(colours(o)), x, y, w, h, { mono: o.mono });
/** A stitched (dashed) seam line. */
const seam = (p: Pdf, x1: number, y: number, x2: number, color: RGB = INK, width = 0.3) => p.poly([[x1, y], [x2, y]], { stroke: color, width, dash: [1.1, 0.8] });
/** The pinked edge of a fabric cut with pinking shears, as a zig-zag frame. */
function pinked(p: Pdf, x: number, y: number, w: number, h: number, o: Paint, tooth = 2.2, depth = 0.9) {
  const pts: [number, number][] = [];
  const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const length = Math.hypot(bx - ax, by - ay), n = Math.max(2, Math.round(length / tooth));
    for (let i = 0; i < n; i++) { const t = i / n, out = i % 2 ? depth : 0; pts.push([ax + (bx - ax) * t + nx * out, ay + (by - ay) * t + ny * out]); }
  };
  side(x, y, x + w, y, 0, -1); side(x + w, y, x + w, y + h, 1, 0); side(x + w, y + h, x, y + h, 0, 1); side(x, y + h, x, y, -1, 0);
  p.poly(pts, { ...o, close: true, join: 1 });
}
/** The selvedge band: a dark strip with the printer's colour dots and the tagline in spaced capitals. */
function selvedge(p: Pdf, x: number, y: number, w: number, h: number, tagline: string, mono: boolean) {
  p.roundRect(x, y, w, h, Math.min(1.8, h / 3), { fill: mono ? BLACK : BURG_DEEP });
  const dots: RGB[] = mono ? [WHITE, WHITE, WHITE, WHITE, WHITE] : DOTS;
  const r = Math.min(1.25, h * 0.16), step = r * 3.1, cy = y + h / 2;
  dots.forEach((c, i) => p.circle(x + 3 + r + i * step, cy, r, mono && i % 2 ? { stroke: WHITE, width: 0.3 } : { fill: c }));
  const tx = x + 3 + 5 * step + 1.5, size = Math.min(6.8, h * 0.62);
  p.text(tagline.toUpperCase().replace(/\.$/, ''), (tx + x + w - 2.5) / 2, cy + size * 0.13, { size, align: 'center', spacing: size * 0.2, color: mono ? WHITE : CREAM, maxWidth: x + w - 2.5 - tx });
}
/** Scissors pointing right, `w` mm wide, its centre line at y (cut lines start here). */
export function scissors(p: Pdf, x: number, y: number, w = 5, color: RGB = INK) {
  const k = w / 10, P = (a: number, b: number): [number, number] => [x + a * k, y + (b - 3) * k];
  p.circle(...P(1.5, 1.3), 1.1 * k, { stroke: color, width: 0.45 * k });
  p.circle(...P(1.5, 4.7), 1.1 * k, { stroke: color, width: 0.45 * k });
  p.poly([P(2.5, 1.85), P(9.8, 3.55)], { stroke: color, width: 0.6 * k, cap: 1 });
  p.poly([P(2.5, 4.15), P(9.8, 2.45)], { stroke: color, width: 0.6 * k, cap: 1 });
  p.circle(...P(5.6, 3), 0.35 * k, { fill: color });
}
/** A cut line: scissors, then a dotted line to the right edge. */
const cutLine = (p: Pdf, x1: number, y: number, x2: number, color: RGB = INK) => { scissors(p, x1, y, 5, color); p.poly([[x1 + 6, y], [x2, y]], { stroke: color, width: 0.3, dash: [0.9, 0.9] }); };

// ---------- the address label, 100 × 150 mm ----------
// Laid out from the bottom up so a long address never pushes the barcode off the label: the facts, the barcode of our
// order code and the recipient box always sit at the same place; text that is too long shrinks or wraps.
export function drawLabel(p: Pdf, d: LabelDoc) {
  p.page(100, 150);
  const L = 5, R = 95, W = R - L, IN = W - 6;
  logoMark(p, L - 1, 3, 44, { mono: BLACK });
  p.text(SERVICE_TAG[d.service] || d.service.toUpperCase(), R, 10.5, { size: 12, font: 'B', align: 'right', maxWidth: 46 });
  p.line(L, 13.5, R, 13.5, 0.6);
  // sender
  p.text('EXPÉDITEUR', L, 17.6, { size: 6.5, font: 'B', color: GREY });
  let sy = 21;
  if (senderReady(d.sender)) {
    const s = d.sender;
    for (const t of [s.name, s.line1, s.line2 || '', `${s.postcode} ${s.city}`, s.country && !/^(fr|france)$/i.test(s.country.trim()) ? s.country : ''].filter(Boolean)) { p.text(t, L, sy, { size: 8, maxWidth: W }); sy += 3.3; }
  } else {
    // no sender address saved yet (Admin › Delivery and prices says so to the owner): the shop's name and e-mail, never a blank
    for (const t of [d.brand, BRAND.email]) { p.text(t, L, sy, { size: 8, maxWidth: W }); sy += 3.3; }
  }
  // recipient: as large as the space allows, smaller type for a long address (lh = space above each baseline)
  const top = Math.max(32, sy + 1.5), bottom = 101;
  const lines = (k: number) => {
    const out: { s: string; size: number; font: 'R' | 'B'; lh: number }[] = [];
    out.push({ s: d.to.name, size: 15 * k, font: 'B', lh: 7.2 * k });
    for (const a of [d.to.line1, d.to.line2 || ''].filter(Boolean)) for (const s of p.wrap(a, IN, 12 * k).slice(0, 2)) out.push({ s, size: 12 * k, font: 'R', lh: 5.4 * k });
    out.push({ s: `${d.to.postcode} ${d.to.city}`.trim(), size: 15 * k, font: 'B', lh: 7.2 * k });
    out.push({ s: (d.to.countryName || d.to.country).toUpperCase(), size: 12 * k, font: 'B', lh: 6 * k });
    if (d.to.phone) out.push({ s: `Tél. ${d.to.phone}`, size: 9 * k, font: 'R', lh: 4.8 * k });
    if (d.to.relay) for (const s of p.wrap(`Point relais : ${d.to.relay}`, IN, 9.5 * k, 'B').slice(0, 2)) out.push({ s, size: 9.5 * k, font: 'B', lh: 4.4 * k });
    return out;
  };
  let set = lines(1);
  const need = (x: typeof set) => 7.5 + x.reduce((a, l) => a + l.lh, 0);
  for (const k of [0.9, 0.8, 0.72]) if (need(set) > bottom - top) set = lines(k);
  p.rect(L, top, W, bottom - top, { stroke: BLACK, width: 0.8 });
  p.text('DESTINATAIRE', L + 3, top + 4.6, { size: 7, font: 'B', color: GREY });
  let y = top + 4.6;
  for (const l of set) { y += l.lh; if (y > bottom - 2) break; p.text(l.s, L + 3, y, { size: l.size, font: l.font, maxWidth: IN }); }
  // our order code, read by the hand-over scanner
  p.text(`Commande ${d.number}`, 50, 105, { size: 8.5, align: 'center' });
  p.code128(d.number, 50, 107, { height: 14.5, maxWidth: 92, center: true });
  p.text(d.number, 50, 125.6, { size: 12, font: 'B', align: 'center' });
  // facts
  p.line(L, 128.6, R, 128.6, 0.3);
  p.text(`Date : ${shortDate(d.createdAt)}`, L, 132.6, { size: 8.5 });
  p.text(`Poids${d.estimated ? ' estimé' : ''} : ${kg(d.grams)} kg`, R, 132.6, { size: 8.5, align: 'right' });
  p.text(SERVICE_FR[d.service] || d.service, L, 136.9, { size: 8.5, maxWidth: 62 });
  p.text('Colis 1/1', R, 136.9, { size: 8.5, align: 'right' });
  p.line(L, 139, R, 139, 0.3);
  p.para(`Étiquette d’adresse ${d.brand}, ne vaut pas affranchissement : l’étiquette du transporteur et son code-barres sont ajoutés au dépôt.${d.example ? ' Exemple : aucune commande réelle.' : d.demo ? ' Commande de test Stripe.' : ''}`, L, 142.2, W, { size: 6.2, color: GREY, lineHeight: 2.7, maxLines: 2 });
}
export function labelPdf(d: LabelDoc): string { const p = new Pdf(`Étiquette ${d.number}`, d.brand); drawLabel(p, d); return p.toString(); }

// ---------- the bill, A4 ----------
export function drawBill(p: Pdf, d: BillDoc, t: T) {
  const L = 16, R = 194, W = R - L, first = p.pageCount;
  const head = () => {
    p.page(210, 297);
    p.rect(0, 0, 210, 36, { fill: INK });
    logoMark(p, L - 2, 9, 82, { dark: true });
    p.text(t('inv.title').toUpperCase(), R, 15, { size: 20, font: 'B', align: 'right', color: GOLD });
    p.text(`${t('inv.no')} ${invoiceNumber(d.number)}`, R, 21.5, { size: 9, align: 'right', color: SAND });
    p.text(`${t('inv.date')} ${day(d.createdAt)}`, R, 25.8, { size: 9, align: 'right', color: SAND });
    p.text(`${t('inv.order')} ${d.number}`, R, 30.1, { size: 9, align: 'right', color: SAND });
    // the selvedge stripe of the shop's invoice: the logo's second colour, with its gold and cream threads
    p.rect(0, 36, 210, 3, { fill: ACCENT });
    const gold: [number, number, number, number][] = [], cream: [number, number, number, number][] = [];
    for (let x = 6.4; x < 210; x += 9.2) { gold.push([x, 36, 1.4, 3]); cream.push([x + 1.4, 36, 1.4, 3]); }
    p.fills(gold, GOLD); p.fills(cream, CREAM);
  };
  head();
  // seller and buyer
  const py = 47, ph = 44, half = (W - 8) / 2;
  const party = (x: number, title: string, lines: string[], note?: string) => {
    p.rect(x, py, half, ph, { fill: WHITE, stroke: LINE, width: 0.3 });
    p.text(title.toUpperCase(), x + 4, py + 6, { size: 7.5, font: 'B', color: LABEL });
    lines.filter(Boolean).slice(0, 5).forEach((s, i) => p.text(s, x + 4, py + 12 + i * 4.6, { size: i === 0 ? 10.5 : 9.5, font: i === 0 ? 'B' : 'R', maxWidth: half - 8 }));
    if (note) p.para(note, x + 4, py + ph - 5.6, half - 8, { size: 7, color: GREY, lineHeight: 3, maxLines: 2 });
  };
  const s = d.seller, b = d.buyer;
  if (d.identity) {
    // the legal seller (owner decision of 27 Dec 2026): « Avenue Tissu », then the company in small type, as its own
    // invoice writes it, then the shop's contact (support@ and the phone), never the company's own e-mail
    p.rect(L, py, half, ph, { fill: WHITE, stroke: LINE, width: 0.3 });
    p.text(t('inv.seller').toUpperCase(), L + 4, py + 6, { size: 7.5, font: 'B', color: LABEL });
    p.text(d.brand, L + 4, py + 12, { size: 10.5, font: 'B', maxWidth: half - 8 });
    sellerRows(d.identity).slice(0, 6).forEach((row, i) => p.text(row, L + 4, py + 16.6 + i * 3.5, { size: 7.2, color: GREY, maxWidth: half - 8 }));
    const contact = [d.sellerEmail || '', s?.phone || ''].filter(Boolean).join(' · ');
    if (contact) p.text(contact, L + 4, py + ph - 3.4, { size: 8.5, maxWidth: half - 8 });
  } else party(L, t('inv.seller'), senderReady(s) ? [s.name, s.line1, s.line2 || '', `${s.postcode} ${s.city}`, d.sellerEmail || s.email || ''] : [d.brand, d.sellerEmail || ''], senderReady(s) && s.legal ? s.legal : '');
  // a business buyer (a company name or a VAT number given): the company first, then the person, and its VAT number
  const firm = b.company?.trim(), vatId = b.vatId?.trim();
  party(L + half + 8, t('inv.buyer'), [firm || b.name, firm ? b.name : '', b.line1, b.line2 || '', ...(firm ? [`${b.postcode} ${b.city} · ${(b.countryName || b.country).toUpperCase()}`] : [`${b.postcode} ${b.city}`, (b.countryName || b.country).toUpperCase()])].filter(Boolean),
    `${vatId ? `${t('inv.vatId')} : ${vatId} · ` : ''}${t('inv.ship')} : ${SERVICE_FR[d.service] || d.service}${b.relay ? ` · ${b.relay}` : ''}`);
  // lines: description, quantity, unit price, total
  const QTY = L + 114, UNIT = L + 150, TOT = R - 3;
  // the legal small print (27 Dec 2026, core/invoice-mentions.ts) sits above the footer rule, so the lines and the totals stop higher than before
  const FOOT = 256, LINES_TO = FOOT - 6, TOTALS_FROM = FOOT - 72;
  const header = (y: number) => {
    p.rect(L, y, W, 8, { fill: HEAD });
    p.text(t('inv.desc'), L + 3, y + 5.4, { size: 8.5, font: 'B', color: WHITE });
    p.text(t('inv.qty'), QTY, y + 5.4, { size: 8.5, font: 'B', color: WHITE, align: 'right' });
    p.text(t('inv.unit'), UNIT, y + 5.4, { size: 8.5, font: 'B', color: WHITE, align: 'right', maxWidth: 30 });
    p.text(t('inv.total'), TOT, y + 5.4, { size: 8.5, font: 'B', color: WHITE, align: 'right' });
    return y + 8;
  };
  let y = header(98), row = 0;
  d.lines.forEach((l, i) => {
    const h = l.detail ? 10.5 : 7.5;
    // the last line keeps room for the totals below it, the others run to the footer
    if (y + h > (i === d.lines.length - 1 ? TOTALS_FROM : LINES_TO)) { p.text('…', TOT, y + 4, { size: 9, align: 'right', color: GREY }); head(); y = header(47); }
    if (row++ % 2) p.rect(L, y, W, h, { fill: ZEBRA });
    p.text(l.name, L + 3, y + 5, { size: 9, maxWidth: 88 });
    if (l.detail) p.text(l.detail, L + 3, y + 8.8, { size: 7.5, color: GREY, maxWidth: 88 });
    p.text(len(l.unit, l.qty), QTY, y + 5, { size: 9, align: 'right' });
    p.text(`${euro(l.unitPriceMinor)}${l.unit === 'm' ? ' / m' : ''}`, UNIT, y + 5, { size: 9, align: 'right' });
    p.text(euro(l.totalMinor), TOT, y + 5, { size: 9, align: 'right' });
    p.line(L, y + h, R, y + h, 0.2, LINE);
    y += h;
  });
  // totals
  if (y > TOTALS_FROM) { head(); y = 47; }
  const tx = R - 88, rows: [string, string][] = [[t('inv.sub'), euro(d.subtotalMinor)]];
  if (d.discountMinor) rows.push([t('inv.disc'), `− ${euro(d.discountMinor)}`]);
  rows.push([`${t('inv.ship')} (${SERVICE_FR[d.service] || d.service})`, d.shippingFree ? `${euro(0)} · offerte` : euro(d.shippingMinor)]);
  rows.push([t('inv.ht'), euro(d.totalMinor - d.vatMinor)], [t('inv.vat', { r: dec(d.vatBp / 100, d.vatBp % 100 ? 1 : 0) }), euro(d.vatMinor)]);
  y += 7;
  for (const [k, v] of rows) { p.text(k, tx, y, { size: 9, color: GREY, maxWidth: 60 }); p.text(v, TOT, y, { size: 9, align: 'right' }); y += 5.4; }
  p.rect(tx - 3, y - 1.5, R - tx + 3, 11, { fill: INK });
  p.text(t('inv.ttc'), tx, y + 5.6, { size: 10.5, color: CREAM });
  p.text(euro(d.totalMinor), TOT, y + 6, { size: 15, font: 'B', align: 'right', color: GOLD });
  y += 19;
  // « Facture acquittée le … · means » (27 Dec 2026): the day the money came and how, when known
  const paid = `${acquitted(day(d.paidAt || d.createdAt), d.payMethod ? payMethodLabel(d.payMethod) : d.paidMeans || '')}${d.example ? ' · exemple' : d.demo ? ' · test Stripe' : ''}`.toUpperCase();
  p.rect(L, y - 5, Math.min(W, p.measure(paid, 8.5, 'B') + 6), 8, { stroke: GREEN, width: 0.6 });
  p.text(paid, L + 3, y + 0.4, { size: 8.5, font: 'B', color: GREEN, maxWidth: W - 6 });
  // an export (delivery outside the EU, config/markets.ts): no VAT, and the article of the tax code that exempts it
  if (d.vatBp === 0 && isExport(d.buyer.country)) p.text(t('inv.exempt'), L, y + 10, { size: 8.5, color: GREY, maxWidth: W });
  // footer on every page of this bill, with the page number when there are several
  const pages = p.pageCount - first;
  for (let i = 0; i < pages; i++) {
    p.goto(first + i);
    let my = FOOT;
    for (const m of invoiceMentions(isBusinessBuyer(d.buyer))) my = p.para(m, L, my, W, { size: 6.5, color: GREY, lineHeight: 2.8, maxLines: 3 }) + 0.6;
    p.line(L, 272, R, 272, 0.2, LINE, '2 2');
    if (d.demo || d.example) p.text(d.example ? 'Exemple de facture : aucune vente réelle.' : t('inv.demo'), L, 278, { size: 8.5, font: 'B', color: RED, maxWidth: W - 20 });
    p.text(`${d.brand} · ${t('inv.thanks')}`, L, d.demo || d.example ? 283 : 278, { size: 8.5, color: GREY, maxWidth: W - 20 });
    if (pages > 1) p.text(`${i + 1} / ${pages}`, R, 278, { size: 8.5, color: GREY, align: 'right' });
  }
  p.goto(p.pageCount - 1);
}
export function billPdf(d: BillDoc, t: T): string { const p = new Pdf(`${t('inv.title')} ${invoiceNumber(d.number)}`, d.brand); drawBill(p, d, t); return p.toString(); }

// ---------- the cutting ticket, 100 × 150 mm (more pages when the order is long) ----------
const DIR: Record<string, string> = { 'one-way': 'Motif à sens : toutes les coupes dans le même sens', nap: 'Tissu à poil : même sens pour toute la coupe' };
const PACK: Record<string, string> = { velvet: 'Rouler sur un tube, ne jamais plier', satin: 'Rouler avec du papier de soie', silk: 'Rouler avec du papier de soie', chiffon: 'Rouler avec du papier de soie', lace: 'Plier avec du papier de soie', wool: 'Plier en trois, mettre en sachet', home: 'Plier en trois, mettre en sachet', jersey: 'Plier sans étirer', notions: 'Sachet kraft' };
/** The item number of a line, or its supplier references when the colour has none yet. */
const itemNo = (x: { sku?: string; design?: string; colourNo?: string }) => x.sku || [x.design && `DESSIN ${x.design}`, x.colourNo && `COLORIS ${x.colourNo}`].filter(Boolean).join(' · ') || '—';
export function drawTicket(p: Pdf, d: TicketDoc) {
  const L = 5, R = 95, W = R - L;
  let y = 0, page = 0;
  const head = () => {
    p.page(100, 150); page++;
    logoMark(p, L - 1, 2.6, 36);
    p.text(page > 1 ? 'FICHE DE COUPE (SUITE)' : 'FICHE DE COUPE', R, 9, { size: 8.5, font: 'B', align: 'right', spacing: 0.6, color: BURG });
    p.line(L, 11.5, R, 11.5, 0.6, BURG); p.line(L, 12.4, R, 12.4, 0.25, GOLD_HAIR);
    p.text(d.number || '—', L, 21, { size: 20, font: 'B', maxWidth: W - 14 });
    p.rect(R - 9, 14, 9, 9, { stroke: BLACK, width: 0.6 });
    y = 24;
  };
  head();
  p.text(`Commandée : ${stamp(d.createdAt)}`, L, y + 3.5, { size: 8 });
  p.text(`À expédier : ${longDay(d.shipBy)} avant ${hour(d.shipBy)}`, L, y + 8, { size: 9.5, font: 'B', maxWidth: W });
  y += 11;
  p.rect(L, y, W, 12, { stroke: BURG, width: 0.6 });
  p.text(SERVICE_TAG[d.service] || d.service.toUpperCase(), L + 2.5, y + 5, { size: 10, font: 'B', color: BURG });
  p.text(`${d.who} · ${d.postcode} ${d.city} · ${d.country}`, L + 2.5, y + 9.6, { size: 8.5, maxWidth: W - 5 });
  y += 14;
  d.lines.forEach((x, i) => {
    // a line and its stub stay together; the last one keeps room for the signatures at the foot of the page
    const warn = DIR[x.direction || ''] ? 3.5 : 0, refs = x.sku && (x.design || x.colourNo) ? 3.4 : 0, need = 34 + warn + refs;
    if (y + need > (i === d.lines.length - 1 ? 135 : 146)) { head(); y += 1; }
    const sw = hex(x.hex), sw2 = hex(x.hex2), top = y + 2;
    if (sw) { p.rect(L, top, 14, 14, { fill: sw }); if (sw2) p.rect(L + 7, top, 7, 14, { fill: sw2 }); }
    p.rect(L, top, 14, 14, { stroke: BLACK, width: 0.3 });
    const x0 = L + 17, w0 = W - 17;
    if (d.lines.length > 1) { const tag = `${i + 1}/${d.lines.length}`, tw = p.measure(tag, 7.5, 'B') + 2.4; p.rect(R - tw, top, tw, 4.6, { stroke: BLACK, width: 0.3 }); p.text(tag, R - tw / 2, top + 3.4, { size: 7.5, font: 'B', align: 'center' }); }
    p.text(itemNo(x), x0, top + 4.6, { size: 12.5, font: 'B', maxWidth: w0 - 12 });
    let yy = top + 4.6;
    if (refs) { yy += 3.4; p.text(`Rouleau fournisseur : ${[x.design && `dessin ${x.design}`, x.colourNo && `coloris ${x.colourNo}`].filter(Boolean).join(', ')}`, x0, yy, { size: 7.5, maxWidth: w0 }); }
    yy += 3.9; p.text(`${x.name} — ${x.colour}`, x0, yy, { size: 8.5, maxWidth: w0 });
    yy += 6.3;
    if (x.unit === 'm') { scissors(p, x0, yy - 1.9, 6.4, BURG); p.text(`COUPER ${len(x.unit, x.qty)}`, x0 + 8, yy, { size: 15, font: 'B', maxWidth: w0 - 30 }); }
    else p.text(`QUANTITÉ ${len(x.unit, x.qty)}`, x0, yy, { size: 15, font: 'B', maxWidth: w0 - 22 });
    if (x.unit === 'm' && x.widthCm) p.text(`laize ${x.widthCm} cm`, R, yy, { size: 8, align: 'right' });
    yy += 4;
    if (x.unit === 'm') { p.rect(x0, yy - 2.6, 2.8, 2.8, { stroke: BLACK, width: 0.3 }); p.text(`${x.split ? 'Plusieurs morceaux acceptés' : 'Une seule pièce'}${x.rolls?.length ? ` · Rouleau ${x.rolls.join(', ')}` : ''}`, x0 + 4, yy, { size: 8, maxWidth: w0 - 4 }); }
    else if (x.rolls?.length) p.text(`Rouleau ${x.rolls.join(', ')}`, x0, yy, { size: 8, maxWidth: w0 });
    if (warn) { yy += 3.5; p.text(`ATTENTION : ${DIR[x.direction!]}`, x0, yy, { size: 7.8, font: 'B', maxWidth: w0 }); }
    yy += 3.3; p.text(PACK[x.material || ''] || 'Plier proprement', x0, yy, { size: 7.5, color: GREY, maxWidth: w0 });
    // the stub: cut along the dotted line, pin it on the cut fabric
    yy += 2.6; cutLine(p, L, yy, R);
    yy += 4.6;
    p.text(`${d.number} · ${itemNo(x)} · ${len(x.unit, x.qty)}`, L, yy, { size: 8.5, font: 'B', maxWidth: W - 30 });
    p.text('à épingler sur la coupe', R, yy, { size: 6.5, color: GREY, align: 'right' });
    y = yy + 2.4;
  });
  p.line(L, 136, R, 136, 0.6, BURG);
  p.rect(L, 138.4, 2.8, 2.8, { stroke: BLACK, width: 0.3 }); p.text('Coupé par : ____________', L + 4, 141, { size: 8.5 });
  p.rect(52, 138.4, 2.8, 2.8, { stroke: BLACK, width: 0.3 }); p.text('Emballé par : ___________', 56, 141, { size: 8.5 });
  p.text(`Découpez chaque talon et épinglez-le sur sa coupe ; la fiche va dans le colis.${d.example ? ' (exemple)' : d.demo ? ' (test Stripe)' : ''}`, L, 146, { size: 6.6, color: GREY, maxWidth: W });
}
export function ticketPdf(d: TicketDoc): string { const p = new Pdf(`Fiche de coupe ${d.number}`, d.brand); drawTicket(p, d); return p.toString(); }

// ---------- the box sticker ----------
/** pad: the frame's distance from the sticker's edge, so a sheet fed a little crooked or an office printer's unprintable
 * margin (about 4 mm on most lasers) never cuts the brand border. */
export interface StickerFormat { id: string; pageW: number; pageH: number; cols: number; rows: number; w: number; h: number; left: number; top: number; hp: number; vp: number; layout: 'portrait' | 'landscape'; mono: boolean; pad: number }
/** 10 × 15 labels (in the shop's colours since 20 Dec 2026; a thermal printer prints them in black and grey), and the two A4 sticker sheets most shops keep (positions numbered left to right,
 * top to bottom; Avery L7165 / J8165 and compatibles: 8 of 99.1 × 67.7 mm; A6 sheets: 4 of 105 × 148.5 mm, edge to edge). */
export const STICKER_FORMATS: Record<string, StickerFormat> = {
  '10x15': { id: '10x15', pageW: 100, pageH: 150, cols: 1, rows: 1, w: 100, h: 150, left: 0, top: 0, hp: 100, vp: 150, layout: 'portrait', mono: false, pad: 3 },
  'a4-8': { id: 'a4-8', pageW: 210, pageH: 297, cols: 2, rows: 4, w: 99.1, h: 67.7, left: 4.65, top: 13.1, hp: 101.6, vp: 67.7, layout: 'landscape', mono: false, pad: 2.5 },
  'a4-4': { id: 'a4-4', pageW: 210, pageH: 297, cols: 2, rows: 2, w: 105, h: 148.5, left: 0, top: 0, hp: 105, vp: 148.5, layout: 'portrait', mono: false, pad: 5 },
};
const facts = (d: BoxDoc) => [`Colis 1/1`, d.grams ? `${kg(d.grams)} kg` : '', SERVICE_FR[d.service]?.replace('Colissimo ', '') || '', shortDate(d.createdAt)].filter(Boolean).join(' · ');
function boxPortrait(p: Pdf, d: BoxDoc, x0: number, y0: number, W: number, H: number, mono: boolean, m = 3) {
  const ink = mono ? BLACK : INK, soft = mono ? BLACK : CHANVRE, bandH = 11.5;
  if (!mono) p.roundRect(x0 + m, y0 + m, W - 2 * m, H - 2 * m, 3, { fill: ECRU });
  p.roundRect(x0 + m, y0 + m, W - 2 * m, H - 2 * m, 3, { stroke: ink, width: 0.6 });
  const bandY = y0 + H - m - 1.4 - bandH;
  pinked(p, x0 + m + 2, y0 + m + 2, W - 2 * m - 4, bandY - 2 - (y0 + m + 2), { stroke: mono ? BLACK : DORE, width: 0.3 });
  selvedge(p, x0 + m + 1.4, bandY, W - 2 * m - 2.8, bandH, d.tagline, mono);
  // the content keeps its distance from the frame whatever the format's margin (top = the 10 × 15 layout's 0)
  const L = x0 + m + 7, R = x0 + W - m - 7, CX = x0 + W / 2, top = y0 + m - 3;
  logoMark(p, CX - 30, top + 9, 60, mono ? { mono: BLACK, align: 'center' } : { align: 'center' });
  p.text(DESCRIPTOR, CX, top + 26.5, { size: 6.5, align: 'center', spacing: 1.5, color: soft });
  seam(p, L, top + 30, R, ink);
  p.text('COMMANDE', CX, top + 36, { size: 7, font: 'B', align: 'center', spacing: 1.2, color: soft });
  p.text(d.number, CX, top + 44, { size: 19, font: 'B', align: 'center', maxWidth: R - L });
  p.code128(d.number, CX, top + 47, { height: 18, maxWidth: R - L, center: true });
  p.text(d.number, CX, top + 69.2, { size: 9, align: 'center', spacing: 0.8 });
  seam(p, L, top + 72.6, R, ink);
  const factsY = bandY - 4.2, room = factsY - 4 - (top + 80), each = 8.6;
  p.text(`ARTICLES (${d.items.length})`, L, top + 78.6, { size: 7, font: 'B', spacing: 1, color: soft });
  const fit = Math.max(1, Math.floor(room / each)), list = d.items.length > fit ? d.items.slice(0, fit - 1) : d.items;
  let y = top + 80;
  for (const it of list) {
    y += 4.3;
    p.text(it.sku || it.name, L, y, { size: 10, font: 'B', maxWidth: R - L - 22 });
    p.text(len(it.unit, it.qty), R, y, { size: 10, font: 'B', align: 'right' });
    y += 3.6;
    p.text([it.sku ? it.name : '', it.colour].filter(Boolean).join(' — ') || ' ', L, y, { size: 7, color: soft, maxWidth: R - L });
    y += 0.7;
  }
  if (list.length < d.items.length) { y += 4.3; p.text(`+ ${d.items.length - list.length} autre${d.items.length - list.length > 1 ? 's' : ''} article${d.items.length - list.length > 1 ? 's' : ''} : voir la fiche de coupe`, L, y, { size: 7.5, font: 'B', maxWidth: R - L }); }
  // a short order leaves room: the brand's thank-you (the bill's own words) in the middle of it
  const gap = factsY - 4 - y;
  if (list.length === d.items.length && gap >= 21) {
    const cy = y + gap / 2;
    symbolMark(p, CX, cy - 4.5, 8, mono ? { mono: BLACK } : {});
    p.text('Merci, et belle couture !', CX, cy + 6.5, { font: 'T', size: 14, align: 'center', color: ink, maxWidth: R - L });
  }
  p.text(`${facts(d)}${d.example ? ' · exemple' : d.demo ? ' · test Stripe' : ''}`, CX, factsY, { size: 7, align: 'center', color: soft, maxWidth: R - L });
}
function boxLandscape(p: Pdf, d: BoxDoc, x0: number, y0: number, W: number, H: number, mono: boolean, m = 2) {
  const ink = mono ? BLACK : INK, soft = mono ? BLACK : CHANVRE, bandH = 7.4;
  if (!mono) p.roundRect(x0 + m, y0 + m, W - 2 * m, H - 2 * m, 2.5, { fill: ECRU });
  p.roundRect(x0 + m, y0 + m, W - 2 * m, H - 2 * m, 2.5, { stroke: ink, width: 0.45 });
  const bandY = y0 + H - m - 1.1 - bandH;
  pinked(p, x0 + m + 1.6, y0 + m + 1.6, W - 2 * m - 3.2, bandY - 1.5 - (y0 + m + 1.6), { stroke: mono ? BLACK : DORE, width: 0.25 }, 1.8, 0.7);
  selvedge(p, x0 + m + 1.1, bandY, W - 2 * m - 2.2, bandH, d.tagline, mono);
  // left: the symbol above the wordmark
  const lx = x0 + 7, lw = 31, lc = lx + lw / 2;
  symbolMark(p, lc, y0 + 17, 15, mono ? { mono: BLACK } : {});
  wordMark(p, lx, y0 + 27.2, lw, 5.6, mono ? { mono: BLACK } : {});
  p.text(DESCRIPTOR, lc, y0 + 36.5, { size: 4.8, align: 'center', spacing: 0.9, color: soft });
  p.text(facts(d).split(' · ').slice(0, 2).join(' · '), lc, y0 + 44, { size: 5.6, align: 'center', color: soft, maxWidth: lw + 2 });
  if (d.demo || d.example) p.text(d.example ? 'exemple' : 'test Stripe', lc, y0 + 47.2, { size: 5.6, align: 'center', color: soft });
  p.poly([[x0 + 41, y0 + 8], [x0 + 41, bandY - 4]], { stroke: mono ? BLACK : TOILE, width: 0.3, dash: [1, 0.7] });
  // right: the order and its barcode, the item numbers
  const rx = x0 + 44.5, rr = x0 + W - 6.5, rc = (rx + rr) / 2;
  p.text('COMMANDE', rc, y0 + 10.3, { size: 5.8, font: 'B', align: 'center', spacing: 1, color: soft });
  p.text(d.number, rc, y0 + 16.4, { size: 13, font: 'B', align: 'center', maxWidth: rr - rx });
  p.code128(d.number, rc, y0 + 18.4, { height: 11.5, maxWidth: rr - rx, center: true });
  p.text(d.number, rc, y0 + 33.2, { size: 7, align: 'center', spacing: 0.5 });
  const rows = Math.max(1, Math.floor((bandY - 2.5 - (y0 + 36)) / 4)), list = d.items.length > rows ? d.items.slice(0, rows - 1) : d.items;
  let y = y0 + 36;
  for (const it of list) { y += 4; p.text(it.sku || it.name, rx, y, { size: 6.8, font: 'B', maxWidth: rr - rx - 13 }); p.text(len(it.unit, it.qty), rr, y, { size: 6.8, font: 'B', align: 'right' }); }
  if (list.length < d.items.length) { y += 4; p.text(`+ ${d.items.length - list.length} : voir la fiche`, rx, y, { size: 6.5, maxWidth: rr - rx }); }
}
/** Draw box stickers on new pages in the given format, filling sheet positions from `start` (1-based). */
export function drawBoxes(p: Pdf, list: BoxDoc[], formatId = '10x15', start = 1) {
  const f = STICKER_FORMATS[formatId] || STICKER_FORMATS['10x15'], per = f.cols * f.rows;
  let slot = Math.min(Math.max(1, Math.floor(start) || 1), per) - 1;
  list.forEach((d, i) => {
    if (i === 0 || slot === 0) p.page(f.pageW, f.pageH);
    const c = slot % f.cols, r = Math.floor(slot / f.cols), x = f.left + c * f.hp, y = f.top + r * f.vp;
    (f.layout === 'portrait' ? boxPortrait : boxLandscape)(p, d, x, y, f.w, f.h, f.mono, f.pad);
    slot = (slot + 1) % per;
  });
}
export function boxPdf(list: BoxDoc[], formatId = '10x15', start = 1): string { const p = new Pdf(`Étiquette colis ${list.map(d => d.number).join(', ').slice(0, 60)}`, list[0]?.brand || BRAND.name); drawBoxes(p, list, formatId, start); return p.toString(); }

// ---------- item-number labels for rolls and shelves ----------
// One label per product or colourway: the brand, the fabric and colour, the item number in large print and the same
// number as a Code 128 barcode (the type of the order labels), so a roll or a shelf is found with one scan.
// `roll`: one 100 x 50 mm thermal label per page. `a4-24`: an A4 sheet of 24 labels of 70 x 37 mm (3 x 8, edge to
// edge, the common office sheet), filled from position `start`.
export interface ItemLabel { number: string; name: string; colour?: string; note?: string; demo?: boolean }
export interface ItemLabelFormat { id: string; pageW: number; pageH: number; cols: number; rows: number; w: number; h: number; left: number; top: number }
export const ITEM_LABEL_FORMATS: Record<string, ItemLabelFormat> = {
  roll: { id: 'roll', pageW: 100, pageH: 50, cols: 1, rows: 1, w: 100, h: 50, left: 0, top: 0 },
  'a4-24': { id: 'a4-24', pageW: 210, pageH: 297, cols: 3, rows: 8, w: 70, h: 37, left: 0, top: 0.5 },
};
/** What a label's barcode holds: the item number itself, upper case, nothing else. */
export const itemBarcode = (number: string) => String(number || '').trim().toUpperCase();
function itemLabel(p: Pdf, d: ItemLabel, x: number, y: number, w: number, h: number) {
  const k = h / 37, pad = 4 * Math.min(1.4, w / 70), cx = x + w / 2, code = itemBarcode(d.number);
  p.text(BRAND.name.toUpperCase(), x + pad, y + 4.6 * k, { size: 5.6 * k, font: 'B', spacing: 0.5, color: INK });
  if (d.demo) p.text('EXEMPLE', x + w - pad, y + 4.6 * k, { size: 5.6 * k, font: 'B', align: 'right' });
  p.line(x + pad, y + 6 * k, x + w - pad, y + 6 * k, 0.2, LINE);
  p.text(p.fit(d.name, w - 2 * pad, 8.6 * k, 'B'), x + pad, y + 10.4 * k, { size: 8.6 * k, font: 'B' });
  const second = [d.colour, d.note].filter(Boolean).join(' · ');
  if (second) p.text(p.fit(second, w - 2 * pad, 7.2 * k), x + pad, y + 14 * k, { size: 7.2 * k });
  p.code128(code, cx, y + 16.2 * k, { height: 11.2 * k, maxWidth: w - 2 * pad, center: true });
  p.text(code, cx, y + 32.6 * k, { size: 11.5 * k, font: 'B', align: 'center', spacing: 0.4, maxWidth: w - 2 * pad });
}
/** Draw item labels on new pages in the given format, filling sheet positions from `start` (1-based). */
export function drawItemLabels(p: Pdf, list: ItemLabel[], formatId = 'roll', start = 1) {
  const f = ITEM_LABEL_FORMATS[formatId] || ITEM_LABEL_FORMATS.roll, per = f.cols * f.rows;
  let slot = Math.min(Math.max(1, Math.floor(start) || 1), per) - 1;
  list.forEach((d, i) => {
    if (i === 0 || slot === 0) p.page(f.pageW, f.pageH);
    itemLabel(p, d, f.left + (slot % f.cols) * f.w, f.top + Math.floor(slot / f.cols) * f.h, f.w, f.h);
    slot = (slot + 1) % per;
  });
}
export function itemLabelsPdf(list: ItemLabel[], formatId = 'roll', start = 1): string { const p = new Pdf(`Étiquettes articles ${list.map(d => d.number).join(', ').slice(0, 60)}`, BRAND.name); drawItemLabels(p, list, formatId, start); return p.toString(); }

// ---------- several papers in one file, in the order of the work ----------
export type DocKind = 'ticket' | 'label' | 'box' | 'bill';
export type AnyDoc = { kind: 'ticket'; data: TicketDoc } | { kind: 'label'; data: LabelDoc } | { kind: 'box'; data: BoxDoc } | { kind: 'bill'; data: BillDoc };
/** One PDF with every paper given. Box stickers in a sheet format are gathered on shared sheets at the place of the
 * first one; 10 × 15 stickers keep their place between the other papers of their order. */
export function renderDocs(docs: AnyDoc[], o: { t: T; boxFormat?: string; start?: number; title?: string }): string {
  const p = new Pdf(o.title || 'Documents', BRAND.name), sheet = (STICKER_FORMATS[o.boxFormat || '10x15'] || STICKER_FORMATS['10x15']).id !== '10x15';
  const boxes = docs.filter(d => d.kind === 'box').map(d => d.data as BoxDoc);
  let sheetDone = false;
  for (const d of docs) {
    if (d.kind === 'ticket') drawTicket(p, d.data);
    else if (d.kind === 'label') drawLabel(p, d.data);
    else if (d.kind === 'bill') drawBill(p, d.data, o.t);
    else if (!sheet) drawBoxes(p, [d.data], '10x15');
    else if (!sheetDone) { drawBoxes(p, boxes, o.boxFormat, o.start); sheetDone = true; }
  }
  if (!p.pageCount) throw new Error('no document');
  return p.toString();
}
/** The paper size a kind of document prints on, to pick the printer. */
export const paperOf = (kind: string, boxFormat = '10x15'): 'label' | 'office' => (kind === 'bill' || kind === 'test-office' || (kind === 'box' && boxFormat !== '10x15') ? 'office' : 'label');

// ---------- a test page for each printer ----------
export function testPdf(kind: 'label' | 'office', station: string, printer: string, at: string): string {
  const p = new Pdf('Test d’impression');
  if (kind === 'label') {
    p.page(100, 150);
    p.rect(3, 3, 94, 144, { stroke: BLACK, width: 0.5 });
    p.text('TEST D’IMPRESSION', 50, 20, { size: 16, font: 'B', align: 'center' });
    p.text('Imprimante d’étiquettes 10 × 15 cm', 50, 28, { size: 10, align: 'center' });
    p.text(`Poste : ${station}`, 50, 40, { size: 9, align: 'center', maxWidth: 88 });
    p.text(`Imprimante : ${printer || 'imprimante par défaut'}`, 50, 45, { size: 9, align: 'center', maxWidth: 88 });
    p.text(stamp(at), 50, 50, { size: 9, align: 'center' });
    p.code128('TEST-123456', 50, 60, { height: 16, maxWidth: 92, center: true });
    p.text('TEST-123456', 50, 81, { size: 11, font: 'B', align: 'center' });
    for (let i = 0; i <= 8; i++) p.line(10 + i * 10, 95, 10 + i * 10, i % 2 ? 98 : 100, 0.3);
    p.line(10, 95, 90, 95, 0.3);
    p.text('Règle : 8 cm. Mesurez-la ; si elle ne fait pas 8 cm,', 50, 106, { size: 8, align: 'center' });
    p.text('l’impression est mise à l’échelle (réglage « taille réelle »).', 50, 110, { size: 8, align: 'center' });
    p.text('Scannez le code-barres : la douchette doit écrire TEST-123456.', 50, 118, { size: 8, align: 'center', maxWidth: 88 });
  } else {
    p.page(210, 297);
    p.rect(10, 10, 190, 277, { stroke: BLACK, width: 0.5 });
    p.text('TEST D’IMPRESSION', 105, 40, { size: 24, font: 'B', align: 'center' });
    p.text('Imprimante de bureau, A4', 105, 50, { size: 12, align: 'center' });
    p.text(`Poste : ${station} · Imprimante : ${printer || 'imprimante par défaut'}`, 105, 62, { size: 10, align: 'center', maxWidth: 180 });
    p.text(stamp(at), 105, 68, { size: 10, align: 'center' });
    p.rect(20, 80, 170, 14, { fill: INK }); p.text('Les factures s’impriment sur cette imprimante.', 105, 89, { size: 11, align: 'center', color: GOLD });
    for (let i = 0; i <= 10; i++) p.line(55 + i * 10, 110, 55 + i * 10, i % 5 ? 113 : 115, 0.3);
    p.line(55, 110, 155, 110, 0.3);
    p.text('Règle : 10 cm.', 105, 122, { size: 9, align: 'center' });
  }
  return p.toString();
}
