// Invoices and ledgers in the back office (Project Omega, package A, steps A5 to A7), live from the server so every
// device shows the same figures (src/worker/accounts.ts):
// - the owner's account: what the shop earned, what the owner paid or took, what the shop owes the owner (or the
//   other way round when the balance is negative). An entry is never edited: "Cancel" writes a reversal.
//   One owner since 19 December 2026: no names to give and no split of the result.
// - invoices: one per order, numbered AT-YYYY-NNNN, printed in French or English from what was kept.
// - the sales and VAT ledger: one line per month and per rate (HT, TVA, TTC).
// - one button gives everything as an Excel workbook in the brand's colours.
// Every sentence is written here in English and in French (loc), so the page never depends on the dictionary.
import type { Page } from './admin.ts';
import { esc, eur, kpi, pill, table } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import { api } from './live.ts';
import { signInAgain } from './admin-session.ts';
import { BRAND, isTodo } from '../config/brand.ts';
import type { Entry, EntryKind, ExpenseCategory, LedgerSettings, MonthRow, Summary } from '../core/ledger.ts';
import { EXPENSE_CATEGORIES, liveEntries } from '../core/ledger.ts';
import type { ProductProfit } from '../core/ledger.ts';
import { bindExamplePapers, examplePapersHtml } from './admin-items.ts';
import type { VatMonth } from '../core/vat.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
type Inv = { number: string; series: string; day: string; orderId: string; orderNumber: string; htMinor: number; vatMinor: number; ttcMinor: number; vatBp: number; buyer: string; payment: string };
type Ord = { id: string; number: string; day: string; name: string; demo: boolean; totalMinor: number };
type Acc = { settings: LedgerSettings; entries: Entry[]; summary: Summary; monthly: MonthRow[]; vat: VatMonth[]; invoices: Inv[]; orders: Ord[]; products?: ProductProfit[]; today: string };
type Sess = { live?: boolean; owner?: boolean };
const session = (): Sess | null => { try { return JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Sess | null; } catch { return null; } };

