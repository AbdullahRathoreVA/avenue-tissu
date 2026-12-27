// Studio 3D (WS6): the dress form of tryon3d.ts wearing every clothing fabric of the shop, the real fabrics first and
// then the sample fabrics while the owner shows them. When nobody touches it, the form changes into the next fabric
// every few seconds (the owner's heroSeconds, 12 by default); a touch, a key or a click holds it for a while. There is
// no pause button anywhere (owner, 4 Dec 2026). It also waits while the tab is hidden, the stage is off screen or a
// dialog is open. Reduced motion: it does not change by itself. Fix round 3 (re-test 2): it never runs when the page is
// opened on a fabric (?f=), stops for good at the visitor's first choice, and waits while « Mon métrage » shows the line
// naming the fabric and colourway, its length and price or the button that adds them; its heading alone, which every
// desktop window shows under the form, does not hold it (core/studio-show.ts buyInView, 5 Dec 2026).
// « Mon métrage » (Owner's list, 4 Dec 2026): under the form, the garment and the size give the metres this fabric takes,
// in whole metres rounded up, and one tap adds them to the basket. Picking a garment dresses the form in it when it can.
import { meterFormat } from '../core/money.ts';
import { loadT, lang, cart, toast, track, intl } from './store.ts';
import { maxCutCm, wholeMetres, topUp } from '../core/cut.ts';
import { current as shopNow } from './shop-state.ts';
import { buyInView, mayAdvance, pinnedBy } from '../core/studio-show.ts';
import { mountTryOn, TRYON_LABELS, type TryOn, type TryOnFabric } from './tryon3d.ts';
import type { TryOnItem } from '../core/tryon.ts';
import { tier } from './tier.ts';

const HOLD_MS = 20000, BUY_HOLD_MS = 300000;
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
/** what the dress form can wear for a garment (core/atelier.ts FORM_GARMENT): nothing for trousers */
const FORM_G: Record<string, 'dress' | 'set' | 'shirt'> = { dress: 'dress', skirt: 'set', blouse: 'shirt' };
type Buy = { w: number; cm: Record<string, number[]>; v: Record<string, { max: number; tot: number; st: string; pr: number }> };
type Item = TryOnItem & { sample?: boolean };

/** The owner's live switches (GET /api/shop-state, shared contract): samples shown or not, seconds per fabric; the
 *  copy baked with the pages (/data/shop-state.json) when the server cannot answer (static preview). */
async function shopState(): Promise<{ samplesOnShop?: boolean; heroSeconds?: number } | null> {
  for (const u of ['/api/shop-state', '/data/shop-state.json']) {
    try { const r = await fetch(u, { headers: { accept: 'application/json' } }); if (r.ok) return await r.json(); } catch { /* next */ }
  }
  return null;
}

