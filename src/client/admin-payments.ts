// Online payments in the back office (owner only; worker/stripe.ts): every Stripe payment of the last 90 days with its order
// number, what the buyer paid with (a bank card, Apple Pay, Google Pay, PayPal: config/payment-means.ts), whether it was paid, refunded (in full or in part) or disputed, and a link to it in Stripe's dashboard, where
// refunds are made. A refund made there shows here as soon as Stripe's notice arrives. No address and no e-mail here,
// except for an order request (no online payment yet): its name, phone, e-mail and town, so the team can call back, and
// two buttons, « Paiement reçu » (the order is made then, once, with the means of payment the owner chooses beside it: it is
// written on the order, and on its archived copy when it is 120 € or more, worker/order-archive.ts) and « Annuler ».
// The E-mail column: the order's e-mail (its confirmation, its invoice, or the note that a request was received) and its
// state, with Send or Resend as a way back (worker/order-mail.ts; the whole list is on Sent e-mails, admin-mails.ts).
// Every sentence is written here in English and in French (loc), so the page never depends on the dictionary.
import type { Page } from './admin.ts';
import { esc, eur, kpi, pill, table } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import { api } from './live.ts';
import { signInAgain } from './admin-session.ts';
import { payMeans, payMethodLabel } from '../config/payment-means.ts';
import { kindText, stateText, sendOrderMail, type MailState } from './admin-mails.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
type Ask = { name: string; phone: string; email: string; city: string; postcode: string; country: string; method: string; lines: { name: string; colour: string; sku: string; unit: 'm' | 'piece'; qty: number }[] };
type Pay = { id: string; number: string; created_at: string; status: 'open' | 'pending' | 'paid' | 'expired' | 'failed' | 'request' | 'cancelled'; livemode: number; ask?: Ask | null; payment_intent: string | null; method?: string | null; amount_minor: number;
  paid_minor: number | null; paid_at: string | null; refunded_minor: number; refunded_at: string | null; disputed: number; note: string | null;
  /** the order's e-mail (worker/order-mail.ts withOrderMails); none yet for a real paid order means not sent */
  mail?: { kind: 'confirmation' | 'invoice' | 'request'; state: MailState; reason: string | null; unconfirmed: boolean; mailer: boolean; sentAt: string | null; copies: number; logId: string } };
type Res = { mode: 'live' | 'test' | null; open: 'live' | 'test' | null; payments: Pay[] };
type Sess = { live?: boolean; owner?: boolean };
const session = (): Sess | null => { try { return JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Sess | null; } catch { return null; } };
const when = (iso: string) => { try { return new Intl.DateTimeFormat(alang() === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso)); } catch { return iso.slice(0, 16); } };
export const PAYMENTS_TITLE = 'Payments';

/** The payment's state in words: what the owner has to know before packing the parcel. */
export function payState(p: Pick<Pay, 'status' | 'paid_minor' | 'amount_minor' | 'refunded_minor' | 'disputed' | 'livemode'>): [string, 'ok' | 'warn' | 'bad' | 'info' | 'muted'][] {
  const out: [string, 'ok' | 'warn' | 'bad' | 'info' | 'muted'][] = [];
  const paid = p.paid_minor ?? p.amount_minor;
  if (p.status === 'paid') {
    if (p.refunded_minor >= paid && paid > 0) out.push([loc('Refunded', 'Remboursé'), 'bad']);
    else if (p.refunded_minor > 0) out.push([loc('Partly refunded', 'Remboursé en partie'), 'warn']);
    else out.push([loc('Paid', 'Payé'), 'ok']);
  } else if (p.status === 'open') out.push([loc('Waiting for payment', 'En attente de paiement'), 'muted']);
  else if (p.status === 'pending') out.push([loc('Waiting for the bank', 'En attente de la banque'), 'warn']);
  else if (p.status === 'request') out.push([loc('Request: call back, arrange payment', 'Demande : rappeler, convenir du paiement'), 'warn']);
  else if (p.status === 'cancelled') out.push([loc('Request cancelled', 'Demande annulée'), 'muted']);
  else if (p.status === 'expired') out.push([loc('Not paid', 'Non payé'), 'muted']);
  else out.push([loc('Payment failed', 'Paiement refusé'), 'warn']);
  if (p.disputed) out.push([loc('Disputed', 'Contesté'), 'bad']);
  if (!p.livemode) out.push([loc('Test', 'Test'), 'info']);
  return out;
}

