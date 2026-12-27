import { parseItem, sameItem } from '../core/item-number.ts';
import { designAsset, emptyDesign, FASHION_KINDS, materialKey, type Design, type DesignColour, type DesignPhoto, type DesignRecord } from '../core/design.ts';
import { api } from './live.ts';
import { esc } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import type { Page } from './admin.ts';
import { encodeCrop, openSplit } from './admin-split.ts';
import { studioButton, toggleStudio } from './admin-studio.ts';
import { MARK_WORDS, productNameAllowed, FABRIC_FAMILIES, familyKey, familyPublicName, knownFamily } from '../core/fabric-family.ts';

type State = { record: DesignRecord; photos: DesignPhoto[]; generation: boolean; tags?: Record<string, string>; origins?: Record<string, string>; waiting?: string[]; jobs: { state: string; variant: string; kind: string; source: string }[] };
const endpoint = '/api/admin/designs';
/** Colourways one product may hold (the server keeps the same number: worker/designs.ts MAX_COLOURS). */
const MAX_COLOURS = 80;
const praiseLangs = (): [string, string][] => [['fr', loc('French', 'Français')], ['en', loc('English', 'Anglais')], ['es', loc('Spanish', 'Espagnol')], ['de', loc('German', 'Allemand')], ['it', loc('Italian', 'Italien')], ['ar', loc('Arabic', 'Arabe')]];
const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
const labels = () => ({
  source: loc('Original group photo', 'Photo de groupe originale'), original: loc('Roll photo (stays private)', 'Photo du rouleau (reste privée)'), product: loc('Product picture, shown on the shop as « Le tissu »', 'Image produit, affichée en boutique sous « Le tissu »'),
  fabric: loc('Professional fabric preview', 'Aperçu du tissu en studio'), detail: loc('Detail and drape', 'Détail et tombé'),
  model: loc('French fashion model', 'Mannequin, style français'), alternative: loc('Alternative garment', 'Autre création couture'),
  hybrid: loc('Fabric and model together', 'Tissu et mannequin ensemble'),
});
const photoTypes = 'image/jpeg,image/png,image/webp';
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
export async function designsPage(): Promise<Page> {
  const { designs, pending = [] } = await api<{ designs: DesignRecord[]; pending?: string[] }>(endpoint).catch(() => ({ designs: [] as DesignRecord[], pending: [] as string[] }));
  const waits = (d: DesignRecord) => !!d.published && pending.includes(d.reference.toLowerCase());
  // an archived design is unpublished and kept: it leaves the list, folded away below it, where the owner can still open it
  const current = designs.filter(d => !d.draft.archived), archived = designs.filter(d => d.draft.archived);
  const link = (d: DesignRecord) => `
  <a href="#/design/${d.id}" data-ref="${esc(d.reference)}" data-skus="${esc(d.draft.colours.map(c => c.sku || '').filter(Boolean).join(' '))}"><b>${esc(d.draft.name || loc('Untitled draft', 'Ébauche sans titre'))}</b><span>${esc(d.reference)} · ${d.draft.colours.length} · ${d.draft.archived ? loc('Archived', 'Archivé') : d.published ? loc('Published', 'Publié') : loc('Private draft', 'Ébauche privée')}${waits(d) ? ` · ${loc('waits for the next update of the site', 'en attente de la mise à jour du site')}` : ''}</span></a>`;
  return { title: loc('Fabric designs', 'Modèles de tissus'), bind: root => {
    // open by item number, typed loosely ("AT-000003", "at 3", "3-02"), or filter the list by name
    const form = root.querySelector<HTMLFormElement>('[data-design-find]'), msg = root.querySelector<HTMLElement>('[data-design-find-msg]');
    const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const show = (q: string) => {
      const typed = parseItem(q), links = [...root.querySelectorAll<HTMLAnchorElement>('.design-list > a[data-ref]')];
      const hits = links.filter(a => !q.trim() || (typed ? sameItem(a.dataset.ref, q) || (typed.colour !== undefined && (a.dataset.skus || '').split(' ').some(k => sameItem(k, q))) : fold(a.textContent || '').includes(fold(q.trim()))));
      for (const a of links) a.hidden = !hits.includes(a);
      if (msg) msg.textContent = q.trim() && !hits.length ? loc('No fabric with this item number or name.', 'Aucun tissu avec ce numéro ou ce nom.') : '';
      return hits;
    };
    form?.addEventListener('input', () => show(String(new FormData(form).get('q') || '')));
    form?.addEventListener('submit', e => { e.preventDefault(); const q = String(new FormData(form).get('q') || ''), hits = show(q); if (hits.length === 1 && parseItem(q)) location.hash = hits[0].getAttribute('href')!; });
  }, html: `<p><a class="btn" href="#/product/new">${loc('Add fabric', 'Ajouter un tissu')}</a></p>${pending.length ? `
  <p class="hint warn" data-pending-count>${loc(`${pending.length} published change(s) to fabrics already on the site (price, name, text or pictures) show after the next update of the site; until then the shop sells at the prices its pages show.`, `${pending.length} modification(s) publiée(s) de tissus déjà en ligne (prix, nom, texte ou photos) s’afficheront à la prochaine mise à jour du site ; d’ici là, la boutique vend aux prix affichés sur ses pages.`)}</p>` : ''}
  <form data-design-find class="find-form"><label class="f"><span>${loc('Item number or name', 'Numéro d’article ou nom')}</span><input name="q" type="search" placeholder="AT-000123, 123, 123-02…" autocomplete="off"></label><button class="btn ghost" type="submit">${loc('Open', 'Ouvrir')}</button></form><p class="flash" role="status" data-design-find-msg></p>
  <section class="panel"><div class="design-list">${current.map(link).join('') || loc('No fabric draft yet.', 'Aucune ébauche pour le moment.')}</div>${archived.length ? `
  <details class="design-archived" data-archived><summary>${loc(`Archived (${archived.length})`, `Archivés (${archived.length})`)}</summary><div class="design-list">${archived.map(link).join('')}</div></details>` : ''}</section>` };
}

