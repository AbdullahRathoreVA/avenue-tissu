// Chat panel for Lina, the fabric advisor. The AI (server, /api/chat) answers anything in the customer's
// language; its product suggestions are ids checked against the catalogue and shown here with live prices.
// If the AI cannot answer (offline, local preview, quota), the rules-based advisor answers instead.
// Adding to the basket always asks first, inline (no blocking pop-up).
// Owner's point 11 (3 Dec 2026), the shop's side of docs/CONTRACT_CHAT.md: the conversation goes on across pages and
// visits (same anonymous chat id, kept 30 days on the device), the team's replies appear in this panel (the bridge of
// src/client/forms.ts, package A, when the build has it), and when the server says a person is needed or answering,
// the panel says so instead of suggesting a fabric.
import { meterFormat } from '../core/money.ts';
import { wholeMetres } from '../core/cut.ts';
import { lineThumb } from '../views/media.ts';
import { lang, intl, cart, catalog, productHref, loadT, toast, esc, LS } from './store.ts';
import { isProd } from './site-mode.ts';
import { answer, cardCm, garmentIn, lengthIn, type Memory } from '../core/concierge.ts';
import { makeT } from '../core/i18n.ts';
import type { Lang, ProductPublic } from '../core/types.ts';

let panel: HTMLElement | null = null, building = false, mem: Memory = { uses: [], materials: [] };
const LANG_SET = { fr: 1, en: 1, es: 1, de: 1, it: 1, ar: 1 };
// On phones the panel follows the visible screen (above the keyboard), so its header and close button never slide away.
const phone = () => innerWidth < 720;
function fit() {
  const vv = window.visualViewport;
  if (!panel || panel.hidden || !phone() || !vv) return;
  panel.style.top = `${vv.offsetTop}px`; panel.style.height = `${vv.height}px`; panel.style.bottom = 'auto';
  const log = panel.querySelector('.cg-log'); if (log) log.scrollTop = log.scrollHeight;
}
function show() { if (!panel) return; panel.hidden = false; document.documentElement.classList.add('cg-open'); fit(); }
function hide() { if (!panel) return; panel.hidden = true; document.documentElement.classList.remove('cg-open'); panel.style.top = panel.style.height = panel.style.bottom = ''; (document.querySelector('[data-concierge]') as HTMLElement | null)?.focus(); }
window.visualViewport?.addEventListener('resize', fit); window.visualViewport?.addEventListener('scroll', fit);
const history: { role: 'user' | 'assistant'; content: string }[] = [];
/** What the visitor wrote in this conversation, newest last: a chat card adds the metres of the garment named there (never 1 m for a dress). */
const asked = (q = '') => garmentIn(q) || lengthIn(q) ? q : [...history.filter(m => m.role === 'user').map(m => m.content), q].join(' ');
/** The fabric whose page the visitor is on: the product page's own data, else the colourway the address names (the 3D
 *  Studio's ?f=, a product page's ?v=). The rules advisor answers « ce tissu » about it (re-test 2, 4 Dec 2026). */
export function pageProduct(list: ProductPublic[]): ProductPublic | null {
  let id = '';
  try { id = String((JSON.parse(document.querySelector<HTMLElement>('form[data-buy][data-product]')?.dataset.product || '{}') as { id?: string }).id || ''); } catch { /* none */ }
  const u = new URLSearchParams(location.search), vid = u.get('v') || u.get('f') || '';
  return list.find(p => p.id === id) || (vid ? list.find(p => p.id === vid || p.variants.some(v => v.id === vid)) : undefined) || null;
}
const dicts = new Map<string, Record<string, string>>();
async function trFor(l: Lang) {
  if (!dicts.has('fr')) dicts.set('fr', (await import('../i18n/fr.js' as string)).default);
  if (!dicts.has(l)) dicts.set(l, (await import(`../i18n/${l}.js`)).default);
  return makeT(dicts.get(l)!, dicts.get('fr')!);
}
// the anonymous chat id: this tab's, else the one of a chat on this device in the last 30 days (the same key and shape as
// the bridge in src/client/forms.ts), else a new random one. It is the only key to the conversation on the server.
const KEEP = 'linore.chat.keep', KEEP_MS = 30 * 864e5, SID_RX = /^[A-Za-z0-9-]{8,40}$/;
const sid = () => {
  let s: string | null = null;
  try { s = sessionStorage.getItem('linore.sid'); } catch { /* blocked */ }
  if (!s) { try { const k = JSON.parse(localStorage.getItem(KEEP) || '{}') as { sid?: string; at?: number }; if (k.sid && SID_RX.test(k.sid) && Date.now() - (k.at || 0) < KEEP_MS) s = k.sid; } catch { /* none */ } }
  if (!s) s = crypto.randomUUID().slice(0, 18);
  try { sessionStorage.setItem('linore.sid', s); } catch { /* this page only */ }
  return s;
};
const keep = () => { try { localStorage.setItem(KEEP, JSON.stringify({ sid: sid(), at: Date.now() })); } catch { /* not kept */ } };
/** The team's replies in this panel: package A's bridge, when this build has it (body[data-forms]); nothing otherwise. */
export function bridge() {
  if (!document.body.hasAttribute('data-forms')) return Promise.resolve(null);
  return import('./forms.js' as string).then((m: { chatBridge?: () => void }) => { m.chatBridge?.(); return m; }).catch(() => null);
}
type Answer = { text: string; products: { id: string; cm?: number }[]; handoff?: boolean; person?: boolean; lang: Lang; engine: string };

