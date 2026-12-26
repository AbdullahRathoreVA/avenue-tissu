// The owner's pricing rule in the back office (core/pricing.ts, worker/prices.ts), on the Products page:
// - the markup (+25 %) and the sale percentage (−20 %), both settings;
// - each real fabric: the price entered (what the shop receives in a sale), the shop's normal price, the sale price, the
//   cost check and the first day a crossed-out sale may start (30 days of real selling at the normal price);
// - the sales, each checked by the server before it is saved (the server names every reason it refuses);
// - the Christmas price (core/xmas.ts): its percentage, first and last day; each fabric's Christmas price, or why it keeps
//   its normal price (its cost is above), or a request for its cost where none is entered.
import { api } from './live.ts';
import { esc, eur, table } from './admin-ui.ts';
import { MARKUP_DEFAULT, PLANNED_DAYS_DEFAULT, SALE_DEFAULT, SALE_MAX_DAYS, confirmedDay, costConfirmed, markupPctOk, parisDay, plannedShapeError, salePctOk, type CostChecked, type PlanOut, type PlannedSale, type Sale } from '../core/pricing.ts';
import type { ShopSettings } from '../core/shop-settings.ts';
import { XMAS_OWNER, xmasShapeError, type XmasPrice } from '../core/xmas.ts';
import { alang } from './admin-i18n.ts';
import { clearanceProblems, type ClearanceEntry, type ClearanceMenu, type ClearanceProduct, type PublicClearance } from '../core/clearance.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;

export type PricingView = {
  today: string; markupPct: number; salePct: number; paymentLive: boolean; periods: { from: string; to: string }[]; sales: Sale[]; xmasPrice?: XmasPrice | null;
  /** the one « Confirmé par la facture » record, the planned sale and its state (worker/prices.ts) */
  costChecked?: CostChecked; /** per running sale, the fabrics the shop does not apply it to (their 30 days before its first day did not hold) */ held?: Record<string, string[]>; planned?: PlannedSale | null; plannedState?: { state: string; day?: string; from?: string; to?: string; out?: Record<string, PlanOut> } | null;
  /** the markup the shop still charges when the owner changed it since the last deploy (fixer round 3: it applies at the next update of the site) */ shopMarkupPct?: number;
  products: { id: string; ref: string; name: string; entered: number; normal: number; sale: number; costMinor: number | null; firstSaleDay: string | null; realDays: number; /** its Christmas price (absent: none set) */ xmas?: number; /** it keeps its normal price: its cost is above the Christmas price */ xmasSkip?: boolean;
    /** charged today when lower (a sale, the Déstockage, the Christmas price), and a published price or markup waiting for the next update of the site */ today?: number; todayKind?: 'sale' | 'clearance' | 'xmas'; next?: { entered: number; normal: number };
    /** its colourways with their normal shown price (the Déstockage of chosen colours) */ colours?: { id: string; name?: string; normal: number }[] }[];
  /** the Déstockage (core/clearance.ts): the owner's record, the menu switch, the list as the shop applies it today, the record of changes */
  clearance?: ClearanceEntry[]; clearanceMenu?: ClearanceMenu | 'always' | 'never' | null; clearanceLive?: PublicClearance[]; clearanceLog?: DstLog[];
};
export const loadPricing = () => api<PricingView>('/api/admin/pricing', {}, true);

