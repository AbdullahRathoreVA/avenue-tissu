// Offers in the back office: name it as you like (Christmas, Ramadan, end of stock…), choose the dates and the
// discount, the fabrics it covers (all, some materials, or hand-picked), and the best items shown first.
// Core fabrics, sold all year, stay at full price unless you give them their own %. The running offer names
// the menu tab and gets its own page in the shop.
import type { DB, Collection, Lang } from '../core/types.ts';
import * as B from '../core/books.ts';
import { tx } from './backend.ts';
import { esc, pill, table, eur } from './admin-ui.ts';
import { pctFor, running, isOffer } from '../core/offers.ts';

const day = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'offre';
const LANGS: Lang[] = ['fr', 'en', 'es', 'de', 'it', 'ar'];
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));

export function offers(db: DB, editId = '') {
  const list = db.collections.filter(isOffer).sort((a, b) => (a.from || '').localeCompare(b.from || ''));
  const c: Partial<Collection> = list.find(x => x.id === editId) || { scope: 'materials', materials: [], excludeCore: true, nav: true, discountPct: 20, featured: [], perProduct: {}, productIds: [] };
  const mats = [...new Set(db.products.filter(p => p.status === 'published').map(p => p.material))].sort();
  const ps = db.products.filter(p => p.status === 'published').sort((a, b) => a.material.localeCompare(b.material));
  const state = (o: Collection) => running(o, day()) ? pill('running', 'ok') : o.from && o.from > day() ? pill('scheduled', 'info') : pill('ended', 'muted');
  const rows = list.map(o => {
    const n = db.products.filter(p => pctFor(o, { ...p, collections: p.collections }) > 0).length;
    return [`<strong>${esc(o.name.fr || o.id)}</strong>`, esc(`${o.from || '…'} → ${o.to || '…'}`), o.discountPct ? `−${o.discountPct} %` : 'per fabric', `${n} fabrics`, state(o), o.nav ? 'Menu' : '',
      `<a class="link" href="#/offers/${o.id}">Edit</a> <button class="link" data-del-offer="${o.id}">Remove</button>`];
  });
  const prow = ps.map(p => {
    const pct = c.perProduct?.[p.id];
    return `<tr><td>${esc(p.name.fr || p.id)}<br><small class="muted">${esc(p.material)} · ${eur(p.priceMinor)}</small></td>
<td><input type="checkbox" name="core" value="${p.id}"${p.core ? ' checked' : ''} aria-label="Core fabric"></td>
<td><input type="checkbox" name="pick" value="${p.id}"${(c.productIds || []).includes(p.id) ? ' checked' : ''} aria-label="In the offer"></td>
<td><input name="pct_${p.id}" value="${pct ?? ''}" inputmode="decimal" size="4" placeholder="—" aria-label="Own %"></td>
<td><input type="checkbox" name="feat" value="${p.id}"${(c.featured || []).includes(p.id) ? ' checked' : ''} aria-label="Best item"></td></tr>`;
  }).join('');
  return {
    title: 'Offers',
    html: `<p class="muted">Name an offer as you like (Christmas, Ramadan, end of stock…). It runs between its dates, gives its % to the fabrics it covers, names the menu tab and has its own page with your best items first. Core fabrics sold all year keep their price unless you give them their own %. Fabrics added in the last 4 weeks appear in "New in" by themselves.</p>
${table([{ h: 'Offer' }, { h: 'Dates' }, { h: 'Discount' }, { h: 'Covers' }, { h: 'State' }, { h: '' }, { h: '' }], rows, 'No offer yet.')}
<form class="panel form" data-offer-form><h2>${editId ? `Edit “${esc(c.name?.fr || editId)}”` : 'New offer'}</h2><input type="hidden" name="id" value="${esc(editId)}">
<div class="cols"><label class="f"><span>Name (French)</span><input name="name_fr" required value="${esc(c.name?.fr || '')}" placeholder="Offre de Noël"></label><label class="f"><span>Name (English, optional)</span><input name="name_en" value="${esc(c.name?.en || '')}" placeholder="Christmas offer"></label></div>
<div class="cols"><label class="f"><span>Name (Spanish, optional)</span><input name="name_es" value="${esc(c.name?.es || '')}" placeholder="Oferta de Navidad"></label><label class="f"><span>Name (German, optional)</span><input name="name_de" value="${esc(c.name?.de || '')}" placeholder="Weihnachtsangebot"></label></div>
<div class="cols"><label class="f"><span>Name (Italian, optional)</span><input name="name_it" value="${esc(c.name?.it || '')}" placeholder="Offerta di Natale"></label><label class="f"><span>Name (Arabic, optional)</span><input name="name_ar" dir="rtl" value="${esc(c.name?.ar || '')}" placeholder="عرض الميلاد"></label></div>
<p class="hint">A language left empty shows « Special offer » in that language, never the French name.</p>
<div class="cols"><label class="f"><span>From</span><input type="date" name="from" required value="${esc(c.from || day())}"></label><label class="f"><span>To</span><input type="date" name="to" required value="${esc(c.to || '')}"></label><label class="f"><span>Discount for the whole offer (%)</span><input name="pct" inputmode="decimal" value="${c.discountPct ?? ''}"></label></div>
<fieldset><legend>Which fabrics</legend><label class="check"><input type="radio" name="scope" value="all"${c.scope === 'all' ? ' checked' : ''}> <span>All fabrics</span></label> <label class="check"><input type="radio" name="scope" value="materials"${c.scope === 'materials' ? ' checked' : ''}> <span>These materials:</span></label>
${mats.map(m => `<label class="check"><input type="checkbox" name="mat" value="${m}"${(c.materials || []).includes(m) ? ' checked' : ''}> <span>${esc(m)}</span></label>`).join(' ')}
<br><label class="check"><input type="radio" name="scope" value="manual"${c.scope === 'manual' ? ' checked' : ''}> <span>Only the fabrics ticked “In offer” below</span></label></fieldset>
<label class="check"><input type="checkbox" name="excludeCore"${c.excludeCore !== false ? ' checked' : ''}> <span>Leave core fabrics (sold all year) at full price</span></label>
<label class="check"><input type="checkbox" name="nav"${c.nav !== false ? ' checked' : ''}> <span>Show the offer in the menu while it runs</span></label>
<details open><summary>Fabrics: core, in offer, own %, best items</summary><div class="tbl"><table><thead><tr><th>Fabric</th><th>Core</th><th>In offer</th><th>Own %</th><th>Best item</th></tr></thead><tbody>${prow}</tbody></table></div></details>
<p class="actions"><button class="btn">${editId ? 'Save the offer' : 'Create the offer'}</button>${editId ? ' <a class="btn ghost" href="#/offers">New offer</a>' : ''}</p></form>`,
    bind: (r: HTMLElement) => {
      r.querySelectorAll<HTMLButtonElement>('[data-del-offer]').forEach(b => b.addEventListener('click', async () => {
        await tx(d => { d.collections = d.collections.filter(x => x.id !== b.dataset.delOffer); B.audit(d, 'owner', 'offer.removed', b.dataset.delOffer!, '', 'owner'); });
        location.hash = '#/offers'; refresh();
      }));
      r.querySelector<HTMLFormElement>('[data-offer-form]')!.addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(e.target as HTMLFormElement), all = (k: string) => f.getAll(k).map(String);
        const num = (k: string) => { const v = String(f.get(k) || '').replace(',', '.').trim(); return v === '' ? undefined : Math.min(90, Math.max(0, Number(v))); };
        // each language keeps only the name it was given (10 Dec 2026: a French name copied into English showed « Offre
        // de Noël » on the English menu); an empty one shows the page's own word for an offer (core/offers.ts offerLabel)
        const fr = String(f.get('name_fr') || '').trim();
        const name = Object.fromEntries(LANGS.flatMap(l => { const n = String(f.get(`name_${l}`) || '').trim(); return n ? [[l, n]] : []; })) as Collection['name'];
        const id = String(f.get('id') || '') || slug(fr);
        const perProduct: Record<string, number> = {};
        for (const p of ps) { const v = num(`pct_${p.id}`); if (v !== undefined) perProduct[p.id] = v; }
        const coreIds = new Set(all('core'));
        await tx(d => {
          for (const p of d.products) p.core = coreIds.has(p.id);
          const old = d.collections.find(x => x.id === id);
          const next: Collection = { id, name, active: true, from: String(f.get('from')), to: String(f.get('to')),
            order: old?.order ?? d.collections.length + 1, productIds: all('pick'), nav: f.get('nav') === 'on', discountPct: num('pct'), scope: String(f.get('scope') || 'materials') as Collection['scope'],
            materials: all('mat'), excludeCore: f.get('excludeCore') === 'on', perProduct, featured: all('feat').slice(0, 12) };
          d.collections = old ? d.collections.map(x => (x.id === id ? next : x)) : [...d.collections, next];
          B.audit(d, 'owner', old ? 'offer.updated' : 'offer.created', id, `${next.discountPct ?? 'per fabric'} %`, 'owner');
        });
        location.hash = `#/offers/${id}`; refresh();
      });
    },
  };
}
