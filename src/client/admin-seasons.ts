// The Seasons panel of the Products page (config/events.ts, the season engine): every season of the year with its dates,
// its priority, a switch (and one for its logo ornament and one for its particles), the owner's own dates and a preview link; the Ramadan and Eid days per year, which are announced
// and never computed, so the owner confirms them here. Saved in the shop settings (seasonOff, seasonDates, hijri); the
// shop shows a change at the next update of the site. The season chosen above (Automatic or one season) stays where it was.
import { esc, table } from './admin-ui.ts';
import { EVENT_IDS, HIJRI, OFFER_SEASONS, PRIORITY, hijriOf, type EventId, type HijriDays } from '../config/events.ts';
import { eventFor, seasonOpts, type Season, type ShopSettings } from '../core/shop-settings.ts';
import { alang } from './admin-i18n.ts';
import { ORNAMENT, particlesOn } from '../config/season-look.ts';

/** The seasons that have a logo ornament, and those whose particles fall (owner, 4 Dec 2026: « the owners can switch each
 * season's ornament and particles »). */
const HAS_FX = (id: EventId) => !!particlesOn(id, `2027-02-10`);

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
export const SEASON_NAMES: Record<Season, [string, string]> = {
  auto: ['Automatic (follows the calendar)', 'Automatique (suit le calendrier)'], none: ['None (no seasonal dressing)', 'Aucune (pas de décor de saison)'],
  christmas: ['Christmas', 'Noël'], newyear: ['New Year', 'Nouvelle année'], sales: ['Winter sales (« soldes »)', 'Soldes d’hiver'], valentine: ['Valentine’s Day', 'Saint-Valentin'],
  ramadan: ['Ramadan', 'Ramadan'], eidfitr: ['Eid al-Fitr', 'Aïd el-Fitr'], spring: ['Spring', 'Printemps'], eidadha: ['Eid al-Adha', 'Aïd al-Adha'],
  mothersday: ['Mother’s Day', 'Fête des mères'], summer: ['Summer', 'Été'], summersales: ['Summer sales (« soldes »)', 'Soldes d’été'], rentree: ['Back to sewing (September)', 'Rentrée'],
  autumn: ['Autumn', 'Automne'], blackfriday: ['Black Friday', 'Black Friday'],
};
export const seasonName = (k: Season) => loc(...SEASON_NAMES[k]);
const dayFr = (d: string) => d.split('-').reverse().join('/');
const HK: [keyof HijriDays, string, string][] = [['ramadan', 'First day of Ramadan', 'Premier jour du Ramadan'], ['eidfitr', 'Eid al-Fitr', 'Aïd el-Fitr'], ['eidadha', 'Eid al-Adha', 'Aïd al-Adha']];

/** The day a preview opens: the first day, or for Valentine's Day the first day its petals fall. */
const previewDay = (id: EventId, from: string, to: string) => id === 'valentine' && !particlesOn(id, from) ? (to.slice(0, 4) + '-02-05' > to ? to : to.slice(0, 4) + '-02-05') : from;