const dayFr = (d: string) => d.split('-').reverse().join('/');
/** The pricing panel (owner only; the demo shows the rule without data). */
export function pricingPanel(p: PricingView | null, can: boolean): string {
  const mk = p?.markupPct ?? MARKUP_DEFAULT, pct = p?.salePct ?? SALE_DEFAULT;
  const checked = confirmed(p), dis = can ? '' : ' disabled';
  // the shop's price now (the deploy's); a published price or markup waiting for the next update of the site, apart (fixer round 3)
  const waiting = (x: PricingView['products'][number]) => x.next ? ` <small data-next>${loc(`after the next update of the site: ${eur(x.next.normal)} (${eur(x.next.entered)} entered)`, `après la prochaine mise à jour du site : ${eur(x.next.normal)} (${eur(x.next.entered)} saisi)`)}</small>` : '';
  const rows = (p?.products || []).map(x => [`<b class="ref">${esc(x.ref)}</b>`, `<span data-no-tr>${esc(x.name)}</span>`, eur(x.entered), `${eur(x.normal)}${waiting(x)}`, eur(x.sale),
    `${x.costMinor ? (x.sale >= x.costMinor ? `<span>${loc('Above cost', 'Au-dessus du coût')}</span>` : `<span class="bad">${loc('Under cost', 'Sous le coût')}</span>`) : `<span class="muted">${loc('No cost entered', 'Coût non saisi')}</span>`}
<label class="check"><input type="checkbox" form="cost-form" name="costChecked" value="${esc(x.id)}"${costConfirmed(checked[x.id], x.costMinor) ? ' checked' : ''}${dis}> ${loc('Confirmed from the invoice', 'Confirmé par la facture')}${costConfirmed(checked[x.id], x.costMinor) ? ` <small>(${esc(confirmedDay(checked[x.id]))})</small>` : checked[x.id] ? ` <small class="bad" data-reconfirm>${loc(`to confirm again: the cost ${typeof checked[x.id] === 'object' ? `confirmed was ${eur((checked[x.id] as { costMinor: number }).costMinor)}` : 'was not recorded'}`, `à reconfirmer : le coût ${typeof checked[x.id] === 'object' ? `confirmé était ${eur((checked[x.id] as { costMinor: number }).costMinor)}` : 'n’était pas enregistré'}`)}</small>` : ''}</label>`,
    x.firstSaleDay ? `<span data-no-tr>${esc(dayFr(x.firstSaleDay))}</span>` : `<span>${loc('Not yet', 'Pas encore')}</span> <small>(${x.realDays} ${loc('real days', 'jours réels')})</small>`]);
  const held = (id: string) => p?.held?.[id]?.length ? ` <small class="bad" data-held>${loc(`(${p.held[id].length} keep their normal price: their 30 days before the first day did not hold)`, `(${p.held[id].length} gardent leur prix normal : leurs 30 jours avant le premier jour n’ont pas tenu)`)}</small>` : '';
  const sales = (p?.sales || []).map(s => [`<span data-no-tr>${esc(s.name)}</span>`, `<span data-no-tr>${esc(dayFr(s.from))} → ${esc(dayFr(s.to))}</span>`, `−${s.pct} %`, String(s.ids.length) + held(s.id),
    can && p && s.from > p.today ? `<button class="btn ghost small" type="button" data-sale-del="${esc(s.id)}">${loc('Remove', 'Retirer')}</button>` : p && s.to < p.today ? `<span class="muted">${loc('Ended', 'Terminée')}</span>` : `<span>${loc('Running', 'En cours')}</span>`]);
  const opts = (p?.products || []).map(x => `<label class="check"><input type="checkbox" name="saleIds" value="${esc(x.id)}" checked${x.firstSaleDay ? '' : ' disabled'}> <span data-no-tr>${esc(x.ref)} ${esc(x.name)}</span></label>`).join('');
  return `<section class="panel shop-pricing" aria-labelledby="price-h"><h2 id="price-h">${loc('Prices and sales', 'Prix et promotions')}</h2>
<p class="muted">${loc(`The price you enter on a fabric is the price the shop receives in a sale. The shop’s normal price is that price + ${mk} %, to the cent (3,00 € → ${eur(Math.round(300 * (100 + mk) / 100))}/m). Every sale is −${pct} % of the normal price, so in a sale you receive the price you entered.`, `Le prix que vous saisissez sur un tissu est le prix que la boutique reçoit en promotion. Le prix normal de la boutique est ce prix + ${mk} %, au centime (3,00 € → ${eur(Math.round(300 * (100 + mk) / 100))}/m). Chaque promotion fait −${pct} % sur le prix normal : en promotion, vous recevez le prix saisi.`)}</p>
<p class="hint">${loc('The law (Code de la consommation L112-1-1): a crossed-out price must be the lowest price really charged in the 30 days before the sale. So a sale can start only after 30 days of real selling at the normal price, with no other promotion in between; days without real payment do not count. A sale price is never under the fabric’s cost, and « soldes » is used only in the legal sales periods.', 'La loi (Code de la consommation L112-1-1) : un prix barré doit être le prix le plus bas réellement pratiqué dans les 30 jours avant la promotion. Une promotion ne peut donc commencer qu’après 30 jours de vente réelle au prix normal, sans autre promotion entre-temps ; les jours sans paiement réel ne comptent pas. Un prix promotionnel n’est jamais sous le coût du tissu, et « soldes » ne s’emploie que pendant les soldes légales.')}</p>
${p && !p.paymentLive ? `<p class="flash">${loc('The shop does not take real payments yet: no day counts towards a sale. The first sale can start 30 days after real payment begins at these prices.', 'La boutique ne prend pas encore de paiements réels : aucun jour ne compte pour une promotion. La première promotion pourra commencer 30 jours après le début des paiements réels à ces prix.')}</p>` : ''}
<form data-pricing-form class="shop-form">
<label class="f inline"><span>${loc('Normal price = entered price +', 'Prix normal = prix saisi +')}</span> <input type="number" name="markupPct" min="0" max="100" step="1" value="${mk}"${can ? '' : ' disabled'}> <span>%</span></label>
<label class="f inline"><span>${loc('Every sale', 'Chaque promotion')}</span> <input type="number" name="salePct" min="1" max="50" step="1" value="${pct}"${can ? '' : ' disabled'}> <span>${loc('% off the normal price', '% sur le prix normal')}</span></label>
<p class="hint">${loc('Changing the markup changes every normal price at the next update of the site, and starts the 30 days again.', 'Changer la majoration change chaque prix normal à la prochaine mise à jour du site, et fait repartir les 30 jours.')}</p>${p?.shopMarkupPct !== undefined ? `<p class="flash" data-markup-waits>${loc(`The shop still charges its prices with ${p.shopMarkupPct} %: the new markup (${mk} %) applies at the next update of the site.`, `La boutique facture encore ses prix avec ${p.shopMarkupPct} % : la nouvelle majoration (${mk} %) s’applique à la prochaine mise à jour du site.`)}</p>` : ''}
${can ? `<p class="actions"><button class="btn" type="submit">${loc('Save the pricing rule', 'Enregistrer la règle des prix')}</button></p>` : ''}<p class="flash" role="status" data-pricing-msg></p></form>
${p ? table([{ h: 'Item number' }, { h: 'Fabric' }, { h: loc('Entered (you receive)', 'Saisi (vous recevez)'), r: true }, { h: loc('Shop price', 'Prix boutique'), r: true }, { h: loc('Sale price', 'Prix en promotion'), r: true }, { h: loc('Cost check', 'Contrôle du coût') }, { h: loc('First allowed sale day', 'Premier jour de promotion permis') }], rows, 'No real fabric yet.') : `<p class="muted">${loc('Sign in with your owner code to see each fabric’s prices and first allowed sale day.', 'Connectez-vous avec votre code propriétaire pour voir les prix de chaque tissu et son premier jour de promotion permis.')}</p>`}
${p ? `<form data-cost-form id="cost-form" class="shop-form"><p class="hint">${loc('Tick « Confirmed from the invoice » only once you have checked, on the supplier invoice, what one metre of the fabric cost you, VAT and transport to you included, and entered it on the fabric. One tick serves every sale and the Christmas price: a fabric without it is in no sale and never gets the Christmas price, and neither is ever priced under its cost (Code de commerce L442-5).', 'Cochez « Confirmé par la facture » seulement après avoir vérifié sur la facture du fournisseur ce que vous coûte un mètre du tissu, TVA et transport jusqu’à vous compris, et l’avoir saisi sur le tissu. Une seule coche sert à toutes les promotions et au prix de Noël : un tissu sans elle n’est dans aucune promotion et n’a jamais le prix de Noël, et aucun n’est jamais vendu sous son coût (Code de commerce L442-5).')}</p>
${can ? `<p class="actions"><button class="btn" type="submit">${loc('Save the confirmed costs', 'Enregistrer les coûts confirmés')}</button></p>` : ''}<p class="flash" role="status" data-cost-msg></p></form>` : ''}
<h3>${loc('Sales', 'Promotions')}</h3>
${sales.length ? table([{ h: loc('Name', 'Nom') }, { h: loc('Days', 'Jours') }, { h: loc('Reduction', 'Réduction') }, { h: loc('Fabrics', 'Tissus') }, { h: '' }], sales, '') : `<p class="muted">${loc('No sale.', 'Aucune promotion.')}</p>`}
${plannedPart(p, can)}
${xmasPart(p, can)}
${clearancePart(p, can)}
${can && p ? `<form data-sale-form class="shop-form"><h4>${loc('Add a sale', 'Ajouter une promotion')}</h4>
<label class="f"><span>${loc('Name shown to visitors', 'Nom montré aux visiteurs')}</span><input name="saleName" maxlength="60" required placeholder="Offre de printemps"></label>
<label class="f inline"><span>${loc('First day', 'Premier jour')}</span> <input type="date" name="saleFrom" required min="${esc(p.today)}"></label> <label class="f inline"><span>${loc('Last day', 'Dernier jour')}</span> <input type="date" name="saleTo" required min="${esc(p.today)}"></label>
<fieldset class="sale-ids"><legend>${loc('Fabrics (only those with a first allowed sale day can be ticked)', 'Tissus (seuls ceux qui ont un premier jour de promotion permis se cochent)')}</legend>${opts || `<p class="muted">${loc('No real fabric yet.', 'Pas encore de tissu réel.')}</p>`}</fieldset>
<p class="actions"><button class="btn" type="submit">${loc('Add the sale', 'Ajouter la promotion')}</button></p><p class="flash" role="status" data-sale-msg></p></form>` : ''}</section>`;
}