export const ACCOUNTS_TITLE = 'Invoices and ledgers';
// a transfer is an entry kept from before 19 December 2026 (money between the two people who are the one owner now): it moves no figure
const KIND = (k: EntryKind) => ({ purchase: loc('Cloth purchase', 'Achat de tissu'), sale: loc('Sale (invoice)', 'Vente (facture)'), expense: loc('Expense', 'Dépense'), transfer: loc('Internal transfer (no effect)', 'Virement interne (sans effet)'), withdrawal: loc('Withdrawal', 'Retrait'), reversal: loc('Cancellation', 'Annulation') }[k]);
const CAT = (c: ExpenseCategory) => ({ 'meta-ads': loc('Meta Ads (Facebook, Instagram)', 'Meta Ads (Facebook, Instagram)'), 'google-ads': loc('Google Ads', 'Google Ads'), advertising: loc('Other advertising', 'Autre publicité'), packaging: loc('Packaging', 'Emballage'), postage: loc('Delivery and postage', 'Livraison et affranchissement'), software: loc('Software and subscriptions', 'Logiciels et abonnements'), other: loc('Other', 'Autre') }[c]);
const PAY = (p: string) => ({ card: loc('Bank card', 'Carte bancaire'), transfer: loc('Bank transfer', 'Virement'), paypal: 'PayPal', cash: loc('Cash', 'Espèces'), other: loc('Other', 'Autre'), '': loc('Not said', 'Non précisé') } as Record<string, string>)[p] ?? p;
const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const month = (m: string) => { try { return new Intl.DateTimeFormat(alang() === 'fr' ? 'fr-FR' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`)); } catch { return m; } };
const rate = (bp: number) => `${String(bp / 100).replace('.', alang() === 'fr' ? ',' : '.')} %`;
/** "12,50" or "12.50" or "1 250" typed by a person, in cents; NaN when it is not an amount. */
export const cents = (v: string) => { const s = v.replace(/[\s€]/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };
/** An amount; a zero is written without a sign (a withdrawal of nothing is 0,00 €, not -0,00 €). */
const money = (minor: number) => `<span class="${minor < 0 ? 'neg' : ''}">${esc(eur(minor || 0))}</span>`;

export function accountsPage(): Page {
  const s = session();
  if (!s?.live || !s.owner) return { title: ACCOUNTS_TITLE, html: signInAgain('owner') };
  return { title: ACCOUNTS_TITLE, html: `<div data-acc data-no-tr><p class="muted">${loc('Loading…', 'Chargement…')}</p></div>`, bind: start };
}

let tab: 'account' | 'profit' | 'invoices' | 'vat' | 'settings' | 'examples' = 'account';
function start(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-acc]')!, call = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, true);
  let a: Acc | null = null, msg = '', busy = false;
  bindExamplePapers(box);   // « Voir un exemple » (Abdullah, 20 Dec 2026): the four staff examples, also in Help and Item numbers
  const say = (text: string, ok = true) => { msg = `<p class="flash ${ok ? 'ok' : 'bad'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</p>`; };
  const who = (p: Entry['payer']) => p === 'owner' ? loc('The owner', 'Le propriétaire') : p === 'shop' ? loc('The shop', 'La boutique') : '—';
  const owes = () => {
    const v = a!.summary.owner.balanceMinor;
    return v > 0 ? loc('the shop owes the owner this amount', 'la boutique doit cette somme au propriétaire') : v < 0 ? loc('the owner owes the shop this amount', 'le propriétaire doit cette somme à la boutique') : loc('settled', 'à l’équilibre');
  };

  // ---------- the owner's account ----------
  const account = () => {
    const A = a!, S = A.summary, O = S.owner, gone = new Set(A.entries.filter(e => e.kind === 'reversal' && e.ref).map(e => e.ref!)), byId = new Map(A.entries.map(e => [e.id, e]));
    const rows = [...A.entries].reverse().map(e => {
      const target = e.kind === 'reversal' && e.ref ? byId.get(e.ref) : null, off = gone.has(e.id);
      const what = e.kind === 'reversal' ? `${KIND('reversal')}${target ? ` · ${esc(KIND(target.kind))} ${esc(day(target.day))}` : ''}` : `${esc(KIND(e.kind))}${e.category ? ` · ${esc(CAT(e.category))}` : ''}`;
      const whoText = e.kind === 'sale' || e.kind === 'reversal' || e.kind === 'transfer' ? '—' : esc(who(e.payer));
      const note = [e.kind === 'sale' && e.ref ? e.ref : '', e.kind === 'sale' ? `${loc('cost of the metres', 'coût des mètres')} ${eur(e.cogsMinor || 0)}` : '', e.note || ''].filter(Boolean).map(esc).join(' · ');
      const action = off ? pill(loc('Cancelled', 'Annulée'), 'muted') : e.kind === 'reversal' || e.kind === 'sale' ? '' : `<button type="button" class="btn ghost sm" data-reverse="${esc(e.id)}" data-what="${esc(`${KIND(e.kind)} ${day(e.day)} ${eur(e.amountMinor)}`)}">${loc('Cancel', 'Annuler')}</button>`;
      return [esc(day(e.day)), off || e.kind === 'reversal' ? `<span class="struck">${what}</span>` : what, whoText, off || e.kind === 'reversal' ? `<span class="struck">${esc(eur(e.amountMinor))}</span>` : esc(eur(e.amountMinor)), note, action];
    });
    return `<div class="grid2">
<form class="panel form" data-entry><h2>${loc('Add an entry', 'Ajouter une écriture')}</h2>
<p class="muted">${loc('Sales are entered by their invoices. Here you add what was bought, what was spent and what the owner took out of the shop.', 'Les ventes entrent par leurs factures. Ici, vous ajoutez ce qui a été acheté, ce qui a été dépensé et ce que le propriétaire a retiré de la boutique.')}</p>
<div class="cols">
<label class="f"><span>${loc('What', 'Quoi')}</span><select name="kind">${(['purchase', 'expense', 'withdrawal'] as EntryKind[]).map(k => `<option value="${k}">${esc(KIND(k))}</option>`).join('')}</select></label>
<label class="f"><span>${loc('Date', 'Date')}</span><input type="date" name="day" value="${esc(A.today)}" max="${esc(A.today)}" required></label>
<label class="f"><span>${loc('Amount (€)', 'Montant (€)')}</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0,00" required pattern="\\s*\\d[\\d\\s]*([.,]\\d{1,2})?\\s*€?\\s*"></label>
<label class="f" data-who><span>${loc('Who paid', 'Qui a payé')}</span><select name="payer"><option value="owner">${loc('The owner (out of pocket)', 'Le propriétaire (de sa poche)')}</option><option value="shop">${loc('The shop', 'La boutique')}</option></select></label>
<label class="f" data-cat hidden><span>${loc('Kind of expense', 'Type de dépense')}</span><select name="category">${EXPENSE_CATEGORIES.map(c => `<option value="${c}">${esc(CAT(c))}</option>`).join('')}</select></label>
</div>
<label class="f"><span>${loc('Note (optional)', 'Note (facultatif)')}</span><input name="note" maxlength="200" placeholder="${esc(loc('e.g. delivery of order CMD-2612-0001', 'ex. : livraison de la commande CMD-2612-0001'))}"></label>
<p><button class="btn">${loc('Add the entry', 'Ajouter l’écriture')}</button></p></form>
<section class="panel"><h2>${loc('Owner’s balance', 'Solde du propriétaire')}</h2>
${table([{ h: '' }, { h: loc('Amount', 'Montant'), r: true }], [
    [esc(loc('Paid out of pocket (purchases, expenses)', 'Payé de sa poche (achats, dépenses)')), money(O.paidInMinor)],
    [esc(loc('Result', 'Résultat')), money(S.resultMinor)],
    [esc(loc('Taken out of the shop', 'Retiré de la boutique')), money(-O.withdrawnMinor)],
    [`<strong>${esc(loc('Balance', 'Solde'))}</strong>`, `<strong>${money(O.balanceMinor)}</strong>`],
  ])}
<p class="muted">${loc('Result = sales excl. VAT − cost of the metres sold − expenses; all of it is the owner’s. A positive balance: the shop owes the owner. A negative balance: the owner owes the shop.', 'Résultat = ventes HT − coût des mètres vendus − dépenses ; il revient entièrement au propriétaire. Solde positif : la boutique doit au propriétaire. Solde négatif : le propriétaire doit à la boutique.')}</p></section></div>
<section class="panel"><h2>${loc('Entries', 'Écritures')} (${A.entries.length})</h2>
<p class="muted">${loc('An entry is never changed or deleted. “Cancel” adds a cancellation dated today; both lines stay visible.', 'Une écriture n’est jamais modifiée ni supprimée. « Annuler » ajoute une annulation datée d’aujourd’hui ; les deux lignes restent visibles.')}${A.settings.closedThrough ? ` ${loc('Closed through', 'Clôturé jusqu’à')} ${esc(month(A.settings.closedThrough))}.` : ''}</p>
${table([{ h: loc('Date', 'Date') }, { h: loc('What', 'Quoi') }, { h: loc('Who', 'Qui') }, { h: loc('Amount', 'Montant'), r: true }, { h: loc('Note', 'Note') }, { h: '' }], rows, loc('No entry yet. Start with the cloth already bought.', 'Aucune écriture pour l’instant. Commencez par le tissu déjà acheté.'))}</section>
<section class="panel"><h2>${loc('Month by month', 'Mois par mois')}</h2>
${table([{ h: loc('Month', 'Mois') }, { h: loc('Sales excl. VAT', 'Ventes HT'), r: true }, { h: loc('Cost of the metres sold', 'Coût des mètres vendus'), r: true }, { h: loc('Expenses', 'Dépenses'), r: true }, { h: loc('Result', 'Résultat'), r: true }, { h: loc('Owner’s balance at month end', 'Solde du propriétaire en fin de mois'), r: true }],
    [...A.monthly].reverse().map(m => [esc(month(m.month)), money(m.salesMinor), money(m.cogsMinor), money(m.expensesMinor), money(m.resultMinor), money(m.balanceMinor)]), loc('Nothing yet.', 'Rien pour l’instant.'))}</section>`;
  };

  // ---------- invoices ----------
  const invoices = () => {
    const A = a!;
    const payOpts = ['', 'card', 'transfer', 'paypal', 'cash', 'other'].map(p => `<option value="${p}">${esc(PAY(p))}</option>`).join('');
    return `
<section class="panel"><h2>${loc('Orders without an invoice', 'Commandes sans facture')} (${A.orders.length})</h2>
<p class="muted">${loc('An invoice number is given once, in order, and never changes. Choose how the order was paid first. Stripe test orders (paid with a Stripe test key, no money) get a number that starts with DEMO: they never use a real number and are not counted in the ledgers.', 'Un numéro de facture est donné une seule fois, dans l’ordre, et ne change jamais. Choisissez d’abord comment la commande a été payée. Les commandes de test Stripe (payées avec une clé de test Stripe, sans argent) reçoivent un numéro qui commence par DEMO : elles ne prennent jamais un vrai numéro et ne comptent pas dans les comptes.')}</p>
${table([{ h: loc('Order', 'Commande') }, { h: loc('Date', 'Date') }, { h: loc('Customer', 'Client') }, { h: loc('Total incl. VAT', 'Total TTC'), r: true }, { h: loc('Paid by', 'Payé par') }, { h: '' }],
    A.orders.map(o => [`${esc(o.number)} ${o.demo ? pill(loc('Stripe test', 'Test Stripe'), 'muted') : ''}`, esc(day(o.day)), o.name ? esc(o.name) : `<span class="muted">${loc('address erased', 'adresse effacée')}</span>`, esc(eur(o.totalMinor)),
      o.name ? `<select aria-label="${loc('Paid by', 'Payé par')} ${esc(o.number)}" data-pay="${esc(o.id)}">${payOpts}</select>` : '', o.name ? `<button type="button" class="btn sm" data-issue="${esc(o.id)}">${loc('Make the invoice', 'Faire la facture')}</button>` : '']),
    loc('Every order has its invoice.', 'Chaque commande a sa facture.'))}</section>
<section class="panel"><h2>${loc('Invoices', 'Factures')} (${A.invoices.length})</h2>
${table([{ h: loc('Number', 'Numéro') }, { h: loc('Date', 'Date') }, { h: loc('Order', 'Commande') }, { h: loc('Customer', 'Client') }, { h: loc('Total excl. VAT', 'Total HT'), r: true }, { h: loc('VAT', 'TVA'), r: true }, { h: loc('Total incl. VAT', 'Total TTC'), r: true }, { h: loc('Paid by', 'Payé par') }, { h: 'PDF' }],
    A.invoices.map(i => [`<strong>${esc(i.number)}</strong>`, esc(day(i.day)), esc(i.orderNumber), esc(i.buyer), esc(eur(i.htMinor)), esc(eur(i.vatMinor)), esc(eur(i.ttcMinor)), esc(PAY(i.payment)),
      `<a class="btn ghost sm" href="/api/admin/invoices/${esc(i.number)}.pdf" target="_blank" rel="noopener">FR</a> <a class="btn ghost sm" href="/api/admin/invoices/${esc(i.number)}.pdf?lang=en" target="_blank" rel="noopener">EN</a>`]),
    loc('No invoice yet.', 'Aucune facture pour l’instant.'))}</section>`;
  };

  // ---------- sales and VAT ----------
  const vat = () => {
    const A = a!, t = A.vat.reduce((s, m) => ({ n: s.n + m.invoices, ht: s.ht + m.htMinor, vat: s.vat + m.vatMinor, ttc: s.ttc + m.ttcMinor }), { n: 0, ht: 0, vat: 0, ttc: 0 });
    return `<section class="panel"><h2>${loc('Sales and VAT, month by month', 'Ventes et TVA, mois par mois')}</h2>
<p class="muted">${loc('One line per month and per VAT rate, from the real invoices (Stripe test invoices are left out). Total excl. VAT + VAT = total incl. VAT, to the cent.', 'Une ligne par mois et par taux de TVA, d’après les vraies factures (les factures de test Stripe n’y sont pas). Total HT + TVA = total TTC, au centime près.')}</p>
${table([{ h: loc('Month', 'Mois') }, { h: loc('VAT rate', 'Taux de TVA'), r: true }, { h: loc('Invoices', 'Factures'), r: true }, { h: loc('Total excl. VAT', 'Total HT'), r: true }, { h: loc('VAT', 'TVA'), r: true }, { h: loc('Total incl. VAT', 'Total TTC'), r: true }],
    [...[...A.vat].reverse().map(m => [esc(month(m.month)), rate(m.vatBp), String(m.invoices), esc(eur(m.htMinor)), esc(eur(m.vatMinor)), esc(eur(m.ttcMinor))]),
      ...(A.vat.length > 1 ? [[`<strong>${loc('Total', 'Total')}</strong>`, '', `<strong>${t.n}</strong>`, `<strong>${esc(eur(t.ht))}</strong>`, `<strong>${esc(eur(t.vat))}</strong>`, `<strong>${esc(eur(t.ttc))}</strong>`]] : [])],
    loc('No real invoice yet: the table fills itself with the first one.', 'Aucune vraie facture pour l’instant : le tableau se remplit tout seul dès la première.'))}
<p class="muted">${loc('New invoices use the rate', 'Les nouvelles factures utilisent le taux de')} ${rate(A.settings.vatBp)}. ${loc('Which rate applies to customers in the other EU countries is your accountant’s decision.', 'Le taux à appliquer aux clients des autres pays de l’UE est une décision de votre expert-comptable.')}</p></section>`;
  };

  // ---------- settings ----------
  const settings = () => {
    const A = a!, st = A.settings, last = new Date(Date.UTC(Number(A.today.slice(0, 4)), Number(A.today.slice(5, 7)) - 1, 0)).toISOString().slice(0, 7);
    return `<div class="grid2"><form class="panel form" data-acc-settings><h2>${loc('VAT rate', 'Taux de TVA')}</h2>
<label class="f"><span>${loc('VAT rate of new invoices (%)', 'Taux de TVA des nouvelles factures (%)')}</span><input name="vat" type="number" min="0" max="30" step="0.1" value="${st.vatBp / 100}" required></label>
<p class="muted">${loc('Invoices already made keep their VAT rate.', 'Les factures déjà faites gardent leur taux de TVA.')}</p>
<p><button class="btn">${loc('Save', 'Enregistrer')}</button></p></form>
<form class="panel form" data-close><h2>${loc('Close a month', 'Clôturer un mois')}</h2>
<p class="muted">${st.closedThrough ? `${loc('Closed through', 'Clôturé jusqu’à')} <strong>${esc(month(st.closedThrough))}</strong>. ` : ''}${loc('A closed month refuses new entries: its figures no longer move. Only a finished month can be closed, and a closed month is not reopened. A mistake found later is cancelled with an entry dated today.', 'Un mois clôturé refuse les nouvelles écritures : ses chiffres ne bougent plus. Seul un mois terminé peut être clôturé, et un mois clôturé n’est pas rouvert. Une erreur trouvée plus tard s’annule par une écriture datée d’aujourd’hui.')}</p>
<label class="f"><span>${loc('Month to close (this month and the ones before)', 'Mois à clôturer (ce mois et les précédents)')}</span><input type="month" name="month" max="${last}"${st.closedThrough ? ` min="${esc(st.closedThrough)}"` : ''} value="${last}" required></label>
<p><button class="btn ghost warn">${loc('Close this month', 'Clôturer ce mois')}</button></p></form></div>`;
  };

  // « Bénéfice » (Abdullah, 20 Dec 2026): the result line by line, then what each sale earned (its price excl. VAT − the purchase price of its metres)
  const profit = () => {
    const S = a!.summary, sales = liveEntries(a!.entries).filter(e => e.kind === 'sale').sort((x, y) => y.day.localeCompare(x.day)), prods = a!.products || [];
    return `<section class="panel"><h2>${loc('Profit, all of it', 'Bénéfice, tout compris')}</h2>
${table([{ h: '' }, { h: loc('Amount', 'Montant'), r: true }], [
      [esc(loc('Sales excl. VAT', 'Ventes HT')), money(S.salesMinor)],
      [esc(loc('− purchase price of the metres sold', '− prix d’achat des mètres vendus')), money(S.cogsMinor)],
      [`<b>${esc(loc('= Gross profit', '= Marge brute'))}</b>`, money(S.salesMinor - S.cogsMinor)],
      ...EXPENSE_CATEGORIES.filter(c => S.expenses[c]).map(c => [esc(`− ${CAT(c)}`), money(S.expenses[c])]),
      [`<b>${esc(loc('= Net profit', '= Bénéfice net'))}</b>`, money(S.resultMinor)]])}
<p class="muted">${loc('Delivery paid for a parcel, Meta Ads, Google Ads or any other cost: Owner’s account → Expense. The delivery paid for a parcel is typed on the Hand-over page, next to the parcel: it comes here by itself with its order number.', 'Livraison payée pour un colis, Meta Ads, Google Ads ou toute autre dépense : Compte du propriétaire → Dépense. La livraison payée pour un colis se saisit sur la page Remise au transporteur, à côté du colis : elle arrive ici toute seule avec son numéro de commande.')}</p></section>
<section class="panel"><h2>${loc('Profit on each product', 'Bénéfice par produit')}</h2>
${prods.length ? table([{ h: loc('Item', 'Article') }, { h: loc('Product', 'Produit') }, { h: loc('Sold', 'Vendu'), r: true }, { h: loc('Sales excl. VAT', 'Ventes HT'), r: true }, { h: loc('Purchase price', 'Prix d’achat'), r: true }, { h: loc('Profit', 'Bénéfice'), r: true }, { h: '%', r: true }],
      prods.map(p => [esc(p.ref), esc(p.name), esc(soldText(p)), money(p.salesMinor), p.costKnown ? money(p.cogsMinor) : `<span class="muted">${loc('not entered', 'non saisi')}</span>`, p.costKnown ? money(p.profitMinor) : '—', esc(p.costKnown && p.salesMinor ? `${Math.round(p.profitMinor * 100 / p.salesMinor)} %` : '—')]))
      : `<p class="muted">${loc('No sale yet: each product sold appears here with its profit.', 'Aucune vente pour l’instant : chaque produit vendu apparaîtra ici avec son bénéfice.')}</p>`}
<p class="muted">${loc('From the real invoices, each fabric at the purchase price entered on its product page today. Delivery and other expenses are in the table above, not shared out between products.', 'D’après les vraies factures, chaque tissu au prix d’achat saisi aujourd’hui sur sa fiche. La livraison et les autres dépenses sont dans le tableau ci-dessus, sans répartition entre les produits.')}</p></section>
<section class="panel"><h2>${loc('Profit on each sale', 'Bénéfice par vente')}</h2>
${sales.length ? table([{ h: loc('Date', 'Date') }, { h: loc('Invoice', 'Facture') }, { h: loc('Sale excl. VAT', 'Vente HT'), r: true }, { h: loc('Purchase price', 'Prix d’achat'), r: true }, { h: loc('Profit', 'Bénéfice'), r: true }, { h: '%', r: true }],
      sales.map(e => [esc(e.day), esc(e.ref || ''), money(e.amountMinor), money(e.cogsMinor || 0), money(e.amountMinor - (e.cogsMinor || 0)), esc(e.amountMinor ? `${Math.round((e.amountMinor - (e.cogsMinor || 0)) * 100 / e.amountMinor)} %` : '—')]))
      : `<p class="muted">${loc('No sale yet: each paid and invoiced order appears here with its profit.', 'Aucune vente pour l’instant : chaque commande payée et facturée apparaîtra ici avec son bénéfice.')}</p>`}</section>`;
  };
  const draw = () => {
    if (!a) return;
    const S = a.summary;
    const tabs: [typeof tab, string][] = [['account', loc('Owner’s account', 'Compte du propriétaire')], ['profit', loc('Profit', 'Bénéfice')], ['invoices', `${loc('Invoices', 'Factures')}${a.orders.length ? ` (${a.orders.length})` : ''}`], ['vat', loc('Sales and VAT', 'Ventes et TVA')], ['settings', loc('Settings', 'Réglages')], ['examples', loc('See an example', 'Voir un exemple')]];
    box.innerHTML = `${msg}<div class="kpis">
${kpi(loc('Result so far', 'Résultat à ce jour'), money(S.resultMinor), `${loc('sales excl. VAT', 'ventes HT')} ${esc(eur(S.salesMinor))} · ${loc('cost', 'coût')} ${esc(eur(S.cogsMinor))} · ${loc('expenses', 'dépenses')} ${esc(eur(S.expensesMinor))}`)}
${kpi(loc('Owner’s balance', 'Solde du propriétaire'), money(S.owner.balanceMinor), esc(owes()))}
${kpi(loc('Cloth not sold yet', 'Tissu pas encore vendu'), esc(eur(S.stockMinor)), loc('at purchase price', 'au prix d’achat'))}</div>
<div class="acc-bar"><div class="chips" role="tablist" aria-label="${loc('Sections', 'Rubriques')}">${tabs.map(([k, l]) => `<button type="button" role="tab" class="chip${tab === k ? ' on' : ''}" aria-selected="${tab === k}" data-tab="${k}">${esc(l)}</button>`).join('')}</div>
<button type="button" class="btn ghost exp-x" data-print-pdf>${loc('Open as PDF (print)', 'Ouvrir en PDF (impression)')}</button><button type="button" class="btn ghost exp-p" data-pdf-all>${loc('Whole accounts (PDF file)', 'Tous les comptes (fichier PDF)')}</button><button type="button" class="btn ghost exp-x" data-excel>${loc('Download everything (Excel)', 'Tout télécharger (Excel)')}</button></div>
<div role="tabpanel">${tab === 'account' ? account() + examplePapersHtml() : tab === 'profit' ? profit() : tab === 'invoices' ? invoices() : tab === 'vat' ? vat() : tab === 'examples' ? examplePapersHtml() : settings()}</div>`;
    msg = '';
    syncEntryForm();
  };
  // the entry form follows what is being entered: the kind of expense for an expense; who paid for a purchase or an
  // expense (the owner out of pocket or the shop); a withdrawal is always the owner's, so it asks nothing more
  const syncEntryForm = () => {
    const f = box.querySelector<HTMLFormElement>('[data-entry]');
    if (!f) return;
    const kind = (f.elements.namedItem('kind') as HTMLSelectElement).value as EntryKind;
    f.querySelector<HTMLElement>('[data-cat]')!.hidden = kind !== 'expense';
    f.querySelector<HTMLElement>('[data-who]')!.hidden = kind === 'withdrawal';
  };
  const load = async () => {
    try { a = await call<Acc>('/api/admin/accounts'); draw(); }
    catch (e) { box.innerHTML = (e as { status?: number }).status === 401 ? signInAgain('expired') : `<p class="flash bad" role="alert">${loc('The accounts could not be loaded. Check the connection and open the page again.', 'Les comptes n’ont pas pu être chargés. Vérifiez la connexion et rouvrez la page.')}</p>`; }
  };
  const act = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return;
    busy = true;
    try { await fn(); say(done); }
    catch (e) { say(ERR((e as Error).message), false); }
    busy = false;
    await load();
  };
  // the server's refusals, said in the page's language
  const CODES: Record<string, [string, string]> = {
    'seller-identity-missing': ['The seller’s legal identity (company name, SIREN, legal form, registered office, VAT number) is not complete yet: no invoice can be made.', 'L’identité légale du vendeur (raison sociale, SIREN, forme juridique, siège social, n° de TVA) n’est pas encore complète : aucune facture ne peut être faite.'],
    'payment-method-missing': ['Choose how the order was paid, then make the invoice.', 'Choisissez comment la commande a été payée, puis faites la facture.'],
  };
  const ERR = (m: string) => CODES[m] ? loc(CODES[m][0], CODES[m][1]) : alang() !== 'fr' ? m.charAt(0).toUpperCase() + m.slice(1) + '.' : (({
    'the date is in the future': 'La date est dans le futur.', 'the amount must be above zero': 'Le montant doit être supérieur à zéro.', 'this entry is already reversed': 'Cette écriture est déjà annulée.',
    'only a finished month can be closed': 'Seul un mois terminé peut être clôturé.', 'this month is closed': 'Ce mois est clôturé.', 'no such order': 'Commande introuvable.', 'this order has no bill lines': 'Cette commande n’a aucune ligne à facturer.',
    'say who paid: the owner or the shop': 'Dites qui a payé : le propriétaire ou la boutique.', 'choose the kind of expense': 'Choisissez le type de dépense.', 'choose what the entry is': 'Choisissez le type d’écriture.',
    'a withdrawal is money the owner takes out of the shop': 'Un retrait est de l’argent que le propriétaire sort de la boutique.', 'the VAT rate must be between 0 and 30 %': 'Le taux de TVA doit être compris entre 0 et 30 %.',
  } as Record<string, string>)[m] ?? (/is closed/.test(m) ? 'Ce mois est clôturé : datez l’écriture dans un mois ouvert.' : /already closed/.test(m) ? 'Ce mois est déjà clôturé.' : /erased/.test(m) ? 'L’adresse de cette commande a été effacée : la facture a besoin du nom du client.' : `Refusé : ${m}`));

  box.addEventListener('change', e => { if ((e.target as HTMLElement).matches('[data-entry] [name="kind"]')) syncEntryForm(); });
  box.addEventListener('click', e => {
    const t = e.target as HTMLElement, tb = t.closest<HTMLElement>('[data-tab]'), rev = t.closest<HTMLElement>('[data-reverse]'), issue = t.closest<HTMLElement>('[data-issue]');
    if (tb) { tab = tb.dataset.tab as typeof tab; draw(); box.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus(); }
    else if (rev) {
      if (confirm(loc(`Cancel this entry? ${rev.dataset.what}. A cancellation dated today is added; nothing is deleted.`, `Annuler cette écriture ? ${rev.dataset.what}. Une annulation datée d’aujourd’hui est ajoutée ; rien n’est supprimé.`)))
        void act(() => call(`/api/admin/accounts/entries/${encodeURIComponent(rev.dataset.reverse!)}/reverse`, { method: 'POST', body: {} }), loc('Entry cancelled.', 'Écriture annulée.'));
    }
    else if (issue) {
      const payment = box.querySelector<HTMLSelectElement>(`[data-pay="${CSS.escape(issue.dataset.issue!)}"]`)?.value || '';
      void act(async () => { const r = await call<{ invoice: Inv }>('/api/admin/invoices', { method: 'POST', body: { order: issue.dataset.issue, payment } }); window.open(`/api/admin/invoices/${r.invoice.number}.pdf`, '_blank', 'noopener'); }, loc('Invoice made.', 'Facture faite.'));
    }
    else if (t.closest('[data-print-pdf]')) window.print();   // the open tab as a PDF: the print styles hide the menu and buttons (Abdullah, 20 Dec 2026)
    else if (t.closest('[data-pdf-all]') && a) void wholePdf(a).catch(() => { say(loc('The PDF file could not be made.', 'Le fichier PDF n’a pas pu être créé.'), false); draw(); });
    else if (t.closest('[data-excel]') && a) void excel(a, call).catch(() => { say(loc('The Excel file could not be made.', 'Le fichier Excel n’a pas pu être créé.'), false); draw(); });
  });
  box.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, v = (k: string) => String(new FormData(f).get(k) ?? '').trim();
    if (f.matches('[data-entry]')) {
      const amountMinor = cents(v('amount')), kind = v('kind');
      if (!Number.isFinite(amountMinor) || amountMinor <= 0) { say(loc('Type the amount in euros, for example 125,50.', 'Écrivez le montant en euros, par exemple 125,50.'), false); draw(); return; }
      void act(() => call('/api/admin/accounts/entries', { method: 'POST', body: { kind, day: v('day'), amountMinor, payer: kind === 'withdrawal' ? 'owner' : v('payer'), ...(kind === 'expense' ? { category: v('category') } : {}), note: v('note') } }), loc('Entry added.', 'Écriture ajoutée.'));
    } else if (f.matches('[data-acc-settings]')) {
      void act(() => call('/api/admin/accounts/settings', { method: 'POST', body: { vatBp: Math.round(Number(v('vat')) * 100) } }), loc('Saved.', 'Enregistré.'));
    } else if (f.matches('[data-close]')) {
      const m = v('month');
      if (confirm(loc(`Close ${month(m)} and every month before it? New entries dated in those months will be refused. This cannot be undone.`, `Clôturer ${month(m)} et tous les mois précédents ? Les nouvelles écritures datées de ces mois seront refusées. Cette action est définitive.`)))
        void act(() => call('/api/admin/accounts/close', { method: 'POST', body: { month: m } }), loc('Month closed.', 'Mois clôturé.'));
    }
  });
  void load();
}

