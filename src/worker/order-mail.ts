// The order e-mails (Abdullah's request of 20 December 2026): the buyer of a REAL order gets its e-mail from
// support@avenuetissu.com, in the order's language (French when it is not one of the site's six), by itself; the back
// office lists every e-mail the shop sends or holds about an order (« E-mails envoyés »), with Send/Resend as a backup.
// - confirmation: a card order paid on Stripe's page. Started by the call that made the order (worker/stripe.ts finalize,
//   only when it won), after the payment's own answer (ctx.waitUntil, after a short wait), never holding it up or failing
//   it. It is the confirmation of the contract (Code civil 1127-2; Code de la consommation L221-13 with the information of
//   L221-5): the order number and date, each line as the parcel's bill records it, the delivery and its price, the total
//   paid with VAT and the means of payment as recorded, the delivery address, the contact address, the version of the
//   terms of sale accepted with their whole text (PDF) and their withdrawal section word for word (with the model form),
//   and the order's bill: the very PDF the back office opens for the order (worker/delivery.ts parcelBillPdf).
// - invoice: an order request whose payment the owner recorded (« Paiement reçu »). The sale is concluded then (terms,
//   art. 4), so the same confirmation, opened with « payment received », with its bill; once, by itself.
// - request: an order request sent while card payment is closed: an acknowledgement in the site's own words (the order
//   page's « Rien n’est débité maintenant … », i18n done.title and done.text) with what was asked for; no attachment.
// - The terms: the exact text the payment kept (payments.cgv_hash), or, for the version on the site (CGV_VERSION), the
//   text the legal page shows when the order is paid, kept then (worker/stripe.ts termsShown) and named on the e-mail's
//   row; their PDF is made once per text and kept (order_mail_terms), so every e-mail carries the same file and the list
//   can show it as sent. A text that cannot be found stops the e-mail with its reason (never another version's words).
// - Never sent twice, as the shipping e-mail (worker/ship-notice.ts): one automatic e-mail per order and kind (a unique
//   index), claimed by one caller, marked just before the final dot; a send left without Zoho's answer counts as sent
//   (UNCONFIRMED) and is never repeated. A failure before the dot is tried again after RETRY_GAPS, at most MAX_TRIES times.
// - Nothing goes out while ZOHO_SMTP_PASSWORD is missing: the e-mails wait. The 30-minute run (SHIP_CRON) sends the
//   waiting ones once it is set, and makes the missing ones for real orders paid lately (those paid before this code was
//   deployed included), but only while the order is at most WINDOW_DAYS old: later, a confirmation would come after the
//   parcel and after the 14 days the buyer has to withdraw from a piece, and only confuse. A request's acknowledgement
//   goes by itself only for REQUEST_ACK_DAYS (« we will contact you » days later would say the opposite of what happened).
//   Older ones are « not sent », with a Send button. One e-mail a run (PER_RUN): each makes the order's bill PDF, and a run has 10 ms of CPU (Workers
//   free plan); the payment's own call sends at once, the run is the way back for what could not go then.
// - Never for a demonstration or Stripe test order. The address, the name and the text kept for the list are erased with
//   the parcel's or after ERASE_DAYS (a request's after REQUEST_ERASE_DAYS, or as soon as it is closed), and every row goes
//   after KEEP_DAYS (privacy policy). Nothing here logs an address.
import { json, type D1 } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import { BRAND } from '../config/brand.ts';
import { isExport } from '../config/markets.ts';
import { LANGS, isLang } from '../core/i18n.ts';
import type { Lang } from '../core/types.ts';
import { meterFormat, meterSign } from '../core/money.ts';
import { Pdf, type RGB } from '../core/pdf.ts';
import { logoMark, type BillLine } from '../core/documents.ts';
import { INVOICE_COLOURS, PAYMENTS } from '../core/invoice-doc.ts';
import { meansFr } from '../core/order-archive.ts';
import { sendMail, mailerReady, MAIL_FROM, type MailEnv } from './mail.ts';
import { mimeMessage, newMessageId, SAFE_ADDRESS, INVITE_WORDS, fill, typo, html as esc } from './review-mail.ts';
import { UNCONFIRMED, MAX_TRIES, inviteSchema } from './review-invites.ts';
import { RETRY_GAPS, noticeSchema } from './ship-notice.ts';
import { shipMail } from './ship-mail.ts';
import { isColissimo } from '../core/parcel-codes.ts';
import { parcelBillPdf, schema as deliverySchema } from './delivery.ts';
import { paymentsSchema, termsShown, type StripeEnv } from './stripe.ts';
import { shopSettings } from './shop.ts';
import { CGV_VERSION } from '../views/legal-text.ts';
import { archiveSchema, TERMS_TABLE } from './order-archive.ts';
import fr from '../i18n/fr.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import ar from '../i18n/ar.ts';

export type MailKind = 'confirmation' | 'invoice' | 'request';
const KINDS: readonly MailKind[] = ['confirmation', 'invoice', 'request'];
/** See the header: the days an order's e-mail still goes by itself; the days its address and name stay in the list (a
 * request's); the days a row is kept; e-mails sent by one 30-minute run. */
export const WINDOW_DAYS = 14, REQUEST_ACK_DAYS = 2, ERASE_DAYS = 90, REQUEST_ERASE_DAYS = 30, KEEP_DAYS = 400, PER_RUN = 1;
const M = 'order_mails', TM = 'order_mail_terms', DAY = 864e5, CLAIM_MS = 10 * 60e3, SLOT = 30 * 60e3;
const NO_ADDRESS = 'no e-mail address on this order';
const LATE = `not sent by itself: more than ${WINDOW_DAYS} days after the order`;
const LATE_REQUEST = `not sent by itself: more than ${REQUEST_ACK_DAYS} days after the request`;
const CLOSED = 'not sent: the request was confirmed, cancelled or closed before it could go';
/** Never by itself for an order whose payment was refunded (even in part) or disputed in Stripe (worker/stripe.ts: its
 * notices set refunded_minor, disputed): the e-mail says « paid, confirmed » and carries the invoice (review of 20
 * December 2026). The owner can still send it (Send), knowing why. */
export const REFUNDED = 'not sent by itself: the payment was refunded or disputed in Stripe; check the order before sending it by hand';
const MONEY_BACK = `EXISTS (SELECT 1 FROM payments p WHERE p.id = ${M}.order_id AND (p.refunded_minor > 0 OR p.disputed = 1))`;
/** The automatic e-mails still waiting whose payment was refunded or disputed (one row, or all) become « not sent ». */
const stopRefunded = (db: D1, at: string, id?: string) =>
  run(db, `UPDATE ${M} SET state = 'not-sent', error = ?, updated_at = ? WHERE state = 'waiting' AND sent_by = 'auto' AND ${MONEY_BACK}${id ? ' AND id = ?' : ''}`, REFUNDED, at, ...(id ? [id] : []));
/** The wait before the e-mail is written, so the payment's own answer goes out first (the e-mail's PDFs take CPU). */
let afterMs = 300;
/** Tests only: no wait. */
export function useAfterPayDelay(ms: number) { afterMs = Math.max(0, ms); }

type Row = Record<string, unknown>;
const rows = async <T = Row>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const changes = (r: unknown) => Number((r as { meta?: { changes?: number } })?.meta?.changes || 0);
const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');
const msOf = (v: unknown) => Date.parse(String(v || '')) || 0;
const iso = (ms: number) => new Date(ms).toISOString();
const langOf = (v: unknown): Lang => (typeof v === 'string' && isLang(v) ? v : 'fr');
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v)).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const parse = <T = Row>(s: unknown): T | null => { try { return typeof s === 'string' && s ? JSON.parse(s) as T : null; } catch { return null; } };
const retryAt = (ms: number, tries: number) => iso(Math.floor(ms / SLOT) * SLOT + RETRY_GAPS[Math.min(Math.max(tries, 1), RETRY_GAPS.length) - 1]);
const binary = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff; return b; };
const sha256 = async (b: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), x => x.toString(16).padStart(2, '0')).join('');

export type MailRow = { id: string; order_id: string; kind: MailKind; auto: number; sent_by: string; number: string; name: string | null; email: string | null; lang: string; means: string | null; terms_hash: string | null;
  subject: string | null; body: string | null; files: string | null; state: string; error: string | null; tries: number; created_at: string; updated_at: string; due_from: string; retry_at: string | null; held_at: string | null;
  sent_at: string | null; dot_at: string | null; erased_at: string | null };
type PayRow = { id: string; number: string; created_at: string; status: string; livemode: number; session_id: string | null; method: string | null; paid_at: string | null; paid_minor: number | null; lang: string | null;
  basket: string | null; wo: string | null; price: string | null; cgv: string | null; cgv_hash: string | null; note: string | null };
type ShipRow = { id: string; number: string; created_at: string; service: string; country: string; postcode: string; city: string; name: string | null; line1: string | null; line2: string | null; relay: string | null;
  bill: string; email: string | null; erased_at: string | null; demo: number };
type Bill = { lines: BillLine[]; subtotalMinor: number; shippingMinor: number; free?: boolean; vatBp: number; vatMinor: number; totalMinor: number };

const ready = new WeakSet<object>();
/** The e-mails' tables (made on first use). order_mails: one automatic e-mail per order and kind (auto = 1, a unique
 * index); each Resend from the back office is a row of its own (auto = 0). name, email: for the list (erased later);
 * subject, body (the text part as sent), files (the attachments' names, sizes and SHA-256): written just before the final
 * dot. order_mail_terms: the PDF and the withdrawal section of each text of the terms of sale an e-mail carried. */
export async function orderMailSchema(db: D1) {
  if (ready.has(db)) return;
  await db.exec(`CREATE TABLE IF NOT EXISTS ${M} (id TEXT PRIMARY KEY, order_id TEXT NOT NULL, kind TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 1, sent_by TEXT NOT NULL DEFAULT 'auto', number TEXT NOT NULL, name TEXT, email TEXT, lang TEXT NOT NULL DEFAULT 'fr', means TEXT, terms_hash TEXT, subject TEXT, body TEXT, files TEXT, state TEXT NOT NULL, error TEXT, tries INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, due_from TEXT NOT NULL, retry_at TEXT, held_at TEXT, sent_at TEXT, dot_at TEXT, erased_at TEXT)`);
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${M}_auto ON ${M} (order_id, kind) WHERE auto = 1`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${M}_state ON ${M} (state, created_at)`);
  await db.exec(`CREATE INDEX IF NOT EXISTS ${M}_order ON ${M} (order_id)`);
  await db.exec(`CREATE TABLE IF NOT EXISTS ${TM} (hash TEXT PRIMARY KEY, version TEXT NOT NULL, pdf TEXT NOT NULL, sha256 TEXT NOT NULL, withdrawal TEXT NOT NULL, made_at TEXT NOT NULL)`);
  ready.add(db);
}
const schemas = async (db: D1) => { await Promise.all([paymentsSchema(db), deliverySchema(db), archiveSchema(db)]); await orderMailSchema(db); };