/** The one « Confirmé par la facture » record (settings.costChecked: the first Christmas form's days no longer count). */
const confirmed = (p: PricingView | null): CostChecked => ({ ...p?.costChecked });
/** The record the cost form saves (legal check of 4 Dec 2026): each ticked fabric with the cost it confirms, the figure entered
 * on the fabric now; an earlier tick of the same figure keeps its day; a fabric with no cost entered cannot be confirmed. */
export function costCheckedFromForm(ids: readonly string[], prev: CostChecked, products: readonly { id: string; costMinor: number | null }[], today = parisDay()): CostChecked {
  const out: CostChecked = {};
  for (const id of ids) {
    const c = products.find(x => x.id === id)?.costMinor;
    if (typeof c !== 'number' || c <= 0) continue;
    out[id] = costConfirmed(prev[id], c) ? prev[id] : { day: today, costMinor: c };
  }
  return out;
}

const OUT_WHY: Record<PlanOut, [string, string]> = {
  cost: ['its cost is not confirmed from the invoice at most the sale price', 'son coût n’est pas confirmé par la facture au plus égal au prix promotionnel'],
  days: ['it did not have 30 days of real selling at the normal price', 'il n’avait pas 30 jours de vente réelle au prix normal'],
  other: ['it is in another sale on those days', 'il est dans une autre promotion ces jours-là'],
  gone: ['it is no longer a published fabric', 'il n’est plus un tissu publié'],
  price: ['a colourway has its own price, or the percentage rounded to the cent would be overstated', 'un coloris a son propre prix, ou le pourcentage arrondi au centime serait surévalué'],
  clearance: ['it is in Déstockage: it keeps its clearance price', 'il est en déstockage : il garde son prix de déstockage'],
};
/** The planned sale's state, in plain words (owner, 4 Dec 2026: point 1 of « January do the 2 and 3 »). */
export function plannedStateText(p: PricingView | null): string {
  const st = p?.plannedState, pl = p?.planned;
  if (!st || !pl) return '';
  const names = new Map((p?.products || []).map(x => [x.id, x.name]));
  const outs = Object.entries(st.out || {}).map(([id, w]) => `<li><span data-no-tr>${esc(names.get(id) || id)}</span>: ${loc(...OUT_WHY[w])}</li>`).join('');
  const sale = (p?.products || [])[0]?.normal ? eur(Math.round(((p?.products || [])[0].normal * (100 - pl.pct)) / 100)) : '';
  const t: Record<string, string> = {
    payment: loc('Waiting for real payment: it starts by itself 30 days after online payment goes live, at the soonest.', 'En attente du paiement réel : elle démarre toute seule 30 jours après l’ouverture du paiement en ligne, au plus tôt.'),
    until: loc(`Waiting until ${dayFr(st.day || '')}.`, `En attente jusqu’au ${dayFr(st.day || '')}.`),
    cost: loc(`Waiting: no fabric has a cost confirmed from the invoice at most the sale price${sale ? ` (${sale})` : ''}.`, `En attente : aucun tissu n’a un coût confirmé par la facture au plus égal au prix promotionnel${sale ? ` (${sale})` : ''}.`),
    days: loc('Waiting: no fabric has had 30 days of real selling at the normal price yet.', 'En attente : aucun tissu n’a encore 30 jours de vente réelle au prix normal.'),
    soldes: loc('Waiting: « soldes » only inside a legal sales period, with your confirmation (L310-3).', 'En attente : « soldes » seulement pendant une période légale de soldes, avec votre confirmation (L310-3).'),
    start: loc('Starts today.', 'Démarre aujourd’hui.'),
    running: loc(`Running from ${dayFr(st.from || '')} to ${dayFr(st.to || '')}.`, `En cours du ${dayFr(st.from || '')} au ${dayFr(st.to || '')}.`),
    ended: loc(`Ended (${dayFr(st.from || '')} to ${dayFr(st.to || '')}).`, `Terminée (du ${dayFr(st.from || '')} au ${dayFr(st.to || '')}).`),
    expired: loc('Not started: its latest last day has passed.', 'Non démarrée : son dernier jour possible est passé.'),
    full: loc('Waiting: 20 sales are already kept; remove an ended one so it can start.', 'En attente : 20 promotions sont déjà enregistrées ; supprimez-en une terminée pour qu’elle puisse démarrer.'),
  };
  return `<p class="flash" data-planned-state="${esc(st.state)}"><b>${t[st.state] || ''}</b></p>${outs ? `<p>${loc('These fabrics keep their normal price:', 'Ces tissus gardent leur prix normal :')}</p><ul>${outs}</ul>` : ''}`;
}

