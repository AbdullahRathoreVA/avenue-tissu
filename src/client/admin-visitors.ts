// Visitors in the back office, from the shop's consented measurement only (src/worker/visits.ts): visits by city,
// grouped by country with France, Belgium, Denmark and Germany first; the anonymous "interested visitors" list; and
// the journey of one visit (a dialog opened from a chat, a lead or the list). Small numbers are shown as they are,
// but never a person: no name, no IP address, no visitor id beyond a random visit number.
import { esc, num, spark, table } from './admin-ui.ts';
import { alang, locale } from './admin-i18n.ts';
import { api } from './live.ts';
import { failure, signInAgain } from './admin-session.ts';

export const FOCUS = ['FR', 'BE', 'DK', 'DE'];
let names: Intl.DisplayNames | null = null, namesLang = '';
/** The country's name in the back office language (France / France, Germany / Allemagne). */
export function countryName(code: string) {
  try {
    if (!names || namesLang !== alang()) { names = new Intl.DisplayNames([alang() === 'fr' ? 'fr-FR' : 'en-GB'], { type: 'region' }); namesLang = alang(); }
    return names.of(code.toUpperCase()) || code;
  } catch { return code; }
}
// small flags drawn in SVG (Windows shows emoji flags as two letters); other countries show their code
const STRIPES = (a: string, b: string, c: string) => `<rect width="30" height="20" fill="${c}"/><rect width="20" height="20" fill="${b}"/><rect width="10" height="20" fill="${a}"/>`;
const BANDS = (a: string, b: string, c: string) => `<rect width="30" height="20" fill="${c}"/><rect width="30" height="13.4" fill="${b}"/><rect width="30" height="6.7" fill="${a}"/>`;
const CROSS = (bg: string, fg: string) => `<rect width="30" height="20" fill="${bg}"/><rect x="9" width="3.4" height="20" fill="${fg}"/><rect y="8.3" width="30" height="3.4" fill="${fg}"/>`;
const FLAGS: Record<string, string> = {
  FR: STRIPES('#002395', '#fff', '#ED2939'), BE: STRIPES('#000', '#FDDA24', '#EF3340'), IT: STRIPES('#009246', '#fff', '#CE2B37'), IE: STRIPES('#169B62', '#fff', '#FF883E'),
  DE: BANDS('#000', '#DD0000', '#FFCE00'), NL: BANDS('#AE1C28', '#fff', '#21468B'), LU: BANDS('#ED2939', '#fff', '#00A1DE'), AT: BANDS('#C8102E', '#fff', '#C8102E'),
  DK: CROSS('#C8102E', '#fff'), SE: CROSS('#006AA7', '#FECC00'), NO: CROSS('#BA0C2F', '#fff'), FI: CROSS('#fff', '#002F6C'),
  ES: '<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>',
  CH: '<rect width="30" height="20" fill="#D52B1E"/><rect x="13" y="4" width="4" height="12" fill="#fff"/><rect x="9" y="8" width="12" height="4" fill="#fff"/>',
  PL: '<rect width="30" height="20" fill="#DC143C"/><rect width="30" height="10" fill="#fff"/>',
};
export const flag = (code: string) => FLAGS[code] ? `<svg class="flag" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[code]}</svg>` : `<span class="flag cc" aria-hidden="true">${esc(code.slice(0, 2))}</span>`;
const pct = (n: number, of: number) => of ? Math.round(n * 100 / of) : 0;
const time = (iso: string, withDay = false) => { try { return new Intl.DateTimeFormat(locale(), withDay ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(11, 16); } };
/** A short name for a visit (4 characters without look-alikes), from a hash of the whole random visit number. */
export const visitName = (sid: string) => {
  let h = 2166136261, out = '';
  for (let i = 0; i < sid.length; i++) h = Math.imul(h ^ sid.charCodeAt(i), 16777619) >>> 0;
  for (let i = 0; i < 4; i++) { out += '23456789ACDEFGHJKMNPQRTWXY'[h % 26]; h = Math.floor(h / 26); }
  return out;
};
export const CHANNEL: Record<string, string> = { direct: 'Typed the address or a bookmark', organic: 'A search engine', social: 'Social media', paid: 'An advert', email: 'An e-mail', ai: 'An AI assistant', referral: 'A link on another website' };
export const DEVICE: Record<string, string> = { phone: 'Phone', tablet: 'Tablet', computer: 'Computer' };
export const STEP: Record<string, string> = { page_view: 'Viewed a page', view_item: 'Looked at a fabric', add_to_cart: 'Added to the basket', begin_checkout: 'Started checkout', add_payment_info: 'Chose how to pay', purchase: 'Ordered', search: 'Searched', sign_up: 'Created an account' };
const isoDay = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString().slice(0, 10);

// ---------- one visit's journey, in a dialog ----------
type Journey = { sid: string; steps: { at: string; kind: string; path: string; label: string }[]; chats: { at: string; q: string }[]; first: string | null; last: string | null; country: string; city: string; device: string; channel: string };
let dlg: HTMLDialogElement | null = null;
function journeyHtml(j: Journey) {
  const where = j.country ? `${flag(j.country)} <span data-no-tr>${esc(j.city ? `${j.city}, ${countryName(j.country)}` : countryName(j.country))}</span>` : '';
  const meta = [where, j.device ? `<span>${esc(DEVICE[j.device] || j.device)}</span>` : '', j.channel ? `<span>${esc(CHANNEL[j.channel] || j.channel)}</span>` : ''].filter(Boolean).join('<span aria-hidden="true"> · </span>');
  const steps = j.steps.map(s => `<li><time>${esc(time(s.at))}</time><b>${esc(STEP[s.kind] || s.kind)}</b>${s.label ? `<span data-no-tr>${esc(s.label)}</span>` : `<code data-no-tr>${esc(s.path)}</code>`}</li>`).join('');
  return `<header class="jh"><h2>Visit ${esc(visitName(j.sid))}</h2><button type="button" class="btn ghost sm" data-close>Close</button></header>
${meta ? `<p class="jmeta">${meta}</p>` : ''}${j.first ? `<p class="muted small"><span>First seen</span> ${esc(time(j.first, true))}${j.last && j.last !== j.first ? ` <span>· last seen</span> ${esc(time(j.last, true))}` : ''}</p>` : ''}
${steps ? `<ol class="steps">${steps}</ol>` : '<p class="empty">No pages recorded for this visit: the visitor did not accept audience measurement, or the visit is older than 30 days.</p>'}
${j.chats.length ? `<h3>Questions to Lina</h3><ol class="steps">${j.chats.map(c => `<li><time>${esc(time(c.at))}</time><span data-no-tr>${esc(c.q)}</span></li>`).join('')}</ol>` : ''}
<p class="muted small">Recorded only because this visitor accepted audience measurement. The visit number is random and forgotten when the tab closes; nobody is identified.</p>`;
}
/** Show the steps of one visit (by its random visit number). */
export async function openJourney(sid: string) {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'journey';
    dlg.setAttribute('aria-label', 'Visit journey');
    document.body.append(dlg);
    dlg.addEventListener('click', e => { if (e.target === dlg || (e.target as Element).closest('[data-close],[data-account-signin]')) dlg!.close(); });
  }
  dlg.innerHTML = '<p class="muted">Loading…</p>';
  if (!dlg.open) dlg.showModal();
  try { dlg.innerHTML = journeyHtml(await api<Journey>(`/api/admin/journey?sid=${encodeURIComponent(sid)}`)); }
  catch (e) { dlg.innerHTML = `<header class="jh"><h2>Visit ${esc(visitName(sid))}</h2><button type="button" class="btn ghost sm" data-close>Close</button></header>${failure(e)}`; }
  dlg.querySelector<HTMLButtonElement>('[data-close]')?.focus();
}
/** Next to every lead saved from a chat, a button with that visit's journey (the list redraws itself, so keep watching). */
export function leadJourneys(root: HTMLElement) {
  let links: Map<string, string> | null = null;
  const apply = () => {
    if (!links) return;
    root.querySelectorAll<HTMLElement>('[data-edit]').forEach(b => {
      const sid = links!.get(b.dataset.edit || '');
      if (sid && !b.parentElement?.querySelector('[data-journey]')) b.insertAdjacentHTML('beforebegin', `<button type="button" class="btn ghost sm" data-journey="${esc(sid)}">Visit journey</button> `);
    });
  };
  void api<{ links: { lead: string; sid: string }[] }>('/api/admin/journey/links').then(j => { links = new Map(j.links.map(l => [l.lead, l.sid])); apply(); }).catch(() => {});
  new MutationObserver(apply).observe(root, { childList: true, subtree: true });
  root.addEventListener('click', e => { const j = (e.target as Element).closest<HTMLElement>('[data-journey]'); if (j) void openJourney(j.dataset.journey!); });
}

