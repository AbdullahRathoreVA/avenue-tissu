// Customer invoice (facture) for one order, in the order's language, ready to print or save as PDF from
// any browser (no PDF library). The number follows the order number, which is sequential with no gaps.
// The seller is named by the shop's name and e-mail until the business supplies its legal details: an invoice must
// never carry an invented company or VAT number (the public pages show no blank, Abdullah 10 Dec 2026).
import { makeT } from '../core/i18n.ts';
import { BRAND } from '../config/brand.ts';
import { horizontal, DARK } from '../core/logo.ts';
import type { Lang } from '../core/types.ts';

export interface InvoiceOrder {
  number: string; date: string; email: string; country: string; lang: Lang; status: string; shippingMethod?: string;
  lines: { name: string; unit: 'm' | 'piece'; qty: number; unitPriceMinor: number; totalMinor: number }[];
  subtotalMinor: number; discountMinor: number; shippingMinor: number; vatMinor: number; vatBp: number; totalMinor: number; refundedMinor?: number;
}
const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', ar: 'ar-u-nu-latn' };
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const invoiceNo = (o: { number: string }) => `F-${o.number.replace(/^[A-Z]+-/, '')}`;

export function invoiceHtml(o: InvoiceOrder, t: (k: string, v?: Record<string, string | number>) => string): string {
  const loc = LOCALE[o.lang] || 'fr-FR', rtl = o.lang === 'ar';
  const money = (m: number) => new Intl.NumberFormat(loc, { style: 'currency', currency: 'EUR' }).format(m / 100);
  const date = (d: string) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
  const qty = (l: InvoiceOrder['lines'][0]) => l.unit === 'm' ? `${new Intl.NumberFormat(loc, { minimumFractionDigits: 2 }).format(l.qty / 100)} m` : `× ${l.qty}`;
  const ht = o.totalMinor - o.vatMinor, rate = new Intl.NumberFormat(loc).format(o.vatBp / 100);
  const rows = o.lines.map((l, i) => `<tr${i % 2 ? ' class="z"' : ''}><td>${esc(l.name)}</td><td class="n">${qty(l)}</td><td class="n">${money(l.unitPriceMinor)}${l.unit === 'm' ? ' / m' : ''}</td><td class="n">${money(l.totalMinor)}</td></tr>`).join('');
  const sum = [[t('inv.sub'), money(o.subtotalMinor)], ...(o.discountMinor ? [[t('inv.disc'), `− ${money(o.discountMinor)}`]] : []), [t('inv.ship'), money(o.shippingMinor)],
    [t('inv.ht'), money(ht)], [t('inv.vat', { r: rate }), money(o.vatMinor)]].map(([k, v]) => `<tr><th>${esc(k)}</th><td class="n">${v}</td></tr>`).join('');
  return `<!doctype html><html lang="${o.lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t('inv.title'))} ${invoiceNo(o)}</title><style>
@page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;background:#EFE8DA;color:#22201C;font:14px/1.5 'Segoe UI',system-ui,-apple-system,sans-serif}
.sheet{max-width:820px;margin:24px auto;background:#FBF8F1;box-shadow:0 10px 40px -20px rgba(34,30,26,.45)}
.band{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:26px 34px;background:#22201C;color:#F3EBDD}.band svg{width:170px;height:auto}
.band h1{margin:0;font:600 30px/1 Georgia,'Times New Roman',serif;letter-spacing:.06em;text-transform:uppercase;color:#E2C77E}.band p{margin:6px 0 0;font-size:13px;color:#D8CDB6;text-align:end}
.sel{height:10px;background:repeating-linear-gradient(90deg,#3E5F86 0 18px,#C9A646 18px 22px,#F3EBDD 22px 26px)}
.body{padding:28px 34px}.parties{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-bottom:22px}.parties div{padding:14px 16px;border:1px solid #E0D6C3;background:#fff}
.parties h2{margin:0 0 6px;font:600 11px/1 sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#8A6A1C}.parties p{margin:0}.muted{color:#7C7263;font-size:12px}
table{width:100%;border-collapse:collapse}.lines th{background:#3E5F86;color:#fff;font-weight:600;text-align:start;padding:10px 12px;font-size:12px;letter-spacing:.04em}
.lines td{padding:10px 12px;border-bottom:1px solid #E7DFCF}.lines tr.z td{background:#F4EEE2}.n{text-align:end;white-space:nowrap}.lines th.n{white-space:normal}
.tot{margin-top:18px;margin-inline-start:auto;width:min(360px,100%)}.tot th{text-align:start;font-weight:400;padding:6px 12px;color:#5D554A}.tot td{padding:6px 12px}
.grand{margin-top:6px;display:flex;justify-content:space-between;align-items:center;padding:14px 16px;background:#22201C;color:#F3EBDD;font-size:17px}.grand strong{color:#E2C77E;font-size:22px}
.paid{display:inline-block;margin-top:18px;padding:6px 12px;border:2px solid #2F7A4A;color:#2F7A4A;font-weight:700;letter-spacing:.08em;text-transform:uppercase;transform:rotate(-2deg)}
.foot{padding:18px 34px 26px;border-top:1px dashed #D6CBB5;font-size:12px;color:#7C7263}.demo{color:#9C3B2A;font-weight:600}
.print{position:fixed;inset-inline-end:16px;bottom:16px;padding:12px 18px;border:0;border-radius:24px;background:#9C3B2A;color:#fff;font:600 14px sans-serif;cursor:pointer;box-shadow:0 8px 20px -8px rgba(0,0,0,.5)}
@media print{body{background:#fff}.sheet{margin:0;box-shadow:none;max-width:none}.print{display:none}.band,.lines th,.grand,.sel{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media(max-width:600px){.sheet{margin:0}.parties{grid-template-columns:1fr}.band{flex-direction:column;align-items:flex-start}.band p{text-align:start}.band,.body,.foot{padding-inline:14px}.band svg{width:130px}.band h1{font-size:22px}.lines{table-layout:fixed;font-size:12px}.lines th,.lines td{padding:8px 5px}.lines th:first-child{width:36%}.tot{width:100%}.grand strong{font-size:19px}}
</style></head><body><main class="sheet"><header class="band">${horizontal(DARK)}<div><h1>${esc(t('inv.title'))}</h1><p>${esc(t('inv.no'))} ${invoiceNo(o)}<br>${esc(t('inv.date'))} ${date(o.date)}<br>${esc(t('inv.order'))} ${esc(o.number)}</p></div></header><div class="sel"></div>
<div class="body"><div class="parties"><div><h2>${esc(t('inv.seller'))}</h2><p><strong>${esc(BRAND.name)}</strong><br>${esc(BRAND.email)}</p></div>
<div><h2>${esc(t('inv.buyer'))}</h2><p>${esc(o.email)}<br>${esc(o.country)}${o.shippingMethod ? ` · ${esc(o.shippingMethod)}` : ''}</p></div></div>
<table class="lines"><thead><tr><th>${esc(t('inv.desc'))}</th><th class="n">${esc(t('inv.qty'))}</th><th class="n">${esc(t('inv.unit'))}</th><th class="n">${esc(t('inv.total'))}</th></tr></thead><tbody>${rows}</tbody></table>
<table class="tot"><tbody>${sum}</tbody></table><div class="grand"><span>${esc(t('inv.ttc'))}</span><strong>${money(o.totalMinor)}</strong></div>
${['cancelled', 'refunded'].includes(o.status) || o.refundedMinor ? `<p class="paid" style="border-color:#9C3B2A;color:#9C3B2A">${esc(t('inv.refunded'))}${o.refundedMinor ? ` · ${money(o.refundedMinor)}` : ''}</p>` : `<p class="paid">${esc(t('inv.paid', { d: date(o.date) }))}</p>`}</div>
<footer class="foot"><p class="demo">${esc(t('inv.demo'))}</p><p>${esc(BRAND.name)} · ${esc(t('inv.thanks'))}</p></footer></main><button class="print" type="button">${esc(t('inv.print'))}</button></body></html>`;
}

/** Open the invoice in a new tab and offer to print it (browsers save as PDF from the print dialog). */
export async function openInvoice(o: InvoiceOrder) {
  const w = window.open('', '_blank'); // opened inside the click, so pop-up blockers allow it
  const fr = (await import('../i18n/fr.js' as string)).default;
  const own = o.lang === 'fr' ? fr : (await import(`../i18n/${o.lang}.js`)).default;
  const html = invoiceHtml(o, makeT(own, fr));
  if (!w) { location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); return; }
  w.document.open(); w.document.write(html); w.document.close();
  w.document.querySelector('.print')?.addEventListener('click', () => w.print());
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* the button stays */ } }, 450);
}
