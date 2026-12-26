// E-mail campaigns (server data: src/worker/crm.ts). The owner writes a campaign (French first, other languages
// optional), sees it as recipients will (why they receive it, the sender, a one-click unsubscribe link), checks who may
// receive it and why others may not, and exports the list for Zoho Campaigns. The Send button stays off until an e-mail
// service is connected (docs/EMAIL_SETUP.md): NOTHING IS EVER SENT FROM HERE.
// Zoho Campaigns accepts only people who signed up, so its export holds the newsletter's opt-ins; professionals reached
// on the lawful B2B basis (France) have their own export, for one-at-a-time messages from the owner's own mailbox.
import { api } from './live.ts';
import { esc, num, pill } from './admin-ui.ts';
import { tr } from './admin-i18n.ts';
import type { Page } from './admin.ts';
import { failure, signInAgain } from './admin-session.ts';
import { countryName } from './admin-visitors.ts';
import { day, isoDay } from './admin-crm.ts';
import * as C from '../core/crm.ts';
import type { Lang } from '../core/types.ts';

type Camp = { id: string; name: string; kind: C.CampaignKind; subject: Partial<Record<Lang, string>>; body: Partial<Record<Lang, string>>; created: string; updated: string };
type Overview = { campaigns: Camp[]; sender: C.Sender; senderIncomplete: boolean; sending: { connected: boolean }; optouts: number; subscribers: { count: number; latest: { email: string; lang: string; consent_at: string; consent_source: string; country: string }[] } };
type Person = { id: string; email: string; first: string; last: string; company: string; phone: string; city: string; country: string; lang: Lang; basis: C.Basis; consentAt: string; consentSource: string; consentText: string; reason: string; unsubscribe: string };
type Audience = { kind: C.CampaignKind; included: Person[]; total: number; excluded: Partial<Record<C.Excluded, number>>; byLang: Record<string, number>; sender: C.Sender; senderIncomplete: boolean; sending: { connected: boolean } };
const P = '/api/admin/crm';
const LANG_NAME: Record<Lang, string> = { fr: 'French', en: 'English', es: 'Spanish', de: 'German', it: 'Italian', ar: 'Arabic' };
const KIND: Record<C.CampaignKind, string> = { newsletter: 'Newsletter', b2b: 'Professional offer' };
const SOURCE: Record<string, string> = { newsletter_form: 'Newsletter form', contact_form: 'Contact form', team: 'Added by the team' };
const langsOf = (c: Pick<Camp, 'subject' | 'body'>) => C.LANG_CODES.filter(l => c.subject[l]?.trim() && c.body[l]?.trim());

