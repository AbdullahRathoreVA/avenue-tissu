// Sent e-mails in the back office (owner only; worker/order-mail.ts): every e-mail the shop sent or holds about an order:
// the order confirmation (paid by card), the invoice (an order request paid outside the site), the note that an order
// request was received, the shipping e-mail and the review invite. Each with its state (sent, waiting for the mail
// password, failed and why, not sent), searchable by order number, name or e-mail address; View shows the text as sent
// and opens its attachments (the invoice, the terms of sale). Sending is automatic: Send and Resend are only a way back.
// The Payments page shows the same state beside each order (mailCell). Every sentence is written here in English and in
// French (loc), like the payments page, so the page never depends on the dictionary.
import type { Page } from './admin.ts';
import { esc, pill, table } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import { api } from './live.ts';
import { signInAgain } from './admin-session.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
export type MailState = 'waiting' | 'sending' | 'sent' | 'failed' | 'not-sent';
export type MailKind = 'confirmation' | 'invoice' | 'request' | 'shipped' | 'review';
type File = { name: string; type: string; bytes: number };
export type MailLog = { id: string; kind: MailKind; order_id: string; number: string; name: string | null; to: string | null; subject: string; files: File[]; state: MailState; reason: string | null;
  unconfirmed: boolean; mailer?: boolean; created_at: string; sent_at: string | null; by: string; body?: string | null };
type Sess = { live?: boolean; owner?: boolean };
const session = (): Sess | null => { try { return JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Sess | null; } catch { return null; } };
const when = (iso: string | null) => { if (!iso) return ''; try { return new Intl.DateTimeFormat(alang() === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso)); } catch { return iso.slice(0, 16); } };
export const MAILS_TITLE = 'Sent e-mails';

