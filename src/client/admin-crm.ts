// The owner's CRM (server data: src/worker/crm.ts and finder.ts): Leads and quotes (the list, one lead, adding a lead
// by hand), Interested visitors, and the routes to the Lead finder (admin-finder.ts) and E-mail campaigns
// (admin-campaigns.ts). Leads arrive by themselves from the shop's contact form, the newsletter, chats with Lina and the
// lead finder; the team adds the others (WhatsApp, a call, a shop visit, a fair, a referral; e-mail optional).
// Nothing here sends a message: WhatsApp, the phone or the owner's own e-mail opens with a ready text, and the owner
// presses send. Customer words (names, notes, messages) are marked data-no-tr so the French layer never touches them.
import { api } from './live.ts';
import { esc, pill } from './admin-ui.ts';
import { alang, locale, tr } from './admin-i18n.ts';
import type { Page } from './admin.ts';
import { failure, signInAgain } from './admin-session.ts';
import { leadJourneys, openJourney, countryName, flag, interestedPanel, bindInterested, CHANNEL, DEVICE } from './admin-visitors.ts';
import * as C from '../core/crm.ts';
import { ERASE_NOTE } from './admin-archive.ts';

export type Lead = {
  id: string; name: string; company: string; email: string; phone: string; website: string; address: string; city: string; country: string; lang: string;
  kind: C.LeadKind; origin: C.Origin; source: string; stage: C.Stage; notes: string; consent: C.Consent; consentAt: string; consentText: string; consentSource: string;
  followUp: string; created: string; updated: string; osm: string; suppressed: boolean; trade: C.FinderKind | '';
  /** the list only: their open data request with the earliest answer-by day */
  request?: { type: string; due: string } | null;
};
type History = { at: string; kind: string; text: string };
/** A question about an order or a request about personal data, from the « Mon compte » page (done: when answered). */
type Request = { id: number; at: string; type: string; lang: string; due: string; ref: string; done: string };
export const CRM_PAGES = ['crm', 'finder', 'visitors'];
const PATH = '/api/admin/crm/leads';
const STAGE_PILL: Record<C.Stage, 'info' | 'warn' | 'ok' | 'muted'> = { new: 'warn', contacted: 'info', interested: 'info', customer: 'ok', not_interested: 'muted' };
export const COUNTRIES = ['FR', 'BE', 'LU', 'CH', 'DE', 'AT', 'DK', 'NL', 'IT', 'ES', 'PT', 'GB', 'IE', 'MA', 'DZ', 'TN', 'SN', 'CI', 'US', 'CA'];
const LANG_NAME: Record<string, string> = { fr: 'French', en: 'English', es: 'Spanish', de: 'German', it: 'Italian', ar: 'Arabic' };
const TOPIC: Record<string, string> = { fabric: 'A question about a fabric', quote: 'A quote for a professional order', other: 'Something else', chat: 'Sent to the team from the chat with Lina', ...C.REQUEST_LABEL };
const FIELD: Record<string, string> = { name: 'Name', company: 'Company or workshop', email: 'E-mail', phone: 'Phone', website: 'Website', address: 'Address', city: 'City', country: 'Country', lang: 'Language', kind: 'Private person or business?', trade: 'Kind of business' };
const CONSENT_SOURCE: Record<string, string> = { newsletter_form: 'Newsletter form', contact_form: 'Contact form', team: 'Added by the team', link: 'Unsubscribe link', 'one-click': 'Unsubscribe button in the e-mail', import: 'Imported unsubscribe list' };

