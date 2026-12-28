// "Atelier" (Project Omega): the delivery part of the ticket, the parcel bar and the postage ladder, as HTML.
// One builder for the static pages (views/site.ts) and the browser (client/delivery-shop.ts), so a page drawn by the
// build and one redrawn after a change of length or country are the same. Contract C2: while the owners have not ticked
// "confirmed", every function here returns '' and no postage figure, total, ladder or parcel bar is on the shop.
// Every figure comes from core/shipping.ts through core/atelier.ts, the functions the server prices orders with.
import type { Lang } from './types.ts';
import { DELIVERY_COUNTRIES, eurText, isConfirmed, kgText, ladder, lenText, num, parcelBand, pickOption, quote, type ParcelLine, type ShopDelivery } from './atelier.ts';
import { LANGS } from './i18n.ts';
import { MARKETS } from '../config/markets.ts';
import { SERVICES, type DeliveryOption, type Service } from './shipping.ts';

/** The words the builders need, in the page's language (the dictionaries' keys are named beside each). */
export type DeliveryWords = {
  /** at.t.post */ post: string; /** cart.total */ total: string; /** at.more, with {len} */ more: string; /** at.t.country */ country: string;
  /** at.parcel */ parcel: string; /** at.upTo */ upTo: string; /** co.noShip */ none: string; /** at.ladderCap */ ladderCap: string;
  /** co.ship.<service> */ services: Partial<Record<Service, string>>;
  /** co.days, with {a} and {b}: the working days beside the service (viewer test, 28 Dec 2026: before the checkout) */ days?: string;
};
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** The working days a service takes to a country: the market's own delay for that service, or its home delivery delay (the
 * figures the checkout shows beside each option, config/markets.ts). */
