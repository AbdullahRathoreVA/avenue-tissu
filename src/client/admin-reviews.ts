// Client reviews (owner): what customers wrote on fabric pages. Nothing shows in the shop until it is published, and a
// review is never hidden for being negative. Every review is decided within 7 days (the shop page says so): one
// waiting longer is marked « decision overdue ». Publish, hide, feature, reply. The review invites e-mailed after a real
// delivery (worker/review-invites.ts) are listed with their state, their links and when they go out (a day after
// « delivered », so Undo in the workshop can still withdraw them): they wait here while the mail password is not set,
// then go out by themselves. A refusal the buyer gave another way (e-mail, WhatsApp, phone, shop) is recorded on an
// invite or by address (the shop keeps only a fingerprint of the address). An e-mail Zoho did not confirm is flagged and
// never sent again. The worker's own error texts read in the owner's language; a mail server's words are shown as they
// came, after « Sending failed: ». A link can still be made by hand for an order ("Verified buyer" only for a real order). Reviews are never
// invented, bought or rewritten: the customer's words are shown as written. A review a customer sent by WhatsApp or
// e-mail, or gave in the shop or by phone, can be copied in, in their own words, and is published only once the owner
// confirms the customer agreed; the shop says how it came and that the shop copied it, and never Verified buyer.
// THANK-YOU RULE: no discount or gift is offered for a review; if one ever is, it goes with every honest review, good
// or bad, never depends on the rating, and is shown on the review (see worker/reviews.ts).
import { esc, pill } from './admin-ui.ts';
import { locale } from './admin-i18n.ts';
import { api } from './live.ts';
import { failure, signInAgain } from './admin-session.ts';
import { lastMonths } from './reviews-view.ts';
import { bindMailTest, mailTestHtml } from './admin-mail-test.ts';
import type { Page } from './admin.ts';

type Review = { close?: number; id: string; product: string; rating: number; name: string; body: string; lang: string; created_at: string; status: 'pending' | 'approved' | 'hidden'; verified: number; invited: number; featured: number; reply: string | null; source?: string; consent_at?: string | null; published_at?: string | null; experience?: string | null };
type Reviews = { reviews: Review[]; decisionDays?: number };
const SOURCE: Record<string, string> = { whatsapp: 'sent by WhatsApp', email: 'sent by e-mail', shop: 'given in the shop', phone: 'given by phone', other: 'sent another way' };
type Cat = { products: { id: string; name: Record<string, string>; variants: { id: string }[] }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
type WOrder = { id: string; number: string; created_at: string; who: string; demo: number; lines: { sw: string; name: { fr: string; en: string } }[] };
type Invite = { presumed?: boolean; id: string; number: string; state: string; email: string; lang: string; created_at: string; expires_at: string; sent_at: string | null; reminded_at: string | null; used_at: string | null; error: string | null; sendFrom?: string | null; unconfirmed?: boolean; fabrics: string[]; links: { product: string; name: string; url: string }[]; keyChanged: boolean };
type Invites = { mailer: { ready: boolean; from: string; host: string; error: string | null; errorAt: string | null; lastSent: string | null }; inviteDays: number; reminderDays: number; graceHours?: number; invites: Invite[] };
const STATUS: [Review['status'] | 'all', string][] = [['pending', 'Waiting'], ['approved', 'Published'], ['hidden', 'Hidden'], ['all', 'All']];
const INVITE_STATE: Record<string, [string, 'ok' | 'warn' | 'bad' | 'info' | 'muted']> = {
  waiting: ['waiting to be sent', 'warn'], sending: ['being sent', 'info'], sent: ['invite sent', 'ok'], reminding: ['reminder being sent', 'info'], reminded: ['invite and reminder sent', 'ok'],
  used: ['review received', 'ok'], refused: ['the buyer refused review invites', 'muted'], stopped: ['stopped by you', 'muted'], 'no-email': ['no e-mail address: send the link yourself', 'warn'], failed: ['not delivered: the address was refused', 'bad'], expired: ['link expired', 'muted'],
};
/** The fixed texts the worker keeps on an invite (worker/review-invites.ts): they read in the owner's language. Any other
 * text is the mail server's own words, shown as they came after « Sending failed: ». */
const INVITE_ERRORS = ['Interrupted while sending.', 'The reminder was interrupted.', 'No fabric of this order is on the shop any more.', 'This address cannot be used in an e-mail.', 'The owner key changed after this invite was made: its link can no longer be e-mailed.'];
const inviteError = (e: string) => (INVITE_ERRORS.includes(e) ? esc(e) : `<span>Sending failed:</span> <span data-no-tr>${esc(e)}</span>`);
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'];
const stars = (n: number) => `<span class="stars" role="img" aria-label="${n} out of 5"><span aria-hidden="true">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span></span>`;
const day = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)); } catch { return iso.slice(0, 10); } };
const moment = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(0, 16).replace('T', ' '); } };
const monthName = (ym: string) => { try { return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 15))); } catch { return ym; } };
const when = (label: string, iso: string | null | undefined, f = day) => (iso ? `<span class="inv-when"><span>${label}</span> <time data-no-tr datetime="${esc(iso)}">${esc(f(iso))}</time></span>` : '');