/** The server's answer; `{ person: true }` alone when no model answered but the message was passed to a person. */
async function ai(q: string, extra: { image?: string; candidates?: string[] } = {}): Promise<Answer | { person: true } | null> {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(25000),
      body: JSON.stringify({ lang: lang(), page: location.pathname + location.search, sid: sid(), messages: [...history, { role: 'user', content: q }].slice(-8), ...extra }) });
    if (!r.ok) return null;
    const j = await r.json();
    if (j && j.fallback) return j.person ? { person: true } : null;
    return j && typeof j.text === 'string' ? j : null;
  } catch { return null; }
}

export async function open() {
  if (panel) { show(); if (!phone()) panel.querySelector<HTMLInputElement>('#cg-in')?.focus(); return; }
  if (building) return;
  building = true;
  // the bridge first: it brings back a returning visitor's chat id before this panel reads it
  await bridge();
  // only this page's language before showing; the other five load in the background for answers in other languages
  const [t, cat] = await Promise.all([loadT(), catalog(), trFor(lang())]);
  void Promise.all((['fr', 'en', 'es', 'de', 'it', 'ar'] as Lang[]).map(l => trFor(l).catch(() => null)));
  const tr = (l: Lang, k: string, v?: Record<string, string | number>) => makeT(dicts.get(l) || dicts.get(lang()) || dicts.get('fr')!, dicts.get('fr')!)(k, v);
  panel = document.createElement('section');
  panel.className = 'cg'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false'); panel.setAttribute('aria-labelledby', 'cg-title');
  panel.innerHTML = `<header class="cg-head"><span class="cg-avatar" aria-hidden="true">L</span><div><h2 id="cg-title">${esc(t('c.title'))}</h2><p>${esc(t('c.badge'))}</p></div><button type="button" class="icon-btn" data-close aria-label="${esc(t('close'))}">✕</button></header>
<div class="cg-log" aria-live="polite"></div><div class="cg-chips"></div><form class="cg-form"><label class="cg-photo" title="${esc(t('c.photo'))}"><span class="sr">${esc(t('c.photo'))}</span><input type="file" accept="image/*" data-photo hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></label><label class="sr" for="cg-in">${esc(t('c.ph'))}</label><input id="cg-in" autocomplete="off" enterkeyhint="send" placeholder="${esc(t('c.ph'))}" maxlength="500"><button class="btn btn-primary" type="submit">${esc(t('c.send'))}</button></form><p class="cg-note">${esc(t('c.privacy'))}</p>`;
  document.body.append(panel);
  const log = panel.querySelector('.cg-log')!, chips = panel.querySelector('.cg-chips')!, input = panel.querySelector<HTMLInputElement>('#cg-in')!, form = panel.querySelector('form')!;
  const fmt = (m: number) => new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(m / 100);
  const len = (cm: number, l: Lang) => meterFormat(l === 'ar' ? 'ar-u-nu-latn' : l).format(cm / 100);
  /** a width in the card's language: « 110 cm », « 110 سم » (re-test 2: the Arabic cards wrote a Latin « cm ») */
  const cmText = (cm: number, l: Lang) => new Intl.NumberFormat(l === 'ar' ? 'ar-u-nu-latn' : l, { style: 'unit', unit: 'centimeter' }).format(cm);
  const say = (html: string, who: 'me' | 'bot', dir?: string) => { const d = document.createElement('div'); d.className = `msg ${who}`; if (dir) d.dir = dir; d.innerHTML = html; log.append(d); log.scrollTop = log.scrollHeight; return d; };
  const setChips = (list: string[]) => { chips.innerHTML = list.map(c => `<button type="button">${esc(c)}</button>`).join(''); };
  const card = (p: ProductPublic, vId: string | undefined, cm: number, l: Lang) => {
    // fabric by the metre: whole metres on the card and in the basket, whatever an answer worked out (re-test 3)
    const qty = p.unit === 'm' ? wholeMetres(cm) || 100 : cm;
    const v = p.variants.find(y => y.id === vId) || p.variants.find(y => y.stock !== 'out') || p.variants[0];
    const rt = (k: string, x?: Record<string, string | number>) => tr(l, k, x);
    return `<div class="rec"><img src="${lineThumb(v)}" alt="" width="56" height="56"><div><a href="${productHref(cat, p.id)}">${esc(p.name[l] || p.name.fr)}</a><small>${fmt(p.priceMinor)}${p.unit === 'm' ? esc(rt('card.perm')) : ''}${p.compareAtMinor ? ` <s>${fmt(p.compareAtMinor)}</s>` : ''} · ${p.widthCm ? `${cmText(p.widthCm, l)} · ` : ''}${p.gsm ? `${p.gsm} g/m²` : ''}</small>
<button type="button" class="btn btn-ghost" data-add="${p.id}|${v.id}|${qty}">${esc(rt('c.add', { len: p.unit === 'm' ? len(qty, l) : `× ${qty}` }))}</button></div></div>`;
  };
  const record = (q: string, a: string, l: Lang, engine: string, products: string[]) => {
    // the live shop's server keeps the conversation (worker/chat.ts); only the demonstration copy lives in this browser
    if (!isProd()) {
      const all = LS.get<unknown[]>('chats', []);
      all.push({ at: new Date().toISOString(), sid: sid(), q, a, lang: l, engine, products });
      LS.set('chats', all.slice(-200));
    }
    keep();
  };
  const paras = (text: string) => text.split(/\n+/).map(p => `<p dir="auto">${esc(p)}</p>`).join('');
  const handoffBtn = (l: Lang, passed: boolean) => `<p><button type="button" class="btn btn-ghost" data-handoff>${esc(tr(l, passed ? 'c.leave' : 'c.handoff'))}</button></p>`;
  let busy = false;
  const ask = async (q: string) => {
    if (busy) return; busy = true;
    say(esc(q), 'me', 'auto');
    const typing = say('<span class="typing" aria-label="…"><i></i><i></i><i></i></span>', 'bot');
    const r = await ai(q);
    typing.remove();
    if (r && !('text' in r)) {
      // no model answered, but the server passed the message to the team: say so, never a fabric suggestion instead
      const text = tr(lang(), 'c.human');
      say(`${paras(text)}${handoffBtn(lang(), true)}`, 'bot').lang = lang();
      history.push({ role: 'user', content: q }, { role: 'assistant', content: text });
      record(q, text, lang(), 'person', []);
      void bridge();
    } else if (r) {
      // every card adds the length the server worked out for the conversation's garment and size (fix round 1)
      const recs = r.products.flatMap(x => { const p = cat.products.find(y => y.id === x.id); return p ? [card(p, undefined, x.cm || cardCm(p, asked(q)), r.lang)] : []; }).join('');
      // a person of the shop answers this conversation now (engine 'person'): their words come through the bridge
      const m = say(`${paras(r.text)}${recs ? `<div class="recs">${recs}</div>` : ''}${r.handoff && r.engine !== 'person' ? handoffBtn(r.lang, !!r.person) : ''}`, 'bot');
      m.lang = r.lang;
      if (r.engine === 'person') m.classList.add('cg-person');
      history.push({ role: 'user', content: q }, { role: 'assistant', content: r.text });
      record(q, r.text, r.lang, r.engine, r.products.map(p => p.id));
      if (r.person) void bridge();
    } else {
      // the delivery table the product page and the basket use, so a country's postage reads the same (re-test 4, S4-4)
      const dcfg = await import('./delivery-quote.ts').then(m => m.deliveryConfig()).catch(() => undefined);
      // the seller's answer (c.seller) carries no « no payment is taken yet » sentence in any build: the shop takes orders
      const a = answer(q, cat.products, tr, lang(), mem, pageProduct(cat.products), dcfg ? { cfg: dcfg, day: new Date().toISOString().slice(0, 10) } : undefined);
      mem = a.memory;
      const rt = (k: string, v?: Record<string, string | number>) => tr(a.lang, k, v);
      const recs = a.products.map(x => {
        const p = cat.products.find(y => y.id === x.id)!;
        const qty = a.estimate && a.estimate.productId === p.id ? a.estimate.cm : cardCm(p, asked(q));
        return card(p, x.variantId, qty, a.lang);
      }).join('');
      say(`${a.text.map(p => `<p>${esc(p)}</p>`).join('')}${recs ? `<div class="recs">${recs}</div>` : ''}${a.handoff ? `<p><button type="button" class="btn btn-ghost" data-handoff>${esc(rt('c.handoff'))}</button></p>` : ''}`, 'bot', a.lang === 'ar' ? 'rtl' : 'ltr').lang = a.lang;
      setChips(a.chips);
      history.push({ role: 'user', content: q }, { role: 'assistant', content: a.text.join(' ') });
      record(q, a.text.join(' '), a.lang, 'rules', a.products.map(p => p.id));
    }
    busy = false;
  };
  log.addEventListener('click', async e => {
    const el = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!el) return;
    const add = el.dataset.add;
    if (add) {
      const [pid, vid, qty] = add.split('|'), p = cat.products.find(x => x.id === pid)!;
      const l = (el.closest('.msg') as HTMLElement).lang as Lang || lang();
      const q = Number(qty), label = p.unit === 'm' ? len(q, l) : `× ${q}`;
      if (!el.classList.contains('confirm')) { el.classList.add('confirm'); el.textContent = tr(l, 'c.confirm', { len: label, name: p.name[l] || p.name.fr || pid }); return; }
      cart.add({ productId: pid, variantId: vid, qty: q, split: q > (p.variants.find(v => v.id === vid)?.maxCm || 0) }, p.unit);
      el.disabled = true; el.textContent = '✓';
      say(`<p>${esc(tr(l, 'c.added'))}</p>`, 'bot');
      toast(t('pdp.added'));
    }
    if (el.dataset.handoff !== undefined) {
      const f = document.createElement('form'); f.className = 'cg-handoff';
      f.innerHTML = `<label for="cg-mail">${esc(t('co.email'))}</label><input id="cg-mail" type="email" required autocomplete="email"><button class="btn btn-primary" type="submit">${esc(t('c.send'))}</button>`;
      el.replaceWith(f); (f.querySelector('input') as HTMLInputElement).focus();
      f.addEventListener('submit', async ev => {
        ev.preventDefault();
        const email = (f.querySelector('input') as HTMLInputElement).value.trim(), asked = history.filter(m => m.role === 'user').map(m => m.content).join(' / ').slice(0, 2000);
        const btn = f.querySelector('button') as HTMLButtonElement; btn.disabled = true;
        // the shop's server keeps it as a lead in the owner's CRM (package A, when the build has it), else the demo back office
        const forms = await bridge() as { sendToTeam?: (e: string, a: string) => Promise<boolean>; handoffText?: (ok: boolean) => string } | null;
        let done = t('c.handoffOk');
        if (forms?.sendToTeam && forms.handoffText) {
          const ok = await forms.sendToTeam(email, asked);
          done = forms.handoffText(ok);
          if (!ok) { btn.disabled = false; (f.querySelector('.form-msg') || f.appendChild(Object.assign(document.createElement('p'), { className: 'form-msg' }))).textContent = done; return; }
        } else if (isProd()) {
          // no forms module (it did not load): nothing was sent, so the visitor may try again
          btn.disabled = false; (f.querySelector('.form-msg') || f.appendChild(Object.assign(document.createElement('p'), { className: 'form-msg' }))).textContent = await import('../core/forms-i18n.js' as string).then((m: { formsT: (l: string, k: string) => string }) => m.formsT(lang(), 'c.handoffErr')).catch(() => ''); return;
        } else { const { ticket } = await import('./backend.js' as string); await ticket(email, 'Question via Lina', asked, 'concierge'); }
        f.replaceWith(Object.assign(document.createElement('p'), { textContent: done }));
      });
    }
  });
  // a photo of the fabric they want: shown in the chat, matched on the device, then read by the AI
  const shrink = async (f: Blob, max = 448) => { const b = await createImageBitmap(f), k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.toDataURL('image/jpeg', .82); };
  const photo = panel.querySelector<HTMLInputElement>('[data-photo]')!;
  photo.addEventListener('change', async () => {
    const f = photo.files?.[0]; photo.value = '';
    if (!f || busy) return;
    busy = true; chips.innerHTML = '';
    const typed = input.value.trim(), q = typed || t('c.photoAsk'); input.value = '';
    let url = '';
    try { url = await shrink(f); } catch { say(`<p>${esc(t('vis.fail'))}</p>`, 'bot'); busy = false; return; }
    say(`<img class="cg-shot" src="${url}" alt="">${typed ? `<p>${esc(typed)}</p>` : ''}`, 'me', 'auto');
    const typing = say('<span class="typing" aria-label="…"><i></i><i></i><i></i></span>', 'bot');
    const { match } = await import('./visual.ts');
    const local = await match(f, cat.products).catch(() => null);
    const r = await ai(q, { image: url, candidates: local ? local.top.map(x => x.p.id) : [] });
    typing.remove();
    const pick = (id: string) => local?.top.find(x => x.p.id === id)?.v.id;
    if (r) {
      const recs = r.products.map(x => cat.products.find(p => p.id === x.id)).filter((p): p is ProductPublic => !!p).map(p => card(p, pick(p.id), p.unit === 'm' ? Math.max(p.minCm, 100) : 1, r.lang)).join('');
      say(`${r.text.split(/\n+/).map(p => `<p dir="auto">${esc(p)}</p>`).join('')}${recs ? `<div class="recs">${recs}</div>` : ''}`, 'bot').lang = r.lang;
      history.push({ role: 'user', content: `[photo] ${q}` }, { role: 'assistant', content: r.text });
      record(`[photo] ${q}`, r.text, r.lang, r.engine, r.products.map(p => p.id));
    } else if (local) {
      say(`<p>${esc(t('c.photoLocal'))}</p><div class="recs">${local.top.slice(0, 3).map(x => card(x.p, x.v.id, x.p.unit === 'm' ? Math.max(x.p.minCm, 100) : 1, lang())).join('')}</div><p class="cg-note">${esc(t('vis.note'))}</p>`, 'bot');
      record(`[photo] ${q}`, t('c.photoLocal'), lang(), 'photo-on-device', local.top.slice(0, 3).map(x => x.p.id));
    } else say(`<p>${esc(t('vis.fail'))}</p>`, 'bot');
    busy = false;
  });
  chips.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b) { chips.innerHTML = ''; ask(b.textContent || ''); } });
  form.addEventListener('submit', e => { e.preventDefault(); const q = input.value.trim(); if (q) { input.value = ''; chips.innerHTML = ''; ask(q); } });
  const close = () => hide();
  panel.querySelector('[data-close]')!.addEventListener('click', close);
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // the same conversation on another page or a later visit (this device only): its last exchanges, then the visitor goes on
  const id = sid(), earlier = LS.get<{ at: string; sid: string; q: string; a: string; lang?: Lang; engine?: string; products?: string[] }[]>('chats', [])
    .filter(c => c && c.sid === id && typeof c.q === 'string' && Date.now() - Date.parse(c.at) < KEEP_MS).slice(-8);
  if (earlier.length) {
    log.insertAdjacentHTML('beforeend', `<p class="team-note cg-earlier">${esc(t('c.earlier'))}</p>`);
    for (const c of earlier) {
      say(esc(c.q), 'me', 'auto');
      const l = (c.lang && c.lang in LANG_SET ? c.lang : lang()) as Lang;
      const recs = (c.products || []).map(pid => cat.products.find(p => p.id === pid)).filter((p): p is ProductPublic => !!p).map(p => card(p, undefined, cardCm(p, asked(c.q)), l)).join('');
      say(`${paras(c.a || '…')}${recs ? `<div class="recs">${recs}</div>` : ''}`, 'bot').lang = l;
      history.push({ role: 'user', content: c.q }, { role: 'assistant', content: c.a || '' });
    }
    while (history.length > 16) history.shift();
  } else say(`<p>${esc(t('c.hello'))}</p>`, 'bot');
  setChips([t('c.chip1'), t('c.chip2'), t('c.chip3'), t('c.chip4')]);
  show(); building = false;
  if (matchMedia('(hover: hover)').matches) input.focus();
}