/** « Démarrer automatiquement au premier jour autorisé »: the sale the owner saves now, started by the server by itself. */
export function plannedPart(p: PricingView | null, can: boolean): string {
  if (!p) return '';
  const pl = p.planned || null, started = !!pl?.started, dis = can && !started ? '' : ' disabled', pct = pl?.pct ?? p.salePct ?? SALE_DEFAULT;
  const ids = new Set(pl?.ids || p.products.map(x => x.id));
  const opts = p.products.map(x => `<label class="check"><input type="checkbox" name="plannedIds" value="${esc(x.id)}"${ids.has(x.id) ? ' checked' : ''}${dis}> <span data-no-tr>${esc(x.ref)} ${esc(x.name)}</span></label>`).join('');
  return `<h3>${loc('Start automatically on the first allowed day', 'Démarrer automatiquement au premier jour autorisé')}</h3>
<p class="hint">${loc(`Save a sale now; the server starts it by itself, with no update of the site, on the first Paris day on which at least one of its fabrics has had 30 days in a row of real payment at the normal price (no promotion, no lower price) and a cost confirmed from the invoice at most the sale price. Only those fabrics are in it; the others keep their normal price. It runs for the days you set (at most ${SALE_MAX_DAYS}); then every price returns to normal by itself, and the next crossed-out price needs 30 new days. Until it starts, nothing on the site announces it, and you can change or delete it.`, `Enregistrez une promotion maintenant ; le serveur la démarre tout seul, sans mise à jour du site, le premier jour (heure de Paris) où au moins un de ses tissus a eu 30 jours de suite de paiement réel au prix normal (sans promotion ni prix plus bas) et un coût confirmé par la facture au plus égal au prix promotionnel. Seuls ces tissus y sont ; les autres gardent leur prix normal. Elle dure le nombre de jours choisi (au plus ${SALE_MAX_DAYS}) ; ensuite chaque prix redevient normal tout seul, et le prochain prix barré demande 30 nouveaux jours. Tant qu’elle n’a pas démarré, rien sur le site ne l’annonce, et vous pouvez la modifier ou la supprimer.`)}</p>
${pl ? plannedStateText(p) : `<p class="muted">${loc('No planned sale.', 'Aucune promotion prévue.')}</p>`}
${can ? `<form data-planned-form class="shop-form">
<label class="f"><span>${loc('Name shown to visitors (as typed, in every language; « soldes » only in a legal sales period)', 'Nom montré aux visiteurs (tel quel, dans toutes les langues ; « soldes » seulement pendant une période légale)')}</span><input name="plannedName" maxlength="60" required value="${esc(pl?.name || `−${pct} %`)}"${dis}></label>
<label class="f inline"><span>${loc('Reduction', 'Réduction')}</span> <input type="number" name="plannedPct" min="1" max="50" step="1" value="${pct}"${dis}> <span>${loc('% off the normal price', '% sur le prix normal')}</span></label>
<label class="f inline"><span>${loc('Length', 'Durée')}</span> <input type="number" name="plannedDays" min="1" max="${SALE_MAX_DAYS}" step="1" value="${pl?.days ?? PLANNED_DAYS_DEFAULT}"${dis}> <span>${loc('days', 'jours')}</span></label>
<label class="f inline"><span>${loc('Not before (optional)', 'Pas avant le (facultatif)')}</span> <input type="date" name="plannedEarliest" value="${esc(pl?.earliest || '')}" min="${esc(p.today)}"${dis}></label> <label class="f inline"><span>${loc('Ends on this day at the latest (optional)', 'Se termine au plus tard le (facultatif)')}</span> <input type="date" name="plannedLatest" value="${esc(pl?.latest || '')}" min="${esc(p.today)}"${dis}></label>
<fieldset class="sale-ids"><legend>${loc('Fabrics (a fabric added later is not in it)', 'Tissus (un tissu ajouté plus tard n’y est pas)')}</legend>${opts || `<p class="muted">${loc('No real fabric yet.', 'Pas encore de tissu réel.')}</p>`}</fieldset>
<label class="check"><input type="checkbox" name="plannedSoldesOk"${pl?.soldesOk ? ' checked' : ''}${dis}> ${loc('Only for a name with « soldes »: these fabrics were offered for sale and paid to the supplier at least one month before the sales period began (Code de commerce L310-3).', 'Seulement pour un nom avec « soldes » : ces tissus étaient en vente et payés au fournisseur au moins un mois avant le début de la période de soldes (Code de commerce L310-3).')}</label>
${started ? (pl!.started!.to < p.today ? `<p class="actions"><button class="btn ghost" type="button" data-planned-del>${loc('Clear this ended sale to plan a new one', 'Effacer cette promotion terminée pour en prévoir une nouvelle')}</button></p>` : '') : `<p class="actions"><button class="btn" type="submit">${loc('Save the planned sale', 'Enregistrer la promotion prévue')}</button>${pl ? ` <button class="btn ghost" type="button" data-planned-del>${loc('Delete it', 'La supprimer')}</button>` : ''}</p>`}<p class="flash" role="status" data-planned-msg></p></form>` : ''}`;
}

/** The planned sale form read back. Throws the first problem in plain words. */
export function plannedFromForm(f: FormData, prev: PlannedSale | null | undefined, today = parisDay()): PlannedSale {
  const g = (k: string) => String(f.get(k) || '').trim();
  const x: PlannedSale = { id: prev?.id || `p${Date.now().toString(36)}`, name: g('plannedName'), pct: Number(g('plannedPct')), days: Number(g('plannedDays')),
    ids: typeof f.getAll === 'function' ? f.getAll('plannedIds').map(String) : [],
    ...(g('plannedEarliest') ? { earliest: g('plannedEarliest') } : {}), ...(g('plannedLatest') ? { latest: g('plannedLatest') } : {}),
    ...(f.get('plannedSoldesOk') ? { soldesOk: prev?.soldesOk || today } : {}) };
  if (!x.ids.length) throw new Error(loc('Tick at least one fabric.', 'Cochez au moins un tissu.'));
  const e = plannedShapeError(x);
  if (e) throw new Error(e);
  return x;
}