// ---------- the words, in the site's six languages (its own register: « vous », « tú », « tu », « Sie », feminine Arabic) ----------
type Means = Record<'card' | 'apple_pay' | 'google_pay' | 'paypal' | 'transfer' | 'cash' | 'other' | 'online' | 'outside', string>;
type Words = { confirmSubject: string; invoiceSubject: string; requestSubject: string; hello: string; confirmIntro: string; invoiceIntro: string; orderHead: string; requestHead: string;
  item: string; qty: string; unit: string; total: string; piece: string; pieces: string; subtotal: string; delivery: string; free: string; paidTotal: string; requestTotal: string; vat: string; vatExport: string;
  deliveryHead: string; method: string; relay: string; address: string; yourAddress: string; payHead: string; paidWith: string; paidOn: string;
  termsHead: string; termsLine: string; termsFrench: string; withdrawalHead: string; withdrawalIntro: string; files: string; help: string; sign: string; why: string; whyRequest: string; means: Means };
export const ORDER_WORDS: Record<Lang, Words> = {
  fr: {
    confirmSubject: 'Confirmation de votre commande {number}', invoiceSubject: 'Facture de votre commande {number}', requestSubject: 'Demande de commande {number} reçue',
    hello: 'Bonjour {name},', confirmIntro: 'Merci pour votre commande. Votre paiement est bien reçu : votre commande {number} est confirmée.',
    invoiceIntro: 'Votre paiement pour la commande {number} est bien reçu : votre commande est confirmée. Votre facture est jointe à cet e-mail.',
    orderHead: 'Commande {number} du {date}', requestHead: 'Votre demande {number} du {date}',
    item: 'Article', qty: 'Quantité', unit: 'Prix unitaire', total: 'Total', piece: 'pièce', pieces: 'pièces', subtotal: 'Sous-total', delivery: 'Livraison', free: 'offerte',
    paidTotal: 'Total payé TTC', requestTotal: 'Total TTC', vat: 'dont TVA {rate} : {amount}', vatExport: 'TVA {amount} : exonération, art. 262 I du CGI (livraison hors de l’Union européenne)',
    deliveryHead: 'Livraison', method: 'Mode de livraison', relay: 'Point relais', address: 'Adresse de livraison', yourAddress: 'Votre adresse',
    payHead: 'Paiement', paidWith: 'Moyen de paiement', paidOn: 'Payé le {date}',
    termsHead: 'Conditions générales de vente', termsLine: 'Vous avez accepté nos conditions générales de vente, version du {version}. Leur texte complet est joint à cet e-mail (PDF).', termsFrench: '',
    withdrawalHead: 'Droit de rétractation', withdrawalIntro: 'Le droit de rétractation et son formulaire, tels que nos conditions générales de vente les prévoient :',
    files: 'Pièces jointes : {files}.', help: 'Une question ? Répondez simplement à cet e-mail ou écrivez-nous à {email}.', sign: 'L’équipe Avenue Tissu',
    why: 'Vous recevez cet e-mail parce que vous avez passé la commande {number} sur avenuetissu.com.', whyRequest: 'Vous recevez cet e-mail parce que vous avez envoyé la demande de commande {number} sur avenuetissu.com.',
    means: { card: 'Carte bancaire', apple_pay: 'Carte bancaire (Apple Pay)', google_pay: 'Carte bancaire (Google Pay)', paypal: 'PayPal', transfer: 'Virement bancaire', cash: 'Espèces', other: 'Autre moyen de paiement', online: 'Paiement en ligne (Stripe)', outside: 'Réglé directement avec nous' },
  },
  en: {
    confirmSubject: 'Confirmation of your order {number}', invoiceSubject: 'Invoice for your order {number}', requestSubject: 'Order request {number} received',
    hello: 'Hello {name},', confirmIntro: 'Thank you for your order. We have received your payment: your order {number} is confirmed.',
    invoiceIntro: 'We have received your payment for order {number}: your order is confirmed. Your invoice is attached to this e-mail.',
    orderHead: 'Order {number} of {date}', requestHead: 'Your request {number} of {date}',
    item: 'Item', qty: 'Quantity', unit: 'Unit price', total: 'Total', piece: 'piece', pieces: 'pieces', subtotal: 'Subtotal', delivery: 'Delivery', free: 'free',
    paidTotal: 'Total paid incl. VAT', requestTotal: 'Total incl. VAT', vat: 'including VAT {rate}: {amount}', vatExport: 'VAT {amount}: exempt, art. 262 I of the French General Tax Code (delivery outside the European Union)',
    deliveryHead: 'Delivery', method: 'Delivery method', relay: 'Pick-up point', address: 'Delivery address', yourAddress: 'Your address',
    payHead: 'Payment', paidWith: 'Means of payment', paidOn: 'Paid on {date}',
    termsHead: 'Terms of sale', termsLine: 'You accepted our terms of sale, version of {version}. Their full text is attached to this e-mail (PDF).', termsFrench: 'The French text of our terms of sale is the binding one: the attached text and the section below are in French. Their English translation is on the legal page of our website.',
    withdrawalHead: 'Right of withdrawal', withdrawalIntro: 'The right of withdrawal and its form, as our terms of sale set them out:',
    files: 'Attached: {files}.', help: 'A question? Just reply to this e-mail or write to us at {email}.', sign: 'The Avenue Tissu team',
    why: 'You are receiving this e-mail because you placed order {number} on avenuetissu.com.', whyRequest: 'You are receiving this e-mail because you sent order request {number} on avenuetissu.com.',
    means: { card: 'Bank card', apple_pay: 'Bank card (Apple Pay)', google_pay: 'Bank card (Google Pay)', paypal: 'PayPal', transfer: 'Bank transfer', cash: 'Cash', other: 'Other means of payment', online: 'Online payment (Stripe)', outside: 'Settled directly with us' },
  },
  es: {
    confirmSubject: 'Confirmación de tu pedido {number}', invoiceSubject: 'Factura de tu pedido {number}', requestSubject: 'Solicitud de pedido {number} recibida',
    hello: 'Hola, {name}:', confirmIntro: 'Gracias por tu pedido. Hemos recibido tu pago: tu pedido {number} está confirmado.',
    invoiceIntro: 'Hemos recibido tu pago del pedido {number}: tu pedido está confirmado. Te adjuntamos la factura.',
    orderHead: 'Pedido {number} del {date}', requestHead: 'Tu solicitud {number} del {date}',
    item: 'Artículo', qty: 'Cantidad', unit: 'Precio unitario', total: 'Total', piece: 'pieza', pieces: 'piezas', subtotal: 'Subtotal', delivery: 'Envío', free: 'gratis',
    paidTotal: 'Total pagado (IVA incluido)', requestTotal: 'Total (IVA incluido)', vat: 'IVA incluido {rate}: {amount}', vatExport: 'IVA {amount}: exento, art. 262 I del Código General de Impuestos francés (entrega fuera de la Unión Europea)',
    deliveryHead: 'Envío', method: 'Modo de envío', relay: 'Punto de recogida', address: 'Dirección de entrega', yourAddress: 'Tu dirección',
    payHead: 'Pago', paidWith: 'Medio de pago', paidOn: 'Pagado el {date}',
    termsHead: 'Condiciones generales de venta', termsLine: 'Aceptaste nuestras condiciones generales de venta, versión del {version}. Su texto completo va adjunto a este correo (PDF).', termsFrench: 'El texto francés de nuestras condiciones generales de venta es el vinculante: el texto adjunto y el apartado siguiente están en francés. Su traducción al español está en la página legal de nuestro sitio.',
    withdrawalHead: 'Derecho de desistimiento', withdrawalIntro: 'El derecho de desistimiento y su formulario, tal como los establecen nuestras condiciones generales de venta:',
    files: 'Adjuntos: {files}.', help: '¿Alguna pregunta? Responde a este correo o escríbenos a {email}.', sign: 'El equipo de Avenue Tissu',
    why: 'Recibes este correo porque hiciste el pedido {number} en avenuetissu.com.', whyRequest: 'Recibes este correo porque enviaste la solicitud de pedido {number} en avenuetissu.com.',
    means: { card: 'Tarjeta bancaria', apple_pay: 'Tarjeta bancaria (Apple Pay)', google_pay: 'Tarjeta bancaria (Google Pay)', paypal: 'PayPal', transfer: 'Transferencia bancaria', cash: 'Efectivo', other: 'Otro medio de pago', online: 'Pago en línea (Stripe)', outside: 'Pagado directamente con nosotros' },
  },
  de: {
    confirmSubject: 'Bestätigung Ihrer Bestellung {number}', invoiceSubject: 'Rechnung zu Ihrer Bestellung {number}', requestSubject: 'Bestellanfrage {number} erhalten',
    hello: 'Guten Tag {name},', confirmIntro: 'Vielen Dank für Ihre Bestellung. Ihre Zahlung ist eingegangen: Ihre Bestellung {number} ist bestätigt.',
    invoiceIntro: 'Ihre Zahlung für die Bestellung {number} ist eingegangen: Ihre Bestellung ist bestätigt. Ihre Rechnung finden Sie im Anhang.',
    orderHead: 'Bestellung {number} vom {date}', requestHead: 'Ihre Anfrage {number} vom {date}',
    item: 'Artikel', qty: 'Menge', unit: 'Einzelpreis', total: 'Summe', piece: 'Stück', pieces: 'Stück', subtotal: 'Zwischensumme', delivery: 'Versand', free: 'kostenlos',
    paidTotal: 'Gezahlter Gesamtbetrag inkl. MwSt.', requestTotal: 'Gesamtbetrag inkl. MwSt.', vat: 'darin enthaltene MwSt. {rate}: {amount}', vatExport: 'MwSt. {amount}: befreit nach Art. 262 I des französischen Steuergesetzbuchs (Lieferung außerhalb der Europäischen Union)',
    deliveryHead: 'Versand', method: 'Versandart', relay: 'Paketshop', address: 'Lieferadresse', yourAddress: 'Ihre Adresse',
    payHead: 'Zahlung', paidWith: 'Zahlungsmittel', paidOn: 'Bezahlt am {date}',
    termsHead: 'Allgemeine Geschäftsbedingungen', termsLine: 'Sie haben unsere Allgemeinen Geschäftsbedingungen in der Fassung vom {version} akzeptiert. Ihr vollständiger Text liegt dieser E-Mail bei (PDF).', termsFrench: 'Verbindlich ist der französische Text unserer Allgemeinen Geschäftsbedingungen: Der beigefügte Text und der folgende Abschnitt sind auf Französisch. Ihre deutsche Übersetzung steht im Impressum unserer Website.',
    withdrawalHead: 'Widerrufsrecht', withdrawalIntro: 'Das Widerrufsrecht und das Formular dazu, wie unsere Allgemeinen Geschäftsbedingungen sie festlegen:',
    files: 'Im Anhang: {files}.', help: 'Eine Frage? Antworten Sie einfach auf diese E-Mail oder schreiben Sie uns an {email}.', sign: 'Ihr Team von Avenue Tissu',
    why: 'Sie erhalten diese E-Mail, weil Sie auf avenuetissu.com die Bestellung {number} aufgegeben haben.', whyRequest: 'Sie erhalten diese E-Mail, weil Sie auf avenuetissu.com die Bestellanfrage {number} gesendet haben.',
    means: { card: 'Bankkarte', apple_pay: 'Bankkarte (Apple Pay)', google_pay: 'Bankkarte (Google Pay)', paypal: 'PayPal', transfer: 'Banküberweisung', cash: 'Barzahlung', other: 'Anderes Zahlungsmittel', online: 'Online-Zahlung (Stripe)', outside: 'Direkt mit uns beglichen' },
  },
  it: {
    confirmSubject: 'Conferma del tuo ordine {number}', invoiceSubject: 'Fattura del tuo ordine {number}', requestSubject: 'Richiesta d’ordine {number} ricevuta',
    hello: 'Buongiorno {name},', confirmIntro: 'Grazie per il tuo ordine. Abbiamo ricevuto il pagamento: il tuo ordine {number} è confermato.',
    invoiceIntro: 'Abbiamo ricevuto il pagamento dell’ordine {number}: il tuo ordine è confermato. La fattura è allegata a questa e-mail.',
    orderHead: 'Ordine {number} del {date}', requestHead: 'La tua richiesta {number} del {date}',
    item: 'Articolo', qty: 'Quantità', unit: 'Prezzo unitario', total: 'Totale', piece: 'pezzo', pieces: 'pezzi', subtotal: 'Subtotale', delivery: 'Spedizione', free: 'gratuita',
    paidTotal: 'Totale pagato IVA inclusa', requestTotal: 'Totale IVA inclusa', vat: 'di cui IVA {rate}: {amount}', vatExport: 'IVA {amount}: esente, art. 262 I del codice generale delle imposte francese (consegna fuori dall’Unione europea)',
    deliveryHead: 'Spedizione', method: 'Modalità di spedizione', relay: 'Punto di ritiro', address: 'Indirizzo di consegna', yourAddress: 'Il tuo indirizzo',
    payHead: 'Pagamento', paidWith: 'Mezzo di pagamento', paidOn: 'Pagato il {date}',
    termsHead: 'Condizioni generali di vendita', termsLine: 'Hai accettato le nostre condizioni generali di vendita, versione del {version}. Il testo completo è allegato a questa e-mail (PDF).', termsFrench: 'Il testo francese delle nostre condizioni generali di vendita è quello vincolante: il testo allegato e la sezione qui sotto sono in francese. La traduzione in italiano è nella pagina delle note legali del nostro sito.',
    withdrawalHead: 'Diritto di recesso', withdrawalIntro: 'Il diritto di recesso e il relativo modulo, come li prevedono le nostre condizioni generali di vendita:',
    files: 'In allegato: {files}.', help: 'Una domanda? Rispondi a questa e-mail o scrivici a {email}.', sign: 'Il team di Avenue Tissu',
    why: 'Ricevi questa e-mail perché hai effettuato l’ordine {number} su avenuetissu.com.', whyRequest: 'Ricevi questa e-mail perché hai inviato la richiesta d’ordine {number} su avenuetissu.com.',
    means: { card: 'Carta bancaria', apple_pay: 'Carta bancaria (Apple Pay)', google_pay: 'Carta bancaria (Google Pay)', paypal: 'PayPal', transfer: 'Bonifico bancario', cash: 'Contanti', other: 'Altro mezzo di pagamento', online: 'Pagamento online (Stripe)', outside: 'Saldato direttamente con noi' },
  },
  ar: {
    confirmSubject: 'تأكيد طلبكِ {number}', invoiceSubject: 'فاتورة طلبكِ {number}', requestSubject: 'وصلنا طلب الشراء {number}',
    hello: 'مرحبًا {name}،', confirmIntro: 'شكرًا لطلبكِ. وصلنا الدفع: طلبكِ {number} مؤكَّد.',
    invoiceIntro: 'وصلنا دفعكِ للطلب {number}: طلبكِ مؤكَّد. الفاتورة مرفقة بهذه الرسالة.',
    orderHead: 'الطلب {number} بتاريخ {date}', requestHead: 'طلبكِ {number} بتاريخ {date}',
    item: 'المنتج', qty: 'الكمية', unit: 'سعر الوحدة', total: 'المجموع', piece: 'قطعة', pieces: 'قطع', subtotal: 'المجموع الفرعي', delivery: 'التوصيل', free: 'مجاني',
    paidTotal: 'المبلغ المدفوع شاملًا الضريبة', requestTotal: 'المجموع شاملًا الضريبة', vat: 'منها ضريبة القيمة المضافة {rate}: {amount}', vatExport: 'ضريبة القيمة المضافة {amount}: معفاة، المادة 262 I من القانون العام للضرائب الفرنسي (توصيل خارج الاتحاد الأوروبي)',
    deliveryHead: 'التوصيل', method: 'طريقة التوصيل', relay: 'نقطة الاستلام', address: 'عنوان التوصيل', yourAddress: 'عنوانكِ',
    payHead: 'الدفع', paidWith: 'وسيلة الدفع', paidOn: 'تم الدفع في {date}',
    termsHead: 'الشروط العامة للبيع', termsLine: 'لقد قبلتِ شروطنا العامة للبيع، نسخة {version}. نصها الكامل مرفق بهذه الرسالة (PDF).', termsFrench: 'النص الفرنسي لشروطنا العامة للبيع هو النص الملزم: النص المرفق والفقرة أدناه بالفرنسية. وترجمتها العربية متاحة في صفحة الإشعار القانوني على موقعنا.',
    withdrawalHead: 'حق التراجع', withdrawalIntro: 'حق التراجع ونموذجه، كما تنص عليهما شروطنا العامة للبيع:',
    files: 'المرفقات: {files}.', help: 'هل لديكِ سؤال؟ ردّي على هذه الرسالة أو راسلينا على {email}.', sign: 'فريق Avenue Tissu',
    why: 'تصلكِ هذه الرسالة لأنكِ قدّمتِ الطلب {number} على avenuetissu.com.', whyRequest: 'تصلكِ هذه الرسالة لأنكِ أرسلتِ طلب الشراء {number} على avenuetissu.com.',
    means: { card: 'بطاقة بنكية', apple_pay: 'بطاقة بنكية (Apple Pay)', google_pay: 'بطاقة بنكية (Google Pay)', paypal: 'PayPal', transfer: 'تحويل بنكي', cash: 'نقدًا', other: 'وسيلة دفع أخرى', online: 'دفع إلكتروني (Stripe)', outside: 'تمت التسوية معنا مباشرة' },
  },
};
/** The site's own words (the order page's request message, the delivery methods), as its dictionaries say them. */
const DICT = { fr, en, es, de, it, ar } as unknown as Record<Lang, Record<string, string>>;

