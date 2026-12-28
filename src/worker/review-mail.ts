// The review invite e-mail (Abdullah's order of 11 December 2026, point 2): one e-mail after a real order is delivered,
// at most one reminder, in the buyer's language, from the shop's own mailbox. Plain words and direct links only: no
// picture, no tracking pixel, no link that goes through a counter, and the opt-out link in every e-mail (also as a
// one-click List-Unsubscribe header). The e-mail asks for an honest review, good or bad, and offers nothing for it.
//
// THANK-YOU RULE (Abdullah's order, point 3). The shop offers no discount, gift or other reward for a review, and the
// e-mail says so. If one is ever offered, it must go with every honest review, good or bad, never depend on the rating
// or on what the review says, and be shown on the review itself (Code de la consommation D111-17); this text and the
// rv.how line on the fabric pages change with it. No such offer may be added here without that.
import type { Lang } from '../core/types.ts';
import { LANGS } from '../core/i18n.ts';

type Words = { subject: string; subjectReminder: string; hello: string; delivered: string; shipped: string; notArrived: string; invoice: string; reminderIntro: string; reminderShipped: string; askOne: string; askMany: string; button: string; honest: string; until: string; oneReminder: string; lastReminder: string; optout: string; why: string; sign: string };
const W: Record<Lang, Words> = {
  fr: {
    subject: 'Votre avis sur votre commande {number}', subjectReminder: 'Rappel : votre avis sur votre commande {number}', hello: 'Bonjour,',
    delivered: 'Votre commande {number} a été livrée : nous espérons que votre tissu est bien arrivé et qu’il vous plaît. Merci de l’avoir commandé chez Avenue Tissu.', shipped: 'Votre commande {number} est partie il y a quelques jours : elle devrait vous être parvenue. Nous espérons que votre tissu vous plaît. Merci de l’avoir commandé chez Avenue Tissu.', notArrived: 'Votre colis n’est pas encore arrivé ? Répondez simplement à cet e-mail : nous nous en occupons.', invoice: 'Votre facture est jointe à cet e-mail, pour vos dossiers.', reminderIntro: 'Petit rappel : votre commande {number} a été livrée il y a quelques jours.', reminderShipped: 'Petit rappel au sujet de votre commande {number}.',
    askOne: 'Comment trouvez-vous ce tissu ? Si vous le souhaitez, dites-le aux autres passionnés de couture :', askMany: 'Comment trouvez-vous ces tissus ? Si vous le souhaitez, dites-le aux autres passionnés de couture :',
    button: 'Donner mon avis sur {name}',
    honest: 'Votre avis, qu’il soit positif ou négatif, est publié après une simple relecture, avec votre prénom seulement et la mention « Avis sur invitation ». Aucune réduction ni aucun cadeau n’est offert en échange.',
    until: 'Ce lien est valable jusqu’au {date}, une fois par tissu.', oneReminder: 'Nous vous enverrons au plus un rappel.', lastReminder: 'C’est notre seul rappel : nous ne vous écrirons plus à ce sujet.',
    optout: 'Ne plus recevoir d’invitation à donner un avis', why: 'Vous recevez cet e-mail parce que vous avez commandé sur avenuetissu.com. Une question ? Répondez à ce message ou écrivez à {email}.', sign: 'L’équipe Avenue Tissu',
  },
  en: {
    subject: 'Your review of order {number}', subjectReminder: 'Reminder: your review of order {number}', hello: 'Hello,',
    delivered: 'Your order {number} has been delivered: we hope your fabric arrived safely and that you like it. Thank you for ordering from Avenue Tissu.', shipped: 'Your order {number} left us a few days ago and should have reached you by now. We hope you like your fabric. Thank you for ordering from Avenue Tissu.', notArrived: 'Has your parcel not arrived yet? Simply reply to this e-mail and we will look into it.', invoice: 'Your invoice is attached to this e-mail, for your records.', reminderIntro: 'A short reminder: your order {number} was delivered a few days ago.', reminderShipped: 'A short reminder about your order {number}.',
    askOne: 'How do you find this fabric? If you wish, tell other sewing enthusiasts:', askMany: 'How do you find these fabrics? If you wish, tell other sewing enthusiasts:',
    button: 'Review {name}',
    honest: 'Your review, positive or negative, is published after a simple read-through, with your first name only and the label “Invited review”. No discount or gift is offered in return.',
    until: 'This link works until {date}, once per fabric.', oneReminder: 'We will send you at most one reminder.', lastReminder: 'This is our only reminder: we will not write to you about it again.',
    optout: 'Stop review invitations', why: 'You are receiving this e-mail because you ordered on avenuetissu.com. A question? Reply to this message or write to {email}.', sign: 'The Avenue Tissu team',
  },
  es: {
    subject: 'Su opinión sobre el pedido {number}', subjectReminder: 'Recordatorio: su opinión sobre el pedido {number}', hello: 'Hola:',
    delivered: 'Su pedido {number} ha sido entregado: esperamos que su tela haya llegado en buen estado y que le guste. Gracias por comprar en Avenue Tissu.', shipped: 'Su pedido {number} salió hace unos días y ya debería haberle llegado. Esperamos que su tela le guste. Gracias por comprar en Avenue Tissu.', notArrived: '¿Su paquete aún no ha llegado? Responda simplemente a este correo y nos ocuparemos de ello.', invoice: 'Su factura va adjunta a este correo, para sus archivos.', reminderIntro: 'Un breve recordatorio: su pedido {number} se entregó hace unos días.', reminderShipped: 'Un breve recordatorio sobre su pedido {number}.',
    askOne: '¿Qué le parece esta tela? Si lo desea, cuénteselo a otras personas aficionadas a la costura:', askMany: '¿Qué le parecen estas telas? Si lo desea, cuénteselo a otras personas aficionadas a la costura:',
    button: 'Opinar sobre {name}',
    honest: 'Su reseña, positiva o negativa, se publica tras una simple lectura, solo con su nombre de pila y la mención «Reseña por invitación». No se ofrece ningún descuento ni regalo a cambio.',
    until: 'Este enlace es válido hasta el {date}, una vez por tela.', oneReminder: 'Le enviaremos como máximo un recordatorio.', lastReminder: 'Este es nuestro único recordatorio: no volveremos a escribirle sobre ello.',
    optout: 'No recibir más invitaciones a opinar', why: 'Recibe este correo porque hizo un pedido en avenuetissu.com. ¿Alguna pregunta? Responda a este mensaje o escriba a {email}.', sign: 'El equipo de Avenue Tissu',
  },
  de: {
    subject: 'Ihre Bewertung zur Bestellung {number}', subjectReminder: 'Erinnerung: Ihre Bewertung zur Bestellung {number}', hello: 'Guten Tag,',
    delivered: 'Ihre Bestellung {number} wurde zugestellt. Wir hoffen, dass Ihr Stoff gut angekommen ist und Ihnen gefällt. Vielen Dank für Ihren Einkauf bei Avenue Tissu.', shipped: 'Ihre Bestellung {number} wurde vor einigen Tagen verschickt und sollte inzwischen bei Ihnen angekommen sein. Wir hoffen, dass Ihnen Ihr Stoff gefällt. Vielen Dank für Ihren Einkauf bei Avenue Tissu.', notArrived: 'Ihr Paket ist noch nicht angekommen? Antworten Sie einfach auf diese E-Mail, wir kümmern uns darum.', invoice: 'Ihre Rechnung liegt dieser E-Mail für Ihre Unterlagen bei.', reminderIntro: 'Eine kurze Erinnerung: Ihre Bestellung {number} wurde vor einigen Tagen zugestellt.', reminderShipped: 'Eine kurze Erinnerung zu Ihrer Bestellung {number}.',
    askOne: 'Wie gefällt Ihnen dieser Stoff? Wenn Sie möchten, erzählen Sie es anderen Nähbegeisterten:', askMany: 'Wie gefallen Ihnen diese Stoffe? Wenn Sie möchten, erzählen Sie es anderen Nähbegeisterten:',
    button: '{name} bewerten',
    honest: 'Ihre Bewertung, ob positiv oder negativ, wird nach einer kurzen Durchsicht veröffentlicht, nur mit Ihrem Vornamen und dem Hinweis „Bewertung auf Einladung“. Dafür gibt es weder Rabatt noch Geschenk.',
    until: 'Dieser Link gilt bis zum {date}, einmal pro Stoff.', oneReminder: 'Wir senden Ihnen höchstens eine Erinnerung.', lastReminder: 'Dies ist unsere einzige Erinnerung: Wir schreiben Ihnen dazu nicht noch einmal.',
    optout: 'Keine Bewertungseinladungen mehr erhalten', why: 'Sie erhalten diese E-Mail, weil Sie auf avenuetissu.com bestellt haben. Fragen? Antworten Sie auf diese Nachricht oder schreiben Sie an {email}.', sign: 'Ihr Avenue-Tissu-Team',
  },
  it: {
    subject: 'La sua recensione dell’ordine {number}', subjectReminder: 'Promemoria: la sua recensione dell’ordine {number}', hello: 'Buongiorno,',
    delivered: 'Il suo ordine {number} è stato consegnato: speriamo che il tessuto sia arrivato in buone condizioni e che le piaccia. Grazie per aver acquistato da Avenue Tissu.', shipped: 'Il suo ordine {number} è partito qualche giorno fa e dovrebbe esserle già arrivato. Speriamo che il tessuto le piaccia. Grazie per aver acquistato da Avenue Tissu.', notArrived: 'Il pacco non è ancora arrivato? Risponda semplicemente a questa e-mail: ce ne occuperemo noi.', invoice: 'La sua fattura è allegata a questa e-mail, per i suoi archivi.', reminderIntro: 'Un breve promemoria: il suo ordine {number} è stato consegnato qualche giorno fa.', reminderShipped: 'Un breve promemoria sul suo ordine {number}.',
    askOne: 'Come trova questo tessuto? Se lo desidera, lo racconti ad altri appassionati di cucito:', askMany: 'Come trova questi tessuti? Se lo desidera, lo racconti ad altri appassionati di cucito:',
    button: 'Recensire {name}',
    honest: 'La sua recensione, positiva o negativa, viene pubblicata dopo una semplice rilettura, solo con il suo nome e la dicitura «Recensione su invito». Non viene offerto alcuno sconto né regalo in cambio.',
    until: 'Questo link è valido fino al {date}, una volta per tessuto.', oneReminder: 'Le invieremo al massimo un promemoria.', lastReminder: 'Questo è il nostro unico promemoria: non le scriveremo più al riguardo.',
    optout: 'Non ricevere più inviti a lasciare una recensione', why: 'Riceve questa e-mail perché ha effettuato un ordine su avenuetissu.com. Domande? Risponda a questo messaggio o scriva a {email}.', sign: 'Il team di Avenue Tissu',
  },
  ar: {
    subject: 'رأيك في طلبك {number}', subjectReminder: 'تذكير: رأيك في طلبك {number}', hello: 'مرحبًا،',
    delivered: 'تم تسليم طلبك {number}. نأمل أن يكون القماش قد وصلك بحالة جيدة وأن ينال إعجابك. شكرًا لطلبك من Avenue Tissu.', shipped: 'غادر طلبك {number} متجرنا قبل بضعة أيام، ومن المفترض أن يكون قد وصلك. نأمل أن ينال القماش إعجابك. شكرًا لطلبك من Avenue Tissu.', notArrived: 'لم يصلك الطرد بعد؟ يكفي أن ترد على هذه الرسالة وسنتولى الأمر.', invoice: 'فاتورتك مرفقة بهذه الرسالة للاحتفاظ بها.', reminderIntro: 'تذكير قصير: تم تسليم طلبك {number} قبل بضعة أيام.', reminderShipped: 'تذكير قصير بخصوص طلبك {number}.',
    askOne: 'ما رأيك في هذا القماش؟ يسعدنا، إن رغبت، أن تشارك محبي الخياطة رأيك:', askMany: 'ما رأيك في هذه الأقمشة؟ يسعدنا، إن رغبت، أن تشارك محبي الخياطة رأيك:',
    button: 'تقييم {name}',
    honest: 'تُنشر مراجعتك، سواء كانت إيجابية أو سلبية، بعد قراءة بسيطة، مع اسمك الأول فقط وعبارة «مراجعة بدعوة». لا يُقدَّم أي خصم أو هدية مقابلها.',
    until: 'هذا الرابط صالح حتى {date}، مرة واحدة لكل قماش.', oneReminder: 'سنرسل إليك تذكيرًا واحدًا على الأكثر.', lastReminder: 'هذا تذكيرنا الوحيد: لن نراسلك بشأن ذلك مرة أخرى.',
    optout: 'إيقاف دعوات كتابة المراجعات', why: 'تصلك هذه الرسالة لأنك طلبت من avenuetissu.com. هل لديك سؤال؟ ردّي على هذه الرسالة أو اكتبي إلى {email}.', sign: 'فريق Avenue Tissu',
  },
};
/** The e-mail's words, for the checks (every language says the same things). */
export const INVITE_WORDS = W;