/** The Christmas price: a plain lower price, never announced as a reduction (core/xmas.ts). */
export function xmasPart(p: PricingView | null, can: boolean): string {
  const x = p?.xmasPrice || null, v = x || XMAS_OWNER, dis = can ? '' : ' disabled';
  // each fabric gets the Christmas price only once its cost is entered, confirmed by the owner from the supplier invoice (VAT
  // and transport to the shop included) and at most that price (research-4dec/CHRISTMAS_PRICE.md §2.1 and §6, L442-5)
  const rows = x ? (p?.products || []).map(f => {
    const xp = Math.round((f.entered * (100 - x.pct)) / 100), on = costConfirmed(confirmed(p)[f.id], f.costMinor) ? confirmedDay(confirmed(p)[f.id]) : '';
    const box = on ? `<span>${loc('Confirmed from the invoice', 'Confirmé par la facture')} <small>(${esc(on)})</small></span>` : '';
    const why = !f.costMinor ? `<span class="flash">${loc('Keeps its normal price: enter on the fabric what one metre cost you, VAT and transport to you included.', 'Garde son prix normal : saisissez sur le tissu ce que vous coûte un mètre, TVA et transport jusqu’à vous compris.')}</span>`
      : f.costMinor > xp ? `<span class="bad">${loc(`Keeps its normal price: its cost (${eur(f.costMinor)}) is above the Christmas price; showing or selling under cost is forbidden (L442-5).`, `Garde son prix normal : son coût (${eur(f.costMinor)}) est au-dessus du prix de Noël ; afficher ou vendre à perte est interdit (L442-5).`)}</span>`
      : !on ? `<span class="flash">${loc(`Keeps its normal price until you confirm its cost (${eur(f.costMinor)} per metre) from the supplier invoice, VAT and transport to you included (tick « Confirmed from the invoice » in the table above).`, `Garde son prix normal tant que vous n’avez pas confirmé son coût (${eur(f.costMinor)} le mètre) par la facture du fournisseur, TVA et transport jusqu’à vous compris (cochez « Confirmé par la facture » dans le tableau ci-dessus).`)}</span>`
      : `<span>${loc('Cost confirmed: sells at the Christmas price.', 'Coût confirmé : vendu au prix de Noël.')}</span>`;
    return [`<b class="ref">${esc(f.ref)}</b>`, `<span data-no-tr>${esc(f.name)}</span>`, eur(f.normal), f.xmasSkip ? eur(f.normal) : eur(f.xmas ?? f.normal), `${box} ${why}`];
  }) : [];
  return `<h3>${loc('Christmas price', 'Prix de Noël')}</h3>
<p class="hint">${loc('For the days you set, every real fabric sells at the price you entered minus this percentage (3,00 € → 2,40 €/m with 20 %), everywhere: the shop, the basket, the checkout, orders, invoices and the advisor. It is a plain price: no crossed-out price, no percentage, no end date and no word like « Noël », « promo » or « réduction » is shown by it (legal check of 4 Dec 2026). After the last day the normal price comes back by itself, with no announcement (the server charges it from 00:00 in Paris). Only a fabric whose cost per metre is entered, confirmed by you from the supplier invoice (the « Confirmed from the invoice » tick above) and at most its Christmas price gets it; the others keep their normal price. While at least one fabric is at the Christmas price there is no countdown to Christmas; while none is, the season’s square timer counts to Christmas Day.', 'Pendant les jours choisis, chaque tissu réel se vend au prix saisi moins ce pourcentage (3,00 € → 2,40 €/m avec 20 %), partout : la boutique, le panier, la commande, les commandes, les factures et la conseillère. C’est un prix simple : aucun prix barré, aucun pourcentage, aucune date de fin et aucun mot comme « Noël », « promo » ou « réduction » n’est affiché à côté (vérification juridique du 4 déc. 2026). Après le dernier jour, le prix normal revient tout seul, sans annonce (le serveur le facture dès 00:00 à Paris). Seul un tissu dont le coût au mètre est saisi, confirmé par vous d’après la facture du fournisseur (la coche « Confirmé par la facture » ci-dessus) et au plus égal à son prix de Noël le reçoit ; les autres gardent leur prix normal. Tant qu’au moins un tissu est au prix de Noël, aucun compte à rebours vers Noël ; tant qu’aucun ne l’est, le minuteur carré de la saison compte jusqu’à Noël.')}</p>
<form data-xmas-form id="xmas-form" class="shop-form">
<label class="check"><input type="checkbox" name="xmasOn"${x ? ' checked' : ''}${dis}> ${loc('Christmas price on', 'Prix de Noël actif')}</label>
<label class="f inline"><span>${loc('Entered price −', 'Prix saisi −')}</span> <input type="number" name="xmasPct" min="1" max="50" step="1" value="${v.pct}"${dis}> <span>%</span></label>
<label class="f inline"><span>${loc('First day', 'Premier jour')}</span> <input type="date" name="xmasFrom" value="${esc(v.from)}"${dis}></label> <label class="f inline"><span>${loc('Last day (included, until 23:59 in Paris)', 'Dernier jour (inclus, jusqu’à 23:59 à Paris)')}</span> <input type="date" name="xmasTo" value="${esc(v.to)}"${dis}></label>
${can ? `<p class="actions"><button class="btn" type="submit">${loc('Save the Christmas price', 'Enregistrer le prix de Noël')}</button></p>` : ''}<p class="flash" role="status" data-xmas-msg></p></form>
${rows.length ? table([{ h: 'Item number' }, { h: 'Fabric' }, { h: loc('Normal price', 'Prix normal'), r: true }, { h: loc('Christmas price', 'Prix de Noël'), r: true }, { h: loc('Cost check', 'Contrôle du coût') }], rows, '') : ''}`;
}

/** The Christmas price form read back: the setting, or null for none. Throws the first problem in plain words. */
export function xmasFromForm(f: FormData, prev?: XmasPrice | null): XmasPrice | null {
  if (!f.get('xmasOn')) return null;
  // the fabrics whose cost the owner confirmed, each with the day he first confirmed it (kept as the record)
  const ids = typeof f.getAll === 'function' ? f.getAll('xmasChecked').map(String) : [];
  // (since 4 Dec 2026 the one tick lives in the fabrics table, settings.costChecked; a record kept here by the first version stays)
  const checked = ids.length ? Object.fromEntries(ids.map(id => [id, prev?.checked?.[id] || parisDay()])) : prev?.checked;
  const x: XmasPrice = { pct: Number(f.get('xmasPct')), from: String(f.get('xmasFrom') || ''), to: String(f.get('xmasTo') || ''), ...(checked && Object.keys(checked).length ? { checked } : {}) };
  const e = xmasShapeError(x);
  if (e) throw new Error(e);
  return x;
}

// ---------- the Déstockage (Owner's order 3 of 10 Dec 2026, core/clearance.ts) ----------
type DstLog = { at: string; id: string; action: string; minor: number | null; colours: string | null; by: string };
const DST_ACTION: Record<string, [string, string]> = { in: ['Put in', 'Mis en déstockage'], out: ['Taken out', 'Retiré'], changed: ['Price or colours changed', 'Prix ou coloris changés'],
  'menu:auto': ['Menu entry: automatic', 'Entrée du menu : automatique'], 'menu:always': ['Menu entry: always shown', 'Entrée du menu : toujours affichée'], 'menu:never': ['Menu entry: never shown', 'Entrée du menu : jamais affichée'] };
const MENU_OPTS: [string, string, string][] = [['auto', 'Automatic: only while a fabric is in it', 'Automatique : seulement quand un tissu y est'], ['always', 'Always shown', 'Toujours affichée'], ['never', 'Never shown', 'Jamais affichée']];
/** The products the Déstockage checks need, from the panel's view (the same facts the server checks with). */
// the Christmas price running today is the bar too, as on the server (finisher review of 10 Dec 2026)
const xmasToday = (p: PricingView) => !!p.xmasPrice && p.xmasPrice.from <= p.today && p.today <= p.xmasPrice.to;
const dstProducts = (p: PricingView) => new Map<string, ClearanceProduct>(p.products.map(x => [x.id, { name: x.name, normal: x.normal, costMinor: x.costMinor, colours: (x.colours || []).map(c => ({ id: c.id, normal: c.normal })),
  ...(xmasToday(p) && x.xmas && !x.xmasSkip && x.xmas < x.normal ? { selling: x.xmas } : {}) }]));
/**
 * The Déstockage part of the pricing panel: the rule in plain words, the list of the fabrics in it (each with its state on
 * the shop today and a button to take it out), the form to put a fabric in (the price shoppers pay, the whole fabric or
 * chosen colours, the owner's tick when no cost is confirmed), the menu entry's switch and the record of changes.
 */
