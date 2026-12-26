// The Products page of the back office (WS1b, the owner's requests of 2 Dec 2026): the owner's switches for the shop
// (samples on or off, the model panel's speed, the season), "Find by item number", the REAL fabrics first with their
// item numbers, a star (shown in the shop's main places) and "On the model panel", then the sample fabrics (admin.ts)
// with the same two controls. Everything is saved on the server (GET/PUT /api/admin/shop-settings, worker/shop.ts) and
// shows on the shop within a minute, without a new deployment. The demonstration back office ("View as") sees the
// same page read-only, from the public files of the last deployment.
import { colourStock, designAsset, liveMediaUrl, productIdOf, type DesignRecord, type PublishedDesign } from '../core/design.ts';
import { designSeq, parseItem, sameItem } from '../core/item-number.ts';
import { DEFAULT_FAMILY_ORDER, FABRIC_FAMILIES, familyAdminName, familyLeadKey, familyKey, familyPublicName, familyNameAllowed, type FamilyNames, type FamilyOrder, type FamilyOrderKey } from '../core/fabric-family.ts';
import { DEFAULT_SHOP_SETTINGS, PANEL_SECONDS_MAX, PANEL_SECONDS_MIN, SEASONS, panelSeconds, parseShopSettings, seasonEvent, seasonOpts, type ProductFlags, type Season, type ShopSettings } from '../core/shop-settings.ts';
import { coverOf } from '../core/design.ts';
import type { ProductPublic } from '../core/types.ts';
import { api } from './live.ts';
import { isProd } from './site-mode.ts';
import { bindPricing, loadPricing, pricingPanel, type PricingView } from './admin-pricing.ts';
import { SEASON_NAMES, bindSeasons, seasonName, seasonsPanel } from './admin-seasons.ts';
import { parisDay } from '../core/pricing.ts';
import { esc, eur, pill, table } from './admin-ui.ts';

type Row = { id: string; designId?: string; shopHref?: string; ref: string; name: string; thumb: string; colours: { name: string; sku: string }[]; priceMinor: number | null; unit: string; stock: string; state: 'published' | 'draft' | 'archived' };
type Loaded = { owner: boolean; settings: ShopSettings; updated: string; real: Row[]; note?: string; pricing?: PricingView | null };
export const SEASON_LABEL = SEASON_NAMES; // the labels of the season list (admin-seasons.ts, English and French)
const ENDPOINT = '/api/admin/shop-settings';