// ---------- the terms of sale: their blocks, their withdrawal section, their PDF ----------
export type Block = { tag: string; cls: string; text: string; form: boolean };
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e.toLowerCase()] ?? m);
/** The text blocks of the terms' HTML (headings and paragraphs, in order), each paragraph of the model form marked. */
export function termsBlocks(source: string): Block[] {
  const out: Block[] = [], forms: [number, number][] = [];
  for (const m of source.matchAll(/<div class="cgv-form">/g)) forms.push([m.index!, source.indexOf('</div>', m.index!)]);
  for (const m of source.matchAll(/<(h2|h3|h4|p)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const text = decode(m[3].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (text) out.push({ tag: m[1], cls: /class="([^"]*)"/.exec(m[2])?.[1] || '', text, form: forms.some(([a, b]) => m.index! > a && (b < 0 || m.index! < b)) });
  }
  return out;
}
/** The withdrawal section (its heading, its paragraphs and the model form), word for word; [] when the text has none. */
export function withdrawalBlocks(source: string): Block[] {
  const a = source.indexOf('<h3 id="cgv-retractation"');
  if (a < 0) return [];
  const b = source.indexOf('<h3', a + 3);
  return termsBlocks(source.slice(a, b < 0 ? undefined : b));
}
const rgbOf = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
/** The file name of the terms' PDF, with its version's number when it has one (« (v3) »). */
export const termsFile = (version: string) => { const v = /\(v(\d+)\)/.exec(version); return `conditions-generales-de-vente${v ? `-v${v[1]}` : ''}.pdf`; };
/** The whole text of the terms of sale as a PDF in the shop's design (A4, the logo, the shop's colours): every block of
 * the accepted text, in its order, the model form set apart; the shop's contact and the page on every page. */
export function termsPdf(source: string, version: string): string {
  const C = { burgundy: rgbOf(INVOICE_COLOURS.burgundy), ink: rgbOf(INVOICE_COLOURS.ink), muted: rgbOf(INVOICE_COLOURS.muted), line: rgbOf(INVOICE_COLOURS.line) };
  const p = new Pdf(`${BRAND.name} – Conditions générales de vente (${version})`, BRAND.name), X = 18, WIDTH = 174, BOTTOM = 278;
  let y = 0;
  const page = () => { p.page(210, 297); y = 20; };
  page();
  logoMark(p, X, 12, 44);
  y = 30;
  const style: Record<string, { size: number; font: 'R' | 'B'; color: RGB; before: number; after: number }> = {
    h2: { size: 15, font: 'B', color: C.burgundy, before: 0, after: 2 }, h3: { size: 11.5, font: 'B', color: C.burgundy, before: 3.5, after: 1.2 },
    h4: { size: 10.5, font: 'B', color: C.ink, before: 2.5, after: 1 }, p: { size: 9.5, font: 'R', color: C.ink, before: 0, after: 1.8 },
  };
  for (const b of termsBlocks(source)) {
    const s = b.cls === 'cgv-version' ? { ...style.p, color: C.muted } : style[b.tag] || style.p, lh = s.size * 0.44, indent = b.form ? 5 : 0;
    const lines = p.wrap(b.text, WIDTH - indent, s.size, s.font);
    // a heading never ends a page alone
    if (y + s.before + lh * (b.tag === 'p' ? 1 : 3) > BOTTOM) page(); else y += s.before;
    for (const l of lines) {
      if (y + lh > BOTTOM) page();
      if (b.form) p.line(X + 1, y - lh * 0.75, X + 1, y + lh * 0.25, 0.6, C.line);
      p.text(l, X + indent, y, { size: s.size, font: s.font, color: s.color });
      y += lh;
    }
    y += s.after;
  }
  const n = p.pageCount;
  for (let i = 0; i < n; i++) {
    p.goto(i);
    p.line(X, 284, X + WIDTH, 284, 0.3, C.line);
    p.text(`${BRAND.tradeName} · ${BRAND.email} · ${BRAND.siteUrl.replace(/^https?:\/\//, '')} · Conditions générales de vente, version du ${version}`, X, 289, { size: 7.5, color: C.muted, maxWidth: WIDTH - 16 });
    p.text(`${i + 1}/${n}`, X + WIDTH, 289, { size: 7.5, color: C.muted, align: 'right' });
  }
  return p.toString();
}
type Terms = { version: string; base64: string; bytes: number; sha256: string; withdrawal: Block[] };
/** Whether the PDF of these terms is already made and kept (no terms: nothing to make). */
const termsReady = async (db: D1, hash: string | null) => !hash || (await rows(db, `SELECT 1 AS ok FROM ${TM} WHERE hash = ?`, hash)).length > 0;
/** The terms of sale of `hash` as the e-mails carry them: their PDF and withdrawal section, made once from the kept text and
 * kept (so a later e-mail, and the list, have the very same file); null when the text is not kept. */
async function termsOf(db: D1, hash: string): Promise<Terms | null> {
  const [c] = await rows<{ version: string; pdf: string; sha256: string; withdrawal: string }>(db, `SELECT version, pdf, sha256, withdrawal FROM ${TM} WHERE hash = ?`, hash);
  if (c) return { version: c.version, base64: c.pdf, bytes: Math.floor((c.pdf.length * 3) / 4) - (c.pdf.endsWith('==') ? 2 : c.pdf.endsWith('=') ? 1 : 0), sha256: c.sha256, withdrawal: parse<Block[]>(c.withdrawal) || [] };
  const [t] = await rows<{ html: string; version: string }>(db, `SELECT html, version FROM ${TERMS_TABLE} WHERE hash = ?`, hash);
  if (!t) return null;
  const text = termsPdf(t.html, t.version), base64 = btoa(text), withdrawal = withdrawalBlocks(t.html), sum = await sha256(binary(text));
  await run(db, `INSERT OR IGNORE INTO ${TM} (hash, version, pdf, sha256, withdrawal, made_at) VALUES (?, ?, ?, ?, ?, ?)`, hash, t.version, base64, sum, JSON.stringify(withdrawal), new Date().toISOString());
  // a text made twice at once (two runs): the first one kept is the one every e-mail carries
  return (await termsOf(db, hash)) || { version: t.version, base64, bytes: text.length, sha256: sum, withdrawal };
}

// ---------- the e-mail itself ----------
export type MailFacts = { kind: MailKind; lang: Lang; number: string; at: string; name: string; lines: BillLine[]; subtotalMinor: number; shippingMinor: number; free: boolean; vatBp: number; vatMinor: number; totalMinor: number;
  service: string; relay: string | null; address: { line1: string; line2?: string | null; postcode: string; city: string; country: string }; means: string | null; terms: { version: string; withdrawal: Block[] } | null; files: string[] };
/** The formatters of one language, made once (making one is most of the cost of using it): money as core/money.ts money()
 * writes it, lengths as metres() does, the date, the country's name. */
const FMT = new Map<string, { eur: Intl.NumberFormat; m: Intl.NumberFormat; date: Intl.DateTimeFormat; pct: Intl.NumberFormat; region: Intl.DisplayNames | null }>();
const fmtOf = (intl: string) => {
  let f = FMT.get(intl);
  if (!f) {
    let region: Intl.DisplayNames | null = null;
    try { region = new Intl.DisplayNames([intl], { type: 'region' }); } catch { /* the code itself */ }
    f = { eur: new Intl.NumberFormat(intl, { style: 'currency', currency: 'EUR' }), m: meterFormat(intl), date: new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }),
      pct: new Intl.NumberFormat(intl, { style: 'percent', maximumFractionDigits: 2 }), region };
    FMT.set(intl, f);
  }
  return f;
};
const region = (code: string, intl: string) => { try { return fmtOf(intl).region?.of(code) || code; } catch { return code; } };
const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** The version of the terms of sale as the buyer reads it. The French terms name it by its date (« 19 décembre 2026 (v3) »,
 * CGV_VERSION); another language gets that date as it writes dates, the number kept (« 19 December 2026 (v3) »). French,
 * and words that are not such a date, stay as written. `dir`: the label's own direction, so the e-mail keeps it whole
 * inside its sentence (an Arabic sentence reordered the French label: review of 20 December 2026). */