/** The page an opt-out link opens: title, question, what it changes, button, done, link not valid, back to the shop. */
export const OPTOUT_WORDS: Record<Lang, { title: string; ask: string; note: string; button: string; done: string; bad: string; back: string }> = {
  fr: { title: 'Invitations à donner un avis', ask: 'Ne plus recevoir d’invitation d’Avenue Tissu à donner un avis ?', note: 'Vous ne recevrez plus d’e-mail vous demandant un avis, ni pour cette commande ni pour les suivantes. Si vous voulez quand même écrire un avis, le lien reçu reste valable jusqu’à sa date.', button: 'Ne plus recevoir d’invitation', done: 'C’est fait : vous ne recevrez plus d’invitation à donner un avis.', bad: 'Ce lien n’est pas valable. Pour ne plus recevoir d’invitation, écrivez à {email}.', back: 'Retour à la boutique' },
  en: { title: 'Review invitations', ask: 'Stop review invitations from Avenue Tissu?', note: 'You will no longer receive e-mails asking for a review, for this order or later ones. If you still want to write a review, the link you received works until its date.', button: 'Stop the invitations', done: 'Done: you will not receive any more review invitations.', bad: 'This link is not valid. To stop review invitations, write to {email}.', back: 'Back to the shop' },
  es: { title: 'Invitaciones a opinar', ask: '¿Dejar de recibir invitaciones de Avenue Tissu a dejar una reseña?', note: 'Ya no recibirá correos pidiéndole una reseña, ni por este pedido ni por los siguientes. Si aun así desea escribir una reseña, el enlace recibido sigue siendo válido hasta su fecha.', button: 'Dejar de recibir invitaciones', done: 'Hecho: ya no recibirá invitaciones a dejar una reseña.', bad: 'Este enlace no es válido. Para dejar de recibir invitaciones, escriba a {email}.', back: 'Volver a la tienda' },
  de: { title: 'Bewertungseinladungen', ask: 'Keine Einladungen von Avenue Tissu zur Bewertung mehr erhalten?', note: 'Sie erhalten keine E-Mails mehr mit der Bitte um eine Bewertung, weder zu dieser noch zu späteren Bestellungen. Wenn Sie trotzdem eine Bewertung schreiben möchten, gilt der erhaltene Link bis zu seinem Datum.', button: 'Keine Einladungen mehr', done: 'Erledigt: Sie erhalten keine Bewertungseinladungen mehr.', bad: 'Dieser Link ist ungültig. Um keine Einladungen mehr zu erhalten, schreiben Sie an {email}.', back: 'Zurück zum Shop' },
  it: { title: 'Inviti a lasciare una recensione', ask: 'Non ricevere più inviti di Avenue Tissu a lasciare una recensione?', note: 'Non riceverà più e-mail che le chiedono una recensione, né per questo ordine né per i successivi. Se desidera comunque scrivere una recensione, il link ricevuto resta valido fino alla sua data.', button: 'Non ricevere più inviti', done: 'Fatto: non riceverà più inviti a lasciare una recensione.', bad: 'Questo link non è valido. Per non ricevere più inviti, scriva a {email}.', back: 'Torna al negozio' },
  ar: { title: 'دعوات كتابة المراجعات', ask: 'هل تريدين إيقاف دعوات Avenue Tissu لكتابة مراجعة؟', note: 'لن تصلك بعد الآن رسائل تطلب منك مراجعة، لا لهذا الطلب ولا للطلبات اللاحقة. وإذا رغبت مع ذلك في كتابة مراجعة، يبقى الرابط الذي وصلك صالحًا حتى تاريخه.', button: 'إيقاف الدعوات', done: 'تم: لن تصلك بعد الآن دعوات لكتابة مراجعة.', bad: 'هذا الرابط غير صالح. لإيقاف الدعوات، اكتبي إلى {email}.', back: 'العودة إلى المتجر' },
};

