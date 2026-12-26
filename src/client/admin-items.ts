// Item numbers (owner's point 5 of 3 Dec 2026): one simple list of every product and colourway with its picture, item
// number, name, colour, stock and price. Search by number, name or colour; scan a barcode with the phone's camera or a
// USB scanner; copy a number with one tap; print roll and shelf labels that carry the number as a Code 128 barcode (the
// type of the order labels). The page also explains the barcode system in plain words (the same text as the Help tab)
// and opens an example of each paper: invoice, cutting ticket, box sticker and chat transcript (owner's point 7), made
// from samples kept in this file: nothing is read from the server or saved.
// Owner: live from the server, drafts included. Staff and the browser's sample back office: the public catalogue, nothing private.
import type { DB, ProductPublic } from '../core/types.ts';
import { designAsset, photoOf, type DesignRecord } from '../core/design.ts';
import { canonicalItem, designSeq, parseItem, sameItem } from '../core/item-number.ts';
import { rollsOf, totalFree } from '../core/inventory.ts';
import { HELP } from '../core/help.ts';
import { api } from './live.ts';
import { esc, eur, metres } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import type { Page } from './admin.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
export const ITEMS_TITLE = 'Item numbers';
export const ITEMS_MODS: [string, string, string][] = [['items', ITEMS_TITLE, 'Catalogue']];
export type ItemRow = { no: string; design: string; kind: 'design' | 'colour'; name: string; colour: string; thumb: string; hex?: string; stock: string; price: string; demo: boolean; retired?: boolean; href?: string };

const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/** The rows a search shows: an item number typed any way ("AT-000003", "at 3", "3-02", a scanned code) wins; else the
 * words must all be in the number, the name or the colour. A design number shows the design and all its colours. */
/** A number typed or scanned belongs to a real fabric first: a training sample that shares it is left out. */
const realFirst = (hit: ItemRow[]) => { const real = hit.filter(r => !r.demo); return real.length ? real : hit; };
export function findItems(rows: ItemRow[], q: string): ItemRow[] {
  const s = q.trim();
  // the list shows the numbers in use; a retired number (its design archived) is found when it is typed or scanned
  if (!s) return rows.filter(r => !r.retired);
  const up = s.toUpperCase().replace(/\s+/g, '');
  const exact = rows.filter(r => r.no.toUpperCase() === up);
  if (exact.length) return realFirst(exact.some(r => r.kind === 'design') ? rows.filter(r => r.design.toUpperCase() === up) : exact);
  const typed = parseItem(s);
  if (typed) {
    const hit = rows.filter(r => typed.colour === undefined ? sameItem(r.design, s) : sameItem(r.no, s));
    if (hit.length) return realFirst(hit);
  }
  const words = fold(s).split(/\s+/).filter(Boolean);
  return rows.filter(r => { const hay = fold(`${r.no} ${r.name} ${r.colour}`); return words.every(w => hay.includes(w)); });
}

