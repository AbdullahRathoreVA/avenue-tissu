// The order archive in the back office (owner only; worker/order-archive.ts): every concluded order of 120 € or more,
// delivery included, kept until 10 years after delivery (Code de la consommation, L213-1, D213-1 and D213-2). The owner
// finds one by its order number or the buyer's e-mail and opens its copy (a PDF) to print it, or to send it to a buyer who
// asks for it, its text copy (every character as typed, another alphabet included), and the terms of sale exactly as the
// buyer's page showed them; and records the day a parcel arrived, from which the 10 years count. Never a staff or
// operations code: admin.ts gives the page to the owner alone, and the server answers the owner only. The list carries no
// address; the copy does. Every sentence is written here in English and in French (loc), like the payments page, so the
// page never depends on the dictionary.
import type { Page } from './admin.ts';
import { esc, eur, pill, table } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import { api } from './live.ts';
import { signInAgain } from './admin-session.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
type Item = { id: string; number: string; paymentNumber: string; concludedAt: string; name: string; email: string; totalMinor: number; means: string; online: boolean;
  shippedAt: string | null; deliveredAt: string | null; keepUntil: string;
  /** the terms of sale the buyer was shown are kept; the days a delivery may be recorded on (Paris): from the conclusion */
  terms?: boolean; firstDay?: string; deliveredDay?: string };
type Sess = { live?: boolean; owner?: boolean };
const session = (): Sess | null => { try { return JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Sess | null; } catch { return null; } };
const day = (iso: string | null) => {
  if (!iso) return '';
  try { return new Intl.DateTimeFormat(alang() === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeZone: 'Europe/Paris' }).format(new Date(iso)); } catch { return iso.slice(0, 10); }
};
// the means the owner chose with « Payment received » (admin-payments.ts), or Stripe's online payment (by card, Apple Pay, Google Pay or PayPal: config/payment-means.ts)
const MEANS: Record<string, [string, string]> = { card: ['Bank card', 'Carte bancaire'], transfer: ['Bank transfer', 'Virement'], paypal: ['PayPal', 'PayPal'], cash: ['Cash', 'Espèces'], other: ['Other', 'Autre'], '': ['Not said', 'Non précisé'] };
const paid = (i: Item) => i.online ? loc('Card, online (Stripe)', 'Carte, en ligne (Stripe)') : `${loc(...(MEANS[i.means] || MEANS['']))} · ${loc('outside the site', 'hors du site')}`;

export const ARCHIVE_TITLE = 'Order archive';
/** Shown with a shopper's erase request in Leads (admin-crm.ts): what stays, and why. */
export const ERASE_NOTE = 'Erase the rest, but an order of 120 € or more stays in the Order archive until 10 years after delivery, as the law requires. Send the buyer a copy if they ask.';

export function archivePage(): Page {
  const s = session();
  if (!s?.live || !s.owner) return { title: ARCHIVE_TITLE, html: signInAgain('owner') };
  return { title: ARCHIVE_TITLE, html: `<div data-archive data-no-tr>
<p class="muted">${loc('Every order of 120 € or more, delivery included, is archived when it is concluded: when Stripe confirms an online payment, or when you press « Payment received » for an order request. Its copy is kept until 10 years after delivery (Code de la consommation, L213-1, D213-1 and D213-2), then deleted by itself; no erase request removes it before. When a buyer asks for their copy, open it here and send it.',
  'Chaque commande de 120 € ou plus, livraison comprise, est archivée quand elle est conclue : quand Stripe confirme un paiement en ligne, ou quand vous appuyez sur « Paiement reçu » pour une demande de commande. Son exemplaire est gardé jusqu’à 10 ans après la livraison (Code de la consommation, L213-1, D213-1 et D213-2), puis supprimé tout seul ; aucune demande d’effacement ne le supprime avant. Quand un acheteur demande sa copie, ouvrez-la ici et envoyez-la-lui.')}</p>
<p class="muted">${loc('Until a delivery day is recorded, a copy is kept 10 years and 90 days after the last hand-over to the carrier. When you know the day a parcel arrived (the carrier’s tracking, or the buyer), record it beside the order: the copy is then kept until 10 years after that day. The PDF prints with standard fonts, so a name or an address in another alphabet shows as « ? » there; the text copy keeps every character. Terms accepted opens the terms of sale exactly as the buyer’s page showed them.',
  'Tant qu’aucun jour de livraison n’est enregistré, une copie est gardée 10 ans et 90 jours après la dernière remise au transporteur. Quand vous connaissez le jour où un colis est arrivé (le suivi du transporteur, ou l’acheteur), enregistrez-le à côté de la commande : la copie est alors gardée jusqu’à 10 ans après ce jour. Le PDF s’imprime avec des polices standard, donc un nom ou une adresse dans un autre alphabet y apparaît en « ? » ; la copie texte garde chaque caractère. CGV acceptées ouvre les conditions générales de vente exactement comme la page de l’acheteur les affichait.')}</p>
<form data-archive-find class="find-form" role="search"><label class="f"><span>${loc('Order number or the buyer’s e-mail', 'Numéro de commande ou e-mail de l’acheteur')}</span><input name="q" type="search" autocomplete="off" spellcheck="false" placeholder="CMD-2612-0001"></label><button class="btn ghost" type="submit">${loc('Search', 'Rechercher')}</button></form>
<div data-archive-list role="status"><p class="muted">${loc('Loading…', 'Chargement…')}</p></div>
</div>`, bind: start };
}

