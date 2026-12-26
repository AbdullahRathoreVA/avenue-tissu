// The owner's sales running today (Paris), from the live shop state (GET /api/shop-state): what the server started after the
// pages were built (the planned sale starts by itself, with no update of the site). Each place that shows a baked price of a
// real fabric (the home model panel, the 3D Studio, the Blog's buy boxes, the product page and its structured data) asks it,
// so the sale shows on its days and the normal price outside them. One request per page (liveState is shared).
import { current, liveState } from './shop-state.ts';
import { parisDay, parisDayEnd, saleMinor } from '../core/pricing.ts';
import { colourState } from '../core/i18n.ts';
import { bakedCatalog, catalog, intl, loadT } from './store.ts';

export type SaleOn = { id: string; pct: number; to: string };
let once: Promise<Map<string, SaleOn>> | null = null;
/** Product id → the sale it is in today (the largest reduction when two would overlap; the server never lets them). */
export const salesToday = () => once ||= (async () => {
  // the Paris day, as the server charges it (legal check of 4 Dec 2026: never the visitor's own day), and never after the
  // instant its last Paris day ends, whatever a remembered state says
  const s = (await liveState().catch(() => null)) || current(), day = parisDay(), m = new Map<string, SaleOn>();
  for (const x of s?.sales || []) if (x.from <= day && day <= x.to && Date.now() <= Date.parse(parisDayEnd(x.to))) for (const id of x.ids) if (!m.has(id) || m.get(id)!.pct < x.pct) m.set(id, { id: x.id, pct: x.pct, to: x.to });
  return m;
})();
/** The sale price of a normal price (to the cent, as the server charges it). */
export const onSale = (normal: number, s: SaleOn) => saleMinor(normal, s.pct);

const eur = (m: number) => new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(m / 100);

/** One colour of a real fabric as the shop sells it now. `pr`: the unit price the basket and the server charge; `was` and
 * `off`: the normal price crossed out and its %, only while the shop shows one (a sale, or a Déstockage the 30-day rule
 * allows); `dst`: in the Déstockage; `out`: it cannot be ordered (« Épuisé », or the fabric or colour withdrawn); `max` and
 * `tot`: the longest piece in one length and in all. */
export type ColourNow = { pr: number; was?: number; off?: number; dst?: 1; out: boolean; max: number; tot: number };
let fabrics: Promise<(id: string, colour: string) => ColourNow | undefined> | null = null;
/**
 * What the shop charges and sells now for a colour of a real fabric, from the basket's own catalogue (client/store.ts catalog:
 * the baked catalogue, the live overlay for « Épuisé » and withdrawals, today's Déstockage, sales and Christmas price through
 * core/offers.ts effective, the server's rule). undefined: not a real fabric of this build (a sample keeps its baked price).
 * The Blog's buy boxes and the 3D Studio's « Mon métrage » read it, so they show the basket's price and never offer a colour
 * the basket refuses (release check of 11 Dec 2026: a Déstockage taken off after the build kept 3,00 € in them while the
 * basket said 3,75 €, and a colour marked « Épuisé » could still be added there).
 */
export const fabricsNow = () => fabrics ||= (async () => {
  const [baked, cat] = await Promise.all([bakedCatalog(), catalog()]);
  const real = new Set((baked.products as { id: string; real?: boolean }[]).filter(p => p.real).map(p => p.id)), m = new Map<string, Map<string, ColourNow>>();
  for (const p of cat.products) {
    if (!p.real) continue;
    real.add(p.id);
    const off = p.offer?.pct ?? (p.compareAtMinor ? Math.round(100 - (p.priceMinor * 100) / p.compareAtMinor) : 0);
    m.set(p.id, new Map(p.variants.map(v => {
      const pr = v.priceMinor ?? p.priceMinor, inDst = !!p.clearance && (!p.clearance.colours || p.clearance.colours.includes(v.id));
      // the crossed-out price is the fabric's: a colour with its own price shows none (as the cards and the basket)
      const struck = p.compareAtMinor && p.compareAtMinor > pr && pr === p.priceMinor ? { was: p.compareAtMinor, off } : {};
      return [v.id, { pr, ...struck, ...(inDst ? { dst: 1 as const } : {}), out: v.stock === 'out', max: v.maxCm, tot: v.totalCm ?? v.maxCm }];
    })));
  }
  const gone: ColourNow = { pr: 0, out: true, max: 0, tot: 0 };
  return (id: string, colour: string) => !real.has(id) ? undefined : m.get(id)?.get(colour) || gone;
})();

