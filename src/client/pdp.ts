// Product page: colourways, length in whole metres (1 m to the shop's longest cut) with live total, continuous-piece rule,
// add to basket. The garment, size and metre estimate live in the 3D Studio since 4 Dec 2026 (Owner's list).
// Real fabrics (and samples with model images) have a picture gallery: the model first, the real photo one tap away.
import { cart, intl, lang, loadT, toast, track, catalog, esc } from './store.ts';
import { LOOK_MS } from '../core/tracking.ts';

/** Once this page has been in view for LOOK_MS in all (time in another tab does not count), one step: the owner's phone
 * may hear of it (worker/visits.ts lookAlert). The step goes through track(), so only with consent, never from a team device. */
function lookTimer(done: () => void) {
  let left = LOOK_MS, from = -1, t = 0, sent = false;
  const tick = () => {
    clearTimeout(t);
    if (from >= 0) { left -= performance.now() - from; from = -1; }
    if (sent || document.visibilityState !== 'visible') return;
    if (left <= 0) { sent = true; document.removeEventListener('visibilitychange', tick); done(); return; }
    from = performance.now(); t = window.setTimeout(tick, left);
  };
  document.addEventListener('visibilitychange', tick);
  tick();
}
import { colourState } from '../core/i18n.ts';
import { checkQty, lineTotal, meterFormat } from '../core/money.ts';
import { maxCutCm, wholeMetres, topUp } from '../core/cut.ts';
import { current as shopNow } from './shop-state.ts';
import type { PublicVariant, ProductPublic } from '../core/types.ts';

type V = { id: string; sku: string; colour: string; maxCm: number; totalCm?: number; stock: string; cn?: string; priceMinor?: number; media?: PublicVariant['media'] };
interface P { id: string; unit: 'm' | 'piece'; priceMinor: number; widthCm?: number; incCm: number; minCm: number; name: string; real?: boolean; cover?: 'model' | 'photo'; variants: V[] }
/** The product page's structured data priced like the shop today: each colour's offer (its url ends in ?v=<colour>) at the
 * price the server charges it, in or out of the Déstockage (core/clearance.ts). Sales keep their own module (sale-now.ts). */