export function clearancePart(p: PricingView | null, can: boolean): string {
  if (!p) return '';
  const list = p.clearance || [], live = new Map((p.clearanceLive || []).map(e => [e.id, e])), byId = new Map(p.products.map(x => [x.id, x]));
  const colourNames = (id: string, ids?: string[]) => ids ? ids.map(c => byId.get(id)?.colours?.find(x => x.id === c)?.name || c.toUpperCase()).join(', ') : loc('All colours', 'Tous les coloris');
  const rows = list.map(e => {
    const f = byId.get(e.id), l = live.get(e.id);
    const state = l ? `<span>${loc('On the shop', 'En boutique')}</span> <small>${l.was ? loc(`(crossed-out earlier price ${eur(l.was)} allowed by the 30-day rule)`, `(prix barré ${eur(l.was)} permis par la règle des 30 jours)`) : loc('(the clearance price shows alone, without a crossed-out price)', '(le prix de déstockage s’affiche seul, sans prix barré)')}</small>`
      : `<span class="bad">${loc('Not applied today: it no longer passes the checks (its normal price or its cost changed). It sells at its normal price; change its price or take it out.', 'Non appliqué aujourd’hui : il ne passe plus les contrôles (son prix normal ou son coût a changé). Il se vend à son prix normal ; changez son prix ou retirez-le.')}</span>`;
    return [`<b class="ref">${esc(f?.ref || e.id.toUpperCase())}</b>`, `<span data-no-tr>${esc(f?.name || e.id)}</span>`, `<span data-no-tr>${esc(colourNames(e.id, e.colours))}</span>`, eur(e.minor), f ? eur(f.normal) : '', `<span data-no-tr>${esc(dayFr(e.since))}</span>`, state,
      can ? `<button class="btn ghost small" type="button" data-dst-out="${esc(e.id)}">${loc('Take out', 'Retirer')}</button>` : ''];
  });
  const menu = p.clearanceMenu || 'auto';
  const opts = p.products.map(x => `<option value="${esc(x.id)}">${esc(x.ref)} ${esc(x.name)}</option>`).join('');
  const colourSets = p.products.map((x, i) => `<div class="sale-ids" data-dst-for="${esc(x.id)}"${i ? ' hidden' : ''}>${(x.colours || []).map(c => `<label class="check"><input type="checkbox" name="dstColours" value="${esc(c.id)}"> <span data-no-tr>${esc(c.name || c.id.toUpperCase())}</span></label>`).join('')}</div>`).join('');
  const log = (p.clearanceLog || []).map(r => [`<span data-no-tr>${esc(r.at.slice(0, 16).replace('T', ' '))}</span>`, `<span data-no-tr>${esc(r.id ? byId.get(r.id)?.name || r.id : '')}</span>`, loc(...(DST_ACTION[r.action] || [r.action, r.action])), r.minor ? eur(r.minor) : '', `<span data-no-tr>${esc(r.colours ? colourNames(r.id, r.colours.split(',')) : '')}</span>`]);
  return `<h3 id="dst-h">Déstockage</h3>
<p class="hint">${loc('When you want to clear a fabric, put it in Déstockage at a lower price: for the whole fabric, or for the colours you choose. It then shows on the « Déstockage » page and its menu entry, right after « Fabrics », in six languages. The clearance price is the price shoppers pay per metre, VAT included. It must be below the fabric’s normal shown price and never under its cost (Code de commerce L442-5): with a cost confirmed from the invoice, the server checks it; without one, you tick that this price is not under what one metre cost you. A crossed-out earlier price and a percentage show only after 30 days in a row of real payment at the normal price (Code de la consommation L112-1-1), and for at most 30 days; otherwise the clearance price shows alone, with the word « Déstockage ». A fabric in Déstockage is in no other sale and keeps its clearance price during the planned January sale; while the Christmas price runs, the clearance price must be below it too. Chosen colours in Déstockage keep the whole fabric out of other sales, and after it leaves Déstockage its next crossed-out price needs 30 new days at the normal price. The words « soldes » and « liquidation » are never used for it.', 'Quand vous voulez écouler un tissu, mettez-le en déstockage à un prix plus bas : pour tout le tissu, ou pour les coloris choisis. Il apparaît alors sur la page « Déstockage » et dans son entrée de menu, juste après « Tissus », en six langues. Le prix de déstockage est le prix que paient les clients au mètre, TVA comprise. Il doit être inférieur au prix normal affiché du tissu et jamais sous son coût (Code de commerce L442-5) : avec un coût confirmé par la facture, le serveur le vérifie ; sans lui, vous cochez que ce prix n’est pas sous ce que vous coûte un mètre. Un prix barré et un pourcentage ne s’affichent qu’après 30 jours de suite de paiement réel au prix normal (Code de la consommation L112-1-1), et pendant 30 jours au plus ; sinon le prix de déstockage s’affiche seul, avec le mot « Déstockage ». Un tissu en déstockage n’est dans aucune autre promotion et garde son prix de déstockage pendant la promotion prévue de janvier ; pendant le prix de Noël, le prix de déstockage doit aussi lui être inférieur. Des coloris choisis en déstockage tiennent tout le tissu hors des autres promotions, et après sa sortie du déstockage son prochain prix barré demande 30 nouveaux jours au prix normal. Les mots « soldes » et « liquidation » ne sont jamais employés pour lui.')}</p>
${rows.length ? table([{ h: 'Item number' }, { h: 'Fabric' }, { h: loc('Colours', 'Coloris') }, { h: loc('Clearance price', 'Prix de déstockage'), r: true }, { h: loc('Normal price', 'Prix normal'), r: true }, { h: loc('Since', 'Depuis') }, { h: loc('Today', 'Aujourd’hui') }, { h: '' }], rows, '') : `<p class="muted">${loc('Nothing is in Déstockage.', 'Rien n’est en déstockage.')}</p>`}
${can ? `<form data-dst-form class="shop-form"><h4>${loc('Put a fabric in Déstockage (or change its price)', 'Mettre un tissu en déstockage (ou changer son prix)')}</h4>
<label class="f"><span>${loc('Fabric', 'Tissu')}</span><select name="dstId" required>${opts}</select></label>
<label class="f inline"><span>${loc('Clearance price per metre', 'Prix de déstockage au mètre')}</span> <input name="dstPrice" inputmode="decimal" required pattern="\\d{1,5}([.,]\\d{1,2})?" placeholder="3,00" size="7"> <span>€</span></label>
<p class="hint">${loc('This is the price shoppers pay per metre, VAT included (not the price you enter on the fabric): below its normal shown price, never under its cost.', 'C’est le prix que paient les clients au mètre, TVA comprise (pas le prix saisi sur le tissu) : inférieur à son prix normal affiché, jamais sous son coût.')}</p>
<fieldset><legend>${loc('For', 'Pour')}</legend><label class="check"><input type="radio" name="dstWhat" value="all" checked> ${loc('The whole fabric', 'Tout le tissu')}</label> <label class="check"><input type="radio" name="dstWhat" value="some"> ${loc('Only these colours:', 'Seulement ces coloris :')}</label>${colourSets}</fieldset>
<label class="check"><input type="checkbox" name="dstNoCost"> ${loc('Only when no cost is confirmed from the invoice: I checked that this price is not under what one metre of this fabric cost me, VAT and transport to me included (Code de commerce L442-5).', 'Seulement si aucun coût n’est confirmé par la facture : j’ai vérifié que ce prix n’est pas sous ce que me coûte un mètre de ce tissu, TVA et transport jusqu’à moi compris (Code de commerce L442-5).')}</label>
<p class="actions"><button class="btn" type="submit">${loc('Put in Déstockage', 'Mettre en déstockage')}</button></p><p class="flash" role="status" data-dst-msg></p></form>` : ''}
${can ? `<form data-dst-menu-form class="shop-form"><label class="f inline"><span>${loc('« Déstockage » in the menu', '« Déstockage » dans le menu')}</span> <select name="dstMenu">${MENU_OPTS.map(([v, en, fr]) => `<option value="${v}"${menu === v ? ' selected' : ''}>${loc(en, fr)}</option>`).join('')}</select></label>
<p class="hint">${loc('Automatic: the entry and the page show only while a fabric is in Déstockage. While it is empty the page stays out of search engines.', 'Automatique : l’entrée et la page n’apparaissent que tant qu’un tissu est en déstockage. Tant qu’elle est vide, la page reste hors des moteurs de recherche.')}</p>
<p class="actions"><button class="btn ghost" type="submit">${loc('Save the menu entry', 'Enregistrer l’entrée du menu')}</button></p><p class="flash" role="status" data-dst-menu-msg></p></form>` : `<p>${loc('« Déstockage » in the menu', '« Déstockage » dans le menu')}: <b>${loc(...(MENU_OPTS.find(o => o[0] === menu) || MENU_OPTS[0]).slice(1) as [string, string])}</b></p>`}
${log.length ? `<h4>${loc('Record of changes', 'Historique des changements')}</h4>${table([{ h: loc('When (UTC)', 'Quand (UTC)') }, { h: 'Fabric' }, { h: loc('Change', 'Changement') }, { h: loc('Clearance price', 'Prix de déstockage'), r: true }, { h: loc('Colours', 'Coloris') }], log, '')}` : ''}`;
}
/** The euros typed (« 3,00 », « 3.5 », « 3 ») in cents, or NaN. */
const centsOf = (s: string) => /^\d{1,5}([.,]\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s.trim().replace(',', '.')) * 100) : NaN;
/** The Déstockage form read back into the list the server checks again: the same price and colours keep their first day; a
 * new fabric, price or colours starts today. Throws every problem in plain words (core/clearance.ts, the server's rule). */
