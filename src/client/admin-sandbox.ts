// The demonstration back office's browser-only pages (demo builds only). They run on this browser's sandbox copy of a
// synthetic business (client/backend.ts). The production build ships none of this file or what only it imports
// (scripts/build.ts DEMO_ONLY): the live back office shows the shop's server data only (owner, 18 Dec 2026).
import type { DB, ProductPrivate, Order } from '../core/types.ts';
import { loadDb, tx, resetSandbox } from './backend.ts';
import { isReal } from '../core/db.ts';
import { bindDemoPanel, demoPanelHtml, syncDemoRemoval } from './admin-demo.ts';
import * as B from '../core/books.ts';
import { rollsOf, totalFree, stockValue } from '../core/inventory.ts';
import { customerStats, SEGMENTS, inSegment } from '../core/insights.ts';
import { LANGS, LANG_LIST } from '../core/i18n.ts';
import { swatchSvg } from '../core/swatch.ts';
import { MARKETS } from '../config/markets.ts';
import { esc, eur, num, metres, qty, today, thisMonth, pill, table, kpi, field, select, area, checks, spark, csv, formData, exportBtns } from './admin-ui.ts';
import { analytics, financeRoutes } from './admin-finance.ts';
import { offers } from './admin-offers.ts';
import { alang } from './admin-i18n.ts';
import { FLAG_COLS, bindProducts, flagCells, loadProducts, productsTop } from './admin-products.ts';
import { EMAIL, when, contactOf, langPill, type DemoChats } from './admin-chats.ts';
import { replyLang } from './admin-chat-care.ts';
import './admin-fr-demo.ts';
import { act, can, say, seesCost, render, session, MODS, ROLE_LABEL, type Page, type Role, type Route } from './admin.ts';

export { tx, analytics, inventory };
/** This browser's demonstration data, once the server's record of its removal is applied (admin-demo.ts). */
export async function demoDb(): Promise<DB> { await syncDemoRemoval(); return loadDb(); }
export const badge = (db: DB) => isReal(db) ? 'Real records only · the demonstration data was removed' : 'DEMO DATA · synthetic business · nothing is real';
export const audit = (who: string, action: string, target: string, note: string, role: Role) => tx(d => B.audit(d, who, action, target, note, role));
/** A new order placed in this browser's demo shop rings here with its parcel label one click away. */
export function start() { void import('./admin-label.ts').then(m => m.watchOrders(id => { location.hash = `#/order/${id}`; })); }

// ---------- the AI chats of this browser's demo shop ----------
type Row = { id?: number; at: string; sid?: string; lang?: string; country?: string | null; page?: string; q: string; a?: string; products?: string | string[]; engine?: string };
function demoConvo(rows: Row[], known: boolean) {
  const first = rows[0], { email, phone } = contactOf(rows), said = rows.map(r => `Q: ${r.q} A: ${r.a || ''}`).join(' · ');
  const lead = !email && !phone ? '' : known ? `<p>${pill('already in the CRM', 'ok')} <a href="#/crm">Leads and quotes</a></p>` : `<p><button type="button" class="btn sm" data-lead="${esc(email || phone)}" data-sid="" data-country="" data-said="${esc(said.slice(0, 1500))}">Save as lead</button></p>`;
  return `<article class="panel chat"><header><strong>${esc(when(first.at))}</strong> ${langPill(replyLang(rows.map(r => r.q), first.lang || 'fr'))} ${pill(`${rows.length} message${rows.length > 1 ? 's' : ''}`, 'muted')}</header>
<ol>${rows.map(r => `<li><p class="q" data-no-tr dir="auto">${esc(r.q)}</p>${r.a ? `<p class="a" data-no-tr dir="auto">${esc(r.a)}</p>` : ''}${r.products && String(r.products).trim() ? `<p class="muted" data-no-tr>→ ${esc(Array.isArray(r.products) ? r.products.join(', ') : r.products)}</p>` : ''}</li>`).join('')}</ol>${lead}</article>`;
}
const group = (rows: Row[]) => { const m = new Map<string, Row[]>(); for (const r of rows) { const k = r.sid || `${r.id ?? ''}${r.at}`; m.set(k, [...(m.get(k) || []), r]); } return [...m.values()].map(rs => rs.sort((a, b) => a.at.localeCompare(b.at))).sort((a, b) => b[0].at.localeCompare(a[0].at)); };
/** The section « This browser (demo) » of the AI chats page, and its « save as lead » (a customer and a ticket here). */
export function demoChats(db: DB): DemoChats {
  const local = (JSON.parse(localStorage.getItem('linore.chats') || '[]') as Row[]).reverse();
  const knownEmail = (c: Row[]) => { const e = contactOf(c).email.toLowerCase(); return !!e && db.customers.some(x => x.email.toLowerCase() === e); };
  return {
    html: `<section class="panel"><h2>This browser (demo)</h2>${local.length ? group(local).map(c => demoConvo(c, knownEmail(c))).join('') : '<p>No chat in this browser yet: open the shop and ask Lina something.</p>'}</section>`,
    save: async (contact: string, said: string) => {
      await tx(d => {
        const now = new Date().toISOString(), email = EMAIL.test(contact) ? contact : '';
        let c = email ? d.customers.find(x => x.email.toLowerCase() === email.toLowerCase()) : undefined;
        if (!c) { c = { id: B.nextId(d, 'C'), name: email ? '' : contact, email, country: '', lang: 'fr', currency: 'EUR', createdAt: now.slice(0, 10), account: false, marketing: { status: 'none', at: now, source: 'ai_chat', wording: '' }, source: 'ai_chat', addresses: [] } as DB['customers'][number]; d.customers.push(c); }
        d.tickets.push({ id: B.nextId(d, 'T'), at: now, customerId: c.id, email, subject: 'Lead from the AI chat', body: said, status: 'open', channel: 'ai_chat' });
        B.audit(d, 'owner', 'lead.saved_from_chat', c.id, contact, 'owner');
      });
    },
  };
}

