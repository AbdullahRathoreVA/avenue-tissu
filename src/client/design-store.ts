import type { FashionKind, PublishedDesign } from '../core/design.ts';
import { designAsset } from '../core/design.ts';
import { seg } from '../config/routes.ts';
import { esc, intl, lang } from './store.ts';

const captions = {
  original: ['The fabric', 'Le tissu', 'La tela', 'Der Stoff', 'Il tessuto', 'القماش'],
  fabric: ['Studio fabric visualization', 'Aperçu du tissu en studio', 'Vista de la tela en estudio', 'Stoffvisualisierung im Studio', 'Anteprima del tessuto in studio', 'تصور للقماش في الاستوديو'],
  detail: ['Drape and detail', 'Tombé et détail', 'Caída y detalle', 'Fall und Detail', 'Caduta e dettaglio', 'انسياب وتفاصيل'],
  model: ['Fashion inspiration', 'Inspiration mode', 'Inspiración de moda', 'Modeinspiration', 'Ispirazione moda', 'إلهام للأزياء'],
  alternative: ['Another garment idea', 'Autre idée de vêtement', 'Otra idea de prenda', 'Weitere Kleidungsidee', 'Un’altra idea di abbigliamento', 'فكرة لقطعة أخرى'],
  hybrid: ['Fabric and fashion inspiration', 'Tissu et inspiration mode', 'Tela e inspiración de moda', 'Stoff und Modeinspiration', 'Tessuto e ispirazione moda', 'القماش وإلهام للأزياء'],
};
const L = (...texts: string[]) => texts[({ en: 0, fr: 1, es: 2, de: 3, it: 4, ar: 5 } as const)[lang()]] || texts[0];
const label = (kind: keyof typeof captions) => L(...captions[kind]);
let live: Promise<PublishedDesign[]> | undefined;
const designs = () => live ||= fetch('/api/designs').then(async r => r.ok ? (await r.json()).designs as PublishedDesign[] : []).catch(() => []);
const url = (id: string) => '/' + lang() + '/' + seg('fabric', lang()) + '/?design=' + encodeURIComponent(id);
const money = (v: number) => new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(v / 100);
const soldAs = (v: PublishedDesign['sellUnit']) => v === 'm' ? L('per metre', 'au mètre', 'por metro', 'pro Meter', 'al metro', 'للمتر') : L('per piece', 'la pièce', 'por pieza', 'pro Stück', 'al pezzo', 'للقطعة');

export async function showPublishedDesigns(list: HTMLElement, replace = false) {
  const records = await designs();
  const root = list.closest('section');
  if (!root || !records.length) return;
  const el = document.createElement('section');
  el.className = 'design-release';
  el.innerHTML = `<h2>${L('Photographed fabric designs', 'Tissus en photos', 'Telas fotografiadas', 'Fotografierte Stoffe', 'Tessuti fotografati', 'أقمشة مصوّرة')}</h2><div class="design-release-grid">${records.map(d => `<a href="${url(d.id)}"><img src="${designAsset(d.colours[0].original)}" alt="" width="320" height="180" loading="lazy"><b>${esc(d.name)}</b><span>${d.priceMinor === null ? L('Explore the prints', 'Voir les motifs', 'Ver los estampados', 'Muster entdecken', 'Esplora le fantasie', 'استكشف النقوش') : esc(money(d.priceMinor)) + ' · ' + soldAs(d.sellUnit)}</span></a>`).join('')}</div>`;
  if (replace) list.replaceChildren(el); else root.after(el);
}

