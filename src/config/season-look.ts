// How each season looks and what it shows first (research-4dec/SEASONS.md §4): "le fil de saison", one gold running
// stitch and one small embroidered motif per season; the curated prints by colourway (print · colour, as the shop names
// them in French); the day a season counts down to in the corner chip (only a fixed calendar day: the Eids are announced
// days, ± 1, so they never get a countdown). Colours live in the stylesheet (.ev-<id> sets --season and --season-tint).
import type { EventId, ShopEvent } from './events.ts';

export const MOTIF: Record<EventId, string> = {
  christmas: 'holly', newyear: 'spark', valentine: 'heart', ramadan: 'star8', eidfitr: 'star8', eidadha: 'star8', spring: 'sprig',
  mothersday: 'sprig', summer: 'sun', rentree: 'scissors', autumn: 'leaf', blackfriday: 'tag', sales: 'tag', summersales: 'tag',
};
/** SEASONS.md §4.3: the first six lead the season band. Offer seasons show the fabrics that really carry the reduction. */
export const PICKS: Partial<Record<EventId, string[]>> = {
  // owner, 4 Dec 2026: Christmas in the shop's own colours, burgundy, cream and gold; no green print leads it
  christmas: ['Rosiers|Rouge', 'Cerises|Rouge', 'Fleurs gravées|Bordeaux', 'Pois|Noir à pois clairs', 'Roses|Rouge et gris', 'Fraises|Rouge', 'Pois|Marine à pois clairs', 'Fraises|Framboise', 'Rosiers|Fuchsia'],
  newyear: ['Pois|Noir à pois clairs', 'Pois|Marine à pois clairs', 'Léopard|Beige', 'Taches brossées|Gris ardoise', 'Ondes|Cuivre', 'Fleurs gravées|Bordeaux'],
  valentine: ['Roses|Rouge et gris', 'Rosiers|Rouge', 'Rosiers|Fuchsia', 'Cerises|Rouge', 'Fraises|Framboise', 'Léopard|Rose'],
  ramadan: ['Fleurs gravées|Sable', 'Fleurs gravées|Turquoise', 'Ondes|Vert', 'Ondes|Lilas', 'Roses|Marine et vert', 'Pois|Écru à pois verts'],
  eidfitr: ['Fleurs gravées|Sable', 'Fleurs gravées|Turquoise', 'Ondes|Vert', 'Ondes|Lilas', 'Roses|Marine et vert', 'Pois|Écru à pois verts'],
  spring: ['Fraises|Rouge', 'Cerises|Rouge', 'Rosiers|Fuchsia', 'Roses|Violet et vert', 'Fleurs gravées|Turquoise', 'Ondes|Lilas'],
  eidadha: ['Fleurs gravées|Bordeaux', 'Ondes|Vert', 'Roses|Marine et vert', 'Rosiers|Vert', 'Ondes|Bleu', 'Pois|Marine à pois clairs'],
  mothersday: ['Roses|Gris et vert', 'Rosiers|Fuchsia', 'Fleurs gravées|Mauve', 'Léopard|Rose', 'Cerises|Framboise', 'Roses|Violet et vert'],
  summer: ['Fraises|Bleu', 'Cerises|Bleu', 'Pois|Écru à pois verts', 'Roses|Bleu et moutarde', 'Léopard|Moutarde', 'Ondes|Bleu'],
  rentree: ['Pois|Marine à pois clairs', 'Taches brossées|Gris ardoise', 'Ondes|Gris', 'Léopard|Beige', 'Roses|Marine et vert', 'Pois|Noir à pois clairs'],
  autumn: ['Taches brossées|Rouille', 'Taches brossées|Ocre', 'Léopard|Terracotta', 'Ondes|Cuivre', 'Fraises|Prune', 'Pois|Écru à pois bruns'],
};
/** The calendar day a season counts down to, at 00:00 Paris (Christmas Day, New Year's Day, Valentine's Day, Mother's Day
 * in France), else none: the Ramadan and Eid days are announced, ± 1 day, so they never get a countdown. */
export function countdownDay(e: ShopEvent): string | undefined {
  if (e.id === 'christmas') return `${e.to.slice(0, 4)}-12-25`;
  if (e.id === 'newyear') return `${Number(e.from.slice(0, 4)) + 1}-01-01`;
  if (e.id === 'valentine') return `${e.from.slice(0, 4)}-02-14`;
  if (e.id === 'mothersday') return e.to;
  return undefined;
}

// ---------- the season look of 4 Dec 2026 (owner, ~11:55 PKT): the logo's ornament and the falling particles ----------
/** The small ornament the « AT » monogram wears in each season (none for the others), drawn in SVG in the shop's colours
 * only: burgundy #692B2A and #521D1D, rose #D29289, blush #EAC7BB, cream #EEDDCC, gold #D4A265 and white. */