// ---------- overview ----------
function overview(db: DB, role: Role): Page {
  const d = today(), m = thisMonth(), weekAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const live = db.orders.filter(o => o.status !== 'cancelled');
  const sum = (os: Order[]) => os.reduce((s, o) => s + o.totalMinor - o.vatMinor, 0);
  const todayO = live.filter(o => o.date === d), weekO = live.filter(o => o.date >= weekAgo), monthO = live.filter(o => o.date.startsWith(m));
  const rep = B.monthReport(db, m), low = B.lowStock(db), bal = B.supplierBalances(db), owed = bal.reduce((s, b) => s + b.due, 0);
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
  const rev = days.map(x => sum(live.filter(o => o.date === x)));
  const pending = db.approvals.filter(a => a.status === 'pending').length, openT = db.tickets.filter(t => t.status === 'open').length;
  const quarantine = db.rolls.filter(r => r.status === 'quarantine').length, openMonths = db.periods.filter(p => p.status === 'closed').map(p => p.month);
  const lastClosed = openMonths.sort().at(-1) || 'none';
  return { title: 'Overview', html: `<section class="kpis">${kpi('Orders today', String(todayO.length), eur(sum(todayO)) + ' excl. VAT', '#/orders')}${kpi('Orders this week', String(weekO.length), eur(sum(weekO)))}${kpi('Net sales this month', eur(rep.netSales), `${num(rep.metresSold, 1)} m sold · ${rep.unitsSold} pieces`, '#/accounts')}
${seesCost(role) ? kpi('Gross profit this month', eur(rep.grossProfit), `${num(rep.grossMarginPct, 1)} % margin`, '#/accounts') : ''}${kpi('Average order (paid, incl. VAT)', eur(rep.aovMinor), `${rep.orders} orders · ${rep.newCustomers} new customers`)}${seesCost(role) ? kpi('Owed to suppliers', eur(owed), `${bal.filter(b => b.due > 0).length} suppliers outstanding`, '#/suppliers') : ''}</section>
<section class="panel"><h2>Net sales, last 30 days</h2>${spark(rev, 600, 70)}<p class="muted">Synthetic history from 1 June 2026, plus any order you place in the demo shop.</p></section>
<section class="grid2"><div class="panel"><h2>Needs attention</h2><ul class="alerts">
<li>${pill(String(low.length), low.length ? 'warn' : 'ok')} colourways under ${metres(db.settings.lowStockCm)} <a href="#/inventory">Inventory</a></li>
<li>${pill(String(pending), pending ? 'warn' : 'ok')} approvals waiting <a href="#/ai">Approvals</a></li>
<li>${pill(String(openT), openT ? 'warn' : 'ok')} open customer requests <a href="#/customers">CRM</a></li>
<li>${pill(String(quarantine), quarantine ? 'info' : 'ok')} returned pieces to inspect <a href="#/inventory">Inventory</a></li>
<li>${pill(lastClosed, 'muted')} last closed month <a href="#/settle">Month close</a></li></ul></div>
<div class="panel"><h2>Quick actions</h2><p class="actions"><a class="btn" href="#/product/new">Add a fabric</a><a class="btn" href="#/purchases/new">Record a purchase</a><a class="btn" href="#/suppliers">Pay or settle a supplier</a><a class="btn" href="#/settle">Close a month</a></p>
<p class="muted">Who does what: ${esc(ROLE_LABEL.owner)} runs the website, marketing, Meta Ads, SEO and automation. ${esc(ROLE_LABEL.operations)} runs products, purchases, stock and the monthly accounts.</p></div></section>` };
}

// ---------- products ----------
// WS1b: the real fabrics first (item numbers, star, model panel), the shop settings and "Find by item number"
// (admin-products.ts); the sample fabrics below with the same two controls. Only the owner's session saves them.
async function productList(db: DB, role: Role): Promise<Page> {
  const owner = !!session()?.owner, shop = await loadProducts(owner);
  const rows = db.products.map(p => {
    const free = p.variants.reduce((s, v) => s + totalFree(rollsOf(db.rolls, p.id, v.id)), 0);
    const marginPct = p.costMinor ? Math.round((1 - p.costMinor / (p.priceMinor / (1 + db.settings.vatBp / 10000))) * 100) : 0;
    return [p.variants[0] ? `<img src="${variantImage(p, p.variants[0])}" alt="" width="40" height="40" loading="lazy">` : '', `<a href="#/product/${p.id}">${esc(p.name.fr || p.id)}</a><br><small>${p.designNo ? `<b>Design ${esc(p.designNo)}</b> · ` : ''}${esc(p.variants.map(v => v.colourNo ? `${v.sku} (${v.colourNo})` : v.sku).join(' · '))}</small>`,
      esc(p.material), `${eur(p.priceMinor)}${p.unit === 'm' ? '/m' : ''}`, seesCost(role) ? `${eur(p.costMinor)} <small>${num(marginPct, 1)} %</small>` : '·', qty(p.unit, free),
      p.status === 'archived' ? pill('Finished', 'bad') : p.comingBack ? pill('Back soon', 'warn') : p.status === 'published' ? pill('Published', 'ok') : pill('Draft', 'muted'), LANG_LIST.map(l => p.reviewed.includes(l) ? pill(l, 'ok') : p.name[l] ? pill(l, 'warn') : pill(l, 'bad')).join(' '),
      p.status === 'archived' ? `<button type="button" class="btn ghost sm" data-avail="sale" data-id="${p.id}">Back on sale</button>`
        : `<span class="avail">${p.comingBack ? `<button type="button" class="btn ghost sm" data-avail="sale" data-id="${p.id}">Back on sale</button>` : `<button type="button" class="btn ghost sm warn" data-avail="soon" data-id="${p.id}" title="Stays on the site as back soon; cannot be ordered">Out of stock, coming back</button>`}<button type="button" class="btn ghost sm bad" data-avail="gone" data-id="${p.id}" title="Removed from the site; past orders keep it">Finished, remove</button></span>`,
      ...flagCells(p.id, p.name.fr || p.id, shop.settings, owner)];
  });
  return { title: `Products (${shop.real.length + db.products.length})`, html: `${productsTop(shop)}<p class="actions"><a class="btn" href="#/product/new">Add a fabric</a><button class="btn ghost" data-export>Export CSV</button><label class="btn ghost">Import CSV<input type="file" accept=".csv" data-import hidden></label></p>
<p class="muted">Cost and margin are private: they never leave the back office (the shop only receives fields on an allowlist). Margin = 1 − cost ÷ price excl. VAT.</p>
${table([{ h: '' }, { h: 'Fabric' }, { h: 'Material' }, { h: 'Price', r: true }, { h: 'Cost · margin', r: true }, { h: 'In stock', r: true }, { h: 'Status' }, { h: 'Languages' }, { h: 'Availability' }, ...FLAG_COLS], rows)}`,
    bind: r => {
      bindProducts(r, shop, db.products.map(p => ({ id: p.id, name: p.name.fr || p.id, skus: p.variants.map(v => v.sku) })));
      // finished: off the site for good (orders keep it); back soon: stays visible, cannot be ordered
      r.querySelectorAll<HTMLButtonElement>('[data-avail]').forEach(b => b.addEventListener('click', () => {
        const p = db.products.find(x => x.id === b.dataset.id); if (!p) return;
        const k = b.dataset.avail, name = p.name.fr || p.id;
        if (k === 'gone' && !confirm(`Remove “${name}” from the site? It can no longer be seen or ordered; past orders keep it.`)) return;
        void act(d => { const x = d.products.find(q => q.id === p.id)!;
          if (k === 'gone') { x.status = 'archived'; x.comingBack = undefined; } else if (k === 'soon') { x.comingBack = true; if (x.status === 'archived') x.status = 'published'; } else { x.comingBack = undefined; if (x.status === 'archived') x.status = 'published'; }
          B.audit(d, 'admin', k === 'gone' ? 'product.finished' : k === 'soon' ? 'product.back_soon' : 'product.back_on_sale', p.id, '', role);
          return k === 'gone' ? `“${name}” is finished: removed from the site.` : k === 'soon' ? `“${name}” shows as back soon and cannot be ordered.` : `“${name}” is on sale again.`; });
      }));
      exportBtns(r.querySelector('[data-export]'), () => ({ name: 'linore-products.csv', title: 'Products', rows: [['id', 'name_fr', 'material', 'type', 'price_eur', ...(seesCost(role) ? ['cost_eur'] : []), 'unit', 'width_cm', 'gsm', 'composition', 'status'],
        ...db.products.map(p => [p.id, p.name.fr || '', p.material, p.type, (p.priceMinor / 100).toFixed(2), ...(seesCost(role) ? [(p.costMinor / 100).toFixed(2)] : []), p.unit, p.widthCm, p.gsm, p.composition.map(c => `${c[1]}% ${c[0]}`).join(' '), p.status])] }));
      r.querySelector<HTMLInputElement>('[data-import]')!.addEventListener('change', async e => {
        const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
        const lines = (await f.text()).replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), head = lines.shift()!.split(';');
        let n = 0;
        await act(db2 => { for (const line of lines) { const c = line.split(';'), get = (k: string) => c[head.indexOf(k)]; const p = db2.products.find(x => x.id === get('id')); if (p && get('price_eur')) { p.priceMinor = Math.round(Number(get('price_eur')) * 100); n++; } } B.audit(db2, 'admin', 'products.import', 'csv', `${n} prices updated`); return `${n} prices updated from the file (only existing products, price column).`; });
      });
    } };
}
const TYPES = ['poplin', 'lawn', 'double-gauze', 'gingham', 'canvas', 'washed-linen', 'linen-viscose', 'linen', 'voile', 'viscose-challis', 'viscose-crepe', 'jersey', 'french-terry', 'crepe-de-chine', 'duchess-satin', 'viscose-satin', 'corduroy', 'stretch-velvet', 'upholstery-velvet', 'chiffon', 'denim', 'chambray', 'wool-crepe', 'wool-coating', 'broderie-anglaise', 'lace', 'blackout', 'jacquard', 'coated-cotton', 'thread', 'invisible-zip'];
const MATS = ['cotton', 'linen', 'viscose', 'jersey', 'silk', 'satin', 'velvet', 'chiffon', 'denim', 'wool', 'lace', 'home', 'notions'];
const USES = ['dress', 'top', 'trousers', 'skirt', 'evening', 'kids', 'coat', 'curtains', 'cushions', 'upholstery', 'tablecloth', 'bags', 'beginner'];
const CARE = ['w30', 'w40', 'hand', 'dryclean', 'nodry', 'iron1', 'iron2', 'iron3', 'nobleach', 'wipe', 'prewash'];
const FIBRES = ['cotton', 'linen', 'viscose', 'polyester', 'elastane', 'silk', 'wool', 'polyamide'];
/** The shop shows the fabrics of this browser's demonstration back office (to this browser alone, as sample fabrics) only
 * while the owner shows the sample fabrics: his switch as baked into the shop and as it is now (client/store.ts catalog()). */