const KIND: Record<MailKind, [string, string]> = {
  confirmation: ['Order confirmation', 'Confirmation de commande'], invoice: ['Invoice', 'Facture'], request: ['Request received', 'Demande reçue'],
  shipped: ['Shipping e-mail', 'E-mail d’expédition'], review: ['Review invite', 'Invitation à un avis'],
};
export const kindText = (k: string) => loc(...(KIND[k as MailKind] || [k, k]));
// the server's reasons (worker/order-mail.ts) in French; a mail server's own answer stays as it came
const REASONS: [RegExp, string][] = [
  [/^no e-mail address on this order$/, 'pas d’adresse e-mail sur cette commande'],
  [/^not sent by itself: more than (\d+) days after the order$/, 'pas envoyé de lui-même : plus de $1 jours après la commande'],
  [/^not sent by itself: more than (\d+) days after the request$/, 'pas envoyé de lui-même : plus de $1 jours après la demande'],
  [/^not sent: the request was confirmed, cancelled or closed before it could go$/, 'pas envoyé : la demande a été confirmée, annulée ou close avant de partir'],
  [/^not sent by itself: the payment was refunded or disputed in Stripe; check the order before sending it by hand$/, 'pas envoyé de lui-même : le paiement a été remboursé ou contesté dans Stripe ; vérifiez la commande avant de l’envoyer vous-même'],
  [/^the order is no longer among the payments$/, 'la commande n’est plus parmi les paiements'],
  [/^the request no longer holds its details$/, 'la demande n’a plus ses détails'],
  [/^the order has no parcel \(paid without a basket kept\): write to the buyer by hand$/, 'la commande n’a pas de colis (payée sans panier gardé) : écrivez vous-même à l’acheteur'],
  [/^the order has no parcel$/, 'la commande n’a pas de colis'],
  [/^the address was erased$/, 'l’adresse a été effacée'],
  [/^the parcel holds no bill$/, 'le colis n’a pas de facture'],
  [/^the amount paid differs from the bill: check the order, then send it by hand$/, 'le montant payé diffère de la facture : vérifiez la commande, puis envoyez l’e-mail vous-même'],
  [/^the exact text of the terms of sale accepted \((.*)\) is not kept here: write to the buyer by hand$/, 'le texte exact des CGV acceptées ($1) n’est pas gardé ici : écrivez vous-même à l’acheteur'],
  [/^the text of the terms of sale accepted is no longer kept$/, 'le texte des CGV acceptées n’est plus gardé'],
  [/^the terms of sale kept have no withdrawal section$/, 'les CGV gardées n’ont pas de section sur la rétractation'],
  [/^the invoice could not be made: (.*)$/, 'la facture n’a pas pu être faite : $1'],
  [/^This address cannot be used in an e-mail\.$/, 'Cette adresse ne peut pas servir dans un e-mail.'],
  [/^The e-mail could not be put together \(a header or an attachment was refused\)\.$/, 'L’e-mail n’a pas pu être assemblé (un en-tête ou une pièce jointe a été refusé).'],
  [/^not sent: more than 7 days after the hand-over$/, 'pas envoyé : plus de 7 jours après la remise au transporteur'],
  [/^not sent: the buyer refused review invites$/, 'pas envoyé : l’acheteur a refusé les invitations à donner un avis'],
  [/^not sent: the invite ended before it could go$/, 'pas envoyé : l’invitation a pris fin avant de partir'],
];
export function reasonText(r: string | null | undefined): string {
  if (!r) return '';
  if (alang() !== 'fr') return r;
  for (const [re, fr] of REASONS) if (re.test(r)) return r.replace(re, fr);
  return r;
}
/** An e-mail's state in words, with its reason; `mailer`: the mail password is set (else a waiting e-mail waits for it). */
export function stateText(m: { state: MailState; reason: string | null; unconfirmed: boolean; mailer?: boolean; sentAt?: string | null; sent_at?: string | null }): string {
  const at = m.sentAt ?? m.sent_at ?? null, why = m.reason && m.state !== 'sent' ? `<br><span class="muted">${esc(reasonText(m.reason))}</span>` : '';
  if (m.state === 'sent') return pill(`${loc('Sent', 'Envoyé')} ${when(at)}`, m.unconfirmed ? 'warn' : 'ok')
    + (m.unconfirmed ? `<br><span class="muted">${loc('Zoho did not confirm: check the Sent folder of support@ before sending it again.', 'Zoho n’a pas confirmé : vérifiez le dossier Envoyés de support@ avant de le renvoyer.')}</span>` : '');
  if (m.state === 'waiting') return (m.mailer === false ? pill(loc('Waiting for the mail password', 'En attente du mot de passe de messagerie'), 'warn') : pill(loc('Waiting to go', 'En attente d’envoi'), 'info')) + why;
  if (m.state === 'sending') return pill(loc('Going now', 'Envoi en cours'), 'info');
  if (m.state === 'failed') return pill(loc('Failed', 'Échec'), 'bad') + why;
  return pill(loc('Not sent', 'Non envoyé'), 'muted') + why;
}
/** Send (or send again) an order's e-mail, after the owner says yes; the message to show, or null when it went. */
export async function sendOrderMail(order: string, kind: string, number: string, again: boolean): Promise<string | null | false> {
  const what = `${kindText(kind)} ${number}`;
  if (!confirm(again ? loc(`Send ${what} to the buyer once more? They get a second copy.`, `Renvoyer ${what} à l’acheteur ? Il en reçoit une deuxième copie.`)
    : loc(`Send ${what} to the buyer now?`, `Envoyer ${what} à l’acheteur maintenant ?`))) return false;
  try {
    const r = await api<{ ok: boolean; mail?: MailLog | null }>('/api/admin/mails/send', { method: 'POST', body: { order, kind } }, true);
    if (r.ok) return null;
    return r.mail ? `${loc('Not sent', 'Non envoyé')}: ${reasonText(r.mail.reason) || loc('the mail server refused it; it is tried again later', 'le serveur de messagerie l’a refusé ; il sera réessayé plus tard')}` : loc('Not sent.', 'Non envoyé.');
  } catch (e) {
    const err = e as { status?: number; message?: string };
    if (err.status === 401) return loc('Your session ended: sign in again.', 'Votre session a expiré : reconnectez-vous.');
    if (err.message === 'mailer') return loc('The mail password is not set yet: the e-mail waits and goes by itself once it is.', 'Le mot de passe de messagerie n’est pas encore réglé : l’e-mail attend et part tout seul dès qu’il l’est.');
    if (err.message === 'just sent') return loc('This e-mail was sent less than a minute ago.', 'Cet e-mail est parti il y a moins d’une minute.');
    if (err.message === 'busy') return loc('This e-mail is being sent right now.', 'Cet e-mail est en cours d’envoi.');
    if (err.status === 404) return loc('This order has no such e-mail (a test order, or not paid).', 'Cette commande n’a pas cet e-mail (commande de test, ou non payée).');
    return loc('That did not go through. Check the connection and try again.', 'Cela n’a pas abouti. Vérifiez la connexion et réessayez.');
  }
}
const sendable = (m: MailLog) => m.id.startsWith('om_') && m.state !== 'sending' && !!m.to;
const sendBtn = (m: MailLog) => sendable(m) ? `<button type="button" class="btn sm" data-mail-send="${esc(m.order_id)}" data-kind="${esc(m.kind)}" data-n="${esc(m.number)}" data-again="${m.state === 'sent' ? '1' : ''}">${m.state === 'sent' ? loc('Resend', 'Renvoyer') : loc('Send', 'Envoyer')}</button>` : '';
const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} ${loc('KB', 'Ko')}`;
const fileLinks = (m: MailLog) => m.files.map((f, i) => `<a href="/api/admin/mails/${encodeURIComponent(m.id)}/files/${i}" target="_blank" rel="noopener">${esc(f.name)}</a> <span class="muted">(${kb(f.bytes)})</span>`).join('<br>');

/** The list's rows. */
export function mailRows(list: MailLog[]) {
  return list.map(m => [
    esc(when(m.created_at)),
    `<strong>${esc(m.number)}</strong>`,
    esc(kindText(m.kind)),
    `${m.name ? `${esc(m.name)}<br>` : ''}<span class="muted">${esc(m.to || loc('(address erased)', '(adresse effacée)'))}</span>`,
    esc(m.subject),
    stateText(m),
    fileLinks(m),
    `<button type="button" class="btn ghost sm" data-mail-view="${esc(m.id)}">${loc('View', 'Voir')}</button> ${sendBtn(m)}`,
  ]);
}

export function mailsPage(): Page {
  const s = session();
  if (!s?.live || !s.owner) return { title: MAILS_TITLE, html: signInAgain('owner') };
  return { title: MAILS_TITLE, html: `<div data-mails data-no-tr>