export const isoDay = (offsetDays = 0) => { const d = new Date(Date.now() + offsetDays * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** "5 Dec" (this year) or "5 Dec 2025", in the back office language. */
export function day(iso: string) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  try { return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }).format(d); } catch { return iso.slice(0, 10); }
}
const when = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(0, 16).replace('T', ' '); } };
const open = (l: Pick<Lead, 'stage'>) => l.stage !== 'customer' && l.stage !== 'not_interested';
export const due = (l: Pick<Lead, 'followUp' | 'stage'>) => !!l.followUp && open(l) && l.followUp <= isoDay();
export const leadTitle = (l: Pick<Lead, 'name' | 'company' | 'email' | 'phone'>) => C.leadName(l);
/** A business that has not written to the shop yet (found on the map, met at a fair, recommended): it gets a ready first message. */
export const prospect = (l: Pick<Lead, 'origin' | 'kind'>) => l.origin === 'lead_finder' || (l.kind === 'business' && ['fair', 'referral', 'other'].includes(l.origin));
const tradeOf = (l: Pick<Lead, 'kind' | 'trade'>) => l.trade ? `<span class="lead-kind">${esc(C.FINDER_KINDS[l.trade].label)}</span>` : l.kind === 'business' ? '<span class="lead-kind">Business</span>' : '';
// a new page (another lead, another CRM screen) opens at its top; saving on the same page keeps the place
let lastPlace = '';
const toTop = (place: string) => { if (place !== lastPlace) { lastPlace = place; window.scrollTo(0, 0); } };
/** WhatsApp, phone and e-mail buttons for a lead (each opens the owner's own app; nothing is sent from here). */
export function reach(l: Pick<Lead, 'phone' | 'email' | 'country'>, text = '', subject = '') {
  const wa = l.phone ? C.waNumber(l.phone, l.country) : '', tel = l.phone ? l.phone.replace(/[^\d+]/g, '') : '';
  return [
    wa ? `<a class="btn ghost sm reach wa" href="https://wa.me/${wa}${text ? `?text=${encodeURIComponent(text)}` : ''}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : '',
    tel ? `<a class="btn ghost sm reach" href="tel:${esc(tel)}">Call</a>` : '',
    l.email ? `<a class="btn ghost sm reach" href="mailto:${esc(l.email)}${text || subject ? `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : ''}">E-mail</a>` : '',
  ].filter(Boolean).join('');
}
const stageSelect = (id: string, value: C.Stage, label = true) => `${label ? `<label class="vh" for="st-${esc(id)}">Status</label>` : ''}<select id="st-${esc(id)}" class="stage-sel" data-stage="${esc(id)}">${C.STAGES.map(s => `<option value="${s}"${s === value ? ' selected' : ''}>${esc(C.STAGE_LABEL[s])}</option>`).join('')}</select>`;
const where = (l: Pick<Lead, 'city' | 'country'>) => l.city || l.country ? `<span class="lead-where">${l.country ? flag(l.country) : ''}<span data-no-tr>${esc(l.city || countryName(l.country))}</span></span>` : '';
/** A data request still to answer: its answer-by day, red once it is today or past. */
const answerPill = (due: string) => due <= isoDay()
  ? `<span class="pill pill-bad"><span>${due < isoDay() ? 'Answer overdue' : 'Answer today'}</span> · <time datetime="${esc(due)}">${esc(day(due))}</time></span>`
  : `<span class="pill pill-warn"><span>Answer by</span> <time datetime="${esc(due)}">${esc(day(due))}</time></span>`;
const openRequest = (l: Pick<Lead, 'request'>) => !!l.request?.due;
function followPill(l: Pick<Lead, 'followUp' | 'stage'>) {
  if (!l.followUp || !open(l)) return '';
  if (l.followUp < isoDay()) return `<span class="pill pill-bad"><span>Follow-up overdue</span> · <time datetime="${esc(l.followUp)}">${esc(day(l.followUp))}</time></span>`;
  if (l.followUp === isoDay()) return '<span class="pill pill-bad">Follow up today</span>';
  return `<span class="pill pill-muted"><span>Follow up on</span> <time datetime="${esc(l.followUp)}">${esc(day(l.followUp))}</time></span>`;
}

// ---------- routes ----------
export async function crmRoute(key: string, rest: string[], owner: boolean): Promise<Page> {
  if (key === 'finder') return (await import('./admin-finder.ts')).finderPage(owner);
  if (key === 'marketing') return (await import('./admin-campaigns.ts')).campaignsPage(owner, rest[0] || '');
  if (key === 'visitors') return visitorsPage(owner);
  return rest[0] ? leadPage(owner, rest[0]) : crmPage(owner);
}

// ---------- the list ----------
type Filter = { stage: '' | C.Stage | 'due' | 'requests'; origin: string; q: string; shown: number };
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
function matches(l: Lead, f: Filter) {
  if (f.stage === 'due' ? !due(l) : f.stage === 'requests' ? !openRequest(l) : f.stage && l.stage !== f.stage) return false;
  if (f.origin && l.origin !== f.origin) return false;
  if (!f.q) return true;
  const q = fold(f.q), digits = f.q.replace(/\D/g, '');
  return fold([l.name, l.company, l.email, l.city, l.notes, l.website].join(' ')).includes(q) || (digits.length >= 4 && l.phone.replace(/\D/g, '').includes(digits));
}
function leadRow(l: Lead) {
  return `<article class="lead${due(l) ? ' is-due' : ''}" data-id="${esc(l.id)}">
<div class="lead-who"><h3><a href="#/crm/${esc(l.id)}" data-no-tr>${esc(leadTitle(l))}</a>${l.company && l.company !== l.name ? ` <small data-no-tr>${esc(l.company)}</small>` : ''}</h3>
<p class="lead-meta">${pill(C.STAGE_LABEL[l.stage], STAGE_PILL[l.stage])}${l.request?.due ? `<span class="lead-req"><span>${esc(C.REQUEST_LABEL[l.request.type as C.RequestType] || 'Request')}</span> ${answerPill(l.request.due)}</span>` : ''}<span class="lead-src">${esc(C.ORIGIN_LABEL[l.origin])}</span>${where(l)}${tradeOf(l)}${l.consent === 'opt_in' && !l.suppressed ? '<span class="pill pill-ok">Subscribed</span>' : ''}${l.suppressed || l.consent === 'opted_out' ? '<span class="pill pill-muted">Unsubscribed</span>' : ''}</p>
${l.notes ? `<p class="lead-note" data-no-tr>${esc(l.notes.replace(/\s+/g, ' ').slice(0, 160))}</p>` : ''}</div>
<div class="lead-side"><p class="lead-dates">${followPill(l)} <span class="lead-when"><span>Last activity</span> <time datetime="${esc(l.updated)}">${esc(day(l.updated))}</time></span></p>
<p class="lead-acts"><span class="lead-btns">${reach(l)}</span><span class="lead-stage">${stageSelect(l.id, l.stage)}<button type="button" class="btn sm" data-edit="${esc(l.id)}">Open</button></span></p></div></article>`;
}

export async function crmPage(owner: boolean): Promise<Page> {
  const title = 'Leads and quotes';
  if (!owner) return { title, html: signInAgain('owner') };
  let leads: Lead[];
  try { ({ leads } = await api<{ leads: Lead[] }>(PATH)); }
  catch (e) { return { title, html: failure(e, 'The leads could not be loaded.') }; }
  const f: Filter = { stage: '', origin: '', q: '', shown: 100 };
  const chips = () => {
    const n = (s: Filter['stage']) => leads.filter(l => s === 'due' ? due(l) : s === 'requests' ? openRequest(l) : !s || l.stage === s).length;
    const list: [Filter['stage'], string][] = [['', 'All'], ...C.STAGES.map(s => [s, C.STAGE_LABEL[s]] as [C.Stage, string]), ['due', 'Follow-up due'], ['requests', 'Data requests']];
    return list.map(([s, label]) => `<button type="button" class="chip${f.stage === s ? ' on' : ''}${(s === 'due' || s === 'requests') && n(s) ? ' due' : ''}" data-filter="${s}" aria-pressed="${f.stage === s}"><span>${esc(label)}</span> <b>${n(s)}</b></button>`).join('');
  };
  const dueN = leads.filter(due).length, newN = leads.filter(l => l.stage === 'new').length, reqN = leads.filter(openRequest).length;
  return { title, html: `<div class="crm">
<p class="crm-intro">Every person or business that may buy: from the shop’s contact form and newsletter, chats with Lina and the Lead finder, or added by you.</p>
${reqN ? `<p class="crm-today" role="status"><button type="button" class="link" data-filter="requests"><b>${reqN}</b> <span>${reqN > 1 ? 'data requests to answer by their deadline' : 'data request to answer by its deadline'}</span></button></p>` : ''}
${dueN || newN ? `<p class="crm-today" role="status">${dueN ? `<button type="button" class="link" data-filter="due"><b>${dueN}</b> <span>${dueN > 1 ? 'follow-ups are due' : 'follow-up is due'}</span></button>` : ''}${dueN && newN ? ' · ' : ''}${newN ? `<button type="button" class="link" data-filter="new"><b>${newN}</b> <span>${newN > 1 ? 'new leads to answer' : 'new lead to answer'}</span></button>` : ''}</p>` : ''}
<div class="crm-bar"><div class="chips" role="group" aria-label="Status" data-chips>${chips()}</div>
<div class="crm-tools"><label class="f crm-q"><span>Search</span><input type="search" data-q placeholder="Name, phone, e-mail, city or note" autocomplete="off"></label>
<label class="f"><span>Came from</span><select data-origin><option value="">All sources</option>${C.ORIGINS.map(o => `<option value="${o}">${esc(C.ORIGIN_LABEL[o])}</option>`).join('')}</select></label>
<button type="button" class="btn" data-add aria-expanded="false" aria-controls="lead-add">Add a lead</button></div></div>
<section class="panel lead-add" id="lead-add" hidden>${addForm()}</section>
<p class="crm-count muted" aria-live="polite" data-count></p><div class="lead-list" data-list></div></div>`,
    bind: root => {
      toTop('crm');
      const list = root.querySelector<HTMLElement>('[data-list]')!, count = root.querySelector<HTMLElement>('[data-count]')!, chipBox = root.querySelector<HTMLElement>('[data-chips]')!;
      const draw = () => {
        const hits = leads.filter(l => matches(l, f)), shown = hits.slice(0, f.shown);
        chipBox.innerHTML = chips();
        count.innerHTML = leads.length ? `<b>${hits.length}</b> <span>shown</span> · <b>${leads.length}</b> <span>leads in all</span>` : '';
        list.innerHTML = leads.length
          ? (shown.length ? shown.map(leadRow).join('') : '<p class="empty">No lead matches. Change the search or the filters.</p>') + (hits.length > shown.length ? `<p><button type="button" class="btn ghost" data-more>Show more</button></p>` : '')
          : '<p class="empty">No lead yet. They arrive by themselves from the shop’s contact form, the newsletter and chats with Lina. Add one by hand, or find businesses with the Lead finder.</p>';
      };
      draw();
      leadJourneys(list); // a lead linked to a visit shows that visit's journey next to Open
      const addBox = root.querySelector<HTMLElement>('#lead-add')!, addBtn = root.querySelector<HTMLButtonElement>('[data-add]')!;
      addBtn.addEventListener('click', () => { addBox.hidden = !addBox.hidden; addBtn.setAttribute('aria-expanded', String(!addBox.hidden)); if (!addBox.hidden) addBox.querySelector<HTMLInputElement>('input[name=name]')!.focus(); });
      bindAddForm(addBox, async id => { location.hash = `#/crm/${id}`; });
      root.querySelector<HTMLInputElement>('[data-q]')!.addEventListener('input', e => { f.q = (e.target as HTMLInputElement).value.trim(); f.shown = 100; draw(); });
      root.querySelector<HTMLSelectElement>('[data-origin]')!.addEventListener('change', e => { f.origin = (e.target as HTMLSelectElement).value; f.shown = 100; draw(); });
      root.addEventListener('click', e => {
        const t = e.target as Element, chip = t.closest<HTMLElement>('[data-filter]'), more = t.closest('[data-more]'), edit = t.closest<HTMLElement>('[data-edit]');
        if (chip) { f.stage = chip.dataset.filter as Filter['stage']; f.shown = 100; draw(); }
        if (more) { f.shown += 200; draw(); }
        if (edit) location.hash = `#/crm/${edit.dataset.edit}`;
      });
      list.addEventListener('change', async e => {
        const s = (e.target as Element).closest<HTMLSelectElement>('[data-stage]');
        if (!s) return;
        const l = leads.find(x => x.id === s.dataset.stage)!, before = l.stage;
        s.disabled = true;
        try { await api(`${PATH}/${l.id}`, { method: 'PATCH', body: { stage: s.value } }); l.stage = s.value as C.Stage; l.updated = new Date().toISOString(); draw(); count.innerHTML = '<span>Status saved.</span>'; }
        catch (err) { s.value = before; s.disabled = false; count.innerHTML = failure(err, 'The status could not be saved.'); }
      });
    } };
}