async function samplesShown(): Promise<boolean> {
  const baked = await fetch('/data/shop-state.json').then(r => r.json()).catch(() => null) as { samplesOnShop?: boolean } | null;
  if (baked?.samplesOnShop === false) return false;
  return (await (await import('./shop-state.ts')).liveState().catch(() => null))?.samplesOnShop !== false;
}
async function productEdit(db: DB, role: Role, id: string): Promise<Page> {
  const src = db.products.find(p => p.id === id), dup = new URLSearchParams(location.hash.split('?')[1]).get('from');
  // what this form saves stays in this browser; its « Preview in the shop » only while the shop can show it, never a link
  // to « Ce tissu s'est peut-être fait couper » (staff on the live site get this form for « Add product », 5 Dec 2026)
  const shown = await samplesShown();
  const base = src || (dup ? db.products.find(p => p.id === dup) : null);
  const p: Partial<ProductPrivate> = base ? structuredClone(base) : { type: 'poplin', material: 'cotton', composition: [['cotton', 100]], widthCm: 145, gsm: 120, drape: 3, sheen: 0, opacity: 'opaque', pattern: 'solid', unit: 'm', incCm: 10, minCm: 50, uses: [], seasons: [], care: ['w30'], variants: [{ id: '', sku: '', colour: 'ecru', hex: '#EFE6D2' }], status: 'draft', name: {}, editorial: {}, reviewed: [], priceMinor: 0, costMinor: 0, supplierId: db.suppliers[0]?.id || '' };
  if (dup && !src) { p.name = { fr: `${p.name?.fr || ''} (copie)` }; p.reviewed = []; p.status = 'draft'; }
  // fibres in the chosen language (the form reads French or English names)
  const FIB: Record<string, string> = { cotton: 'coton', linen: 'lin', silk: 'soie', wool: 'laine', elastane: 'élasthanne' };
  const compStr = (p.composition || []).map(([f, n]) => `${n} ${alang() === 'fr' ? FIB[f] || f : f}`).join(', ');
  const variants = (p.variants || []).map((v, i) => `<div class="vrow">${field(`v_colour`, `Colour key #${i + 1}`, v.colour)}${field('v_no', 'Colour number (on the roll)', v.colourNo || '', 'text', 'maxlength="12"')}${field('v_hex', 'Main colour', v.hex, 'color')}${field('v_hex2', 'Motif colour', v.hex2 || v.hex, 'color')}<input type="hidden" name="v_id" value="${esc(v.id)}"></div>`).join('');
  const html = `<form class="panel form" data-product><input type="hidden" name="id" value="${esc(src?.id || '')}">
<h2>Basics</h2><div class="cols">${field('name_fr', 'Name (French, reference language)', p.name?.fr || '', 'text', 'required')}${select('type', 'Fabric type', TYPES.map(t => [t, t]), p.type)}${select('material', 'Category (material)', MATS.map(m => [m, m]), p.material)}${field('designNo', 'Design number (on the roll, private)', p.designNo || '', 'text', 'maxlength="20"')}${select('supplierId', 'Supplier (private)', db.suppliers.map(s => [s.id, s.name]), p.supplierId)}</div>
${area('ed_fr', 'Short description (French)', p.editorial?.fr || '')}
<h2>Fabric specifications</h2><div class="cols">${field('composition', 'Composition, e.g. "95 cotton, 5 elastane" (must total 100)', compStr, 'text', 'required')}${field('widthCm', 'Width (cm)', p.widthCm, 'number', 'min="0" max="400"')}${field('gsm', 'Weight (g/m²)', p.gsm, 'number', 'min="0" max="900"')}${select('drape', 'Drape (1 structured … 5 very fluid)', ['1', '2', '3', '4', '5'].map(x => [x, x]), String(p.drape))}
${select('opacity', 'Opacity', [['opaque', 'opaque'], ['semi', 'slightly see-through'], ['sheer', 'sheer']], p.opacity)}${select('sheen', 'Sheen (0 matt … 3 shiny)', ['0', '1', '2', '3'].map(x => [x, x]), String(p.sheen || 0))}${field('stretchPct', 'Stretch %', p.stretchPct || 0, 'number', 'min="0" max="100"')}${select('stretchWay', 'Stretch directions', [['0', 'none'], ['2', '2-way'], ['4', '4-way']], String(p.stretchWay || 0))}
${select('pattern', 'Pattern', ['solid', 'floral', 'stripe', 'check', 'dots', 'geometric', 'embroidered', 'lace'].map(x => [x, x]), p.pattern)}${field('scaleCm', 'Motif size (cm)', p.scaleCm || 0, 'number', 'step="0.1" min="0"')}${field('repeatCm', 'Pattern repeat (cm)', p.repeatCm || 0, 'number', 'min="0"')}${select('direction', 'Direction', [['none', 'none'], ['one-way', 'one-way'], ['nap', 'nap']], p.direction)}${field('origin', 'Country of origin (only if documented)', p.origin || '')}</div>
${checks('uses', 'Ideal for', USES.map(u => [u, u]), p.uses || [])}${checks('seasons', 'Seasons', ['spring', 'summer', 'autumn', 'winter'].map(x => [x, x]), p.seasons || [])}${checks('care', 'Care', CARE.map(c => [c, c]), p.care || [])}
<h2>Selling and price</h2><div class="cols">${field('price', 'Selling price incl. VAT (€ per metre or per piece)', ((p.priceMinor || 0) / 100).toFixed(2), 'text', 'inputmode="decimal" required')}${seesCost(role) ? field('cost', 'Purchase cost excl. VAT (€, PRIVATE)', ((p.costMinor || 0) / 100).toFixed(2), 'text', 'inputmode="decimal"') : ''}
${select('unit', 'Sold by', [['m', 'the metre'], ['piece', 'the piece (coupon, notion)']], p.unit)}${field('minCm', 'Minimum length (cm)', p.minCm, 'number', 'min="10" step="10"')}${field('incCm', 'Length steps (cm)', p.incCm, 'number', 'min="10" step="10"')}${field('pieceCm', 'Coupon length (cm, if sold as fixed pieces)', p.pieceCm || '', 'number')}</div>
<p class="muted">Price changes are logged. A crossed-out price must be the lowest price of the previous 30 days (EU price-reduction rule).</p>
<h2>Colourways</h2><div data-variants>${variants}</div><button type="button" class="btn ghost" data-addv>Add a colourway</button>
<h2>Images</h2><div class="imgs">${(p.variants || []).slice(0, 4).map(v => v.hex ? `<figure>${swatchSvg({ id: v.id || 'new', pattern: p.pattern || 'solid', type: p.type || '', hex: v.hex, hex2: v.hex2, scaleCm: p.scaleCm || 0, sheen: p.sheen || 0, opacity: p.opacity || 'opaque' }, 120)}<figcaption>${esc(v.colour)}</figcaption></figure>` : '').join('')}</div>
<label class="f"><span>Upload a real photo (kept only in this browser for the demo; production stores it on the server)</span><input type="file" accept="image/*" data-photo></label><div data-photo-prev></div>
<h2>Publication</h2>${select('status', 'Status', [['draft', 'Draft (not visible)'], ['published', 'Published'], ['archived', 'Finished: removed from the site']], p.status)}<label class="check"><input type="checkbox" name="comingBack"${p.comingBack ? ' checked' : ''}> <span>Out of stock, coming back: stays on the site, cannot be ordered</span></label><label class="check"><input type="checkbox" name="core"${p.core ? ' checked' : ''}> <span>Core fabric: sold all year, left out of offers</span></label><label class="check"><input type="checkbox" name="isNew"${p.isNew ? ' checked' : ''}> <span>Keep in “New in” (otherwise automatic for 4 weeks after it is added)</span></label>
<p class="actions"><button class="btn">Save</button>${src ? `<a class="btn ghost" href="#/product/new?from=${src.id}">Duplicate</a>${shown ? `<a class="btn ghost" target="_blank" rel="noopener" href="/fr/tissu/?id=${src.id}">Preview in the shop ↗</a>` : ''}` : ''}</p>
<p class="muted" data-where>${shown ? 'Saved in this browser only (demonstration back office): the shop shows it in this browser, as a sample fabric.' : 'Saved in this browser only (demonstration back office), and not on the shop: the sample fabrics are switched off.'}</p></form>
${src ? `<section class="panel"><h2>Translations</h2>${table([{ h: 'Language' }, { h: 'Name' }, { h: 'Status' }], LANG_LIST.map(l => [LANGS[l].name, esc(src.name[l] || '—'), src.reviewed.includes(l) ? pill('Reviewed', 'ok') : src.name[l] ? pill('Draft, to review', 'warn') : pill('Missing', 'bad')]))}<p class="muted">Facts (composition, width, weight, price) are never translated by hand: they come from one record and are inserted into each language.</p><button class="btn ghost" data-drafts>Prepare missing drafts</button></section>` : ''}`;
  return { title: src ? `Edit · ${src.name.fr}` : 'Add a fabric', html, bind: r => {
    r.querySelector('[data-addv]')!.addEventListener('click', () => r.querySelector('[data-variants]')!.insertAdjacentHTML('beforeend', `<div class="vrow">${field('v_colour', 'Colour key', '')}${field('v_no', 'Colour number (on the roll)', '', 'text', 'maxlength="12"')}${field('v_hex', 'Main colour', '#CCCCCC', 'color')}${field('v_hex2', 'Motif colour', '#888888', 'color')}<input type="hidden" name="v_id" value=""></div>`));
    r.querySelector<HTMLInputElement>('[data-photo]')!.addEventListener('change', e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) r.querySelector('[data-photo-prev]')!.innerHTML = `<img src="${URL.createObjectURL(f)}" alt="Uploaded photo preview" style="max-width:240px">`; });
    r.querySelector('[data-drafts]')?.addEventListener('click', () => act(d => { const x = d.products.find(q => q.id === src!.id)!; for (const l of LANG_LIST) if (!x.name[l]) x.name[l] = x.name.fr; d.approvals.push({ id: B.nextId(d, 'AP'), at: new Date().toISOString(), kind: 'translation', title: `Review translations of ${x.name.fr}`, risk: 'publishes text customers read', proposed: 'Mark drafts as reviewed after checking', why: 'Draft names copied from French; facts are inserted automatically.', status: 'pending', auto: false }); return 'Drafts prepared and sent to the approval queue.'; }));
    r.querySelector<HTMLFormElement>('[data-product]')!.addEventListener('submit', async e => {
      e.preventDefault();
      const f = formData(e.target as HTMLFormElement);
      const comp = f.get('composition').split(',').map(s => s.trim().match(/^(\d+(?:[.,]\d+)?)\s*%?\s*([a-zé]+)$/i)).filter(Boolean).map(m => [({ coton: 'cotton', lin: 'linen', soie: 'silk', laine: 'wool', elasthanne: 'elastane', 'élasthanne': 'elastane', viscosa: 'viscose' } as Record<string, string>)[m![2].toLowerCase()] || m![2].toLowerCase(), Number(m![1].replace(',', '.'))] as [string, number]);
      const total = comp.reduce((s, c) => s + c[1], 0);
      if (!f.get('name_fr').trim()) { say('The French name is required.', false); return render(); }
      if (Math.round(total) !== 100 || comp.some(c => !FIBRES.includes(c[0]))) { say(`Composition must total 100 % with EU fibre names (${FIBRES.join(', ')}). Got ${total} %.`, false); return render(); }
      if (f.cents('price') <= 0) { say('The selling price must be above zero.', false); return render(); }
      await act(d => {
        const isNew = !src;
        const pid = src?.id || f.get('name_fr').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + (d.products.some(x => x.id === f.get('name_fr')) ? `-${Date.now() % 1000}` : '');
        const old = d.products.find(x => x.id === pid);
        const colours = f.all('v_colour'), hexes = f.all('v_hex'), hex2s = f.all('v_hex2'), ids = f.all('v_id'), nos = f.all('v_no');
        const vs = colours.map((c, i) => ({ id: ids[i] || `${pid}-${c || i}`, sku: old?.variants[i]?.sku || `LN-NEW-${pid.slice(0, 4).toUpperCase()}-${i + 1}`, colour: c || `colour${i + 1}`, hex: hexes[i], ...(hex2s[i] && hex2s[i] !== hexes[i] ? { hex2: hex2s[i] } : {}), ...(nos[i]?.trim() ? { colourNo: nos[i].trim().slice(0, 12) } : {}) })).filter(v => v.hex);
        const next: ProductPrivate = { ...(old || { createdAt: today(), collections: [], certifications: [], isNew: true, keywords: '', name: {}, editorial: {}, reviewed: [] }) as ProductPrivate, id: pid,
          type: f.get('type'), material: f.get('material'), construction: f.get('material') === 'jersey' ? 'knit' : f.get('material') === 'notions' ? 'notion' : 'woven', composition: comp,
          widthCm: f.num('widthCm'), gsm: f.num('gsm'), drape: f.num('drape'), opacity: f.get('opacity') as 'opaque', sheen: f.num('sheen'), stretchPct: f.num('stretchPct'), stretchWay: f.num('stretchWay') as 0,
          pattern: f.get('pattern'), scaleCm: f.num('scaleCm'), repeatCm: f.num('repeatCm'), direction: f.get('direction') as 'none', origin: f.get('origin') || undefined,
          uses: f.all('uses'), seasons: f.all('seasons'), care: f.all('care'), priceMinor: f.cents('price'), costMinor: seesCost(role) ? f.cents('cost') : old?.costMinor || 0, supplierId: f.get('supplierId'),
          unit: f.get('unit') as 'm', minCm: f.num('minCm'), incCm: f.num('incCm'), ...(f.num('pieceCm') ? { pieceCm: f.num('pieceCm') } : {}), status: f.get('status') as 'draft', core: f.get('core') === 'on', isNew: f.get('isNew') === 'on', comingBack: f.get('comingBack') === 'on' || undefined, designNo: f.get('designNo').trim().slice(0, 20) || undefined, variants: vs, motif: old?.motif || pid };
        next.name = { ...(old?.name || {}), fr: f.get('name_fr').trim() };
        next.editorial = { ...(old?.editorial || {}), fr: f.get('ed_fr') };
        next.reviewed = old && old.name.fr === next.name.fr ? old.reviewed : ['fr'];
        if (old && old.priceMinor !== next.priceMinor) B.audit(d, 'admin', 'price.changed', pid, `${old.priceMinor} -> ${next.priceMinor}`, role);
        if (old) Object.assign(old, next); else d.products.push(next);
        B.audit(d, 'admin', isNew ? 'product.created' : 'product.updated', pid, next.status, role);
        location.hash = `#/product/${pid}`;
        return isNew ? 'Fabric created. Record a purchase to put it in stock.' : 'Fabric saved.';
      });
    });
  } };
}
function collections(db: DB): Page {
  const rows = db.collections.sort((a, b) => a.order - b.order).map(c => [esc(c.name.fr || c.id), esc(c.id), c.active ? pill('Active', 'ok') : pill('Off', 'muted'), esc(`${c.from || '…'} → ${c.to || '…'}`), c.nav ? 'Menu' : '',
    `<button class="link" data-up="${c.id}">↑</button> <button class="link" data-toggle="${c.id}">${c.active ? 'Turn off' : 'Turn on'}</button> <button class="link" data-del="${c.id}">Remove</button>`]);
  return { title: 'Categories and collections', html: `<p class="muted">Material and project categories come from each fabric's data. Promotional collections (Black Friday, festive season…) appear in the menu only between their dates.</p>
${table([{ h: 'Name' }, { h: 'Id' }, { h: 'State' }, { h: 'Dates' }, { h: '' }, { h: '' }], rows)}
<form class="panel form" data-coll><h2>New collection</h2><div class="cols">${field('id', 'Id (letters and dashes)', '', 'text', 'required pattern="[a-z0-9-]+"')}${field('fr', 'Name (French)')}${field('en', 'Name (English)')}${field('from', 'From', '', 'date')}${field('to', 'To', '', 'date')}</div><label class="chk"><input type="checkbox" name="nav" checked> Show in the menu</label><p><button class="btn">Add</button></p></form>`,
    bind: r => {
      r.addEventListener('click', e => { const el = e.target as HTMLElement; const { up, toggle, del } = el.dataset;
        if (up) act(d => { const c = d.collections.find(x => x.id === up)!; c.order -= 1.5; d.collections.sort((a, b) => a.order - b.order).forEach((x, i) => (x.order = i + 1)); });
        if (toggle) act(d => { const c = d.collections.find(x => x.id === toggle)!; c.active = !c.active; B.audit(d, 'admin', 'collection.toggle', c.id, String(c.active)); });
        if (del) act(d => { d.collections = d.collections.filter(x => x.id !== del); B.audit(d, 'admin', 'collection.removed', del); }); });
      r.querySelector<HTMLFormElement>('[data-coll]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement);
        act(d => { if (d.collections.some(c => c.id === f.get('id'))) throw new Error('This id already exists.'); d.collections.push({ id: f.get('id'), name: { fr: f.get('fr'), en: f.get('en') }, active: true, from: f.get('from') || undefined, to: f.get('to') || undefined, order: d.collections.length + 1, productIds: [], nav: !!f.get('nav') }); }, 'Collection added.'); });
    } };
}