export type InviteMail = { presumed?: boolean; invoice?: boolean; lang: Lang; number: string; fabrics: { name: string; url: string }[]; until: string; optout: string; reminder: boolean; shopEmail: string };
/** {name} placeholders filled; an unknown one stays as written. */
export const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
/** Text made safe inside HTML (element content and quoted attributes). */
export const html = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** French typography: a no-break space before : ; ! ? and inside « » (other languages as written). */
export const typo = (l: Lang, s: string) => (l === 'fr' ? s.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : s);

// ---------- the brand frame of the shop's e-mails: this invite and the shipping e-mail (worker/ship-mail.ts) ----------
/** A paragraph, a small one, a link drawn as a button, and the line above the footer. */
export const MAIL_P = 'margin:0 0 14px', MAIL_SMALL = 'margin:0 0 10px;font-size:14px;color:#6F4E4A';
export const MAIL_BUTTON = 'display:inline-block;padding:10px 16px;border-radius:6px;background:#692B2A;color:#FFFAF8;font-weight:700;text-decoration:none';
export const MAIL_RULE = '<hr style="border:0;border-top:1px solid #E2CFC8;margin:22px 0">';
/** The page around an e-mail's content (`inner`, escaped already): its language and direction, the subject as its title,
 * the shop's name on top. */