/** The stock line of a fabric: not counted yet (orderable up to one roll a colour), or how many colours are in, low, out. */
function stockLine(states: string[], counted: boolean) {
  if (!counted) return 'Not counted (up to one roll a colour)';
  const n = (s: string) => states.filter(x => x === s).length;
  return [n('in') ? `${n('in')} in stock` : '', n('low') ? `${n('low')} low` : '', n('out') + n('soon') ? `${n('out') + n('soon')} out` : ''].filter(Boolean).join(' · ') || 'Not counted (up to one roll a colour)';
}
/** The owner's real fabrics from the server (drafts included), with their product picture (or model picture) thumbnail. */
async function ownerRows(): Promise<Row[]> {
  const [{ designs, rolls = [] }, pub] = await Promise.all([
    api<{ designs: DesignRecord[]; rolls?: string[] }>('/api/admin/designs', {}, true),
    fetch('/api/designs').then(r => r.ok ? r.json() : { designs: [] }).catch(() => ({ designs: [] })) as Promise<{ designs: PublishedDesign[] }>,
  ]);
  const byId = new Map(pub.designs.map(d => [d.id, d]));
  const refNo = (r: string) => designSeq(r) || 1e9;
  return designs.filter(d => d.reference).sort((a, b) => refNo(a.reference) - refNo(b.reference)).map(d => {
    const p = byId.get(d.id), c0 = p?.colours.find(c => c.isDefault) || p?.colours[0], model = c0?.images.find(i => i.kind === 'model');
    // the product picture first (the same as the shop's « Le tissu »), the model picture otherwise; never a private roll photo
    const orig = d.draft.colours.map(c => c.original).find(o => o && !rolls.includes(o));
    const thumb = orig ? `${designAsset(orig, true)}?s=thumb` : model ? liveMediaUrl(model.id, model.r?.thumb ? 'thumb' : '') : '';
    const st = d.draft.colours.map(c => colourStock(c, d.draft.sellUnit).status);
    return { id: productIdOf({ id: d.id, ref: d.reference }), designId: d.id, ref: d.reference, name: d.draft.name || d.reference, thumb,
      colours: d.draft.colours.map(c => ({ name: c.name, sku: c.sku || '' })), priceMinor: d.draft.priceMinor, unit: d.draft.sellUnit,
      stock: stockLine(st, d.draft.colours.some(c => c.stock && c.stock.mode !== 'untracked')), state: d.draft.archived ? 'archived' : d.published ? 'published' : 'draft' };
  });
}
/** The demo back office: the real fabrics as the last deployment shows them (public files only, nothing private). */
async function publicRows(): Promise<Row[]> {
  const cat = await fetch('/data/catalog.json').then(r => r.json()).catch(() => ({ products: [] })) as { products: ProductPublic[]; paths?: Record<string, string>; fabricSeg?: Record<string, string> };
  return cat.products.filter(p => p.real).map(p => {
    const m = coverOf(p), slug = cat.paths?.[`fr:${p.id}`];
    return { id: p.id, ...(slug && cat.fabricSeg ? { shopHref: `/fr/${cat.fabricSeg.fr}/${slug}/` } : {}), ref: p.ref || p.id.toUpperCase(), name: p.name.fr || p.id, thumb: m ? (m.thumb || m).src : '', colours: p.variants.map(v => ({ name: v.colourName?.fr || v.colour, sku: v.sku })),
      priceMinor: p.priceMinor, unit: p.unit, stock: stockLine(p.variants.map(v => v.stock), false), state: 'published' as const };
  });
}
export async function loadProducts(owner: boolean): Promise<Loaded> {
  if (owner) {
    try {
      const [s, real, pricing] = await Promise.all([api<{ settings: ShopSettings; updated: string }>(ENDPOINT, {}, true), ownerRows(), loadPricing().catch(() => null)]);
      return { owner, settings: parseShopSettings(s.settings), updated: s.updated, real, pricing };
    } catch (e) { return { owner, settings: DEFAULT_SHOP_SETTINGS, updated: '', real: [], note: `The shop settings could not be read: ${(e as Error).message}` }; }
  }
  const st = await fetch('/data/shop-state.json').then(r => r.json()).catch(() => null) as { samplesOnShop?: boolean; heroSeconds?: number; panelSeconds?: number; season?: string; star?: string[]; panel?: string[] } | null;
  const flags: Record<string, ProductFlags> = {};
  for (const id of st?.star || []) flags[id] = { ...flags[id], star: true };
  for (const id of st?.panel || []) flags[id] = { ...flags[id], panel: true };
  return { owner, settings: parseShopSettings({ ...st, flags }), updated: '', real: await publicRows() };
}

/** The two controls of a product: the star and "On the model panel". */
export function flagCells(id: string, name: string, s: ShopSettings, can: boolean): [string, string] {
  const f = s.flags[id] || {}, off = can ? '' : ' disabled';
  return [`<button type="button" class="star-btn" data-flag="star" data-id="${esc(id)}" aria-pressed="${!!f.star}" aria-label="Highlight ${esc(name)}" title="${f.star ? 'Highlighted: shown in the shop’s main places' : 'Not highlighted'}"${off}><span aria-hidden="true">${f.star ? '★' : '☆'}</span></button>`,
    `<label class="panel-check"><input type="checkbox" data-flag="panel" data-id="${esc(id)}"${f.panel ? ' checked' : ''}${off}> <span>On the model panel</span></label>`];
}
export const FLAG_COLS = [{ h: 'Highlight' }, { h: 'Model panel' }];

const FAM_LANGS = [['fr', 'French'], ['en', 'English'], ['es', 'Spanish'], ['de', 'German'], ['it', 'Italian'], ['ar', 'Arabic']] as const;
/** The owner's public names of the fabric families (owner's resolution, 4 Dec 2026): Owner's eight names in his order, the
 * public name per language beside each, a suggestion where there is none yet. A family left without a French public name is
 * never shown on the shop (its fabrics still sell under their own names). */