export async function init() {
  const host = document.querySelector<HTMLElement>('[data-studio3d]'), nav = document.querySelector<HTMLElement>('.s3-pick'), raw = document.getElementById('studio3d-data');
  if (!host || !nav || !raw || host.dataset.ready) return;
  host.dataset.ready = '1';
  const [t, state] = await Promise.all([loadT(), shopState()]);
  let items = ((JSON.parse(raw.textContent || '{}') as { items?: Item[] }).items || []).filter(x => x.variants?.length);
  const real = items.filter(x => x.real);
  // samples switched off since the last build: the list keeps the real fabrics only (never an empty studio)
  if (state?.samplesOnShop === false && real.length) { items = real; nav.querySelectorAll('[data-sample]').forEach(e => e.remove()); }
  const seconds = typeof state?.heroSeconds === 'number' && state.heroSeconds >= 5 && state.heroSeconds <= 30 ? Math.round(state.heroSeconds) : 12;
  if (!items.length) return;

  const pre = new URLSearchParams(location.search).get('f');
  let idx = Math.max(0, items.findIndex(x => x.id === pre || x.variants.some(v => v.id === pre)));
  let variantId = items[idx].variants.find(v => v.id === pre)?.id || items[idx].variants[0].id;
  const fabric = (x: Item, startId?: string): TryOnFabric => ({ title: x.title, sheen: x.sheen, ...(x.cloth ? { cloth: x.cloth } : {}), startId, variants: x.variants });

  // controls added to the viewer's side panel: the fabric's own page (no pause button: owner, 4 Dec 2026)
  const side = document.createElement('div'); side.className = 's3-side';
  side.innerHTML = `<a class="btn btn-ghost s3-go" data-go></a>`;
  const go = side.querySelector<HTMLAnchorElement>('[data-go]')!;
  const cards = () => [...nav.querySelectorAll<HTMLAnchorElement>('a[data-fabric]')];
  const mark = () => {
    const x = items[idx];
    cards().forEach(a => { if (a.dataset.fabric === x.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    go.href = `${x.href}?v=${encodeURIComponent(variantId)}`; go.textContent = t('tryon.see');
  };

  // the slideshow: one step every `seconds` while idle, visible and allowed to move
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const playing = !reduce && items.length > 1;
  let holdUntil = 0, timer = 0, seen = true, pinned = pinnedBy(pre, items), view: TryOn | null = null, onFabric = () => {};
  // what « Mon métrage » says about the fabric, measured when a step is due (the block is redrawn for each fabric)
  const buySeen = () => buyInView([...document.querySelectorAll<HTMLElement>('[data-s3-buy] [data-s3-what], [data-s3-buy] [data-s3-est], [data-s3-buy] [data-s3-add]')].map(e => e.getBoundingClientRect()),
    document.documentElement.clientWidth, document.documentElement.clientHeight);
  const schedule = () => { clearTimeout(timer); if (playing) timer = window.setTimeout(step, Math.max(seconds * 1000, holdUntil - Date.now())); };
  const step = () => {
    if (!playing || pinned) return;
    if (!mayAdvance({ playing, pinned, buySeen: buySeen(), stageSeen: seen, hidden: document.hidden, dialog: document.documentElement.classList.contains('tryon-open'), holdUntil, now: Date.now() })) return schedule();
    choose((idx + 1) % items.length, false); schedule();
  };
  const hold = () => { holdUntil = Date.now() + HOLD_MS; schedule(); };
  const choose = (i: number, user: boolean, vid?: string) => {
    idx = i; variantId = vid && items[i].variants.some(v => v.id === vid) ? vid : items[i].variants[0].id;
    view?.setFabric(fabric(items[i], variantId)); mark(); onFabric();
    if (user) { pinned = true; hold(); history.replaceState(null, '', `?f=${encodeURIComponent(variantId)}`); }
  };

  // the page's own picture stays in the stage until the 3D is ready
  const pic = host.querySelector<HTMLImageElement>('.s3-poster'), poster = pic ? { src: pic.getAttribute('src') || '', idea: pic.dataset.idea === '1' } : undefined;
  view = mountTryOn(host, {
    // a weak device (client/tier.ts): the fabric's picture, no WebGL asked for
    ...fabric(items[idx], variantId), lang: lang(), side, onInteract: hold, poster, still: tier() === 'still',
    labels: Object.fromEntries(TRYON_LABELS.map(k => [k, t(`tryon.${k}`)])),
    onVariant: id => { variantId = id; pinned = true; mark(); onFabric(); history.replaceState(null, '', `?f=${encodeURIComponent(id)}`); },
  });
  host.classList.add('on');
  mark(); schedule();
  const buyBox = document.querySelector<HTMLElement>('[data-s3-buy]');
  if (buyBox) {
    let buy: Record<string, Buy> = {};
    try { buy = JSON.parse(document.getElementById('studio-buy')?.textContent || '{}'); } catch { /* no block */ }
    // each colour as the shop sells it now (client/sale-now.ts fabricsNow, the basket's own catalogue): the price the basket
    // and the server charge (a sale, the Christmas price or a Déstockage started or ended since this build), the normal
    // price crossed out only while the shop shows one, and « Épuisé » for a colour sold out or withdrawn since then (release
    // check of 11 Dec 2026: the Studio kept the baked price and could add a sold-out colour)
    void import('./sale-now.ts').then(m => m.fabricsNow()).then(now => {
      for (const [id, b] of Object.entries(buy)) for (const [vid, v] of Object.entries(b.v) as [string, Buy['v'][string] & { was?: number; off?: number }][]) {
        const x = now(id, vid);
        if (!x) continue;
        Object.assign(v, { pr: x.pr, was: x.was, off: x.off, max: x.max, tot: x.tot, st: x.out ? 'out' : v.st === 'out' ? 'in' : v.st });
      }
      text();
    }).catch(() => undefined);
    const remembered = (() => { try { return JSON.parse(localStorage.getItem('linore.sew') || '{}') as { g?: string; size?: string }; } catch { return {}; } })();
    let g = new URLSearchParams(location.search).get('g') || remembered.g || 'dress', size = SIZES.includes(remembered.size as never) ? remembered.size! : 'M', drawnFor = '';
    const money = (m: number) => `<span class="price" data-eur="${m}">${new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(m / 100)}</span>`;
    const metres = (cm: number) => meterFormat(intl(), 0).format(cm / 100);
    const width = (cm: number) => new Intl.NumberFormat(intl(), { style: 'unit', unit: 'centimeter' }).format(cm);
    const cutMax = () => maxCutCm(shopNow()?.maxMetres ?? Number(buyBox.dataset.cutmax) / 100);
    const sum = () => {
      const x = items[idx], b = buy[x.id], v = b?.v[variantId];
      if (!b || !v) return null;
      const gs = Object.keys(b.cm), gg = gs.includes(g) ? g : gs[0];
      const want = gg ? b.cm[gg]?.[SIZES.indexOf(size as never)] || 100 : 100, most = Math.min(cutMax(), v.max);
      const cm = v.st === 'out' ? 0 : wholeMetres(want, most);
      return { x, b, v, gs, gg, want, cm, capped: cm > 0 && wholeMetres(want) > cm };
    };
    // what of this colourway is already in the basket: said before the tap, and the tap never adds on top without a word
    const have = () => cart.all().filter(l => l.variantId === variantId).reduce((n, l) => n + l.qty, 0);
    const text = () => {
      const s = sum(), est = buyBox.querySelector<HTMLElement>('[data-s3-est]'), add = buyBox.querySelector<HTMLButtonElement>('[data-s3-add]'), cap = buyBox.querySelector<HTMLElement>('[data-s3-cap]'), hv = buyBox.querySelector<HTMLElement>('[data-s3-have]'), what = buyBox.querySelector<HTMLElement>('[data-s3-what]');
      if (!s || !est || !add || !cap || !hv) return;
      // the fabric and colourway the button adds, named (« Cerises · Bleu »)
      const vName = s.x.variants.find(v => v.id === variantId)?.name || '';
      if (what) what.textContent = vName ? `${s.x.title} · ${vName}` : s.x.title;
      add.dataset.variant = variantId;
      const n = have(), plan = topUp(n, s.cm);
      hv.hidden = !n; hv.textContent = n ? t('st.have', { len: metres(n) }) : '';
      const len = metres(s.cm || s.want);
      const was = (s.v as { was?: number; off?: number }), amt = `${money(Math.round(s.v.pr * (s.cm || 0) / 100))}${was.was ? ` <s class="was">${money(Math.round(was.was * (s.cm || 0) / 100))}</s> <span class="badge badge-offer">−${was.off} %</span>` : ''}`;
      est.innerHTML = s.gg ? `${t('at.forGarment', { garment: t(`at.g.${s.gg}`), size, len })} · ${amt}` : `${len} · ${amt}`;
      add.classList.toggle('btn-primary', plan.mode !== 'more'); add.classList.toggle('btn-ghost', plan.mode === 'more');
      add.disabled = !s.cm; add.textContent = !s.cm ? t('pdp.stock.out') : t(plan.mode === 'set' ? 'st.set' : plan.mode === 'more' ? 'st.more' : 'st.add', { len: metres(s.cm) });
      cap.hidden = !s.capped; cap.textContent = s.capped ? t('st.capped', { len: metres(s.cm) }) : '';
      void import('./site.ts').then(m => m.refreshPrices()).catch(() => undefined);
    };
    const draw = () => {
      const s = sum();
      if (!s) { buyBox.hidden = true; return; }
      buyBox.hidden = false;
      if (drawnFor !== s.x.id) {
        drawnFor = s.x.id;
        const chip = (name: string, value: string, label: string, on: boolean) => `<label class="chip"><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}><span>${label}</span></label>`;
        buyBox.innerHTML = `<h2 id="s3-buy-h">${t('st.buyH')}</h2><p class="s3-what" data-s3-what></p>`
          + (s.gs.length ? `<div class="chips" role="radiogroup" aria-label="${t('at.ideal')}">${s.gs.map(x => chip('s3g', x, t(`at.g.${x}`), x === s.gg)).join('')}</div>`
          + `<div class="chips at-sizes" role="radiogroup" aria-label="${t('at.size')}">${SIZES.map(z => chip('s3s', z, z, z === size)).join('')}</div>` : '')
          + `<p class="s3-est" data-s3-est aria-live="polite"></p><p class="help warn" data-s3-cap hidden></p><p class="s3-have" data-s3-have aria-live="polite" hidden></p>`
          + `<button type="button" class="btn btn-primary btn-wide" data-s3-add></button>`
          + `<p class="note">${t('st.round', { w: width(s.b.w) })}</p>`;
      }
      text();
    };
    buyBox.addEventListener('change', e => {
      const el = e.target as HTMLInputElement;
      if (el.name === 's3g') { g = el.value; if (FORM_G[g]) view?.setGarment(FORM_G[g]); }
      if (el.name === 's3s') size = el.value;
      try { localStorage.setItem('linore.sew', JSON.stringify({ g, size })); } catch { /* private mode */ }
      text();
    });
    buyBox.addEventListener('click', e => {
      if (!(e.target as Element).closest('[data-s3-add]')) return;
      const s = sum(); if (!s || !s.cm) return;
      const n = have(), plan = topUp(n, s.cm), added = plan.total - n;
      if (plan.mode === 'set') cart.set({ productId: s.x.id, variantId, qty: plan.total, split: false });
      else cart.add({ productId: s.x.id, variantId, qty: s.cm, split: false }, 'm');
      track('add_to_cart', { ids: [variantId], valueMinor: Math.round(s.v.pr * added / 100), currency: 'EUR', items: [{ id: variantId, quantity: added / 100 }] }, s.x.title, { cm: added, val: Math.round(s.v.pr * added / 100), g: s.gg, s: size });
      toast(`${t('pdp.added')} · ${t('st.total', { len: metres(plan.total) })}`, { href: document.querySelector('.cart-btn')?.getAttribute('href') || `/${lang()}/`, label: t('cart.title') });
      text();
    });
    // a hand or the keyboard in « Mon métrage » is a choice: the form keeps this fabric; and while the block's fabric line,
    // length and price or button are on screen the slideshow waits (step, buySeen), so the fabric the block names is the
    // one its button adds
    const choice = () => { pinned = true; holdUntil = Date.now() + BUY_HOLD_MS; schedule(); };
    for (const ev of ['pointerdown', 'focusin', 'keydown', 'change']) buyBox.addEventListener(ev, choice, { passive: true });
    if (FORM_G[g]) view?.setGarment(FORM_G[g]);
    onFabric = draw; draw();
    // the basket changed (this button, another tab, the advisor): the note and the button say it again
    document.addEventListener('linore:cart', text);
    addEventListener('storage', e => { if (e.key === 'linore.cart') text(); });
  }

  nav.addEventListener('click', e => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-fabric]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e as MouseEvent).button) return;
    const i = items.findIndex(x => x.id === a.dataset.fabric); if (i < 0) return;
    e.preventDefault(); choose(i, true);
    // back to the form, which may be above the list on a phone
    const r = host.getBoundingClientRect();
    if (r.bottom < 80 || r.top > innerHeight - 80) host.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  });
  // a hand or the keyboard inside the studio holds the slideshow
  for (const ev of ['pointerdown', 'focusin', 'keydown', 'wheel']) host.addEventListener(ev, hold, { passive: true });
  new IntersectionObserver(([en]) => { seen = en.isIntersecting; }).observe(host);
}
