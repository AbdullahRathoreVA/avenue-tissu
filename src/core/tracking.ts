// Consent-aware measurement. Nothing is measured without consent; Meta events are only *built*
// (for the inspector) and never sent from the demo. Browser and server copies share event_id for deduplication.
export interface ConsentState { v: 1; analytics: boolean; marketing: boolean; at: string }
export const NO_CONSENT: ConsentState = { v: 1, analytics: false, marketing: false, at: '' };
/** The events that also map to an advertising platform's standard event. */
export type AdEventName = 'page_view' | 'view_item' | 'search' | 'add_to_cart' | 'begin_checkout' | 'add_payment_info' | 'purchase';
/** The shop's own steps (Project Omega, contract C5): sent to the shop's server only, never to an advertising platform. */
export const SHOP_EVENTS = ['view_item_list', 'select_item', 'hero_next', 'hero_cta', 'select_colour', 'select_garment', 'view_real_photo', 'view_sewing_idea', 'open_3d', 'length_help',
  'view_cart', 'remove_from_cart', 'add_shipping_info', 'checkout_error', 'filter_use', 'journal_read', 'journal_to_product', 'chat_open', 'chat_to_product', 'sign_up', 'view_item_30s'] as const;
export type EventName = AdEventName | typeof SHOP_EVENTS[number];
/** The events whose label (a product, garment, list, filter, service or field name; never something typed) is kept. */
export const LABELLED_EVENTS: readonly string[] = ['view_item', 'add_to_cart', 'view_item_list', 'select_item', 'hero_next', 'hero_cta', 'select_colour', 'select_garment', 'view_real_photo', 'view_sewing_idea', 'open_3d',
  'remove_from_cart', 'add_shipping_info', 'checkout_error', 'filter_use', 'journal_read', 'journal_to_product', 'chat_to_product', 'view_item_30s'];
/**
 * Which picture a click showed, read after the click's own handler ran (finisher review of 10 Dec 2026: since the fabric
 * leads, pressing the home bubble shows the model, and it was counted as « Looked at the fabric picture »): the bubble
 * pressed, the product page's jump button now offering the fabric back, a model thumbnail, « Porté » in a listing.
 */
export function pictureEvent(t: { bubble?: string | null; jumpOnIdea?: boolean; thumbIdea?: boolean; view?: string }): 'view_sewing_idea' | 'view_real_photo' {
  const idea = t.bubble !== undefined ? t.bubble === 'true' : t.jumpOnIdea !== undefined ? t.jumpOnIdea : t.thumbIdea !== undefined ? t.thumbIdea : t.view === 'worn';
  return idea ? 'view_sewing_idea' : 'view_real_photo';
}
/** A fabric's page in view this long makes one view_item_30s step (and may ring the owner's phone: worker/visits.ts). */
export const LOOK_MS = 30_000;
export const isAdEvent = (n: string): n is AdEventName => Object.hasOwn(META_NAME, n);
export const META_NAME: Record<AdEventName, string> = {
  page_view: 'PageView', view_item: 'ViewContent', search: 'Search', add_to_cart: 'AddToCart',
  begin_checkout: 'InitiateCheckout', add_payment_info: 'AddPaymentInfo', purchase: 'Purchase',
};
export interface EventData { ids?: string[]; valueMinor?: number; currency?: string; query?: string; items?: { id: string; quantity: number }[] }
export function eventId(seed: string): string {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return `ev_${(h >>> 0).toString(36)}_${seed.length.toString(36)}`;
}
/** The pair a production setup would send: Pixel in the browser, Conversions API from the server, same event_id. */
export function metaPair(name: EventName, d: EventData, consent: ConsentState, ctx: { url: string; id: string; time: number }) {
  if (!consent.marketing || !isAdEvent(name)) return null;
  const custom: Record<string, unknown> = {};
  if (d.ids?.length) { custom.content_ids = d.ids; custom.content_type = 'product'; }
  if (d.items?.length) { custom.contents = d.items; custom.num_items = d.items.reduce((s, i) => s + i.quantity, 0); }
  if (d.valueMinor !== undefined) { custom.value = d.valueMinor / 100; custom.currency = d.currency || 'EUR'; }
  if (d.query) custom.search_string = d.query;
  return {
    pixel: { call: 'fbq', args: ['track', META_NAME[name], custom, { eventID: ctx.id }] },
    capi: {
      event_name: META_NAME[name], event_time: Math.floor(ctx.time / 1000), event_id: ctx.id, action_source: 'website', event_source_url: ctx.url,
      user_data: { client_ip_address: '(added by the server)', client_user_agent: '(added by the server)', fbp: '(_fbp cookie, if set)', em: name === 'purchase' ? '(SHA-256 of e-mail, server side)' : undefined },
      custom_data: custom,
    },
    sent: false, reason: 'demo: events are shown here and never sent to Meta',
  };
}
/** Where a visit came from, in the owner's words (taxonomy adapted from the Alrobel admin). */
export function channelOf(utm: { source?: string; medium?: string }, referrer = ''): string {
  const s = (utm.source || '').toLowerCase(), m = (utm.medium || '').toLowerCase(), r = referrer.toLowerCase();
  if (/cpc|paid|ads|ppc/.test(m)) return 'paid';
  if (m === 'email' || /newsletter|brevo|mail/.test(s)) return 'email';
  if (/chatgpt|openai|perplexity|gemini|copilot|claude/.test(s + r)) return 'ai';
  if (/instagram|facebook|fb|meta|tiktok|pinterest|youtube|t\.co|x\.com|linkedin/.test(s + r) || m === 'social') return 'social';
  if (/google|bing|duckduckgo|qwant|ecosia|yahoo/.test(s + r) || m === 'organic') return 'organic';
  if (r && !/linore/.test(r)) return 'referral';
  return 'direct';
}