export function clearanceFromForm(f: FormData, p: PricingView, today = parisDay()): ClearanceEntry[] {
  const id = String(f.get('dstId') || ''), prod = p.products.find(x => x.id === id);
  if (!prod) throw new Error(loc('Choose a fabric.', 'Choisissez un tissu.'));
  const minor = centsOf(String(f.get('dstPrice') || ''));
  if (!Number.isInteger(minor) || minor <= 0) throw new Error(loc('Type the clearance price per metre in euros, for example 3,00.', 'Saisissez le prix de déstockage au mètre en euros, par exemple 3,00.'));
  const some = f.get('dstWhat') === 'some', own = new Set((prod.colours || []).map(c => c.id));
  const colours = some ? (typeof f.getAll === 'function' ? f.getAll('dstColours').map(String) : []).filter(c => own.has(c)) : undefined;
  if (some && !colours!.length) throw new Error(loc('Tick at least one colour, or choose the whole fabric.', 'Cochez au moins un coloris, ou choisissez tout le tissu.'));
  const before = p.clearance || [], was = before.find(e => e.id === id);
  const same = !!was && was.minor === minor && JSON.stringify(was.colours || null) === JSON.stringify(colours || null);
  const entry: ClearanceEntry = same ? was! : { id, minor, ...(colours ? { colours } : {}), since: today, ...(f.get('dstNoCost') ? { noCost: { day: today, minor } } : {}) };
  const next = was ? before.map(e => e.id === id ? entry : e) : [...before, entry];
  const problems = clearanceProblems(next, before, { today, products: dstProducts(p), checked: p.costChecked, sales: p.sales || [] });
  if (problems.length) throw new Error(problems.join(' '));
  return next;
}
/** The list without a fabric (taking out is always allowed); undefined when nothing is left. */
export const clearanceOut = (p: PricingView, id: string): ClearanceEntry[] | undefined => { const l = (p.clearance || []).filter(e => e.id !== id); return l.length ? l : undefined; };
/** The menu switch read back: undefined for automatic. */
export const clearanceMenuFromForm = (f: FormData): ClearanceMenu | undefined => { const v = String(f.get('dstMenu') || ''); return v === 'always' || v === 'never' ? v : undefined; };