// a phone number for WhatsApp: international digits without « + » (a French 06… becomes 336…)
const DIAL: Record<string, string> = { FR: '33', BE: '32', LU: '352', MC: '377', CH: '41', DE: '49', AT: '43', IT: '39', ES: '34', PT: '351', NL: '31', IE: '353', GB: '44' };
export function waNumber(phone: string, country: string) {
  const d = phone.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  return d.startsWith('0') && DIAL[country] ? DIAL[country] + d.slice(1) : d;
}
// how the shopper paid an order request (the server accepts these, core/invoice-doc.ts PAYMENTS)
const MEANS = ['', 'transfer', 'cash', 'paypal', 'card', 'other'] as const;
const meansLabel = (m: string) => ({ transfer: loc('Bank transfer', 'Virement'), cash: loc('Cash', 'Espèces'), paypal: 'PayPal', card: loc('Bank card', 'Carte bancaire'), other: loc('Other', 'Autre'), '': loc('Choose how they paid', 'Choisir le moyen de paiement') } as Record<string, string>)[m] ?? m;
/** The E-mail cell of a payment: its order e-mail, its state, and Send (or Resend) for a real order. */
export function mailCell(p: Pick<Pay, 'id' | 'number' | 'status' | 'livemode' | 'payment_intent' | 'mail'>): string {
  const m = p.mail, real = !!p.livemode && (p.status === 'paid' || p.status === 'request');
  const btn = (kind: string, again: boolean) => `<button type="button" class="btn sm" data-mail-send="${esc(p.id)}" data-kind="${esc(kind)}" data-n="${esc(p.number)}" data-again="${again ? '1' : ''}">${again ? loc('Resend', 'Renvoyer') : loc('Send', 'Envoyer')}</button>`;
  if (!m) return p.livemode && p.status === 'paid' ? `${pill(loc('Not sent', 'Non envoyé'), 'muted')}<br>${btn(p.payment_intent ? 'confirmation' : 'invoice', false)}` : '';
  const copies = m.state === 'sent' && m.copies > 1 ? ` <span class="muted">(${m.copies}×)</span>` : '';
  return `${esc(kindText(m.kind))}<br>${stateText(m)}${copies}${real && m.state !== 'sending' ? `<br>${btn(m.kind, m.state === 'sent')}` : ''}`;
}
const qtyText = (l: Ask['lines'][number]) => l.unit === 'piece' ? `× ${l.qty}` : `${(l.qty / 100).toLocaleString(alang() === 'fr' ? 'fr-FR' : 'en-GB')} m`;
function askRows(asks: Pay[]) {
  return table([{ h: loc('Request', 'Demande') }, { h: loc('Shopper', 'Client') }, { h: loc('Fabrics', 'Tissus') }, { h: loc('Total', 'Total'), r: true }, { h: '' }],
    asks.map(p => { const a = p.ask!, wa = waNumber(a.phone, a.country);
      return [`<strong>${esc(p.number)}</strong><br><span class="muted">${esc(when(p.created_at))}</span>`,
        `${esc(a.name)}<br>${esc(a.postcode)} ${esc(a.city)} (${esc(a.country)})<br>${wa ? `<a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a> · ` : ''}<a href="tel:${esc(a.phone.replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a><br><a href="mailto:${esc(a.email)}">${esc(a.email)}</a>`,
        a.lines.map(l => `${esc(l.name)} · ${esc(l.colour)}${l.sku ? ` (${esc(l.sku)})` : ''} · ${esc(qtyText(l))}`).join('<br>'),
        esc(eur(p.amount_minor)),
        `<label class="f"><span>${loc('Paid by', 'Payé par')}</span><select data-ask-means="${esc(p.id)}">${MEANS.map(m => `<option value="${m}">${esc(meansLabel(m))}</option>`).join('')}</select></label> <button type="button" class="btn btn-primary" data-ask-paid="${esc(p.id)}" data-n="${esc(p.number)}">${loc('Payment received: make the order', 'Paiement reçu : créer la commande')}</button> <button type="button" class="btn" data-ask-cancel="${esc(p.id)}" data-n="${esc(p.number)}">${loc('Cancel', 'Annuler')}</button>`]; }));
}

