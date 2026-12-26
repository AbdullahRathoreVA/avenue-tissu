// Measurement events of the Atelier shop (Project Omega, contract C5; the list is in the conversion strategy, section 7).
// One listener on the page instead of a line in every module: it reads what the visitor did from the page's own markup.
// Nothing leaves the browser without consent (track() checks it), and never an e-mail, a name, a search text or an order
// number: a label is a product name, a garment, a list or filter key; `x` is a short list of fixed pairs.
// The new event names are sent to the server only when it knows them (html[data-ev2], set by the build once the Worker's
// list carries them): an older Worker would count an unknown name as a page view.
import { track, cart } from './store.ts';
import { pictureEvent, type EventName } from '../core/tracking.ts';
import type { XKey } from '../core/xfield.ts';

type X = Partial<Record<XKey, string | number | undefined>>;
const say = (name: EventName, label = '', x?: X) => track(name, {}, label, x);
const text = (e: Element | null | undefined) => (e?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const page = () => document.documentElement.dataset.page || '';
const product = () => text(document.querySelector('.pdp h1, main h1'));
const sew = (): { g?: string; s?: string } => { try { const s = JSON.parse(localStorage.getItem('linore.sew') || '{}'); return { g: /^[a-z]{3,10}$/.test(s.g) ? s.g : undefined, s: /^[A-Z]{1,3}$/.test(s.size) ? s.size : undefined }; } catch { return {}; } };
/** The basket as three figures: total centimetres, fabric amount in cents (as the header chip last computed it), lines. */
function basket(): X {
  const lines = cart.all();
  let val: number | undefined;
  try { const s = JSON.parse(localStorage.getItem('linore.cartsum') || 'null'); if (s && Number.isFinite(s.minor)) val = Math.round(s.minor); } catch { /* no sum yet */ }
  return { cm: lines.reduce((n, l) => n + (l.qty > 20 ? l.qty : 0), 0) || undefined, val, n: lines.length };
}
const once = new Set<string>();
const first = (key: string) => { if (once.has(key)) return false; once.add(key); return true; };

export function init() {
  const pg = page();
  if (pg === 'listing') say('view_item_list', document.querySelector<HTMLElement>('[data-list]')?.dataset.list || 'all');
  if (pg === 'cart') say('view_cart', '', basket());

  document.addEventListener('click', e => {
    const el = e.target as Element;
    const hit = (sel: string) => el.closest<HTMLElement>(sel);
    let b: HTMLElement | null;
    if ((b = hit('[data-mp-link], .mp-go'))) return say('hero_cta', text(document.querySelector('[data-mp-name]')), { g: new URL((b as HTMLAnchorElement).href, location.href).searchParams.get('g') || undefined });
    if (hit('[data-mp-step], .mp-dots button')) return say('hero_next', text(document.querySelector('[data-mp-name]')));
    // which picture the click showed, read after the click's own handler ran (core/tracking.ts pictureEvent): the home
    // bubble pressed shows the sewing idea, pressed again the fabric (finisher review of 10 Dec 2026)
    if ((b = hit('[data-mp-bubble]'))) return say(pictureEvent({ bubble: b.getAttribute('aria-pressed') }), text(document.querySelector('[data-mp-name]')));
    if (hit('.at-band a, .at-band button')) return say('view_real_photo', product());
    // the product page's jump button: once the model is shown it offers « Voir le tissu » (client/gallery.ts mark)
    if ((b = hit('.rg-jump'))) return say(pictureEvent({ jumpOnIdea: b.textContent === b.dataset.fabric }), product());
    if ((b = hit('.rg-th-idea, .rg-photo, .rg-th'))) return say(pictureEvent({ thumbIdea: b.classList.contains('rg-th-idea') }), product());
    if ((b = hit('.at-view [data-view]'))) return say(pictureEvent({ view: b.dataset.view }), 'list');
    if (hit('[data-tryon-open], a.view-3d')) return say('open_3d', product());
    if (hit('[data-rm]')) return say('remove_from_cart', text(hit('.line')?.querySelector('h2, h3, .line-name, a')));
    if (hit('a[href*="calcul"], a[href*="calculator"], a[href*="rechner"], a[href*="calcol"]') && pg === 'product') { const s = sew(); return say('length_help', '', { g: s.g, s: s.s }); }
    if (hit('[data-concierge], .hdr-lina')) return say('chat_open');
    if (hit('.msg.bot .rec a')) return say('chat_to_product', text(hit('.rec a')));
    const card = hit('.card');
    if (card && hit('a[href]')) {
      const all = [...document.querySelectorAll('.card')].filter(c => (c as HTMLElement).getClientRects().length);
      return say('select_item', text(card.querySelector('.card-title, h3, h2')), { pos: all.indexOf(card) + 1 || undefined });
    }
  }, { capture: true });

  document.addEventListener('change', e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (!el || !el.matches) return;
    if (el.matches('[data-for] input[name=g], [data-sewbox] input[name=sew-g]')) return say('select_garment', el.value);
    if (el.matches('[data-buy] input[name=variant]')) { let id = ''; try { id = String(JSON.parse(el.closest<HTMLElement>('[data-buy]')?.dataset.product || '{}').id || ''); } catch { /* no id */ } return say('select_colour', product(), { p: id || undefined, c: el.value }); }
    if (el.matches('[data-t-country], #cart-country, [data-co] [name=country]')) return say('add_shipping_info', '', { cty: el.value });
    if (el.matches('[data-co] input[name=method]')) return say('add_shipping_info', el.value, { cty: document.querySelector<HTMLSelectElement>('[data-co] [name=country]')?.value || undefined });
    // a colour of the filters counts as « colour », as the colour row above the list did before it moved there (5 Dec 2026)
    if (el.closest('[data-filters]') && el.name) return say('filter_use', el.name === 'col' ? 'colour' : el.name.slice(0, 20));
  });
  // the tape or the stepper used to find a length: once per page
  document.addEventListener('input', e => { if ((e.target as Element).matches?.('[data-tape]') && first('tape')) { const s = sew(); say('length_help', '', { g: s.g, s: s.s }); } });
  // the payment block reached, and the first field error shown, at the checkout
  if (pg === 'checkout') {
    const seen = new MutationObserver(() => {
      const err = [...document.querySelectorAll<HTMLElement>('[data-co] .err')].find(x => x.textContent);
      if (err && first(`err:${err.id}`)) say('checkout_error', err.id.replace(/-err$/, '').slice(0, 20));
    });
    seen.observe(document.body, { subtree: true, childList: true, characterData: true });
  }
}
