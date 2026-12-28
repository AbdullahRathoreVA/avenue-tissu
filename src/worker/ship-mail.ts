// The shipping e-mail (Abdullah's and Owner's request of 18 December 2026): one e-mail when a real order leaves, in the
// buyer's language, from the shop's own mailbox (worker/ship-notice.ts sends it). It says the order was handed to
// Colissimo (or to the carrier, for a number that is not Colissimo's), gives the tracking number and La Poste's tracking
// link, and how to reach the shop. Nothing else: no price, no offer, no delivery date (the shop cannot promise one), no
// picture, no counted link; the order's invoice is attached when it can be (worker/ship-notice.ts; Abdullah, 27 Dec 2026),
// and a line says so. The brand frame is the review invite's own (mailFrame, worker/review-mail.ts).
import type { Lang } from '../core/types.ts';
import { laPosteUrl } from '../core/parcel-codes.ts';
import { fill, html, typo, mailFrame, MAIL_P as P, MAIL_SMALL as small, MAIL_BUTTON, MAIL_RULE } from './review-mail.ts';

type Words = { subject: string; hello: string; shippedColissimo: string; shipped: string; tracking: string; follow: string; button: string; delay: string; noTracking: string; invoice: string; thanks: string; help: string; why: string; sign: string };
const W: Record<Lang, Words> = {
  fr: {
    subject: 'Votre commande {number} a été expédiée', hello: 'Bonjour,',
    shippedColissimo: 'Votre commande {number} a été remise à Colissimo.', shipped: 'Votre commande {number} a été remise au transporteur.',
    tracking: 'Numéro de suivi : {tracking}', follow: 'Suivez votre colis sur le site de La Poste :', button: 'Suivre mon colis',
    delay: 'Le suivi peut mettre quelques heures à apparaître sur le site de La Poste.',
    noTracking: 'Nous n’avons pas de numéro de suivi pour ce colis. Pour toute question sur sa livraison, répondez à ce message.',
    invoice: 'Votre facture est jointe à cet e-mail.',
    thanks: 'Merci pour votre commande chez Avenue Tissu.', help: 'Une question sur votre commande ? Répondez à ce message ou écrivez à {email}.',
    why: 'Vous recevez cet e-mail parce que vous avez passé commande sur avenuetissu.com.', sign: 'L’équipe Avenue Tissu',
  },
  en: {
    subject: 'Your order {number} has been shipped', hello: 'Hello,',
    shippedColissimo: 'Your order {number} has been handed to Colissimo.', shipped: 'Your order {number} has been handed to the carrier.',
    tracking: 'Tracking number: {tracking}', follow: 'Follow your parcel on La Poste’s website:', button: 'Track my parcel',
    delay: 'Tracking can take a few hours to appear on La Poste’s website.',
    noTracking: 'We have no tracking number for this parcel. If you have a question about its delivery, reply to this message.',
    invoice: 'Your invoice is attached to this e-mail.',
    thanks: 'Thank you for ordering from Avenue Tissu.', help: 'A question about your order? Reply to this message or write to {email}.',
    why: 'You are receiving this e-mail because you placed an order on avenuetissu.com.', sign: 'The Avenue Tissu team',
  },
  es: {
    subject: 'Su pedido {number} ha sido enviado', hello: 'Hola:',
    shippedColissimo: 'Su pedido {number} ha sido entregado a Colissimo.', shipped: 'Su pedido {number} ha sido entregado al transportista.',
    tracking: 'Número de seguimiento: {tracking}', follow: 'Siga su paquete en la web de La Poste:', button: 'Seguir mi paquete',
    delay: 'El seguimiento puede tardar unas horas en aparecer en la web de La Poste.',
    noTracking: 'No tenemos número de seguimiento para este paquete. Si tiene alguna pregunta sobre su entrega, responda a este mensaje.',
    invoice: 'Le adjuntamos su factura.',
    thanks: 'Gracias por comprar en Avenue Tissu.', help: '¿Alguna pregunta sobre su pedido? Responda a este mensaje o escriba a {email}.',
    why: 'Recibe este correo porque hizo un pedido en avenuetissu.com.', sign: 'El equipo de Avenue Tissu',
  },
  de: {
    subject: 'Ihre Bestellung {number} wurde versandt', hello: 'Guten Tag,',
    shippedColissimo: 'Ihre Bestellung {number} wurde an Colissimo übergeben.', shipped: 'Ihre Bestellung {number} wurde dem Versanddienst übergeben.',
    tracking: 'Sendungsnummer: {tracking}', follow: 'Verfolgen Sie Ihr Paket auf der Website von La Poste:', button: 'Mein Paket verfolgen',
    delay: 'Es kann einige Stunden dauern, bis die Sendungsverfolgung auf der Website von La Poste erscheint.',
    noTracking: 'Für dieses Paket liegt uns keine Sendungsnummer vor. Bei Fragen zur Zustellung antworten Sie einfach auf diese Nachricht.',
    invoice: 'Ihre Rechnung finden Sie im Anhang.',
    thanks: 'Vielen Dank für Ihren Einkauf bei Avenue Tissu.', help: 'Fragen zu Ihrer Bestellung? Antworten Sie auf diese Nachricht oder schreiben Sie an {email}.',
    why: 'Sie erhalten diese E-Mail, weil Sie auf avenuetissu.com bestellt haben.', sign: 'Ihr Avenue-Tissu-Team',
  },
  it: {
    subject: 'Il suo ordine {number} è stato spedito', hello: 'Buongiorno,',
    shippedColissimo: 'Il suo ordine {number} è stato affidato a Colissimo.', shipped: 'Il suo ordine {number} è stato affidato al corriere.',
    tracking: 'Numero di tracciamento: {tracking}', follow: 'Segua il suo pacco sul sito di La Poste:', button: 'Traccia il mio pacco',
    delay: 'Il tracciamento può impiegare qualche ora per comparire sul sito di La Poste.',
    noTracking: 'Non abbiamo un numero di tracciamento per questo pacco. Per qualsiasi domanda sulla consegna, risponda a questo messaggio.',
    invoice: 'La fattura è allegata a questa e-mail.',
    thanks: 'Grazie per aver acquistato da Avenue Tissu.', help: 'Domande sul suo ordine? Risponda a questo messaggio o scriva a {email}.',
    why: 'Riceve questa e-mail perché ha effettuato un ordine su avenuetissu.com.', sign: 'Il team di Avenue Tissu',
  },
  ar: {
    subject: 'تم شحن طلبك {number}', hello: 'مرحبًا،',
    shippedColissimo: 'تم تسليم طلبك {number} إلى Colissimo.', shipped: 'تم تسليم طلبك {number} إلى شركة الشحن.',
    tracking: 'رقم التتبع: {tracking}', follow: 'تتبّع طردك على موقع La Poste:', button: 'تتبّع طردي',
    delay: 'قد يستغرق ظهور التتبع على موقع La Poste بضع ساعات.',
    noTracking: 'ليس لدينا رقم تتبع لهذا الطرد. إذا كان لديك سؤال عن توصيله، ردّي على هذه الرسالة.',
    invoice: 'فاتورتك مرفقة بهذه الرسالة (باللغة الفرنسية).',
    thanks: 'شكرًا لطلبك من Avenue Tissu.', help: 'هل لديك سؤال عن طلبك؟ ردّي على هذه الرسالة أو اكتبي إلى {email}.',
    why: 'تصلك هذه الرسالة لأنك طلبت من avenuetissu.com.', sign: 'فريق Avenue Tissu',
  },
};
/** The e-mail's words, for the checks (every language says the same things). */
export const SHIP_WORDS = W;