const currentLang = () => alang() === 'fr' ? 'fr' : 'en';
/** "Ideal for" on a clothing fabric: the four garments the shop can show (the use `top` reads "Blouse and shirt"). */
const IDEAL: [string, string, string][] = [['dress', 'Dress', 'Robe'], ['skirt', 'Skirt', 'Jupe'], ['top', 'Blouse and shirt', 'Blouse et chemise'], ['trousers', 'Trousers', 'Pantalon']];
const GARMENT_NAMES: [string, string, string][] = [['dress', 'Dress', 'Robe'], ['skirt', 'Skirt', 'Jupe'], ['blouse', 'Blouse or shirt', 'Blouse ou chemise'], ['trousers', 'Trousers', 'Pantalon'], ['camisole', 'Camisole (shameez)', 'Caraco (shameez)']];
export async function designEditor(id: string): Promise<Page> {
  const state = id ? await api<State>(endpoint + '/' + id) : null;
  const d = state?.record.draft || emptyDesign();
  const field = (name: string, label: string, value: string | number | null, input = 'text', extra = '') =>
    `<label class="f"><span>${label}</span><input type="${input}" name="${name}" value="${esc(value ?? '')}" ${extra}></label>`;
  const unit = (name: string, label: string, value: string) => `<label class="f"><span>${label}</span><select name="${name}"><option value="">—</option><option value="m"${value === 'm' ? ' selected' : ''}>${loc('Per metre', 'Au mètre')}</option><option value="piece"${value === 'piece' ? ' selected' : ''}>${loc('Per piece', 'À la pièce')}</option></select></label>`;
  const path = endpoint + '/' + id;
  const season = [['spring', loc('Spring', 'Printemps')], ['summer', loc('Summer', 'Été')], ['autumn', loc('Autumn', 'Automne')], ['winter', loc('Winter', 'Hiver')]];
  const listed = await api<{ designs: DesignRecord[]; pending?: string[] }>(endpoint).catch(() => ({ designs: [] as DesignRecord[], pending: [] as string[] }));
  const options = listed.designs.map(r => r.draft);
  // published changes to a fabric already on the site (price, name, text, pictures) reach its pages with the next update of
  // the site; sold out and withdrawals apply at once (fixer round, 10 Dec 2026: the admin said « the shop shows it » for all)
  const waiting = !!state?.record.published && (listed.pending || []).includes(state.record.reference.toLowerCase());
  const datalist = (name: 'type' | 'material', known: string[]) => `<datalist id="design-${name}">${[...new Set([...known, ...options.map(o => o[name]).filter(Boolean)])].map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;
  const fr = currentLang() === 'fr';
  const knownTypes = fr ? ['Popeline', 'Satin', 'Crêpe', 'Jersey', 'Voile'] : ['Poplin', 'Satin', 'Crêpe', 'Jersey', 'Voile'];
  const knownMaterials = fr ? ['Coton', 'Lin', 'Viscose', 'Soie', 'Laine', 'Polyester'] : ['Cotton', 'Linen', 'Viscose', 'Silk', 'Wool', 'Polyester'];
  // the family list: Owner's eight families in his order, then the ones staff added on other products; the current prints
  // (quality « Peach ») sit under « Fibrane peach » (owner, 4 Dec 2026)
  const famNow = d.family || (d.type === 'peach' ? 'peach' : '');
  const added = [...new Set(options.map(o => o.family || '').filter(f => f && !knownFamily(familyKey(f))))];
  const famOptions = [...FABRIC_FAMILIES.map(f => [f.key, f.admin]), ...added.map(f => [f, f])].map(([v, n]) => `<option value="${esc(v)}"${familyKey(famNow) === familyKey(v) ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const privateURL = (asset: string) => designAsset(asset, true);
  const controls = state && `<a class="btn ghost" href="/${currentLang()}/${fr ? 'tissu' : 'fabric'}/?preview=${id}" target="_blank" rel="noopener">${loc('Preview store', 'Aperçu boutique')}</a><button type="button" class="btn ghost" data-lookbook>${loc('Publish photo collection only', 'Publier uniquement les photos')}</button><button type="button" class="btn" data-publish>${loc('Publish product', 'Publier le produit')}</button>${state.record.published ? `<button type="button" class="btn ghost" data-unpublish>${loc('Unpublish', 'Retirer de la boutique')}</button>` : ''}${d.colours.length ? `<button type="button" class="btn ghost" data-stock-colour="all" data-to="${d.colours.every(c => c.stock?.status === 'out') ? 'in' : 'out'}">${d.colours.every(c => c.stock?.status === 'out') ? loc('All available again', 'Tout disponible') : loc('Mark all sold out', 'Tout épuisé')}</button>` : ''}`;
  return { title: id ? loc('Edit fabric', 'Modifier le tissu') : loc('Add product', 'Ajouter un produit'), html: `
  <p><a href="#/designs">${loc('All fabric designs', 'Tous les modèles')}</a>${state ? ' · ' + esc(state.record.reference) : ''}</p>${waiting ? `
  <p class="hint warn" data-pending>${loc('Published: the new price, name, text or pictures show on the shop after the next update of the site (until then the shop keeps selling at the price its pages show). Sold out and withdrawals apply at once.', 'Publié : le nouveau prix, nom, texte ou les nouvelles photos s’afficheront en boutique à la prochaine mise à jour du site (d’ici là, la boutique vend au prix affiché sur ses pages). « Épuisé » et le retrait s’appliquent tout de suite.')}</p>` : ''}
  <p class="item-no"><span>Item number</span> <output data-item-no>${state ? esc(state.record.reference) : '—'}</output>${state ? ` <button type="button" class="btn ghost sm" data-copy-no="${esc(state.record.reference)}">${loc('Copy', 'Copier')}</button>` : ''} <small>${state ? 'Given by the shop when the product was created; never reused.' : 'Given automatically when you first save: the next free number.'}</small></p>
  <form class="panel form fashion-form" data-design>
  <fieldset class="family-first" data-family><legend>${loc('1. Family', '1. Famille')}</legend>
  <label class="f"><span>${loc('Fabric family (the shop’s « Tissu » menu)', 'Famille de tissu (menu « Tissu » de la boutique)')}</span><select name="familyPick" required><option value="">${loc('Choose a family', 'Choisir une famille')}</option>${famOptions}<option value="__new">${loc('Add a family…', 'Ajouter une famille…')}</option></select></label>
  <label class="f" data-family-new hidden><span>${loc('New family name', 'Nom de la nouvelle famille')}</span><input name="familyNew" maxlength="60" autocomplete="off"></label>
  <p class="hint">${loc('The product appears in its family on the shop by itself. A family shows on the shop once it has a product.', 'Le produit apparaît tout seul dans sa famille sur la boutique. Une famille s’affiche en boutique dès qu’elle a un produit.')}</p></fieldset>
  <div class="cols">${field('material', loc('2. Material', '2. Matière'), d.material, 'text', 'list="design-material"')}${datalist('material', knownMaterials)}
  ${field('composition', loc('Confirmed fibre percentages (e.g. 100% cotton)', 'Composition confirmée (ex. 100 % coton)'), d.composition)}
  ${field('price', loc('3. Price per metre you receive (€): the shop shows it + 25 %, and a sale brings it back to this price', '3. Prix au mètre que vous recevez (€) : la boutique l’affiche + 25 %, et une promotion le ramène à ce prix'), d.priceMinor === null ? '' : d.priceMinor / 100, 'number', 'min="0" step="0.01"')}</div>
  <fieldset class="family-first" data-width><legend>${loc('4. Width', '4. Laize')}</legend>${[[110, '1,10 m'], [150, '1,50 m']].map(([v, txt]) => `<label><input type="radio" name="widthPick" value="${v}"${d.widthCm === v ? ' checked' : ''}> ${txt}</label>`).join('')}<label><input type="radio" name="widthPick" value="other"${d.widthCm && d.widthCm !== 110 && d.widthCm !== 150 ? ' checked' : ''}> ${loc('Other', 'Autre')}</label>
  ${field('widthCm', loc('Width (cm)', 'Laize (cm)'), d.widthCm, 'number', 'min="1" max="600"')}</fieldset>
  <p class="hint">${loc('5. Colours: add the photos below, one per colour. 6. Every colour sells until you mark it « Sold out » here (one colour, or the whole product): the shop shows it at once, without publishing again. The shop never shows a quantity.', '5. Coloris : ajoutez les photos plus bas, une par coloris. 6. Chaque coloris est en vente jusqu’à ce que vous le marquiez « Épuisé » ici (un coloris, ou tout le produit) : la boutique l’affiche tout de suite, sans republier. La boutique n’affiche jamais de quantité.')}</p>
  <div class="cols">${field('name', loc('Item name', 'Nom du produit'), d.name)}${field('type', loc('Fabric type (the family when left empty)', 'Type de tissu (la famille si vide)'), d.type, 'text', 'list="design-type"')}${datalist('type', knownTypes)}
  ${field('cost', loc('Purchase price per metre (€), VAT and transport to you included, private', 'Prix d’achat au mètre (€), TVA et transport jusqu’à vous compris, privé'), d.costMinor == null ? '' : d.costMinor / 100, 'number', 'min="0" step="0.01"')}
  ${unit('buyUnit', loc('Purchase unit', 'Unité d’achat'), d.buyUnit)}${unit('sellUnit', loc('Selling unit', 'Unité de vente'), d.sellUnit)}
  ${field('pieceCm', loc('Piece length (cm)', 'Longueur de la pièce (cm)'), d.pieceCm, 'number', 'min="1"')}
  ${field('weightGm', loc('Weight per metre (g), weighed', 'Poids au mètre (g), pesé'), (d as { weightGm?: number }).weightGm ?? '', 'number', 'min="1" max="2000" step="1"')}</div>
  <fieldset class="family-first" data-praise><legend>${loc('Description on the shop (six languages)', 'Description en boutique (six langues)')}</legend>
  <p class="hint">${loc('The shop shows the composition, then this short text. « Write with AI » drafts a modest word on the material in six languages, without origin, label, weight or any figure you did not give: read it and change what you like before saving.', 'La boutique affiche la composition, puis ce court texte. « Rédiger avec l’IA » propose quelques mots modestes sur la matière en six langues, sans origine, label, poids ni chiffre que vous n’avez pas donné : relisez et modifiez avant d’enregistrer.')}</p>
  <p class="actions"><button type="button" class="btn ghost sm" data-praise-ai>${loc('Write with AI', 'Rédiger avec l’IA')}</button> <span class="flash" role="status" data-praise-status></span></p>
  ${praiseLangs().map(([l, n]) => `<label class="f"><span>${n}</span><textarea name="${l === 'fr' ? 'description' : `desc_${l}`}" rows="2" maxlength="800"${l === 'ar' ? ' dir="rtl" lang="ar"' : ` lang="${l}"`}>${esc(l === 'fr' ? d.description : d.descriptionI18n?.[l] || '')}</textarea></label>`).join('')}</fieldset>
  <fieldset class="fashion-season"><legend>${loc('Season', 'Saison')}</legend>${season.map(([k, n]) => `<label><input type="checkbox" name="season" value="${k}"${d.seasons.includes(k) ? ' checked' : ''}> ${n}</label>`).join('')}</fieldset>
  <fieldset class="fashion-season" data-ideal><legend>${loc('Ideal for', 'Idéal pour')}</legend>${IDEAL.map(([k, en, f]) => `<label><input type="checkbox" name="use" value="${k}"${(d.uses || []).includes(k) ? ' checked' : ''}> ${loc(en, f)}</label>`).join('')}</fieldset>
  <p class="hint">${loc('The weight per metre prices the parcel: weigh one metre and enter it (leave empty while unknown). The shop offers "See it as" only for the garments ticked here.', 'Le poids au mètre sert au prix du colis : pesez un mètre et saisissez-le (laissez vide tant qu’il est inconnu). La boutique ne propose « Voir en » que pour les vêtements cochés ici.')}</p>
  ${field('care', loc('Verified care instructions', 'Conseils d’entretien confirmés'), d.care, 'text', 'maxlength="220"')}
  <details><summary>${loc('Advanced details', 'Détails avancés')}</summary>${field('designNo', loc('Supplier design number, private', 'Référence de dessin du fournisseur, privée'), d.designNo)}</details>
  <h2>${loc('Fabric photographs and colours', 'Photos du tissu et coloris')}</h2>
  <p class="hint" data-picture-rule>${loc('Roll photos stay private: they are the source. The shop only shows the clean product picture made from each roll photo, labelled « Le tissu ». A new colour is published without a fabric picture until its product picture is ready; its item number, price and stock work at once.', 'Les photos de rouleau restent privées : elles servent de source. La boutique n’affiche que l’image produit nette réalisée à partir de chaque photo, sous « Le tissu ». Un nouveau coloris est publié sans image du tissu tant que son image produit n’est pas prête ; son numéro d’article, son prix et son stock fonctionnent tout de suite.')}</p>
  <label class="fashion-upload"><b>${loc('Upload fabric photographs', 'Ajouter des photos du tissu')}</b><span>${loc('Single fabric or multiple colourways in one photo', 'Un tissu ou plusieurs coloris sur une photo')}</span><input name="group" type="file" accept="${photoTypes}"></label>
  <label class="fashion-upload" data-many><b>${loc('Add many photos at once', 'Ajouter beaucoup de photos d’un coup')}</b><span>${loc(`One photo per colour, up to ${MAX_COLOURS} colours: select them all (60 to 70 is fine). Each becomes a colourway; name them, then save.`, `Une photo par coloris, jusqu’à ${MAX_COLOURS} coloris : sélectionnez-les toutes (60 à 70, c’est possible). Chacune devient un coloris ; nommez-les, puis enregistrez.`)}</span><input name="many" type="file" multiple accept="${photoTypes}"></label>
  <div data-source>${d.sources && d.sources.length > 1 ? `<p>${d.sources.length} ${loc('original source photographs retained', 'photos sources originales conservées')}</p>` : ''}${d.source ? `<img class="fashion-source" src="${privateURL(d.source)}" alt="${labels().source}">` : ''}</div>
  <div class="actions"><label>${loc('Rolls in the photo', 'Rouleaux sur la photo')} <input class="with-number" name="count" type="number" min="1" max="12" value="5"></label><button class="btn ghost" type="button" data-split>${loc('Find the rolls and crop them', 'Trouver les rouleaux et les recadrer')}</button><button class="btn ghost" type="button" data-add>${loc('Add colourway', 'Ajouter un coloris')}</button></div>
  <div data-splitter hidden></div><div data-colours></div><p class="flash" role="status" data-status></p><p class="actions"><button class="btn">${loc('Save private draft', 'Enregistrer l’ébauche privée')}</button>${controls || ''}</p></form>
  ${state ? `<section class="panel fashion-studio"><h2>AI Fashion Studio</h2><p>${loc('Review visualizations beside the original. Fabric is sold unstitched.', 'Vérifiez les inspirations à côté du tissu original. Le tissu est vendu non confectionné.')}</p>
  <p><b>${state.generation ? loc('Reference-image generation enabled', 'Génération d’après la photo activée') : loc('Generation requires owner configuration. You can upload inspiration manually.', 'La génération doit être configurée par le propriétaire. Vous pouvez ajouter une inspiration manuellement.')}</b></p>
  <div data-gallery></div>${state.jobs.some(j => j.state === 'generating') ? `<p><button class="btn ghost sm" type="button" data-refresh-jobs>${loc('Refresh image status','Actualiser l’état des images')}</button></p>` : ''}<p class="flash" role="status" data-gallery-status></p></section>` : ''}
  `, bind: root => {
    type Entry = DesignColour & { photo?: File | Blob; url?: string; crop?: true };
    const form = root.querySelector<HTMLFormElement>('[data-design]')!, wrap = root.querySelector<HTMLElement>('[data-colours]')!;
    root.querySelector<HTMLButtonElement>('[data-copy-no]')?.addEventListener('click', async e => { const b = e.currentTarget as HTMLButtonElement; try { await navigator.clipboard.writeText(b.dataset.copyNo || ''); b.textContent = loc('Copied', 'Copié'); } catch { /* the number stays selectable */ } });
    const msg = root.querySelector<HTMLElement>('[data-status]')!, group = form.elements.namedItem('group') as HTMLInputElement;
    const origins: Record<string, string> = state?.origins || {};
    let entries: Entry[] = d.colours.map(c => ({ ...c })), sourceUrl = d.source ? privateURL(d.source) : '', busy = false;
    const feedback = (status: string) => { msg.textContent = status; };
    // anything typed or added and not saved yet: a sold-out button never re-opens the form over it without asking
    let dirty = false;
    form.addEventListener('input', () => { dirty = true; });
    form.addEventListener('change', () => { dirty = true; });
    // (a colourway added, split, removed or moved too: release check of 11 Dec 2026, a removal then « Marquer épuisé » reloaded
    // the form without asking and the colourway came back)
    root.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-colours] [data-remove],[data-colours] [data-move],[data-add],[data-split]')) dirty = true; }, true);
    const title = loc('Colour name', 'Nom du coloris'), code = loc('Supplier colour number, private', 'Numéro de coloris du fournisseur, privé');
    // « Épuisé » (release 10 Dec 2026): one tap per colour, or the whole product; the shop shows it by itself, no publish and
    // no deploy (POST …/stock updates the draft and the published snapshot). Never a quantity: sold out or available.
    const saved = new Set(d.colours.map(c => c.id));
    const isOut = (c: { stock?: { status?: string } }) => c.stock?.status === 'out';
    const soldButton = (c: Entry) => state && saved.has(c.id) ? `${isOut(c) ? ` <span class="pill pill-warn" data-out>${loc('Sold out', 'Épuisé')}</span>` : ''}<button type="button" class="btn ghost sm" data-stock-colour="${esc(c.id)}" data-to="${isOut(c) ? 'in' : 'out'}">${isOut(c) ? loc('Available again', 'Disponible') : loc('Mark sold out', 'Marquer épuisé')}</button>` : '';
    const draw = () => {
      wrap.innerHTML = entries.map((c, i) => `<section class="fashion-colour" data-row="${i}">
        ${c.url || c.original ? `<img src="${esc(c.url || privateURL(c.original))}" alt="">` : ''}
        <p class="item-no sku"><span>Colour SKU</span> <output>${c.sku ? esc(c.sku) : 'Given when you save'}</output>${c.photo || origins[c.original] === 'roll' || origins[c.original] === 'studio-todo' ? ` <span class="pill pill-warn" data-waiting>${origins[c.original] === 'studio-todo' ? loc('To do by the studio', 'À faire par le studio') : loc('Product picture in preparation', 'Photo produit en préparation')}</span>` : c.original ? ` <span class="pill pill-ok" data-pictured>${loc('Product picture ready', 'Image produit prête')}</span>` : ''}</p>
        <div class="cols">${field('colour', title, c.name)}${field('colourNo', code, c.colourNo)}${field('variantGroup', loc('Print group', 'Motif'), c.group || '')}
        <label class="f"><span>${labels().original}</span><input type="file" name="variantPhoto" accept="${photoTypes}"></label></div>
        <p class="actions"><button type="button" class="btn ghost sm" data-move="-1" aria-label="${loc('Move up', 'Monter')}" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="btn ghost sm" data-move="1" aria-label="${loc('Move down', 'Descendre')}" ${i === entries.length - 1 ? 'disabled' : ''}>↓</button><button type="button" class="btn ghost sm" data-remove>${loc('Remove colourway', 'Retirer le coloris')}</button>${soldButton(c)}</p></section>`).join('');
    };
    const imageOf = async (url: string) => { const image = new Image(); image.src = url; await image.decode(); return image; };
    // a whole photo kept sharp (up to 1600 px, within the server's 900 KB): it is the source of the product picture
    const crop = async (url: string) => encodeCrop(await imageOf(url));
    const setPreview = (c: Entry, blob: Blob) => { if (c.url?.startsWith('blob:')) URL.revokeObjectURL(c.url); c.photo = blob; c.url = URL.createObjectURL(blob); };
    draw();
    group.addEventListener('change', () => {
      if (!group.files?.[0]) return;
      if (sourceUrl.startsWith('blob:')) URL.revokeObjectURL(sourceUrl);
      sourceUrl = URL.createObjectURL(group.files[0]);
      root.querySelector('[data-source]')!.innerHTML = `<img class="fashion-source" src="${sourceUrl}" alt="${labels().source}">`;
    });
    // family first: « Add a family… » opens the name box; the width radios fill the width in centimetres
    const pick = form.elements.namedItem('familyPick') as HTMLSelectElement, newBox = root.querySelector<HTMLElement>('[data-family-new]')!, newIn = form.elements.namedItem('familyNew') as HTMLInputElement;
    const showNew = () => { newBox.hidden = pick.value !== '__new'; newIn.required = pick.value === '__new'; };
    pick.addEventListener('change', showNew); showNew();
    const widthIn = form.elements.namedItem('widthCm') as HTMLInputElement;
    root.querySelector('[data-width]')!.addEventListener('change', e => {
      const r = e.target as HTMLInputElement;
      if (r.name === 'widthPick' && r.value !== 'other') widthIn.value = r.value;
      if (r.name === 'widthPick' && r.value === 'other') widthIn.focus();
      if (r === widthIn) for (const x of form.querySelectorAll<HTMLInputElement>('input[name=widthPick]')) x.checked = x.value === (['110', '150'].includes(widthIn.value) ? widthIn.value : 'other');
    });
    const familyOfForm = () => pick.value === '__new' ? newIn.value.trim() : pick.value;
    // the AI draft of the praise: six boxes filled, nothing saved until staff press Save
    const praiseMsg = root.querySelector<HTMLElement>('[data-praise-status]')!;
    root.querySelector('[data-praise-ai]')!.addEventListener('click', async e => {
      const b = e.currentTarget as HTMLButtonElement, data = new FormData(form);
      b.disabled = true; praiseMsg.className = 'flash'; praiseMsg.textContent = loc('Writing…', 'Rédaction…');
      try {
        const fam = familyOfForm(), known = knownFamily(familyKey(fam));
        const out = await api<{ texts: Partial<Record<string, string>>; missing: string[] }>(endpoint + '/praise', { method: 'POST', body: { family: known ? familyPublicName(known.key, 'fr') : fam, material: String(data.get('material') || ''), composition: String(data.get('composition') || ''), widthCm: Number(data.get('widthCm')) || null } }, true);
        for (const [l] of praiseLangs()) { const box = form.elements.namedItem(l === 'fr' ? 'description' : `desc_${l}`) as HTMLTextAreaElement; if (out.texts[l]) { box.value = out.texts[l]!; dirty = true; } }
        praiseMsg.textContent = out.missing.length ? loc(`Drafted. Write these yourself: ${out.missing.join(', ')}. Read every text before saving.`, `Proposé. À écrire vous-même : ${out.missing.join(', ')}. Relisez chaque texte avant d’enregistrer.`) : loc('Drafted in six languages. Read every text before saving.', 'Proposé en six langues. Relisez chaque texte avant d’enregistrer.');
      } catch (err) { praiseMsg.className = 'flash bad'; praiseMsg.textContent = errorText(err); }
      finally { b.disabled = false; }
    });
    // many photos at once: each photo becomes a colourway (its roll photo), in the order chosen, up to MAX_COLOURS
    const many = form.elements.namedItem('many') as HTMLInputElement;
    many.addEventListener('change', async () => {
      const files = [...(many.files || [])];
      if (!files.length) return;
      const room = MAX_COLOURS - entries.length, take = files.slice(0, Math.max(0, room));
      let done = 0;
      for (const file of take) {
        const url = URL.createObjectURL(file);
        try { const c: Entry = { id: crypto.randomUUID(), name: file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 65), colourNo: '', original: '' }; setPreview(c, await crop(url)); entries.push(c); done++; }
        catch (e) { feedback(errorText(e)); }
        finally { URL.revokeObjectURL(url); }
        if (done % 10 === 0) feedback(loc(`Preparing photos: ${done} of ${take.length}…`, `Préparation des photos : ${done} sur ${take.length}…`));
      }
      many.value = ''; draw();
      feedback(files.length > take.length ? loc(`${done} colourways added; ${files.length - take.length} photos left out (at most ${MAX_COLOURS} colours per product).`, `${done} coloris ajoutés ; ${files.length - take.length} photos laissées de côté (au plus ${MAX_COLOURS} coloris par produit).`)
        : loc(`${done} colourways added. Check each colour name, then save.`, `${done} coloris ajoutés. Vérifiez le nom de chaque coloris, puis enregistrez.`));
    });
    root.querySelector('[data-add]')!.addEventListener('click', () => {
      if (entries.length >= MAX_COLOURS) return;
      entries.push({ id: crypto.randomUUID(), name: '', colourNo: '', original: '' }); draw();
    });
    wrap.addEventListener('input', e => {
      const elm = e.target as HTMLInputElement, c = entries[Number(elm.closest<HTMLElement>('[data-row]')?.dataset.row)];
      if (!c) return;
      if (elm.name === 'colour') c.name = elm.value;
      if (elm.name === 'colourNo') c.colourNo = elm.value;
      if (elm.name === 'variantGroup') c.group = elm.value;
    });
    wrap.addEventListener('change', async e => {
      const elm = e.target as HTMLInputElement, c = entries[Number(elm.closest<HTMLElement>('[data-row]')?.dataset.row)];
      if (!c) return;
      try {
        if (elm.name === 'variantPhoto' && elm.files?.[0]) {
          const url = URL.createObjectURL(elm.files[0]);
          try { setPreview(c, await crop(url)); c.crop = undefined; } finally { URL.revokeObjectURL(url); }
          draw();
        }
      } catch (e) { feedback(errorText(e)); }
    });
    wrap.addEventListener('click', e => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button'), i = Number(button?.closest<HTMLElement>('[data-row]')?.dataset.row);
      if (!button || !Number.isFinite(i)) return;
      if ('remove' in button.dataset) { const old = entries.splice(i, 1)[0]; if (old.url?.startsWith('blob:')) URL.revokeObjectURL(old.url); }
      if (button.dataset.move) { const next = i + Number(button.dataset.move); [entries[i], entries[next]] = [entries[next], entries[i]]; }
      draw();
    });
    // one photo of one roll or of several: one box per roll, adjusted by staff, each crop becomes a colourway's source
    root.querySelector('[data-split]')!.addEventListener('click', async () => {
      if (!sourceUrl) return feedback(loc('Upload a photo of the rolls first.', 'Ajoutez d’abord une photo des rouleaux.'));
      const count = Math.max(1, Math.min(12, Math.round(Number((form.elements.namedItem('count') as HTMLInputElement).value) || 5)));
      const host = root.querySelector<HTMLElement>('[data-splitter]')!;
      try {
        const targets = entries.map((c, i) => ({ id: c.id, label: `${c.sku || loc('Colourway', 'Coloris')} · ${c.name || `${loc('no name yet', 'sans nom')} (${i + 1})`}` }));
        const done = await openSplit(host, sourceUrl, targets, count);
        if (!done) return;
        for (const r of done) {
          let c = entries.find(e => e.id === r.target);
          if (!c) { if (entries.length >= MAX_COLOURS) break; c = { id: crypto.randomUUID(), name: '', colourNo: '', original: '' }; entries.push(c); }
          setPreview(c, r.blob); c.crop = true;
        }
        draw(); feedback(loc('Check each colour name, then save: new colourways get their item number when saved.', 'Vérifiez le nom de chaque coloris, puis enregistrez : les nouveaux coloris reçoivent leur numéro d’article à l’enregistrement.'));
        wrap.scrollIntoView({ block: 'start' });
      } catch (e) { feedback(errorText(e)); }
    });
    // a roll photo from this form is marked raw: the server keeps it private and the colour waits for its product picture
    async function upload(base: string, file: Blob, kind: string, variant = '') {
      const res = await fetch(base + '/photos?' + new URLSearchParams({ kind, variant, ...(kind === 'original' ? { raw: '1' } : {}) }), { method: 'POST', body: file });
      const body = await res.json();
      if (!res.ok) throw Error(body.error);
      return body.id as string;
    }
    let draftId = id, updated = state?.record.updated;
    // the draft's address once saved; null when nothing was saved (a registered mark in the name: the owner was told why), and
    // then every caller stops there, so the form and its unsaved text stay as they are (fixer round 3, 11 Dec 2026)
    const save = async (): Promise<string | null> => {
      const data = new FormData(form), read = (k: string) => String(data.get(k) || '').trim();
      const number = (k: string, mult = 1) => read(k) ? Math.round(Number(read(k)) * mult) : null;
      // a family's admin name is never public: the quality left empty takes the family's public name (or its suggestion)
      const fam = familyOfForm(), known = knownFamily(familyKey(fam)), famName = known ? familyPublicName(known.key, 'fr') || known.hint?.fr || '' : fam;
      if (!productNameAllowed(read('name')) || MARK_WORDS.test(read('type') || famName)) { alert(loc('« Valentino », « Johara » and « Armani » are registered fabric marks: they cannot be the public name or quality of a product (Owner’s own « Soie Armani » excepted). Type what the fabric is (e.g. « Satin rayé »).', '« Valentino », « Johara » et « Armani » sont des marques déposées de tissus : elles ne peuvent pas être le nom public ni la qualité d’un produit (sauf la « Soie Armani » du propriétaire). Écrivez ce qu’est le tissu (ex. « Satin rayé »).')); return null; }
      if (!draftId) { const fresh = await api<DesignRecord>(endpoint, { method: 'POST' }, true); draftId = fresh.id; updated = fresh.updated; }
      const base = endpoint + '/' + draftId, file = group.files?.[0];
      const source = file ? await upload(base, file, 'source') : d.source;
      // WS1b: what this form does not show (translations, swatch colours, stock, cover, uses, pattern, SKU...) is kept as
      // stored, so saving here never wipes it; a renamed product or colour keeps only its new French name until translated again
      const was = new Map(d.colours.map(c => [c.id, c]));
      const colours = await Promise.all(entries.map(async ({ photo, url: _shown, crop: zone, ...c }) => ({ ...c, ...(was.get(c.id) && was.get(c.id)!.name !== c.name ? { nameI18n: { fr: c.name } } : {}),
        source: zone ? source : c.source, original: photo ? await upload(base, photo, 'original', c.id) : c.original })));
      const descs = Object.fromEntries(praiseLangs().map(([l]) => [l, read(l === 'fr' ? 'description' : `desc_${l}`)]).filter(([, v]) => v));
      const draft: Design = { ...d, family: knownFamily(familyKey(fam)) ? familyKey(fam) : fam, name: read('name'), type: read('type') || famName, material: read('material'), composition: read('composition'), widthCm: number('widthCm'), description: read('description'), priceMinor: number('price', 100), costMinor: number('cost', 100), buyUnit: read('buyUnit') as Design['buyUnit'], sellUnit: read('sellUnit') as Design['sellUnit'], pieceCm: number('pieceCm'), designNo: read('designNo'), seasons: data.getAll('season').map(String), uses: [...data.getAll('use').map(String), ...(d.uses || []).filter(u => !IDEAL.some(([k]) => k === u))], ...({ weightGm: number('weightGm') } as object), care: read('care'), source, sources: d.sources, colours,
        ...(d.nameI18n && read('name') !== d.name ? { nameI18n: { fr: read('name') } } : {}), descriptionI18n: Object.keys(descs).length ? descs : undefined };
      const saved = await api<{ updated: string }>(base, { method: 'PUT', body: { ...draft, updated } }, true);
      updated = saved.updated; d.source = source;
      group.value = '';
      for (let i = 0; i < entries.length; i++) { entries[i].original = colours[i].original; entries[i].photo = undefined; }
      return base;
    };
    // Every action that opens the form again from the server (a re-render) passes here first: unsaved changes are saved, with
    // the owner's yes, or nothing happens at all; a draft the server or the mark check refuses stops it too, and the form keeps
    // what was typed (release check of 11 Dec 2026: « Retirer », a gallery image, Approuver, Refuser, Générer and Actualiser
    // reloaded it without a word). True when the action may go on.
    const keepEdits = async (refused = loc('Nothing changed: your changes could not be saved. They are still in the form.', 'Rien n’a changé : vos modifications n’ont pas pu être enregistrées. Elles sont toujours dans le formulaire.')): Promise<boolean> => {
      if (!dirty) return true;
      if (!confirm(loc('Save your changes to the draft first? (Cancel: nothing is changed)', 'Enregistrer d’abord vos modifications dans l’ébauche ? (Annuler : rien n’est modifié)'))) return false;
      if (!form.reportValidity()) return false;
      if (!(await save())) { feedback(refused); return false; }
      dirty = false;
      return true;
    };
    async function perform(action: 'save' | 'publish' | 'lookbook' | 'unpublish') {
      if (busy || !form.reportValidity()) return;
      busy = true;
      const actionable = Array.from(form.querySelectorAll<HTMLButtonElement>('button')).filter(b => !b.disabled);
      actionable.forEach(b => b.disabled = true);
      try {
        const base = action === 'unpublish' ? (await keepEdits() ? path : null) : await save();
        if (!base) { feedback(loc('Nothing was saved: your changes are still in the form.', 'Rien n’a été enregistré : vos modifications sont toujours dans le formulaire.')); return; }
        if (action === 'lookbook') await api(base + '/lookbook', { method: 'POST', body: {} }, true);
        if (action === 'publish') await api(base + '/publish', { method: 'POST', body: {} }, true);
        if (action === 'unpublish') await api(base + '/publish', { method: 'DELETE' }, true);
        dirty = false;
        feedback(action === 'publish' ? loc('Product published.', 'Produit publié.') : action === 'unpublish' ? loc('Product removed from the shop.', 'Produit retiré de la boutique.') : loc('Draft saved.', 'Ébauche enregistrée.'));
        if (location.hash !== '#/design/' + draftId) location.hash = '#/design/' + draftId;
        else dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (e) { feedback(errorText(e)); }
      finally { actionable.forEach(b => b.disabled = false); busy = false; }
    }
    form.addEventListener('submit', e => { e.preventDefault(); void perform('save'); });
    root.querySelector('[data-publish]')?.addEventListener('click', () => { if (confirm(loc('Publish this revision to the shop?', 'Publier cette version dans la boutique ?'))) void perform('publish'); });
    root.querySelector('[data-lookbook]')?.addEventListener('click', () => { if (confirm(loc('Publish the approved photos without opening orders?', 'Publier les photos approuvées sans ouvrir les commandes ?'))) void perform('lookbook'); });
    root.querySelector('[data-unpublish]')?.addEventListener('click', () => { if (confirm(loc('Remove this design from the shop?', 'Retirer ce modèle de la boutique ?'))) void perform('unpublish'); });
    root.addEventListener('click', async e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-stock-colour]');
      if (!b || busy || !state) return;
      const all = b.dataset.stockColour === 'all', to = b.dataset.to === 'in' ? 'in' : 'out';
      if (all && !confirm(to === 'out' ? loc('Mark every colour of this product sold out on the shop?', 'Marquer tous les coloris de ce produit épuisés dans la boutique ?') : loc('Put every colour of this product back on sale?', 'Remettre en vente tous les coloris de ce produit ?'))) return;
      busy = true; b.disabled = true;
      try {
        // unsaved changes: saved first (the private draft), or nothing happens; never thrown away. A draft that cannot be saved
        // (a registered mark in the name): the colour is not marked, and the form stays as typed
        if (!(await keepEdits(loc('Nothing changed: your changes could not be saved, so the colour was not marked. They are still in the form.', 'Rien n’a changé : vos modifications n’ont pas pu être enregistrées, le coloris n’a donc pas été marqué. Elles sont toujours dans le formulaire.')))) return;
        await api(path + '/stock', { method: 'POST', body: { colour: b.dataset.stockColour, status: to } }, true);
        feedback(to === 'out' ? loc('Marked sold out: the shop shows it now.', 'Marqué épuisé : la boutique l’affiche maintenant.') : loc('Available again on the shop.', 'De nouveau disponible dans la boutique.'));
        dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (err) { feedback(errorText(err)); }
      finally { busy = false; b.disabled = false; }
    });
    if (!state) return;
    const gallery = root.querySelector<HTMLElement>('[data-gallery]')!, galleryStatus = root.querySelector<HTMLElement>('[data-gallery-status]')!;
    // « Créer les photos du studio » (admin-studio.ts): every colour; what the colour shows (a plain fabric its bolt only) is the
    // studio's rule, core/studio-pictures.ts studioWear, read from the product's number, type, family and pattern
    gallery.innerHTML = d.colours.filter(c => c.original).map(c => `<article data-gallery-colour="${c.id}"><h3>${esc(c.name)}</h3><div class="fashion-grid">
      <figure><a href="${privateURL(c.original)}" target="_blank" rel="noopener"><img src="${privateURL(c.original)}" alt="" loading="lazy"></a><figcaption>${origins[c.original] === 'studio-todo' ? `${labels().original} · ${loc('to do by the studio', 'à faire par le studio')}` : origins[c.original] === 'roll' ? `${labels().original} · ${loc('waiting for its product picture', 'en attente de son image produit')}` : labels().product}</figcaption></figure>
      ${state.photos.filter(p => p.variant === c.id && !['source', 'original'].includes(p.kind)).map(p => `<figure><a href="${privateURL(p.id)}" target="_blank" rel="noopener"><img src="${privateURL(p.id)}" alt="" loading="lazy"></a><figcaption>${labels()[p.kind]}${origins[p.id] === 'image-model' ? ` · ${loc('made by the image model: kept here, never shown on the shop', 'réalisée par le modèle d’images : gardée ici, jamais affichée en boutique')}` : ''} · ${p.source !== c.original ? loc('outdated', 'obsolète') : loc(p.state, { review: 'à vérifier', approved: 'approuvée', rejected: 'refusée' }[p.state])}</figcaption>
      ${p.kind === 'model' ? `<label class="garment-tag">${loc('Garment shown', 'Vêtement montré')} <select data-garment data-photo="${p.id}"><option value="">${loc('not said', 'non précisé')}</option>${GARMENT_NAMES.map(([k, en, f]) => `<option value="${k}"${state.tags?.[p.id] === k ? ' selected' : ''}>${loc(en, f)}</option>`).join('')}</select></label>` : ''}
      ${p.source === c.original ? `<div class="actions"><button class="btn ghost sm" type="button" data-review="approved" data-photo="${p.id}">${loc('Approve', 'Approuver')}</button><button class="btn ghost sm" type="button" data-review="rejected" data-photo="${p.id}">${loc('Reject', 'Refuser')}</button></div>` : ''}</figure>`).join('')}
      </div><div class="actions"><select data-kind aria-label="${loc('Image type', 'Type d’image')}">${FASHION_KINDS.map(k => `<option value="${k}">${labels()[k]}</option>`).join('')}</select><label class="btn ghost">${loc('Upload image', 'Ajouter une image')}<input type="file" data-upload accept="${photoTypes}"></label>${studioButton()}${state.generation ? `<button type="button" class="btn" data-generate>${loc('Generate or regenerate', 'Générer ou régénérer')}</button>` : ''}</div>
      ${state.jobs.filter(j => j.variant === c.id && j.source === c.original && j.state !== 'review').map(j => `<p>${esc(j.kind)} · ${j.state === 'generating' ? loc('Generating', 'Génération en cours') : loc('Failed', 'Échec')}</p>`).join('')}</article>`).join('') || loc('Save a colourway with its roll photo to start.', 'Enregistrez un coloris avec la photo de son rouleau pour commencer.');
    root.querySelector('[data-refresh-jobs]')?.addEventListener('click', async () => { try { if (await keepEdits()) dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { galleryStatus.textContent = errorText(err); } });
    gallery.addEventListener('change', async e => {
      const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-garment]');
      if (!sel) return;
      try { await api(path + '/review', { method: 'POST', body: { photo: sel.dataset.photo, garment: sel.value } }, true); const tags = (state.tags ||= {}); if (sel.value) tags[sel.dataset.photo!] = sel.value; else delete tags[sel.dataset.photo!]; galleryStatus.textContent = loc('Garment saved. Publish the product again to show it on the shop.', 'Vêtement enregistré. Publiez à nouveau le produit pour l’afficher en boutique.'); }
      catch (err) { galleryStatus.textContent = errorText(err); }
    });
    gallery.addEventListener('click', async e => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      // the studio panel runs its own buttons: no save and no reload under it
      if (!btn || btn.disabled || btn.closest('[data-studio-panel]')) return;
      if ('studio' in btn.dataset) {
        const area = btn.closest<HTMLElement>('[data-gallery-colour]')!, c = d.colours.find(x => x.id === area.dataset.galleryColour);
        if (!c?.original) return;
        const send = async (url: string, file: Blob) => { const res = await fetch(url, { method: 'POST', body: file }); const body = await res.json(); if (!res.ok) throw Error(body.error); return body as { id?: string }; };
        toggleStudio(area, {
          photo: privateURL(c.original), ref: state.record.reference, pattern: d.pattern, family: d.family, type: d.type, widthCm: d.widthCm, name: c.name, ready: () => keepEdits(),
          // each picture is uploaded with its copies and gate numbers (the server gives it the version digit 9 and checks the gate
          // again), then one call makes the set the colour's pictures (POST /studio), or the uploads are discarded
          upload: async (file, kind, qa, bolt) => (await send(path + '/photos?' + new URLSearchParams({ kind, variant: c.id, studio: '1', qa: JSON.stringify(qa), ...(bolt ? { source: bolt } : {}) }), file)).id!,
          rendition: async (photo, size, file) => { await send(path + '/photos/' + photo + '/renditions?size=' + size, file); },
          switchTo: async (bolt, models) => { await api(path + '/studio', { method: 'POST', body: { colour: c.id, original: bolt, models } }, true); },
          discard: async photos => { await api(path + '/studio', { method: 'POST', body: { discard: photos } }, true); },
          todo: async () => (await api<{ marked?: boolean }>(path + '/review', { method: 'POST', body: { photo: c.original, studio: 'todo' } }, true)).marked !== false,
          done: text => { galleryStatus.textContent = text; dispatchEvent(new HashChangeEvent('hashchange')); },
        });
        return;
      }
      btn.disabled = true;
      try {
        if (!(await keepEdits())) return;
        if (btn.dataset.review) await api(path + '/review', { method: 'POST', body: { photo: btn.dataset.photo, state: btn.dataset.review } }, true);
        if ('generate' in btn.dataset) {
          const area = btn.closest<HTMLElement>('[data-gallery-colour]')!;
          galleryStatus.textContent = loc('Generating one image…', 'Génération d’une image…');
          await api(path + '/generate', { method: 'POST', body: { id: crypto.randomUUID(), variant: area.dataset.galleryColour, kind: area.querySelector<HTMLSelectElement>('[data-kind]')!.value } }, true);
        }
        dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (e) { galleryStatus.textContent = errorText(e); }
      finally { btn.disabled = false; }
    });
    gallery.addEventListener('change', async e => {
      const input = e.target as HTMLInputElement;
      if (!input.matches('[data-upload]') || !input.files?.[0]) return;
      const area = input.closest<HTMLElement>('[data-gallery-colour]')!, url = URL.createObjectURL(input.files[0]);
      try {
        if (!(await keepEdits())) { input.value = ''; return; }
        await upload(path, await crop(url), area.querySelector<HTMLSelectElement>('[data-kind]')!.value, area.dataset.galleryColour); dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (e) { galleryStatus.textContent = errorText(e); }
      finally { URL.revokeObjectURL(url); }
    });
  } };
}
