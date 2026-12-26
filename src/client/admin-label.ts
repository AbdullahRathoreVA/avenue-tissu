// Parcel address label, 10 x 15 cm (the usual thermal label size), printed from the order: who it goes to,
// the order number in large print, what is inside and an estimated weight from each fabric's g/m² and width.
// The carrier's own label (Colissimo, Mondial Relay…, with its barcode) replaces this once an account is connected.
import type { DB, Order } from '../core/types.ts';
import { BRAND } from '../config/brand.ts';
import { eur } from './admin-ui.ts';
import { horizontal, LIGHT } from '../core/logo.ts';
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function weightGrams(db: DB, o: Order) {
  let g = 150; // box or bag, paper, invoice
  for (const l of o.lines) { const p = db.products.find(x => x.id === l.productId); g += l.unit === 'm' && p ? (p.gsm * (p.widthCm / 100) * l.qty) / 100 : 40 * l.qty; }
  return Math.round(g / 10) * 10;
}
export function printLabel(db: DB, o: Order) {
  const w = window.open('', '_blank');
  const to = o.shipTo, kg = (weightGrams(db, o) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const items = o.lines.map(l => `${l.unit === 'm' ? `${(l.qty / 100).toLocaleString('fr-FR')} m` : `× ${l.qty}`} ${esc(l.name)}`).join('<br>');
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Étiquette ${esc(o.number)}</title><style>
@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0;font:13px/1.35 'Segoe UI',system-ui,sans-serif;color:#000;background:#ddd}
.l{width:100mm;height:150mm;margin:10px auto;padding:5mm;background:#fff;display:flex;flex-direction:column;gap:3mm;border:1px solid #999}
.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #000;padding-bottom:2mm}.top svg{width:34mm;height:auto}.top b{font-size:15px}
.from{font-size:10px;color:#333}.to{flex:1;border:2px solid #000;padding:3mm}.to h2{margin:0 0 1mm;font-size:11px;letter-spacing:.12em}.to p{margin:0;font-size:17px;font-weight:600;line-height:1.3}
.no{font:800 26px/1 'Segoe UI',sans-serif;letter-spacing:.04em;text-align:center;border:2px dashed #000;padding:3mm}.meta{display:grid;grid-template-columns:1fr 1fr;gap:2mm;font-size:11px}
.meta div{border:1px solid #000;padding:1.5mm}.inside{font-size:10px;border-top:1px solid #000;padding-top:2mm;max-height:22mm;overflow:hidden}.carrier{font-size:9px;color:#444;text-align:center}
button{position:fixed;right:12px;bottom:12px;padding:10px 16px;border:0;border-radius:20px;background:#9C3B2A;color:#fff;font-weight:600}@media print{body{background:#fff}.l{margin:0;border:0}button{display:none}}
</style></head><body><section class="l"><div class="top">${horizontal(LIGHT)}<b>${esc(o.shippingMethod === 'relay' ? 'POINT RELAIS' : 'DOMICILE')}</b></div>
<p class="from">Expéditeur : ${esc(BRAND.name)} · adresse de l’atelier à compléter · ${esc(BRAND.email)}</p>
<div class="to"><h2>DESTINATAIRE</h2>${to ? `<p>${esc(to.name)}<br>${esc(to.address)}<br>${esc(to.postcode)} ${esc(to.city)}<br>${esc(to.country)}</p><p style="font-size:13px;font-weight:400;margin-top:2mm">Tél. ${esc(to.phone)}</p>` : `<p>${esc(o.email)}<br>${esc(o.country)}</p><p style="font-size:11px;font-weight:400">(commande passée avant l’enregistrement de l’adresse)</p>`}</div>
<div class="no">${esc(o.number)}</div>
<div class="meta"><div>Date : ${esc(o.date)}</div><div>Poids estimé : ${kg} kg</div><div>Colis : 1</div><div>Paiement : ${esc(o.payMethod === 'applepay' ? 'Apple Pay' : 'carte')} (démo)</div></div>
<div class="inside">${items}</div><p class="carrier">Étiquette d’adresse Avenue Tissu. L’étiquette du transporteur (Colissimo, Mondial Relay…) et son code-barres viendront de son compte une fois connecté.</p></section><button type="button">Imprimer</button></body></html>`;
  if (!w) { location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); return; }
  w.document.open(); w.document.write(html); w.document.close();
  w.document.querySelector('button')?.addEventListener('click', () => w.print());
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* button stays */ } }, 400);
}

/** New order alert: the shop and the back office share this browser's demo database; another tab placing an order
 * fires a storage event here. A banner with a chime and a button to print the label. (Production: a push from the server.) */
export function watchOrders(open: (id: string) => void) {
  const count = () => { try { return (JSON.parse(localStorage.getItem('linore.db') || '{}').orders || []) as Order[]; } catch { return []; } };
  let seen = new Set(count().map(o => o.id));
  const check = () => {
    const fresh = count().filter(o => !seen.has(o.id));
    if (!fresh.length) return;
    seen = new Set(count().map(o => o.id));
    const o = fresh[fresh.length - 1];
    try { const a = new AudioContext(), g = a.createGain(); g.connect(a.destination); g.gain.value = .08; [880, 1320].forEach((f, i) => { const s = a.createOscillator(); s.frequency.value = f; s.connect(g); s.start(a.currentTime + i * .18); s.stop(a.currentTime + i * .18 + .16); }); } catch { /* no sound */ }
    document.querySelector('.new-order')?.remove();
    const b = document.createElement('div'); b.className = 'new-order'; b.setAttribute('role', 'alert');
    b.innerHTML = `<strong>New order ${esc(o.number)}</strong><span class="no-d">${eur(o.totalMinor)} · ${esc(o.shipTo?.city || o.country)}</span><button type="button" class="btn" data-open>View and print the label</button><button type="button" class="link" data-x>Dismiss</button>`;
    document.body.append(b);
    b.querySelector('[data-open]')!.addEventListener('click', () => { b.remove(); open(o.id); });
    b.querySelector('[data-x]')!.addEventListener('click', () => b.remove());
  };
  addEventListener('storage', e => { if (e.key === 'linore.db') check(); });
  setInterval(check, 15000);
}