/** invoice: the order's invoice is attached (a line says so). */
export type ShipMail = { lang: Lang; number: string; tracking: string | null; colissimo: boolean; shopEmail: string; invoice?: boolean };
/** Subject, plain text and HTML of the shipping e-mail. */
export function shipMail(m: ShipMail): { subject: string; text: string; html: string } {
  const l: Lang = W[m.lang] ? m.lang : 'fr', w = W[l], number = m.number || '—', tracking = m.tracking || '';
  const url = tracking ? laPosteUrl(tracking) : '', v = { number, tracking, email: m.shopEmail };
  // plain text: the words with the values; HTML: the words escaped, each value in its own left-to-right run (an order
  // number or a parcel number keeps its order inside an Arabic sentence)
  const T = (s: string) => fill(typo(l, s), v);
  const H = (s: string) => fill(html(typo(l, s)), Object.fromEntries(Object.entries(v).map(([k, x]) => [k, `<span dir="ltr">${html(x)}</span>`])));
  const intro = m.colissimo ? w.shippedColissimo : w.shipped, subject = T(w.subject);
  const text = [w.hello, '', T(intro), '', ...(tracking ? [T(w.tracking), '', T(w.follow), url, T(w.delay)] : [T(w.noTracking)]), ...(m.invoice ? ['', T(w.invoice)] : []), '', T(w.thanks), '', w.sign, '', '--', T(w.help), T(w.why)].join('\n');
  const body = mailFrame(l, subject, `<p style="${P}">${html(w.hello)}</p><p style="${P}">${H(intro)}</p>
${tracking ? `<p style="${P}"><b>${H(w.tracking)}</b></p>
<p style="${P}">${H(w.follow)}</p>
<p style="${P}"><a href="${html(url)}" style="${MAIL_BUTTON}">${html(w.button)}</a></p>
<p style="${small}">${H(w.delay)}</p>` : `<p style="${P}">${H(w.noTracking)}</p>`}
${m.invoice ? `<p style="${P}">${H(w.invoice)}</p>
` : ''}<p style="${P}">${H(w.thanks)}</p>
<p style="${P}">${html(w.sign)}</p>
${MAIL_RULE}
<p style="${small}">${H(w.help)}</p><p style="${small}">${H(w.why)}</p>`);
  return { subject, text, html: body };
}