const perUnit = (minor: number | null | undefined, unit: string) => minor ? `${eur(minor)}${unit === 'm' ? '/m' : ''}` : '—';
/** The owner's real fabrics from the server, drafts and retired numbers included. */
async function liveRows(): Promise<ItemRow[]> {
  const { designs, rolls = [] } = await api<{ designs: DesignRecord[]; rolls?: string[] }>('/api/admin/designs', {}, true);
  const raw = new Set(rolls), pictured = (id?: string) => id && !raw.has(id) ? id : undefined;
  const out: ItemRow[] = [];
  for (const d of designs.filter(x => x.reference).sort((a, b) => (designSeq(a.reference) || 1e9) - (designSeq(b.reference) || 1e9))) {
    const dr = d.draft, name = dr.name || loc('Untitled draft', 'Ébauche sans titre'), retired = !!dr.archived, first = dr.colours.map(c => pictured(c.original)).find(Boolean);
    const thumb = (id?: string) => id ? `${designAsset(id, true)}?s=thumb` : '';
    out.push({ no: d.reference, design: d.reference, kind: 'design', name, colour: `${dr.colours.length} ${loc(dr.colours.length === 1 ? 'colour' : 'colours', dr.colours.length === 1 ? 'coloris' : 'coloris')}`, thumb: thumb(first), stock: '', price: perUnit(dr.priceMinor, dr.sellUnit), demo: false, retired, href: `#/design/${d.id}` });
    for (const c of dr.colours) {
      const s = c.stock, stock = s?.status === 'out' ? loc('Out of stock', 'En rupture') : s?.status === 'soon' ? loc('Back soon', 'Bientôt de retour')
        : s && s.mode === 'metres' ? metres(s.qty || 0) : s && s.mode === 'pieces' ? `${s.qty || 0} ${loc('pc', 'pce')}` : loc('Not counted', 'Non compté');
      out.push({ no: c.sku || '', design: d.reference, kind: 'colour', name, colour: c.name, thumb: thumb(pictured(c.original)), ...(c.hex ? { hex: c.hex } : {}), stock, price: perUnit(c.priceMinor || dr.priceMinor, dr.sellUnit), demo: false, retired, href: `#/design/${d.id}` });
    }
  }
  return out.filter(r => r.no);
}
/** Staff and the demo back office: the real fabrics as the shop shows them (public files only). */
async function publicRows(): Promise<ItemRow[]> {
  const cat = await fetch('/data/catalog.json').then(r => r.json()).catch(() => ({ products: [] })) as { products: ProductPublic[] };
  const out: ItemRow[] = [];
  for (const p of cat.products.filter(x => x.real && x.ref)) {
    const name = p.name.fr || p.id, ref = p.ref!;
    const pic = (v: ProductPublic['variants'][number]) => { const m = photoOf(v); return m ? (m.thumb || m).src : ''; };
    out.push({ no: ref, design: ref, kind: 'design', name, colour: `${p.variants.length} ${loc('colours', 'coloris')}`, thumb: p.variants[0] ? pic(p.variants[0]) : '', stock: '', price: perUnit(p.priceMinor, p.unit), demo: false });
    for (const v of p.variants) out.push({ no: v.sku, design: ref, kind: 'colour', name, colour: v.colourName?.fr || v.colour, thumb: pic(v), hex: v.hex, stock: v.stock === 'out' ? loc('Out of stock', 'En rupture') : v.stock === 'low' ? loc('Low', 'Bas') : loc('In stock', 'En stock'), price: perUnit(v.priceMinor || p.priceMinor, p.unit), demo: false });
  }
  return out;
}
/** The sample fabrics of the browser's sample back office (never in production), each colour with its sample number, marked Sample. */
function demoRows(db: DB): ItemRow[] {
  const out: ItemRow[] = [];
  // the sample fabrics only: the real ones are listed once, from the shop's own records, with their real numbers
  for (const p of db.products.filter(x => !(x as { real?: true }).real)) for (const v of p.variants) {
    const cm = totalFree(rollsOf(db.rolls, p.id, v.id));
    out.push({ no: v.sku, design: p.id.toUpperCase(), kind: 'colour', name: p.name.fr || p.id, colour: v.colour, thumb: '', hex: v.hex, stock: p.unit === 'm' ? metres(cm) : `${cm} ${loc('pc', 'pce')}`, price: perUnit(p.priceMinor, p.unit), demo: true, href: `#/product/${p.id}` });
  }
  return out;
}

const rowHtml = (r: ItemRow, i: number) => `<tr data-row="${i}" class="it-${r.kind}${r.retired ? ' it-retired' : ''}"${r.retired ? ' hidden' : ''}>
<td class="it-pick"><label class="it-tick"><input type="checkbox" data-pick="${i}" aria-label="${esc(loc('Choose', 'Choisir'))} ${esc(r.no)}"></label></td>
<td class="it-pic">${r.thumb ? `<img src="${esc(r.thumb)}" alt="" width="56" height="56" loading="lazy">` : `<span class="it-chip" style="background:${esc(/^#[0-9a-f]{6}$/i.test(r.hex || '') ? r.hex : '#EEDDCC')}" aria-hidden="true"></span>`}</td>
<td data-label="${esc(loc('Item number', 'Numéro d’article'))}"><span class="it-no" data-no-tr><b>${esc(r.no)}</b></span> <button type="button" class="btn ghost sm" data-copy="${esc(r.no)}" aria-label="${esc(loc('Copy', 'Copier'))} ${esc(r.no)}">${loc('Copy', 'Copier')}</button></td>
<td data-label="${esc(loc('Name', 'Nom'))}">${r.href ? `<a href="${esc(r.href)}" data-no-tr>${esc(r.name)}</a>` : `<span data-no-tr>${esc(r.name)}</span>`}${r.demo ? ` <span class="pill pill-muted">${loc('Sample', 'Exemple')}</span>` : ''}${r.retired ? ` <span class="pill pill-muted">${loc('Retired number', 'Numéro retiré')}</span>` : ''}</td>
<td data-label="${esc(loc('Colour', 'Coloris'))}"><span data-no-tr>${esc(r.colour)}</span></td>
<td data-label="${esc(loc('In stock', 'En stock'))}"><span data-no-tr>${esc(r.stock || '—')}</span></td>
<td data-label="${esc(loc('Price', 'Prix'))}" class="r"><span data-no-tr>${esc(r.price)}</span></td></tr>`;