// ---------- adding a lead by hand ----------
const countryOptions = (value: string) => `<option value="">Unknown</option>${[...new Set([...COUNTRIES, ...(value ? [value] : [])])].map(c => `<option value="${c}"${c === value ? ' selected' : ''}>${esc(countryName(c))}</option>`).join('')}`;
function addForm() {
  return `<h2>Add a lead</h2><form class="form" data-add-form novalidate>
<div class="cols"><label class="f"><span>Name</span><input name="name" maxlength="120" autocomplete="off"></label>
<label class="f"><span>Phone (WhatsApp)</span><input name="phone" type="tel" maxlength="40" autocomplete="off" inputmode="tel"></label>
<label class="f"><span>E-mail (optional)</span><input name="email" type="email" maxlength="254" autocomplete="off"></label>
<label class="f"><span>Company or workshop (optional)</span><input name="company" maxlength="120" autocomplete="off"></label>
<label class="f"><span>City</span><input name="city" maxlength="80" autocomplete="off"></label>
<label class="f"><span>Country</span><select name="country">${countryOptions('FR')}</select></label>
<label class="f"><span>How did they reach you?</span><select name="origin">${C.MANUAL_ORIGINS.map(o => `<option value="${o}">${esc(C.ORIGIN_LABEL[o])}</option>`).join('')}</select></label>
<label class="f"><span>Status</span><select name="stage">${C.STAGES.map(s => `<option value="${s}">${esc(C.STAGE_LABEL[s])}</option>`).join('')}</select></label>
<label class="f"><span>Follow up on (optional)</span><input name="followUp" type="date"></label></div>
<fieldset class="f"><legend>Private person or business?</legend><div class="checks"><label><input type="radio" name="kind" value="person" checked> Private person</label><label><input type="radio" name="kind" value="business"> Business (dressmaker, workshop, shop, school…)</label></div></fieldset>
<label class="f"><span>Notes (what they want, quantities, prices said)</span><textarea name="notes" rows="3" maxlength="1600"></textarea></label>
<label class="chk"><input type="checkbox" name="optin"> They agreed to receive our e-mails (newsletter)</label>
<label class="f" data-how hidden><span>How and when did they agree? (for example: by WhatsApp on 3 Dec, “yes, send me your news”)</span><textarea name="consentHow" rows="2" maxlength="300"></textarea></label>
<p class="muted small">Enter at least a name, a phone number or an e-mail. A person already in your leads (same phone or e-mail) is not added twice: your note goes to their history.</p>
<p class="actions"><button class="btn">Save lead</button><button type="button" class="btn ghost" data-cancel>Cancel</button></p><p role="status" data-add-msg></p></form>`;
}
function bindAddForm(box: HTMLElement, done: (id: string) => void) {
  const form = box.querySelector<HTMLFormElement>('[data-add-form]')!, msg = box.querySelector<HTMLElement>('[data-add-msg]')!, how = box.querySelector<HTMLElement>('[data-how]')!;
  form.optin.addEventListener('change', () => { how.hidden = !form.optin.checked; });
  box.querySelector('[data-cancel]')!.addEventListener('click', () => { form.reset(); how.hidden = true; box.hidden = true; document.querySelector('[data-add]')?.setAttribute('aria-expanded', 'false'); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (!v.name.trim() && !v.phone.trim() && !v.email.trim()) { msg.innerHTML = '<span class="err">Enter a name, a phone number or an e-mail.</span>'; return; }
    if (form.optin.checked && v.consentHow.trim().length < 5) { msg.innerHTML = '<span class="err">Say how and when they agreed to receive e-mails.</span>'; form.consentHow.focus(); return; }
    const btn = form.querySelector<HTMLButtonElement>('button:not([type])')!;
    btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const r = await api<{ id: string; existing?: boolean }>(PATH, { method: 'POST', body: { name: v.name, phone: v.phone, email: v.email, company: v.company, city: v.city, country: v.country, origin: v.origin, stage: v.stage, followUp: v.followUp, kind: v.kind, notes: v.notes, ...(form.optin.checked ? { consent: 'opt_in', consentHow: v.consentHow } : {}) } });
      if (r.existing) sessionStorage.setItem('linore.crm.flash', 'This person was already in your leads: your note is in their history.');
      done(r.id);
    } catch (err) { btn.disabled = false; msg.innerHTML = `<span class="err">${esc((err as Error).message)}</span>`; }
  });
}