export function termsVersion(version: string, l: Lang): { text: string; dir: 'ltr' | 'rtl' } {
  const m = /^(\d{1,2})(?:er)? (\p{L}+) (\d{4})( \(v\d+\))?$/u.exec(version.trim()), month = m ? MONTHS_FR.indexOf(m[2].toLowerCase()) : -1;
  if (l === 'fr' || !m || month < 0 || !LANGS[l]) return { text: version, dir: 'ltr' };
  const date = fmtOf(LANGS[l].intl).date.format(new Date(Date.UTC(Number(m[3]), month, Number(m[1]), 12)));
  return { text: `${date}${m[4] || ''}`, dir: LANGS[l].dir };
}
const P = 'margin:0 0 14px', SMALL = 'margin:0 0 10px;font-size:14px;color:#6F4E4A', HEAD = 'margin:24px 0 8px;font:700 17px/1.3 Georgia,serif;color:#692B2A', RULE = 'border-bottom:1px solid #E9D3CB';
/** The means of payment as the buyer reads it: an order paid on Stripe's page by what Stripe said (« Paiement en ligne »
 * when it did not say), an order settled outside the site by what the owner named (« Réglé directement avec nous »). */
const meansText = (w: Words, kind: MailKind, means: string | null) => {
  const known = (w.means as Record<string, string>)[means || ''];
  return kind === 'confirmation' ? (known && means !== 'outside' && means !== 'other' ? known : w.means.online) : known && means !== 'online' && means !== 'outside' ? known : w.means.outside;
};
/** Subject, plain text and HTML (tables and inline styles, for Gmail, Outlook and Apple Mail) of one order e-mail. Every
 * figure comes from the order (`f`); every text from ORDER_WORDS, the site's dictionaries or the accepted terms. */
