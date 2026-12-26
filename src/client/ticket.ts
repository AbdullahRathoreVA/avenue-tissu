// Preparation ticket: one 10 × 15 cm page per order (the same printer as the parcel label, or A4). The design and
// colour numbers are printed large so the right roll is cut; the ticket then rides on the cut fabric to packing.
// Works for the live workshop orders (server) and for the demo orders of this browser.
import type { DB, Order } from '../core/types.ts';
import { shipBy } from '../core/dispatch.ts';
import { horizontal, LIGHT } from '../core/logo.ts';
import { alang } from './admin-i18n.ts';

export type TLine = { name: string; colour: string; sw: string; design: string; colourNo: string; material: string; mat: string; unit: 'm' | 'piece'; qty: number; split: boolean; widthCm: number; direction: string; rolls: string[] };
export type TOrder = { number: string; createdAt: string; shipBy: string; method: string; who: string; city: string; postcode: string; country: string; lines: TLine[]; demo?: boolean };
type L2 = { fr: string; en: string };
export type WOrder = { number: string; created_at: string; ship_by: string; method: string; who: string; city: string; postcode: string; country: string; demo?: number;
  lines: { name: L2; colour: L2; sw: string; design: string; colourNo: string; material: string; mat: L2; unit: 'm' | 'piece'; qty: number; split: boolean; widthCm: number; direction: string; rolls: string[] }[] };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const T = {
  fr: { title: 'FICHE DE PRÉPARATION', ordered: 'Commandée', ship: 'À expédier', before: 'avant', relay: 'POINT RELAIS', home: 'DOMICILE', design: 'DESSIN', colour: 'COLORIS', cut: 'COUPER', width: 'laize', several: 'Plusieurs morceaux acceptés', one: 'Une seule pièce', roll: 'Rouleau', cutBy: 'Coupé par', packedBy: 'Emballé par', foot: 'Posez cette fiche sur le tissu coupé, puis glissez-la dans le colis.', demo: 'commande de test Stripe', print: 'Imprimer', of: 'sur', pieces: 'pièce(s)',
    dir: { 'one-way': 'Motif à sens : toutes les coupes dans le même sens', nap: 'Tissu à poil : même sens pour toute la coupe' } as Record<string, string>,
    pack: { velvet: 'Rouler sur un tube, ne jamais plier', satin: 'Rouler avec du papier de soie', silk: 'Rouler avec du papier de soie', chiffon: 'Rouler avec du papier de soie', lace: 'Plier avec du papier de soie', wool: 'Plier en trois, mettre en sachet', home: 'Plier en trois, mettre en sachet', jersey: 'Plier sans étirer', notions: 'Sachet kraft', '': 'Plier proprement' } as Record<string, string> },
  en: { title: 'PREPARATION TICKET', ordered: 'Ordered', ship: 'Ship', before: 'before', relay: 'RELAY POINT', home: 'HOME DELIVERY', design: 'DESIGN', colour: 'COLOUR', cut: 'CUT', width: 'width', several: 'Several pieces accepted', one: 'One piece only', roll: 'Roll', cutBy: 'Cut by', packedBy: 'Packed by', foot: 'Put this ticket on the cut fabric, then slip it into the parcel.', demo: 'Stripe test order', print: 'Print', of: 'of', pieces: 'piece(s)',
    dir: { 'one-way': 'One-way print: cut every piece the same way', nap: 'Napped fabric: same direction for the whole cut' } as Record<string, string>,
    pack: { velvet: 'Roll on a tube, never fold', satin: 'Roll with tissue paper', silk: 'Roll with tissue paper', chiffon: 'Roll with tissue paper', lace: 'Fold with tissue paper', wool: 'Fold in three, bag it', home: 'Fold in three, bag it', jersey: 'Fold without stretching', notions: 'Kraft bag', '': 'Fold neatly' } as Record<string, string> },
};