// ---------- cities ----------
type Cities = { from: string; to: string; total: number; cities: { country: string; city: string; visits: number }[]; days: { day: string; visits: number }[] };
const RANGES: [string, number][] = [['Today', 1], ['7 days', 7], ['30 days', 30], ['90 days', 90], ['12 months', 365]];
export const citiesPanel = () => `<section class="panel cities" data-cities><h2>Cities</h2>
<div class="range"><div class="chips" role="group" aria-label="Dates">${RANGES.map(([l, d]) => `<button type="button" class="chip${d === 30 ? ' on' : ''}" data-days="${d}">${l}</button>`).join('')}</div>
<form class="range-form" data-range><label class="f"><span>From</span><input type="date" name="from" required></label><label class="f"><span>To</span><input type="date" name="to" required></label><button class="btn ghost sm">Show</button></form></div>
<div data-cities-body aria-live="polite"><p class="muted">Loading…</p></div>
<p class="muted small">Counted only for visitors who accepted audience measurement in the shop. Kept as a number of visits per day and city: no IP address and no visitor id are stored. The city comes from the visitor's network, so it is approximate.</p></section>`;

function countryBlock(code: string, list: { city: string; visits: number }[], total: number) {
  const n = list.reduce((s, c) => s + c.visits, 0), focus = FOCUS.includes(code), top = list.slice(0, 8), rest = list.slice(8);
  const bars = (xs: typeof list) => `<ol class="city-bars">${xs.map(c => `<li><span class="city" data-no-tr>${esc(c.city)}</span><i style="--w:${Math.max(2, pct(c.visits, n))}%"></i><b>${num(c.visits)}</b><small>${pct(c.visits, n)} %</small></li>`).join('')}</ol>`;
  return `<article class="country${focus ? ' focus' : ''}"><header>${flag(code)}<b>${esc(countryName(code))}</b><strong>${num(n)}</strong><small>${pct(n, total)} % of all visits</small></header>
${n ? `${bars(top)}${rest.length ? `<details><summary><span>${num(rest.length)}</span> more cities</summary>${bars(rest)}</details>` : ''}` : '<p class="muted">No visit from this country in these dates.</p>'}</article>`;
}
function citiesBody(c: Cities) {
  const by = new Map<string, { city: string; visits: number }[]>();
  for (const x of c.cities) by.set(x.country, [...(by.get(x.country) || []), { city: x.city, visits: x.visits }]);
  const others = [...by.keys()].filter(k => !FOCUS.includes(k)).sort((a, b) => by.get(b)!.reduce((s, x) => s + x.visits, 0) - by.get(a)!.reduce((s, x) => s + x.visits, 0));
  const days = Math.round((Date.parse(c.to) - Date.parse(c.from)) / 864e5) + 1, series = Array.from({ length: days }, (_, i) => { const d = new Date(Date.parse(c.from) + i * 864e5).toISOString().slice(0, 10); return c.days.find(x => x.day === d)?.visits || 0; });
  return `<div class="city-sum"><div><strong>${num(c.total)}</strong><span>visits</span></div><div><strong>${num(by.size)}</strong><span>countries</span></div><div><strong>${num(c.cities.length)}</strong><span>cities</span></div><div class="dates"><span data-no-tr>${esc(new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(new Date(c.from), new Date(c.to)))}</span></div></div>
${days > 1 ? `<div class="city-spark" title="Visits per day">${spark(series, 600, 48)}</div>` : ''}
${c.total ? '' : '<p class="empty">No measured visit in these dates yet. Visits appear here once visitors accept audience measurement in the shop.</p>'}
<div class="countries">${FOCUS.map(k => countryBlock(k, by.get(k) || [], c.total)).join('')}</div>
${others.length ? `<h3>Other countries</h3><div class="countries">${others.map(k => countryBlock(k, by.get(k)!, c.total)).join('')}</div>` : ''}`;
}
/** Fill the Cities panel (owner session needed) and keep its date range working. */
export function bindCities(root: HTMLElement, liveOwner: boolean) {
  const panel = root.querySelector<HTMLElement>('[data-cities]');
  if (!panel) return;
  const body = panel.querySelector<HTMLElement>('[data-cities-body]')!, form = panel.querySelector<HTMLFormElement>('[data-range]')!;
  if (!liveOwner) { panel.querySelector('.range')?.remove(); body.innerHTML = signInAgain('owner'); return; }
  const load = async (from: string, to: string) => {
    (form.elements.namedItem('from') as HTMLInputElement).value = from; (form.elements.namedItem('to') as HTMLInputElement).value = to;
    body.setAttribute('aria-busy', 'true');
    try { body.innerHTML = citiesBody(await api<Cities>(`/api/admin/cities?from=${from}&to=${to}`)); }
    catch (e) { body.innerHTML = failure(e, 'The cities could not be loaded.'); }
    body.removeAttribute('aria-busy');
  };
  panel.querySelectorAll<HTMLButtonElement>('[data-days]').forEach(b => b.addEventListener('click', () => {
    panel.querySelectorAll('[data-days]').forEach(x => x.classList.toggle('on', x === b));
    void load(isoDay((Number(b.dataset.days) - 1) * 864e5), isoDay());
  }));
  form.addEventListener('submit', e => {
    e.preventDefault();
    panel.querySelectorAll('[data-days]').forEach(x => x.classList.remove('on'));
    const f = (form.elements.namedItem('from') as HTMLInputElement).value, t = (form.elements.namedItem('to') as HTMLInputElement).value;
    void load(f <= t ? f : t, f <= t ? t : f);
  });
  void load(isoDay(29 * 864e5), isoDay());
}