export function orderMail(f: MailFacts): { subject: string; text: string; html: string } {
  const l: Lang = ORDER_WORDS[f.lang] ? f.lang : 'fr', w = ORDER_WORDS[l], d = DICT[l], intl = LANGS[l].intl, rtl = LANGS[l].dir === 'rtl', start = rtl ? 'right' : 'left', end = rtl ? 'left' : 'right';
  const T = (s: string, v: Record<string, string> = {}) => typo(l, fill(s, v)), sep = l === 'fr' ? ' : ' : ': ';
  const fm = fmtOf(intl), eur = (minor: number) => fm.eur.format(minor / 100);
  const date = fm.date.format(new Date(f.at));
  const request = f.kind === 'request', number = f.number;
  const subject = `${BRAND.name} · ${T(request ? w.requestSubject : f.kind === 'invoice' ? w.invoiceSubject : w.confirmSubject, { number })}`;
  // with no name: « Bonjour, », « Hola: », never « Hola, : »
  const hello = f.name ? T(w.hello, { name: f.name }) : T(w.hello, { name: '' }).replace(/\s*,\s*([:،])/, '$1').replace(/\s+([,،:])/, '$1');
  const intro = request ? [T(d['done.title'] || DICT.fr['done.title'], { n: number }), T(d['done.text'] || DICT.fr['done.text'])] : [T(f.kind === 'invoice' ? w.invoiceIntro : w.confirmIntro, { number })];
  const head = T(request ? w.requestHead : w.orderHead, { number, date });
  const qty = (x: BillLine) => (x.unit === 'piece' ? `${x.qty} ${x.qty > 1 ? w.pieces : w.piece}` : fm.m.format(x.qty / 100));
  const unit = (x: BillLine) => (x.unit === 'piece' ? eur(x.unitPriceMinor) : `${eur(x.unitPriceMinor)} / ${meterSign(intl)}`);
  const service = d[`co.ship.${f.service}`] || DICT.fr[`co.ship.${f.service}`] || f.service;
  const shipping = f.free || !f.shippingMinor ? w.free : eur(f.shippingMinor);
  const rate = fm.pct.format(f.vatBp / 10000);
  // an export (delivery outside the EU, at 0 %) names the article that exempts it
  const exported = f.vatBp === 0 && isExport(f.address.country);
  const vat = exported ? T(w.vatExport, { amount: eur(f.vatMinor) }) : T(w.vat, { rate, amount: eur(f.vatMinor) }), totalLabel = request ? w.requestTotal : w.paidTotal;
  // and, as at checkout (Code de la consommation L221-5), the duties and taxes the buyer may pay on delivery
  const duties = exported ? T(d['co.duties'] || DICT.fr['co.duties']) : '';
  const addr = [f.name, f.address.line1, f.address.line2 || '', `${f.address.postcode} ${f.address.city}`.trim(), region(f.address.country, intl)].filter(Boolean);
  const means = request ? '' : meansText(w, f.kind, f.means), paidOn = request ? '' : T(w.paidOn, { date });
  const help = T(w.help, { email: MAIL_FROM }), why = T(request ? w.whyRequest : w.why, { number });
  const footer = `${BRAND.tradeName} · ${BRAND.siteUrl.replace(/^https?:\/\//, '')} · ${MAIL_FROM}`;
  const terms = f.terms, files = f.files.length ? T(w.files, { files: f.files.join(', ') }) : '';
  // the terms' version in the buyer's language, kept whole in its sentence: FSI…PDI in a right-to-left text, its own
  // direction in the HTML
  const version = terms ? termsVersion(terms.version, l) : null, VMARK = '\u0001version\u0001';
  const termsLine = version ? T(w.termsLine, { version: rtl ? `⁨${version.text}⁩` : version.text }) : '';
  const termsLineHtml = version ? esc(T(w.termsLine, { version: VMARK })).replace(VMARK, `<span dir="${version.dir}">${esc(version.text)}</span>`) : '';
  // ----- the text part (the terms' words exactly as written: headings are underlined, never re-cased) -----
  const legalText = (bs: Block[]) => bs.map(b => (b.form ? `    ${b.text}` : b.tag === 'p' ? b.text : `${b.text}\n${'-'.repeat(Math.min([...b.text].length, 60))}`)).join('\n\n');
  const text = [
    hello, '', ...intro.flatMap(x => [x, '']),
    head, ...f.lines.map(x => `- ${x.name}${x.detail ? ` (${x.detail})` : ''}${sep}${qty(x)} × ${unit(x)} = ${eur(x.totalMinor)}`),
    `${w.subtotal}${sep}${eur(f.subtotalMinor)}`, `${w.delivery} (${service})${sep}${shipping}`, `${totalLabel}${sep}${eur(f.totalMinor)}`, `(${vat})`, ...(duties ? [duties] : []), '',
    w.deliveryHead, `${w.method}${sep}${service}`, ...(f.relay ? [`${w.relay}${sep}${f.relay}`] : []), `${f.relay ? w.yourAddress : w.address}${sep}`, ...addr.map(a => `  ${a}`), '',
    ...(request ? [] : [w.payHead, `${w.paidWith}${sep}${means}`, paidOn, '']),
    ...(terms ? [w.termsHead, termsLine, ...(w.termsFrench ? [w.termsFrench] : []), ...(files ? [files] : []), '', w.withdrawalHead, w.withdrawalIntro, '', legalText(terms.withdrawal), ''] : []),
    '--', help, w.sign, footer, why,
  ].join('\n');
  // ----- the HTML part -----
  const ltr = (s: string) => `<span dir="ltr">${esc(s)}</span>`;
  const td = (s: string, o: { align?: string; bold?: boolean; muted?: boolean; colspan?: number; line?: boolean } = {}) =>
    `<td${o.colspan ? ` colspan="${o.colspan}"` : ''} align="${o.align || start}" style="padding:7px 4px;vertical-align:top;${o.line === false ? '' : `${RULE};`}${o.bold ? 'font-weight:700;' : ''}${o.muted ? 'color:#6F4E4A;' : ''}">${s}</td>`;
  const th = (s: string, align = start) => `<th align="${align}" style="padding:6px 4px;border-bottom:2px solid #692B2A;color:#692B2A;font-size:13px">${esc(s)}</th>`;
  const table = (inner: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;font-size:14px;line-height:1.4">${inner}</table>`;
  const linesHtml = table(`<tr>${th(w.item)}${th(w.qty, end)}${th(w.unit, end)}${th(w.total, end)}</tr>
${f.lines.map(x => `<tr>${td(`<strong>${esc(x.name)}</strong>${x.detail ? `<br><span style="color:#6F4E4A">${esc(x.detail)}</span>` : ''}`)}${td(ltr(qty(x)), { align: end })}${td(ltr(unit(x)), { align: end })}${td(ltr(eur(x.totalMinor)), { align: end })}</tr>`).join('\n')}
<tr>${td(esc(w.subtotal), { colspan: 3, align: end })}${td(ltr(eur(f.subtotalMinor)), { align: end })}</tr>
<tr>${td(`${esc(w.delivery)} (${esc(service)})`, { colspan: 3, align: end })}${td(f.free || !f.shippingMinor ? esc(shipping) : ltr(shipping), { align: end })}</tr>
<tr>${td(esc(totalLabel), { colspan: 3, align: end, bold: true, line: false })}${td(ltr(eur(f.totalMinor)), { align: end, bold: true, line: false })}</tr>
<tr>${td(esc(vat), { colspan: 4, align: end, muted: true, line: false })}</tr>${duties ? `<tr>${td(esc(duties), { colspan: 4, align: end, muted: true, line: false })}</tr>` : ''}`);
  const legalHtml = (bs: Block[]) => {
    const out: string[] = [];
    for (let i = 0; i < bs.length; i++) {
      if (bs[i].form) {
        const group: Block[] = [];
        while (i < bs.length && bs[i].form) group.push(bs[i++]);
        i--;
        out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px"><tr><td style="border:1px solid #E2CFC8;background:#FFFAF8;padding:12px 14px;font-size:14px;line-height:1.5">${group.map(g => `<p style="margin:0 0 8px">${esc(g.text)}</p>`).join('')}</td></tr></table>`);
      } else if (bs[i].tag === 'p') out.push(`<p style="margin:0 0 10px;font-size:14px;line-height:1.5">${esc(bs[i].text)}</p>`);
      else out.push(`<p style="margin:14px 0 8px;font-weight:700;color:#692B2A">${esc(bs[i].text)}</p>`);
    }
    return `<div lang="fr" dir="ltr" style="text-align:left">${out.join('\n')}</div>`;
  };
  const inner = `<p style="${P}">${esc(hello)}</p>
${intro.map(x => `<p style="${P}">${esc(x)}</p>`).join('\n')}
<p style="${HEAD}">${esc(head)}</p>
${linesHtml}
<p style="${HEAD}">${esc(w.deliveryHead)}</p>
<p style="${P}">${esc(w.method)}${esc(sep)}<strong>${esc(service)}</strong>${f.relay ? `<br>${esc(w.relay)}${esc(sep)}${esc(f.relay)}` : ''}</p>
<p style="${P}">${esc(f.relay ? w.yourAddress : w.address)}${esc(sep)}<br>${addr.map(esc).join('<br>')}</p>
${request ? '' : `<p style="${HEAD}">${esc(w.payHead)}</p><p style="${P}">${esc(w.paidWith)}${esc(sep)}<strong>${esc(means)}</strong><br>${esc(paidOn)}</p>`}
${terms ? `<p style="${HEAD}">${esc(w.termsHead)}</p><p style="${P}">${termsLineHtml}</p>${w.termsFrench ? `<p style="${SMALL}">${esc(w.termsFrench)}</p>` : ''}${files ? `<p style="${SMALL}">${esc(files)}</p>` : ''}
<p style="${HEAD}">${esc(w.withdrawalHead)}</p><p style="${P}">${esc(w.withdrawalIntro)}</p>
${legalHtml(terms.withdrawal)}` : ''}
<p style="margin:22px 0 14px;${RULE};font-size:1px;line-height:1px">&nbsp;</p>
<p style="${SMALL}">${esc(help)}</p><p style="${P}">${esc(w.sign)}</p>
<p style="${SMALL}">${esc(footer)}</p><p style="${SMALL}">${esc(why)}</p>`;
  const page = `<!doctype html><html lang="${l}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F9F1EE;color:#2E1716;font:16px/1.55 Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F9F1EE"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px"><tr><td dir="${rtl ? 'rtl' : 'ltr'}" align="${start}" style="text-align:${start};font:16px/1.55 Arial,Helvetica,sans-serif;color:#2E1716">
<p style="margin:0 0 18px;font:700 20px/1.2 Georgia,serif;color:#692B2A">Avenue Tissu</p>
${inner}
</td></tr></table>
</td></tr></table></body></html>`;
  return { subject, text, html: page };
}

// ---------- the facts of an order, as recorded ----------
type File = { name: string; type: string; base64: string; bytes: number; src: 'bill' | 'terms'; sha256: string };
/** The means the owner named when settling an order request outside the site, read back from the payment's note
 * (worker/stripe.ts adminAct writes « Paiement réglé avec le client hors du site (virement) »); '' when not said. */
const meansOfNote = (note: string | null) => PAYMENTS.find(p => p && String(note || '').includes(`(${meansFr(p)})`)) || '';
/** The terms of sale the order was placed under: the text the payment kept, or, for the version on the site now, the
 * text its legal page shows (kept now, as worker/stripe.ts termsShown does at checkout); null when neither can be had. */
async function termsHashFor(env: MailEnv, db: D1, p: PayRow, at: string): Promise<string | null> {
  if (p.cgv_hash && (await rows(db, `SELECT 1 AS ok FROM ${TERMS_TABLE} WHERE hash = ? UNION ALL SELECT 1 FROM ${TM} WHERE hash = ?`, p.cgv_hash, p.cgv_hash)).length) return p.cgv_hash;
  if (p.cgv !== CGV_VERSION) return null;
  const shop = await shopSettings(env).catch(() => null);
  return termsShown(env as StripeEnv, db, shop?.maxMetres, at);
}
/** The automatic e-mail of an order (made once: the unique index on order and kind), or null: no such order, a Stripe
 * test order or a demonstration order, an order neither paid nor an open request, or `kind` not this order's. */
async function prepareAuto(env: MailEnv, db: D1, orderId: string, kind: MailKind | null, means: string | null, at: string): Promise<MailRow | null> {
  const [p] = await rows<PayRow>(db, 'SELECT * FROM payments WHERE id = ?', orderId);
  if (!p || !Number(p.livemode)) return null;
  let k: MailKind, number = p.number, name = '', email = '', due = p.created_at, m: string | null = null, terms: string | null = null, why: string | null = null;
  if (p.status === 'request') {
    const b = parse(p.basket) || {};
    k = 'request'; name = str(b.name, 80); email = str(b.email, 120);
  } else if (p.status === 'paid') {
    // paid on Stripe's page (a checkout session), or a request the owner settled outside the site
    k = p.session_id ? 'confirmation' : 'invoice';
    if (kind && kind !== k) return null;
    const [s] = await rows<ShipRow>(db, 'SELECT number, name, email, erased_at, demo FROM shipments WHERE id = ?', orderId);
    if (s && Number(s.demo)) return null;
    number = s?.number || p.number; due = p.paid_at || p.created_at;
    if (s && !s.erased_at) { name = str(s.name, 80); email = str(s.email, 120); }
    if (!s) why = 'the order has no parcel (paid without a basket kept): write to the buyer by hand';
    m = k === 'invoice' ? (means ?? meansOfNote(p.note)) : p.method || 'online';
    terms = await termsHashFor(env, db, p, at).catch(e => { console.error('order e-mail terms not read', (e as Error)?.name); return null; });
  } else return null;
  if (kind && kind !== k) return null;
  const ok = !why && SAFE_ADDRESS.test(email);
  await run(db, `INSERT OR IGNORE INTO ${M} (id, order_id, kind, auto, sent_by, number, name, email, lang, means, terms_hash, state, error, created_at, updated_at, due_from) VALUES (?, ?, ?, 1, 'auto', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(), orderId, k, number, name || null, email || null, langOf(p.lang), m, terms, ok ? 'waiting' : 'not-sent', ok ? null : why || NO_ADDRESS, at, at, due);
  return (await rows<MailRow>(db, `SELECT * FROM ${M} WHERE order_id = ? AND kind = ? AND auto = 1`, orderId, k))[0] || null;
}

type Built = { subject: string; text: string; html: string; files: File[] };
/** The e-mail of a row, from the order as it is recorded: the payment (a request's basket and price), the parcel and its
 * bill, the kept terms. An error says why it cannot be written (it is not tried again by itself). */
async function buildMail(db: D1, m: MailRow): Promise<Built | { error: string }> {
  const [p] = await rows<PayRow>(db, 'SELECT * FROM payments WHERE id = ?', m.order_id);
  if (!p) return { error: 'the order is no longer among the payments' };
  const lang = langOf(m.lang);
  if (m.kind === 'request') {
    const b = parse<Record<string, unknown>>(p.basket), sp = parse<{ bill?: Bill }>(p.price), o = parse<Record<string, unknown>>(p.wo) || {};
    if (!b || !sp?.bill) return { error: 'the request no longer holds its details' };
    const bill = sp.bill, method = str(o.method, 40);
    const f: MailFacts = { kind: 'request', lang, number: m.number, at: p.created_at, name: str(b.name, 80), lines: bill.lines || [], subtotalMinor: bill.subtotalMinor, shippingMinor: bill.shippingMinor, free: !!bill.free,
      vatBp: bill.vatBp, vatMinor: bill.vatMinor, totalMinor: bill.totalMinor, service: method, relay: method === 'relay' ? str(b.relay, 160) || null : null,
      address: { line1: str(b.address, 120), line2: str(b.address2, 120) || null, postcode: str(b.postcode, 12), city: str(b.city, 60), country: str(o.country, 2) || 'FR' }, means: null, terms: null, files: [] };
    return { ...orderMail(f), files: [] };
  }
  const [s] = await rows<ShipRow>(db, 'SELECT * FROM shipments WHERE id = ?', m.order_id);
  if (!s) return { error: 'the order has no parcel' };
  if (s.erased_at || !s.line1 || !s.name) return { error: 'the address was erased' };
  const b = parse<Bill>(s.bill);
  if (!b) return { error: 'the parcel holds no bill' };
  // never a total paid the payment does not show (Stripe charged another amount: the order says « vérifier avant d'expédier »)
  if (p.paid_minor !== null && p.paid_minor !== undefined && Number(p.paid_minor) !== b.totalMinor) return { error: 'the amount paid differs from the bill: check the order, then send it by hand' };
  if (!m.terms_hash) return { error: `the exact text of the terms of sale accepted (${p.cgv || 'version unknown'}) is not kept here: write to the buyer by hand` };
  const t = await termsOf(db, m.terms_hash);
  if (!t) return { error: 'the text of the terms of sale accepted is no longer kept' };
  if (!t.withdrawal.length) return { error: 'the terms of sale kept have no withdrawal section' };
  const bill = await parcelBillPdf(db, m.order_id);
  if ('error' in bill) return { error: `the invoice could not be made: ${bill.error}` };
  const files: File[] = [{ name: bill.file, type: 'application/pdf', base64: btoa(bill.pdf), bytes: bill.pdf.length, src: 'bill', sha256: await sha256(binary(bill.pdf)) },
    { name: termsFile(t.version), type: 'application/pdf', base64: t.base64, bytes: t.bytes, src: 'terms', sha256: t.sha256 }];
  const f: MailFacts = { kind: m.kind, lang, number: m.number, at: p.paid_at || s.created_at, name: str(s.name, 80), lines: b.lines || [], subtotalMinor: b.subtotalMinor, shippingMinor: b.shippingMinor, free: !!b.free,
    vatBp: b.vatBp, vatMinor: b.vatMinor, totalMinor: b.totalMinor, service: s.service, relay: s.relay || null,
    address: { line1: s.line1, line2: s.line2, postcode: s.postcode, city: s.city, country: s.country }, means: m.means, terms: { version: t.version, withdrawal: t.withdrawal }, files: files.map(x => x.name) };
  return { ...orderMail(f), files };
}

// ---------- sending ----------
type Outcome = 'ok' | 'unconfirmed' | 'mailer' | 'failed' | 'retry' | 'skip';
/** One e-mail for a row this caller has claimed (state 'sending', stamped `m.updated_at`). */
async function deliver(env: MailEnv, db: D1, m: MailRow, stamp: () => string): Promise<Outcome> {
  // every write below, the mark before the final dot included, touches the row only while it is still this very claim
  const mine = 'id = ? AND state = ? AND updated_at = ?', me = [m.id, 'sending', m.updated_at];
  const set = (q: string, ...v: unknown[]) => run(db, `UPDATE ${M} SET ${q}, updated_at = ? WHERE ${mine}`, ...v, stamp(), ...me);
  const email = String(m.email || '').trim();
  if (!SAFE_ADDRESS.test(email)) { await set("state = 'not-sent', error = ?", NO_ADDRESS); return 'skip'; }
  let built: Built | { error: string };
  try { built = await buildMail(db, m); } catch (e) { built = { error: `the e-mail could not be written (${(e as Error)?.name || 'error'})` }; }
  if ('error' in built) { await set("state = 'failed', error = ?", built.error); return 'failed'; }
  const files = JSON.stringify(built.files.map(x => ({ name: x.name, type: x.type, bytes: x.bytes, sha256: x.sha256, src: x.src })));
  let data: string;
  try {
    data = mimeMessage({ from: MAIL_FROM, fromName: BRAND.name, to: email, replyTo: MAIL_FROM, subject: built.subject, text: built.text, html: built.html, lang: langOf(m.lang), id: newMessageId(MAIL_FROM.split('@')[1]),
      date: new Date(stamp()), attachments: built.files.map(({ name, type, base64 }) => ({ name, type, base64 })) });
  } catch (e) {
    await set("state = 'failed', error = ?, subject = ?", (e as Error)?.message === 'unsafe address' ? 'This address cannot be used in an e-mail.' : 'The e-mail could not be put together (a header or an attachment was refused).', built.subject);
    return 'failed';
  }
  // just before the last line goes out: the row is marked with what it carries (a send cut off from here on is never
  // repeated), and only while it is still this caller's claim
  let fenced = false;
  const beforeDot = async () => {
    if (!changes(await run(db, `UPDATE ${M} SET dot_at = ?, subject = ?, body = ?, files = ? WHERE ${mine}`, stamp(), built.subject, built.text, files, ...me))) { fenced = true; throw new Error('the e-mail is no longer this caller\'s to send'); }
  };
  const r = await sendMail(env, email, data, { beforeDot });
  const t = stamp();
  if (r.ok) { await set("state = 'sent', sent_at = ?, error = NULL", t); return 'ok'; }
  if (fenced) return 'skip'; // nothing went out
  if (r.unconfirmed) { await set("state = 'sent', sent_at = ?, error = ?", t, UNCONFIRMED); return 'unconfirmed'; }
  // refused for good: only a refusal of the address itself (« 550 5.1.1 » no such mailbox)
  if (r.permanent && !r.mailer) { await set("state = 'failed', error = ?, subject = ?", r.error, built.subject); return 'failed'; }
  // anything else may pass later: tried again after a growing gap once the message had begun (a sign-in or connection
  // failure is the shop's own: with the next run, not counted), at most MAX_TRIES times
  const tries = m.tries + (r.begun ? 1 : 0);
  if (tries >= MAX_TRIES) { await set("state = 'failed', error = ?, tries = ?, subject = ?", r.error, tries, built.subject); return 'failed'; }
  await set("state = 'waiting', error = ?, tries = ?, retry_at = ?, subject = ?", r.error, tries, r.begun ? retryAt(Date.parse(t), tries) : null, built.subject);
  return r.mailer ? 'mailer' : 'retry';
}
/** Takes a waiting row for this caller; never an automatic one whose payment was refunded or disputed meanwhile (the next
 * run says why). */
const claim = async (db: D1, id: string, t: string, now: string) => (await rows<MailRow>(db, `UPDATE ${M} SET state = 'sending', dot_at = NULL, updated_at = ? WHERE id = ? AND state = 'waiting' AND (retry_at IS NULL OR retry_at <= ?) AND (sent_by <> 'auto' OR NOT ${MONEY_BACK}) RETURNING *`, t, id, now))[0];
/** Sends a waiting row now when the mail secret is set; otherwise it waits (held) for the 30-minute run. */
async function sendSoon(env: MailEnv, db: D1, m: MailRow): Promise<Outcome | 'held'> {
  const stamp = () => new Date().toISOString();
  if (m.state !== 'waiting') return 'skip';
  if (m.sent_by === 'auto' && changes(await stopRefunded(db, stamp(), m.id))) return 'skip';
  if (!mailerReady(env)) { await run(db, `UPDATE ${M} SET held_at = ? WHERE id = ? AND state = 'waiting'`, stamp(), m.id); return 'held'; }
  const c = await claim(db, m.id, stamp(), stamp());
  return c ? deliver(env, db, c, stamp) : 'skip';
}

/** After the call that made a real order (worker/stripe.ts finalize, the one that won): its confirmation, or, for an
 * order request settled outside the site, its invoice e-mail with `means`. Never throws; waits a moment first so the
 * payment's own answer goes out first. */
export async function orderMailAfterPay(env: MailEnv, orderId: string, o: { means?: string } = {}): Promise<void> {
  try {
    const db = env.DB;
    if (!db) return;
    if (afterMs) await new Promise(r => setTimeout(r, afterMs));
    await schemas(db);
    const m = await prepareAuto(env, db, orderId, null, o.means ?? null, new Date().toISOString());
    if (!m || m.kind === 'request') return;
    // the terms' PDF takes most of a call's CPU (Workers free plan: 10 ms): it is made by the 30-minute run, never here;
    // until it is, the e-mail waits for that run
    if (mailerReady(env) && !(await termsReady(db, m.terms_hash))) { await run(db, `UPDATE ${M} SET held_at = ? WHERE id = ? AND state = 'waiting'`, new Date().toISOString(), m.id); return; }
    await sendSoon(env, db, m);
  } catch (e) { console.error('order e-mail failed', (e as Error)?.name); }
}
/** After an order request is received (card payment closed): its acknowledgement. Never throws. */
export async function orderMailAfterRequest(env: MailEnv, orderId: string): Promise<void> {
  try {
    const db = env.DB;
    if (!db) return;
    if (afterMs) await new Promise(r => setTimeout(r, afterMs));
    await schemas(db);
    const m = await prepareAuto(env, db, orderId, 'request', null, new Date().toISOString());
    if (m) await sendSoon(env, db, m);
  } catch (e) { console.error('order request e-mail failed', (e as Error)?.name); }
}
/** The owner called an order request off: what the e-mails' list keeps of it goes now (its contact details are erased,
 * as the Payments page says), and an acknowledgement still waiting will not go. Never throws. */
export async function eraseRequestMail(env: MailEnv, orderId: string): Promise<void> {
  try {
    const db = env.DB;
    if (!db) return;
    await orderMailSchema(db);
    await run(db, `UPDATE ${M} SET name = NULL, email = NULL, body = NULL, erased_at = ?, error = CASE WHEN state = 'waiting' THEN ? ELSE error END, state = CASE WHEN state = 'waiting' THEN 'not-sent' ELSE state END WHERE order_id = ? AND kind = 'request' AND erased_at IS NULL AND state <> 'sending'`,
      new Date().toISOString(), CLOSED, orderId);
  } catch (e) { console.error('order request e-mail not erased', (e as Error)?.name); }
}

export type OrderMailRun = { mailer: boolean; made: number; sent: number; unconfirmed: number; failed: number; waiting: number; late: number; refunded: number; error: string | null };
/** The 30-minute run (SHIP_CRON): takes back interrupted sends, erases and deletes what is kept too long, makes the
 * missing e-mails of real orders paid (or requested) lately, closes those too late, and sends at most `limit` waiting
 * ones. Sends nothing while the mail secret is missing. Returns counts only. */
export async function processOrderMails(env: MailEnv, at: Date = new Date(), o: { limit?: number } = {}): Promise<OrderMailRun> {
  const out: OrderMailRun = { mailer: mailerReady(env), made: 0, sent: 0, unconfirmed: 0, failed: 0, waiting: 0, late: 0, refunded: 0, error: null };
  const db = env.DB;
  if (!db) return out;
  await schemas(db);
  const limit = Math.max(1, Math.min(Math.floor(o.limit ?? PER_RUN), 20)), now = at.getTime();
  const stamp = () => new Date(Math.max(Date.now(), now)).toISOString();
  // a send cut off half-way: before its last line it waits again (a try); once that line may have gone, it counts as sent
  const stale = iso(now - CLAIM_MS);
  await run(db, `UPDATE ${M} SET state = 'waiting', tries = tries + 1, error = 'Interrupted while sending.', updated_at = ? WHERE state = 'sending' AND dot_at IS NULL AND updated_at < ?`, stamp(), stale);
  await run(db, `UPDATE ${M} SET state = 'sent', sent_at = COALESCE(sent_at, dot_at), error = ?, updated_at = ? WHERE state = 'sending' AND dot_at IS NOT NULL AND updated_at < ?`, UNCONFIRMED, stamp(), stale);
  // the list keeps an address, a name and the text sent no longer than the parcel does; a request's only while it is open
  // (30 days at most)
  await run(db, `UPDATE ${M} SET name = NULL, email = NULL, body = NULL, erased_at = ? WHERE erased_at IS NULL AND state <> 'sending' AND (created_at < ?
    OR EXISTS (SELECT 1 FROM shipments s WHERE s.id = ${M}.order_id AND s.erased_at IS NOT NULL)
    OR (kind = 'request' AND (created_at < ? OR NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = ${M}.order_id AND p.status IN ('request', 'paid')))))`,
    stamp(), iso(now - ERASE_DAYS * DAY), iso(now - REQUEST_ERASE_DAYS * DAY));
  await run(db, `DELETE FROM ${M} WHERE created_at < ?`, iso(now - KEEP_DAYS * DAY));
  await run(db, `DELETE FROM ${TM} WHERE made_at < ? AND NOT EXISTS (SELECT 1 FROM ${M} WHERE ${M}.terms_hash = ${TM}.hash)`, iso(now - KEEP_DAYS * DAY));
  // every real order paid (or requested) lately that has no e-mail yet: paid before this code was deployed, or its e-mail
  // lost on the way (the Worker stopped before it was made)
  const since = iso(now - WINDOW_DAYS * DAY), asked = iso(now - REQUEST_ACK_DAYS * DAY);
  const missing = await rows<{ id: string }>(db, `SELECT p.id FROM payments p WHERE p.livemode = 1 AND ((p.status = 'paid' AND COALESCE(p.paid_at, p.created_at) > ?) OR (p.status = 'request' AND p.created_at > ?))
    AND NOT EXISTS (SELECT 1 FROM ${M} m WHERE m.order_id = p.id AND m.auto = 1 AND m.kind = CASE WHEN p.status = 'request' THEN 'request' WHEN p.session_id IS NULL THEN 'invoice' ELSE 'confirmation' END)
    AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.id = p.id AND s.demo = 1) ORDER BY p.created_at LIMIT 50`, since, asked);
  for (const { id } of missing) if (await prepareAuto(env, db, id, null, null, stamp()).catch(e => { console.error('order e-mail not made', (e as Error)?.name); return null; })) out.made++;
  // money given back or disputed in Stripe since the order: its « paid, confirmed » never goes by itself (the owner decides)
  out.refunded = changes(await stopRefunded(db, stamp()));
  const list =await rows<MailRow & { pstatus: string | null }>(db, `SELECT m.*, p.status AS pstatus FROM ${M} m LEFT JOIN payments p ON p.id = m.order_id WHERE m.state = 'waiting' ORDER BY m.created_at LIMIT 200`);
  let sent = 0, down = false, made = false;
  // the PDF of the terms on the site now is made ahead, so the payment's own call never makes it; a run that makes a PDF
  // of the terms sends nothing more (the CPU of one run: Workers free plan, 10 ms), the next run sends
  if (out.mailer) {
    const shop = await shopSettings(env).catch(() => null);
    const current = await termsShown(env as StripeEnv, db, shop?.maxMetres, iso(now));
    if (current && !(await termsReady(db, current))) made = !!(await termsOf(db, current).catch(e => { console.error('terms PDF not made', (e as Error)?.name); return null; }));
  }
  for (const r of list) {
    const request = r.kind === 'request', late = r.sent_by === 'auto' && msOf(r.due_from) < now - (request ? REQUEST_ACK_DAYS : WINDOW_DAYS) * DAY, closed = request && r.pstatus !== 'request';
    if (late || closed) { out.late += changes(await run(db, `UPDATE ${M} SET state = 'not-sent', error = ?, updated_at = ? WHERE id = ? AND state = 'waiting'`, closed ? CLOSED : request ? LATE_REQUEST : LATE, stamp(), r.id)); continue; }
    if (r.tries >= MAX_TRIES) { out.failed += changes(await run(db, `UPDATE ${M} SET state = 'failed', updated_at = ? WHERE id = ? AND state = 'waiting'`, stamp(), r.id)); continue; }
    if (!out.mailer || down || made || sent >= limit || msOf(r.retry_at) > now) continue;
    if (!(await termsReady(db, r.terms_hash))) { made = !!(await termsOf(db, r.terms_hash!).catch(e => { console.error('terms PDF not made', (e as Error)?.name); return null; })); if (made) continue; }
    const c = await claim(db, r.id, stamp(), iso(now));
    if (!c) continue; // another run, the payment's own call or the owner took it
    sent++;
    const res = await deliver(env, db, c, stamp);
    if (res === 'ok') out.sent++; else if (res === 'unconfirmed') { out.sent++; out.unconfirmed++; } else if (res === 'failed') out.failed++;
    if (res === 'mailer') { down = true; out.error = (await rows<{ error: string | null }>(db, `SELECT error FROM ${M} WHERE id = ?`, c.id))[0]?.error || null; }
  }
  if (!out.mailer || down) await run(db, `UPDATE ${M} SET held_at = ? WHERE state = 'waiting'`, stamp());
  out.waiting = Number((await rows<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${M} WHERE state = 'waiting'`))[0]?.n || 0);
  return out;
}