export function familiesPanel(d: Loaded): string {
  const can = d.owner, own = d.settings.families || {};
  const rows = FABRIC_FAMILIES.map(f => {
    const shown = familyPublicName(f.key, 'fr', own);
    const hint = f.key === 'family-7' ? 'Suggestion: decide when Owner says what this fabric is (Satin, Crêpe envers satin or Crêpe maille).' : f.hint ? `Suggestion: « ${f.hint.fr} »` : '';
    const inputs = FAM_LANGS.map(([l, name]) => `<label class="f fam-l"><span>${name}</span><input name="fam:${f.key}:${l}" maxlength="40" value="${esc(own[f.key]?.[l] || f.pub?.[l] || '')}" placeholder="${esc(f.hint?.[l] || '')}"${l === 'ar' ? ' dir="rtl"' : ''}${can ? '' : ' disabled'}></label>`).join('');
    return `<fieldset class="fam-row" data-fam="${esc(f.key)}"><legend><b data-no-tr>${esc(f.admin)}</b> · ${shown ? `<span>On the shop as</span> <span data-no-tr>« ${esc(shown)} »</span>` : '<span>Not on the shop (no public name yet)</span>'}</legend>${hint ? `<p class="hint">${hint.startsWith('Suggestion: «') ? `<span>Suggestion:</span> <span data-no-tr>${esc(hint.slice(12))}</span>` : esc(hint)}</p>` : ''}<div class="fam-langs">${inputs}</div></fieldset>`;
  }).join('');
  return `<section class="panel shop-families" aria-labelledby="fam-h"><h2 id="fam-h">Fabric families: public names</h2>
<p class="muted">The back office keeps Owner’s names. The shop shows the public name in each language; a language left empty shows the French. A family with no French public name stays off the shop: no menu entry, page or search word, and its fabrics still sell under their own names. « Valentino » and « Johara » are registered fabric marks, so they can never be a public name.</p>
<p class="hint">New names show on the shop at the next update of the site.</p>
<form data-fam-form class="shop-form">${rows}${can ? '<p class="actions"><button class="btn" type="submit">Save public names</button></p>' : ''}<p class="flash" role="status" data-fam-msg></p></form></section>`;
}
/** Which families lead the shop in each part of the year (release 10 Dec 2026; winter and Christmas: velours first by
 * default). Staff type the families as they say them (« Velour, Satin »); the shop shows each in the page's language. */
export const ORDER_SEASONS: [FamilyOrderKey, string][] = [['christmas', 'Christmas'], ['winter', 'Winter (December to February)'], ['spring', 'Spring (March to May)'], ['summer', 'Summer (June to August)'], ['autumn', 'Autumn (September to November)']];
export function familyOrderPanel(d: Loaded): string {
  const can = d.owner, o = { ...DEFAULT_FAMILY_ORDER, ...(d.settings.familyOrder || {}) };
  // the list in force today (from 22 Nov to 26 Dec the Christmas one, when it is filled), so an edit of another season is
  // not mistaken for a change of today's shop
  const day = parisDay(), today = familyLeadKey(day, d.settings.familyOrder, seasonEvent(d.settings.season ?? 'auto', day, seasonOpts(d.settings, day)));
  const rows = ORDER_SEASONS.map(([k, label]) => `<label class="f"${k === today ? ' data-lead-today' : ''}><span>${label}</span>${k === today ? ' <span class="pill">In force today</span>' : ''}<input name="lead:${k}" maxlength="200" value="${esc((o[k] || []).map(f => familyAdminName(f)).join(', '))}" placeholder="—" data-no-tr${can ? '' : ' disabled'}></label>`).join('');
  return `<section class="panel shop-lead" aria-labelledby="lead-h"><h2 id="lead-h">Fabric families first in each season</h2>
<p class="muted">The families written here come first in the Fabrics menu, the fabric lists and the home page during that season, in this order. Separate them with commas. Empty: the usual order. A family with no fabric yet takes no place.</p>
<form data-lead-form class="shop-form">${rows}${can ? '<p class="actions"><button class="btn" type="submit">Save the season order</button></p>' : ''}<p class="flash" role="status" data-lead-msg></p></form></section>`;
}
/** The order typed in the form: family names as staff say them, as keys (« Velour » → velours). */
export const familyOrderFromForm = (get: (name: string) => string): FamilyOrder => Object.fromEntries(ORDER_SEASONS.map(([k]) => [k, get(`lead:${k}`).split(/[,;\n]/).map(x => familyKey(x.trim())).filter(Boolean)]));

