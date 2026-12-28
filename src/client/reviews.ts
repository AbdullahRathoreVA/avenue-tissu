// Client reviews on a fabric page: the section is drawn by client/reviews-view.ts (the reviews the owner published, with
// the shop's replies, « Avis sur invitation » and "Verified buyer" only when the server says so, each review's dates, a
// tag on a review the shop copied in, sample reviews apart and counted nowhere, and how reviews are collected: Code de
// la consommation L111-7-2 and D111-17); this file puts it under the fabric and sends the form. A new review waits for
// the owner's check; nothing is ever invented. A link e-mailed after delivery (#review=…) opens the form and lets the
// server mark the review as invited and verified.
import { esc, intl, lang, loadT } from './store.ts';
import { BRAND } from '../config/brand.ts';
import { reviewsHtml, type ReviewData } from './reviews-view.ts';
import { path } from '../config/routes.ts';

type T = Awaited<ReturnType<typeof loadT>>;

function productId(): Promise<string> {
  const read = () => { const f = document.querySelector<HTMLFormElement>('[data-buy]'); try { return f ? String(JSON.parse(f.dataset.product || '{}').id || '') : ''; } catch { return ''; } };
  return new Promise(resolve => {
    const now = read();
    if (now) return resolve(now);
    // pages drawn in the browser (a fabric added after the last build) get their form a moment later
    const mo = new MutationObserver(() => { const id = read(); if (id) { mo.disconnect(); resolve(id); } });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { mo.disconnect(); resolve(''); }, 15_000);
  });
}

export async function mount() {
  const id = await productId();
  if (!id || document.getElementById('reviews')) return;
  const [t, data] = await Promise.all([loadT(), fetch(`/api/reviews?product=${encodeURIComponent(id)}&lang=${lang()}`).then(r => r.ok ? r.json() as Promise<ReviewData> : null).catch(() => null)]);
  if (!data) return; // no server here (static preview): no reviews block rather than an empty promise
  const anchor = document.querySelector('[data-buy]')!.closest('.pdp') || document.querySelector('[data-buy]')!.closest('section');
  if (!anchor) return;
  const token = /(?:^|[#&])review=([A-Za-z0-9_-]{20,60})/.exec(location.hash)?.[1] || '';
  const el = document.createElement('section');
  el.className = 'wrap section reviews'; el.id = 'reviews'; el.setAttribute('aria-labelledby', 'rv-h');
  el.innerHTML = reviewsHtml(data, t, { intl: intl(), token, email: BRAND.email, allUrl: path(lang(), 'reviews') });
  anchor.after(el);
  wire(el, t, () => id, token);
  if (token) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
}

/** The reviews page: every published review, and the form to write one about any fabric or about the shop. */
export async function mountAll() {
  const box = document.querySelector<HTMLElement>('[data-all-reviews]');
  if (!box) return;
  const [t, data] = await Promise.all([loadT(), fetch(`/api/reviews/all?lang=${lang()}`).then(r => r.ok ? r.json() as Promise<ReviewData> : null).catch(() => null)]);
  if (!data) { box.innerHTML = `<p class="rv-none">${esc(t('rvp.offline'))}</p>`; return; }
  box.innerHTML = reviewsHtml(data, t, { intl: intl(), token: '', email: BRAND.email, all: true, fabrics: data.fabrics || [] });
  const form = box.querySelector<HTMLFormElement>('#rv-form')!;
  wire(box, t, () => String(new FormData(form).get('product') || ''), '');
}

/** The form under the reviews: open it, check it, send it for the owner's check. */
function wire(el: HTMLElement, t: T, productOf: () => string, token: string) {
  const form = el.querySelector<HTMLFormElement>('#rv-form')!, open = el.querySelector<HTMLButtonElement>('[data-rv-open]')!, msg = el.querySelector<HTMLElement>('.rv-msg')!;
  const show = () => { form.hidden = false; open.setAttribute('aria-expanded', 'true'); open.hidden = true; };
  open.addEventListener('click', () => { show(); form.querySelector<HTMLInputElement>('input[name=rating]')?.focus(); });
  if (token) show();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(form), rating = Number(f.get('rating') || 0), body = String(f.get('body') || '').trim(), name = String(f.get('name') || '').trim();
    const product = productOf();
    if (!product) { msg.textContent = t('rv.needFabric'); return; }
    if (!rating) { msg.textContent = t('rv.needRating'); return; }
    if (!name) { msg.textContent = t('rv.needName'); return; }
    if (body.length < 10) { msg.textContent = t('rv.short'); return; }
    const button = form.querySelector<HTMLButtonElement>('button')!;
    button.disabled = true; msg.textContent = '';
    try {
      // the month of experience the customer chose (none with an invite link: the server takes the delivery month)
      const r = await fetch('/api/reviews', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ product, rating, name, body, lang: lang(), token, month: token ? '' : String(f.get('month') || ''), website: String(f.get('website') || '') }) });
      const j = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) { msg.textContent = j.error === 'no contact details or links' ? t('rv.noContact') : t('rv.err'); button.disabled = false; return; }
      form.innerHTML = `<p class="rv-thanks">${esc(t('rv.thanks'))}</p>`;
      if (token) history.replaceState(null, '', location.pathname + location.search);
    } catch { msg.textContent = t('rv.err'); button.disabled = false; }
  });
}