// ---------- Send / Resend from the back office ----------
/** The owner's Send (the e-mail never went: this press sends it, no second e-mail is made) or Resend (it went: a new
 * copy, its own line in the list; never within a minute of the last one, so a double press sends one). */
async function ownerSend(env: MailEnv, db: D1, orderId: string, kind: MailKind): Promise<Response> {
  if (!mailerReady(env)) return json({ error: 'mailer', message: 'The mail password (ZOHO_SMTP_PASSWORD) is not set yet: the e-mail waits and goes by itself once it is.' }, 409);
  const at = new Date().toISOString(), stamp = () => new Date().toISOString();
  const auto = (await rows<MailRow>(db, `SELECT * FROM ${M} WHERE order_id = ? AND kind = ? AND auto = 1`, orderId, kind))[0] || await prepareAuto(env, db, orderId, kind, null, at);
  if (!auto) return json({ error: 'not found', message: 'This order has no such e-mail (a test order, or not paid).' }, 404);
  let m: MailRow | undefined;
  if (auto.state === 'waiting' || auto.state === 'failed' || auto.state === 'not-sent') {
    m = (await rows<MailRow>(db, `UPDATE ${M} SET state = 'sending', sent_by = 'owner', tries = 0, retry_at = NULL, error = NULL, dot_at = NULL, updated_at = ? WHERE id = ? AND state IN ('waiting', 'failed', 'not-sent') RETURNING *`, at, auto.id))[0];
  } else if (auto.state === 'sent') {
    const id = crypto.randomUUID();
    const made = await run(db, `INSERT INTO ${M} (id, order_id, kind, auto, sent_by, number, name, email, lang, means, terms_hash, state, created_at, updated_at, due_from)
      SELECT ?, order_id, kind, 0, 'owner', number, name, email, lang, means, terms_hash, 'sending', ?, ?, due_from FROM ${M} WHERE id = ? AND NOT EXISTS (SELECT 1 FROM ${M} WHERE order_id = ? AND kind = ? AND updated_at > ?)`,
      id, at, at, auto.id, orderId, kind, iso(Date.now() - 60e3));
    if (!changes(made)) return json({ error: 'just sent', message: 'This e-mail was sent less than a minute ago.' }, 429);
    m = (await rows<MailRow>(db, `SELECT * FROM ${M} WHERE id = ?`, id))[0];
  }
  if (!m) return json({ error: 'busy', message: 'This e-mail is being sent right now.' }, 409);
  const result = await deliver(env, db, m, stamp);
  const [after] = await rows<MailRow>(db, `SELECT * FROM ${M} WHERE id = ?`, m.id);
  return json({ ok: result === 'ok' || result === 'unconfirmed', result, mail: after ? logOfOrderMail(after, true) : null });
}