// ---------- inventory ----------
function variantImage(p: ProductPrivate, v: ProductPrivate['variants'][number]) {
  return v.sku.startsWith('LN-NEW-')
    ? 'data:image/svg+xml,' + encodeURIComponent(swatchSvg({ id: v.id, pattern: p.pattern, type: p.type, hex: v.hex, hex2: v.hex2, scaleCm: p.scaleCm, sheen: p.sheen, opacity: p.opacity }, 56))
    : '/img/sw/' + encodeURIComponent(v.id) + '.svg';
}
function inventoryFabric(p: ProductPrivate, v: ProductPrivate['variants'][number] | undefined) {
  const image = v && variantImage(p, v);
  return `<div class="inventory-fabric">${image ? `<img src="${image}" width="44" height="44" alt="" loading="lazy" data-sw="${esc(`${p.id}|${v!.id}`)}">` : '<span class="thumb-missing" aria-hidden="true"></span>'}<div><a href="#/inventory/${esc(p.id)}">${esc(p.name.fr || p.id)}</a>${v ? `<br><small>${esc(v.colour)}</small>` : ''}</div></div>`;
}
/** A swatch file that is not published (a draft fabric, a catalogue-only build) is drawn here instead: every row keeps its picture. */
function swatchFallback(root: HTMLElement, db: DB) {
  root.addEventListener('error', e => {
    const img = e.target as HTMLImageElement;
    if (!(img instanceof HTMLImageElement) || !img.dataset.sw || img.src.startsWith('data:')) return;
    const [pid, vid] = img.dataset.sw.split('|'), p = db.products.find(x => x.id === pid), v = p?.variants.find(x => x.id === vid);
    if (p && v) img.src = 'data:image/svg+xml,' + encodeURIComponent(swatchSvg({ id: v.id, pattern: p.pattern, type: p.type, hex: v.hex, hex2: v.hex2, scaleCm: p.scaleCm, sheen: p.sheen, opacity: p.opacity }, 56));
  }, true);
}
async function inventory(db: DB, role: Role, arg: string, liveOwner = false): Promise<Page> {
  const low = B.lowStock(db), perPiece = (pid: string) => db.products.find(p => p.id === pid)?.unit === 'piece';
  const value = stockValue(db.rolls, r => perPiece(r.productId));
  const focus = arg ? db.products.find(p => p.id === arg) : null;
  const rows = (focus ? db.rolls.filter(r => r.productId === focus.id) : db.rolls.filter(r => r.status === 'quarantine' || (r.remainingCm > 0 && r.status !== 'returned'))).slice(0, focus ? 200 : 120).map(r => {
    const p = db.products.find(x => x.id === r.productId)!, v = p.variants.find(x => x.id === r.variantId);
    return [esc(r.id), `${inventoryFabric(p, v)}<small class="inventory-lot">Lot ${esc(r.dyeLot)}</small>`, qty(p.unit, r.initialCm), qty(p.unit, r.remainingCm), r.reservedCm ? qty(p.unit, r.reservedCm) : '', seesCost(role) ? eur(Math.round(r.costPerM)) + (p.unit === 'm' ? '/m' : '') : '·', esc(r.receivedAt),
      r.status === 'available' ? pill('available', 'ok') : r.status === 'remnant' ? pill('remnant', 'info') : r.status === 'quarantine' ? pill('to inspect', 'warn') : pill(r.status, 'muted'),
      role === 'staff' ? '' : r.status === 'quarantine' ? `<button class="link" data-ok="${r.id}">Resaleable</button> <button class="link" data-bad="${r.id}">Write off</button>` : r.remainingCm > 0 && r.status !== 'returned' ? `<button class="link" data-wo="${r.id}">Damage…</button> <button class="link" data-count="${r.id}">Count…</button>` : ''];
  });
  const shared = liveOwner && !arg ? await (await import('./admin-stock.ts')).realStock() : '';
  return { title: focus ? `Inventory · ${focus.name.fr}` : 'Inventory', html: `<section class="kpis">${kpi('Stock value at cost', seesCost(role) ? eur(value) : '·', 'matches the ledger account 37')}${kpi('Fabric in stock', metres(db.rolls.filter(r => !perPiece(r.productId) && (r.status === 'available' || r.status === 'remnant')).reduce((s, r) => s + r.remainingCm - r.reservedCm, 0)), `${db.rolls.filter(r => r.remainingCm > 0 && r.status !== 'returned').length} rolls and pieces`)}${kpi('Low colourways', String(low.length), `under ${metres(db.settings.lowStockCm)}`)}${kpi('To inspect', String(db.rolls.filter(r => r.status === 'quarantine').length), 'returned pieces')}</section>
${shared}
${focus && role !== 'staff' ? `<p class="actions"><a class="btn ghost" href="#/product/${esc(focus.id)}">Edit product</a></p>` : ''}
<section class="panel"><h2>Low stock</h2>${table([{ h: 'Fabric' }, { h: 'Colour' }, { h: 'Available', r: true }, { h: 'Longest single piece', r: true }], low.map(l => [inventoryFabric(db.products.find(p => p.id === l.productId)!, db.products.find(p => p.id === l.productId)?.variants.find(v => v.id === l.variantId)), esc(l.variantId.split('-').pop()), qty(l.unit, l.free), qty(l.unit, l.max)]), 'Nothing is low.')}</section>
<section class="panel"><h2>${focus ? 'All rolls and pieces' : 'Rolls and pieces in stock'}</h2><p class="muted">Stock is kept roll by roll, because two 1 m remnants never make one 2 m cut. Returned pieces wait in quarantine until someone inspects them.</p>
${table([{ h: 'Roll' }, { h: 'Fabric' }, { h: 'Received', r: true }, { h: 'Left', r: true }, { h: 'Reserved', r: true }, { h: 'Cost', r: true }, { h: 'Date' }, { h: 'State' }, { h: '' }], rows)}</section>`,
    bind: r => { swatchFallback(r, db); r.addEventListener('click', e => {
      const d = (e.target as HTMLElement).dataset;
      if (d.ok) act(x => { B.inspectReturn(x, d.ok!, true, today(), 'admin'); }, 'Piece back in stock as a remnant.');
      if (d.bad) act(x => { B.inspectReturn(x, d.bad!, false, today(), 'admin'); }, 'Written off at cost.');
      if (d.wo) { const cm = Number(prompt('Length damaged, in centimetres (or pieces):') || 0); if (cm > 0) act(x => { B.writeOff(x, d.wo!, cm, today(), 'damaged', 'admin'); }, 'Damage recorded and written off at cost.'); }
      if (d.count) { const cm = Number(prompt('Counted length left, in centimetres (or pieces):') ?? ''); if (cm >= 0) act(x => { const roll = x.rolls.find(y => y.id === d.count)!; const diff = roll.remainingCm - cm; if (diff > 0) B.writeOff(x, roll.id, diff, today(), 'stock count', 'admin'); else if (diff < 0) throw new Error('A count above the recorded length needs a purchase or a correction by the owner.'); }, 'Count recorded.'); }
    }); } };
}