/** The names typed in the families form, keeping only what differs from the shop's defaults. Throws a message when a name is
 * not allowed or a family has other languages without French. */
export function familyNamesFromForm(get: (name: string) => string): FamilyNames | undefined {
  const out: FamilyNames = {};
  for (const f of FABRIC_FAMILIES) {
    const typed = Object.fromEntries(FAM_LANGS.map(([l]) => [l, get(`fam:${f.key}:${l}`).trim()]).filter(([, v]) => v)) as Partial<Record<(typeof FAM_LANGS)[number][0], string>>;
    for (const v of Object.values(typed)) if (!familyNameAllowed(v!)) throw new Error(`« ${v} » cannot be a public name (a registered fabric mark).`);
    if (Object.keys(typed).length && !typed.fr) throw new Error(`${f.admin}: give the French public name first.`);
    const same = f.pub && FAM_LANGS.every(([l]) => (typed[l] || '') === f.pub![l]);
    if (Object.keys(typed).length && !same) out[f.key] = typed;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The top of the Products page: shop settings, find by item number, the real fabrics. */
export function productsTop(d: Loaded): string {
  const s = d.settings, can = d.owner;
  const real = d.real.map(r => [r.thumb ? `<img src="${esc(r.thumb)}" alt="" width="40" height="50" loading="lazy" class="thumb-model">` : '',
    `<b class="ref">${esc(r.ref)}</b>`,
    `${r.designId && can ? `<a href="#/design/${esc(r.designId)}" data-no-tr>${esc(r.name)}</a>` : r.shopHref ? `<a href="${esc(r.shopHref)}" target="_blank" rel="noopener" data-no-tr>${esc(r.name)}</a>` : `<span data-no-tr>${esc(r.name)}</span>`}<br><small><span>${r.colours.length} colours</span> · <span data-no-tr>${esc(r.colours.map(c => `${c.name} ${c.sku}`).join(' · '))}</span></small>`,
    r.priceMinor ? `${eur(r.priceMinor)}${r.unit === 'm' ? '/m' : ''}` : '—', esc(r.stock),
    r.state === 'published' ? pill('Published', 'ok') : r.state === 'archived' ? pill('Archived', 'muted') : pill('Draft', 'warn'), ...flagCells(r.id, r.name, s, can)]);
  return `${d.note ? `<p class="flash bad" role="alert">${esc(d.note)}</p>` : ''}<section class="panel shop-settings" aria-labelledby="shop-h"><h2 id="shop-h">Shop settings</h2>
<p class="muted">${can ? 'Saving takes effect on the shop within a minute, without a new deployment.' : 'These are the settings of the last deployment. Sign in with your owner code to change them.'}</p>
<form data-shop-form class="shop-form">
${isProd() ? '' : `<label class="switch"><input type="checkbox" role="switch" name="samplesOnShop"${s.samplesOnShop ? ' checked' : ''}${can ? '' : ' disabled'}> <span>Show sample fabrics on the shop</span></label>
<p class="hint">Off: the sample fabrics leave every page, search and the advisor at once; your real fabrics stay.</p>`}
<label class="f inline"><span>Change the model every</span> <input type="number" name="heroSeconds" inputmode="numeric" min="${PANEL_SECONDS_MIN}" max="${PANEL_SECONDS_MAX}" step="1" value="${panelSeconds(s)}" required${can ? '' : ' disabled'}> <span>seconds (3 to 12)</span></label>
<p class="hint">The home page’s model panel turns to the next fabric after this many seconds. 3 is the shop’s usual pace; visitors can still swipe or use the arrows, and a finger on the panel holds it.</p>
<label class="f"><span>Season</span><select name="season"${can ? '' : ' disabled'}>${SEASONS.map(k => `<option value="${k}"${s.season === k ? ' selected' : ''}>${esc(seasonName(k))}</option>`).join('')}</select></label>
<p class="hint">Automatic follows the calendar (Christmas now). A season you choose changes the opening card, the banner, the theme and the advisor; None turns them off.</p>
<label class="f inline"><span>Last day to order for this season</span> <input type="date" name="orderBy" value="${esc(s.orderBy || '')}"${can ? '' : ' disabled'}></label>
<p class="hint">Only a real date the workshop can keep. The shop shows it (and the days left) while it is in the future; leave it empty to show nothing.</p>
<label class="f inline"><span>Longest cut of one fabric</span> <input type="number" name="maxMetres" inputmode="numeric" min="1" max="30" step="1" value="${s.maxMetres || 30}" required${can ? '' : ' disabled'}> <span>metres (1 to 30)</span></label>
<p class="hint">Fabric is sold in whole metres only, from 1 m to this length per colour, and never more than the stock. 30 m is the shop’s rule; lower it if you prefer shorter cuts.</p>
${can ? '<p class="actions"><button class="btn" type="submit">Save shop settings</button></p>' : ''}<p class="flash" role="status" data-shop-msg></p></form></section>
${seasonsPanel(s, can, parisDay())}
${familiesPanel(d)}
${familyOrderPanel(d)}
${pricingPanel(d.pricing ?? null, d.owner && !!d.pricing)}
<section class="panel" aria-labelledby="find-h"><h2 id="find-h">Find by item number</h2>
<form data-find class="find-form"><label class="f"><span>Item number, colour SKU or name</span><input name="q" type="search" placeholder="AT-000123, AT-000123-02, 123 or a name" autocomplete="off" required></label><button class="btn ghost" type="submit">Open</button></form>
<p class="flash" role="status" data-find-msg></p><ul class="find-list" data-find-list></ul></section>
<section class="panel" aria-labelledby="real-h"><h2 id="real-h">Our real fabrics (${d.real.length})</h2>
<p class="muted">★ Highlight: the fabric goes to the shop’s main places (Our favourites on the home page, first in the lists and in the advisor’s suggestions). On the model panel: it turns on the home page’s model panel. Item numbers are given by the shop when a product is created and never reused.</p>
${table([{ h: '' }, { h: 'Item number' }, { h: 'Fabric' }, { h: 'Price', r: true }, { h: 'Stock' }, { h: 'Shop' }, ...FLAG_COLS], real, 'No real fabric yet.')}</section>
<p class="flag-toast" role="status" data-flag-msg></p>
<h2 class="list-h">Sample fabrics</h2>`;
}

type Sample = { id: string; name: string; skus: string[] };
/** Saving and finding on the Products page (owner: the server; demo: read-only). */
export function bindProducts(root: HTMLElement, d: Loaded, samples: Sample[]) {
  const msg = root.querySelector<HTMLElement>('[data-shop-msg]')!, toast = root.querySelector<HTMLElement>('[data-flag-msg]')!;
  let hide = 0;
  const say = (m: string, ok = true) => { toast.textContent = m; toast.className = `flag-toast on ${ok ? 'ok' : 'bad'}`; clearTimeout(hide); hide = window.setTimeout(() => { toast.className = 'flag-toast'; }, 3500); };
  const write = (fn: (s: ShopSettings) => void) => {
    const run = async (retry: boolean): Promise<void> => {
      const next = structuredClone(d.settings); fn(next);
      try {
        const r = await api<{ settings: ShopSettings; updated: string }>(ENDPOINT, { method: 'PUT', body: { ...next, updated: d.updated } }, true);
        d.settings = parseShopSettings(r.settings); d.updated = r.updated;
      } catch (e) {
        if ((e as { status?: number }).status === 409 && retry) {
          const g = await api<{ settings: ShopSettings; updated: string }>(ENDPOINT, {}, true);
          d.settings = parseShopSettings(g.settings); d.updated = g.updated;
          return run(false);
        }
        throw e;
      }
    };
    return run(true);
  };
  root.querySelector<HTMLFormElement>('[data-shop-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!d.owner) return;
    const f = e.target as HTMLFormElement, secs = Number((f.elements.namedItem('heroSeconds') as HTMLInputElement).value);
    if (!Number.isInteger(secs) || secs < PANEL_SECONDS_MIN || secs > PANEL_SECONDS_MAX) { msg.className = 'flash bad'; msg.textContent = 'Choose a whole number of seconds from 3 to 12.'; return; }
    const most = Number((f.elements.namedItem('maxMetres') as HTMLInputElement | null)?.value || 30);
    if (!Number.isInteger(most) || most < 1 || most > 30) { msg.className = 'flash bad'; msg.textContent = 'Choose a whole number of metres from 1 to 30.'; return; }
    const btn = f.querySelector('button')!; btn.disabled = true;
    try {
      await write(s => { s.samplesOnShop = !isProd() && !!(f.elements.namedItem('samplesOnShop') as HTMLInputElement | null)?.checked; s.panelSeconds = secs; s.heroSeconds = Math.max(5, secs); s.season = (f.elements.namedItem('season') as HTMLSelectElement).value as Season; const by = (f.elements.namedItem('orderBy') as HTMLInputElement | null)?.value || ''; if (by) s.orderBy = by; else delete s.orderBy; if (most < 30) s.maxMetres = most; else delete s.maxMetres; });
      msg.className = 'flash ok'; msg.textContent = 'Saved. The shop shows it within a minute.';
    } catch (err) { msg.className = 'flash bad'; msg.textContent = `Not saved: ${(err as Error).message}`; }
    finally { btn.disabled = false; }
  });
  if (d.owner && d.pricing) bindPricing(root, d.pricing, write, () => location.reload());
  if (d.owner) bindSeasons(root, write);
  root.querySelector<HTMLFormElement>('[data-fam-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!d.owner) return;
    const f = e.target as HTMLFormElement, out = root.querySelector<HTMLElement>('[data-fam-msg]')!, data = new FormData(f);
    let names: FamilyNames | undefined;
    try { names = familyNamesFromForm(k => String(data.get(k) || '')); } catch (err) { out.className = 'flash bad'; out.textContent = (err as Error).message; return; }
    const btn = f.querySelector('button')!; btn.disabled = true;
    try {
      await write(s => { if (names) s.families = names; else delete s.families; });
      out.className = 'flash ok'; out.textContent = 'Saved. The shop shows the new names at the next update of the site.';
    } catch (err) { out.className = 'flash bad'; out.textContent = `Not saved: ${(err as Error).message}`; }
    finally { btn.disabled = false; }
  });
  root.querySelector<HTMLFormElement>('[data-lead-form]')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!d.owner) return;
    const f = e.target as HTMLFormElement, out = root.querySelector<HTMLElement>('[data-lead-msg]')!, data = new FormData(f), order = familyOrderFromForm(k => String(data.get(k) || ''));
    const btn = f.querySelector('button')!; btn.disabled = true;
    try {
      await write(s => { s.familyOrder = order; });
      out.className = 'flash ok'; out.textContent = 'Saved. The menus follow within a minute; the lists at the next update of the site.';
    } catch (err) { out.className = 'flash bad'; out.textContent = `Not saved: ${(err as Error).message}`; }
    finally { btn.disabled = false; }
  });
  // the star and the model panel tick: saved at once, one product at a time
  root.addEventListener('click', async e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-flag="star"]');
    if (!b || !d.owner || b.disabled) return;
    const id = b.dataset.id!, on = b.getAttribute('aria-pressed') !== 'true';
    b.disabled = true;
    try {
      await write(s => { const f = { ...s.flags[id] }; if (on) f.star = true; else delete f.star; if (f.star || f.panel) s.flags[id] = f; else delete s.flags[id]; });
      b.setAttribute('aria-pressed', String(on)); b.querySelector('span')!.textContent = on ? '★' : '☆';
      b.title = on ? 'Highlighted: shown in the shop’s main places' : 'Not highlighted';
      say(on ? 'Highlighted: the shop shows it in its main places within a minute.' : 'No longer highlighted.');
    } catch (err) { say(`Not saved: ${(err as Error).message}`, false); }
    finally { b.disabled = false; }
  });
  root.addEventListener('change', async e => {
    const c = e.target as HTMLInputElement;
    if (c.dataset.flag !== 'panel' || !d.owner) return;
    const id = c.dataset.id!, on = c.checked;
    c.disabled = true;
    try {
      await write(s => { const f = { ...s.flags[id] }; if (on) f.panel = true; else delete f.panel; if (f.star || f.panel) s.flags[id] = f; else delete s.flags[id]; });
      say(on ? 'On the model panel: the home page shows it within a minute.' : 'Taken off the model panel.');
    } catch (err) { c.checked = !on; say(`Not saved: ${(err as Error).message}`, false); }
    finally { c.disabled = false; }
  });
  // find by item number (AT-000123, at 123, 123), colour number (AT-000123-02, 123-2) or a name: one match opens its editor
  const form = root.querySelector<HTMLFormElement>('[data-find]'), out = root.querySelector<HTMLElement>('[data-find-msg]')!, list = root.querySelector<HTMLElement>('[data-find-list]')!;
  form?.addEventListener('submit', e => {
    e.preventDefault();
    const hits = findProducts(String(new FormData(form).get('q') || ''), d.real, samples, d.owner);
    list.innerHTML = '';
    if (!hits.length) { out.textContent = 'No product with this item number or name.'; return; }
    if (hits.length === 1) { out.textContent = ''; if (hits[0].href.startsWith('#')) location.hash = hits[0].href; else window.open(hits[0].href, '_blank', 'noopener'); return; }
    out.textContent = `${hits.length} products match: choose one.`;
    list.innerHTML = hits.slice(0, 20).map(h => `<li><a href="${esc(h.href)}"${h.href.startsWith('#') ? '' : ' target="_blank" rel="noopener"'}><b>${esc(h.ref)}</b> <span data-no-tr>${esc(h.name)}</span></a></li>`).join('');
  });
}
/** Products matching an item number, a colour SKU or a name (real fabrics first). Exact references win. */
export function findProducts(q: string, real: Row[], samples: Sample[], owner: boolean): { href: string; ref: string; name: string }[] {
  const s = q.trim(), up = s.toUpperCase().replace(/\s+/g, ''), low = s.toLowerCase();
  if (!s) return [];
  const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const realHref = (r: Row) => r.designId && owner ? `#/design/${r.designId}` : r.shopHref || '#/products';
  const exact = [
    ...real.filter(r => r.ref.toUpperCase() === up || r.colours.some(c => c.sku.toUpperCase() === up)).map(r => ({ href: realHref(r), ref: r.ref, name: r.name })),
    ...samples.filter(p => p.id.toUpperCase() === up || p.skus.some(k => k.toUpperCase() === up)).map(p => ({ href: `#/product/${p.id}`, ref: p.skus[0] || p.id, name: p.name })),
  ];
  if (exact.length) return exact;
  // typed loosely ("at 3", "3-02", "#3", the old prefix): the number decides, whatever prefix the row carries
  const typed = parseItem(s);
  if (typed) {
    const hit = real.filter(r => sameItem(r.ref, s) || (typed.colour !== undefined && r.colours.some(c => sameItem(c.sku, s))));
    if (hit.length) return hit.map(r => ({ href: realHref(r), ref: typed.colour !== undefined ? r.colours.find(c => sameItem(c.sku, s))?.sku || r.ref : r.ref, name: r.name }));
  }
  return [
    ...real.filter(r => fold(r.name).includes(fold(low)) || r.colours.some(c => fold(c.name).includes(fold(low)))).map(r => ({ href: realHref(r), ref: r.ref, name: r.name })),
    ...samples.filter(p => fold(p.name).includes(fold(low))).map(p => ({ href: `#/product/${p.id}`, ref: p.skus[0] || p.id, name: p.name })),
  ];
}