/** Everything as one workbook in the brand's colours: the owner's account and balance, each month, VAT, invoices, orders. */
const soldText = (p: ProductProfit) => [p.cm ? `${String(p.cm / 100).replace('.', ',')} m` : '', p.pieces ? `${p.pieces} ${loc(p.pieces > 1 ? 'pieces' : 'piece', p.pieces > 1 ? 'pièces' : 'pièce')}` : ''].filter(Boolean).join(' + ');
const FR_CAT: Record<ExpenseCategory, string> = { 'meta-ads': 'Meta Ads', 'google-ads': 'Google Ads', advertising: 'Autre publicité', packaging: 'Emballage', postage: 'Livraison et affranchissement', software: 'Logiciels et abonnements', other: 'Autre' };
/** The lines of the profit, as the Profit tab shows them: [label, amount in cents]. */
const profitLines = (S: Summary): [string, number][] => [['Ventes HT', S.salesMinor], ['− Prix d’achat des mètres vendus', 0 - S.cogsMinor], ['= Marge brute', S.salesMinor - S.cogsMinor],
  ...EXPENSE_CATEGORIES.filter(c => S.expenses[c]).map(c => [`− ${FR_CAT[c]}`, 0 - S.expenses[c]] as [string, number]), ['= Bénéfice net', S.resultMinor]];