export type Ornament = 'hat' | 'hearts' | 'crescent-lantern' | 'crescent-star' | 'sparkle';
export const ORNAMENT: Partial<Record<EventId, Ornament>> = { christmas: 'hat', valentine: 'hearts', mothersday: 'hearts', ramadan: 'crescent-lantern', eidfitr: 'crescent-star', eidadha: 'crescent-star', newyear: 'sparkle' };
/** The ornaments as SVG (viewBox 0 0 64 56): crisp at every size, each sits on the A of the monogram. */
export const ORNAMENT_SVG: Record<Ornament, string> = {
  // Santa's hat: burgundy with a rose light, a white fur brim with a gold running stitch, a white pompom; tilted by CSS
  hat: '<path d="M7 43C9 24 22 9 41 8c9-.5 16 5 16 17-4-6-10-6.5-13-2-2.5 5-1 13 1 20z" fill="#692B2A"/><path d="M41 8c9-.5 16 5 16 17-4-6-10-6.5-13-2" fill="#521D1D"/><path d="M13 39c3-14 12-24 26-27" fill="none" stroke="#D29289" stroke-width="2.6" stroke-linecap="round" opacity=".7"/><rect x="2" y="39" width="48" height="13" rx="6.5" fill="#fff" stroke="#EEDDCC" stroke-width="1.4"/><path d="M8 45.5h36" stroke="#D4A265" stroke-width="1.3" stroke-dasharray="3 2.4" stroke-linecap="round"/><circle cx="57" cy="27" r="6.2" fill="#fff" stroke="#EEDDCC" stroke-width="1.4"/>',
  // two hearts, burgundy and rose, with a gold sparkle (the owner: « a flower or a couple on the A-T »; hearts read at logo size)
  hearts: '<path d="M24 50S6 38 6 25a10 10 0 0 1 18-6 10 10 0 0 1 18 6c0 13-18 25-18 25z" fill="#692B2A"/><path d="M13 24a6 6 0 0 1 8-5" fill="none" stroke="#D29289" stroke-width="2.4" stroke-linecap="round"/><path d="M45 36S33 28 33 19.5a6.8 6.8 0 0 1 12-4.2 6.8 6.8 0 0 1 12 4.2C57 28 45 36 45 36z" fill="#D29289" stroke="#FFFAF8" stroke-width="1.6"/><path d="M56 4l1.3 3.4 3.4 1.3-3.4 1.3L56 13.4l-1.3-3.4-3.4-1.3 3.4-1.3z" fill="#D4A265"/>',
  // a gold crescent and a burgundy lantern with a warm light
  'crescent-lantern': '<path d="M24 6a20 20 0 1 0 17 30A16 16 0 1 1 24 6z" fill="#D4A265"/><path d="M50 14v5" stroke="#D4A265" stroke-width="1.8" stroke-linecap="round"/><path d="M44 19h12l2 4H42z" fill="#D4A265"/><path d="M43 23h14l-1.5 18h-11z" fill="#692B2A" stroke="#D4A265" stroke-width="1.4"/><path d="M47 27h6l-.7 10h-4.6z" fill="#EEDDCC"/><path d="M42 41h16l-2 4H44z" fill="#D4A265"/>',
  // a gold crescent and a star, with three small sparkles
  'crescent-star': '<path d="M26 6a21 21 0 1 0 18 31A17 17 0 1 1 26 6z" fill="#D4A265"/><path d="M47 14l2.6 6.4 6.9.5-5.3 4.4 1.7 6.7L47 28.3 41.1 32l1.7-6.7-5.3-4.4 6.9-.5z" fill="#692B2A" stroke="#D4A265" stroke-width="1.2" stroke-linejoin="round"/><path d="M57 40l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1zM40 44l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8zM58 6l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" fill="#D4A265"/>',
  // a little gold sparkle
  sparkle: '<path d="M32 4l4.5 15.5L52 24l-15.5 4.5L32 44l-4.5-15.5L12 24l15.5-4.5z" fill="#D4A265" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/><path d="M52 38l1.6 4.4L58 44l-4.4 1.6L52 50l-1.6-4.4L46 44l4.4-1.6zM14 40l1.2 3.3 3.3 1.2-3.3 1.2-1.2 3.3-1.2-3.3-3.3-1.2 3.3-1.2z" fill="#D4A265"/>',
};
/** The particles that fall over the whole site, by season ("3D, light, lovely"); the other seasons have none. */
export type Particles = 'snow' | 'petals' | 'stars' | 'sparkles';
/** Which particles fall on a day: snow at Christmas; petals and small hearts from 14 days before Valentine's Day; stars and
 * small lanterns in Ramadan; gold sparkles at the Eids; none otherwise. */
export function particlesOn(id: EventId | null | undefined, day: string): Particles | null {
  if (id === 'christmas') return 'snow';
  if (id === 'valentine') return day >= `${day.slice(0, 4)}-01-31` && day <= `${day.slice(0, 4)}-02-14` ? 'petals' : null;
  if (id === 'ramadan') return 'stars';
  if (id === 'eidfitr' || id === 'eidadha') return 'sparkles';
  return null;
}
