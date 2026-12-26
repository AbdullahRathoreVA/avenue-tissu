// « Mon compte » on the live shop (production build, 18 Dec 2026). The shop has no customer accounts, so nothing here is
// simulated and nothing imports the demonstration's in-browser server (client/backend.ts): the page shows
// - « Suivre ma commande »: the order number and the checkout e-mail, answered by the shop's server (POST /api/track,
//   worker/track.ts): the status in plain words, the dates, the carrier and its tracking page;
// - a question about an order, or a request about personal data (see, copy, delete), sent to the team's CRM with its
//   type and language (POST /api/contact, worker/crm.ts); a data request is answered by a day the shopper is told;
// - how to reach the shop (the e-mail and phone of the legal notice) and the real newsletter box (consent wording kept).
// client/pages.ts accountPage opens this module only when the page was built in production (data-site on [data-app]).
import { lang, intl, esc } from './store.ts';
import { contactRows } from '../config/legal.ts';
import { path } from '../config/routes.ts';
import { newsletterForm } from '../views/contact.ts';

type T = (k: string, v?: Record<string, string | number>) => string;
type Order = { number: string; status: string; created: string; shipBy: string | null; shipped: string | null; carrier: string; tracking: string | null; trackingUrl: string | null };
export const STEPS = ['new', 'cutting', 'ready', 'shipped', 'delivered'] as const;
export const REQUESTS = ['order', 'data_access', 'data_export', 'data_delete'] as const;

const fmt = (iso: string, timeZone: string) => { try { return new Intl.DateTimeFormat(intl(), { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(new Date(iso)); } catch { return iso.slice(0, 10); } };
/** A moment of the order, as the day in France. */
const day = (iso: string) => fmt(iso, 'Europe/Paris');
/** A day the server gives as yyyy-mm-dd (a request's answer-by day). */
const dueDay = (d: string) => fmt(`${d}T12:00:00Z`, 'UTC');
const field = <E extends Element>(f: HTMLFormElement, name: string) => f.elements.namedItem(name) as unknown as E;
/** The message under a form, read out too; a field in error is marked and focused. */
function say(msg: HTMLElement, text: string, bad?: HTMLElement) {
  msg.textContent = text;
  if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); }
}
async function post(url: string, body: Record<string, unknown>): Promise<{ status: number; j: Record<string, unknown> }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, j: await r.json().catch(() => ({})) as Record<string, unknown> };
  } catch { return { status: 0, j: {} }; }
}