/** The whole accounts as one PDF file (core/accounts-pdf.ts): profit, profit per product and per sale, the months, VAT,
 * every entry and every real invoice. The same figures as the page and the Excel. */
async function wholePdf(a: Acc) {
  const [{ tablesPdf }, X] = await Promise.all([import('../core/accounts-pdf.ts'), import('./xlsx.ts')]);
  const E = (minor: number) => eur(minor || 0), S = a.summary, O = S.owner;
  const gone = new Set(a.entries.filter(e => e.kind === 'reversal' && e.ref).map(e => e.ref!));
  const FRK: Record<EntryKind, string> = { purchase: 'Achat de tissu', sale: 'Vente (facture)', expense: 'Dépense', transfer: 'Virement interne (sans effet)', withdrawal: 'Retrait', reversal: 'Annulation' };
  const sales = liveEntries(a.entries).filter(e => e.kind === 'sale'), real = a.invoices.filter(i => i.series === 'AT').reverse(), prods = a.products || [];
  const pdf = tablesPdf('Avenue Tissu · Comptes', `au ${day(a.today || X.localDay())}`, [
    { title: 'Bénéfice, tout compris', head: ['Ligne', 'Montant'], right: [1], widths: [3, 1], rows: profitLines(S).map(([l, v]) => [l, E(v)]) },
    { title: 'Solde du propriétaire', note: 'Ce que la boutique doit au propriétaire aujourd’hui ; un solde négatif : le propriétaire doit cette somme à la boutique.', head: ['Ligne', 'Montant'], right: [1], widths: [3, 1],
      rows: [['Payé de sa poche (achats, dépenses)', E(O.paidInMinor)], ['Résultat (ventes HT − coût des mètres vendus − dépenses)', E(S.resultMinor)], ['Retiré de la boutique', E(0 - O.withdrawnMinor)], ['Tissu pas encore vendu, au prix d’achat', E(S.stockMinor)]], total: ['Solde', E(O.balanceMinor)] },
    { title: 'Bénéfice par produit', note: 'D’après les vraies factures, chaque tissu au prix d’achat saisi sur sa fiche.', head: ['Article', 'Produit', 'Vendu', 'Ventes HT', 'Prix d’achat', 'Bénéfice'], right: [2, 3, 4, 5], widths: [1.2, 2.4, 1, 1, 1, 1],
      rows: prods.map(p => [p.ref, p.name, soldText(p), E(p.salesMinor), p.costKnown ? E(p.cogsMinor) : 'non saisi', p.costKnown ? E(p.profitMinor) : '—']), empty: 'Aucune vente pour l’instant.' },
    { title: 'Bénéfice par vente', head: ['Date', 'Facture', 'Vente HT', 'Prix d’achat', 'Bénéfice'], right: [2, 3, 4], widths: [1, 1.4, 1, 1, 1],
      rows: sales.map(e => [day(e.day), e.ref || '', E(e.amountMinor), E(e.cogsMinor || 0), E(e.amountMinor - (e.cogsMinor || 0))]), empty: 'Aucune vente pour l’instant.' },
    { title: 'Résultat par mois', head: ['Mois', 'Ventes HT', 'Coût des mètres', 'Dépenses', 'Résultat', 'Solde fin de mois'], right: [1, 2, 3, 4, 5], widths: [1.2, 1, 1, 1, 1, 1.2],
      rows: a.monthly.map(m => [m.month, E(m.salesMinor), E(m.cogsMinor), E(m.expensesMinor), E(m.resultMinor), E(m.balanceMinor)]), empty: 'Aucune écriture.' },
    { title: 'Ventes et TVA par mois', head: ['Mois', 'Taux', 'Factures', 'Total HT', 'TVA', 'Total TTC'], right: [1, 2, 3, 4, 5], widths: [1.2, 0.8, 0.8, 1, 1, 1],
      rows: a.vat.map(m => [m.month, `${String(m.vatBp / 100).replace('.', ',')} %`, String(m.invoices), E(m.htMinor), E(m.vatMinor), E(m.ttcMinor)]), empty: 'Aucune facture.' },
    { title: 'Factures', note: 'Chaque vraie facture, dans l’ordre des numéros.', head: ['Numéro', 'Date', 'Commande', 'Client', 'Total HT', 'TVA', 'Total TTC'], right: [4, 5, 6], widths: [1.3, 1, 1.3, 2, 1, 0.9, 1],
      rows: real.map(i => [i.number, day(i.day), i.orderNumber, i.buyer, E(i.htMinor), E(i.vatMinor), E(i.ttcMinor)]), empty: 'Aucune facture.' },
    { title: 'Compte du propriétaire : toutes les écritures', note: 'La plus ancienne en premier. Une écriture « annulée » et son annulation ne comptent pas.', head: ['Date', 'Quoi', 'Type de dépense', 'Qui', 'Montant', 'Note'], right: [4], widths: [0.9, 1.3, 1.5, 1, 0.9, 2.4],
      rows: a.entries.map(e => [day(e.day), FRK[e.kind] + (gone.has(e.id) ? ' (annulée)' : ''), e.category ? FR_CAT[e.category] : '', e.kind === 'transfer' ? '' : e.payer === 'owner' ? 'Le propriétaire' : e.payer === 'shop' ? 'La boutique' : '', E(e.amountMinor), [e.ref, e.note].filter(Boolean).join(' · ')]), empty: 'Aucune écriture.' },
  ]);
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); link.download = `avenue-tissu-comptes-${X.localDay()}.pdf`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 60e3);
}

