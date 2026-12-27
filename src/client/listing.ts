// Faceted filters on server-rendered cards: combinable, counted, visible, removable, kept in the URL.
import { loadT } from './store.ts';
import { starFirst } from '../core/shop-settings.ts';
import { leadFirst } from '../core/fabric-family.ts';
import { current, onShop } from './shop-state.ts';

const FACETS = ['mat', 'col', 'pat', 'use', 'w', 'st', 'op', 'season'];
export async function init() {
  const form = document.querySelector<HTMLFormElement>('[data-filters]')!;
  let cards = [...document.querySelectorAll<HTMLElement>('.results .card')];
  const grid = document.querySelector('.results .grid')!;
  // designs the owner published or withdrew after the last bake (live overlay): asked now, applied when the answer comes
  const overlay = import('./live-catalogue.ts').then(m => m.overlayListing(grid)).catch(() => false);
  const t = await loadT();
  // "Recommended" (the page's own order): the owner's starred fabrics first (WS1b, client/shop-state.ts). The page already
  // shows them first by CSS before any script runs, so putting the cards themselves in that order moves nothing on screen.
  let natural = [...cards], rank = (_el: HTMLElement) => 0;
  // the in-season families first (velours in winter and at Christmas, the owner's order per season): the page was built
  // in the order of its build day; a season that changed since (26 Dec, 1 March) or the owner's new order applies here
  // a colour card also stands for the same colour in the fabric's other widths (data-also, views/site.ts listingItems): the
  // star of Popeline 150 cm brings the poplin colour cards first even when they are led by 110 cm (review of 18 Dec 2026)
  const starId = (el: HTMLElement, star: readonly string[]) => [el.dataset.id || '', ...(el.dataset.also || '').split(' ')].find(id => id && star.includes(id)) || el.dataset.id || '';
  const recommended = () => { const star = current()?.star || []; return starFirst(leadFirst(natural, el => el.dataset.fam || '', current()?.lead || []).map(el => ({ id: starId(el, star), el })), star).map(x => x.el).sort((a, b) => rank(a) - rank(b)); };
  let original = recommended();
  const q = new URLSearchParams(location.search);
  const offre = q.get('offre') || '';
  const { applyOffers, loadOffers } = await import('./offers.ts');
  await applyOffers();
  if (offre) {
    const c = (await loadOffers()).find(x => x.id === offre), l = document.documentElement.lang as 'fr';
    if (c) { const [{ offerLabel }, t] = await Promise.all([import('../core/offers.ts'), loadT()]), h = document.querySelector('.list-head h1'); if (h) h.textContent = offerLabel(c, l, t); document.title = `${h?.textContent} · Avenue Tissu`; }
    const f = c?.featured || [];
    rank = el => (f.includes(el.dataset.id!) ? f.indexOf(el.dataset.id!) : 99);
    original = recommended();
  }
  // the owner switched the sample fabrics off: their cards leave the results and the counts at once
  const samplesOff = () => document.documentElement.classList.contains('no-samples');
  const sel: Record<string, Set<string>> = Object.fromEntries(FACETS.map(f => [f, new Set(q.getAll(f).flatMap(v => v.split(',')).filter(Boolean))]));
  // home "find my fabric" form sends use, feel and price
  const feel = q.get('feel') || '', price = q.get('price') || '';
  const [pmin, pmaxQ] = price.split('-').map(x => (x ? Number(x) : NaN));
  let pmax = Number(q.get('pmax')) || (Number.isFinite(pmaxQ) ? pmaxQ : 5000), stock = q.get('stock') === '1';
  const weightOf = (gsm: number) => (gsm < 130 ? 'light' : gsm <= 250 ? 'medium' : 'heavy');
  const val = (c: HTMLElement, f: string): string[] => {
    const d = c.dataset;
    switch (f) {
      case 'mat': return d.matAs ? [d.matAs, d.mat!] : [d.mat!]; case 'col': return d.col!.split(' '); case 'pat': return [d.pat!]; case 'use': return d.uses!.split(' ');
      case 'w': return Number(d.gsm) ? [weightOf(Number(d.gsm))] : []; case 'st': return [d.st!]; case 'op': return [d.op!]; case 'season': return d.season!.split(' ');
    }
    return [];
  };
  // a fact the owner has not stated (empty on real fabrics) never counts as a match
  const drape = (c: HTMLElement) => Number(c.dataset.drape) || 0;
  const feelOk = (c: HTMLElement) => !feel || (feel === 'flowy' ? drape(c) >= 4 : feel === 'crisp' ? drape(c) > 0 && drape(c) <= 2 : feel === 'stretch' ? c.dataset.st === '1' : feel === 'warm' ? Number(c.dataset.gsm) >= 250 || (!c.dataset.real && c.dataset.season!.includes('winter')) : true);
  const passes = (c: HTMLElement, skip?: string) => !c.dataset.gone && !(c.dataset.sample && samplesOff()) && FACETS.every(f => f === skip || !sel[f].size || val(c, f).some(v => sel[f].has(v)))
    && (!offre || c.dataset.offer === offre) && Number(c.dataset.price) <= pmax && (!Number.isFinite(pmin) || Number(c.dataset.price) >= pmin) && (!stock || c.dataset.stock !== 'out') && feelOk(c);
  const apply = () => {
    let n = 0;
    for (const c of cards) { const ok = passes(c); c.hidden = !ok; if (ok) n++; }
    for (const el of form.querySelectorAll<HTMLElement>('[data-count]')) {
      const [f, v] = el.dataset.count!.split(':');
      el.textContent = `(${cards.filter(c => passes(c, f) && val(c, f).includes(v)).length})`;
    }
    for (const inp of form.querySelectorAll<HTMLInputElement>('input[type=checkbox][name]')) if (FACETS.includes(inp.name)) inp.checked = sel[inp.name].has(inp.value);
    const out = form.querySelector<HTMLOutputElement>('[data-pmax]')!, range = form.querySelector<HTMLInputElement>('input[name=pmax]')!;
    range.value = String(pmax); out.textContent = pmax >= 5000 ? '' : `≤ ${new Intl.NumberFormat(document.documentElement.lang, { style: 'currency', currency: 'EUR' }).format(pmax / 100)}`;
    (form.querySelector('input[name=stock]') as HTMLInputElement).checked = stock;
    document.querySelector('[data-result-count]')!.textContent = n === 1 ? t('list.count1') : t('list.count', { n });
    form.querySelector('.filters-close')!.textContent = t('list.show', { n });
    (document.querySelector('[data-empty]') as HTMLElement).hidden = n > 0;
    const chips: string[] = [];
    for (const f of FACETS) for (const v of sel[f]) {
      const label = form.querySelector(`input[name="${f}"][value="${v}"]`)?.parentElement?.querySelector('span')?.textContent || v;
      chips.push(`<button type="button" data-unset="${f}:${v}" aria-label="${t('remove')}: ${label}">${label} ✕</button>`);
    }
    if (pmax < 5000) chips.push(`<button type="button" data-unset="pmax">${out.textContent} ✕</button>`);
    if (feel) chips.push(`<button type="button" data-unset="feel">${t(`feel.${feel}`)} ✕</button>`);
    document.querySelector('[data-applied]')!.innerHTML = chips.join('');
    const p = new URLSearchParams();
    for (const f of FACETS) if (sel[f].size) p.set(f, [...sel[f]].join(','));
    if (pmax < 5000) p.set('pmax', String(pmax));
    if (stock) p.set('stock', '1');
    if (feel) p.set('feel', feel);
    const sort = (document.querySelector('[data-sort]') as HTMLSelectElement).value;
    if (sort !== 'rel') p.set('sort', sort);
    history.replaceState(null, '', `${location.pathname}${p.toString() ? `?${p}` : ''}`);
  };
  const sortBy = (k: string) => {
    const by: Record<string, (a: HTMLElement, b: HTMLElement) => number> = {
      new: (a, b) => b.dataset.created!.localeCompare(a.dataset.created!), asc: (a, b) => Number(a.dataset.price) - Number(b.dataset.price),
      desc: (a, b) => Number(b.dataset.price) - Number(a.dataset.price), light: (a, b) => (Number(a.dataset.gsm) || 1e9) - (Number(b.dataset.gsm) || 1e9),
    };
    (k === 'rel' ? original : [...cards].sort(by[k])).forEach(c => grid.append(c));
  };
  if (q.get('use') && !q.getAll('use').some(x => x.includes(','))) sel.use = new Set([q.get('use')!]);
  // « Matière » names each material once (27 Dec 2026): a fabric stated as one material and shown as another (data-mat-as)
  // is found under the name it shows, and an older address that named the stated one opens that same box
  for (const v of [...sel.mat]) if (!form.querySelector(`input[name="mat"][value="${CSS.escape(v)}"]`)) { const as = cards.find(c => c.dataset.mat === v && c.dataset.matAs)?.dataset.matAs; sel.mat.delete(v); if (as) sel.mat.add(as); }
  form.addEventListener('change', e => {
    const el = e.target as HTMLInputElement;
    if (FACETS.includes(el.name)) { if (el.checked) sel[el.name].add(el.value); else sel[el.name].delete(el.value); }
    if (el.name === 'stock') stock = el.checked;
    apply();
  });
  form.querySelector<HTMLInputElement>('input[name=pmax]')!.addEventListener('input', e => { pmax = Number((e.target as HTMLInputElement).value); apply(); });
  document.querySelector('[data-applied]')!.addEventListener('click', e => {
    const k = (e.target as HTMLElement).dataset.unset;
    if (!k) return;
    if (k === 'pmax') pmax = 5000; else if (k === 'feel') location.search = ''; else { const [f, v] = k.split(':'); sel[f].delete(v); }
    apply();
  });
  document.querySelector('[data-clear]')?.addEventListener('click', () => { FACETS.forEach(f => sel[f].clear()); pmax = 5000; stock = false; apply(); });
  // the cards show the fabric itself (first, Owner's order of 10 Dec 2026), or worn (a colour is a box of the filters,
  // ticked by ?col= as well)
  document.querySelector('.list-head')?.parentElement?.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view]');
    if (b) setView(b.dataset.view === 'worn');
  });
  const setView = (worn: boolean) => {
    document.querySelector('.results')?.classList.toggle('view-worn', worn);
    document.querySelectorAll<HTMLElement>('[data-view]').forEach(x => x.setAttribute('aria-pressed', String((x.dataset.view === 'worn') === worn)));
    try { sessionStorage.setItem('linore.cardView', worn ? 'worn' : 'fabric'); } catch { /* private mode: the choice lasts for this page */ }
  };
  try { if (sessionStorage.getItem('linore.cardView') === 'worn' && document.querySelector('[data-view]')) setView(true); } catch { /* ignore */ }
  const sortSel = document.querySelector<HTMLSelectElement>('[data-sort]')!, slider = form.querySelector<HTMLInputElement>('input[name=pmax]')!;
  // What the visitor set before this script was ready (a slow line) is a choice too, newer than the address: the boxes
  // ticked join it, the price slider, « in stock » and the sort menu win. apply() used to undo them and leave the list
  // unfiltered (browser journeys 1 and 1b, 5 Dec 2026). Read here, after every value taken from the address (?use= above
  // included) and before the first apply(); nothing runs in between, so no early choice is lost.
  for (const b of form.querySelectorAll<HTMLInputElement>('input[type=checkbox][name]:checked')) if (FACETS.includes(b.name)) sel[b.name].add(b.value);
  if (slider.value !== slider.defaultValue) pmax = Number(slider.value);
  if (form.querySelector<HTMLInputElement>('input[name=stock]')?.checked) stock = true;
  const sortFirst = ([...sortSel.options].find(o => o.defaultSelected) || sortSel.options[0])?.value;
  sortSel.value = sortSel.value !== sortFirst ? sortSel.value : q.get('sort') || 'rel';
  if (sortSel.selectedIndex < 0) sortSel.selectedIndex = 0;   // a sort this list does not offer (by weight, while no fabric states one): the shop's own order
  sortSel.addEventListener('change', () => { sortBy(sortSel.value); apply(); });
  document.querySelector('.filters-open')?.addEventListener('click', () => { form.classList.add('open'); form.querySelector<HTMLElement>('input')?.focus(); });
  form.querySelector('.filters-close')!.addEventListener('click', () => form.classList.remove('open'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') form.classList.remove('open'); });
  sortBy(sortSel.value);
  // the cards are now in the order the CSS showed: the CSS order can step aside (sorting by price etc. works again)
  grid.classList.add('dom-ordered');
  apply();
  // a live change of the owner's switches: samples on or off apply at once; a new star order waits for the visitor's next
  // sort or the next page (moving cards under the visitor's eyes would be a layout shift)
  onShop(() => { original = recommended(); apply(); });
  if (await overlay) {
    // new cards join the relevance order right after the real fabrics, whatever sort is shown
    const now = [...grid.querySelectorAll<HTMLElement>('.card')], fresh = now.filter(c => !natural.includes(c));
    const at = natural.map(c => c.dataset.real || '').lastIndexOf('1') + 1;
    natural = [...natural.slice(0, at), ...fresh, ...natural.slice(at)];
    original = recommended();
    cards = now;
    sortBy(sortSel.value);
    apply();
  }
}