// ---------- interested visitors ----------
type Visitor = { sid: string; first: string; last: string; pages: number; products: number; basket: number; checkout: number; bought: number; chat: number; country: string; city: string; device: string; channel: string; fabrics: string[] };
export const interestedPanel = () => `<section class="panel" data-interested><h2>Interested visitors</h2>
<p class="muted">Anonymous visits ranked by what they did: fabrics looked at, basket, checkout, a chat with Lina. Only visitors who accepted audience measurement; nobody is identified.</p>
<div class="chips" role="group" aria-label="Dates">${RANGES.slice(0, 3).map(([l, d]) => `<button type="button" class="chip${d === 7 ? ' on' : ''}" data-vdays="${d}">${l}</button>`).join('')}</div>
<div data-visitors aria-live="polite"><p class="muted">Loading…</p></div></section>
<section class="panel" data-funnel><h2>From visit to order</h2>
<p class="muted">How many visits reached each step, over the dates chosen above. Only visitors who accepted audience measurement.</p>
<div data-funnel-box aria-live="polite"><p class="muted">Loading…</p></div></section>`;
type Funnel = { days: number; steps: { kind: string; visits: number; events: number }[]; others: { kind: string; visits: number; events: number }[]; basket: { cm: number; valMinor: number } };
const FUNNEL_STEP: Record<string, string> = { page_view: 'Visited the shop', view_item_list: 'Saw a list of fabrics', view_item: 'Looked at a fabric', add_to_cart: 'Added to the basket', view_cart: 'Opened the basket', begin_checkout: 'Started checkout', add_shipping_info: 'Chose a delivery', add_payment_info: 'Reached payment', purchase: 'Ordered' };
const OTHER_STEP: Record<string, string> = { select_item: 'Opened a card', view_item_30s: 'Looked at a fabric for 30 seconds', hero_next: 'Turned the model panel', hero_cta: 'Used the hero button', select_colour: 'Chose a colour', select_garment: 'Chose a garment', view_real_photo: 'Looked at the fabric picture', view_sewing_idea: 'Looked at the sewing idea', open_3d: 'Opened the 3D dress form', length_help: 'Used the length help', remove_from_cart: 'Removed from the basket', checkout_error: 'Met a checkout error', filter_use: 'Used a filter', journal_read: 'Read a Journal article', journal_to_product: 'Went from the Journal to a fabric', chat_open: 'Opened the chat', chat_to_product: 'Went from the chat to a fabric', search: 'Searched', sign_up: 'Signed up' };
/** The funnel as a table: visits per step, and the share of the first step. */
export function funnelTable(f: Funnel): string {
  const top = f.steps[0]?.visits || 0, pct = (n: number) => top ? Math.round((n / top) * 100) + ' %' : '';
  return `<table class="tbl funnel"><thead><tr><th>Step</th><th class="num">Visits</th><th class="num">Share</th><th aria-hidden="true"></th></tr></thead><tbody>${f.steps.map(s => `<tr><td>${esc(FUNNEL_STEP[s.kind] || s.kind)}</td><td class="num">${s.visits}</td><td class="num">${pct(s.visits)}</td><td class="funnel-bar" aria-hidden="true"><i style="width:${top ? Math.max(s.visits ? 2 : 0, Math.round((s.visits / top) * 100)) : 0}%"></i></td></tr>`).join('')}</tbody></table>
${f.basket.cm ? `<p class="muted">Put in baskets: <b data-no-tr>${(f.basket.cm / 100).toFixed(1).replace('.', ',')} m</b> · <b data-no-tr>${(f.basket.valMinor / 100).toFixed(2).replace('.', ',')} €</b></p>` : ''}
${f.others.length ? `<h3>Other actions</h3><ul class="funnel-others">${f.others.map(o => `<li>${esc(OTHER_STEP[o.kind] || o.kind)} <b data-no-tr>${o.events}</b></li>`).join('')}</ul>` : ''}`;
}
export function bindInterested(root: HTMLElement, liveOwner: boolean) {
  const panel = root.querySelector<HTMLElement>('[data-interested]');
  if (!panel) return;
  const box = panel.querySelector<HTMLElement>('[data-visitors]')!;
  const funnelBox = root.querySelector<HTMLElement>('[data-funnel-box]');
  const loadFunnel = async (days: number) => {
    if (!funnelBox) return;
    if (!liveOwner) { funnelBox.innerHTML = '<p class="muted">Sign in with your private owner code to see it.</p>'; return; }
    try { funnelBox.innerHTML = funnelTable(await api<Funnel>(`/api/admin/funnel?days=${days}`)); } catch { funnelBox.innerHTML = '<p class="muted">Not available right now.</p>'; }
  };
  panel.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-vdays]'); if (b) void loadFunnel(Number(b.dataset.vdays) || 7); });
  void loadFunnel(7);
  if (!liveOwner) { panel.querySelector('.chips')?.remove(); box.innerHTML = signInAgain('owner'); return; }
  const load = async (days: number) => {
    try {
      const { visitors } = await api<{ visitors: Visitor[] }>(`/api/admin/visitors?days=${days}`);
      box.innerHTML = table([{ h: 'Visit' }, { h: 'Where' }, { h: 'Came from' }, { h: 'What they did' }, { h: 'Last seen' }, { h: '' }], visitors.map((v, i) => [
        `<b>${i + 1}.</b> <span data-no-tr>${esc(visitName(v.sid))}</span>${v.device ? `<br><small>${esc(DEVICE[v.device] || v.device)}</small>` : ''}`,
        v.country ? `${flag(v.country)} <span data-no-tr>${esc(v.city || countryName(v.country))}</span>` : '—',
        esc(CHANNEL[v.channel] || '—'),
        `<span class="signals">${v.products ? `<span class="pill pill-info"><b>${num(v.products)}</b> <span>${v.products > 1 ? 'fabrics viewed' : 'fabric viewed'}</span></span>` : ''}${v.basket ? '<span class="pill pill-warn">added to the basket</span>' : ''}${v.checkout ? '<span class="pill pill-warn">started checkout</span>' : ''}${v.bought ? '<span class="pill pill-ok">ordered</span>' : ''}${v.chat ? '<span class="pill pill-ok">chatted with Lina</span>' : ''}</span>${v.fabrics.length ? `<br><small data-no-tr>${esc(v.fabrics.join(' · '))}</small>` : ''}`,
        esc(time(v.last, true)),
        `<button type="button" class="btn ghost sm" data-journey="${esc(v.sid)}">Visit journey</button>`,
      ]), 'No interested visitor in these dates yet.');
    } catch (e) { box.innerHTML = failure(e, 'The visitors could not be loaded.'); }
  };
  panel.querySelectorAll<HTMLButtonElement>('[data-vdays]').forEach(b => b.addEventListener('click', () => { panel.querySelectorAll('[data-vdays]').forEach(x => x.classList.toggle('on', x === b)); void load(Number(b.dataset.vdays)); }));
  panel.addEventListener('click', e => { const j = (e.target as Element).closest<HTMLElement>('[data-journey]'); if (j) void openJourney(j.dataset.journey!); });
  void load(7);
}