async function excel(a: Acc, call: <T>(path: string) => Promise<T>) {
  const X = await import('./xlsx.ts'), e2 = (minor: number) => Math.round(minor) / 100, note = `Avenue Tissu · ${day(X.localDay())}`;
  const gone = new Set(a.entries.filter(e => e.kind === 'reversal' && e.ref).map(e => e.ref!));
  const whoOf = (p: Entry['payer']) => p === 'owner' ? 'Le propriétaire' : p === 'shop' ? 'La boutique' : '';
  const FRK: Record<EntryKind, string> = { purchase: 'Achat de tissu', sale: 'Vente (facture)', expense: 'Dépense', transfer: 'Virement interne (sans effet)', withdrawal: 'Retrait', reversal: 'Annulation' };
  const FRC: Record<ExpenseCategory, string> = { 'meta-ads': 'Meta Ads', 'google-ads': 'Google Ads', advertising: 'Autre publicité', packaging: 'Emballage', postage: 'Livraison et affranchissement', software: 'Logiciels et abonnements', other: 'Autre' };
  const FRP: Record<string, string> = { card: 'Carte bancaire', transfer: 'Virement', paypal: 'PayPal', cash: 'Espèces', other: 'Autre', '': '' };
  const S = a.summary, O = S.owner;
  const sheets = [
    X.sheet('Compte du propriétaire', `${note} · ${a.entries.length} écritures`, [{ h: 'Date', f: 'date' }, { h: 'Quoi' }, { h: 'Type de dépense' }, { h: 'Qui' }, { h: 'Montant', f: 'money' }, { h: 'Coût des mètres vendus', f: 'money' }, { h: 'Référence' }, { h: 'Note', w: 40 }, { h: 'État' }],
      a.entries.map(e => [e.day, FRK[e.kind], e.category ? FRC[e.category] : '', e.kind === 'transfer' ? '' : whoOf(e.payer), e2(e.amountMinor), e.kind === 'sale' ? e2(e.cogsMinor || 0) : null, e.kind === 'sale' ? e.ref || '' : '', e.note || '', e.kind === 'reversal' ? 'Annule une écriture' : gone.has(e.id) ? 'Annulée' : '']),
      { accent: 0, about: 'chaque écriture du compte du propriétaire (achats, ventes, dépenses, retraits), la plus ancienne en premier. Une écriture « Annulée » et son annulation ne comptent pas dans le solde.' }),
    X.sheet('Bénéfice', note, [{ h: 'Ligne', w: 44 }, { h: 'Montant', f: 'money', w: 18 }], profitLines(S).map(([l, v]) => [l, e2(v)]),
      { accent: 2, about: 'le bénéfice tout compris, comme l’onglet Bénéfice : ventes hors taxes − prix d’achat des mètres vendus − chaque dépense (livraison, Meta Ads, Google Ads…). La dernière ligne est le bénéfice net.' }),
    X.sheet('Bénéfice par produit', `${note} · ${(a.products || []).length} produits vendus`, [{ h: 'Article' }, { h: 'Produit', w: 32 }, { h: 'Mètres vendus', f: 'num' }, { h: 'Pièces vendues', f: 'int' }, { h: 'Ventes HT', f: 'money' }, { h: 'Prix d’achat', f: 'money' }, { h: 'Bénéfice', f: 'money' }, { h: 'Prix d’achat saisi' }],
      (a.products || []).map(p => [p.ref, p.name, p.cm / 100, p.pieces, e2(p.salesMinor), p.costKnown ? e2(p.cogsMinor) : null, p.costKnown ? e2(p.profitMinor) : null, p.costKnown ? 'oui' : 'non']),
      { accent: 4, sum: [4, 5, 6], about: 'le bénéfice de chaque produit vendu, d’après les vraies factures : ventes hors taxes − prix d’achat saisi sur la fiche du tissu. « Prix d’achat saisi : non » veut dire que le prix d’achat manque sur la fiche ; le bénéfice de ce produit n’est alors pas calculé.' }),
    X.sheet('Solde du propriétaire', note, [{ h: 'Ligne', w: 44 }, { h: 'Montant', f: 'money', w: 18 }], [
      ['Payé de sa poche (achats, dépenses)', e2(O.paidInMinor)], ['Résultat (ventes HT − coût des mètres vendus − dépenses)', e2(S.resultMinor)], ['Retiré de la boutique', 0 - e2(O.withdrawnMinor)]],
      { accent: 1, sum: [1], totalLabel: 'Solde', about: 'ce que la boutique doit au propriétaire aujourd’hui. Un solde négatif veut dire que le propriétaire doit cette somme à la boutique.' }),
    X.sheet('Résultat par mois', note, [{ h: 'Mois' }, { h: 'Ventes HT', f: 'money' }, { h: 'Coût des mètres vendus', f: 'money' }, { h: 'Dépenses', f: 'money' }, { h: 'Résultat', f: 'money' }, { h: 'Solde du propriétaire en fin de mois', f: 'money' }],
      a.monthly.map(m => [m.month, e2(m.salesMinor), e2(m.cogsMinor), e2(m.expensesMinor), e2(m.resultMinor), e2(m.balanceMinor)]), { accent: 2, sum: [1, 2, 3, 4], about: 'le résultat de chaque mois (ventes HT − coût des mètres vendus − dépenses) et le solde du propriétaire à la fin du mois.' }),
    X.sheet('TVA par mois', note, [{ h: 'Mois' }, { h: 'Taux de TVA (%)', f: 'num' }, { h: 'Factures', f: 'int' }, { h: 'Total HT', f: 'money' }, { h: 'TVA', f: 'money' }, { h: 'Total TTC', f: 'money' }],
      a.vat.map(m => [m.month, m.vatBp / 100, m.invoices, e2(m.htMinor), e2(m.vatMinor), e2(m.ttcMinor)]), { accent: 3, sum: [3, 4, 5], about: 'le total des vraies factures de chaque mois, par taux de TVA : hors taxes, TVA, toutes taxes comprises.' }),
    X.sheet('Factures', `${note} · ${a.invoices.filter(i => i.series === 'AT').length} factures`, [{ h: 'Numéro' }, { h: 'Date', f: 'date' }, { h: 'Commande' }, { h: 'Client', w: 30 }, { h: 'Total HT', f: 'money' }, { h: 'TVA', f: 'money' }, { h: 'Total TTC', f: 'money' }, { h: 'Payé par' }],
      a.invoices.filter(i => i.series === 'AT').reverse().map(i => [i.number, i.day, i.orderNumber, i.buyer, e2(i.htMinor), e2(i.vatMinor), e2(i.ttcMinor), FRP[i.payment] ?? i.payment]), { accent: 0, sum: [4, 5, 6], about: 'chaque vraie facture, dans l’ordre des numéros. Les factures de test Stripe (numéro DEMO) n’y sont pas.' }),
  ];
  // the orders of the last 120 days, from the delivery pages (left out when they cannot be read)
  try {
    const sh = (await call<{ shipments: { number: string; created_at: string; name: string | null; city: string | null; country: string; service: string; grams: number; ship_minor: number; cost_minor?: number | null; totalMinor: number; tracking: string | null; handed_at: string | null; demo: number }[] }>('/api/admin/shipments?days=120')).shipments;
    const SV: Record<string, string> = { home: 'Domicile', relay: 'Point de retrait', home_signature: 'Domicile contre signature' };
    sheets.push(X.sheet('Commandes', `${note} · 120 derniers jours`, [{ h: 'Commande' }, { h: 'Date', f: 'date' }, { h: 'Client', w: 28 }, { h: 'Ville' }, { h: 'Pays' }, { h: 'Livraison' }, { h: 'Poids (g)', f: 'int' }, { h: 'Prix de la livraison', f: 'money' }, { h: 'Livraison payée au transporteur', f: 'money' }, { h: 'Total TTC', f: 'money' }, { h: 'N° de suivi' }, { h: 'Remis au transporteur', f: 'date' }, { h: 'Test Stripe' }],
      [...sh].reverse().map(s => [s.number, s.created_at.slice(0, 10), s.name || '', s.city || '', s.country, SV[s.service] || s.service, s.grams, e2(s.ship_minor), s.cost_minor ? e2(s.cost_minor) : null, e2(s.totalMinor), s.tracking || '', s.handed_at ? s.handed_at.slice(0, 10) : null, s.demo ? 'oui' : '']), { accent: 4, sum: [7, 8, 9], about: 'les commandes des 120 derniers jours avec leur livraison ; « Livraison payée au transporteur » est le montant saisi à la remise du colis. « Test Stripe : oui » marque une commande payée avec une clé de test Stripe, qui n’est pas une vente.' }));
  } catch { /* the accounts are exported without the orders */ }
  X.save(`avenue-tissu-comptes-${X.localDay()}.xlsx`, X.xlsx(sheets, { readme: ['Un solde positif : la boutique doit cette somme au propriétaire. Un solde négatif : le propriétaire la doit à la boutique.', 'Résultat = ventes hors taxes − coût des mètres vendus − dépenses ; il revient entièrement au propriétaire.', ...(isTodo(BRAND.legalName) ? ['L’identité légale du vendeur n’est pas encore renseignée : aucune facture ne peut être émise tant qu’elle manque.'] : [])] }));
}