<p class="muted">${loc('Every e-mail the shop sends about an order goes by itself from support@avenuetissu.com: the order confirmation with the invoice and the terms of sale (PDF), the note that an order request was received, the invoice once you press « Payment received », the shipping e-mail and the review invite. Send and Resend are only a way back.',
  'Chaque e-mail que la boutique envoie au sujet d’une commande part tout seul de support@avenuetissu.com : la confirmation de commande avec la facture et les conditions générales de vente (PDF), le mot disant qu’une demande de commande est bien reçue, la facture dès que vous appuyez sur « Paiement reçu », l’e-mail d’expédition et l’invitation à un avis. Envoyer et Renvoyer ne servent qu’en secours.')}</p>
<p data-mails-mailer class="muted"></p>
<form data-mails-find class="find-form" role="search"><label class="f"><span>${loc('Order number, name or e-mail address', 'Numéro de commande, nom ou adresse e-mail')}</span><input name="q" type="search" maxlength="120" autocomplete="off"></label> <button class="btn" type="submit">${loc('Search', 'Rechercher')}</button></form>
<p class="flash" data-mails-said role="status"></p>
<div data-mails-list><p class="muted">${loc('Loading…', 'Chargement…')}</p></div>
<div data-mails-view></div>
</div>`, bind: start };
}

async function start(root: HTMLElement) {
  const form = root.querySelector<HTMLFormElement>('[data-mails-find]'), list = root.querySelector<HTMLElement>('[data-mails-list]'), view = root.querySelector<HTMLElement>('[data-mails-view]');
  const said = root.querySelector<HTMLElement>('[data-mails-said]'), mailerLine = root.querySelector<HTMLElement>('[data-mails-mailer]');
  if (!form || !list || !view) return;
  const cols = [{ h: loc('Date', 'Date') }, { h: loc('Order', 'Commande') }, { h: loc('E-mail', 'E-mail') }, { h: loc('To', 'Destinataire') }, { h: loc('Subject', 'Objet') }, { h: loc('State', 'État') }, { h: loc('Attachments', 'Pièces jointes') }, { h: '' }];
  let last = '';
  const load = async (q: string) => {
    last = q;
    list.innerHTML = `<p class="muted">${loc('Loading…', 'Chargement…')}</p>`;
    let r: { mailer: boolean; mails: MailLog[] };
    // a search goes in the body, so a buyer's name or e-mail never sits in an address
    try { r = await api<{ mailer: boolean; mails: MailLog[] }>('/api/admin/mails', q ? { method: 'POST', body: { q } } : {}, true); }
    catch (e) {
      list.innerHTML = (e as { status?: number }).status === 401 ? signInAgain('expired') : `<p class="flash bad" role="alert">${loc('The e-mails could not be loaded. Check the connection and try again.', 'Les e-mails n’ont pas pu être chargés. Vérifiez la connexion et réessayez.')}</p>`;
      return;
    }
    if (mailerLine) mailerLine.innerHTML = r.mailer ? pill(loc('The mail password is set: e-mails go by themselves.', 'Le mot de passe de messagerie est réglé : les e-mails partent tout seuls.'), 'ok')
      : pill(loc('The mail password is not set yet: e-mails wait, and those of the last 14 days go by themselves once it is set.', 'Le mot de passe de messagerie n’est pas encore réglé : les e-mails attendent, et ceux des 14 derniers jours partent tout seuls dès qu’il l’est.'), 'warn');
    list.innerHTML = `${q ? '' : `<p class="muted">${loc('The latest e-mails.', 'Les derniers e-mails.')}</p>`}${table(cols, mailRows(r.mails), q ? loc('No e-mail found.', 'Aucun e-mail trouvé.') : loc('No e-mail yet.', 'Aucun e-mail pour l’instant.'))}`;
    list.querySelectorAll<HTMLButtonElement>('[data-mail-view]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.mailView || '';
      view.innerHTML = `<p class="muted">${loc('Loading…', 'Chargement…')}</p>`;
      try {
        const { mail: m } = await api<{ mail: MailLog }>(`/api/admin/mails/${encodeURIComponent(id)}`, {}, true);
        view.innerHTML = `<h2>${esc(m.subject)}</h2>