export function mailFrame(l: Lang, subject: string, inner: string): string {
  const dir = LANGS[l].dir;
  return `<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(subject)}</title></head>
<body style="margin:0;padding:0;background:#F9F1EE;color:#2E1716;font:16px/1.55 Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 20px;text-align:${dir === 'rtl' ? 'right' : 'left'}">
<p style="margin:0 0 18px;font:700 20px/1.2 Georgia,serif;color:#692B2A">Avenue Tissu</p>
${inner}
</div></body></html>`;
}

/** Subject, plain text and HTML of an invite (or of its one reminder). */
export function inviteMail(m: InviteMail): { subject: string; text: string; html: string } {
  const l: Lang = W[m.lang] ? m.lang : 'fr', w = W[l], number = m.number || '—', T = (s: string, v: Record<string, string> = {}) => typo(l, fill(s, v));
  const date = new Intl.DateTimeFormat(LANGS[l].intl, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(new Date(m.until));
  const subject = T(m.reminder ? w.subjectReminder : w.subject, { number });
  const intro = T(m.reminder ? (m.presumed ? w.reminderShipped : w.reminderIntro) : m.presumed ? w.shipped : w.delivered, { number }), ask = T(m.fabrics.length > 1 ? w.askMany : w.askOne);
  // an invite made after shipping (nobody marked the parcel delivered) says what to do if it has not arrived; the order's
  // invoice, when attached, is named
  const late = m.presumed && !m.reminder ? T(w.notArrived) : '', bill = m.invoice ? T(w.invoice) : '';
  const rule = `${T(w.until, { date })} ${T(m.reminder ? w.lastReminder : w.oneReminder)}`, why = T(w.why, { email: m.shopEmail }), honest = T(w.honest);
  const sep = l === 'fr' ? '\u00a0: ' : ': ';
  const text = [w.hello, '', intro, ...(late ? ['', late] : []), '', ask, '', ...m.fabrics.map(f => `- ${f.name}${sep}${f.url}`), '', honest, rule, ...(bill ? ['', bill] : []), '', w.sign, '', '--', why, `${T(w.optout)}${sep}${m.optout}`].join('\n');
  const P = MAIL_P, small = MAIL_SMALL;
  const body = mailFrame(l, subject, `<p style="${P}">${html(w.hello)}</p><p style="${P}">${html(intro)}</p>${late ? `<p style="${P}">${html(late)}</p>` : ''}<p style="${P}">${html(ask)}</p>
${m.fabrics.map(f => `<p style="${P}"><a href="${html(f.url)}" style="${MAIL_BUTTON}">${html(T(w.button, { name: f.name }))}</a></p>`).join('\n')}
<p style="${small}">${html(honest)}</p><p style="${small}">${html(rule)}</p>${bill ? `<p style="${small}">${html(bill)}</p>` : ''}
<p style="${P}">${html(w.sign)}</p>
${MAIL_RULE}
<p style="${small}">${html(why)}</p><p style="${small}"><a href="${html(m.optout)}" style="color:#692B2A">${html(T(w.optout))}</a></p>`);
  return { subject, text, html: body };
}

// ---------- the message as sent (RFC 5322 and MIME): UTF-8, CRLF line ends, base64 bodies in 76-character lines ----------
const utf8 = (s: string) => new TextEncoder().encode(s);
function b64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const lines76 = (s: string) => s.replace(/.{1,76}/g, '$&\r\n');
/** A header value in RFC 2047 encoded words (60 characters each, so a header line stays under 78; a character is never cut in two). */
export function encodeWord(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const words: string[] = [];
  let cur: number[] = [];
  for (const ch of s) {
    const b = [...utf8(ch)];
    if (cur.length + b.length > 36) { words.push(`=?UTF-8?B?${b64(new Uint8Array(cur))}?=`); cur = []; }
    cur.push(...b);
  }
  if (cur.length) words.push(`=?UTF-8?B?${b64(new Uint8Array(cur))}?=`);
  return words.join('\r\n ');
}
/** An address safe to put in an SMTP command and a header (plain ASCII, no spaces, brackets or line breaks). */
export const SAFE_ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,24}$/;
const rfcDate = (d: Date) => d.toUTCString().replace('GMT', '+0000');
const randomHex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
/** A Message-ID of random letters: nothing in an e-mail may be derived from the invite or the owner key. */
export const newMessageId = (domain: string) => `${Date.now().toString(36)}.${randomHex(12)}@${domain}`;