export async function reviewsPage(liveOwner: boolean): Promise<Page> {
  const title = 'Client reviews';
  if (!liveOwner) return { title, html: signInAgain('owner') };
  let list: Review[] = [], decisionDays = 7, cat: Cat = { products: [], paths: {}, fabricSeg: {} };
  try {
    let j: Reviews;
    [j, cat] = await Promise.all([
      api<Reviews>('/api/admin/reviews', {}, true),
      fetch('/data/catalog.json').then(r => r.json() as Promise<Cat>).catch(() => cat),
    ]);
    list = j.reviews; decisionDays = j.decisionDays || decisionDays;
  } catch (e) { return { title, html: failure(e, 'The reviews could not be loaded.') }; }
  const fabric = (id: string) => { if (id === 'shop') return 'The shop (service, delivery)'; const p = cat.products.find(x => x.id === id); return p ? (p.name.fr || p.name.en || id) : id; };
  const href = (id: string, l = 'fr') => { if (id === 'shop') return `/${l}/avis/`;  const s = cat.paths[`${l}:${id}`]; return s ? `/${l}/${cat.fabricSeg[l]}/${s}/` : `/${l}/${cat.fabricSeg[l] || 'tissu'}/?id=${encodeURIComponent(id)}`; };
  const count = (s: string) => s === 'all' ? list.length : list.filter(r => r.status === s).length;
  let filter: string = count('pending') ? 'pending' : 'all';
  // the shop page promises a decision within decisionDays days: a review waiting longer is flagged
  const overdue = (r: Review) => r.status === 'pending' && Date.now() - Date.parse(r.created_at) > decisionDays * 864e5;
  const dates = (r: Review) => {
    const x = `${when('Published on', r.published_at)}${r.experience ? `<span class="inv-when"><span>Date of experience</span> <span data-no-tr>${esc(monthName(r.experience))}</span></span>` : ''}`;
    return x ? `<p class="muted small inv-dates">${x}</p>` : '';
  };
  const card = (r: Review) => `<article class="panel review st-${r.status}" data-review="${r.id}">
<header>${stars(r.rating)}<b data-no-tr>${esc(r.name)}</b><small>${esc(day(r.created_at))}</small>${pill(r.lang.toUpperCase(), 'muted')}
${r.invited && r.verified ? pill('Invited review', 'info') : ''}${r.verified ? pill('Verified buyer', 'ok') : r.invited ? pill('invited after a Stripe test order', 'muted') : ''}${r.source && r.source !== 'site' ? pill(SOURCE[r.source] || 'sent another way', 'info') : ''}${r.featured ? pill('featured', 'info') : ''}${r.close ? pill('close to the team', 'info') : ''}${pill(r.status === 'approved' ? 'published' : r.status === 'hidden' ? 'hidden' : 'waiting', r.status === 'approved' ? 'ok' : r.status === 'hidden' ? 'muted' : 'warn')}${overdue(r) ? pill('decision overdue', 'bad') : ''}</header>
<p class="review-fabric"><a href="${esc(href(r.product))}" target="_blank" rel="noopener"${r.product === 'shop' ? '' : ' data-no-tr'}>${esc(fabric(r.product))} ↗</a></p>${dates(r)}
<p class="review-body" data-no-tr dir="auto">${esc(r.body).replace(/\n/g, '<br>')}</p>
${r.reply ? `<div class="review-reply"><b>Your reply</b><p data-no-tr dir="auto">${esc(r.reply)}</p></div>` : ''}
<p class="actions">${r.status !== 'approved' ? '<button type="button" class="btn sm" data-set="approved">Publish</button>' : ''}${r.status !== 'hidden' ? '<button type="button" class="btn ghost sm" data-set="hidden">Hide</button>' : ''}
<button type="button" class="btn ghost sm" data-feature="${r.featured ? 0 : 1}">${r.featured ? 'Stop featuring' : 'Feature'}</button><button type="button" class="btn ghost sm" data-close="${r.close ? 0 : 1}">${r.close ? 'Unmark close to the team' : 'Mark close to the team'}</button><button type="button" class="btn ghost sm" data-reply-open>${r.reply ? 'Edit the reply' : 'Reply'}</button><button type="button" class="btn ghost sm bad" data-delete>Delete</button></p>
<form class="form review-reply-form" data-reply hidden><label class="f"><span>Your reply (shown under the review)</span><textarea name="reply" rows="3" maxlength="1200">${esc(r.reply || '')}</textarea></label><p class="actions"><button class="btn sm">Save the reply</button><button type="button" class="btn ghost sm" data-reply-close>Cancel</button></p></form></article>`;
  const listHtml = () => { const xs = list.filter(r => filter === 'all' || r.status === filter); return xs.length ? xs.map(card).join('') : `<p class="empty">${filter === 'pending' ? 'No review waiting.' : 'No review here yet.'}</p>`; };
  const chips = () => STATUS.map(([k, l]) => `<button type="button" class="chip${k === filter ? ' on' : ''}" data-filter="${k}"><span>${l}</span> <b>${count(k)}</b></button>`).join('');

  // ---------- the invites after delivery ----------
  const inviteCard = (i: Invite) => {
    const st = INVITE_STATE[i.state] || [i.state, 'muted'];
    const open = ['waiting', 'sending', 'sent', 'reminding', 'no-email', 'failed'].includes(i.state), refusable = !['refused', 'no-email'].includes(i.state);
    return `<article class="panel invite inv-${esc(i.state)}" data-invite-id="${esc(i.id)}">
<header><b data-no-tr>${esc(i.number || '—')}</b>${pill(st[0], st[1])}${pill(i.lang.toUpperCase(), 'muted')}${i.email ? `<small data-no-tr>${esc(i.email)}</small>` : ''}</header>
<p class="muted small inv-dates">${when('Made on', i.created_at)}${when('Goes out after', i.sendFrom, moment)}${when('Sent on', i.sent_at)}${when('Reminder on', i.reminded_at)}${when('Review on', i.used_at)}${i.state !== 'expired' ? when('Valid until', i.expires_at) : ''}</p>
${i.unconfirmed ? '<p class="flash warn small">Zoho did not confirm this e-mail. It may well have arrived, so it is never sent again: check the Sent folder of the support mailbox.</p>' : i.error && !['sent', 'reminded', 'used'].includes(i.state) ? `<p class="flash bad small">${inviteError(i.error)}</p>` : ''}
${i.keyChanged ? '<p class="muted small">The owner key changed after this invite was made: its links can no longer be shown.</p>' : ''}
${i.presumed ? '<p class="muted small">Nobody marked this parcel Delivered: the invite was made a few days after Shipped, and its e-mail says the parcel should have arrived.</p>' : ''}
${i.links.length ? `<ul class="inv-links">${i.links.map(l => `<li><span data-no-tr>${esc(l.name)}</span><input readonly value="${esc(l.url)}" data-linkval aria-label="Review link"><button type="button" class="btn ghost sm" data-copy>Copy the link</button></li>`).join('')}</ul>` : ''}
${open || refusable ? `<p class="actions">${i.state === 'waiting' && i.email ? '<button type="button" class="btn sm" data-inv-now>Send now</button>' : ''}${open ? '<button type="button" class="btn ghost sm" data-stop>Stop the e-mails for this order</button>' : ''}${refusable ? '<button type="button" class="btn ghost sm" data-refused>The buyer refused review invitations</button>' : ''}</p>` : ''}</article>`;
  };
  const invitesHtml = (d: Invites) => {
    const m = d.mailer, waiting = d.invites.filter(i => i.state === 'waiting').length;
    const status = !m.ready
      ? '<p class="flash warn">Sending is off: the mail password (ZOHO_SMTP_PASSWORD) is not set yet. Invites wait here with their links and go out by themselves once it is set.</p>'
      : m.error
        ? `<p class="flash bad"><b>The last sending failed.</b> <span data-no-tr>${esc(m.error)}</span> ${when('Failed on', m.errorAt)}</p><p class="muted small">Check the app password of the support mailbox in Zoho Mail, then press Send waiting invites now.</p>`
        : `<p class="flash ok">Sending is on: e-mails go out from the shop's support mailbox.</p>`;
    return `${status}<p class="muted small" data-no-tr>${esc(m.from)} · ${esc(m.host)}</p>
<p class="actions"><button type="button" class="btn" data-send-now>Send waiting invites now</button>${waiting ? `<span class="muted small"><span>Waiting</span> <b data-no-tr>${waiting}</b></span>` : ''}</p><div data-send-out aria-live="polite"></div>
${d.invites.length ? d.invites.map(inviteCard).join('') : '<p class="empty">No invite yet. A real order marked Delivered in the workshop gets one.</p>'}`;
  };

  return { title, html: `<p class="muted">Customers write reviews on fabric pages. Nothing appears in the shop until you publish it. Never publish a review that is not genuine, and never change a customer's words: reply under them instead.</p>
<p class="muted">Never hide a review because it is negative: answer it instead. Hide only spam, a review that is not about the fabric, or one that gives personal details.</p>
<p class="muted">Decide on every review within 7 days, as the shop page promises: one waiting longer is marked decision overdue. Anyone may ask why their review was refused, by writing to the support mailbox: answer with the reason.</p>
<div class="actions" data-chips role="group" aria-label="Reviews">${chips()}</div>
<div data-list>${listHtml()}</div>
<section class="panel"><h2>Review invites after delivery</h2>
<p class="muted">A real order marked Delivered in the workshop gets one invite by e-mail, in the buyer's language, with a link for each fabric of the order (valid 60 days). It goes out a day after Delivered was pressed, so Undo in the workshop can still withdraw it. At most one reminder, 7 days later, and none after a review. Every e-mail has a link to refuse, and a refusal is kept for later orders. Stripe test orders never get one.</p>
<p class="muted">No discount or gift is offered for a review. If a thank-you is ever offered, it goes with every honest review, good or bad, is never tied to the rating, and is shown on the review.</p>
<div data-invites aria-live="polite"><p class="muted">Loading…</p></div>
<form class="form" data-refusal><h3>Record a refusal</h3><p class="muted">A buyer told you by e-mail, by WhatsApp, by phone or in the shop that they want no review invitation? Type their e-mail address. Only a fingerprint of it is kept: their open invites stop, and no invite goes to it again.</p>
<div class="cols"><label class="f"><span>The buyer's e-mail address</span><input name="email" type="email" maxlength="254" required autocomplete="off" spellcheck="false"></label></div>
<p class="actions"><button class="btn ghost">Record the refusal</button></p></form><div data-refusal-out aria-live="polite"></div></section>
${mailTestHtml()}
<section class="panel"><details class="add-review"><summary><h2>Add a review a customer sent you</h2></summary>
<p class="muted">For a review a customer sent you by WhatsApp or e-mail, or told you in the shop or by phone. Copy their own words exactly. The shop shows how it reached you and that you copied it with their agreement; it never shows Verified buyer.</p>
<form class="form" data-add><div class="cols"><label class="f"><span>Fabric</span><select name="product" required>${cat.products.map(p => `<option value="${esc(p.id)}">${esc(p.name.fr || p.name.en || p.id)}</option>`).join('')}</select></label>
<label class="f"><span>Rating</span><select name="rating">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${'★'.repeat(n)} ${n}/5</option>`).join('')}</select></label>
<label class="f"><span>Customer's first name</span><input name="name" maxlength="40" required autocomplete="off"></label>
<label class="f"><span>Language</span><select name="lang">${LANGS.map(l => `<option value="${l}">${l.toUpperCase()}</option>`).join('')}</select></label>
<label class="f"><span>Received by</span><select name="source" required><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option><option value="shop">In the shop</option><option value="phone">Phone</option><option value="other">Other</option></select></label>
<label class="f"><span>Month of the experience (optional)</span><select name="month" data-no-tr><option value="">—</option>${lastMonths(new Date()).map(m => `<option value="${m}">${esc(monthName(m))}</option>`).join('')}</select></label></div>
<label class="f"><span>Their words, exactly as they wrote or said them</span><textarea name="body" rows="4" maxlength="1200" required></textarea></label>
<label class="chk"><input type="checkbox" name="consent"> The customer gave these words and agreed that the shop publishes them</label>
<label class="chk"><input type="checkbox" name="publish"> Publish now</label>
<p class="actions"><button class="btn">Add the review</button></p></form><div data-add-out aria-live="polite"></div></details></section>
<section class="panel"><h2>Ask for a review</h2><p class="muted">Choose an order and a fabric from it: you get a link to send yourself (WhatsApp or e-mail). A review sent from a link made for a real order shows Verified buyer; Stripe test orders never do.</p>
<form class="form" data-invite><div class="cols"><label class="f"><span>Order</span><select name="order" required><option value="">Loading the orders…</option></select></label><label class="f"><span>Fabric</span><select name="product" required></select></label>
<label class="f"><span>Page language</span><select name="lang">${LANGS.map(l => `<option value="${l}">${l.toUpperCase()}</option>`).join('')}</select></label></div><p class="actions"><button class="btn">Make the link</button></p></form><div data-invite-out aria-live="polite"></div></section>`,
    bind: root => {
      bindMailTest(root);
      const listEl = root.querySelector<HTMLElement>('[data-list]')!, chipsEl = root.querySelector<HTMLElement>('[data-chips]')!;
      const redraw = () => { listEl.innerHTML = listHtml(); chipsEl.innerHTML = chips(); };
      const reload = async () => { const j = await api<Reviews>('/api/admin/reviews', {}, true); list = j.reviews; decisionDays = j.decisionDays || decisionDays; redraw(); };
      const copy = async (btn: HTMLElement) => {
        const i = btn.closest('li')?.querySelector<HTMLInputElement>('[data-linkval]');
        if (!i) return;
        i.select();
        try { await navigator.clipboard.writeText(i.value); btn.textContent = 'Copied.'; } catch { /* selected for a manual copy */ }
      };
      chipsEl.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-filter]'); if (b) { filter = b.dataset.filter!; redraw(); } });
      listEl.addEventListener('click', async e => {
        const el = e.target as HTMLElement, art = el.closest<HTMLElement>('[data-review]');
        if (!art) return;
        const id = art.dataset.review!, form = art.querySelector<HTMLFormElement>('[data-reply]')!;
        if (el.closest('[data-reply-open]')) { form.hidden = false; form.querySelector('textarea')!.focus(); return; }
        if (el.closest('[data-reply-close]')) { form.hidden = true; return; }
        const set = el.closest<HTMLElement>('[data-set]'), feat = el.closest<HTMLElement>('[data-feature]'), near = el.closest<HTMLElement>('[data-close]'), del = el.closest('[data-delete]');
        if (!set && !feat && !near && !del) return;
        if (del && !confirm('Delete this review for good? Use it only for spam; otherwise choose Hide.')) return;
        // a review copied in by the owner needs the customer's agreement on record before it is published
        const rv = list.find(x => x.id === id), needsConsent = set?.dataset.set === 'approved' && rv && rv.source && rv.source !== 'site' && !rv.consent_at;
        if (needsConsent && !confirm('Did the customer agree that the shop publishes their words? Publish only if they did.')) return;
        try {
          if (del) await api(`/api/admin/reviews/${id}`, { method: 'DELETE' }, true);
          else await api(`/api/admin/reviews/${id}`, { method: 'POST', body: set ? { status: set.dataset.set, ...(needsConsent ? { consent: true } : {}) } : near ? { close: near.dataset.close === '1' } : { featured: feat!.dataset.feature === '1' } }, true);
          await reload();
        } catch (err) { art.insertAdjacentHTML('beforeend', failure(err, 'The change could not be saved.')); }
      });
      listEl.addEventListener('submit', async e => {
        e.preventDefault();
        const form = e.target as HTMLFormElement, art = form.closest<HTMLElement>('[data-review]')!;
        try { await api(`/api/admin/reviews/${art.dataset.review}`, { method: 'POST', body: { reply: (form.elements.namedItem('reply') as HTMLTextAreaElement).value } }, true); await reload(); }
        catch (err) { form.insertAdjacentHTML('beforeend', failure(err, 'The reply could not be saved.')); }
      });
      // the invites after delivery: state, links, send now, stop, a refusal the buyer gave another way
      const invBox = root.querySelector<HTMLElement>('[data-invites]')!;
      const loadInvites = async () => {
        try { invBox.innerHTML = invitesHtml(await api<Invites>('/api/admin/reviews/invites', {}, true)); }
        catch (err) { invBox.innerHTML = failure(err, 'The invites could not be loaded.'); }
      };
      invBox.addEventListener('click', async e => {
        const el = e.target as HTMLElement;
        const c = el.closest<HTMLElement>('[data-copy]'); if (c) { void copy(c); return; }
        if (el.closest('[data-send-now]')) {
          const b = el.closest<HTMLButtonElement>('[data-send-now]')!;
          b.disabled = true;
          try {
            const r = await api<{ mailer: boolean; sent: number; reminded: number; unconfirmed?: number; failed: number; waiting: number }>('/api/admin/reviews/invites/send', { method: 'POST' }, true);
            await loadInvites();
            invBox.querySelector<HTMLElement>('[data-send-out]')!.innerHTML = r.mailer ? `<p class="flash ok" role="status"><span>Invites sent</span> <b>${r.sent}</b> · <span>Reminders sent</span> <b>${r.reminded}</b>${r.unconfirmed ? ` · <span>Not confirmed by Zoho</span> <b>${r.unconfirmed}</b>` : ''} · <span>Addresses refused</span> <b>${r.failed}</b> · <span>Still waiting</span> <b>${r.waiting}</b></p>` : '<p class="flash warn" role="status">Nothing was sent: the mail password is not set yet.</p>';
          } catch (err) { invBox.querySelector<HTMLElement>('[data-send-out]')!.innerHTML = failure(err, 'The invites could not be sent.'); b.disabled = false; }
          return;
        }
        const art = el.closest<HTMLElement>('[data-invite-id]');
        if (!art) return;
        const now = el.closest<HTMLButtonElement>('[data-inv-now]');
        if (now) {
          now.disabled = true;
          try { await api(`/api/admin/reviews/invites/${art.dataset.inviteId}`, { method: 'POST', body: { action: 'now' } }, true); await loadInvites(); }
          catch (err) { now.disabled = false; art.insertAdjacentHTML('beforeend', failure(err, 'The invite could not be sent.')); }
          return;
        }
        const stop = el.closest('[data-stop]'), refused = el.closest('[data-refused]');
        if (stop && confirm('Stop the e-mails for this order? Its links keep working until they expire.')) {
          try { await api(`/api/admin/reviews/invites/${art.dataset.inviteId}`, { method: 'POST', body: { action: 'stop' } }, true); await loadInvites(); }
          catch (err) { art.insertAdjacentHTML('beforeend', failure(err, 'The change could not be saved.')); }
        }
        if (refused && confirm('The buyer refused review invitations? No invite e-mail goes to this address again, for this order or a later one.')) {
          try { await api(`/api/admin/reviews/invites/${art.dataset.inviteId}`, { method: 'POST', body: { action: 'refused' } }, true); await loadInvites(); }
          catch (err) { art.insertAdjacentHTML('beforeend', failure(err, 'The refusal could not be recorded.')); }
        }
      });
      // a refusal by address: only a fingerprint of the address is kept
      const refusal = root.querySelector<HTMLFormElement>('[data-refusal]')!, refusalOut = root.querySelector<HTMLElement>('[data-refusal-out]')!;
      refusal.addEventListener('submit', async e => {
        e.preventDefault();
        const input = refusal.elements.namedItem('email') as HTMLInputElement;
        try {
          const r = await api<{ already: boolean }>('/api/admin/reviews/optouts', { method: 'POST', body: { email: input.value } }, true);
          refusalOut.innerHTML = `<p class="flash ok" role="status">${r.already ? 'This address had already refused review invites.' : 'Refusal recorded: no review invite will go to this address.'}</p>`;
          refusal.reset(); await loadInvites();
        } catch (err) { refusalOut.innerHTML = /address required/.test((err as Error).message) ? '<p class="flash bad">Type a valid e-mail address.</p>' : failure(err, 'The refusal could not be recorded.'); }
      });
      void loadInvites();
      // a review the customer sent another way
      const add = root.querySelector<HTMLFormElement>('[data-add]'), addOut = root.querySelector<HTMLElement>('[data-add-out]')!;
      add?.addEventListener('submit', async e => {
        e.preventDefault();
        const v = (n: string) => (add.elements.namedItem(n) as HTMLInputElement).value, on = (n: string) => (add.elements.namedItem(n) as HTMLInputElement).checked;
        if (on('publish') && !on('consent')) { addOut.innerHTML = '<p class="flash bad">Tick that the customer agreed before publishing.</p>'; return; }
        try {
          const r = await api<{ status: string }>('/api/admin/reviews', { method: 'POST', body: { product: v('product'), rating: Number(v('rating')), name: v('name'), body: v('body'), lang: v('lang'), source: v('source'), month: v('month'), consent: on('consent'), publish: on('publish') } }, true);
          addOut.innerHTML = `<p class="flash ok">${r.status === 'approved' ? 'Review added and published.' : 'Review added: it waits under Waiting until you publish it.'}</p>`;
          add.reset(); await reload();
        } catch (err) {
          const why = (err as Error).message;
          addOut.innerHTML = /contact details/.test(why) ? '<p class="flash bad">Remove the phone number, e-mail or link from the text: they are never published.</p>' : /too short/.test(why) ? '<p class="flash bad">The text is too short.</p>' : failure(err, 'The review could not be added.');
        }
      });
      // ask for a review by hand: the live workshop's recent orders, then a fabric from the chosen order
      const inv = root.querySelector<HTMLFormElement>('[data-invite]')!, out = root.querySelector<HTMLElement>('[data-invite-out]')!;
      const orderSel = inv.elements.namedItem('order') as HTMLSelectElement, productSel = inv.elements.namedItem('product') as HTMLSelectElement;
      const byVariant = new Map(cat.products.flatMap(p => p.variants.map(v => [v.id, p.id] as [string, string])));
      let orders: WOrder[] = [];
      const fabrics = () => { const o = orders.find(x => x.id === orderSel.value); productSel.innerHTML = o ? [...new Set(o.lines.map(l => byVariant.get(l.sw)).filter((x): x is string => !!x))].map(id => `<option value="${esc(id)}">${esc(fabric(id))}</option>`).join('') : ''; };
      void api<{ orders: WOrder[] }>('/api/staff/orders', {}, true).then(j => {
        orders = j.orders.slice().reverse();
        orderSel.innerHTML = orders.length ? orders.map(o => `<option value="${esc(o.id)}">${esc(`${o.number || '—'} · ${o.who} · ${day(o.created_at)}${o.demo ? ' · test Stripe' : ''}`)}</option>`).join('') : '<option value="">No recent order</option>';
        fabrics();
      }).catch(err => { orderSel.innerHTML = '<option value="">No recent order</option>'; out.innerHTML = failure(err, 'The orders could not be loaded.'); });
      orderSel.addEventListener('change', fabrics);
      inv.addEventListener('submit', async e => {
        e.preventDefault();
        if (!orderSel.value || !productSel.value) return;
        try {
          const r = await api<{ token: string; real: boolean }>('/api/admin/reviews/invite', { method: 'POST', body: { order: orderSel.value, product: productSel.value } }, true);
          const link = `${location.origin}${href(productSel.value, (inv.elements.namedItem('lang') as HTMLSelectElement).value)}#review=${r.token}`;
          out.innerHTML = `<div class="pinbox"><p>Review link (works once, for this fabric):</p><p><input readonly value="${esc(link)}" data-linkval style="width:100%"></p><p class="actions"><button type="button" class="btn ghost sm" data-copy>Copy the link</button><span class="muted small" data-copied aria-live="polite"></span></p>
<p class="muted small">${r.real ? 'This order is real: the review will show Verified buyer.' : 'This is a Stripe test order: the review will not show Verified buyer.'}</p></div>`;
          out.querySelector('[data-copy]')!.addEventListener('click', async () => { const i = out.querySelector<HTMLInputElement>('[data-linkval]')!; i.select(); try { await navigator.clipboard.writeText(i.value); out.querySelector('[data-copied]')!.textContent = 'Copied.'; } catch { /* selected for a manual copy */ } });
        } catch (err) { out.innerHTML = failure(err, 'The link could not be made.'); }
      });
    } };
}