export function serviceDays(country: string, service: string): [number, number] | null {
  const m = MARKETS.find(x => x.country === country);
  const hit = m?.methods.find(x => x.id === service) || m?.methods.find(x => x.id === 'home') || m?.methods[0];
  return hit ? hit.days : null;
}
/** « Point relais · 2 à 4 jours ouvrés »: the service, then its days when the words carry them. */
export const serviceLine = (w: Pick<DeliveryWords, 'services' | 'days'>, country: string, service: Service): string => {
  const d = w.days ? serviceDays(country, service) : null;
  return [w.services[service] || service, d ? w.days!.replace('{a}', String(d[0])).replace('{b}', String(d[1])) : ''].filter(Boolean).join(' · ');
};
/** A country's name in the page's language. */
export const countryName = (cc: string, l: Lang) => { try { return new Intl.DisplayNames([LANGS[l].intl], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
/** The delivery country of a visitor: the `linore_country` cookie when the shop delivers there, else France. Never the
 * language of the page. */
export const deliveryCountry = (cookie: string | undefined): string => {
  const m = /(?:^|; )linore_country=([A-Z]{2})/.exec(cookie || '');
  return m && (DELIVERY_COUNTRIES as readonly string[]).includes(m[1]) ? m[1] : 'FR';
};
const countrySelect = (id: string, country: string, l: Lang, label: string) =>
  `<label class="sr" for="${id}">${esc(label)}</label><select id="${id}" class="at-t-country" data-t-country autocomplete="country">${DELIVERY_COUNTRIES.map(cc => `<option value="${cc}"${cc === country ? ' selected' : ''}>${esc(countryName(cc, l))}</option>`).join('')}</select>`;
export interface TicketIn {
  /** what the parcel holds */ lines: ParcelLine[]; /** the fabric amount, cents */ subtotalMinor: number; country: string; service?: string;
  cfg: ShopDelivery | null | undefined; day: string; lang: Lang; words: DeliveryWords;
  /** the fabric a "more for the same postage" sentence speaks of (the page's own fabric), and its step */ extra?: Pick<ParcelLine, 'unit' | 'gsm' | 'widthCm' | 'weightGm'>; stepCm?: number;
  /** id of the country field (one per page) */ id?: string;
  /** price with the stored (not yet confirmed) table, as the basket does; the page then says it is an estimate */ estimate?: boolean;
}
/** What the ticket knows once delivery is confirmed: the option priced, the total, and how much more travels for the same postage. */
export function ticketQuote(o: TicketIn): { option: DeliveryOption; options: DeliveryOption[]; grams: number; totalMinor: number; moreCm: number; fill: number } | null {
  if (!o.cfg || (!isConfirmed(o.cfg) && !o.estimate)) return null;
  const q = quote(o.lines, o.country, o.day, o.cfg!), option = pickOption(q.options, o.service);
  if (!option) return null;
  const band = parcelBand(o.lines, option, o.cfg!, o.extra || { unit: 'm' }, o.stepCm || 10);
  return { option, options: q.options, grams: band.grams, totalMinor: o.subtotalMinor + option.priceMinor, moreCm: band.moreCm, fill: band.fill };
}
/** « X m more for the same postage » speaks only of a fabric sold by the metre, named in `extra`: never of a fixed piece,
 * and never of a basket holding pieces only (viewer re-test, 28 Dec 2026: a piece's page and basket said « Encore 2 m »). */
const metresMore = (o: Pick<TicketIn, 'extra' | 'stepCm'>, moreCm: number) => o.extra?.unit === 'm' && moreCm >= (o.stepCm || 10);
/**
 * The delivery rows of a ticket: postage for the chosen country (the cheapest service, named), the total, and "X more
 * metres for the same postage". '' while delivery prices are not confirmed. A country the shop cannot price shows the
 * country field and one sentence, never a figure.
 */
export function ticketDelivery(o: TicketIn): string {
  if (!o.cfg || (!isConfirmed(o.cfg) && !o.estimate)) return '';
  const w = o.words, id = o.id || 't-country', sel = countrySelect(id, o.country, o.lang, w.country), q = ticketQuote(o);
  if (!q) return `<p class="at-t-row"><span class="at-t-k">${esc(w.post)} · ${sel}</span><strong>–</strong></p><p class="help">${esc(w.none)}</p>`;
  const more = metresMore(o, q.moreCm) ? `<p class="help at-t-more" data-t-more>${esc(w.more).replace('{len}', num(lenText(q.moreCm, o.lang)))}</p>` : '';
  return `<p class="at-t-row"><span class="at-t-k">${esc(w.post)} · ${sel}<small data-t-days>${esc(serviceLine(w, o.country, q.option.service))}</small></span><strong data-t-postage>${num(eurText(q.option.priceMinor, o.lang))}</strong></p>`
    + `<p class="at-t-row at-t-sum"><span class="at-t-k">${esc(w.total)}</span><strong data-t-sum>${num(eurText(q.totalMinor, o.lang))}</strong></p>${more}`;
}
/** The parcel bar of the basket: how full the weight band is, and what still travels for the same postage. '' when unconfirmed. */
export function parcelBar(o: TicketIn): string {
  const q = ticketQuote(o);
  if (!q) return '';
  const pct = Math.round(q.fill * 100);
  const more = metresMore(o, q.moreCm) ? `<p class="at-parcel-more">${esc(o.words.more).replace('{len}', num(lenText(q.moreCm, o.lang)))}</p>` : '';
  return `<div class="at-parcel" data-parcel-bar><p class="at-parcel-h"><span>${esc(o.words.parcel)}</span>${num(`${kgText(q.grams, o.lang)} / ${kgText(q.option.maxGrams, o.lang)}`)}</p>`
    + `<div class="at-parcel-track" dir="ltr" role="img" aria-label="${pct} %"><i style="width:${pct}%"></i></div>${more}</div>`;
}
/** The postage ladder of one fabric for a country: a real table (up to, then one column per service). '' when unconfirmed. */
export function ladderHtml(p: Parameters<typeof ladder>[0], country: string, cfg: ShopDelivery | null | undefined, day: string, l: Lang, w: DeliveryWords): string {
  if (!isConfirmed(cfg)) return '';
  const rows = ladder(p, country, day, cfg!);
  if (!rows.length) return '';
  const services = SERVICES.filter(s => rows.some(r => r.prices[s] !== undefined)).sort((a, b) => (rows[0].prices[a] ?? 1e9) - (rows[0].prices[b] ?? 1e9));
  return `<table class="at-ladder"><caption class="sr">${esc(w.ladderCap)}</caption><thead><tr><th scope="col">${esc(w.upTo)}</th>${services.map(s => `<th scope="col">${esc(w.services[s] || s)}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map(r => `<tr><th scope="row">${num(lenText(r.upToCm, l))}</th>${services.map(s => `<td>${r.prices[s] === undefined ? '' : num(eurText(r.prices[s]!, l))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