// ---------- what the back office shows ----------
export type LogState = 'waiting' | 'sending' | 'sent' | 'failed' | 'not-sent';
export type LogFile = { name: string; type: string; bytes: number };
export type LogRow = { id: string; kind: string; order_id: string; number: string; name: string | null; to: string | null; subject: string; files: LogFile[]; state: LogState; reason: string | null; unconfirmed: boolean;
  mailer?: boolean; created_at: string; updated_at: string; sent_at: string | null; retry_at?: string | null; reminded_at?: string | null; by: string; body?: string | null };
const filesOf = (s: string | null): (LogFile & { sha256?: string; src?: string })[] => (parse<(LogFile & { sha256?: string; src?: string })[]>(s) || []).filter(x => x && typeof x.name === 'string');
const stateOf = (r: Pick<MailRow, 'state' | 'error'>): { state: LogState; reason: string | null; unconfirmed: boolean } => ({
  state: r.state === 'sending' || r.state === 'sent' || r.state === 'failed' || r.state === 'waiting' ? r.state : 'not-sent', reason: r.error === UNCONFIRMED ? null : r.error, unconfirmed: r.error === UNCONFIRMED });
function logOfOrderMail(r: MailRow, withBody = false, mailer = true): LogRow {
  const l = langOf(r.lang), wd = ORDER_WORDS[l], s = stateOf(r);
  const subject = r.subject || `${BRAND.name} · ${typo(l, fill(r.kind === 'request' ? wd.requestSubject : r.kind === 'invoice' ? wd.invoiceSubject : wd.confirmSubject, { number: r.number }))}`;
  return { id: `om_${r.id}`, kind: r.kind, order_id: r.order_id, number: r.number, name: r.name, to: r.email, subject, files: filesOf(r.files).map(({ name, type, bytes }) => ({ name, type, bytes })),
    ...s, mailer: s.state === 'waiting' ? mailer : undefined, created_at: r.created_at, updated_at: r.updated_at, sent_at: r.sent_at, retry_at: r.retry_at, by: r.sent_by, ...(withBody ? { body: r.body } : {}) };
}
type NoticeLog = { id: string; number: string; state: string; error: string | null; created_at: string; updated_at: string; sent_at: string | null; retry_at: string | null; tracking: string | null; name: string | null; email: string | null; lang: string | null; parcel_tracking: string | null };
const noticeText = (r: NoticeLog) => { const tracking = r.tracking || r.parcel_tracking || null; return shipMail({ lang: langOf(r.lang), number: r.number, tracking, colissimo: !!tracking && isColissimo(tracking), shopEmail: MAIL_FROM }); };
function logOfNotice(r: NoticeLog, mailer: boolean): LogRow {
  const state: LogState = r.state === 'waiting' || r.state === 'sending' || r.state === 'sent' || r.state === 'failed' ? r.state : 'not-sent';
  const reason = r.state === 'no-email' ? NO_ADDRESS : r.state === 'expired' ? 'not sent: more than 7 days after the hand-over' : r.error === UNCONFIRMED ? null : r.error;
  return { id: `sn_${r.id}`, kind: 'shipped', order_id: r.id, number: r.number, name: r.name, to: r.email, subject: noticeText(r).subject, files: [], state, reason, unconfirmed: r.error === UNCONFIRMED, mailer: state === 'waiting' ? mailer : undefined,
    created_at: r.created_at, updated_at: r.updated_at, sent_at: r.sent_at, retry_at: r.retry_at, by: 'auto' };
}
type InviteLog = { id: string; order_id: string; number: string; state: string; error: string | null; created_at: string; updated_at: string; sent_at: string | null; reminded_at: string | null; mask: string | null; name: string | null; lang: string | null };
function logOfInvite(r: InviteLog, mailer: boolean): LogRow {
  const l = langOf(r.lang), sent = !!r.sent_at;
  const state: LogState = r.state === 'waiting' ? 'waiting' : r.state === 'sending' || r.state === 'reminding' ? 'sending' : r.state === 'failed' ? 'failed' : sent ? 'sent' : 'not-sent';
  const reason = r.state === 'refused' || r.state === 'optout' ? 'not sent: the buyer refused review invites' : r.state === 'no-email' ? NO_ADDRESS : r.state === 'expired' && !sent ? 'not sent: the invite ended before it could go' : r.error === UNCONFIRMED ? null : r.error;
  return { id: `ri_${r.id}`, kind: 'review', order_id: r.order_id, number: r.number, name: r.name, to: r.mask || null, subject: typo(l, fill(INVITE_WORDS[l].subject, { number: r.number })), files: [], state, reason, unconfirmed: r.error === UNCONFIRMED,
    mailer: state === 'waiting' ? mailer : undefined, created_at: r.created_at, updated_at: r.updated_at, sent_at: r.sent_at, reminded_at: r.reminded_at, by: 'auto' };
}
const likeOf = (q: string) => `%${q.toLowerCase().replace(/[\\%_]/g, c => `\\${c}`)}%`;
const NOTICE_SELECT = `SELECT n.id, n.number, n.state, n.error, n.created_at, n.updated_at, n.sent_at, n.retry_at, n.tracking, s.tracking AS parcel_tracking, s.lang, CASE WHEN s.erased_at IS NULL THEN s.name END AS name, CASE WHEN s.erased_at IS NULL THEN s.email END AS email FROM ship_notices n LEFT JOIN shipments s ON s.id = n.id`;
const INVITE_SELECT = `SELECT i.id, i.order_id, i.number, i.state, i.error, i.created_at, i.updated_at, i.sent_at, i.reminded_at, i.mask, i.lang, CASE WHEN s.erased_at IS NULL THEN s.name END AS name FROM review_order_invites i LEFT JOIN shipments s ON s.id = i.order_id`;
/** Every e-mail the shop sent or holds about an order (the order e-mails, the shipping e-mail, the review invite), newest
 * first; `q` finds an order number, a name or an address (the review invite's address is kept only masked). */