/** A live workshop order (from the server) as a ticket. */
export function fromLive(w: WOrder, l: 'fr' | 'en' = alang()): TOrder {
  return { number: w.number, createdAt: w.created_at, shipBy: w.ship_by, method: w.method, who: w.who, city: w.city, postcode: w.postcode, country: w.country, demo: !!w.demo,
    lines: w.lines.map(x => ({ name: x.name[l] || x.name.fr, colour: x.colour[l] || x.colour.fr, sw: x.sw, design: x.design, colourNo: x.colourNo, material: x.material, mat: x.mat[l] || x.mat.fr, unit: x.unit, qty: x.qty, split: x.split, widthCm: x.widthCm, direction: x.direction, rolls: x.rolls })) };
}
/** A demo order of this browser as a ticket (names, design and colour numbers from its catalogue). */
export async function fromOrder(db: DB, o: Order, l: 'fr' | 'en' = alang()): Promise<TOrder> {
  const d = (l === 'fr' ? await import('../i18n/fr.js' as string) : await import('../i18n/en.js' as string)).default as Record<string, string>;
  const at = o.history?.[0]?.at || `${o.date}T09:00:00Z`, to = o.shipTo;
  const [first = '', ...rest] = (to?.name || '').trim().split(/\s+/), initial = rest.join(' ').charAt(0);
  return { number: o.number, createdAt: at, shipBy: shipBy(new Date(at)).by.toISOString(), method: o.shippingMethod, who: [first, initial && `${initial.toUpperCase()}.`].filter(Boolean).join(' ') || '—', city: to?.city || '', postcode: to?.postcode || '', country: to?.country || o.country, demo: !!o.demo,
    lines: o.lines.map(x => {
      const p = db.products.find(q => q.id === x.productId), v = p?.variants.find(q => q.id === x.variantId);
      return { name: p?.name[l] || p?.name.fr || x.name, colour: d[`cn.${v?.colour}`] || v?.colour || '', sw: x.variantId, design: p?.designNo || '', colourNo: v?.colourNo || '', material: p?.material || '', mat: d[`mat.${p?.material}`] || p?.material || '', unit: x.unit, qty: x.qty, split: x.split, widthCm: p?.widthCm || 0, direction: p?.direction || 'none', rolls: x.picks.map(k => k.rollId) };
    }) };
}