function dstLd(e: { priceMinor: number; variants: { id: string; priceMinor?: number }[] }) {
  document.querySelectorAll<HTMLScriptElement>('script[type="application/ld+json"]').forEach(sc => {
    let j: unknown;
    try { j = JSON.parse(sc.textContent || ''); } catch { return; }
    let changed = false;
    const walk = (o: unknown) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const r = o as Record<string, unknown>;
      const vid = r['@type'] === 'Offer' && typeof r.url === 'string' ? /[?&]v=([a-z0-9-]+)/.exec(r.url)?.[1] : undefined;
      if (vid && typeof r.price === 'string') {
        const v = e.variants.find(x => x.id === vid), price = ((v?.priceMinor ?? e.priceMinor) / 100).toFixed(2);
        if (r.price !== price) { r.price = price; changed = true; }
        const ps = r.priceSpecification as Record<string, unknown> | undefined;
        if (ps && typeof ps.price === 'string') ps.price = price;
      }
      Object.values(r).forEach(walk);
    };
    walk(j);
    if (changed) sc.textContent = JSON.stringify(j);
  });
}
export async function init() {
  const form = document.querySelector<HTMLFormElement>('[data-buy]');
  if (!form || form.dataset.ready) return;
  form.dataset.ready = '1';
  // a tap on « Ajouter » before the words and the catalogue are loaded is kept, and done as soon as the page can
  let early = false;
  const hold = (e: Event) => { e.preventDefault(); early = true; };
  form.addEventListener('submit', hold);
  const t = await loadT();
  const p = JSON.parse(form.dataset.product!) as P;
  // the colour a link asked for (?v=: a colour card, a search result, the Blog, the band of rolls) is shown at once, before
  // the offers are fetched (up to 3 s), so the fabric's first colour does not stay on screen meanwhile (Owner's colour cards,
  // 17 Dec 2026: opening a colour is the usual way in now); the rest of the change (price, item number, stock, links) follows
  // below with the 'change' handler. It is shown even when « Épuisé », with its stock line (release check of 11 Dec 2026).
  const pre = new URLSearchParams(location.search).get('v') || '';
  const galRoot = document.querySelector<HTMLElement>('[data-gallery]');
  // the close view's colours (each with its own tile) and the width for « Ma coupe » (fabric by the metre only)
  const more = () => ({ colours: p.variants.map(v => ({ id: v.id, name: (v as V).cn || t(`cn.${v.colour}`), out: v.stock === 'out', tile: ((v as unknown as PublicVariant).media || []).find(m => m.kind === 'photo' && m.tile)?.tile || null })),
    width: p.unit === 'm' && p.widthCm ? { text: lang() === 'ar' ? `${p.widthCm} سم` : `${p.widthCm} cm`, cm: p.widthCm } : undefined,
    // the colour's longest continuous piece, live (the stock refresh below updates maxCm): past it « Ma coupe » shows the break
    longest: (id: string) => (p.variants.find(v => v.id === id) as V | undefined)?.maxCm ?? 0 });
  const gal = galRoot ? (await import('./gallery.ts')).gallery(galRoot, { t, name: p.name, real: !!p.real, cover: p.cover, more }) : null;
  {
    const r = pre ? form.querySelector<HTMLInputElement>(`input[name=variant][value="${CSS.escape(pre)}"]`) : null, v = r && p.variants.find(x => x.id === pre);
    if (r && v && !r.checked) {
      r.checked = true;
      gal?.show(v as unknown as PublicVariant & { cn?: string });
      const name = v.cn || t(`cn.${v.colour}`);
      form.querySelector('[data-colour-name]')!.textContent = name;
      { const pos = form.querySelector('[data-colour-pos] bdi'); if (pos) pos.textContent = `${p.variants.indexOf(v) + 1} / ${p.variants.length}`; }
      document.querySelectorAll('[data-colour-head]').forEach(e => { e.textContent = name; });
    }
  }
  // 3D try-on (WS6, tryon-pdp.ts): "See it in 3D" buttons and the dress form in the picture frame
  const tryon = import('./tryon-pdp.ts').then(m => { m.init(form, p as never, t); return m; });
  const say = (k: string) => { const add = form.querySelector<HTMLButtonElement>('[data-add]'); form.querySelector('[data-soon]')?.remove(); form.querySelector('[data-stock]')?.insertAdjacentHTML('afterend', `<p class="note soon" data-soon>${esc(t(k))}</p>`); if (add) add.disabled = true; form.dataset.blocked = '1'; };
  // the demo back office of this browser may have marked this fabric finished or back soon since the page was built
  if (localStorage.getItem('linore.db')) void catalog().then(c => {
    const now = c.products.find(x => x.id === (p as unknown as { id: string }).id);
    if (!now) say('pdp.gone'); else if ((now as unknown as { comingBack?: boolean }).comingBack) { say('pdp.soon.text'); const st = form.querySelector<HTMLElement>('[data-stock]')!; st.textContent = t('pdp.stock.soon'); st.hidden = false; }
  });
  // a real fabric the owner withdrew, or a colour he marked « Épuisé » or sells again, after this page was baked: below
  // an offer that started or ended since the page was built, or one made in the admin: same rule as the basket
  try {
    const [{ loadOffers, localDay }, { effective }, t0] = await Promise.all([import('./offers.ts'), import('../core/offers.ts'), loadT()]);
    const e = effective(p as unknown as ProductPublic, await loadOffers(), localDay()) as unknown as P;
    // the Déstockage (core/clearance.ts) may price chosen colours only: each colour takes the price the server will charge
    const vp = (x: { variants: { id: string; priceMinor?: number }[] }) => JSON.stringify(x.variants.map(v => v.priceMinor ?? null));
    const dst = (e as unknown as { clearance?: { minor: number; colours?: string[] } }).clearance, wasDst = !!document.querySelector('.buy-dst');
    if (e.priceMinor !== p.priceMinor || vp(e) !== vp(p) || !!dst !== wasDst || (dst && (e.compareAtMinor || 0) !== (Number(document.querySelector('.buy-price s .price')?.getAttribute('data-eur')) || 0))) {
      Object.assign(p, { priceMinor: e.priceMinor, compareAtMinor: e.compareAtMinor, offer: e.offer, normalMinor: (e as unknown as { normalMinor?: number }).normalMinor, priceUntil: (e as unknown as { priceUntil?: string }).priceUntil });
      for (const v of p.variants) { const ev = e.variants.find(x => x.id === v.id); if (ev?.priceMinor !== undefined) v.priceMinor = ev.priceMinor; else delete v.priceMinor; }
      const ph = (m2: number, unit = '') => `<bdi><span class="price" data-eur="${m2}"${unit ? ` data-unit="${unit}"` : ''}></span>${unit ? `<span class="unit">${t0(unit === 'm' ? 'card.perm' : 'card.piece')}</span>` : ''}</bdi>`;
      const bp = document.querySelector('.buy-price');
      // the fabric page keeps its width line after the price
      const width = bp?.querySelector('.pdp-width')?.outerHTML || '';
      const pct = e.offer?.id === 'destockage' ? e.offer.pct : e.compareAtMinor ? Math.round(100 - (e.priceMinor * 100) / e.compareAtMinor) : 0;
      if (bp) bp.innerHTML = `${ph(e.priceMinor, p.unit)}${e.compareAtMinor ? ` <s class="was">${ph(e.compareAtMinor)}</s> <span class="badge badge-offer">−${pct} %</span><small class="omnibus">${t0('card.was')}</small>` : ''}${width}`;
      document.querySelector('.buy-dst')?.remove();
      if (bp && dst) bp.insertAdjacentHTML('afterend', `<p class="buy-dst"><span class="badge badge-dst">${t0('dst.name')}</span> ${dst.colours ? t0('dst.some', { n: String(dst.colours.length) }) : t0('dst.pdp')}</p>`);
      // and the structured data says the price the server charges each colour (put in or taken out since the page was built)
      if (dst || wasDst) dstLd(e);
      (await import('./site.ts')).refreshPrices();
    }
  } catch { /* keep the printed price */ }
  const qtyIn = form.querySelector<HTMLInputElement>('#qty')!, img = document.getElementById('pdp-img') as HTMLImageElement | null;
  // the colour's own name (typed by the owner for the real fabrics) and its own price, when it has one
  const cn = (v: V) => v.cn || t(`cn.${v.colour}`), unitPrice = (v: V) => v.priceMinor ?? p.priceMinor;
  let shownPrice = unitPrice(variant0());
  // a colour in Déstockage chosen by default shows its own price at once
  if (shownPrice !== p.priceMinor) { for (const el of document.querySelectorAll<HTMLElement>('.buy-price > bdi .price')) el.dataset.eur = String(shownPrice); void import('./site.ts').then(m => m.refreshPrices()); }
  function variant0() { return p.variants.find(v => v.id === (form.querySelector('input[name=variant]:checked') as HTMLInputElement)?.value) || p.variants[0]; }
  const split = form.querySelector<HTMLInputElement>('input[name=split]');
  const fmt = new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' });
  const len = (cm: number) => meterFormat(intl()).format(cm / 100);
  const variant = () => p.variants.find(v => v.id === (form.querySelector('input[name=variant]:checked') as HTMLInputElement)?.value) || p.variants[0];
  const readQty = () => p.unit === 'm' ? Math.round(parseFloat(qtyIn.value.replace(',', '.')) * 100) : Math.round(Number(qtyIn.value));
  const writeQty = (q: number) => { qtyIn.value = p.unit === 'm' ? String(Math.round(q / 100)) : String(q); };
  // the owners' longest cut, live (they may lower the 30 m in the admin after this page was built)
  const cutMax = () => maxCutCm(shopNow()?.maxMetres);
  const rule = form.querySelector<HTMLElement>('[data-rule]');
  if (rule && shopNow()?.maxMetres) rule.textContent = t('pdp.rule', { max: String(cutMax() / 100) });
  let lastTotal = -1, lastShip = -1, shipCountry = '';
  // the ticket's delivery rows (contract C2): drawn only once the owners confirmed the delivery prices, with the same
  // functions as the server; until then the sentence « les frais de port dépendent du poids » stays and no figure shows
  const tBox = form.querySelector<HTMLElement>('[data-ticket-delivery]'), tNote = form.querySelector<HTMLElement>('[data-ticket-note]');
  let ship: { draw: (q: number, total: number) => void } | null = null;
  if (tBox) void (async () => {
    const DS = await import('./delivery-shop.ts'), cfg = await DS.shopDelivery();
    // before the owners confirm their prices the same table is drawn as an estimate (the basket does the same), so the
    // visitor sees postage and days before the basket; the note under it says it is an estimate
    const estimate = cfg.confirmed !== true;
    if (estimate && tNote) tNote.textContent = t('at.estNote');
    const [words, AD, A] = await Promise.all([DS.deliveryWords(), import('../core/atelier-delivery.ts'), import('../core/atelier.ts')]);
    let parcel: { unit: 'm' | 'piece'; widthCm?: number; gsm?: number; weightGm?: number } = { unit: p.unit };
    try { parcel = JSON.parse(tBox.dataset.parcel || '') || parcel; } catch { /* the default weight per metre */ }
    ship = { draw: (q, total) => {
      const html = total > 0 ? AD.ticketDelivery({ estimate, lines: [A.parcelLine(parcel, q, total)], subtotalMinor: total, country: DS.country(), cfg, day: DS.today(), lang: lang() as 'fr', words, extra: parcel, stepCm: p.incCm || 10, id: 'pdp-country' }) : '';
      tBox.innerHTML = html; if (tNote) tNote.hidden = !!html && !estimate;
      // the line under the add button says the same postage, read from the ticket just drawn (one function, one number)
      const line = form.querySelector<HTMLElement>('[data-trust-ship]'), post = tBox.querySelector('[data-t-postage]'), where = tBox.querySelector<HTMLSelectElement>('[data-t-country]')?.selectedOptions[0]?.textContent;
      if (line) line.innerHTML = post && where ? `${esc(where)}${lang() === 'ar' ? '، ' : ', '}${post.innerHTML}${estimate ? ` (${esc(t('pdp.trust.est'))})` : ''}` : esc(t('pdp.deliveryText'));
    } };
    tBox.addEventListener('change', e => { const s = e.target as HTMLSelectElement; if (s.matches('[data-t-country]')) DS.setCountry(s.value); });
    document.addEventListener('linore:country', () => update());
    lastShip = -1; // the first update ran before the table arrived
    update();
  })().catch(() => {});
  /** the length asked against what this colourway already has in the basket (fabric only; a piece is always added) */
  const plannedAdd = () => {
    const v = variant(), q = readQty(), have = p.unit === 'm' ? cart.all().filter(l => l.variantId === v.id).reduce((n, l) => n + l.qty, 0) : 0;
    return { have, ...(have && Number.isFinite(q) && q > 0 ? topUp(have, q) : { mode: 'add' as const, total: q }) };
  };
  const update = () => {
    const v = variant(), q = readQty(), max = p.unit === 'piece' ? (v.totalCm ?? v.maxCm) : Math.min(cutMax(), split?.checked ? (v.totalCm ?? v.maxCm) : v.maxCm);
    const chk = checkQty(p, q, max);
    const total = Number.isFinite(q) && q > 0 ? lineTotal(unitPrice(v), p.unit, q) : 0;
    // the amount is everywhere it is decided: the ticket, the button and the bar at the bottom of a phone
    for (const tot of document.querySelectorAll<HTMLElement>('[data-total] .price, [data-add-amt] .price, [data-bb-amt] .price')) { tot.dataset.eur = String(total); tot.textContent = fmt.format(total / 100); }
    if (total !== lastShip || shipCountry !== document.cookie) { lastShip = total; shipCountry = document.cookie; ship?.draw(q, total); }
    if (p.unit === 'm' && Number.isFinite(q) && q > 0) {
      const txt = len(q);
      document.querySelectorAll<HTMLElement>('[data-ticket-len] .num, [data-bb-len] .num').forEach(e => { e.textContent = txt; });
    }
    if (total !== lastTotal) { lastTotal = total; void import('./site.ts').then(m => m.refreshPrices()); }
    const nocont = form.querySelector<HTMLElement>('[data-nocont]');
    if (nocont) { const show = p.unit === 'm' && !split?.checked && q > v.maxCm && q <= (v.totalCm ?? 0); nocont.hidden = !show; nocont.textContent = show ? t('pdp.noCont', { len: len(q), max: len(v.maxCm) }) : '';
      // "several pieces" is offered when it is the answer to the warning above (or already chosen), not as one more control before the button
      const box = form.querySelector<HTMLElement>('[data-split]'); if (box) box.hidden = !(show || split?.checked); }
    const add = form.querySelector<HTMLButtonElement>('[data-add]')!;
    add.disabled = !chk.ok || v.stock === 'out' || !!form.dataset.blocked;
    // what of this colourway is already in the basket, and the Studio's top-up rule (re-test 4, S4-7: 3 m from the Blog,
    // then « Ajouter au panier » with 1 m made 4 m without a word): « Mettre 4 m », « Ajouter encore 1 m »
    const plan = plannedAdd(), hv = form.querySelector<HTMLElement>('[data-have]');
    if (hv) { hv.hidden = !plan.have; hv.textContent = plan.have ? t('st.have', { len: len(plan.have) }) : ''; }
    const word = plan.mode === 'set' ? t('st.set', { len: len(q) }) : plan.mode === 'more' ? t('st.more', { len: len(q) }) : t('pdp.add');
    const lbl = add.querySelector<HTMLElement>('span:not(.add-amt)'), bb = document.querySelector<HTMLElement>('[data-buybar-add]');
    if (lbl && lbl.textContent !== word) lbl.textContent = word;
    if (bb && bb.textContent !== word) bb.textContent = word;
    for (const b of [add, bb]) { b?.classList.toggle('btn-primary', plan.mode !== 'more'); b?.classList.toggle('btn-ghost', plan.mode === 'more'); }
    qtyIn.setAttribute('aria-invalid', String(!chk.ok));
    return chk;
  };
  // a colour under the mouse is tried on the 3D bolt before it is chosen (23 Dec 2026): the bolt takes that colour's own
  // cloth and the note on it names the colour; leaving the colours puts the chosen one back. Mouse only: a finger chooses.
  const colours = form.querySelector<HTMLElement>('fieldset.colours');
  const tileOf = (v: V) => ((v as unknown as PublicVariant).media || []).find(m => m.kind === 'photo' && m.tile)?.tile || null;
  colours?.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const id = (e.target as Element).closest('label')?.querySelector<HTMLInputElement>('input[name=variant]')?.value, v = id ? p.variants.find(x => x.id === id) : null, tile = v && v !== variant() ? tileOf(v) : null;
    gal?.preview(tile, tile && v ? cn(v) : '');
  });
  colours?.addEventListener('pointerleave', () => gal?.preview(null));
  // know before you add: the means of payment, named only while card payment is really live (the shop's state says so), from
  // the one list of means (config/payment-means.ts); and the returns line opens the returns text in place
  { const pay = form.querySelector<HTMLElement>('[data-trust-pay]');
    if (pay) void Promise.all([import('./shop-state.ts'), import('../config/payment-means.ts')]).then(async ([m, pm]) => {
      const s = (await m.liveState()) || m.current();
      if (!(s as { pay?: boolean } | null)?.pay) return;
      pay.innerHTML = `<b>${esc(t('co.payment'))}${lang() === 'fr' ? ' : ' : ': '}</b>${esc(t('pdp.trust.pay', { means: pm.payMeans(lang() as 'fr') }))}`; pay.hidden = false;
    }).catch(() => undefined);
    form.addEventListener('click', e => {
      const a = (e.target as Element).closest('[data-trust-returns]'), d = document.getElementById('pdp-returns') as HTMLDetailsElement | null;
      if (!a || !d) return;
      e.preventDefault(); d.open = true; d.querySelector('summary')?.focus(); d.scrollIntoView({ block: 'nearest' });
    }); }
  // a finger: press a colour for its bubble, slide across the colours to try them on the roll, lift to choose
  // (client/colour-try.ts, loaded at an idle moment; a plain tap needs none of it)
  if (colours?.querySelector('.sw-loupe')) {
    const stage = galRoot?.querySelector<HTMLElement>('.rg-stage');
    const start = () => void Promise.all([import('./colour-try.ts'), import('./tier.ts')]).then(([m, tr]) => m.colourTry(colours, {
      preview(id) { const v = id ? p.variants.find(x => x.id === id) : null, tile = v ? tileOf(v) : null; gal?.preview(tile, tile && v ? cn(v) : ''); },
      canTry() { if (!gal || !stage || tr.tier() !== 'gl' || !tr.moves()) return false; const r = stage.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= r.height / 2; },
    })).catch(() => undefined);
    (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback?.(start, { timeout: 3000 }) ?? setTimeout(start, 800);
  }
  form.addEventListener('change', e => {
    const el = e.target as HTMLInputElement;
    if (el.name === 'variant') {
      const v = variant();
      if (gal) gal.show(v as unknown as PublicVariant & { cn?: string });
      else if (img) { img.src = `/img/sw/${v.id}.svg`; img.alt = `${p.name}, ${cn(v)}`; }
      form.querySelector('[data-colour-name]')!.textContent = cn(v);
      { const pos = form.querySelector('[data-colour-pos] bdi'); if (pos) pos.textContent = `${p.variants.indexOf(v) + 1} / ${p.variants.length}`; }
      document.querySelectorAll('[data-colour-head]').forEach(e => { e.textContent = cn(v); });
      if (unitPrice(v) !== shownPrice) {
        shownPrice = unitPrice(v);
        for (const el of document.querySelectorAll<HTMLElement>('.buy-price .price')) el.dataset.eur = String(shownPrice);
        void import('./site.ts').then(m => m.refreshPrices());
      }
      const sku = document.querySelector('[data-sku]'); if (sku) sku.textContent = v.sku.replace(/^lsv-/i, 'AT-');
      { // a real fabric names only « Épuisé » or « Bientôt de retour » (its rolls are not counted on the website)
        const back = (p as unknown as { comingBack?: boolean }).comingBack, key = back ? 'pdp.stock.soon' : form.dataset.real === undefined || v.stock === 'out' ? `pdp.stock.${v.stock}` : '';
        const st = form.querySelector<HTMLElement>('[data-stock]')!; st.textContent = key ? t(key) : ''; st.hidden = !key;
      }
      // only the colour changes in the address: the shell's ?id=, a garment, a language or a campaign tag stay
      { const q = new URLSearchParams(location.search); q.set('v', v.id); history.replaceState(null, '', `?${q}${location.hash}`); }
      // the other width's link (views/site.ts otherWidths) opens that width on the same colour
      for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-wmap]')) { const to = (JSON.parse(a.dataset.wmap || '{}') as Record<string, string>)[v.id], b = a.dataset.wbase || ''; a.href = to ? `${b}${b.includes('?') ? '&' : '?'}v=${to}` : b; }
      const ls = document.querySelector<HTMLAnchorElement>('[data-studio-link]');
      if (ls) ls.href = ls.href.replace(/([?&]f=)[^&#]*/, `$1${encodeURIComponent(v.id)}`);
      // a sample shown on a model keeps its 3D drape one tap away: the studio opens on the chosen colour
      const l3 = document.querySelector<HTMLAnchorElement>('[data-3d-link]');
      if (l3) l3.href = l3.href.replace(/([?&]f=)[^&#]*/, `$1${encodeURIComponent(v.id)}`);
    }
    update();
  });
  qtyIn.addEventListener('input', update);
  // the basket changed (here, in another tab, from the advisor's cards): the block says it again
  document.addEventListener('linore:cart', () => { update(); });
  addEventListener('storage', e => { if (e.key === 'linore.cart') update(); });
  // a length typed as 1,5 or 0,8 becomes the whole metres the shop cuts (rounded up), within the longest cut
  qtyIn.addEventListener('change', () => { if (p.unit !== 'm') return; const q = readQty(), v = variant(); const w = wholeMetres(Number.isFinite(q) ? q : 100, Math.min(cutMax(), split?.checked ? (v.totalCm ?? v.maxCm) : v.maxCm) || cutMax()); if (w) { writeQty(w); update(); } });
  form.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(b => b.addEventListener('click', () => {
    const up = Number(b.dataset.step) > 0, min = p.unit === 'm' ? p.minCm : 1, cur = Number.isFinite(readQty()) ? readQty() : min;
    // fabric: one whole metre, never under 1 m
    const inc = p.incCm || 100, q = p.unit === 'm' ? (up ? Math.floor(cur / inc) * inc + inc : Math.max(min, Math.ceil(cur / inc) * inc - inc)) : Math.max(1, cur + (up ? 1 : -1));
    writeQty(p.unit === 'm' ? Math.min(q, Math.max(min, Math.floor(Math.min(cutMax(), split?.checked ? (variant().totalCm ?? variant().maxCm) : variant().maxCm) / inc) * inc)) : q); update();
  }));
  const add = () => {
    if (variant().stock === 'out') { toast(colourState(lang(), cn(variant()), t('pdp.stock.out'))); return; }
    const chk = update();
    if (!chk.ok) { toast(chk.code === 'max' ? t('pdp.noCont', { len: len(readQty()), max: len(Math.min(cutMax(), variant().maxCm)) }) : t('pdp.rule', { max: String(cutMax() / 100) })); qtyIn.focus(); return; }
    const v = variant(), q = readQty(), plan = plannedAdd(), added = plan.mode === 'set' ? plan.total - plan.have : q;
    if (plan.mode === 'set') cart.set({ productId: p.id, variantId: v.id, qty: plan.total, split: !!split?.checked });
    else cart.add({ productId: p.id, variantId: v.id, qty: q, split: !!split?.checked }, p.unit);
    track('add_to_cart', { ids: [v.sku], valueMinor: lineTotal(unitPrice(v), p.unit, added), currency: 'EUR', items: [{ id: v.sku, quantity: p.unit === 'm' ? added / 100 : added }] }, p.name, { cm: p.unit === 'm' ? added : undefined, val: lineTotal(unitPrice(v), p.unit, added) });
    toast(plan.have ? `${t('pdp.added')} · ${t('st.total', { len: len(plan.mode === 'set' ? plan.total : plan.have + q) })}` : t('pdp.added'), { href: document.querySelector('.cart-btn')!.getAttribute('href')!, label: t('cart.title') });
    update();
  };
  // release 10 Dec 2026 (live overlay): the fabric as the owner has it now. Withdrawn: not orderable. A colour marked
  // « Épuisé » in the admin: its swatch is greyed, it cannot be added, the label says so; one sold again comes back.
  // Never a quantity: only « Épuisé » or orderable up to the longest cut. Fixer round: for every visitor (a basket already
  // used kept its own copy and skipped this), and never with data older than what the Worker patched into the page
  // (data-live-v): a copy from before a colour was marked « Épuisé » cannot bring it back.
  // the colour a link asked for (pre, above) stays even when it is « Épuisé », rather than silently replaced by another colour
  if (p.real) void import('./live-catalogue.ts').then(m => m.liveProduct(p.id)).then(r => {
    if (!r || r.version < Number(form.dataset.liveV || 0)) return;
    const now = r.product;
    if (now === null) { say('pdp.gone'); return; }
    for (const v of p.variants) {
      const n = now.variants.find(x => x.id === v.id), out = !n || n.stock === 'out';
      v.stock = out ? 'out' : n!.stock; v.maxCm = out ? 0 : n!.maxCm;
      const r = form.querySelector<HTMLInputElement>(`input[name=variant][value="${v.id}"]`);
      if (r) {
        r.disabled = out;
        const lab = r.closest('label'), name = out ? colourState(lang(), cn(v), t('pdp.stock.out')) : cn(v), sr = lab?.querySelector('.sr');
        lab?.classList.toggle('sw-out', out); lab?.querySelector('span[title]')?.setAttribute('title', name); if (sr) sr.textContent = name;
      }
    }
    // the colour shown may just have been marked « Épuisé »: the first one still orderable is chosen instead, unless the
    // visitor came for that very colour (it stays, with « Épuisé » under it)
    const chosen = form.querySelector<HTMLInputElement>('input[name=variant]:checked');
    if (chosen?.disabled && chosen.value !== pre) { const next = form.querySelector<HTMLInputElement>('input[name=variant]:not(:disabled)'); if (next) { next.checked = true; next.dispatchEvent(new Event('change', { bubbles: true })); } }
    const v = variant(), st = form.querySelector<HTMLElement>('[data-stock]');
    if (st && !(p as unknown as { comingBack?: boolean }).comingBack) { st.textContent = v.stock === 'out' ? t('pdp.stock.out') : ''; st.hidden = v.stock !== 'out'; }
    update();
  }).catch(() => undefined);
  form.removeEventListener('submit', hold);
  form.addEventListener('submit', e => { e.preventDefault(); add(); });
  form.dataset.bound = '1';
  if (early) add();
  document.querySelector('[data-buybar-add]')?.addEventListener('click', add);
  // arriving with a garment (the home panel's « Choisir ma longueur »): the Studio link opens on it
  const gIn = new URLSearchParams(location.search).get('g'), sl = document.querySelector<HTMLAnchorElement>('[data-studio-link]');
  if (sl && gIn && /^[a-z]{3,10}$/.test(gIn)) sl.href += `&g=${gIn}`;
  const radio = pre && form.querySelector<HTMLInputElement>(`input[name=variant][value="${CSS.escape(pre)}"]`);
  if (radio) { radio.checked = true; form.dispatchEvent(new Event('change')); radio.dispatchEvent(new Event('change', { bubbles: true })); }
  update();
  // gallery views of the drawn samples: flat, draped look, macro, 10 cm scale (the picture gallery has none)
  const main = document.querySelector('.main-img');
  if (!main) { stickyBar(); track('view_item', { ids: [variant().sku], valueMinor: unitPrice(variant()), currency: 'EUR' }, p.name, { p: p.id, c: variant().id }); lookTimer(() => track('view_item_30s', {}, p.name, { p: p.id, c: variant().id })); return; }
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    main.classList.remove('drape-view', 'macro', 'scale-view', 'drape', 'show3d');
    if (b.dataset.view === 'drape') void show3d();
    if (b.dataset.view === 'macro') main.classList.add('macro');
    if (b.dataset.view === 'scale') main.classList.add('scale-view');
  }));
  // the 3D view: the dress form wearing this fabric (tryon-pdp.ts, which also follows the colour swatches);
  // a fabric without one, or a device without WebGL, keeps the drawn draped look
  async function show3d() {
    main.classList.add('show3d');
    if (!await (await tryon).inline(main as HTMLElement).catch(() => false)) { main.classList.remove('show3d'); main.classList.add('drape-view'); }
  }
  const mat = (p as { material?: string }).material;
  if (mat !== 'notions' && mat !== 'home' && (await import('./tier.ts')).tier() === 'gl' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const auto3d = () => setTimeout(() => { const b = document.querySelector<HTMLButtonElement>('[data-view="drape"]'); if (b && document.querySelector('[data-view="flat"]')?.classList.contains('on')) b.click(); }, 900);
    if (document.readyState === 'complete') auto3d(); else addEventListener('load', auto3d, { once: true });
  }
  stickyBar();
  track('view_item', { ids: [variant().sku], valueMinor: p.priceMinor, currency: 'EUR' }, p.name, { p: p.id, c: variant().id });
  lookTimer(() => track('view_item_30s', {}, p.name, { p: p.id, c: variant().id }));
  // the sticky buy bar: on phones while the main button is off screen, on wide screens once the whole buy block has left
  // the screen; and never while it would cover a working part of the buy block (colours, length, delivery ticket, add
  // button), whatever the screen (fix round 1: at 1440 x 900 and at 200 % zoom it covered the delivery total and country),
  // nor the row of buttons under the gallery's picture (owner's screen recording, 12 Dec 2026: on a phone the bar sat over
  // « Inspiration couture », the 3D button and the full-screen button; the gallery keeps its full 4:5 frame)
  function stickyBar() {
    const bar = document.querySelector<HTMLElement>('[data-buybar]'), btn = form!.querySelector('[data-add]');
    if (!bar || !btn || !('IntersectionObserver' in window)) return;
    const wide = matchMedia('(min-width: 960px)');
    const parts = [...form!.querySelectorAll<HTMLElement>('.colours, .qty, .at-ticket, .buy-actions, .pdp-studio'), ...document.querySelectorAll<HTMLElement>('[data-gallery] .rg-bar')];
    let btnIn = true, formIn = true, raf = 0, last: DOMRect | null = null;
    // where the bar sits: measured once shown, and before that (or after a resize) measured without drawing it; it was a
    // 100 px guess until 12 Dec 2026, which reached the gallery's row on a 414 x 896 phone and took the bar away for nothing
    const band = () => {
      if (!last?.width) {
        const off = bar.hidden;
        if (off) { bar.style.visibility = 'hidden'; bar.hidden = false; }
        last = bar.getBoundingClientRect();
        if (off) { bar.hidden = true; bar.style.visibility = ''; }
      }
      return last.width ? last : new DOMRect(wide.matches ? innerWidth - 504 : 0, innerHeight - 100, wide.matches ? 504 : innerWidth, 100);
    };
    const covers = () => { const b = band(); return parts.some(el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left; }); };
    const set = () => {
      raf = 0;
      const hide = (wide.matches ? formIn : btnIn) || covers();
      bar.hidden = hide;
      if (!hide) last = bar.getBoundingClientRect();
      document.body.classList.toggle('has-buybar', !bar.hidden);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(set); };
    new IntersectionObserver(([en]) => { btnIn = en.isIntersecting; queue(); }).observe(btn);
    new IntersectionObserver(([en]) => { formIn = en.isIntersecting; queue(); }).observe(form!);
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', () => { last = null; queue(); });
    wide.addEventListener('change', () => { last = null; queue(); });
    // the page settling after the first look (fonts, the price note above the gallery) moves the row without a scroll
    if ('ResizeObserver' in window) new ResizeObserver(queue).observe(document.body);
  }
}
