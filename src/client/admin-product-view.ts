// Product view (release of 10 Dec 2026): every product on one page for the owner, with its family and material, every
// colour with its bolt picture and its model pictures, the purchase price (private: this page is the owner's only), the
// entered price and the price the shop shows (+ the markup), and how many visits opened the product and each colour today,
// in 7 days and in 30 days (the shop's own consented visit counts, never who). English and French.
import { designAsset, liveMediaUrl, productIdOf, type DesignRecord, type PublishedDesign } from '../core/design.ts';
import { designSeq } from '../core/item-number.ts';
import { familyAdminName, familyKey, knownFamily } from '../core/fabric-family.ts';
import { api } from './live.ts';
import { esc, eur } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import type { Page } from './admin.ts';

export type Counts = { today: number; d7: number; d30: number };
export type Views = Record<string, Counts & { colours: Record<string, Counts> }>;
export type ViewColour = { id: string; sku: string; name: string; out: boolean; bolt: string; models: string[]; views: Counts };
/** A fabric's prices as the server charges them now (worker/prices.ts pricing, fixer round 3 of 11 Dec 2026): the entered
 * price the shop's price is made from, the shop's normal price (the deploy's), what is charged today (a sale, the Déstockage,
 * the Christmas price) and a published price or markup that waits for the next update of the site. */
export type PriceNow = { entered: number; normal: number; today?: number; todayKind?: 'sale' | 'clearance' | 'xmas'; next?: { entered: number; normal: number } };
export type ViewProduct = { id: string; ref: string; href: string; name: string; family: string; material: string; state: 'published' | 'draft' | 'archived';
  costMinor: number | null; enteredMinor: number | null; shownMinor: number | null; unit: string; views: Counts; colours: ViewColour[];
  /** a draft price not published yet (the shop does not show it) */ draftMinor?: number;
  /** charged today when lower than the normal price, and why */ todayMinor?: number; todayKind?: PriceNow['todayKind'];
  /** a published price or markup the shop charges only after the next update of the site */ next?: { enteredMinor: number; shownMinor: number };
  /** published changes the shop shows only after the next update of the site */ pending?: boolean };

const ZERO: Counts = { today: 0, d7: 0, d30: 0 };
const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;

/** One row per product: the draft (cost) with its published snapshot (pictures) and the prices from the server (`prices`,
 * worker/prices.ts pricing). Fixer round 3 (11 Dec 2026): the price on the shop is the one the deploy charges, with today's
 * sale or Déstockage as the server applies it; a published price or markup waiting for the next update of the site is shown
 * on its own line, never as the shop's price; without the server's figures no shop price is guessed. A draft price not
 * published yet is shown apart. Roll photos never show. */
export function productViewRows(designs: DesignRecord[], pub: PublishedDesign[], views: Views, _markupPct: number, rolls: string[] = [], opts: { pending?: string[]; prices?: Record<string, PriceNow> } = {}): ViewProduct[] {
  const raw = new Set(rolls), byId = new Map(pub.map(p => [p.id, p]));
  return designs.filter(d => d.reference).sort((a, b) => (designSeq(a.reference) || 1e9) - (designSeq(b.reference) || 1e9)).map(rec => {
    const d = rec.draft, p = byId.get(rec.id), pid = p ? productIdOf(p) : rec.reference.toLowerCase(), v = views[pid];
    const pr = p ? opts.prices?.[pid] : undefined, entered = p ? pr?.entered ?? null : d.priceMinor || null, shown = pr?.normal ?? null;
    const fam = d.family ? (knownFamily(familyKey(d.family)) ? familyAdminName(familyKey(d.family)) : d.family) : '';
    return {
      id: rec.id, ref: rec.reference, href: `#/design/${rec.id}`, name: d.name || rec.reference, family: fam, material: d.material || '',
      state: d.archived ? 'archived' : rec.published ? 'published' : 'draft',
      costMinor: d.costMinor ?? null, enteredMinor: entered, shownMinor: shown, unit: d.sellUnit === 'piece' ? '' : '/m',
      ...(p && d.priceMinor && d.priceMinor !== (pr?.next?.entered ?? p.priceMinor) ? { draftMinor: d.priceMinor } : {}),
      ...(pr?.today !== undefined && pr.today < pr.normal ? { todayMinor: pr.today, ...(pr.todayKind ? { todayKind: pr.todayKind } : {}) } : {}),
      ...(pr?.next ? { next: { enteredMinor: pr.next.entered, shownMinor: pr.next.normal } } : {}),
      ...(p && opts.pending?.includes(pid) ? { pending: true } : {}),
      views: v ? { today: v.today, d7: v.d7, d30: v.d30 } : ZERO,
      colours: (d.colours || []).map(c => {
        const pc = p?.colours.find(x => x.id === c.id || (x.sku && x.sku === c.sku)), cid = (c.sku || c.id).toLowerCase();
        const bolt = pc?.photo ? liveMediaUrl(pc.photo.id, 'thumb') : c.original && !raw.has(c.original) ? `${designAsset(c.original, true)}?s=thumb` : '';
        return { id: c.id, sku: c.sku || '', name: c.name, out: c.stock?.status === 'out', bolt, models: (pc?.images || []).map(i => liveMediaUrl(i.id, 'thumb')), views: v?.colours[cid] || ZERO };
      }),
    };
  });
}

