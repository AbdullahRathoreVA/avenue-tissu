// The shop's forms that reach the team (contract C4 of Project Omega). The storefront loads this module at build time
// when it exists and places the three pieces itself: the contact form on the Help page (#contact), the newsletter box
// in the footer, and the privacy note about both in the privacy section.
// src/client/forms.ts posts them to /api/contact and /api/newsletter (src/worker/crm.ts); each becomes a lead in the
// owner's CRM with the message and, when the visitor accepted audience measurement, the journey of the visit.
// The newsletter box is never pre-ticked (CNIL), and the exact wording shown is the wording kept as proof of consent.
// A hidden field catches robots. The words come from src/core/forms-i18n.ts, not from the shop's dictionaries, and
// the classes are the design system's contract classes (.btn .field .check .form-msg .at-hp .at-form-grid).
import { formsT } from '../core/forms-i18n.ts';

/** What the forms need from the storefront's page context: the language, and optionally its own link maker. */
export interface FormsCtx { lang: string; privacyHref?: string }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
/** The legal page of each language (the same addresses as src/config/routes.ts; kept here so this module imports nothing from the shop). */
const LEGAL: Record<string, string> = { fr: '/fr/mentions-legales/', en: '/en/legal/', es: '/es/aviso-legal/', de: '/de/impressum/', it: '/it/note-legali/', ar: '/ar/legal/' };
const privacyHref = (c: FormsCtx) => c.privacyHref || `${LEGAL[c.lang] || LEGAL.fr}#privacy`;

/** The contact form of the Help page: a question about a fabric, a quote for a professional order, an order. */
export function contactForm(c: FormsCtx): string {
  const t = (k: string) => esc(formsT(c.lang, k));
  const field = (id: string, label: string, input: string, attrs = '') => `<div class="field"${attrs}><label for="cf-${id}">${t(label)}</label>${input}</div>`;
  return `<form class="cf-form" data-contact novalidate>
<p>${t('cf.intro')}</p>
<div class="at-form-grid">${field('name', 'cf.name', '<input id="cf-name" name="name" autocomplete="name" maxlength="120">')}
${field('email', 'cf.email', '<input id="cf-email" name="email" type="email" autocomplete="email" maxlength="254" aria-describedby="cf-msg">')}
${field('phone', 'cf.phone', '<input id="cf-phone" name="phone" type="tel" autocomplete="tel" maxlength="40" inputmode="tel">')}
${field('topic', 'cf.topic', `<select id="cf-topic" name="topic">${['fabric', 'quote', 'order', 'other'].map(k => `<option value="${k}">${t(`cf.t.${k}`)}</option>`).join('')}</select>`)}</div>
<fieldset class="cf-who"><legend>${t('cf.who')}</legend><label class="check"><input type="radio" name="who" value="person" checked> <span>${t('cf.person')}</span></label><label class="check"><input type="radio" name="who" value="pro"> <span>${t('cf.pro')}</span></label></fieldset>
${field('company', 'cf.company', '<input id="cf-company" name="company" autocomplete="organization" maxlength="120">', ' data-cf-company hidden')}
${field('message', 'cf.msg', '<textarea id="cf-message" name="message" rows="5" maxlength="2000" required aria-describedby="cf-msg"></textarea>')}
<label class="check"><input type="checkbox" name="newsletter"> <span data-wording>${t('news.consent')}</span></label>
<div class="at-hp sr" aria-hidden="true"><label for="cf-hp">Website</label><input id="cf-hp" name="hp" tabindex="-1" autocomplete="off"></div>
<p class="cf-note">${t('cf.note')} <a href="${esc(privacyHref(c))}">${t('cf.privacy')}</a></p>
<p><button class="btn btn-primary" type="submit">${t('cf.send')}</button></p><p class="form-msg" id="cf-msg" role="status" aria-live="polite"></p></form>`;
}

/** The newsletter box (footer): an e-mail, a box the visitor ticks herself, and the wording kept as the proof. */
export function newsletterForm(c: FormsCtx): string {
  const t = (k: string) => esc(formsT(c.lang, k));
  return `<form class="news" data-newsletter><div><h2>${t('news.title')}</h2><p>${t('news.text')}</p></div>
<div class="news-fields"><div class="field"><label for="nl-email">${t('news.email')}</label><input id="nl-email" name="email" type="email" required autocomplete="email" maxlength="254"></div>
<label class="check"><input type="checkbox" name="consent" required> <span data-wording>${t('news.consent')}</span></label>
<div class="at-hp sr" aria-hidden="true"><label for="nl-hp">Website</label><input id="nl-hp" name="hp" tabindex="-1" autocomplete="off"></div>
<button class="btn btn-primary" type="submit">${t('news.cta')}</button><p class="form-msg" role="status" aria-live="polite"></p></div></form>`;
}

/** The privacy note about these forms, for the privacy section of the legal page. */
export function formsPrivacy(c: FormsCtx): string {
  const t = (k: string) => esc(formsT(c.lang, k));
  return `<h3 id="contact-data">${t('privacy.title')}</h3><p>${t('privacy.text')}</p>`;
}