// ---------- orders ----------
function orders(db: DB, role: Role): Page {
  const q = new URLSearchParams(location.hash.split('?')[1]);
  const st = q.get('s') || '';
  const list = db.orders.filter(o => !st || o.status === st).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 150);
  return { title: `Orders (${db.orders.length})`, html: `<p class="actions">${['', 'paid', 'preparing', 'shipped', 'delivered', 'partially_refunded', 'refunded', 'cancelled'].map(s => `<a class="chip${s === st ? ' on' : ''}" href="#/orders?s=${s}">${s || 'all'}</a>`).join('')}<button class="btn" data-tickets>Print tickets (paid and preparing)</button><button class="btn ghost" data-csv>Export CSV</button></p>
${table([{ h: 'Order' }, { h: 'Date' }, { h: 'Customer' }, { h: 'Country' }, { h: 'Lines' }, { h: 'Paid', r: true }, { h: 'Status' }, { h: 'Source' }], list.map(o => [`<a href="#/order/${o.id}">${esc(o.number)}</a> <button type="button" class="link sm" data-ticket-of="${o.id}">ticket</button>`, o.date, esc(o.email), o.country, String(o.lines.length), eur(o.totalMinor), statusPill(o.status), esc(o.attribution.channel)]))}`,
    bind: r => {
      r.querySelector('[data-tickets]')?.addEventListener('click', () => void import('./ticket.ts').then(async m => { const todo = db.orders.filter(o => o.status === 'paid' || o.status === 'preparing'); if (!todo.length) { alert('No order to prepare.'); return; } m.printTickets(await Promise.all(todo.map(o => m.fromOrder(db, o)))); }));
      r.querySelectorAll<HTMLButtonElement>('[data-ticket-of]').forEach(b => b.addEventListener('click', () => void import('./ticket.ts').then(async m => { const o = db.orders.find(x => x.id === b.dataset.ticketOf); if (o) m.printTickets([await m.fromOrder(db, o)]); })));
      exportBtns(r.querySelector('[data-csv]'), () => ({ name: 'linore-orders.csv', title: 'Orders', rows: [['number', 'date', 'email', 'country', 'subtotal', 'discount', 'shipping', 'vat', 'total', 'status', 'channel'], ...db.orders.map(o => [o.number, o.date, o.email, o.country, o.subtotalMinor / 100, o.discountMinor / 100, o.shippingMinor / 100, o.vatMinor / 100, o.totalMinor / 100, o.status, o.attribution.channel])], sum: true }));
    } };
}
const statusPill = (s: string) => pill(s.replace('_', ' '), s === 'delivered' ? 'ok' : s === 'cancelled' || s === 'refunded' ? 'muted' : s === 'paid' ? 'warn' : 'info');
function orderDetail(db: DB, role: Role, id: string): Page {
  const o = db.orders.find(x => x.id === id);
  if (!o) return { title: 'Order not found', html: '' };
  const cogs = o.lines.reduce((s, l) => s + l.cogsMinor, 0);
  return { title: `Order ${o.number}`, html: `<p>${statusPill(o.status)} ${o.demo ? pill('demo order: no payment taken', 'muted') : ''}</p><div class="grid2"><section class="panel"><h2>Lines</h2>
${table([{ h: 'Fabric' }, { h: 'Qty', r: true }, { h: 'Price', r: true }, { h: 'Total', r: true }, ...(seesCost(role) ? [{ h: 'Cost', r: true }, { h: 'Cut from' }] : [])], o.lines.map(l => [esc(l.name) + `<br><small>${esc(l.sku)}${l.split ? ' · several pieces accepted' : ''}</small>`, qty(l.unit, l.qty), eur(l.unitPriceMinor), eur(l.totalMinor), ...(seesCost(role) ? [eur(l.cogsMinor), esc(l.picks.map(p => `${p.rollId} (${qty(l.unit, p.qty)})`).join(', '))] : [])]))}
<p>Subtotal ${eur(o.subtotalMinor)} · discount ${eur(o.discountMinor)} · shipping ${eur(o.shippingMinor)} · VAT ${eur(o.vatMinor)} (${o.vatBp / 100} %, ${o.country}) · <strong>paid ${eur(o.totalMinor)}</strong>${o.refundedMinor ? ` · refunded ${eur(o.refundedMinor)}` : ''}${seesCost(role) ? ` · fabric cost ${eur(cogs)}` : ''}</p></section>
<section class="panel"><h2>Customer and delivery</h2>${o.shipTo ? `<p><strong>${esc(o.shipTo.name)}</strong><br>${esc(o.shipTo.address)}, ${esc(o.shipTo.postcode)} ${esc(o.shipTo.city)}<br>Tel. ${esc(o.shipTo.phone)} · paid by ${esc(o.payMethod === 'applepay' ? 'Apple Pay' : 'card')} (demo)</p>` : ''}<p>${esc(o.email)} · <a href="#/customer/${o.customerId}">profile</a><br>${esc(o.country)} · ${esc(o.shippingMethod)}${o.tracking ? ` · tracking ${esc(o.tracking)}` : ''}<br>Source: ${esc(o.attribution.channel)} ${esc(o.attribution.source)} ${esc(o.attribution.campaign)}</p>
<h3>History</h3><ol>${o.history.map(h => `<li>${esc(h.at.slice(0, 16).replace('T', ' '))} · ${esc(h.status)} · ${esc(h.by)}${h.note ? ` · ${esc(h.note)}` : ''}</li>`).join('')}</ol>
<p class="actions"><button class="btn" data-ticket>Preparation ticket</button><button class="btn ghost" data-invoice>Invoice (PDF)</button><button class="btn ghost" data-label>Parcel label 10×15</button>${o.status === 'paid' ? '<button class="btn" data-s="preparing">Mark as preparing</button>' : ''}${['paid', 'preparing', 'partially_refunded'].includes(o.status) ? '<button class="btn" data-s="shipped">Mark as shipped…</button>' : ''}${o.status === 'shipped' ? '<button class="btn" data-s="delivered">Mark as delivered</button>' : ''}${['paid', 'preparing'].includes(o.status) && role !== 'staff' ? '<button class="btn ghost" data-cancel>Cancel and refund</button>' : ''}${o.refundedMinor < o.totalMinor && o.status !== 'cancelled' && role !== 'staff' ? '<button class="btn ghost" data-refund>Refund…</button>' : ''}</p></section></div>`,
    bind: r => r.addEventListener('click', e => {
      const el = e.target as HTMLElement;
      if (el.closest('[data-ticket]')) { void import('./ticket.ts').then(async m => m.printTickets([await m.fromOrder(db, o)])); return; }
      if (el.closest('[data-invoice]')) { void import('./invoice.ts').then(m => m.openInvoice(o)); return; }
      if (el.closest('[data-label]')) { void import('./admin-label.ts').then(m => m.printLabel(db, o)); return; }
      if (el.dataset.s) { const s = el.dataset.s as Order['status']; const tr = s === 'shipped' ? prompt('Tracking number (optional):') || undefined : undefined; act(d => { B.setOrderStatus(d, o.id, s, 'admin', tr); }, `Order marked ${s}.`); }
      if (el.dataset.cancel !== undefined && confirm('Cancel this order, refund it in full and put the fabric back on its rolls?')) act(d => { B.cancelOrder(d, o.id, today(), 'cancelled from the back office', 'admin'); }, 'Order cancelled and refunded.');
      if (el.dataset.refund !== undefined) {
        const amt = Math.round(Number((prompt(`Amount to refund in € (max ${((o.totalMinor - o.refundedMinor) / 100).toFixed(2)}):`) || '0').replace(',', '.')) * 100);
        const back = o.lines[0].unit === 'm' ? Number(prompt('Length of fabric coming back, in cm (0 if none):') || 0) : 0;
        if (amt > 0) act(d => { B.refundOrder(d, o.id, { date: today(), amountMinor: amt, restock: back > 0 ? [{ line: 0, qty: back }] : [], reason: 'refund from the back office' }, 'admin'); }, 'Refund recorded; any returned piece waits for inspection.');
      }
    }) };
}