function ticketHtml(o: TOrder, l: 'fr' | 'en') {
  const t = T[l], loc = l === 'fr' ? 'fr-FR' : 'en-GB';
  const when = (iso: string) => new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const day = (iso: string) => new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
  const hour = (iso: string) => new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const len = (x: TLine) => x.unit === 'm' ? `${(x.qty / 100).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : `× ${x.qty} ${t.pieces}`;
  return `<section class="t"><header><span class="logo">${horizontal(LIGHT)}</span><span>${t.title}</span></header>
<div class="no"><b>${esc(o.number || '—')}</b><span class="box" aria-hidden="true"></span></div>
<div class="meta"><div>${t.ordered} : ${esc(when(o.createdAt))}</div><div class="ship">${t.ship} : <b>${esc(day(o.shipBy))}</b> ${t.before} <b>${esc(hour(o.shipBy))}</b></div></div>
<div class="dest"><span class="m">${o.method === 'relay' ? t.relay : t.home}</span><span>${esc(o.who)} · ${esc(o.postcode)} ${esc(o.city)} · ${esc(o.country)}</span></div>
${o.lines.map((x, i) => `<article class="line"><img src="${location.origin}/img/sw/${esc(x.sw)}.svg" alt="" width="64" height="64"><div class="l">
<p class="ref">${o.lines.length > 1 ? `<small>${i + 1} ${t.of} ${o.lines.length}</small> ` : ''}${x.design ? `${t.design} <b>${esc(x.design)}</b>` : ''}${x.colourNo ? ` · ${t.colour} <b>${esc(x.colourNo)}</b>` : ''}</p>
<p class="nm">${esc(x.name)} — ${esc(x.colour)}</p>
<p class="cut">${t.cut} <b>${esc(len(x))}</b>${x.unit === 'm' && x.widthCm ? ` <small>(${t.width} ${x.widthCm} cm)</small>` : ''}</p>
<p class="hint">${x.unit === 'm' ? `☐ ${x.split ? t.several : t.one}` : ''}${x.rolls.length ? ` · ${t.roll} ${esc(x.rolls.join(', '))}` : ''}</p>
${t.dir[x.direction] ? `<p class="warn">⚠ ${t.dir[x.direction]}</p>` : ''}<p class="pack">${esc(t.pack[x.material] || t.pack[''])}</p></div></article>`).join('')}
<footer><div class="sign"><span>☐ ${t.cutBy} : ____________</span><span>☐ ${t.packedBy} : ____________</span></div><p>${t.foot}${o.demo ? ` <i>(${t.demo})</i>` : ''}</p></footer></section>`;
}

/** Open the tickets in a print window (one page each). */
export function printTickets(list: TOrder[], l: 'fr' | 'en' = alang()) {
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><title>${T[l].title} · ${esc(list.map(o => o.number).join(', ').slice(0, 80))}</title><style>
@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0;background:#ddd;font:12px/1.3 'Segoe UI',system-ui,sans-serif;color:#000}
.t{width:100mm;min-height:150mm;margin:10px auto;padding:4.5mm 5mm;background:#fff;border:1px solid #999;break-after:page;page-break-after:always;display:flex;flex-direction:column}
header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:1.5mm;font-weight:800;font-size:11px;letter-spacing:.08em}header .logo svg{width:28mm;height:auto;display:block}
.no{display:flex;justify-content:space-between;align-items:center;margin:2.5mm 0 1.5mm}.no b{font-size:24px;letter-spacing:.03em}.box{width:9mm;height:9mm;border:2px solid #000;border-radius:1.5mm}
.meta{font-size:11px}.meta .ship{font-size:12.5px;margin-top:.8mm}.dest{display:flex;flex-direction:column;margin:2mm 0;padding:1.6mm 2mm;border:2px solid #000;border-radius:1.5mm;font-size:11.5px}.dest .m{font-weight:800;font-size:13px;letter-spacing:.06em}
.line{display:flex;margin-top:2mm;padding-top:2mm;border-top:1px dashed #000;break-inside:avoid;page-break-inside:avoid}.line img{width:17mm;height:17mm;border:1px solid #000;border-radius:1mm;margin-right:2.5mm;flex:none;object-fit:cover}
.l{flex:1;min-width:0}.l p{margin:0 0 .6mm}.ref{font-size:15px;letter-spacing:.02em}.ref b{font-size:19px}.ref small{font-size:9.5px;font-weight:700;border:1px solid #000;border-radius:3px;padding:0 3px;vertical-align:3px}
.nm{font-size:11.5px}.cut{font-size:13px}.cut b{font-size:22px}.hint,.pack{font-size:10.5px}.warn{font-size:10.5px;font-weight:700}
footer{margin-top:auto;padding-top:2.5mm;border-top:2px solid #000;font-size:10px}.sign{display:flex;justify-content:space-between;font-size:11px;margin-bottom:1.2mm}footer p{margin:0}
.go{position:fixed;right:12px;bottom:12px;padding:10px 16px;border:0;border-radius:20px;background:#9C3B2A;color:#fff;font-weight:600;cursor:pointer}
@media print{body{background:#fff}.t{margin:0;border:0}.go{display:none}}
</style></head><body>${list.map(o => ticketHtml(o, l)).join('')}<button type="button" class="go">${T[l].print}</button></body></html>`;
  const w = window.open('', '_blank');
  if (!w) { location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); return; }
  w.document.open(); w.document.write(html); w.document.close();
  w.document.querySelector('.go')?.addEventListener('click', () => w.print());
  // print once the swatch pictures are in
  const imgs = [...w.document.images];
  void Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))).then(() => setTimeout(() => { try { w.focus(); w.print(); } catch { /* the button stays */ } }, 150));
}