/** Saving the rule and the sales through the shop settings (the server refuses what the law or the rule forbids). */
export function bindPricing(root: HTMLElement, p: PricingView | null, write: (fn: (s: ShopSettings) => void) => Promise<void>, reload: () => void) {
  const say = (sel: string, m: string, ok: boolean) => { const el = root.querySelector<HTMLElement>(sel); if (el) { el.className = `flash ${ok ? 'ok' : 'bad'}`; el.textContent = m; } };
  root.querySelector<HTMLFormElement>('[data-pricing-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement), mk = Number(f.get('markupPct')), pct = Number(f.get('salePct'));
    if (!markupPctOk(mk) || !salePctOk(pct)) return say('[data-pricing-msg]', loc('The markup is a whole number from 0 to 100, the sale from 1 to 50.', 'La majoration est un nombre entier de 0 à 100, la promotion de 1 à 50.'), false);
    try {
      await write(s => { if (mk === MARKUP_DEFAULT) delete s.markupPct; else s.markupPct = mk; if (pct === SALE_DEFAULT) delete s.salePct; else s.salePct = pct; });
      say('[data-pricing-msg]', loc('Saved. The shop shows the new prices at the next update of the site.', 'Enregistré. La boutique montre les nouveaux prix à la prochaine mise à jour du site.'), true); reload();
    } catch (err) { say('[data-pricing-msg]', `${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
  root.querySelector<HTMLFormElement>('[data-sale-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement), ids = f.getAll('saleIds').map(String);
    const sale: Sale = { id: `s${Date.now().toString(36)}`, name: String(f.get('saleName') || '').trim(), from: String(f.get('saleFrom') || ''), to: String(f.get('saleTo') || ''), pct: p?.salePct ?? SALE_DEFAULT, ids };
    if (!ids.length) return say('[data-sale-msg]', loc('Tick at least one fabric.', 'Cochez au moins un tissu.'), false);
    try { await write(s => { s.sales = [...(s.sales || []), sale]; }); say('[data-sale-msg]', loc('Sale saved.', 'Promotion enregistrée.'), true); reload(); }
    catch (err) { say('[data-sale-msg]', `${loc('Refused by the pricing rule:', 'Refusée par la règle des prix :')} ${(err as Error).message}`, false); }
  });
  root.querySelector<HTMLFormElement>('[data-xmas-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const x = xmasFromForm(new FormData(e.target as HTMLFormElement), p?.xmasPrice);
      await write(s => { if (x) s.xmasPrice = x; else delete s.xmasPrice; });
      // what really happens (Christmas check of 4 Dec 2026, item 4): off, nothing shows; on, only fabrics whose cost is confirmed
      const n = x ? (p?.products || []).filter(f => { const c = costConfirmed(confirmed(p)[f.id], f.costMinor); return c && Math.round((f.entered * (100 - x.pct)) / 100) >= (f.costMinor || 0); }).length : 0;
      say('[data-xmas-msg]', !x ? loc('Saved. Christmas price off: nothing about it shows anywhere, and every fabric sells at its normal price.', 'Enregistré. Prix de Noël désactivé : rien n’en apparaît nulle part, et chaque tissu se vend à son prix normal.')
        : !n ? loc('Saved, but no fabric gets it: none has a cost confirmed from the invoice at most the Christmas price, so every fabric keeps its normal price and nothing shows.', 'Enregistré, mais aucun tissu ne l’a : aucun n’a un coût confirmé par la facture au plus égal au prix de Noël, donc chaque tissu garde son prix normal et rien n’apparaît.')
        : loc(`Saved. On its days, only the ${n} fabric(s) whose cost is confirmed from the invoice at most the Christmas price sell at it: in the basket, the checkout, orders and the advisor at once, on the fabric pages at the next update of the site. The others keep their normal price.`, `Enregistré. Pendant ses jours, seuls les ${n} tissu(s) dont le coût est confirmé par la facture au plus égal au prix de Noël se vendent à ce prix : dans le panier, la commande, les commandes et la conseillère tout de suite, sur les pages des tissus à la prochaine mise à jour du site. Les autres gardent leur prix normal.`), true); reload();
    } catch (err) { say('[data-xmas-msg]', `${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
  root.querySelector<HTMLFormElement>('[data-cost-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    const ids = new FormData(e.target as HTMLFormElement).getAll('costChecked').map(String), prev = confirmed(p);
    try {
      const c = costCheckedFromForm(ids, prev, p?.products || []);
      await write(s => { if (Object.keys(c).length) s.costChecked = c; else delete s.costChecked; });
      say('[data-cost-msg]', loc('Saved. Only these fabrics may be in a sale or get the Christmas price, never under their cost.', 'Enregistré. Seuls ces tissus peuvent être en promotion ou avoir le prix de Noël, jamais sous leur coût.'), true); reload();
    } catch (err) { say('[data-cost-msg]', `${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
  root.querySelector<HTMLFormElement>('[data-planned-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const x = plannedFromForm(new FormData(e.target as HTMLFormElement), p?.planned);
      await write(s => { s.planned = x; });
      say('[data-planned-msg]', loc('Saved. It starts by itself on its first allowed day; nothing shows on the site before then.', 'Enregistrée. Elle démarre toute seule à son premier jour autorisé ; rien n’apparaît sur le site avant.'), true); reload();
    } catch (err) { say('[data-planned-msg]', `${loc('Not saved:', 'Non enregistrée :')} ${(err as Error).message}`, false); }
  });
  // the Déstockage (core/clearance.ts): put in or change, take out, the menu entry (the server checks and logs every change)
  const dstForm = root.querySelector<HTMLFormElement>('[data-dst-form]');
  const dstColours = () => { const id = (dstForm?.elements.namedItem('dstId') as HTMLSelectElement | null)?.value; dstForm?.querySelectorAll<HTMLElement>('[data-dst-for]').forEach(d => { d.hidden = d.dataset.dstFor !== id; d.querySelectorAll('input').forEach(i => { i.disabled = d.hidden; }); }); };
  dstForm?.querySelector('select[name=dstId]')?.addEventListener('change', dstColours); dstColours();
  dstForm?.addEventListener('submit', async e => {
    e.preventDefault();
    try {
      if (!p) return;
      const list = clearanceFromForm(new FormData(dstForm), p);
      await write(s => { s.clearance = list; });
      say('[data-dst-msg]', loc('Saved. The fabric shows in Déstockage at this price within a minute (basket, checkout, menu and its page), on the fabric pages at the next update of the site.', 'Enregistré. Le tissu apparaît en déstockage à ce prix d’ici une minute (panier, commande, menu et sa page), sur les pages des tissus à la prochaine mise à jour du site.'), true); reload();
    } catch (err) { say('[data-dst-msg]', `${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
  root.querySelector<HTMLFormElement>('[data-dst-menu-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    const v = clearanceMenuFromForm(new FormData(e.target as HTMLFormElement));
    try { await write(s => { if (v) s.clearanceMenu = v; else delete s.clearanceMenu; }); say('[data-dst-menu-msg]', loc('Saved. The menu follows within a minute.', 'Enregistré. Le menu suit d’ici une minute.'), true); reload(); }
    catch (err) { say('[data-dst-menu-msg]', `${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
  root.addEventListener('click', async e => {
    const out = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-dst-out]');
    if (out && p) {
      try { const l = clearanceOut(p, out.dataset.dstOut!); await write(s => { if (l) s.clearance = l; else delete s.clearance; }); reload(); }
      catch (err) { say('[data-dst-msg]', `${loc('Not taken out:', 'Non retiré :')} ${(err as Error).message}`, false); }
      return;
    }
    if ((e.target as HTMLElement).closest('[data-planned-del]')) {
      try { await write(s => { delete s.planned; }); reload(); } catch (err) { say('[data-planned-msg]', `${loc('Not deleted:', 'Non supprimée :')} ${(err as Error).message}`, false); }
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sale-del]');
    if (!b) return;
    try { await write(s => { s.sales = (s.sales || []).filter(x => x.id !== b.dataset.saleDel); if (!s.sales.length) delete s.sales; }); reload(); }
    catch (err) { say('[data-sale-msg]', `${loc('Not removed:', 'Non retirée :')} ${(err as Error).message}`, false); }
  });
}
