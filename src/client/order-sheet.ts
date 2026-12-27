// « Imprimer toutes les commandes » (Owner, 27 Dec 2026): one A4 page per order, all in one print dialog (CSS page
// breaks), for the team to cut and pack from. By default every paid order not shipped yet (the server's choice, POST
// /api/station/order-sheets), or the orders the workshop list shows. Each page: the order number with its Code 128 barcode
// (the same code as our label and box sticker: core/pdf.ts), the date, the buyer's name, phone and e-mail, the delivery
// with the full address or the pick-up point, each line's item number, fabric, colour and length in large type, the
// shop's own note on the order (« Note de la boutique »: the checkout has no customer note), and the « Coupé » and « Emballé » boxes. Burgundy and gold like the cutting ticket and the box sticker;
// lengths and barcodes in black. French labels (the team's language on paper). Pure HTML: orderSheetHtml is tested in node.
import { code128Modules } from '../core/pdf.ts';
import { horizontal, DARK } from '../core/logo.ts';

export type SheetLine = { sku?: string; name: string; colour: string; unit: 'm' | 'piece'; qty: number; design?: string; colourNo?: string };
export type SheetOrder = {
  id: string; number: string; createdAt: string; service: string; method: string; name: string; phone: string; email: string;
  line1: string; line2: string; postcode: string; city: string; country: string; relay: string; erased: boolean; note: string; demo: boolean; lines: SheetLine[];
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const SERVICE: Record<string, string> = { home: 'Colissimo à domicile', home_signature: 'Colissimo contre signature', relay: 'Colissimo en point de retrait' };
const day = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso));
const len = (l: SheetLine) => l.unit === 'm' ? `${(l.qty / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m` : `× ${l.qty}`;

/** The order number as a Code 128 barcode in SVG (black bars, quiet zone of 10 modules each side). */
export function barcodeSvg(data: string, height = 14): string {
  const widths = code128Modules(data), total = widths.reduce((a, b) => a + b, 0) + 20;
  let x = 10; const bars: string[] = [];
  widths.forEach((w, i) => { if (i % 2 === 0) bars.push(`<rect x="${x}" y="0" width="${w}" height="${height}"/>`); x += w; });
  return `<svg class="bc" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${height}" preserveAspectRatio="none" role="img" aria-label="${esc(data)}"><g fill="#000">${bars.join('')}</g></svg>`;
}

function page(o: SheetOrder): string {
  const relay = o.method === 'relay' || o.service === 'relay';
  const where = o.erased ? ['Adresse effacée à la demande du client']
    : relay ? [o.relay || 'Point de retrait non précisé', `${o.postcode} ${o.city}`.trim(), o.country]
    : [o.line1, o.line2, `${o.postcode} ${o.city}`.trim(), o.country];
  return `<section class="sheet">
<header class="band"><span class="logo">${horizontal(DARK)}</span><span class="kind">BON DE PRÉPARATION</span></header>
<div class="hair"></div>
<div class="top"><div><p class="lab">Commande</p><p class="no">${esc(o.number)}</p><p class="date">Passée le ${esc(day(o.createdAt))}</p>${o.demo ? '<p class="demo">Commande de test Stripe : ne pas expédier</p>' : ''}</div>
<div class="code">${barcodeSvg(o.number)}<p>${esc(o.number)}</p></div></div>
<div class="who"><div class="box"><p class="lab">Client</p><p class="big">${esc(o.erased ? '—' : o.name || '—')}</p><p>${o.erased ? '' : esc(o.phone || 'Pas de téléphone')}</p><p>${o.erased ? '' : esc(o.email || 'Pas d’e-mail')}</p></div>
<div class="box"><p class="lab">Livraison · ${esc(SERVICE[o.service] || o.service)}</p>${where.filter(Boolean).map((l, i) => `<p${i ? '' : ' class="big"'}>${esc(l)}</p>`).join('')}</div></div>
<table class="lines"><thead><tr><th>N° d’article</th><th>Tissu</th><th>Coloris</th><th class="r">Métrage</th></tr></thead><tbody>
${o.lines.map(l => `<tr><td class="sku">${esc(l.sku || '—')}${l.design || l.colourNo ? `<small>${l.design ? `Dessin ${esc(l.design)}` : ''}${l.design && l.colourNo ? ' · ' : ''}${l.colourNo ? `Col. ${esc(l.colourNo)}` : ''}</small>` : ''}</td><td class="nm">${esc(l.name)}</td><td class="nm">${esc(l.colour || '—')}</td><td class="len">${esc(len(l))}</td></tr>`).join('')}
</tbody></table>
<div class="note"><p class="lab">Note de la boutique</p><p>${esc(o.note || 'Aucune note.')}</p></div>
<footer class="ticks"><span class="tick"><span class="sq"></span>Coupé</span><span class="tick"><span class="sq"></span>Emballé</span><span class="by">Par : ____________________</span></footer>
</section>`;
}