// ---------- customers ----------
function customers(db: DB, role: Role): Page {
  const seg = new URLSearchParams(location.hash.split('?')[1]).get('seg') || 'all', stats = customerStats(db), d = today();
  const list = db.customers.filter(c => !c.deleted && inSegment(db, c, seg, d, stats)).map(c => ({ c, s: stats.get(c.id) })).sort((a, b) => (b.s?.netMinor || 0) - (a.s?.netMinor || 0));
  const mk: Record<string, ['ok' | 'warn' | 'bad' | 'muted', string]> = { opted_in: ['ok', 'opted in'], soft_opt_in: ['info' as 'ok', 'existing customer (similar products only)'], withdrawn: ['bad', 'withdrawn'], none: ['muted', 'no permission'] };
  return { title: `Customers (${list.length})`, html: `<p class="actions">${SEGMENTS.map(s => `<a class="chip${s === seg ? ' on' : ''}" href="#/customers?seg=${s}">${s.replace('_', ' ')}</a>`).join('')}</p>
<p class="muted">Customers exist because they ordered or signed up. Anonymous visitors are never turned into named people. Lifetime value = what they actually paid, excl. VAT, minus refunds.</p>
${table([{ h: 'Customer' }, { h: 'Country' }, { h: 'Language' }, { h: 'Orders', r: true }, { h: 'Lifetime value', r: true }, { h: 'Last order' }, { h: 'E-mail marketing' }, { h: 'Came from' }], list.slice(0, 200).map(({ c, s }) => [`<a href="#/customer/${c.id}">${esc(c.name || c.email)}</a><br><small>${esc(c.email)}</small>`, c.country, c.lang, String(s?.orders || 0), eur((s?.netMinor || 0) - (s?.refundedMinor || 0)), s?.last || '', pill(mk[c.marketing.status][1], mk[c.marketing.status][0]), esc(c.source)]))}
<section class="panel"><h2>Open requests</h2>${table([{ h: 'When' }, { h: 'From' }, { h: 'Subject' }, { h: 'Channel' }, { h: '' }], db.tickets.filter(t => t.status === 'open').map(t => [t.at.slice(0, 10), esc(t.email), esc(t.subject), esc(t.channel), `<button class="link" data-close="${t.id}">Mark answered</button>`]), 'No open requests.')}</section>`,
    bind: r => r.addEventListener('click', e => { const id = (e.target as HTMLElement).dataset.close; if (id) act(d => { d.tickets.find(t => t.id === id)!.status = 'answered'; }, 'Request marked as answered.'); }) };
}
function customerDetail(db: DB, role: Role, id: string): Page {
  const c = db.customers.find(x => x.id === id);
  if (!c) return { title: 'Customer not found', html: '' };
  const s = customerStats(db).get(c.id), os = db.orders.filter(o => o.customerId === c.id);
  return { title: c.name || c.email, html: `<div class="grid2"><section class="panel"><h2>Profile</h2><p>${esc(c.email)} · ${c.country} · ${c.lang} · since ${c.createdAt}<br>Account: ${c.account ? 'yes' : 'guest orders only'} · came from ${esc(c.source)}</p>
<h3>Marketing permission (evidence)</h3><p>${esc(c.marketing.status)} · ${esc(c.marketing.at.slice(0, 10))} · source ${esc(c.marketing.source)}<br><small>${esc(c.marketing.wording)}</small></p>
<p>Orders ${s?.orders || 0} · lifetime value ${eur((s?.netMinor || 0) - (s?.refundedMinor || 0))} · ${num(s?.metres || 0, 1)} m bought · materials ${esc([...(s?.materials || [])].join(', '))}</p></section>
<section class="panel"><h2>Orders</h2>${table([{ h: 'Order' }, { h: 'Date' }, { h: 'Total', r: true }, { h: 'Status' }], os.map(o => [`<a href="#/order/${o.id}">${o.number}</a>`, o.date, eur(o.totalMinor), statusPill(o.status)]))}
<h2>Requests</h2>${table([{ h: 'When' }, { h: 'Subject' }, { h: 'Status' }], db.tickets.filter(t => t.customerId === c.id || t.email === c.email).map(t => [t.at.slice(0, 10), esc(t.subject), esc(t.status)]), 'None.')}</section></div>` };
}