export async function mailLog(env: MailEnv, o: { q?: string; order?: string; limit?: number } = {}): Promise<{ mailer: boolean; mails: LogRow[] }> {
  const db = env.DB, mailer = mailerReady(env);
  if (!db) return { mailer, mails: [] };
  await schemas(db);
  await Promise.all([noticeSchema(db), inviteSchema(db)]);
  const q = str(o.q, 120), like = likeOf(q), order = str(o.order, 60), limit = Math.max(1, Math.min(Math.floor(o.limit ?? 200), 500));
  const om = await rows<MailRow>(db, `SELECT * FROM ${M} WHERE (? = '' OR order_id = ?) AND (? = '' OR lower(number) LIKE ? ESCAPE '\\' OR lower(COALESCE(name, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(email, '')) LIKE ? ESCAPE '\\') ORDER BY created_at DESC LIMIT ?`, order, order, q, like, like, like, limit);
  const sn = await rows<NoticeLog>(db, `${NOTICE_SELECT} WHERE (? = '' OR n.id = ?) AND (? = '' OR lower(n.number) LIKE ? ESCAPE '\\' OR (s.erased_at IS NULL AND (lower(COALESCE(s.name, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(s.email, '')) LIKE ? ESCAPE '\\'))) ORDER BY n.created_at DESC LIMIT ?`, order, order, q, like, like, like, limit);
  const ri = await rows<InviteLog>(db, `${INVITE_SELECT} WHERE (? = '' OR i.order_id = ?) AND (? = '' OR lower(i.number) LIKE ? ESCAPE '\\' OR lower(COALESCE(i.email, '')) LIKE ? ESCAPE '\\' OR (s.erased_at IS NULL AND (lower(COALESCE(s.name, '')) LIKE ? ESCAPE '\\' OR lower(COALESCE(s.email, '')) LIKE ? ESCAPE '\\'))) ORDER BY i.created_at DESC LIMIT ?`, order, order, q, like, like, like, like, limit);
  const mails = [...om.map(r => logOfOrderMail(r, false, mailer)), ...sn.map(r => logOfNotice(r, mailer)), ...ri.map(r => logOfInvite(r, mailer))]
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)).slice(0, limit);
  return { mailer, mails };
}
export type MailLine = { kind: MailKind; state: LogState; reason: string | null; unconfirmed: boolean; mailer: boolean; sentAt: string | null; copies: number; logId: string };
/** The payments with the line of their order e-mail (the latest one; `copies`: how many went). Never fails: if the
 * e-mails cannot be read, the list comes without them, so a fault here never blanks the Payments page. */
export async function withOrderMails<T extends { id: string }>(env: MailEnv, list: T[]): Promise<(T & { mail?: MailLine })[]> {
  try {
    const db = env.DB;
    if (!db || !list.length) return list;
    await orderMailSchema(db);
    const by = new Map<string, MailRow[]>(), ids = [...new Set(list.map(x => x.id))], mailer = mailerReady(env);
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      for (const r of await rows<MailRow>(db, `SELECT id, order_id, kind, state, error, sent_at, created_at FROM ${M} WHERE order_id IN (${marks(part.length)}) ORDER BY created_at`, ...part)) by.set(r.order_id, [...(by.get(r.order_id) || []), r]);
    }
    return list.map(x => {
      const rs = by.get(x.id);
      if (!rs?.length) return x;
      // the order's e-mail that matters now: its confirmation or invoice when there is one, else the request's
      const main = rs.filter(r => r.kind !== 'request'), pick = main.length ? main : rs, last = pick[pick.length - 1];
      return { ...x, mail: { kind: last.kind, ...stateOf(last), mailer, sentAt: last.sent_at, copies: pick.filter(r => r.state === 'sent').length, logId: `om_${last.id}` } };
    });
  } catch (e) { console.log('order e-mail lines not read', String((e as Error)?.message || e).slice(0, 120)); return list; }
}

/** /api/admin/mails…: the list (GET, ?order=; a search by POST {q}), one e-mail with its text, an attachment as sent, and
 * Send/Resend. The owner only (as Payments and the order archive). */
export async function mailsAdmin(req: Request, env: MailEnv, url: URL): Promise<Response> {
  if (!env.DB) return json({ error: 'no database' }, 503);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  const db = env.DB, path = url.pathname, m = req.method;
  await schemas(db);
  // the list: a search goes in the body (POST), so a buyer's name or e-mail never sits in an address or a log line
  if (path === '/api/admin/mails' && m === 'GET') return json(await mailLog(env, { order: url.searchParams.get('order') || '', limit: Number(url.searchParams.get('limit')) || 200 }));
  if (path === '/api/admin/mails' && m === 'POST') {
    const b = await req.json().catch(() => null) as { q?: unknown; order?: unknown; limit?: unknown } | null;
    if (!b || typeof b !== 'object') return json({ error: 'bad request' }, 400);
    return json(await mailLog(env, { q: str(b.q, 120), order: str(b.order, 60), limit: Number(b.limit) || 200 }));
  }
  if (path === '/api/admin/mails/send' && m === 'POST') {
    let b: { order?: unknown; kind?: unknown } = {};
    try { b = await req.json() as typeof b; } catch { return json({ error: 'bad request' }, 400); }
    const order = str(b.order, 60).toLowerCase(), kind = str(b.kind, 20) as MailKind;
    if (!/^[0-9a-f-]{36}$/.test(order) || !KINDS.includes(kind)) return json({ error: 'bad request' }, 400);
    return ownerSend(env, db, order, kind);
  }
  const one = /^\/api\/admin\/mails\/(om|sn|ri)_([\w-]{8,60})(?:\/files\/(\d))?$/.exec(path);
  if (one && m === 'GET') {
    const [, src, id, n] = one, mailer = mailerReady(env);
    if (src === 'om') {
      const [r] = await rows<MailRow>(db, `SELECT * FROM ${M} WHERE id = ?`, id);
      if (!r) return json({ error: 'not found' }, 404);
      if (n === undefined) return json({ mail: logOfOrderMail(r, true, mailer) });
      const f = filesOf(r.files)[Number(n)];
      if (!f) return json({ error: 'not found' }, 404);
      // the terms' PDF as kept (the very file sent); the bill made again from the parcel as it is kept now, and said to be
      // the same as sent only when its SHA-256 says so
      let pdf: Uint8Array | null = null;
      if (f.src === 'bill') { const b = await parcelBillPdf(db, r.order_id); pdf = 'error' in b ? null : binary(b.pdf); }
      else if (f.src === 'terms' && r.terms_hash) { const t = await termsOf(db, r.terms_hash); pdf = t ? binary(atob(t.base64)) : null; }
      if (!pdf) return json({ error: 'no longer kept' }, 404);
      const same = !!f.sha256 && (await sha256(pdf)) === f.sha256;
      return new Response(pdf, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${f.name.replace(/[^\w.-]/g, '')}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'x-same-as-sent': same ? 'yes' : 'no' } });
    }
    if (n !== undefined) return json({ error: 'not found' }, 404);
    if (src === 'sn') {
      await noticeSchema(db);
      const [r] = await rows<NoticeLog>(db, `${NOTICE_SELECT} WHERE n.id = ?`, id);
      if (!r) return json({ error: 'not found' }, 404);
      return json({ mail: { ...logOfNotice(r, mailer), body: noticeText(r).text } });
    }
    await inviteSchema(db);
    const [r] = await rows<InviteLog>(db, `${INVITE_SELECT} WHERE i.id = ?`, id);
    if (!r) return json({ error: 'not found' }, 404);
    // its text holds the buyer's own review links, which are never kept readable: only its facts are shown
    return json({ mail: { ...logOfInvite(r, mailer), body: null } });
  }
  return json({ error: 'not found' }, 404);
}