// ---------- one lead ----------
function historyLine(h: History) {
  const [a, b = ''] = h.text.split(/:(.*)/s), [o, n] = h.text.split('>');
  let what = '', detail = '';
  switch (h.kind) {
    case 'created': what = 'Added'; detail = `<span>${esc(C.ORIGIN_LABEL[C.originOf(h.text)] || h.text)}</span>`; break;
    case 'message': { const [topic, ...m] = h.text.split('\n'), text = m.join('\n'); what = TOPIC[topic] || 'Message'; detail = text.trim() ? `<q data-no-tr>${esc(text)}</q>` : ''; break; }
    case 'request': what = a === 'done' ? 'Request marked as answered' : 'Request opened again'; detail = `<span>${esc(TOPIC[b] || b)}</span>`; break;
    case 'note': what = 'Note'; detail = `<span data-no-tr>${esc(h.text)}</span>`; break;
    case 'stage': what = 'Status changed'; detail = `<span>${esc(C.STAGE_LABEL[C.stageOf(o)])}</span> → <span>${esc(C.STAGE_LABEL[C.stageOf(n)])}</span>`; break;
    case 'follow': what = h.text ? 'Follow-up set' : 'Follow-up removed'; detail = h.text ? `<time>${esc(day(h.text))}</time>` : ''; break;
    case 'edit': what = 'Contact details changed'; detail = h.text.split(',').map(k => `<span>${esc(FIELD[k] || k)}</span>`).join(', '); break;
    case 'consent': what = ({ opt_in: 'Agreed to marketing e-mails', opted_out: 'Unsubscribed', lifted: 'Unsubscribe lifted', resubscribed: 'Signed up again' } as Record<string, string>)[a] || 'Marketing e-mails'; detail = b ? `<span>${esc(CONSENT_SOURCE[b] || b)}</span>` : ''; break;
    default: what = h.kind; detail = `<span data-no-tr>${esc(h.text)}</span>`;
  }
  return `<li><time datetime="${esc(h.at)}">${esc(when(h.at))}</time><b>${esc(what)}</b>${detail ? `<div class="h-detail">${detail}</div>` : ''}</li>`;
}
type Journey = { steps: { kind: string; path: string; label: string }[]; chats: { q: string }[]; country: string; city: string; device: string; channel: string };
async function journeyBox(box: HTMLElement, sid: string) {
  try {
    const j = await api<Journey>(`/api/admin/journey?sid=${encodeURIComponent(sid)}`);
    const fabrics = [...new Set(j.steps.filter(s => s.kind === 'view_item' && s.label).map(s => s.label))];
    const did = ['add_to_cart', 'begin_checkout', 'purchase'].filter(k => j.steps.some(s => s.kind === k));
    const rows: [string, string][] = [
      ['How they came', j.channel ? `<span>${esc(CHANNEL[j.channel] || j.channel)}</span>` : ''],
      ['Where', j.country ? `${flag(j.country)} <span data-no-tr>${esc(j.city ? `${j.city}, ${countryName(j.country)}` : countryName(j.country))}</span>` : ''],
      ['Device', j.device ? `<span>${esc(DEVICE[j.device] || j.device)}</span>` : ''],
      ['Fabrics viewed', fabrics.length ? `<span data-no-tr>${esc(fabrics.join(' · '))}</span>` : ''],
      ['Also', did.map(k => ({ add_to_cart: '<span class="pill pill-warn">added to the basket</span>', begin_checkout: '<span class="pill pill-warn">started checkout</span>', purchase: '<span class="pill pill-ok">ordered</span>' } as Record<string, string>)[k]).join(' ')],
      ['Questions to Lina', j.chats.length ? `<b>${j.chats.length}</b>` : ''],
    ];
    const shown = rows.filter(r => r[1]);
    box.innerHTML = shown.length || j.steps.length
      ? `<dl class="facts">${shown.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl><p><button type="button" class="btn ghost sm" data-journey="${esc(sid)}">See every step</button></p>`
      : '<p class="muted">No pages recorded for this visit: the visitor did not accept audience measurement, or the visit is older than 30 days.</p>';
  } catch (e) { box.innerHTML = failure(e, 'The visit could not be loaded.'); }
}
function permissionHtml(l: Lead) {
  const off = l.suppressed || l.consent === 'opted_out';
  const state = off ? pill('Unsubscribed', 'muted') : l.consent === 'opt_in' ? pill('Agreed to marketing e-mails', 'ok') : pill('Contact only (to answer them)', 'muted');
  const proof = l.consent === 'opt_in' && !off ? `<dl class="facts"><div><dt>When</dt><dd>${esc(when(l.consentAt))}</dd></div><div><dt>Where</dt><dd><span>${esc(CONSENT_SOURCE[l.consentSource] || l.consentSource || '—')}</span></dd></div>${l.consentText ? `<div><dt>What they accepted</dt><dd><q data-no-tr>${esc(l.consentText)}</q></dd></div>` : ''}</dl>` : '';
  const why = off ? '<p class="muted">They will never receive a campaign. Their address stays on the unsubscribe list, even if this lead is deleted.</p>'
    : l.consent === 'opt_in' ? '<p class="muted">They receive the newsletter campaigns. Every e-mail lets them unsubscribe in one click.</p>'
    : '<p class="muted">You may answer their questions and offers they asked for. Newsletter campaigns need their own “yes”. A business in France may also receive professional offers about fabric for its work.</p>';
  const act = off
    ? `<details class="permit"><summary>They asked again, in writing, to receive e-mails</summary><form class="form" data-permit="lift"><label class="f"><span>How and when did they ask? (for example: e-mail of 3 Dec, “please add me again”)</span><textarea name="how" rows="2" maxlength="300" required></textarea></label><p><button class="btn ghost">Allow e-mails again</button></p></form></details>`
    : l.consent === 'opt_in' ? '<p><button type="button" class="btn ghost" data-unsub>Unsubscribe them</button></p>'
    : `<details class="permit"><summary>They agreed to receive our e-mails</summary><form class="form" data-permit="in"><label class="f"><span>How and when did they agree? (for example: by WhatsApp on 3 Dec, “yes, send me your news”)</span><textarea name="how" rows="2" maxlength="300" required></textarea></label><p><button class="btn ghost">Save their permission</button></p></form></details>`;
  return `<p>${state}</p>${proof}${why}${act}`;
}
function firstMessageHtml(l: Lead, sender: C.Sender | null) {
  const rule = C.prospectRule(l.country, l.email);
  return `<p class="rule rule-${rule}">${esc(C.PROSPECT_RULE_TEXT[rule])}</p>
<div class="chips" role="group" aria-label="Language of the message"><button type="button" class="chip on" data-fm="fr" aria-pressed="true">Français</button><button type="button" class="chip" data-fm="en" aria-pressed="false">English</button></div>
<label class="f"><span>Subject</span><input data-fm-subject readonly></label><label class="f"><span>Message</span><textarea data-fm-body rows="12" readonly></textarea></label>
${sender && C.senderIncomplete(sender) ? '<p class="flash bad">Your sender identity is not complete (company name, postal address, e-mail). Fill it in under E-mail campaigns before writing to businesses.</p>' : ''}
<p class="actions"><button type="button" class="btn ghost" data-copy>Copy the message</button><span class="actions" data-fm-open></span></p>
<p class="actions"><button type="button" class="btn ghost" data-sent>I sent it: mark as Contacted</button></p>
<p class="muted small">Nothing is sent from here: your e-mail or WhatsApp opens with the text and you press send yourself. Write once to each business, at most about 20 a day; if they do not answer, do not insist.</p>`;
}