/** The answer of /api/track, in the shopper's language. */
export function orderHtml(o: Order, t: T): string {
  const at = (STEPS as readonly string[]).indexOf(o.status), done = o.status === 'shipped' || o.status === 'delivered';
  const rows: [string, string][] = [
    [t('acc.ordered'), esc(day(o.created))],
    ...(!done && o.shipBy ? [[t('acc.shipBy'), esc(day(o.shipBy))] as [string, string]] : []),
    ...(o.shipped ? [[t('acc.shippedOn'), esc(day(o.shipped))] as [string, string]] : []),
    ...(o.carrier === 'colissimo' ? [[t('acc.carrier'), 'Colissimo'] as [string, string]] : []),
    ...(o.tracking ? [[t('acc.trackNo'), `<span dir="ltr">${esc(o.tracking)}</span>`] as [string, string]] : []),
  ];
  return `<h3>${esc(t('acc.orderNo', { n: o.number }))}</h3><p class="acc-now"><strong>${esc(t(`acc.st.${at < 0 ? 'new' : o.status}`))}</strong></p>
<ol class="acc-steps">${STEPS.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${esc(t(`acc.st.${s}`))}</li>`).join('')}</ol>
<dl class="legal-id">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>
${o.trackingUrl ? `<p><a class="btn btn-ghost" href="${esc(o.trackingUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('acc.trackLink'))}</a></p>` : ''}`;
}

/** The whole page, into the shell's [data-app-root]. */
export function realAccount(t: T, root: HTMLElement): void {
  const l = lang(), privacy = `${path(l, 'legal')}#privacy`;
  const reach = contactRows(l).map(([k, v]) => `<dt>${esc(k)}</dt><dd><a href="${v.includes('@') ? `mailto:${esc(v)}` : `tel:${esc(v.replace(/[^+\d]/g, ''))}`}" dir="ltr">${esc(v)}</a></dd>`).join('');
  // the real newsletter box of the footer (views/contact.ts), with its own ids so both can stand on the page
  const news = document.body.hasAttribute('data-forms') ? newsletterForm({ lang: l }).replace(/(id|for)="nl-/g, '$1="acc-nl-') : '';
  root.innerHTML = `<p class="lead acc-intro">${esc(t('acc.intro'))}</p>
<div class="two acc-live"><div>
<section class="panel acc-track" aria-labelledby="acc-track-h"><h2 id="acc-track-h">${esc(t('acc.track'))}</h2><p>${esc(t('acc.trackWhy'))}</p>
<form data-track novalidate><div class="at-form-grid">
<div class="field"><label for="tr-n">${esc(t('acc.number'))}</label><input id="tr-n" name="number" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" placeholder="CMD-2612-0001" aria-describedby="tr-msg"></div>
<div class="field"><label for="tr-e">${esc(t('acc.email'))}</label><input id="tr-e" name="email" type="email" required maxlength="254" autocomplete="email" dir="ltr" aria-describedby="tr-msg"></div></div>
<p><button class="btn btn-primary" type="submit">${esc(t('acc.trackGo'))}</button></p><p class="form-msg" id="tr-msg" role="status" aria-live="polite"></p></form>
<div class="acc-result" data-track-out tabindex="-1" hidden></div></section>
<section class="panel acc-req" id="acc-req" aria-labelledby="acc-req-h"><h2 id="acc-req-h">${esc(t('acc.req'))}</h2><p>${esc(t('acc.reqWhy'))}</p>
<form data-request novalidate>
<div class="field"><label for="rq-type">${esc(t('acc.reqType'))}</label><select id="rq-type" name="type">${REQUESTS.map(k => `<option value="${k}">${esc(t(`acc.rt.${k}`))}</option>`).join('')}</select></div>
<div class="at-form-grid"><div class="field"><label for="rq-name">${esc(t('acc.name'))}</label><input id="rq-name" name="name" maxlength="120" autocomplete="name"></div>
<div class="field"><label for="rq-email">${esc(t('acc.email'))}</label><input id="rq-email" name="email" type="email" required maxlength="254" autocomplete="email" dir="ltr" aria-describedby="rq-msg"></div>
<div class="field wide"><label for="rq-ref">${esc(t('acc.ref'))}</label><input id="rq-ref" name="ref" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" placeholder="CMD-2612-0001"></div></div>
<div class="field"><label for="rq-text">${esc(t('acc.msg'))}</label><textarea id="rq-text" name="message" rows="4" maxlength="2000" aria-describedby="rq-hint rq-msg"></textarea><small class="note" id="rq-hint">${esc(t('acc.msgHint'))}</small></div>
<div class="at-hp sr" aria-hidden="true"><label for="rq-hp">Website</label><input id="rq-hp" name="hp" tabindex="-1" autocomplete="off"></div>
<p class="note">${esc(t('acc.reqNote'))} <a href="${esc(privacy)}">${esc(t('acc.privacyLink'))}</a></p>
<p><button class="btn btn-primary" type="submit">${esc(t('acc.send'))}</button></p><p class="form-msg" id="rq-msg" role="status" aria-live="polite"></p></form></section></div>
<aside><section class="panel acc-reach" aria-labelledby="acc-reach-h"><h2 id="acc-reach-h">${esc(t('acc.reach'))}</h2><dl class="legal-id">${reach}</dl></section>
${news ? `<section class="panel acc-news">${news}</section>` : ''}</aside></div>`;

  // ---------- « Suivre ma commande » ----------
  const rf = root.querySelector<HTMLFormElement>('[data-request]')!, tf = root.querySelector<HTMLFormElement>('[data-track]')!, tmsg = root.querySelector<HTMLElement>('#tr-msg')!, out = root.querySelector<HTMLElement>('[data-track-out]')!;
  const num = field<HTMLInputElement>(tf, 'number'), mail = field<HTMLInputElement>(tf, 'email');
  tf.addEventListener('submit', async e => {
    e.preventDefault();
    for (const x of [num, mail]) x.removeAttribute('aria-invalid');
    const n = num.value.trim(), m = mail.value.trim();
    if (!n) return say(tmsg, t('acc.need'), num);
    if (!m || !mail.checkValidity()) return say(tmsg, t(m ? 'acc.badEmail' : 'acc.need'), mail);
    const btn = tf.querySelector<HTMLButtonElement>('button[type=submit]')!;
    btn.disabled = true; tmsg.textContent = '…'; out.hidden = true;
    const r = await post('/api/track', { number: n, email: m });
    btn.disabled = false;
    if (r.status === 200 && r.j.order) { tmsg.textContent = ''; out.innerHTML = orderHtml(r.j.order as Order, t); out.hidden = false; out.focus(); return; }
    if (r.status === 404) {
      // nothing found: the request form below starts with what was typed
      const ref = field<HTMLInputElement>(rf, 'ref'), em = field<HTMLInputElement>(rf, 'email');
      if (!ref.value) ref.value = n;
      if (!em.value) em.value = m;
      return say(tmsg, t('acc.trackNone'));
    }
    if (r.status === 429) return say(tmsg, t('acc.trackBusy', { m: Math.max(1, Math.ceil((Number(r.j.retry) || 600) / 60)) }));
    if (r.status === 400) return say(tmsg, t('acc.need'), num);
    say(tmsg, t('acc.trackErr'));
  });

  // ---------- a question or a request about personal data ----------
  const rmsg = root.querySelector<HTMLElement>('#rq-msg')!, opened = Date.now();
  rf.addEventListener('submit', async e => {
    e.preventDefault();
    const type = field<HTMLSelectElement>(rf, 'type').value, em = field<HTMLInputElement>(rf, 'email'), text = field<HTMLTextAreaElement>(rf, 'message');
    for (const x of [em, text]) x.removeAttribute('aria-invalid');
    const email = em.value.trim(), message = text.value.trim();
    if (!email || !em.checkValidity()) return say(rmsg, t(email ? 'acc.badEmail' : 'acc.reqNeedEmail'), em);
    if (type === 'order' && message.length < 2) return say(rmsg, t('acc.reqNeedMsg'), text);
    const btn = rf.querySelector<HTMLButtonElement>('button[type=submit]')!;
    btn.disabled = true; rmsg.textContent = '…';
    let sid = '';
    try { sid = sessionStorage.getItem('linore.sid') || ''; } catch { /* storage blocked */ }
    const r = await post('/api/contact', {
      topic: type, name: field<HTMLInputElement>(rf, 'name').value.trim(), email, ref: field<HTMLInputElement>(rf, 'ref').value.trim(), message,
      hp: field<HTMLInputElement>(rf, 'hp').value, ms: Date.now() - opened, lang: l, page: location.pathname, sid,
    });
    btn.disabled = false;
    // an erase request: the server says an archived order (120 € or more) stays until its end (worker/crm.ts, L213-1 and
    // GDPR art. 17(3)(b)); told to every erase request, so the reply never says whether this address ordered
    if (r.status === 200) { say(rmsg, `${typeof r.j.due === 'string' ? t('acc.reqOkData', { due: dueDay(r.j.due) }) : t('acc.reqOk')}${r.j.archive === true ? ` ${t('acc.reqOkKeep')}` : ''}`); rf.reset(); return; }
    if (r.status === 400 && r.j.error === 'contact') return say(rmsg, t('acc.reqNeedEmail'), em);
    if (r.status === 400 && r.j.error === 'message') return say(rmsg, t('acc.reqNeedMsg'), text);
    say(rmsg, t(r.status === 429 || r.status === 503 ? 'acc.reqBusy' : 'acc.reqErr'));
  });

  // the newsletter box: the same binding as the footer's (client/forms.ts, /api/newsletter)
  if (news) void import('./forms.ts').then(m => m.bindShopForms(root)).catch(() => {});
}