export function paymentsPage(): Page {
  const s = session();
  if (!s?.live || !s.owner) return { title: PAYMENTS_TITLE, html: signInAgain('owner') };
  return { title: PAYMENTS_TITLE, html: `<div data-pays data-no-tr><p class="muted">${loc('Loading…', 'Chargement…')}</p></div>`, bind: start };
}

async function start(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-pays]')!;
  let r: Res;
  try { r = await api<Res>('/api/admin/payments?days=90', {}, true); }
  catch (e) {
    box.innerHTML = (e as { status?: number }).status === 401 ? signInAgain('expired') : `<p class="flash bad" role="alert">${loc('The payments could not be loaded. Check the connection and open the page again.', 'Les paiements n’ont pas pu être chargés. Vérifiez la connexion et rouvrez la page.')}</p>`;
    return;
  }
  // paid on Stripe's page (it gives a payment intent) or settled with the shopper outside the site (an order request the
  // owner marked « Payment received »): never counted as money paid online
  const live = r.payments.filter(p => p.livemode && p.status === 'paid');
  const card = live.filter(p => p.payment_intent), outside = live.filter(p => !p.payment_intent);
  const sum = (l: Pay[]) => l.reduce((a, p) => a + (p.paid_minor ?? p.amount_minor), 0);
  const orders = (n: number) => `${n} ${n === 1 ? loc('order', 'commande') : loc('orders', 'commandes')}`;
  const paidSum = sum(card), refundSum = live.reduce((a, p) => a + p.refunded_minor, 0);
  const asks = r.payments.filter(p => p.status === 'request' && p.ask);
  // the back office's « order request to call back » bar follows at once (admin-delivery.ts), not at its next check
  document.dispatchEvent(new CustomEvent('linore:asks', { detail: asks.length }));
  const state = r.open === 'live' ? loc(`Online payment is open: shoppers pay on Stripe’s page, by ${payMeans('en')}.`, `Le paiement en ligne est ouvert : les clients paient sur la page de Stripe, par ${payMeans('fr')}.`)
    : r.open === 'test' ? loc('Online payment runs in Stripe’s test mode: nothing is charged, and its orders are Stripe test orders that never count as sales.', 'Le paiement en ligne fonctionne en mode test de Stripe : rien n’est prélevé, et ses commandes sont des commandes de test Stripe qui ne comptent jamais comme des ventes.')
    : loc('Online payment is not open yet: the checkout sends an order request, and the team confirms it with the shopper on WhatsApp or by phone and arranges payment.', 'Le paiement en ligne n’est pas encore ouvert : la commande envoie une demande, que l’équipe confirme avec le client sur WhatsApp ou par téléphone en convenant du paiement.');
  const dash = (p: Pay) => p.payment_intent && /^pi_\w+$/.test(p.payment_intent) ? `<a href="https://dashboard.stripe.com/${p.livemode ? '' : 'test/'}payments/${esc(p.payment_intent)}" target="_blank" rel="noopener">${loc('Open in Stripe', 'Ouvrir dans Stripe')}</a>` : '';
  box.innerHTML = `<p class="muted">${esc(state)}</p>
${asks.length ? `<h2>${loc('Order requests to call back', 'Demandes de commande à rappeler')} (${asks.length})</h2><p class="muted">${loc('Call or message the shopper, agree on the payment, choose how they paid, then press « Payment received »: the order goes to the workshop with its parcel and papers, and an order of 120 € or more is archived for 10 years after delivery (Order archive). Nothing is cut before. A request nobody confirms is erased after 30 days.', 'Appelez ou écrivez au client, convenez du paiement, choisissez le moyen de paiement, puis appuyez sur « Paiement reçu » : la commande part à l’atelier avec son colis et ses papiers, et une commande de 120 € ou plus est archivée jusqu’à 10 ans après la livraison (Archive des commandes). Rien n’est coupé avant. Une demande jamais confirmée est effacée après 30 jours.')}</p>${askRows(asks)}<p class="flash" data-ask-said role="status"></p>` : ''}
<section class="kpis">${kpi(loc('Paid online (90 days)', 'Payé en ligne (90 jours)'), esc(eur(paidSum)), orders(card.length))}${outside.length ? kpi(loc('Settled outside the site (90 days)', 'Réglé hors du site (90 jours)'), esc(eur(sum(outside))), orders(outside.length)) : ''}${kpi(loc('Refunded', 'Remboursé'), esc(eur(refundSum)))}${kpi(loc('Disputes', 'Contestations'), String(r.payments.filter(p => p.disputed).length))}</section>
<p class="muted">${loc('Refunds are made in Stripe’s dashboard (open the payment, then Refund). They show here as soon as Stripe sends its notice.', 'Les remboursements se font dans le tableau de bord de Stripe (ouvrir le paiement, puis Rembourser). Ils s’affichent ici dès que Stripe envoie son avis.')}</p>
<p class="flash" data-mail-said role="status"></p>
${table([{ h: loc('Date', 'Date') }, { h: loc('Order', 'Commande') }, { h: loc('State', 'État') }, { h: loc('Amount', 'Montant'), r: true }, { h: loc('Refunded', 'Remboursé'), r: true }, { h: 'Stripe' }, { h: loc('E-mail', 'E-mail') }, { h: loc('Note', 'Note') }],
  r.payments.map(p => [esc(when(p.created_at)), `<strong>${esc(p.number)}</strong>`, payState(p).map(([t, k]) => pill(t, k)).join(' ') + (p.method ? `<br><span class="muted">${esc(payMethodLabel(p.method, alang() === 'fr' ? 'fr' : 'en'))}</span>` : ''), esc(eur(p.paid_minor ?? p.amount_minor)), p.refunded_minor ? esc(eur(p.refunded_minor)) : '', dash(p), mailCell(p), esc(p.note || '')]),
  loc('No payment yet.', 'Aucun paiement pour l’instant.'))}
<p class="muted">${loc('Every order e-mail, with its text and attachments, is on Sent e-mails (Money).', 'Chaque e-mail de commande, avec son texte et ses pièces jointes, est dans E-mails envoyés (Finances).')}</p>`;
  // #/payments/<id>: opened from an order-request notification (worker/team-push.ts): that request is brought into view
  const focus = /^#\/payments\/([\w-]{6,80})$/.exec(location.hash)?.[1];
  const row = focus ? box.querySelector<HTMLElement>(`[data-ask-paid="${CSS.escape(focus)}"]`)?.closest('tr') : null;
  if (row) { row.classList.add('focus'); row.scrollIntoView({ block: 'center' }); }
  box.querySelectorAll<HTMLButtonElement>('[data-mail-send]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    const out = await sendOrderMail(b.dataset.mailSend || '', b.dataset.kind || '', b.dataset.n || '', !!b.dataset.again);
    if (out === false) { b.disabled = false; return; }
    await start(root);
    const said = root.querySelector('[data-mail-said]');
    if (said) said.textContent = out ?? loc('Sent.', 'Envoyé.');
  }));
  box.querySelectorAll<HTMLButtonElement>('[data-ask-paid], [data-ask-cancel]').forEach(b => b.addEventListener('click', async () => {
    const paid = b.hasAttribute('data-ask-paid'), id = b.dataset.askPaid || b.dataset.askCancel || '', n = b.dataset.n || '';
    const said = box.querySelector('[data-ask-said]'), means = paid ? b.closest('tr')?.querySelector<HTMLSelectElement>('[data-ask-means]')?.value || '' : '';
    if (paid && !means) { if (said) said.textContent = loc(`Choose how ${n} was paid first: it is written on the order and on its archived copy.`, `Choisissez d’abord le moyen de paiement de ${n} : il est inscrit sur la commande et sur son exemplaire archivé.`); return; }
    if (!confirm(paid ? loc(`Payment received for ${n} (${meansLabel(means)})? The order goes to the workshop now.`, `Paiement bien reçu pour ${n} (${meansLabel(means)}) ? La commande part à l’atelier maintenant.`)
      : loc(`Cancel the request ${n}? Its contact details are erased.`, `Annuler la demande ${n} ? Ses coordonnées sont effacées.`))) return;
    b.disabled = true;
    try { await api(`/api/admin/payments/${id}/${paid ? 'paid' : 'cancel'}`, { method: 'POST', body: paid ? { means } : {} }, true); await start(root); }
    catch { b.disabled = false; if (said) said.textContent = loc('That did not go through. Check the connection and try again.', 'Cela n’a pas abouti. Vérifiez la connexion et réessayez.'); }
  }));
}

export const PAYMENTS_MODS: [string, string, string][] = [['payments', PAYMENTS_TITLE, 'Accounts']];
export const PAYMENTS_ROUTES: Record<string, () => Page> = { payments: paymentsPage };