<p class="muted">${esc(kindText(m.kind))} · ${esc(m.number)} · ${esc(m.to || '')} · ${stateText(m)}</p>
${m.files.length ? `<p>${loc('Attachments', 'Pièces jointes')}: ${fileLinks(m)}</p>` : ''}
${m.body ? `<pre class="mail-text">${esc(m.body)}</pre>` : `<p class="muted">${m.kind === 'review' ? loc('Its text holds the buyer’s own review links, so it is not kept readable.', 'Son texte contient les liens d’avis de l’acheteur : il n’est pas gardé lisible.') : m.state === 'sent' ? loc('The text is no longer kept (erased with the address).', 'Le texte n’est plus gardé (effacé avec l’adresse).') : loc('The text is written when the e-mail goes.', 'Le texte est écrit quand l’e-mail part.')}</p>`}`;
        view.scrollIntoView({ block: 'nearest' });
      } catch { view.innerHTML = `<p class="flash bad" role="alert">${loc('This e-mail could not be opened.', 'Cet e-mail n’a pas pu être ouvert.')}</p>`; }
    }));
    list.querySelectorAll<HTMLButtonElement>('[data-mail-send]').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      const out = await sendOrderMail(b.dataset.mailSend || '', b.dataset.kind || '', b.dataset.n || '', !!b.dataset.again);
      if (out === false) { b.disabled = false; return; }
      if (said) said.textContent = out ?? loc('Sent.', 'Envoyé.');
      await load(last);
    }));
  };
  form.addEventListener('submit', e => { e.preventDefault(); void load(String(new FormData(form).get('q') || '').trim()); });
  await load('');
}

export const MAILS_MODS: [string, string, string][] = [['mails', MAILS_TITLE, 'Accounts']];
export const MAILS_ROUTES: Record<string, () => Page> = { mails: mailsPage };