export async function renderDesign(main: HTMLElement, id: string, preview: boolean) {
  let d: PublishedDesign | undefined;
  if (preview) {
    const res = await fetch('/api/admin/designs/' + encodeURIComponent(id) + '/preview', { cache: 'no-store' }).catch(() => null);
    if (res?.ok) d = (await res.json()).design;
  } else d = (await designs()).find(item => item.id === id);
  const header = main.closest('section')?.querySelector('h1');
  if (!d) { main.textContent = L('This fabric is unavailable.', 'Ce tissu est indisponible.', 'Esta tela no está disponible.', 'Dieser Stoff ist nicht verfügbar.', 'Questo tessuto non è disponibile.', 'هذا القماش غير متاح.'); return; }
  const item = d;
  const groups = [...new Set(item.colours.map(c => c.group || '').filter(Boolean))];
  if (header && d.name) header.textContent = d.name;
  if (d.name) document.title = d.name + ' · Avenue Tissu';
  const price = typeof d.priceMinor === 'number' ? money(d.priceMinor) + (d.sellUnit ? ' · ' + soldAs(d.sellUnit) : '') : '';
  main.innerHTML = `<article class="design-product">${preview ? `<p class="note">${L('Private preview', 'Aperçu privé', 'Vista previa privada', 'Private Vorschau', 'Anteprima privata', 'معاينة خاصة')}</p>` : ''}
<div class="design-product-grid"><section data-design-gallery></section><section>
<p class="lead">${esc([d.type, d.material].filter(Boolean).join(' · '))}</p><p>${esc(d.description)}</p>
${price ? `<p class="price">${esc(price)}</p>` : ''}<p>${esc([d.composition, d.widthCm ? d.widthCm + ' cm' : '', d.pieceCm && d.sellUnit === 'piece' ? d.pieceCm + ' cm / ' + soldAs('piece') : ''].filter(Boolean).join(' · '))}</p>
${groups.length > 1 ? `<label class="field"><span>${L('Print','Motif','Estampado','Muster','Fantasia','النقش')}</span><select data-design-group>${groups.map(g => `<option>${esc(g)}</option>`).join('')}</select></label>` : ''}
<fieldset class="field"><legend>${L('Colours', 'Coloris', 'Colores', 'Farben', 'Colori', 'الألوان')}</legend><div class="design-swatches">${d.colours.map((c, i) => `<button type="button" data-colour="${i}" data-group="${esc(c.group || '')}" aria-pressed="false">${c.original ? `<img src="${designAsset(c.original, preview)}" width="56" height="42" alt="">` : ''}<span>${esc(c.name)}</span></button>`).join('')}</div></fieldset>
<p data-design-sku></p><p class="pill">${L('Ordering opens after stock is confirmed', 'Les commandes ouvriront après vérification du stock', 'Los pedidos abrirán tras verificar las existencias', 'Bestellungen öffnen nach Prüfung des Bestands', 'Gli ordini apriranno dopo la verifica delle disponibilità', 'تفتح الطلبات بعد التحقق من المخزون')}</p><p>${esc(d.care)}</p></section></div></article>`;
  const gallery = main.querySelector<HTMLElement>('[data-design-gallery]')!;
  let selected = 0, shown = 0;
  function show(i: number) {
    const c = item.colours[i];
    if (!c) return;
    const photos: { id: string; kind: FashionKind | 'original'; generated?: boolean }[] = [{ id: c.original, kind: 'original' }, ...c.images].filter(x => x.id) as { id: string; kind: FashionKind | 'original'; generated?: boolean }[];
    const photo = photos[shown];
    main.querySelectorAll('[data-colour]').forEach((button, j) => button.setAttribute('aria-pressed', String(i === j)));
    main.querySelector('[data-design-sku]')!.textContent = c.sku;
    gallery.innerHTML = photo ? `<figure><a href="${designAsset(photo.id, preview)}" target="_blank" rel="noopener"><img src="${designAsset(photo.id, preview)}" alt="${esc(label(photo.kind) + ' · ' + c.name)}"></a><figcaption>${esc(label(photo.kind))}${photo.kind !== 'original' ? ' · ' + L('Sewing inspiration. Fabric is sold unstitched.', 'Inspiration couture. Le tissu est vendu non confectionné.', 'Inspiración de costura. La tela se vende sin confeccionar.', 'Nähinspiration. Der Stoff wird unverarbeitet verkauft.', 'Ispirazione di cucito. Il tessuto è venduto non confezionato.', 'إلهام للخياطة. يُباع القماش غير مخيط.') : ''}</figcaption></figure>
    <div class="design-swatches">${photos.map((p, n) => `<button type="button" aria-pressed="${n === shown}" data-photo="${n}">${label(p.kind)}</button>`).join('')}</div>` : '';
  }
  main.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (b?.dataset.colour !== undefined) { selected = Number(b.dataset.colour); shown = 0; show(selected); }
    else if (b?.dataset.photo !== undefined) { shown = Number(b.dataset.photo); show(selected); gallery.querySelector<HTMLButtonElement>('[data-photo="' + shown + '"]')?.focus(); }
  });
  const picker = main.querySelector<HTMLSelectElement>('[data-design-group]');
  const filterColours = () => {
    if (!picker) return;
    const current = picker.value;
    for (const button of main.querySelectorAll<HTMLButtonElement>('[data-colour]')) button.hidden = button.dataset.group !== current;
    selected = item.colours.findIndex(c => c.group === current); shown = 0;
    show(selected);
  };
  picker?.addEventListener('change', filterColours);
  if (picker) filterColours(); else show(selected);
}