// ---------- ad spend (Abdullah, 20 Dec 2026): Digital → Meta Ads and Google Ads note each ad that ran: what, first day, days,
// amount, paid from the owner's pocket or from the shop's account. Each one is an expense of that kind in the ledger, so the
// Owner's account, the Profit tab and the Excel count it. The developer runs the ads and notes them too (owner's decision). ----------
export type AdCat = 'meta-ads' | 'google-ads';
const AD_NAME: Record<AdCat, string> = { 'meta-ads': 'Meta Ads', 'google-ads': 'Google Ads' };
const metaInfo = () => `<section class="panel"><h2>Meta Ads</h2><p>${loc('Ads on Facebook and Instagram are made and paid in Meta Ads Manager; note each one here once it has run.', 'Les publicités Facebook et Instagram se créent et se paient dans le Gestionnaire de publicités Meta ; notez chacune ici une fois diffusée.')}</p><p><a href="https://adsmanager.facebook.com/" target="_blank" rel="noopener">Meta Ads Manager</a></p></section>`;
export function adsPage(cat: AdCat, base?: Page): Page {
  const s = session(), after = cat === 'meta-ads' ? metaInfo() : base?.html || '';
  if (!s?.live || !s.owner) return { title: AD_NAME[cat], html: signInAgain('owner') + after };
  return { title: AD_NAME[cat], html: `<div data-ads data-no-tr><p class="muted">${loc('Loading…', 'Chargement…')}</p></div>${cat === 'meta-ads' ? '<div data-meta-state data-no-tr></div>' : ''}${after}`,
    bind: (root: HTMLElement) => { startAds(root, cat); if (cat === 'meta-ads') void metaState(root.querySelector<HTMLElement>('[data-meta-state]')!); } };
}
// the Meta Pixel and the Conversions API (worker/meta-capi.ts, GET /api/admin/meta): is the Pixel on, is the server side set
// up (the secret META_CAPI_TOKEN), and how the last sales went to Meta
type MetaState = { pixel: { on: boolean; id: string }; capi: { ready: boolean; testCode: boolean; version: string }; counts: { sent: number; error: number; skipped: number }; last: { at: string; number: string; state: string; result: string; test: boolean }[] };
async function metaState(box: HTMLElement) {
  let m: MetaState;
  try { m = await api<MetaState>('/api/admin/meta', {}, true); } catch { box.innerHTML = `<section class="panel"><h2>Meta Pixel</h2><p class="flash bad">${loc('The Pixel’s state could not be read. Reload the page.', 'L’état du Pixel n’a pas pu être lu. Rechargez la page.')}</p></section>`; return; }
  const when = (iso: string) => new Date(iso).toLocaleString(alang() === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const STATE: Record<string, [string, string]> = { sent: [loc('Sent', 'Envoyé'), 'ok'], error: [loc('Error', 'Erreur'), 'bad'], skipped: [loc('Not sent', 'Non envoyé'), 'muted'] };
  box.innerHTML = `<section class="panel"><h2>${loc('Meta Pixel and Conversions API', 'Meta Pixel et API Conversions')}</h2>
<p>${pill(m.pixel.on ? loc('Pixel on', 'Pixel actif') : loc('Pixel off', 'Pixel inactif'), m.pixel.on ? 'ok' : 'muted')} ${loc('Dataset « Avenue Tissu », ID', 'Jeu de données « Avenue Tissu », ID')} <code>${esc(m.pixel.id)}</code>. ${loc('It loads only for visitors who accept the « Advertising » cookies, never in the back office.', 'Il ne se charge que pour les visiteurs qui acceptent les cookies « Publicités », jamais dans l’administration.')}</p>
<p>${pill(m.capi.ready ? loc('Conversions API set up', 'API Conversions configurée') : loc('Conversions API not set up', 'API Conversions non configurée'), m.capi.ready ? 'ok' : 'muted')} ${m.capi.ready
    ? loc(`Each paid order of a buyer who accepted advertising goes to Meta once, from the server (Graph API ${esc(m.capi.version)}).`, `Chaque commande payée d’un acheteur qui a accepté la publicité part une fois chez Meta, depuis le serveur (Graph API ${esc(m.capi.version)}).`)
    : loc('Nothing is sent from the server until the access token is saved (docs/GO_LIVE.md, « Meta Pixel »).', 'Rien ne part du serveur tant que le jeton d’accès n’est pas enregistré (docs/GO_LIVE.md, « Meta Pixel »).')}${m.capi.testCode ? ` ${pill(loc('Test code on: Stripe test orders go to « Test events »', 'Code de test actif : les commandes de test Stripe vont dans « Événements de test »'), 'info')}` : ''}</p>
<p class="muted">${loc('Last 30 days', '30 derniers jours')} : ${m.counts.sent} ${loc('sent', 'envoyés')} · ${m.counts.error} ${loc('errors', 'erreurs')} · ${m.counts.skipped} ${loc('not sent', 'non envoyés')}</p>
${m.last.length ? table([{ h: loc('When', 'Quand') }, { h: loc('Order', 'Commande') }, { h: loc('Result', 'Résultat') }, { h: loc('Details', 'Détails') }], m.last.map(x => [esc(when(x.at)), `${esc(x.number)}${x.test ? ` ${pill('test', 'muted')}` : ''}`, pill(...(STATE[x.state] || [x.state, 'muted']) as [string, string]), esc(x.result)]))
    : `<p class="muted">${loc('No paid order has been reported to Meta yet.', 'Aucune commande payée n’a encore été transmise à Meta.')}</p>`}</section>`;
}
function startAds(root: HTMLElement, cat: AdCat) {
  const box = root.querySelector<HTMLElement>('[data-ads]')!, call = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, true);
  let a: Acc | null = null, msg = '';
  const say = (text: string, ok = true) => {
    msg = `<p class="flash ${ok ? 'ok' : 'bad'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</p>`;
    const m = box.querySelector('[data-ad-msg]'); if (m) m.innerHTML = msg;
  };
  const fr = (d: string) => d.split('-').reverse().join('/');
  const from = (p: Entry['payer']) => p === 'owner' ? loc('The owner’s pocket', 'Poche du propriétaire') : p === 'shop' ? loc('The shop’s account', 'Compte de la boutique') : '—';
  const draw = () => {
    const ads = a ? liveEntries(a.entries).filter(e => e.kind === 'expense' && e.category === cat).sort((x, y) => y.day.localeCompare(x.day)) : [];
    const total = ads.reduce((t, e) => t + e.amountMinor, 0), mine = ads.filter(e => e.payer === 'owner').reduce((t, e) => t + e.amountMinor, 0), today = a?.today || '';
    box.innerHTML = `<div data-ad-msg>${msg}</div><section class="panel"><h2>${esc(loc(`Note an ad that ran on ${AD_NAME[cat]}`, `Noter une publicité diffusée sur ${AD_NAME[cat]}`))}</h2>
<p class="muted">${loc('Each ad is saved as an expense in Invoices and ledgers (Owner’s account): the profit and the Excel count it.', 'Chaque publicité est enregistrée comme dépense dans Factures et comptes (Compte du propriétaire) : le bénéfice et l’Excel la comptent.')}</p>
<form data-ad>
<label class="f"><span>${loc('What was advertised', 'Ce qui a été promu')}</span><input name="what" maxlength="80" required placeholder="${esc(loc('e.g. winter velvet, 3 photos', 'ex. : velours d’hiver, 3 photos'))}"></label>
<label class="f"><span>${loc('First day', 'Premier jour')}</span><input name="day" type="date" required value="${esc(today)}" max="${esc(today)}"></label>
<label class="f"><span>${loc('Days it ran', 'Jours de diffusion')}</span><input name="days" type="number" min="1" max="365" step="1" value="7" required></label>
<label class="f"><span>${loc('Amount spent (€)', 'Montant dépensé (€)')}</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0,00" required></label>
<label class="f"><span>${loc('Paid from', 'Payé par')}</span><select name="payer"><option value="owner">${loc('The owner’s pocket', 'La poche du propriétaire')}</option><option value="shop">${loc('The shop’s account (its takings)', 'Le compte de la boutique (ses recettes)')}</option></select></label>
<label class="f"><span>${loc('Note (optional)', 'Note (facultatif)')}</span><input name="note" maxlength="80"></label>
<button class="btn" type="submit">${loc('Save the ad', 'Enregistrer la publicité')}</button></form></section>
<section class="panel"><h2>${loc('Ads noted', 'Publicités notées')} (${ads.length})</h2>
${ads.length ? `${table([{ h: loc('First day', 'Premier jour') }, { h: loc('Ad', 'Publicité') }, { h: loc('Paid from', 'Payé par') }, { h: loc('Amount', 'Montant'), r: true }], ads.map(e => [esc(fr(e.day)), esc(e.note || ''), esc(from(e.payer)), esc(eur(e.amountMinor))]))}
<p><b>${loc('Total spent', 'Total dépensé')} : ${esc(eur(total))}</b> · ${loc('from the owner’s pocket', 'de la poche du propriétaire')} ${esc(eur(mine))} · ${loc('from the shop’s account', 'du compte de la boutique')} ${esc(eur(total - mine))}</p>`
      : `<p class="muted">${loc('No ad noted yet.', 'Aucune publicité notée pour l’instant.')}</p>`}
<p class="muted">${loc('To correct one, cancel it in Invoices and ledgers → Owner’s account, then note it again.', 'Pour en corriger une, annulez-la dans Factures et comptes → Compte du propriétaire, puis notez-la de nouveau.')}</p></section>`;
  };
  box.addEventListener('submit', e => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('form[data-ad]');
    if (!f) return;
    e.preventDefault();
    const btn = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
    if (btn.disabled) return;
    const fd = new FormData(f), v = (n: string) => String(fd.get(n) || '').trim();
    const amountMinor = cents(v('amount')), days = Math.round(Number(v('days'))), start = v('day');
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) return say(loc('Type the amount in euros, for example 25,50.', 'Écrivez le montant en euros, par exemple 25,50.'), false);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !(days >= 1 && days <= 365)) return say(loc('Give the first day and the number of days (1 to 365).', 'Indiquez le premier jour et le nombre de jours (1 à 365).'), false);
    const end = new Date(Date.parse(`${start}T12:00:00Z`) + (days - 1) * 864e5).toISOString().slice(0, 10);
    const note = [v('what'), `${days} jour${days > 1 ? 's' : ''} (${fr(start)} → ${fr(end)})`, v('note')].filter(Boolean).join(' · ').slice(0, 200);
    btn.disabled = true;
    void call('/api/admin/accounts/entries', { method: 'POST', body: { kind: 'expense', day: start, amountMinor, payer: v('payer') === 'shop' ? 'shop' : 'owner', category: cat, note } })
      .then(async () => {
        say(loc('Saved: the ad is counted in the books.', 'Enregistré : la publicité est comptée dans les comptes.'));
        try { a = await call<Acc>('/api/admin/accounts'); } catch { /* the list stays as it was until the page is reloaded */ }
        draw();
      })
      .catch((err: unknown) => { btn.disabled = false; say(err instanceof Error && err.message ? err.message : loc('Not saved.', 'Non enregistré.'), false); });
  });
  void call<Acc>('/api/admin/accounts').then(x => { a = x; draw(); }, () => { draw(); say(loc('The books could not be read. Reload the page.', 'Les comptes n’ont pas pu être lus. Rechargez la page.'), false); });
}
export const ACCOUNTS_MODS: [string, string, string][] = [['ledgers', ACCOUNTS_TITLE, 'Accounts']];
export const ACCOUNTS_ROUTES: Record<string, () => Page> = { ledgers: accountsPage };