/**
 * The Blog's buy boxes as the shop sells now (client/journal.ts reads data-ppm on the form and on each colour chip): each
 * colour's price per metre, the normal price crossed out with its % while the shop shows one, and a colour the basket would
 * refuse cannot be chosen (« Épuisé » to a screen reader); with none left the button is off and the box says the colour is not
 * available. A box whose fabric is not a real fabric of this build keeps what was baked.
 */
async function blogBoxes(forms: HTMLFormElement[]) {
  const [now, t] = await Promise.all([fabricsNow(), loadT()]), l = document.documentElement.lang || 'fr';
  for (const form of forms) {
    const pid = form.dataset.pid!, chips = [...form.querySelectorAll<HTMLInputElement>('input[name="v"]')];
    if (!chips.length || now(pid, chips[0].value) === undefined) continue;
    for (const c of chips) {
      const x = now(pid, c.value)!, lab = c.closest('label'), sr = lab?.querySelector('.sr'), name = c.dataset.name || sr?.textContent || '';
      c.disabled = x.out;
      if (!x.out) c.dataset.ppm = String(x.pr);
      const said = x.out ? colourState(l, name, t('pdp.stock.out')) : name;
      lab?.setAttribute('title', said); if (sr) sr.textContent = said;
    }
    // the colour shown first may be the one that just sold out: the first one still orderable instead, or none (then the
    // button is off and the box says so: client/journal.ts)
    let on = form.querySelector<HTMLInputElement>('input[name="v"]:checked');
    if (on?.disabled) { on.checked = false; on = chips.find(c => !c.disabled) || null; if (on) on.checked = true; }
    const was = () => {
      const c = form.querySelector<HTMLInputElement>('input[name="v"]:checked'), x = c ? now(pid, c.value) : undefined, box = form.closest('.j-buy') || form.parentElement;
      if (x && !x.out) form.dataset.ppm = String(x.pr);
      box?.querySelectorAll('.j-was').forEach(e => e.remove());
      if (x?.was) box?.querySelector('[data-jppm]')?.closest('bdi')?.insertAdjacentHTML('afterend', `<span class="j-was"> <s class="was"><bdi>${eur(x.was)}</bdi></s> <span class="badge badge-offer">−${x.off} %</span></span>`);
    };
    was();
    if (!form.dataset.now) { form.dataset.now = '1'; form.addEventListener('change', was); }
    (on || form).dispatchEvent(new Event('change', { bubbles: true }));
  }
}

/**
 * The baked prices this module owns: the Blog's buy boxes, always as the shop sells now (blogBoxes), and, on the days a sale
 * runs, the product page's structured data (the sale price, valid until its last day, as a search engine renders the page).
 */
export async function applyPageSales() {
  const forms = [...document.querySelectorAll<HTMLFormElement>('form[data-jbuy][data-pid]')];
  if (forms.length) await blogBoxes(forms).catch(() => undefined);
  const on = await salesToday();
  if (!on.size) return;
  // the product page's structured data
  const form = document.querySelector<HTMLFormElement>('form[data-buy][data-product]');
  let id = '';
  try { id = (JSON.parse(form?.dataset.product || '{}') as { id?: string }).id || ''; } catch { /* none */ }
  const s = id ? on.get(id) : undefined;
  if (!s) return;
  document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]').forEach(sc => {
    let j: unknown;
    try { j = JSON.parse(sc.textContent || ''); } catch { return; }
    let changed = false;
    const walk = (o: unknown) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const r = o as Record<string, unknown>;
      if (r['@type'] === 'Offer' && typeof r.price === 'string' && !r.priceValidUntil) {
        const sale = (onSale(Math.round(Number(r.price) * 100), s) / 100).toFixed(2);
        r.price = sale; r.priceValidUntil = s.to; changed = true;
        const ps = r.priceSpecification as Record<string, unknown> | undefined;
        if (ps && typeof ps.price === 'string') ps.price = sale;
      }
      for (const v of Object.values(r)) if (v && typeof v === 'object') walk(v);
    };
    walk(j);
    if (changed) sc.textContent = JSON.stringify(j).replace(/</g, '\u003c');
  });
}