const barcodeGuide = () => { const t = HELP.find(x => x.id === 'barcodes'); return t ? `<details class="it-guide"><summary><b>${esc(t.title)}</b><span>${esc(t.summary)}</span></summary>${(t.body || []).map(p => `<p>${esc(p)}</p>`).join('')}${t.steps?.length ? `<ol>${t.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${(t.notes || []).map(n => `<p class="note">${esc(n)}</p>`).join('')}</details>` : ''; };

/** Open a PDF (a string of single-byte characters) in a new tab. */
function openPdf(pdf: string) {
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const w = window.open(url, '_blank');
  if (!w) location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}
/** An example of each paper, filled with made-up details and marked EXEMPLE: nothing is saved, no number is taken. */
export async function examplePaper(kind: 'invoice' | 'ticket' | 'box'): Promise<string> {
  const now = new Date().toISOString(), day = now.slice(0, 10), number = 'EXEMPLE-0001';
  // made up for the example: the design and colour numbers are what a roll label carries
  const lines = [{ name: 'Peach « Ondes »', colour: 'Bleu', sku: 'AT-000001-01', qty: 250, design: '33062', colourNo: '04' }, { name: 'Peach « Roses »', colour: 'Rose poudré', sku: 'AT-000006-02', qty: 180, design: '33071', colourNo: '02' }];
  if (kind === 'invoice') {
    const { buildInvoice, invoicePdf } = await import('../core/invoice-doc.ts');
    const doc = buildInvoice({ orderNumber: number, service: 'home', shippingMinor: 690, example: true,
      lines: lines.map(l => ({ name: l.name, detail: `${l.colour} · ${l.sku}`, unit: 'm' as const, qty: l.qty, unitPriceMinor: 300, totalMinor: Math.round(l.qty * 3) })),
      buyer: { name: 'Camille Martin', line1: '12 rue du Fil', postcode: '69003', city: 'Lyon', countryName: 'France' } }, number, day, { payment: 'card', lang: alang() });
    return invoicePdf(doc, alang());
  }
  const [{ renderDocs }, { makeT }, d, { BRAND }] = await Promise.all([import('../core/documents.ts'), import('../core/i18n.ts'), import('../i18n/fr.js' as string), import('../config/brand.ts')]);
  const dict = (d as { default: Record<string, string> }).default, brand = BRAND.name;
  const docs = kind === 'ticket'
    ? [{ kind: 'ticket' as const, data: { brand, number, createdAt: now, shipBy: now, service: 'home', who: 'Camille M.', postcode: '69003', city: 'Lyon', country: 'FR', demo: false, example: true,
        lines: lines.map(l => ({ name: l.name, colour: l.colour, sku: l.sku, design: l.design, colourNo: l.colourNo, material: 'Peach', unit: 'm' as const, qty: l.qty, widthCm: 110 })) } }]
    : [{ kind: 'box' as const, data: { brand, tagline: BRAND.tagline.fr, number, createdAt: now, service: 'home', grams: 420, demo: false, example: true, items: lines.map(l => ({ sku: l.sku, name: l.name, colour: l.colour, unit: 'm' as const, qty: l.qty })) } }];
  return renderDocs(docs, { t: makeT(dict, dict), boxFormat: '10x15', start: 1, title: `${brand} · ${loc('example', 'exemple')}` });
}
/** The example chat transcript: a made-up conversation kept here (no visitor, nothing read from the server). */
export const EXAMPLE_CHAT: { who: 'v' | 'a' | 's'; at: string; text: string }[] = [
  { who: 'v', at: '10:02', text: 'Bonjour, je voudrais 3 mètres du coloris bleu. Vous coupez à la longueur demandée ?' },
  { who: 'a', at: '10:02', text: 'Bonjour ! Oui : le tissu est vendu au mètre, en mètres entiers de 1 à 30 m, et coupé à la longueur commandée.' },
  { who: 'v', at: '10:04', text: 'Merci. Pouvez-vous me répondre sur WhatsApp ?' },
  { who: 's', at: '10:31', text: 'Bonjour, ici l’équipe Avenue Tissu. Nous vous écrivons sur WhatsApp dans la journée.' },
];
const exampleChatHtml = () => `<div class="it-example-chat" data-example-chat-box hidden><h3>${loc('Example chat transcript', 'Exemple de conversation')} <span class="pill pill-muted">EXEMPLE</span></h3>
<p class="muted small">${loc('A made-up conversation kept in the code: no real visitor, nothing read from the server.', 'Une conversation inventée, gardée dans le code : aucune vraie visiteuse, rien n’est lu sur le serveur.')}</p>
<ol class="thread" aria-label="${esc(loc('Example chat transcript', 'Exemple de conversation'))}">${EXAMPLE_CHAT.map(m => `<li class="msg ${m.who}"><p class="who"><b>${m.who === 'v' ? loc('Visitor', 'Visiteuse') : m.who === 'a' ? 'Lina (IA)' : loc('The team', 'L’équipe')}</b> <time data-no-tr>${esc(m.at)}</time></p><p class="said" data-no-tr dir="auto">${esc(m.text)}</p></li>`).join('')}</ol></div>`;
export const examplePapersHtml = () => `<section class="panel it-papers" aria-labelledby="it-papers-h"><h2 id="it-papers-h">${loc('See an example of each paper', 'Voir un exemple de chaque document')}</h2>
<p class="muted">${loc('Each button opens a paper filled with made-up details and marked EXEMPLE. Nothing is saved and no real number is used.', 'Chaque bouton ouvre un document rempli de détails inventés et marqué EXEMPLE. Rien n’est enregistré et aucun vrai numéro n’est utilisé.')}</p>
<p class="actions"><button type="button" class="btn ghost" data-example-paper="invoice">${loc('Example invoice', 'Exemple de facture')}</button><button type="button" class="btn ghost" data-example-paper="ticket">${loc('Example cutting ticket', 'Exemple de fiche de coupe')}</button><button type="button" class="btn ghost" data-example-paper="box">${loc('Example box sticker', 'Exemple d’étiquette colis')}</button><button type="button" class="btn ghost" data-example-chat aria-expanded="false">${loc('Example chat transcript', 'Exemple de conversation')}</button></p>
<p class="flash" data-paper-msg role="status" aria-live="polite"></p>${exampleChatHtml()}</section>`;
export function bindExamplePapers(root: HTMLElement) {
  root.addEventListener('click', async e => {
    const chat = (e.target as Element).closest<HTMLButtonElement>('[data-example-chat]');
    if (chat) {
      const box = root.querySelector<HTMLElement>('[data-example-chat-box]');
      if (box) { box.hidden = !box.hidden; chat.setAttribute('aria-expanded', String(!box.hidden)); }
      return;
    }
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-example-paper]');
    if (!b) return;
    const msg = root.querySelector<HTMLElement>('[data-paper-msg]');
    b.disabled = true;
    try { openPdf(await examplePaper(b.dataset.examplePaper as 'invoice' | 'ticket' | 'box')); if (msg) { msg.className = 'flash ok'; msg.textContent = loc('The example opened in a new tab.', 'L’exemple s’est ouvert dans un nouvel onglet.'); } }
    catch (err) { if (msg) { msg.className = 'flash bad'; msg.textContent = `${loc('The example could not be made', 'L’exemple n’a pas pu être créé')}: ${(err as Error).message}`; } }
    finally { b.disabled = false; }
  });
}

export async function itemsPage(db: DB, owner: boolean, realCatalogue: boolean): Promise<Page> {
  let real: ItemRow[] = [], note = '';
  try { real = owner ? await liveRows() : await publicRows(); }
  catch (e) { note = `${loc('The item numbers could not be read', 'Les numéros d’article n’ont pas pu être lus')}: ${(e as Error).message}`; real = await publicRows().catch(() => []); }
  const rows = [...real, ...(realCatalogue ? [] : demoRows(db))];
  const inUse = real.filter(r => !r.retired), designs = inUse.filter(r => r.kind === 'design').length, colours = inUse.filter(r => r.kind === 'colour').length;
  return { title: ITEMS_TITLE, html: `${note ? `<p class="flash bad" role="alert">${esc(note)}</p>` : ''}
<section class="panel it-find" aria-labelledby="it-find-h"><h2 id="it-find-h">${loc('Find a product or a colour', 'Trouver un produit ou un coloris')}</h2>
<form data-it-find class="find-form" role="search"><label class="f"><span>${loc('Item number, name or colour', 'Numéro d’article, nom ou coloris')}</span><input name="q" type="search" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" placeholder="AT-000123, AT-000123-02, 123…"></label><button type="button" class="btn" data-cam>${loc('Scan with the camera', 'Scanner avec l’appareil photo')}</button><button type="button" class="btn ghost" data-stop hidden>${loc('Stop the camera', 'Arrêter l’appareil photo')}</button><button type="button" class="btn ghost" data-torch hidden aria-pressed="false">${loc('Torch', 'Lampe')}</button></form>
<p class="hint">${loc('A USB or Bluetooth barcode scanner types here by itself: click in the box, then scan the label.', 'Un lecteur de codes-barres USB ou Bluetooth écrit ici tout seul : cliquez dans la case, puis scannez l’étiquette.')}</p>
<div class="ho-view it-view" data-view hidden><video data-video playsinline muted autoplay></video><span class="ho-aim" aria-hidden="true"></span></div><p class="muted small" data-cam-note></p>
<div class="it-hit" data-hit aria-live="polite"></div></section>
<section class="panel" aria-labelledby="it-list-h"><div class="it-head"><h2 id="it-list-h">${loc('Every item number', 'Tous les numéros d’article')}</h2><p class="muted" data-count>${designs} ${loc('products', 'produits')} · ${colours} ${loc('colours', 'coloris')}</p></div>
<p class="muted">${loc('A number is given by the shop when a product or a colour is created. It never changes and is never given again, even after the product is retired.', 'Un numéro est donné par la boutique à la création d’un produit ou d’un coloris. Il ne change jamais et n’est jamais redonné, même après le retrait du produit.')}</p>
<div class="it-print"><label class="it-tick it-all"><input type="checkbox" data-pick-all> <span>${loc('Tick everything shown', 'Tout cocher dans la liste')}</span></label>
<label class="f inline"><span>${loc('Labels', 'Étiquettes')}</span> <select data-format><option value="roll">${loc('Roll label, 100 × 50 mm (label printer)', 'Étiquette rouleau, 100 × 50 mm (imprimante à étiquettes)')}</option><option value="a4-24">${loc('Shelf labels, A4 sheet of 24 (70 × 37 mm)', 'Étiquettes d’étagère, planche A4 de 24 (70 × 37 mm)')}</option></select></label>
<button type="button" class="btn" data-print disabled>${loc('Print the labels', 'Imprimer les étiquettes')}</button><span class="muted" data-picked role="status"></span></div>
<div class="tbl it-tbl"><table><thead><tr><th></th><th></th><th>${loc('Item number', 'Numéro d’article')}</th><th>${loc('Name', 'Nom')}</th><th>${loc('Colour', 'Coloris')}</th><th>${loc('In stock', 'En stock')}</th><th class="r">${loc('Price', 'Prix')}</th></tr></thead><tbody data-rows>${rows.map(rowHtml).join('')}</tbody></table></div>
<p class="muted" data-none hidden>${loc('No product or colour matches. Check the number, or type part of the name.', 'Aucun produit ni coloris ne correspond. Vérifiez le numéro, ou tapez une partie du nom.')}</p></section>
<section class="panel" aria-labelledby="it-guide-h"><h2 id="it-guide-h">${loc('How the barcodes work', 'Comment fonctionnent les codes-barres')}</h2>${barcodeGuide()}<p><a href="#/help">${loc('Open the Help guide', 'Ouvrir le guide d’aide')}</a></p></section>
${examplePapersHtml()}`,
    bind: root => {
      const form = root.querySelector<HTMLFormElement>('[data-it-find]')!, input = form.elements.namedItem('q') as HTMLInputElement, hit = root.querySelector<HTMLElement>('[data-hit]')!;
      const body = root.querySelector<HTMLElement>('[data-rows]')!, none = root.querySelector<HTMLElement>('[data-none]')!, picked = root.querySelector<HTMLElement>('[data-picked]')!;
      const print = root.querySelector<HTMLButtonElement>('[data-print]')!, all = root.querySelector<HTMLInputElement>('[data-pick-all]')!, count = root.querySelector<HTMLElement>('[data-count]')!;
      const trs = [...body.querySelectorAll<HTMLTableRowElement>('tr[data-row]')];
      const chosen = () => trs.filter(tr => tr.querySelector<HTMLInputElement>('[data-pick]')!.checked).map(tr => rows[Number(tr.dataset.row)]);
      const sync = () => { const n = chosen().length; print.disabled = !n; picked.textContent = n ? `${n} ${loc(n === 1 ? 'label' : 'labels', n === 1 ? 'étiquette' : 'étiquettes')}` : ''; };
      const card = (r: ItemRow) => `<div class="it-card"><div class="it-card-pic">${r.thumb ? `<img src="${esc(r.thumb)}" alt="" width="96" height="96">` : ''}</div><div><p class="it-card-no" data-no-tr>${esc(r.no)}</p><p data-no-tr><b>${esc(r.name)}</b>${r.kind === 'colour' ? ` · ${esc(r.colour)}` : ''}</p><p class="muted" data-no-tr>${[r.stock, r.price].filter(x => x && x !== '—').map(esc).join(' · ')}</p><p class="actions"><button type="button" class="btn ghost sm" data-copy="${esc(r.no)}">${loc('Copy the number', 'Copier le numéro')}</button>${r.href ? `<a class="btn ghost sm" href="${esc(r.href)}">${loc('Open the product', 'Ouvrir le produit')}</a>` : ''}</p></div></div>`;
      const show = (q: string, scanned = false) => {
        const hits = new Set(findItems(rows, q));
        for (const tr of trs) tr.hidden = !hits.has(rows[Number(tr.dataset.row)]);
        none.hidden = hits.size > 0;
        const typed = !!canonicalItem(q) || [...hits].some(r => r.no.toUpperCase() === q.trim().toUpperCase()), cs = [...hits].filter(r => r.kind === 'colour'), one = hits.size === 1 ? [...hits][0] : cs.length === 1 && typed ? cs[0] : [...hits].find(r => r.kind === 'design' && typed);
        hit.innerHTML = q.trim() && one && typed ? card(one) : scanned && !hits.size ? `<p class="flash bad" role="alert">${loc('This barcode is not an item number of the shop', 'Ce code-barres n’est pas un numéro d’article de la boutique')}: <span data-no-tr>${esc(q)}</span></p>` : '';
        count.textContent = q.trim() ? `${hits.size} ${loc('shown', 'affichés')}` : `${designs} ${loc('products', 'produits')} · ${colours} ${loc('colours', 'coloris')}`;
        all.checked = false;
      };
      input.addEventListener('input', () => show(input.value));
      form.addEventListener('submit', e => { e.preventDefault(); show(input.value, true); input.select(); });
      root.addEventListener('click', async e => {
        const el = e.target as Element, copy = el.closest<HTMLButtonElement>('[data-copy]');
        if (copy) { try { await navigator.clipboard.writeText(copy.dataset.copy || ''); const old = copy.textContent; copy.textContent = loc('Copied', 'Copié'); setTimeout(() => { copy.textContent = old; }, 1600); } catch { /* the number stays selectable */ } return; }
        if (el.closest('[data-cam]')) { const { camera } = await import('./admin-delivery.ts'); let last = ''; void camera(root, code => { if (code === last) return; last = code; try { navigator.vibrate?.(60); } catch { /* no vibration */ } input.value = code; show(code, true); }); }
      });
      body.addEventListener('change', sync);
      all.addEventListener('change', () => { for (const tr of trs) if (!tr.hidden) tr.querySelector<HTMLInputElement>('[data-pick]')!.checked = all.checked; sync(); });
      print.addEventListener('click', async () => {
        const list = chosen().map(r => ({ number: r.no, name: r.name, ...(r.kind === 'colour' ? { colour: r.colour } : {}), ...(r.demo ? { demo: true } : {}) }));
        if (!list.length) return;
        print.disabled = true;
        try {
          const [{ itemLabelsPdf }, { printBlob }] = await Promise.all([import('../core/documents.ts'), import('./admin-delivery.ts')]);
          const pdf = itemLabelsPdf(list, root.querySelector<HTMLSelectElement>('[data-format]')!.value), bytes = new Uint8Array(pdf.length);
          for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
          printBlob(new Blob([bytes], { type: 'application/pdf' }));
        } finally { sync(); }
      });
      bindExamplePapers(root);
      const q = new URLSearchParams(location.hash.split('?')[1] || '').get('q');
      if (q) { input.value = q; show(q); }
    } };
}