/** `unsubscribe`: the one-click opt-out of a mailing (the review invites); a service e-mail about an order (the shipping
 * e-mail, worker/ship-notice.ts) has none. `replyTo`: where an answer goes (the order e-mails: support@). `attachments`:
 * files sent with it (the order e-mails, worker/order-mail.ts: the invoice and the terms of sale, PDF); the message is
 * then multipart/mixed around the two bodies. Without either, the message is exactly what it was before them. */
export type Attachment = { name: string; type: string } & ({ data: Uint8Array; base64?: undefined } | { base64: string; data?: undefined });
export type Mime = { from: string; fromName: string; to: string; subject: string; text: string; html: string; lang: string; id: string; date: Date; unsubscribe?: string; replyTo?: string; attachments?: Attachment[] };
/** A file name safe in a header as it is (the shop's own names: CMD-2612-0001-facture.pdf). */
const SAFE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
/** A header value on one line: a line break in it would start another header (an injection), so it becomes a space. */
const oneLine = (s: string) => String(s ?? '').replace(/[\r\n]+/g, ' ');
/** The whole message, headers and both bodies (and the attachments), with CRLF line ends; every body in base64, in
 * 76-character lines, so no line comes near the 998 characters SMTP allows. */
export function mimeMessage(m: Mime): string {
  if (!SAFE_ADDRESS.test(m.from) || !SAFE_ADDRESS.test(m.to) || (m.replyTo !== undefined && !SAFE_ADDRESS.test(m.replyTo))) throw new Error('unsafe address');
  if (!/^[\w.-]+@[\w.-]+$/.test(m.id) || (m.unsubscribe !== undefined && !/^https:\/\/[^\s<>]+$/.test(m.unsubscribe))) throw new Error('bad header value');
  if (!/^[a-z]{2}$/.test(m.lang)) throw new Error('bad header value');
  const files = m.attachments || [];
  // a file's bytes, or its bytes already in base64 (a kept file: no work to encode it again)
  if (files.some(f => !SAFE_FILE.test(f.name) || !/^[a-z]+\/[a-z0-9.+-]+$/.test(f.type) || (f.base64 !== undefined ? typeof f.base64 !== 'string' || f.data !== undefined || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.base64) : !(f.data instanceof Uint8Array)))) throw new Error('bad attachment');
  const boundary = `at-${randomHex(12)}`; // random, never taken from the Message-ID or the invite
  // each body says it is shown, not saved (Content-Disposition: inline), so no mail program or relay takes it for a file
  const part = (type: string, body: string) => `--${boundary}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Disposition: inline\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines76(b64(utf8(body.replace(/\r?\n/g, '\r\n'))))}`;
  const bodies = part('text/plain', m.text) + part('text/html', m.html) + `--${boundary}--\r\n`;
  const head = [
    `From: ${encodeWord(oneLine(m.fromName))} <${m.from}>`, `To: <${m.to}>`, ...(m.replyTo !== undefined ? [`Reply-To: <${m.replyTo}>`] : []),
    `Subject: ${encodeWord(oneLine(m.subject))}`, `Date: ${rfcDate(m.date)}`, `Message-ID: <${m.id}>`,
    'MIME-Version: 1.0', `Content-Language: ${m.lang}`, 'Auto-Submitted: auto-generated',
    ...(m.unsubscribe !== undefined ? [`List-Unsubscribe: <${m.unsubscribe}>`, 'List-Unsubscribe-Post: List-Unsubscribe=One-Click'] : []),
  ];
  if (!files.length) return [...head, `Content-Type: multipart/alternative; boundary="${boundary}"`, '', bodies].join('\r\n');
  const mixed = `mx-${randomHex(12)}`;
  // a file at the top level of multipart/mixed, never inside the alternative bodies: its type with its name, « attachment »
  // with its file name (each on its own folded line, so a header line stays within 78 characters), base64 in 76-character
  // lines (RFC 2045 6.8), and a short description
  const file = (f: Attachment) => `--${mixed}\r\nContent-Type: ${f.type};\r\n name="${f.name}"\r\nContent-Description: ${f.name}\r\nContent-Disposition: attachment;\r\n filename="${f.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines76(f.base64 ?? b64(f.data!))}`;
  // the preamble line is for mail programs that read no MIME (RFC 2046 5.1.1: every other one skips it)
  return [...head, `Content-Type: multipart/mixed; boundary="${mixed}"`, '', 'This is a multi-part message in MIME format.',
    `--${mixed}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${bodies}${files.map(file).join('')}--${mixed}--\r\n`].join('\r\n');
}