const n = (c: Counts) => `<span class="vc" title="${loc('today · 7 days · 30 days', 'aujourd’hui · 7 jours · 30 jours')}"><b>${c.today}</b> · ${c.d7} · ${c.d30}</span>`;
const money = (m: number | null, unit: string) => m == null ? '—' : `${eur(m)}${unit}`;
const STATE: Record<ViewProduct['state'], [string, string]> = { published: ['On the shop', 'En boutique'], draft: ['Draft', 'En préparation'], archived: ['Archived', 'Archivé'] };
const TODAY: Record<NonNullable<ViewProduct['todayKind']>, [string, string]> = { sale: ['in a sale today', 'en promotion aujourd’hui'], clearance: ['in Déstockage today', 'en Déstockage aujourd’hui'], xmas: ['today', 'aujourd’hui'] };

export function productViewHtml(rows: ViewProduct[]): string {
  if (!rows.length) return `<p class="muted">${loc('No product yet.', 'Aucun produit pour le moment.')}</p>`;
  return `<p class="muted">${loc('Visits: today · 7 days · 30 days. They count visits that accepted measurement, never who; the team’s own devices are left out. The purchase price is private and shows only here and in the product form.', 'Visites : aujourd’hui · 7 jours · 30 jours. Elles comptent les visites qui ont accepté la mesure, jamais qui ; les appareils de l’équipe sont exclus. Le prix d’achat est privé et ne s’affiche qu’ici et dans la fiche produit.')}</p>
${rows.map(r => `<section class="panel pv" data-pv="${esc(r.ref)}"><h2><a href="${esc(r.href)}" data-no-tr>${esc(r.ref)} · ${esc(r.name)}</a> <small>${loc(...STATE[r.state])}</small>${r.pending ? ` <span class="pill pill-warn" data-pending>${loc('Waiting for the next update of the site', 'En attente de la prochaine mise à jour du site')}</span>` : ''}</h2>
<dl class="pv-facts"><div><dt>${loc('Family', 'Famille')}</dt><dd data-no-tr>${esc(r.family) || '—'}</dd></div><div><dt>${loc('Material', 'Matière')}</dt><dd data-no-tr>${esc(r.material) || '—'}</dd></div>
<div><dt>${loc('Purchase price (private)', 'Prix d’achat (privé)')}</dt><dd data-cost>${money(r.costMinor, r.unit)}</dd></div><div><dt>${loc('Entered price (you receive)', 'Prix saisi (ce que vous recevez)')}</dt><dd>${money(r.enteredMinor, r.unit)}</dd></div>
<div><dt>${loc('Price on the shop', 'Prix en boutique')}</dt><dd data-shop-price>${money(r.shownMinor, r.unit)}${r.todayMinor ? ` · ${loc(...TODAY[r.todayKind || 'sale'])} ${money(r.todayMinor, r.unit)}` : ''}</dd></div>${r.next ? `<div><dt>${loc('Waiting for the next update of the site', 'En attente de la prochaine mise à jour du site')}</dt><dd data-next>${money(r.next.enteredMinor, r.unit)} ${loc('entered', 'saisi')} · ${money(r.next.shownMinor, r.unit)} ${loc('on the shop', 'en boutique')}</dd></div>` : ''}${r.draftMinor ? `<div><dt>${loc('Draft, not published', 'En préparation, non publié')}</dt><dd data-draft-price>${money(r.draftMinor, r.unit)}</dd></div>` : ''}<div><dt>${loc('Product visits', 'Visites du produit')}</dt><dd data-views>${n(r.views)}</dd></div></dl>
<ul class="pv-colours" role="list">${r.colours.map(c => `<li data-colour="${esc(c.sku || c.id)}"><figure>${c.bolt ? `<img src="${esc(c.bolt)}" alt="" width="64" height="64" loading="lazy">` : `<span class="pv-none">${loc('No bolt picture yet', 'Pas encore de photo du rouleau')}</span>`}<figcaption><b data-no-tr>${esc(c.name)}</b> <small data-no-tr>${esc(c.sku)}</small>${c.out ? ` <span class="pill pill-warn">${loc('Sold out', 'Épuisé')}</span>` : ''}<br>${loc('Visits', 'Visites')} ${n(c.views)}</figcaption></figure>
<div class="pv-models">${c.models.length ? c.models.map(m => `<img src="${esc(m)}" alt="" width="48" height="64" loading="lazy">`).join('') : `<small class="muted">${loc('No model picture yet', 'Pas encore de photo portée')}</small>`}</div></li>`).join('')}</ul></section>`).join('\n')}`;
}