function download(name: string, text: string) {
  // no byte-order mark: Zoho Campaigns reads UTF-8 and maps the first column by its exact name
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const csvOf = (people: Person[]) => C.toCsv([C.ZOHO_HEADERS, ...people.map(p => [p.email, p.first, p.last, p.company, p.phone, p.city, p.country, p.lang,
  p.basis === 'opt_in' ? 'Opt-in (signed up)' : 'Professional, France (legitimate interest)', p.consentAt, p.consentSource, p.consentText, p.reason, p.unsubscribe])]);
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'campagne';

function composer(c: Camp | null) {
  const v = (l: Lang, k: 'subject' | 'body') => esc(c?.[k][l] || '');
  const other = C.LANG_CODES.filter(l => l !== 'fr');
  return `<form class="form" data-camp novalidate><input type="hidden" name="id" value="${esc(c?.id || '')}">
<label class="f"><span>Campaign name (only you see it)</span><input name="name" maxlength="80" value="${esc(c?.name || '')}" placeholder="For example: Christmas fabrics 2026"></label>
<fieldset class="f"><legend>Who is it for?</legend><div class="checks stack">
<label><input type="radio" name="kind" value="newsletter"${c?.kind !== 'b2b' ? ' checked' : ''}> <span><b>Newsletter</b> · <span>people who signed up (they said yes)</span></span></label>
<label><input type="radio" name="kind" value="b2b"${c?.kind === 'b2b' ? ' checked' : ''}> <span><b>Professional offer</b> · <span>dressmakers, workshops, schools and shops (in France, allowed for offers about fabric for their work)</span></span></label></div></fieldset>
<label class="f"><span>Subject (French)</span><input name="s-fr" maxlength="150" value="${v('fr', 'subject')}"></label>
<label class="f"><span>Message (French)</span><textarea name="b-fr" rows="10" maxlength="8000">${v('fr', 'body')}</textarea></label>
<details${other.some(l => c?.subject[l] || c?.body[l]) ? ' open' : ''}><summary>Other languages (optional)</summary><p class="muted small">People whose language is filled in here get it; everyone else gets the French.</p>
${other.map(l => `<details class="lang-block"${c?.subject[l] || c?.body[l] ? ' open' : ''}><summary>${esc(LANG_NAME[l])}</summary><label class="f"><span>Subject</span><input name="s-${l}" maxlength="150" value="${v(l, 'subject')}"${l === 'ar' ? ' dir="rtl"' : ''} lang="${l}"></label><label class="f"><span>Message</span><textarea name="b-${l}" rows="6" maxlength="8000"${l === 'ar' ? ' dir="rtl"' : ''} lang="${l}">${v(l, 'body')}</textarea></label></details>`).join('')}</details>
<p class="muted small">Every e-mail ends by itself with why the person receives it, your sender identity and a one-click unsubscribe link. No tracking pixel is ever added.</p>
<p class="actions"><button class="btn">Save draft</button>${c ? '<button type="button" class="btn ghost bad" data-del-camp>Delete draft</button>' : ''}<span role="status" data-camp-msg></span></p></form>`;
}
function preview(c: Camp, sender: C.Sender, lang: Lang) {
  const reason = C.reasonText({ consentAt: `${isoDay()}T09:00:00Z`, origin: c.kind === 'b2b' ? 'lead_finder' : 'newsletter', lang }, c.kind === 'b2b' ? 'b2b' : 'opt_in', sender.name, lang);
  const m = C.renderMail(c, lang, { reason, sender, unsubscribe: `${location.origin}/api/unsubscribe?…` });
  return `<div class="mail" dir="${m.lang === 'ar' ? 'rtl' : 'ltr'}" lang="${m.lang}" data-no-tr><p class="mail-h"><b>${esc(sender.name)}</b> &lt;${esc(sender.email)}&gt;</p><p class="mail-s">${esc(m.subject || '—')}</p>
<div class="mail-body">${esc(m.body || '—')}</div><div class="mail-foot">${m.footer.map(f => `<p>${esc(f)}</p>`).join('')}</div></div>`;
}
function audienceHtml(a: Audience) {
  const optIn = a.included.filter(p => p.basis === 'opt_in').length, pro = a.included.length - optIn;
  const reasons = (Object.entries(a.excluded) as [C.Excluded, number][]).sort((x, y) => y[1] - x[1]);
  return `<p class="big"><b>${num(a.total)}</b> <span>${a.total === 1 ? 'person may receive it' : 'people may receive it'}</span></p>
${a.total ? `<ul class="plain">${optIn ? `<li><b>${num(optIn)}</b> <span>signed up for the newsletter</span></li>` : ''}${pro ? `<li><b>${num(pro)}</b> <span>professionals in France (offer about their trade)</span></li>` : ''}</ul>
<p class="muted small">${Object.entries(a.byLang).map(([l, n]) => `<span>${esc(LANG_NAME[l as Lang] || l)}</span> <b>${num(n)}</b>`).join(' · ')}</p>` : ''}
${reasons.length ? `<h3>Not included, and why</h3><ul class="plain excl">${reasons.map(([r, n]) => `<li><b>${num(n)}</b> <span>${esc(C.EXCLUDED_LABEL[r] || r)}</span></li>`).join('')}</ul>` : ''}
${a.senderIncomplete ? '<p class="flash bad">Fill in your sender identity below before any campaign: the law requires the company name, a postal address and an e-mail in every message.</p>' : ''}
<div class="actions exports">${optIn ? '<button type="button" class="btn ghost" data-export="opt_in">Export for Zoho Campaigns (CSV)</button>' : ''}${pro ? '<button type="button" class="btn ghost" data-export="b2b">Export professional contacts (CSV)</button>' : ''}</div>
${pro ? '<p class="muted small">Zoho Campaigns accepts only people who signed up, so professionals are not in its file. Write to them yourself, a few a day, from your own mailbox (each lead has a ready first message).</p>' : ''}
<p class="actions"><button type="button" class="btn" disabled aria-describedby="send-why">Send</button></p><p id="send-why" class="muted small">Sending is off until an e-mail service is connected (see above). Nothing is ever sent without your OK.</p>`;
}
const senderForm = (s: C.Sender, incomplete: boolean) => `<form class="form" data-sender>${incomplete ? '<p class="flash bad">Your sender identity is not complete. The law requires it in every e-mail.</p>' : ''}<div class="cols">
<label class="f"><span>Name shown as the sender</span><input name="name" maxlength="80" value="${esc(s.name)}"></label><label class="f"><span>Reply e-mail</span><input name="email" type="email" maxlength="254" value="${esc(s.email)}"></label>
<label class="f"><span>Company name (as registered)</span><input name="legalName" maxlength="120" value="${esc(s.legalName)}"></label><label class="f"><span>Postal address</span><input name="address" maxlength="200" value="${esc(s.address)}"></label></div>
<p class="actions"><button class="btn ghost">Save sender identity</button><span role="status" data-sender-msg></span></p></form>`;

export async function campaignsPage(owner: boolean, sel: string): Promise<Page> {
  const title = 'E-mail campaigns';
  if (!owner) return { title, html: signInAgain('owner') };
  let o: Overview;
  try { o = await api<Overview>(`${P}/campaigns`); }
  catch (e) { return { title, html: failure(e, 'The campaigns could not be loaded.') }; }
  const c = o.campaigns.find(x => x.id === sel) || null, editing = !!c || sel === 'new' || !o.campaigns.length;
  const flash = sessionStorage.getItem('linore.crm.flash') || '';
  sessionStorage.removeItem('linore.crm.flash');
  return { title, html: `<div class="crm camp">${flash ? `<p class="flash ok" role="status">${esc(flash)}</p>` : ''}
<section class="panel send-off"><h2>Sending is off</h2><p>No e-mail service is connected, so nothing can be sent from the back office. Write a campaign here, check who may receive it, then export the list to Zoho Campaigns and send it from there.</p>
<details><summary>What is needed to send from here</summary><ol>
<li>A Zoho Campaigns account (free up to 500 contacts and 2,000 e-mails a month) or another newsletter service.</li>
<li>The shop’s own domain, verified in that service (SPF, DKIM and DMARC records), so e-mails do not land in spam.</li>
<li>The service’s key, saved on the server as a secret by the person who runs the website, never typed in a page.</li>
<li>Your OK for each campaign. The full checklist is in docs/EMAIL_SETUP.md.</li></ol></details></section>
<div class="grid2"><section class="panel"><h2>Campaigns</h2>${o.campaigns.length ? `<ul class="camp-list">${o.campaigns.map(x => `<li${x.id === c?.id ? ' aria-current="true"' : ''}><a href="#/marketing/${esc(x.id)}" data-no-tr>${esc(x.name)}</a> ${pill(KIND[x.kind] || x.kind, x.kind === 'b2b' ? 'info' : 'ok')}<small>${langsOf(x).map(l => `<span>${l.toUpperCase()}</span>`).join(' ')} · <span>Updated</span> <time>${esc(day(x.updated))}</time></small></li>`).join('')}</ul>` : '<p class="muted">No campaign yet.</p>'}
<p><a class="btn" href="#/marketing/new">New campaign</a></p></section>
<section class="panel"><h2>Your lists</h2><div class="kpis mini"><div class="kpi"><span>Newsletter subscribers</span><strong>${num(o.subscribers.count)}</strong></div><div class="kpi"><span>Unsubscribed addresses</span><strong>${num(o.optouts)}</strong></div></div>
${o.subscribers.latest.length ? `<h3>Latest sign-ups</h3><div class="tbl"><table><thead><tr><th>E-mail</th><th>Signed up</th><th>Language</th><th>Where</th></tr></thead><tbody>${o.subscribers.latest.map(s => `<tr><td data-label="E-mail" data-no-tr>${esc(s.email)}</td><td data-label="Signed up"><time>${esc(day(s.consent_at))}</time></td><td data-label="Language">${esc(LANG_NAME[s.lang as Lang] || '—')}</td><td data-label="Where"><span>${esc(SOURCE[s.consent_source] || s.consent_source || '—')}</span>${s.country ? ` · <span data-no-tr>${esc(countryName(s.country))}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sign-ups from the shop’s newsletter form appear here, with the proof of their consent.</p>'}</section></div>
${editing ? `<section class="panel" data-composer><h2>${c ? 'Edit campaign' : 'New campaign'}</h2>${composer(c)}</section>` : ''}
${c ? `<div class="grid2"><section class="panel"><h2>Preview</h2><div class="chips" role="group" aria-label="Language">${langsOf(c).map((l, i) => `<button type="button" class="chip${i ? '' : ' on'}" data-preview="${l}" aria-pressed="${!i}">${esc(LANG_NAME[l])}</button>`).join('')}</div><div data-preview-box>${preview(c, o.sender, langsOf(c)[0] || 'fr')}</div></section>
<section class="panel"><h2>Who will receive it</h2><div data-audience aria-live="polite"><p class="muted">Loading…</p></div></section></div>` : ''}
<div class="grid2"><section class="panel"><h2>Sender identity</h2>${senderForm(o.sender, o.senderIncomplete)}</section>
<section class="panel"><h2>Unsubscribes</h2><p><b>${num(o.optouts)}</b> <span>addresses will never receive a campaign.</span></p>
<form class="form" data-optouts><label class="f"><span>Add addresses that unsubscribed elsewhere (for example Zoho Campaigns’ unsubscribe list)</span><textarea name="text" rows="3" placeholder="${esc(tr('one or more e-mail addresses'))}"></textarea></label>
<p class="muted small">They are kept as a one-way code, never as addresses, and checked before every list is built.</p><p class="actions"><button class="btn ghost">Add to the unsubscribe list</button><span role="status" data-optouts-msg></span></p></form></section></div></div>`,
    bind: root => {
      const msg = (sel: string, html: string) => { const el = root.querySelector<HTMLElement>(sel); if (el) el.innerHTML = html; };
      const form = root.querySelector<HTMLFormElement>('[data-camp]');
      form?.addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(form), g = (k: string) => String(f.get(k) || '').trim();
        if (!g('name')) { msg('[data-camp-msg]', '<span class="err">Give the campaign a name.</span>'); form.querySelector<HTMLInputElement>('[name=name]')!.focus(); return; }
        if (!g('s-fr') || !g('b-fr')) { msg('[data-camp-msg]', '<span class="err">Write the French subject and message first.</span>'); return; }
        const subject = Object.fromEntries(C.LANG_CODES.map(l => [l, g(`s-${l}`)]).filter(([, s]) => s)), body = Object.fromEntries(C.LANG_CODES.map(l => [l, g(`b-${l}`)]).filter(([, s]) => s));
        msg('[data-camp-msg]', 'Saving…');
        try {
          const r = await api<{ id: string }>(`${P}/campaigns`, { method: 'POST', body: { id: g('id') || undefined, name: g('name'), kind: g('kind'), subject, body } });
          sessionStorage.setItem('linore.crm.flash', 'Draft saved. Nothing was sent.');
          if (location.hash === `#/marketing/${r.id}`) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = `#/marketing/${r.id}`;
        } catch (err) { msg('[data-camp-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      root.querySelector('[data-del-camp]')?.addEventListener('click', async () => {
        if (!c || !confirm('Delete this draft?')) return;
        try { await api(`${P}/campaigns/${c.id}`, { method: 'DELETE' }); location.hash = '#/marketing'; }
        catch (err) { msg('[data-camp-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      root.querySelectorAll<HTMLButtonElement>('[data-preview]').forEach(b => b.addEventListener('click', () => {
        root.querySelectorAll('[data-preview]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        msg('[data-preview-box]', preview(c!, o.sender, b.dataset.preview as Lang));
      }));
      const box = root.querySelector<HTMLElement>('[data-audience]');
      if (box && c) {
        void api<Audience>(`${P}/campaigns/${c.id}/audience`).then(a => { box.innerHTML = audienceHtml(a); }, err => { box.innerHTML = failure(err, 'The audience could not be checked.'); });
        box.addEventListener('click', async e => {
          const b = (e.target as Element).closest<HTMLButtonElement>('[data-export]');
          if (!b) return;
          b.disabled = true;
          try {
            const a = await api<Audience>(`${P}/campaigns/${c.id}/audience?links=1`), basis = b.dataset.export as C.Basis, people = a.included.filter(p => p.basis === basis);
            download(`lisiavelle-${basis === 'opt_in' ? 'zoho' : 'pros'}-${slug(c.name)}-${isoDay()}.csv`, csvOf(people));
            b.insertAdjacentHTML('afterend', `<span class="muted small"><b>${num(people.length)}</b> <span>rows exported</span></span>`);
          } catch (err) { b.insertAdjacentHTML('afterend', failure(err, 'The export did not work.')); }
          finally { b.disabled = false; }
        });
      }
      const sf = root.querySelector<HTMLFormElement>('[data-sender]')!;
      sf.addEventListener('submit', async e => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(sf)) as Record<string, string>;
        try {
          const r = await api<{ senderIncomplete: boolean }>(`${P}/settings`, { method: 'PUT', body: v });
          sessionStorage.setItem('linore.crm.flash', r.senderIncomplete ? 'Saved. Some details are still missing.' : 'Sender identity saved.');
          dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (err) { msg('[data-sender-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
      const of = root.querySelector<HTMLFormElement>('[data-optouts]')!;
      of.addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const r = await api<{ read: number; added: number; leads: number }>(`${P}/optouts`, { method: 'POST', body: { text: of.text.value } });
          of.reset();
          msg('[data-optouts-msg]', `<b>${num(r.read)}</b> <span>read</span> · <b>${num(r.added)}</b> <span>added</span> · <b>${num(r.leads)}</b> <span>leads marked unsubscribed</span>`);
        } catch (err) { msg('[data-optouts-msg]', `<span class="err">${esc((err as Error).message)}</span>`); }
      });
    } };
}