// ---------- website, settings, security ----------
function website(db: DB): Page {
  return { title: 'Website', html: `<form class="panel form" data-site><h2>Announcement bar</h2>${LANG_LIST.map(l => field(`a_${l}`, LANGS[l].name, db.site.announcement[l] || '')).join('')}
${select('featured', 'Featured on the home page (first)', db.products.map(p => [p.id, p.name.fr || p.id]), db.site.featured[0])}${field('contact', 'Contact e-mail shown to customers', db.site.contactEmail, 'email')}
<p class="muted">In the demo the shop pages are pre-built, so changes here are saved and logged but appear on the public pages at the next publish. In production they apply immediately.</p><p><button class="btn">Save</button></p></form>`,
    bind: r => r.querySelector<HTMLFormElement>('[data-site]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { for (const l of LANG_LIST) d.site.announcement[l] = f.get(`a_${l}`); d.site.featured = [f.get('featured'), ...d.site.featured.filter(x => x !== f.get('featured'))]; d.site.contactEmail = f.get('contact'); B.audit(d, 'admin', 'site.updated', 'website'); }, 'Website settings saved.'); }) };
}
function settings(db: DB): Page {
  const s = db.settings, owner = !!session()?.owner;
  return { title: 'Settings', html: `<form class="panel form" data-settings><h2>Stock and costing</h2>${select('costing', 'Costing method (from now on)', [['roll', 'Actual roll cost, best-fit cutting (recommended for fabric)'], ['fifo', 'FIFO: cut the oldest roll first, at its own cost'], ['wac', 'Weighted average cost']], s.costing)}
<p class="muted">Past sales keep the cost recorded when they happened; changing the method never rewrites history. Ask your accountant before changing it mid-year.</p>
<div class="cols">${field('lowStockCm', 'Low-stock alert below (cm)', s.lowStockCm, 'number')}${field('remnantCm', 'A roll end becomes a remnant below (cm)', s.remnantCm, 'number')}${field('vatBp', 'Default VAT on purchases (basis points, 2000 = 20 %)', s.vatBp, 'number')}${field('feePct', 'Card fee (basis points)', s.feePct, 'number')}${field('feeFixedMinor', 'Card fee per payment (cents)', s.feeFixedMinor, 'number')}${field('shipCostMinor', 'Average shipping label cost (cents)', s.shipCostMinor, 'number')}</div>
<h2>Checkout policy</h2>${field('freeShippingMinor', 'France free shipping threshold (cents, 0 disables)', s.freeShippingMinor ?? 8000, 'number', 'min="0" max="1000000" step="1"')}<label class="chk"><input type="checkbox" name="accountRequired"${s.accountRequired ? ' checked' : ''}> Require an account to order</label><p class="muted">Off by default. The EDPB's Recommendations 2/2025 (consultation draft, December 2025) favour a guest option; do not switch this on without a documented legal basis.</p>
<p><button class="btn">Save settings</button></p></form>
<section class="panel"><h2>Markets</h2>${table([{ h: 'Country' }, { h: 'Delivery' }, { h: 'VAT applied' }, { h: 'Note' }], MARKETS.map(m => [esc(m.name.en), m.active ? pill('Simulated', 'info') : pill('Not yet', 'muted'), `${m.vatBp / 100} %`, esc(m.note || '')]))}<p class="muted">Every country can browse the shop; only delivery is limited. Rates and VAT treatment are assumptions until confirmed with the accountant (EU OSS, UK VAT, Swiss import VAT).</p></section>
<section class="panel"><h2>Roles</h2><p><a class="btn ghost" href="#/team">Manage staff codes and TV screens</a></p>${table([{ h: 'Area' }, { h: 'Owner' }, { h: 'Operations' }, { h: 'Staff' }], MODS.map(([id, label]) => [esc(label), ...(['owner', 'operations', 'staff'] as Role[]).map(r => (can(r, id) ? '✓' : ''))]))}</section>
${demoPanelHtml(db, owner)}`,
    bind: r => {
      r.querySelector<HTMLFormElement>('[data-settings]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { const before = d.settings.costing; Object.assign(d.settings, { costing: f.get('costing'), lowStockCm: f.num('lowStockCm'), remnantCm: f.num('remnantCm'), vatBp: f.num('vatBp'), feePct: f.num('feePct'), feeFixedMinor: f.num('feeFixedMinor'), shipCostMinor: f.num('shipCostMinor'), freeShippingMinor: f.num('freeShippingMinor'), accountRequired: !!f.get('accountRequired') }); B.audit(d, 'admin', 'settings.updated', 'settings', `costing ${before} -> ${d.settings.costing}`, 'owner'); }, 'Settings saved.'); });
      bindDemoPanel(r, owner, async () => { await resetSandbox(); say('The training data is back to its first state.'); render(); }, () => { say('The demonstration data was removed.'); render(); });
    } };
}
function security(db: DB): Page {
  const log = [...db.audit].reverse().slice(0, 200);
  return { title: 'Security and audit log', html: `<div class="grid2"><section class="panel"><h2>What protects the business</h2><ul class="alerts">
<li>${pill('built', 'ok')} Purchase costs, suppliers and margins never reach the shop: public data passes an allowlist, and an automated test scans every public file for private fields.</li>
<li>${pill('built', 'ok')} Every money movement is an immutable journal entry; corrections are reversals. Closed months refuse new entries.</li>
<li>${pill('built', 'ok')} The same supplier payment cannot be recorded twice (idempotency key and reference check).</li>
<li>${pill('built', 'ok')} Security headers (CSP, frame-ancestors none, nosniff, referrer policy), no third-party tracker without consent (the Meta Pixel only after « Publicités » is accepted, never in the back office), admin pages noindex.</li>
<li>${pill('demo', 'warn')} Sign-in and roles run in the browser for the demo. Production: server sessions (HttpOnly, SameSite), hashed passwords or passkeys, rate limiting, role checks on every API call.</li>
<li>${pill('to do', 'muted')} Production database backups (daily, 30 days) and a restore drill.</li></ul></section>
<section class="panel"><h2>Audit log (latest 200)</h2>${table([{ h: 'When' }, { h: 'Who' }, { h: 'Action' }, { h: 'Target' }, { h: 'Details' }], log.map(a => [esc(a.at.slice(0, 16).replace('T', ' ')), esc(`${a.actor} (${a.role})`), esc(a.action), esc(a.target), esc(a.details)]))}</section></div>` };
}

export const routes: Record<string, Route> = {
  '': overview, products: productList, 'product/new': (db, role) => productEdit(db, role, ''), product: productEdit, collections, inventory, orders, order: orderDetail, customers, customer: customerDetail,
  offers: (db, _r, rest) => offers(db, rest), website, settings, security, ...financeRoutes,
};