export function seasonsPanel(s: ShopSettings, can: boolean, today: string): string {
  const o = seasonOpts(s), off = new Set(s.seasonOff || []), ornOff = new Set(s.ornamentOff || []), fxOff = new Set(s.particlesOff || []), dis = can ? '' : ' disabled', y = Number(today.slice(0, 4));
  const rows = [...EVENT_IDS].sort((a, b) => PRIORITY[a] - PRIORITY[b]).map(id => {
    const e = eventFor(id, today, { ...o, off: [] }), own = s.seasonDates?.[id], offer = OFFER_SEASONS.includes(id);
    return [`<b>${esc(seasonName(id))}</b>${offer ? `<br><small class="muted">${loc('only with a real sale', 'seulement avec une vraie promotion')}</small>` : ''}`, String(PRIORITY[id]),
      e ? `<span data-no-tr>${esc(dayFr(e.from))} → ${esc(dayFr(e.to))}</span>` : '—',
      `<label class="check"><input type="checkbox" name="on:${id}"${off.has(id) ? '' : ' checked'}${dis}> ${loc('On', 'Active')}</label>`
        + (ORNAMENT[id] ? `<br><label class="check"><input type="checkbox" name="orn:${id}"${ornOff.has(id) ? '' : ' checked'}${dis}> ${loc('Logo ornament', 'Décor du logo')}</label>` : '')
        + (HAS_FX(id) ? `<br><label class="check"><input type="checkbox" name="fx:${id}"${fxOff.has(id) ? '' : ' checked'}${dis}> ${loc('Falling particles', 'Particules qui tombent')}</label>` : ''),
      `<input type="date" name="from:${id}" value="${esc(own?.from || '')}" aria-label="${esc(loc('Own first day', 'Premier jour choisi'))}"${dis}> <input type="date" name="to:${id}" value="${esc(own?.to || '')}" aria-label="${esc(loc('Own last day', 'Dernier jour choisi'))}"${dis}>`,
      e ? `<a href="/fr/?event=${id}&amp;day=${esc(previewDay(id, e.from, e.to))}" target="_blank" rel="noopener">${loc('Preview', 'Aperçu')}</a>` : ''];
  });
  const years = [y, y + 1].filter(x => HIJRI[x] || s.hijri?.[String(x)]);
  const hij = years.map(x => { const h = hijriOf(x, o); return [`<b data-no-tr>${x}</b>`, ...HK.map(([k]) => `<input type="date" name="h:${x}:${k}" value="${esc(h?.[k] || '')}" min="${x}-01-01" max="${x}-12-31"${dis}>`)]; });
  return `<section class="panel shop-seasons" aria-labelledby="sea-h"><h2 id="sea-h">${loc('Seasons', 'Saisons')}</h2>
<p class="muted">${loc('The shop dresses itself for the season by the calendar: the line in the top strip, the line above the title, the band under the photo, the logo’s ornament (Santa’s hat at Christmas), the falling particles (snow at Christmas), the opening card, the square corner timer and the advisor. When two seasons overlap, the smaller priority number wins. Black Friday and the « soldes » show only while a real sale runs (Prices and sales), and the « soldes » only in the legal periods.', 'La boutique se met à la saison selon le calendrier : la ligne du bandeau du haut, la ligne au-dessus du titre, le bandeau sous la photo, le décor du logo (le bonnet du Père Noël à Noël), les particules qui tombent (la neige à Noël), la carte d’ouverture, le minuteur carré du coin et la conseillère. Quand deux saisons se chevauchent, le plus petit numéro de priorité gagne. Black Friday et les soldes ne s’affichent que pendant une vraie promotion (Prix et promotions), et les soldes seulement pendant les périodes légales.')}</p>
<p class="hint">${loc('The corner timer counts only to a real day: a real sale’s last day, the last day to order (above), or Christmas Day, Valentine’s Day and Mother’s Day. The card never shows a price. Changes here show on the shop at the next update of the site; « Preview » opens the season on its first day (Valentine’s Day: the first day of its petals).', 'Le minuteur du coin ne compte que jusqu’à un vrai jour : le dernier jour d’une vraie promotion, le dernier jour pour commander (ci-dessus), ou le jour de Noël, de la Saint-Valentin et de la fête des mères. La carte ne montre jamais de prix. Les changements ici s’affichent en boutique à la prochaine mise à jour du site ; « Aperçu » ouvre la saison à son premier jour (Saint-Valentin : le premier jour de ses pétales).')}</p>
<form data-seasons-form class="shop-form">
${table([{ h: loc('Season', 'Saison') }, { h: loc('Priority', 'Priorité'), r: true }, { h: loc('Dates (now or next)', 'Dates (en cours ou prochaines)') }, { h: loc('Shown, ornament, particles', 'Affichée, décor, particules') }, { h: loc('Your own dates (optional)', 'Vos propres dates (facultatif)') }, { h: '' }], rows, '')}
<h3>${loc('Ramadan and Eid days', 'Jours du Ramadan et des Aïds')}</h3>
<p class="hint">${loc('These days are announced, each ± 1 day (Conseil théologique musulman de France, Grande Mosquée de Paris). Confirm or correct them when they are announced: Ramadan runs from its first day to the eve of Eid al-Fitr, the Eid al-Fitr greeting for three days, Eid al-Adha from three weeks before. The shop never shows a countdown to these days.', 'Ces jours sont annoncés, chacun à ± 1 jour (Conseil théologique musulman de France, Grande Mosquée de Paris). Confirmez-les ou corrigez-les quand ils sont annoncés : le Ramadan va de son premier jour à la veille de l’Aïd el-Fitr, le vœu de l’Aïd el-Fitr pendant trois jours, l’Aïd al-Adha dès trois semaines avant. La boutique ne fait jamais de compte à rebours vers ces jours.')}</p>
${table([{ h: loc('Year', 'Année') }, ...HK.map(([, en, fr]) => ({ h: loc(en, fr) }))], hij, '')}
${can ? `<p class="actions"><button class="btn" type="submit">${loc('Save the seasons', 'Enregistrer les saisons')}</button></p>` : ''}<p class="flash" role="status" data-seasons-msg></p></form></section>`;
}