/** The table's rows; `today` (Paris) is the last day a delivery may be recorded on. */
export function archiveRows(items: Item[], today: string) {
  return items.map(i => [
    `<strong>${esc(i.number)}</strong>${i.paymentNumber && i.paymentNumber !== i.number ? `<br><span class="muted">${esc(i.paymentNumber)}</span>` : ''}`,
    esc(day(i.concludedAt)),
    `${esc(i.name)}<br><span class="muted">${esc(i.email)}</span>`,
    esc(eur(i.totalMinor)),
    esc(paid(i)),
    `${i.deliveredAt ? pill(`${loc('Delivered', 'Livrée')} ${day(i.deliveredAt)}`, 'ok') : i.shippedAt ? pill(`${loc('Handed over', 'Remise au transporteur')} ${day(i.shippedAt)}`, 'info') : pill(loc('Not shipped yet', 'Pas encore expédiée'), 'muted')}
<form class="archive-day" data-archive-delivered="${esc(i.id)}"><label><span class="muted">${loc('Day it arrived', 'Jour de l’arrivée')}</span> <input type="date" name="date" required${i.firstDay ? ` min="${esc(i.firstDay)}"` : ''} max="${esc(today)}" value="${esc(i.deliveredDay || '')}"></label> <button class="btn ghost sm" type="submit">${loc('Record delivery', 'Enregistrer la livraison')}</button></form>`,
    esc(day(i.keepUntil)),
    [`<a class="btn ghost sm" href="/api/admin/archive/${encodeURIComponent(i.id)}.pdf" target="_blank" rel="noopener">${loc('Open the copy (PDF)', 'Ouvrir la copie (PDF)')}</a>`,
      `<a class="btn ghost sm" href="/api/admin/archive/${encodeURIComponent(i.id)}.txt">${loc('Text copy', 'Copie texte')}</a>`,
      ...(i.terms ? [`<a class="btn ghost sm" href="/api/admin/archive/${encodeURIComponent(i.id)}/terms" target="_blank" rel="noopener">${loc('Terms accepted', 'CGV acceptées')}</a>`] : [])].join(' '),
  ]);
}

async function start(root: HTMLElement) {
  const form = root.querySelector<HTMLFormElement>('[data-archive-find]'), list = root.querySelector<HTMLElement>('[data-archive-list]');
  if (!form || !list) return;
  const cols = [{ h: loc('Order', 'Commande') }, { h: loc('Concluded', 'Conclue') }, { h: loc('Buyer', 'Acheteur') }, { h: loc('Total', 'Total'), r: true },
    { h: loc('Payment', 'Paiement') }, { h: loc('Delivery', 'Livraison') }, { h: loc('Kept until', 'Gardée jusqu’au') }, { h: '' }];
  let last = '';
  const load = async (q: string) => {
    last = q;
    list.innerHTML = `<p class="muted">${loc('Loading…', 'Chargement…')}</p>`;
    let r: { orders: Item[]; today?: string };
    // a search goes in the body, so a buyer's e-mail never sits in an address
    try { r = await api<{ orders: Item[]; today?: string }>('/api/admin/archive', q ? { method: 'POST', body: { q } } : {}, true); }
    catch (e) {
      list.innerHTML = (e as { status?: number }).status === 401 ? signInAgain('expired') : `<p class="flash bad" role="alert">${loc('The archive could not be loaded. Check the connection and try again.', 'L’archive n’a pas pu être chargée. Vérifiez la connexion et réessayez.')}</p>`;
      return;
    }
    list.innerHTML = `${q ? '' : `<p class="muted">${loc('The 50 latest archived orders.', 'Les 50 dernières commandes archivées.')}</p>`}${table(cols, archiveRows(r.orders, r.today || new Date().toISOString().slice(0, 10)),
      q ? loc('No archived order matches. Type the whole e-mail address, or a part of the order number.', 'Aucune commande archivée ne correspond. Tapez l’adresse e-mail entière, ou une partie du numéro de commande.')
        : loc('No archived order yet.', 'Aucune commande archivée pour l’instant.'))}`;
  };
  form.addEventListener('submit', e => { e.preventDefault(); void load(String(new FormData(form).get('q') || '').trim()); });
  // the day a parcel arrived: recorded (or corrected) for that order, then the list again with its new end
  list.addEventListener('submit', async e => {
    const f = (e.target as HTMLElement | null)?.closest?.('form[data-archive-delivered]') as HTMLFormElement | null;
    if (!f) return;
    e.preventDefault();
    const date = String(new FormData(f).get('date') || ''), btn = f.querySelector('button');
    if (btn) btn.disabled = true;
    try {
      await api(`/api/admin/archive/${encodeURIComponent(f.dataset.archiveDelivered || '')}/delivered`, { method: 'POST', body: { date } }, true);
      await load(last);
    } catch (err) {
      if (btn) btn.disabled = false;
      const status = (err as { status?: number }).status;
      if (status === 401) { list.innerHTML = signInAgain('expired'); return; }
      f.querySelector('.flash')?.remove();
      f.insertAdjacentHTML('beforeend', `<p class="flash bad" role="alert">${status === 400 ? loc('Choose a day between the conclusion of the sale and today.', 'Choisissez un jour entre la conclusion de la vente et aujourd’hui.')
        : loc('The day could not be recorded. Check the connection and try again.', 'Le jour n’a pas pu être enregistré. Vérifiez la connexion et réessayez.')}</p>`);
    }
  });
  await load('');
}

export const ARCHIVE_MODS: [string, string, string][] = [['archive', ARCHIVE_TITLE, 'Accounts']];
export const ARCHIVE_ROUTES: Record<string, () => Page> = { archive: archivePage };