/** The whole print document: one A4 page per order. */
export function orderSheetHtml(list: SheetOrder[]): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Commandes à préparer · ${list.length}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:#ddd;font:12pt/1.35 'Segoe UI',system-ui,sans-serif;color:#2E1716}
.sheet{width:210mm;min-height:297mm;margin:10px auto;padding:0 14mm 12mm;background:#fff;break-after:page;page-break-after:always;display:flex;flex-direction:column}
.sheet:last-of-type{break-after:auto;page-break-after:auto}
.band{display:flex;justify-content:space-between;align-items:center;margin:0 -14mm;padding:6mm 14mm;background:#692B2A;color:#D4A265}
.band .logo svg{height:11mm;width:auto;display:block}.band .kind{font-weight:800;letter-spacing:.14em;font-size:11pt}
.hair{height:1.2mm;margin:0 -14mm 6mm;background:repeating-linear-gradient(90deg,#D4A265 0 4mm,#F4E4D8 4mm 5.5mm,#D29289 5.5mm 9mm)}
.lab{margin:0 0 1mm;font-size:8pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#692B2A}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm}.top p{margin:0}
.no{font-size:26pt;font-weight:800;color:#000;letter-spacing:.02em}.date{color:#6F4E4A}.demo{margin-top:2mm!important;color:#A12A22;font-weight:700}
.code{text-align:center}.code .bc{width:64mm;height:15mm;display:block}.code p{font:10pt ui-monospace,Consolas,monospace;color:#000;letter-spacing:.1em}
.who{display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin:6mm 0}.box{border:.4mm solid #E9D3CB;border-top:1.2mm solid #692B2A;border-radius:1.5mm;padding:3mm 4mm}
.box p{margin:0 0 .6mm;overflow-wrap:anywhere}.box .big{font-size:14pt;font-weight:700}
.lines{width:100%;border-collapse:collapse}.lines th{background:#692B2A;color:#fff;text-align:left;font-size:9pt;letter-spacing:.06em;padding:2mm 3mm}.lines th.r{text-align:right}
.lines td{padding:3mm;border-bottom:.3mm solid #E9D3CB;vertical-align:top}.lines tr:nth-child(even) td{background:#FBF4F0}
.sku{font:700 13pt ui-monospace,Consolas,monospace;color:#000;white-space:nowrap}.sku small{display:block;font:9pt 'Segoe UI',system-ui,sans-serif;color:#6F4E4A}
.nm{font-size:14pt;font-weight:600}.len{font-size:22pt;font-weight:800;color:#000;text-align:right;white-space:nowrap}
.note{margin-top:6mm;padding:3mm 4mm;border-left:1.2mm solid #D4A265;background:#FBF4F0}.note p{margin:0}
.ticks{margin-top:auto;padding-top:6mm;border-top:.6mm solid #692B2A;display:flex;gap:12mm;align-items:center;font-size:15pt;font-weight:700}
.tick{display:flex;align-items:center;gap:3mm}.sq{width:9mm;height:9mm;border:.7mm solid #000;border-radius:1mm;display:inline-block}.by{margin-left:auto;font-size:11pt;font-weight:400}
.go{position:fixed;right:12px;bottom:12px;padding:10px 16px;border:0;border-radius:20px;background:#692B2A;color:#fff;font-weight:600;cursor:pointer}
@media print{body{background:#fff}.sheet{margin:0}.go{display:none}}
</style></head><body>${list.length ? list.map(page).join('') : '<p style="padding:20mm">Aucune commande à imprimer.</p>'}<button type="button" class="go">Imprimer</button></body></html>`;
}

/** Opens the pages in a print window and prints them in one dialog. */
export function printOrderSheets(list: SheetOrder[]) {
  const html = orderSheetHtml(list), w = window.open('', '_blank');
  if (!w) { location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); return; }
  w.document.open(); w.document.write(html); w.document.close();
  w.document.querySelector('.go')?.addEventListener('click', () => w.print());
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* the button stays */ } }, 150);
}