/** Reading the form back into the settings (both dates or none for a season; a Hijri day only in its own year). */
export function seasonsFromForm(f: HTMLFormElement, s: ShopSettings): Pick<ShopSettings, 'seasonOff' | 'seasonDates' | 'hijri' | 'ornamentOff' | 'particlesOff'> {
  const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value || '';
  const off = EVENT_IDS.filter(id => !(f.elements.namedItem(`on:${id}`) as HTMLInputElement | null)?.checked);
  const unticked = (k: string) => EVENT_IDS.filter(id => { const b = f.elements.namedItem(`${k}:${id}`) as HTMLInputElement | null; return b && !b.checked; });
  const ornOff = unticked('orn'), fxOff = unticked('fx');
  const dates: NonNullable<ShopSettings['seasonDates']> = {};
  for (const id of EVENT_IDS) {
    const a = v(`from:${id}`), b = v(`to:${id}`);
    if (!a && !b) continue;
    if (!a || !b || a > b) throw new Error(loc(`${seasonName(id)}: give a first and a last day, the first before the last.`, `${seasonName(id)} : indiquez un premier et un dernier jour, le premier avant le dernier.`));
    dates[id as EventId] = { from: a, to: b };
  }
  const hijri: Record<string, Partial<HijriDays>> = { ...(s.hijri || {}) };
  for (const el of f.querySelectorAll<HTMLInputElement>('input[name^="h:"]')) {
    const [, y, k] = el.name.split(':') as [string, string, keyof HijriDays];
    const table = HIJRI[Number(y)]?.[k];
    if (el.value && el.value !== table) (hijri[y] ||= {})[k] = el.value; else if (hijri[y]) { delete hijri[y][k]; if (!Object.keys(hijri[y]).length) delete hijri[y]; }
  }
  return { ornamentOff: ornOff.length ? ornOff : undefined, particlesOff: fxOff.length ? fxOff : undefined, seasonOff: off.length ? off : undefined, seasonDates: Object.keys(dates).length ? dates : undefined, hijri: Object.keys(hijri).length ? hijri : undefined };
}

export function bindSeasons(root: HTMLElement, write: (fn: (s: ShopSettings) => void) => Promise<void>) {
  const f = root.querySelector<HTMLFormElement>('[data-seasons-form]'), msg = root.querySelector<HTMLElement>('[data-seasons-msg]');
  f?.addEventListener('submit', async e => {
    e.preventDefault();
    const say = (m: string, ok: boolean) => { if (msg) { msg.className = `flash ${ok ? 'ok' : 'bad'}`; msg.textContent = m; } };
    try {
      await write(s => { const x = seasonsFromForm(f, s); for (const k of ['seasonOff', 'seasonDates', 'hijri', 'ornamentOff', 'particlesOff'] as const) { if (x[k]) (s as unknown as Record<string, unknown>)[k] = x[k]; else delete s[k]; } });
      say(loc('Saved. The shop shows the seasons this way at the next update of the site.', 'Enregistré. La boutique montre les saisons ainsi à la prochaine mise à jour du site.'), true);
    } catch (err) { say(`${loc('Not saved:', 'Non enregistré :')} ${(err as Error).message}`, false); }
  });
}