/** The owner's page: the drafts, the published snapshots, the counts and the prices as the server charges them, all from the
 * server (fixer round 3: the prices from GET /api/admin/pricing, the one rule of the checkout, never recomputed here). */
export async function productViewPage(): Promise<Page> {
  const [list, pub, views, pricing] = await Promise.all([
    api<{ designs: DesignRecord[]; rolls?: string[]; pending?: string[] }>('/api/admin/designs', {}, true),
    fetch('/api/designs').then(r => r.ok ? r.json() : { designs: [] }).catch(() => ({ designs: [] })) as Promise<{ designs: PublishedDesign[] }>,
    api<{ products: Views }>('/api/admin/product-views', {}, true).catch(() => ({ products: {} as Views })),
    api<{ markupPct?: number; products: (PriceNow & { id: string })[] }>('/api/admin/pricing', {}, true).catch(() => ({ markupPct: 25, products: [] as (PriceNow & { id: string })[] })),
  ]);
  // one bad row never hides every product
  let rows: ViewProduct[] = [];
  const opts = { pending: list.pending, prices: Object.fromEntries(pricing.products.map(({ id, ...x }) => [id, x])) }, mk = pricing.markupPct ?? 25;
  try { rows = productViewRows(list.designs, pub.designs, views.products, mk, list.rolls, opts); }
  catch { rows = list.designs.flatMap(d => { try { return productViewRows([d], pub.designs, views.products, mk, list.rolls, opts); } catch { return []; } }); }
  return { title: 'Product view', html: `<style>.pv-facts{display:flex;flex-wrap:wrap;gap:.4rem 1.6rem;margin:.4rem 0}.pv-facts dt{font-size:.8em;opacity:.7}.pv-colours{list-style:none;padding:0;display:grid;gap:.6rem}.pv-colours li{display:flex;gap:1rem;align-items:center;flex-wrap:wrap}.pv-colours figure{display:flex;gap:.6rem;align-items:center;margin:0;min-width:16rem}.pv-models{display:flex;gap:.3rem;flex-wrap:wrap}.pv-models img,.pv-colours img{object-fit:cover;border-radius:4px}</style>${productViewHtml(rows)}` };
}