export async function leadPage(owner: boolean, id: string): Promise<Page> {
  const title = 'Lead';
  if (!owner) return { title, html: signInAgain('owner') };
  let d: { lead: Lead; history: History[]; sid: string | null; requests?: Request[] }, sender: C.Sender | null = null;
  try {
    d = await api(`${PATH}/${encodeURIComponent(id)}`);
    if (prospect(d.lead)) sender = (await api<{ sender: C.Sender }>('/api/admin/crm/campaigns').catch(() => null))?.sender || null;
  } catch (e) { return { title, html: `<p><a href="#/crm">← All leads</a></p>${failure(e, (e as { status?: number }).status === 404 ? 'This lead no longer exists.' : 'The lead could not be loaded.')}` }; }
  const l = d.lead, flash = sessionStorage.getItem('linore.crm.flash') || '';
  sessionStorage.removeItem('linore.crm.flash');
  const b2b = prospect(l);
  return { title: leadTitle(l), html: `<div class="crm lead-page">
<p class="crumbs"><a href="#/crm">← All leads</a></p>${flash ? `<p class="flash ok" role="status">${esc(flash)}</p>` : ''}
<p class="lead-meta big-meta">${pill(C.STAGE_LABEL[l.stage], STAGE_PILL[l.stage])}<span class="lead-src">${esc(C.ORIGIN_LABEL[l.origin])}</span>${where(l)}${tradeOf(l)}${followPill(l)}<span class="lead-when"><span>Added</span> <time>${esc(day(l.created))}</time></span>${l.source.startsWith('https://www.openstreetmap.org/') ? ` <a href="${esc(l.source)}" target="_blank" rel="noopener">Map record</a>` : ''}</p>
<p class="actions lead-reach">${reach(l) || '<span class="muted">No phone or e-mail yet: add one under Contact details.</span>'}</p>
<div class="grid2">
<section class="panel"><h2>Status and follow-up</h2><form class="form" data-status><div class="cols"><label class="f"><span>Status</span><select name="stage">${C.STAGES.map(s => `<option value="${s}"${s === l.stage ? ' selected' : ''}>${esc(C.STAGE_LABEL[s])}</option>`).join('')}</select></label>
<label class="f"><span>Follow up on</span><input type="date" name="followUp" value="${esc(l.followUp)}"></label></div>
<p class="chips quick" role="group" aria-label="Follow up"><button type="button" class="chip" data-in="1">Tomorrow</button><button type="button" class="chip" data-in="3">In 3 days</button><button type="button" class="chip" data-in="7">Next week</button><button type="button" class="chip" data-in="">No follow-up</button></p>
<p class="actions"><button class="btn">Save</button><span role="status" data-status-msg></span></p></form>
<h2>Add a note</h2><form class="form" data-note><label class="f"><span class="vh">Note</span><textarea name="text" rows="3" maxlength="2000" placeholder="${esc(tr('What did you talk about? What did they ask for?'))}"></textarea></label><p class="actions"><button class="btn ghost">Add note</button><span role="status" data-note-msg></span></p></form></section>
<section class="panel"><h2>Contact details</h2><form class="form" data-details novalidate><div class="cols">
<label class="f"><span>Name</span><input name="name" value="${esc(l.name)}" maxlength="120"></label><label class="f"><span>Company or workshop</span><input name="company" value="${esc(l.company)}" maxlength="120"></label>
<label class="f"><span>Phone (WhatsApp)</span><input name="phone" type="tel" value="${esc(l.phone)}" maxlength="40"></label><label class="f"><span>E-mail</span><input name="email" type="email" value="${esc(l.email)}" maxlength="254"></label>
<label class="f"><span>Website</span><input name="website" type="url" value="${esc(l.website)}" maxlength="260"></label><label class="f"><span>Address</span><input name="address" value="${esc(l.address)}" maxlength="160"></label>
<label class="f"><span>City</span><input name="city" value="${esc(l.city)}" maxlength="80"></label><label class="f"><span>Country</span><select name="country">${countryOptions(l.country)}</select></label>
<label class="f"><span>Language</span><select name="lang"><option value="">Unknown</option>${C.LANG_CODES.map(c => `<option value="${c}"${c === l.lang ? ' selected' : ''}>${esc(LANG_NAME[c])}</option>`).join('')}</select></label></div>
<fieldset class="f"><legend>Private person or business?</legend><div class="checks"><label><input type="radio" name="kind" value="person"${l.kind === 'person' ? ' checked' : ''}> Private person</label><label><input type="radio" name="kind" value="business"${l.kind === 'business' ? ' checked' : ''}> Business</label></div></fieldset>
<label class="f"><span>Kind of business</span><select name="trade"><option value="">—</option>${C.FINDER_LIST.map(k => `<option value="${k}"${k === l.trade ? ' selected' : ''}>${esc(C.FINDER_KINDS[k].label)}</option>`).join('')}</select></label>
<p class="actions"><button class="btn">Save changes</button><span role="status" data-details-msg></span></p></form></section></div>
${d.requests?.length ? `<section class="panel" data-requests><h2>Requests</h2><p class="muted small">From the « My account » page of the shop. A request about personal data is answered by e-mail by its deadline (30 days at most).</p>${requestsHtml(d.requests)}<p class="form-msg" data-requests-msg role="status"></p></section>` : ''}
${l.notes ? `<section class="panel"><h2>${l.origin === 'ai_chat' ? 'What they asked Lina' : 'Notes'}</h2><p class="lead-notes" data-no-tr>${esc(l.notes)}</p></section>` : ''}
${b2b ? `<section class="panel" data-first><h2>First message</h2>${firstMessageHtml(l, sender)}</section>` : ''}
${d.sid ? `<section class="panel"><h2>Visit journey</h2><div data-journey-box><p class="muted">Loading…</p></div></section>` : ''}
<section class="panel"><h2>History</h2>${d.history.length ? `<ol class="history">${d.history.map(historyLine).join('')}</ol>` : '<p class="muted">Nothing yet.</p>'}</section>
<section class="panel"><h2>Marketing e-mails</h2><div data-permission>${permissionHtml(l)}</div></section>
<section class="panel danger"><h2>Delete this lead</h2><p class="muted">Deletes the lead and its history. Use it when they ask you to forget them, or for a duplicate. An unsubscribed address stays on the unsubscribe list.</p><p><button type="button" class="btn ghost bad" data-delete>Delete this lead</button></p></section></div>`,
    bind: root => {
      toTop(`crm/${l.id}`);
      const say = (sel: string, html: string) => { const el = root.querySelector<HTMLElement>(sel); if (el) el.innerHTML = html; };
      const patch = async (body: Record<string, unknown>, msgSel: string, ok: string) => {
        try { await api(`${PATH}/${l.id}`, { method: 'PATCH', body }); sessionStorage.setItem('linore.crm.flash', ok); window.dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (err) { say(msgSel, `<span class="err">${esc((err as Error).message)}</span>`); }
      };
      const status = root.querySelector<HTMLFormElement>('[data-status]')!;
      status.addEventListener('click', e => { const q = (e.target as Element).closest<HTMLElement>('[data-in]'); if (q) status.followUp.value = q.dataset.in ? isoDay(Number(q.dataset.in)) : ''; });
      status.addEventListener('submit', e => { e.preventDefault(); say('[data-status-msg]', 'Saving…'); void patch({ stage: status.stage.value, followUp: status.followUp.value }, '[data-status-msg]', 'Saved.'); });
      const note = root.querySelector<HTMLFormElement>('[data-note]')!;
      note.addEventListener('submit', async e => {
        e.preventDefault();
        const text = note.text.value.trim();
        if (!text) { say('[data-note-msg]', '<span class="err">Write the note first.</span>'); return; }
        try { await api(`${PATH}/${l.id}/notes`, { method: 'POST', body: { text } }); sessionStorage.setItem('linore.crm.flash', 'Note added.'); window.dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (err) { say('[data-note-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      const det = root.querySelector<HTMLFormElement>('[data-details]')!;
      det.addEventListener('submit', e => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(det)) as Record<string, string>;
        say('[data-details-msg]', 'Saving…');
        void patch({ name: v.name, company: v.company, phone: v.phone, email: v.email, website: v.website, address: v.address, city: v.city, country: v.country, lang: v.lang, kind: v.kind, trade: v.trade }, '[data-details-msg]', 'Contact details saved.');
      });
      const perm = root.querySelector<HTMLElement>('[data-permission]')!;
      perm.addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target as HTMLFormElement, how = (f.elements.namedItem('how') as HTMLTextAreaElement).value.trim();
        if (how.length < 5) { (f.elements.namedItem('how') as HTMLTextAreaElement).focus(); return; }
        void patch(f.dataset.permit === 'lift' ? { consent: 'opt_in', consentHow: how, lift: true } : { consent: 'opt_in', consentHow: how }, '[data-permission]', 'Permission saved.');
      });
      perm.addEventListener('click', e => { if ((e.target as Element).closest('[data-unsub]') && confirm('Unsubscribe them from every campaign?')) void patch({ consent: 'opted_out' }, '[data-permission]', 'Unsubscribed.'); });
      root.querySelector('[data-delete]')!.addEventListener('click', async () => {
        if (!confirm('Delete this lead and its history? This cannot be undone.')) return;
        try { await api(`${PATH}/${l.id}`, { method: 'DELETE' }); location.hash = '#/crm'; }
        catch (err) { say('.danger p:last-child', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      root.querySelector('[data-requests]')?.addEventListener('click', async e => {
        const b = (e.target as Element).closest<HTMLButtonElement>('[data-request-done]');
        if (!b) return;
        b.disabled = true;
        try { await api(`/api/admin/crm/requests/${b.dataset.requestDone}`, { method: 'PATCH', body: { done: b.dataset.done === '1' } }); sessionStorage.setItem('linore.crm.flash', 'Saved.'); window.dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (err) { b.disabled = false; say('[data-requests-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      root.addEventListener('click', e => { const j = (e.target as Element).closest<HTMLElement>('[data-journey]'); if (j) void openJourney(j.dataset.journey!); });
      const jb = root.querySelector<HTMLElement>('[data-journey-box]');
      if (jb && d.sid) void journeyBox(jb, d.sid);
      const first = root.querySelector<HTMLElement>('[data-first]');
      if (first) bindFirst(first, l, sender);
    } };
}
/** The requests of the « Mon compte » page: what, in which language, when, the order number, the deadline and whether answered. */
function requestsHtml(list: Request[]) {
  return `<ul class="lead-requests">${list.map(r => {
    const data = C.isDataRequest(r.type);
    const state = r.done ? `<span class="pill pill-ok"><span>Answered</span> <time datetime="${esc(r.done)}">${esc(day(r.done))}</time></span>` : data && r.due ? answerPill(r.due) : '<span class="pill pill-warn">To answer</span>';
    return `<li><p><b>${esc(TOPIC[r.type] || r.type)}</b> ${state}</p>
<p class="muted small"><span>Received</span> <time datetime="${esc(r.at)}">${esc(when(r.at))}</time> · <span>${esc(LANG_NAME[r.lang] || r.lang)}</span>${r.ref ? ` · <span>Order</span> <span data-no-tr>${esc(r.ref)}</span>` : ''}${data && r.due ? ` · <span>Answer by</span> <time datetime="${esc(r.due)}">${esc(day(r.due))}</time>` : ''}</p>
${r.type === 'data_delete' ? `<p class="muted small">${esc(ERASE_NOTE)}</p>` : ''}
<p><button type="button" class="btn ghost sm" data-request-done="${r.id}" data-done="${r.done ? '0' : '1'}">${r.done ? 'Open it again' : 'Mark as answered'}</button></p></li>`;
  }).join('')}</ul>`;
}
/** The ready first message (French or English), with Copy and buttons that open the owner's e-mail or WhatsApp. */
function bindFirst(box: HTMLElement, l: Lead, sender: C.Sender | null) {
  const subject = box.querySelector<HTMLInputElement>('[data-fm-subject]')!, body = box.querySelector<HTMLTextAreaElement>('[data-fm-body]')!, opens = box.querySelector<HTMLElement>('[data-fm-open]')!;
  const rule = C.prospectRule(l.country, l.email), mailOk = !!l.email && (rule === 'ok' || (rule === 'impersonal_only' && C.prospectRule('BE', l.email) === 'ok')), waOk = rule === 'ok' && !!l.phone;
  const show = (lang: 'fr' | 'en') => {
    const m = C.firstMessage({ name: l.company || l.name, kind: l.trade, city: l.city, lang, shop: `${location.origin}/${lang}/`, sender: sender || { name: 'Avenue Tissu', email: '', address: '', legalName: '' }, fromOsm: l.origin === 'lead_finder' });
    subject.value = m.subject; body.value = m.body; body.rows = Math.min(26, m.body.split('\n').length + 1); // the whole message shows, opt-out included
    opens.innerHTML = [mailOk ? `<a class="btn ghost" href="mailto:${esc(l.email)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}">Open in my e-mail</a>` : '', waOk ? `<a class="btn ghost" href="https://wa.me/${C.waNumber(l.phone, l.country)}?text=${encodeURIComponent(m.body)}" target="_blank" rel="noopener noreferrer">Open in WhatsApp</a>` : ''].join('');
    box.querySelectorAll<HTMLButtonElement>('[data-fm]').forEach(b => { const on = b.dataset.fm === lang; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  };
  show(l.lang === 'en' ? 'en' : 'fr');
  box.addEventListener('click', async e => {
    const t = e.target as Element, lang = t.closest<HTMLElement>('[data-fm]'), copy = t.closest<HTMLButtonElement>('[data-copy]'), sent = t.closest<HTMLButtonElement>('[data-sent]');
    if (lang) show(lang.dataset.fm as 'fr' | 'en');
    if (copy) { try { await navigator.clipboard.writeText(`${subject.value}\n\n${body.value}`); copy.textContent = 'Copied'; } catch { body.select(); } }
    if (sent) {
      sent.disabled = true;
      try {
        await api(`${PATH}/${l.id}/notes`, { method: 'POST', body: { text: `First message sent: ${subject.value}` } });
        if (l.stage === 'new') await api(`${PATH}/${l.id}`, { method: 'PATCH', body: { stage: 'contacted' } });
        sessionStorage.setItem('linore.crm.flash', 'Marked as contacted.'); window.dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (err) { sent.disabled = false; sent.insertAdjacentHTML('afterend', failure(err, 'It could not be saved.')); }
    }
  });
}

// ---------- interested visitors ----------
function visitorsPage(owner: boolean): Page {
  return { title: 'Interested visitors', html: owner
    ? `<p class="crm-intro">Visitors stay anonymous. When one of them writes to you (a chat with Lina, the contact form or the newsletter), they appear in Leads and quotes with the journey of their visit.</p>${interestedPanel()}`
    : signInAgain('owner'), bind: r => { toTop('visitors'); bindInterested(r, owner); } };
}

export function googleAds(): Page {
  const l = (en: string, fr: string) => alang() === 'fr' ? fr : en;
  return { title: 'Google Ads', html: `<section class="panel"><h2>Google Shopping</h2><p>${l('Use Merchant Center for free listings after the catalogue and business are verified. Paid Shopping and Search campaigns use a separate budget.', 'Utilisez Merchant Center pour les fiches gratuites après vérification du catalogue et de l’entreprise. Les campagnes Shopping et Recherche payantes ont un budget distinct.')}</p><p>${l('AdSense is for publishers who display ads on their site.', 'AdSense rémunère les éditeurs qui affichent des publicités sur leur site.')}</p><p><a href="https://support.google.com/merchants/answer/13889434" target="_blank" rel="noopener">Google Merchant Center</a> · <a href="https://support.google.com/google-ads/answer/10486536" target="_blank" rel="noopener">Google Ads</a></p></section>` };
}
