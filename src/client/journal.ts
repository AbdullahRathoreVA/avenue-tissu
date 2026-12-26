// The Journal's buy boxes (src/journal/render.ts, lengths precomputed): colourway, size, one tap to the basket.
// Garment chips (fix round 4): one garment per reader, links carry ?g=. Kept under 2.5 KB gzipped (tests/journal.test.ts T-B7). Without it the form opens the fabric's page.
import { meterFormat } from '../core/money.ts';
import { cart, intl, loadT, LS, toast, track } from './store.ts';
import { topUp } from '../core/cut.ts';

const fmtLen = (cm: number) => meterFormat(intl()).format(cm / 100);
const fmtEur = (minor: number) => new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(minor / 100);
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const gl = (v: string) => (a: HTMLAnchorElement) => { const u = new URL(a.href); u.searchParams.set('g', v); a.href = u.href; };

function wire(form: HTMLFormElement) {
  const box = form.closest<HTMLElement>('.j-buy') || form, size = form.querySelector<HTMLSelectElement>('[data-jsize]');
  const q = <T extends Element = HTMLElement>(s: string) => box.querySelector<T>(s);
  const chip = () => form.querySelector<HTMLInputElement>('input[name="v"]:checked');
  const gc = () => form.querySelector<HTMLInputElement>('input[name="jg"]:checked');
  const cm = () => Number(gc()?.dataset.cms?.split(',')[size?.selectedIndex || 0] || size?.selectedOptions[0]?.dataset.cm || form.querySelector<HTMLInputElement>('[data-jcm]')?.value || 0);
  const ppm = () => Number(chip()?.dataset.ppm || form.dataset.ppm || 0);
  function show() {
    const c = chip(), len = cm(), btn = q<HTMLButtonElement>('[data-jadd]'), g = gc();
    if (g) {
      q('.j-buy-for')!.textContent = g.dataset.for!;
      if (size) size.parentElement!.hidden = g.value === 'skirt';
      form.querySelector<HTMLInputElement>('input[name="g"]')!.value = g.value;
      box.querySelectorAll<HTMLAnchorElement>('a[data-jp]').forEach(gl(g.value));
    }
    const lenEl = q('[data-jlen]'), amtEl = q('[data-jamt]'), ppmEl = q('[data-jppm]'), cmEl = form.querySelector<HTMLInputElement>('[data-jcm]');
    if (lenEl) lenEl.textContent = fmtLen(len);
    if (amtEl) amtEl.textContent = fmtEur(Math.round(ppm() * len / 100));
    if (ppmEl) ppmEl.textContent = fmtEur(ppm());
    if (cmEl) cmEl.value = String(len);
    // the Studio's top-up rule (fix round 3): « Mettre » up to the length, « Ajouter encore » only secondary
    const plan = topUp(inCart(), len), d = form.dataset;
    if (btn) {
      btn.textContent = ((plan.mode === 'set' ? d.tplSet : plan.mode === 'more' ? d.tplMore : d.tpl) || d.tpl || '{len}').replace('{len}', fmtLen(len));
      btn.disabled = !c;
      btn.classList.toggle('btn-primary', plan.mode !== 'more'); btn.classList.toggle('btn-ghost', plan.mode === 'more');
    }
    const out = q('[data-jout]');
    if (out) out.hidden = !!c;
    have();
  }
  // already in the basket (fix round 1)
  const inCart = () => { const c = chip(); return c ? cart.all().filter(x => x.variantId === c.value).reduce((n, x) => n + x.qty, 0) : 0; };
  function have() {
    const el = form.querySelector<HTMLElement>('[data-jhave]'), n = inCart();
    if (!el) return;
    el.hidden = !n;
    el.textContent = n ? (form.dataset.tplHave || '{len}').replace('{len}', fmtLen(n)) : '';
  }
  function pictures(c: HTMLInputElement) {
    const d = c.dataset;
    for (const [k, src, set, alt] of [['model', d.model, d.modelSet, d.altModel], ['photo', d.photo, d.photoSet, d.altPhoto]] as const) {
      const img = q<HTMLImageElement>(`[data-jimg="${k}"]`);
      if (!img || !src) continue;
      if (set) img.srcset = set; else img.removeAttribute('srcset');
      img.src = src;
      if (k === 'photo' && alt) img.alt = alt;
    }
    const col = q('[data-jcol]');
    if (col && d.name) col.textContent = d.name;
    if (d.href) box.querySelectorAll<HTMLAnchorElement>('a[data-jp]').forEach(a => { a.href = d.href!; });
  }
  // the size remembered by the shop (key 'sew')
  const sew = LS.get<{ g?: string; size?: string; jg?: number } | null>('sew', null);
  if (size && sew?.size && SIZES.includes(sew.size)) size.value = sew.size;
  const was = sew?.jg && form.querySelector<HTMLInputElement>(`input[name="jg"][value="${sew.g}"]`);
  // the garment chosen earlier: every fabric and Studio link of the article carries it (re-test 4, S4-10)
  if (was) { was.checked = true; document.querySelectorAll<HTMLAnchorElement>('a[data-jp],a[data-jg]').forEach(gl(sew!.g!)); }
  form.addEventListener('change', e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (el.name === 'v') pictures(el as HTMLInputElement);
    if (el === size) LS.set('sew', { ...LS.get('sew', {}), size: size.value });
    if (el.name === 'jg') {
      LS.set('sew', { ...LS.get('sew', {}), g: el.value, jg: 1 });
      document.querySelectorAll<HTMLInputElement>(`input[name="jg"][value="${el.value}"]`).forEach(i => { if (i !== el) { i.checked = true; i.form?.dispatchEvent(new Event('jhave')); } });
      document.querySelectorAll<HTMLAnchorElement>('a[data-jp],a[data-jg]').forEach(gl(el.value));
    }
    show();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const c = chip(), len = cm(), pid = form.dataset.pid;
    if (!c || !pid || !len) return;
    const n = inCart(), plan = topUp(n, len), added = plan.total - n;
    if (plan.mode === 'set') cart.set({ productId: pid, variantId: c.value, qty: plan.total, split: plan.total > Number(c.dataset.max || Infinity) });
    else cart.add({ productId: pid, variantId: c.value, qty: len, split: len > Number(c.dataset.max || Infinity) }, 'm');
    track('add_to_cart', { ids: [c.dataset.sku || c.value], valueMinor: Math.round(ppm() * added / 100), currency: 'EUR', items: [{ id: c.dataset.sku || c.value, quantity: added / 100 }] }, form.dataset.name || pid);
    const t = await loadT(), tplTotal = form.dataset.tplTotal, total = inCart();
    toast(`${t('pdp.added')} · ${tplTotal && total !== added ? tplTotal.replace('{len}', fmtLen(total)) : fmtLen(added)}`, form.dataset.cart ? { href: form.dataset.cart, label: t('cart.title') } : undefined);
    show();
  });
  form.addEventListener('jhave', show);
  show();
}
document.querySelectorAll<HTMLFormElement>('form[data-jbuy]').forEach(wire);
// the basket changed elsewhere: every box says it again
const again = () => document.querySelectorAll<HTMLFormElement>('form[data-jbuy]').forEach(f => f.dispatchEvent(new Event('jhave')));
document.addEventListener('linore:cart', again);
addEventListener('storage', e => { if (e.key === 'linore.cart') again(); });
