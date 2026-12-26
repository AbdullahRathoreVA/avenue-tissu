// AI chats in the back office (owner's point 11, 3 Dec 2026). Read from the server with the owner's session (no key is
// ever typed here), plus, in the demo, the chats made in this browser.
// - The list: conversations that need a person first, with a red badge and the reason; each card says in plain words
//   which language to answer in (« Répondre en anglais »), from what the visitor really wrote.
// - A conversation in full (#/chats/<id>): every visitor message and every answer, word for word, whichever engine
//   wrote it, the fabrics suggested, times, page, country, device, the visit journey.
// - The team's answer: typed here, it appears in the visitor's open chat on the website and is kept for their next
//   visit; while a person answers, the AI stays quiet in that conversation (15 minutes after the last message).
//   One tap translates the answer into the visitor's language; the text as written is kept beside it.
// - A visitor who left an e-mail or a phone number can be saved as a lead (Leads and quotes), linked to the visit.
// Reused from the owner's own work: Trendify's chat tab (full conversation, reply inside the open chat, the AI quiet
// for 15 minutes) and Alrobel's Chats page (transcripts, talk-to-a-person hand-off, save as lead).
import { esc, pill } from './admin-ui.ts';
import { api } from './live.ts';
import { alang, locale } from './admin-i18n.ts';
import { signInAgain, failure } from './admin-session.ts';
import { countryName, flag, openJourney, DEVICE } from './admin-visitors.ts';
import { NEED_LABEL, replyIn, replyLang, isRtl, langName, LANG_NAMES, type NeedReason } from './admin-chat-care.ts';

type Thread = { sid: string; at: string; last: string; n: number; replies: number; country: string; page: string; device: string; lang: string; q: string; a: string; need: NeedReason | null; needAt: string | null; person: boolean; contact: string };
type Full = {
  sid: string; at: string; country: string; page: string; pages: string[]; device: string; pageLang: string; lang: string; need: NeedReason | null; needAt: string | null; person: boolean; quietUntil: string | null; email: string; phone: string;
  messages: { id: number; at: string; q: string; a: string; engine: string; products: string[]; page: string; need: NeedReason | null }[];
  replies: { id: number; at: string; text: string; original?: string; lang: string; by: string; seen: boolean }[];
};
export const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i, PHONE = /\+?\d[\d\s().-]{7,}\d/;
const PAGE = 40, LIST_REFRESH = 30_000, THREAD_REFRESH = 10_000;

export const when = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(0, 16).replace('T', ' '); } };
const hm = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(11, 16); } };
/** "12 min", "3 h", "2 d": how long a visitor has been waiting. */
const since = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
export const contactOf = (rows: { q: string }[]) => { const said = rows.map(r => r.q).join(' '); return { email: said.match(EMAIL)?.[0] || '', phone: (said.match(PHONE)?.[0] || '').trim() }; };
const ui = () => alang();
/** « Répondre en anglais »: written in the back office's language as it is, never translated again. */
export const langPill = (code: string) => `<span class="pill pill-lang" data-no-tr>${esc(replyIn(code, ui()))}</span>`;
const needPill = (need: NeedReason, at: string | null) => `<span class="pill pill-need"><span>Needs a person</span></span> <span class="need-why">${esc(NEED_LABEL[need])}</span>${at ? ` <small class="muted"><span>waiting for</span> <span data-no-tr>${esc(since(at))}</span></small>` : ''}`;
const ENGINE: Record<string, string> = { rules: 'Lina (rules-based answer)', person: 'Passed on to the team (the AI stayed quiet)' };
const engineLabel = (e: string) => ENGINE[e] || (e ? 'Lina (AI)' : 'Lina');

// ---------- the list ----------
function card(t: Thread, saved: boolean) {
  const lead = !t.contact ? '' : saved ? `${pill('saved as lead', 'ok')}` : `<button type="button" class="btn ghost sm" data-lead="${esc(t.contact)}" data-sid="${esc(t.sid)}" data-country="${esc(t.country)}" data-said="${esc(`Q: ${t.q} A: ${t.a}`.slice(0, 1500))}">Save as lead</button>`;
  return `<article class="panel chat${t.need ? ' chat-need' : ''}" data-thread="${esc(t.sid)}">
<header>${t.need ? `<p class="need-line">${needPill(t.need, t.needAt)}</p>` : ''}<strong>${esc(when(t.last))}</strong>${t.country ? ` <span class="where">${flag(t.country)}<span>${esc(countryName(t.country))}</span></span>` : ''} ${langPill(t.lang)} ${pill(`${t.n} message${t.n > 1 ? 's' : ''}`, 'muted')}${t.device ? ` ${pill(DEVICE[t.device] || t.device, 'muted')}` : ''}
${t.person ? ` ${pill('A person is answering', 'ok')}` : t.replies ? ` ${pill('Answered by the team', 'ok')}` : ''}${t.contact ? ` <span class="pill pill-ok" data-no-tr>${esc(t.contact)}</span>` : ''}</header>
<p class="q" data-no-tr dir="auto">${esc(t.q)}</p>${t.a ? `<p class="a" data-no-tr dir="auto">${esc(t.a)}${t.a.length >= 160 ? '…' : ''}</p>` : ''}
<p class="actions"><a class="btn sm" href="#/chats/${encodeURIComponent(t.sid)}">${t.need ? 'Open and answer' : 'Open the conversation'}</a>${lead}</p></article>`;
}

/** Save the contact of a conversation as a shared lead, linked to its visit. */
async function saveLead(b: HTMLButtonElement) {
  const contact = b.dataset.lead!, said = b.dataset.said || '', sid = b.dataset.sid || '', country = b.dataset.country || '';
  b.disabled = true;
  try {
    const notes = `${EMAIL.test(contact) ? 'E-mail' : 'Phone'}: ${contact} · AI chat: ${said}`.slice(0, 1600);
    const { id } = await api<{ id: string }>('/api/admin/crm/leads', { method: 'POST', body: { name: contact, source: 'AI chat', city: country ? countryName(country) : '', website: '', notes, stage: 'new' } });
    if (sid) await api('/api/admin/journey/links', { method: 'POST', body: { lead: id, sid } }).catch(() => null);
    b.outerHTML = `${pill('saved as lead', 'ok')} <a href="#/crm">Leads and quotes</a>`;
  } catch (err) { b.disabled = false; b.insertAdjacentHTML('afterend', failure(err, 'The lead could not be saved.')); }
}

/** The number of conversations waiting for a person, on the menu entry (owner only); quiet when the server cannot say. */
export async function menuBadge() {
  const link = document.querySelector<HTMLAnchorElement>('#side-nav a[href="#/chats"]');
  if (!link) return;
  try {
    const { needs } = await api<{ needs: number }>('/api/admin/chats/needs');
    link.querySelector('.nav-badge')?.remove();
    if (needs > 0) link.insertAdjacentHTML('beforeend', ` <span class="nav-badge" data-no-tr title="${esc(alang() === 'fr' ? 'attendent une personne' : 'waiting for a person')}">${needs}</span>`);
  } catch { /* signed out or offline: no badge */ }
}

/** A demo build's chats from this browser's demo shop (admin-sandbox.ts): its section and its « save as lead ». */
export type DemoChats = { html: string; save: (contact: string, said: string) => Promise<void> };
export async function chats(liveOwner: boolean, sid = '', demo?: DemoChats) {
  if (sid && liveOwner) return conversation(decodeURIComponent(sid));
  let live = signInAgain('owner'), list: Thread[] = [], saved = new Set<string>(), total = 0, needs = 0, failed = false;
  if (liveOwner) {
    try {
      const [c, l] = await Promise.all([api<{ threads: Thread[]; needs: number; messages: number }>('/api/admin/chats/threads'), api<{ links: { sid: string }[] }>('/api/admin/journey/links').catch(() => ({ links: [] }))]);
      list = c.threads; total = c.messages; needs = c.needs; saved = new Set(l.links.map(x => x.sid));
      live = list.length ? '' : '<p class="empty">No chat on the website yet. Conversations appear here as soon as a visitor writes to Lina.</p>';
    } catch (e) { failed = true; live = failure(e, 'The chats could not be loaded. Try again in a moment.'); }
  }
  const withContact = list.filter(t => t.contact).length;
  return {
    title: 'AI chats',
    html: `<p>Every conversation visitors had with Lina on the website: open one to read it in full and to answer it yourself. Chats are kept 90 days.</p>
${liveOwner && !failed ? `<p class="actions chat-counts">${needs ? `<button type="button" class="pill pill-need" data-filter="need" aria-pressed="false"><span data-no-tr>${needs}</span> <span>need a person</span></button>` : pill('Nobody is waiting for a person', 'ok')} ${pill(`${list.length} conversations`, 'info')} ${pill(`${total} messages`, 'muted')} ${pill(`${withContact} with contact details`, withContact ? 'ok' : 'muted')}</p>
<p class="muted small">A red badge means the visitor asked for a person or has a problem the AI should not handle alone. Open the conversation and answer: your message appears in their chat on the website, and Lina stays quiet for 15 minutes.</p>` : ''}
<section class="panel"><h2>Website</h2>${live}<div data-convos></div><p class="actions" data-more-wrap hidden><button type="button" class="btn ghost" data-more>Show older conversations</button></p></section>
${demo ? demo.html : ''}`,
    bind: (r: HTMLElement) => {
      const box = r.querySelector<HTMLElement>('[data-convos]')!, moreWrap = r.querySelector<HTMLElement>('[data-more-wrap]')!;
      let shown = 0, onlyNeed = false;
      const rows = () => onlyNeed ? list.filter(t => t.need) : list;
      const draw = (n: number) => { const next = rows().slice(0, n); box.innerHTML = next.map(t => card(t, saved.has(t.sid))).join(''); shown = next.length; moreWrap.hidden = shown >= rows().length; };
      draw(PAGE);
      r.querySelector('[data-more]')?.addEventListener('click', () => draw(shown + PAGE));
      r.querySelector<HTMLButtonElement>('[data-filter=need]')?.addEventListener('click', e => { onlyNeed = !onlyNeed; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(onlyNeed)); draw(PAGE); });
      // new conversations and new requests for a person arrive by themselves while the page is open
      if (liveOwner && !failed) {
        const timer = window.setInterval(async () => {
          if (!document.body.contains(box)) return clearInterval(timer);
          if (document.hidden) return;
          try { const c = await api<{ threads: Thread[] }>('/api/admin/chats/threads'); if (JSON.stringify(c.threads.map(t => [t.sid, t.n, t.need, t.replies])) !== JSON.stringify(list.map(t => [t.sid, t.n, t.need, t.replies]))) { list = c.threads; draw(Math.max(shown, PAGE)); void menuBadge(); } } catch { /* next round */ }
        }, LIST_REFRESH);
      }
      r.addEventListener('click', async e => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-lead]');
        if (!b) return;
        // live chat: a shared lead (server) linked to its visit; a demo build's browser chat: a customer and a ticket there
        if (b.closest('[data-convos]')) return saveLead(b);
        if (!demo) return;
        b.disabled = true;
        await demo.save(b.dataset.lead!, b.dataset.said || '');
        b.closest('p')!.innerHTML = pill('saved as lead (Customers + ticket)', 'ok');
      });
    },
  };
}

// ---------- one conversation, in full ----------
let names: Map<string, { name: string; ref: string }> | null = null;
/** Names and item numbers of the shop's fabrics, to show what Lina suggested. */
async function fabricNames() {
  if (names) return names;
  try {
    const j = await fetch('/data/catalog.json').then(r => r.json()) as { products: { id: string; ref?: string; name: Record<string, string> }[] };
    names = new Map(j.products.map(p => [p.id, { name: p.name[alang()] || p.name.fr || p.id, ref: p.ref || '' }]));
  } catch { names = new Map(); }
  return names;
}
function transcript(t: Full, fab: Map<string, { name: string; ref: string }>) {
  type Item = { at: string; html: string };
  const items: Item[] = [];
  for (const m of t.messages) {
    const sug = m.products.length ? `<p class="sug"><span>Fabrics suggested:</span> ${m.products.map(id => `<span class="pill pill-muted" data-no-tr>${esc(fab.get(id)?.name || id)}${fab.get(id)?.ref ? ` · ${esc(fab.get(id)!.ref)}` : ''}</span>`).join(' ')}</p>` : '';
    items.push({ at: m.at, html: `<li class="msg v"><p class="who"><b>Visitor</b> <time data-no-tr>${esc(when(m.at))}</time>${m.need ? ` <span class="pill pill-need">${esc(NEED_LABEL[m.need])}</span>` : ''}${m.page ? ` <code data-no-tr>${esc(m.page)}</code>` : ''}</p><p class="said" data-no-tr dir="auto">${esc(m.q)}</p></li>` });
    if (m.a || m.engine === 'person') items.push({ at: m.at + '~', html: `<li class="msg a${m.engine === 'person' ? ' passed' : ''}"><p class="who"><b>${esc(engineLabel(m.engine))}</b></p>${m.a ? `<p class="said" data-no-tr dir="auto">${esc(m.a).replace(/\n/g, '<br>')}</p>` : ''}${sug}</li>` });
    else items.push({ at: m.at + '~', html: `<li class="msg a"><p class="who"><b>${esc(engineLabel(m.engine))}</b></p><p class="said muted">The text of this older answer was not kept. Answers are saved in full since 3 December 2026.</p></li>` });
  }
  for (const r of t.replies) items.push({ at: r.at, html: `<li class="msg s"><p class="who"><b>The team</b> <time data-no-tr>${esc(when(r.at))}</time> ${r.seen ? pill('seen by the visitor', 'ok') : pill('not seen yet', 'muted')}</p><p class="said" data-no-tr dir="auto">${esc(r.text).replace(/\n/g, '<br>')}</p>${r.original ? `<p class="orig"><span>Your text:</span> <span data-no-tr dir="auto">${esc(r.original)}</span></p>` : ''}</li>` });
  return items.sort((a, b) => a.at.localeCompare(b.at)).map(i => i.html).join('');
}
function facts(t: Full) {
  const rows: [string, string][] = [
    ['Started', `<span data-no-tr>${esc(when(t.at))}</span>`],
    ['Country', t.country ? `${flag(t.country)} <span>${esc(countryName(t.country))}</span>` : '—'],
    ['Device', t.device ? esc(DEVICE[t.device] || t.device) : '—'],
    ['Page', t.pages.length ? t.pages.map(p => `<code data-no-tr>${esc(p)}</code>`).join(' ') : '—'],
    ['Language of the page', `<span data-no-tr>${esc(langName(t.pageLang, ui()))}</span>`],
    ['Contact left in the chat', t.email || t.phone ? `<span data-no-tr>${esc([t.email, t.phone].filter(Boolean).join(' · '))}</span>` : 'None'],
  ];
  return `<dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}
function status(t: Full) {
  return `${t.need ? `<p class="need-line">${needPill(t.need, t.needAt)} <button type="button" class="btn ghost sm" data-handled>Mark as handled</button></p>` : ''}
${t.person && t.quietUntil ? `<p class="flash ok" role="status"><span>You are answering this visitor. Lina stays quiet here until</span> <b data-no-tr>${esc(hm(t.quietUntil))}</b>. <button type="button" class="btn ghost sm" data-release>Give the conversation back to Lina now</button></p>` : ''}`;
}

async function conversation(sid: string) {
  let t: Full;
  try { t = await api<Full>(`/api/admin/chats/thread?sid=${encodeURIComponent(sid)}`); }
  catch (e) { return { title: 'AI chats', html: `<p><a href="#/chats">← All conversations</a></p>${(e as { status?: number }).status === 404 ? '<p class="empty">This conversation is no longer kept (chats are deleted after 90 days).</p>' : failure(e, 'The conversation could not be loaded. Try again in a moment.')}` }; }
  const fab = await fabricNames(), rtl = isRtl(t.lang), other = t.lang !== ui();
  const contact = t.email || t.phone;
  return {
    title: 'Conversation',
    html: `<p><a href="#/chats">← All conversations</a></p>
<div class="convo" data-convo="${esc(t.sid)}">
<section class="panel convo-main"><div data-status>${status(t)}</div>
<h2 class="reply-lang" data-no-tr>${esc(replyIn(t.lang, ui()))}</h2>
<p class="muted small">This is the language the visitor wrote in. A short or unclear message counts as the language of the page they were on.</p>
<ol class="thread" data-thread aria-label="Conversation">${transcript(t, fab)}</ol>
<form class="reply" data-reply>
<label for="chat-reply"><b>Your answer</b> <span class="muted small">It appears in the visitor’s chat on the website, signed “the Avenue Tissu team”.</span></label>
<textarea id="chat-reply" name="text" rows="4" maxlength="2000" required dir="auto" placeholder="Write your answer here, in your own language if you prefer"></textarea>
<div data-orig hidden class="orig"><span>Your text (kept with the conversation):</span> <span data-orig-text data-no-tr dir="auto"></span> <button type="button" class="btn ghost sm" data-undo>Put my text back</button></div>
<p class="actions">${other && t.lang in LANG_NAMES ? `<button type="button" class="btn ghost" data-translate="${esc(t.lang)}"><span>Translate into</span> <span data-no-tr>${esc(langName(t.lang, ui()))}</span></button>` : ''}<button type="submit" class="btn">Send to the visitor</button></p>
<p class="form-msg" data-msg role="status" aria-live="polite"></p>
<p class="muted small">If the visitor has left the website, they see your answer when they come back on the same device. To be sure to reach them, ask for an e-mail or a WhatsApp number.${rtl ? ' This language is written from right to left: the box follows it by itself.' : ''}</p>
</form></section>
<aside class="panel convo-side"><h2>About this visitor</h2>${facts(t)}
<p class="actions"><button type="button" class="btn ghost sm" data-journey="${esc(t.sid)}">Visit journey</button>${contact ? `<button type="button" class="btn ghost sm" data-lead="${esc(contact)}" data-sid="${esc(t.sid)}" data-country="${esc(t.country)}" data-said="${esc(t.messages.map(m => `Q: ${m.q} A: ${m.a}`).join(' · ').slice(0, 1500))}">Save as lead</button>` : ''}</p>
<p class="muted small">Nobody is identified: the conversation is known only by a random number made in the visitor’s browser.</p></aside></div>`,
    bind: (r: HTMLElement) => {
      const box = r.querySelector<HTMLElement>('[data-convo]')!, list = r.querySelector<HTMLElement>('[data-thread]')!, form = r.querySelector<HTMLFormElement>('[data-reply]')!, area = form.querySelector('textarea')!;
      const msg = form.querySelector<HTMLElement>('[data-msg]')!, orig = form.querySelector<HTMLElement>('[data-orig]')!, origText = form.querySelector<HTMLElement>('[data-orig-text]')!, stat = r.querySelector<HTMLElement>('[data-status]')!;
      let original = '', sig = JSON.stringify([t.messages.length, t.replies.map(x => x.seen), t.need, t.person]);
      const end = () => { list.lastElementChild?.scrollIntoView({ block: 'nearest' }); };
      const refresh = async (force = false) => {
        try {
          const n = await api<Full>(`/api/admin/chats/thread?sid=${encodeURIComponent(sid)}`), s = JSON.stringify([n.messages.length, n.replies.map(x => x.seen), n.need, n.person]);
          if (s === sig && !force) return;
          const grew = n.messages.length + n.replies.length > t.messages.length + t.replies.length;
          t = n; sig = s; list.innerHTML = transcript(t, fab); stat.innerHTML = status(t);
          if (grew) end();
          void menuBadge();
        } catch { /* next round */ }
      };
      const timer = window.setInterval(() => { if (!document.body.contains(box)) return clearInterval(timer); if (!document.hidden) void refresh(); }, THREAD_REFRESH);
      const say = (text: string, bad = false) => { msg.textContent = text; msg.classList.toggle('bad', bad); };
      form.querySelector<HTMLButtonElement>('[data-translate]')?.addEventListener('click', async e => {
        const b = e.currentTarget as HTMLButtonElement, text = area.value.trim();
        if (!text) { say('Write your answer first.', true); area.focus(); return; }
        b.disabled = true; say('Translating…');
        try {
          const out = await api<{ text: string }>('/api/admin/chats/translate', { method: 'POST', body: { text: original || text, to: b.dataset.translate } });
          if (!original) original = text;
          area.value = out.text; origText.textContent = original; orig.hidden = false;
          say('Translated. Read it, change it if you wish, then send.');
        } catch (err) { say((err as { status?: number }).status === 503 ? 'The translation is not available now. You can send your text as it is, or try again in a moment.' : 'The translation did not work. Try again.', true); }
        b.disabled = false;
      });
      form.querySelector('[data-undo]')!.addEventListener('click', () => { area.value = original; original = ''; orig.hidden = true; say(''); area.focus(); });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const text = area.value.trim(), send = form.querySelector<HTMLButtonElement>('[type=submit]')!;
        if (!text) return;
        send.disabled = true; say('Sending…');
        try {
          await api('/api/admin/chats/reply', { method: 'POST', body: { sid, text, ...(original && original !== text ? { original } : {}), lang: t.lang } });
          area.value = ''; original = ''; orig.hidden = true;
          say('Sent. It is in the visitor’s chat now; Lina stays quiet for 15 minutes.');
          await refresh(true);
        } catch (err) { say((err as { status?: number }).status === 401 ? 'Your session has ended. Sign in again, then send.' : 'Your answer could not be sent. Check the connection and try again.', true); }
        send.disabled = false;
      });
      r.addEventListener('click', async e => {
        const el = e.target as HTMLElement, j = el.closest<HTMLElement>('[data-journey]'), lead = el.closest<HTMLButtonElement>('[data-lead]');
        if (j) return void openJourney(j.dataset.journey!);
        if (lead) return void saveLead(lead);
        if (el.closest('[data-handled]')) { try { await api('/api/admin/chats/handled', { method: 'POST', body: { sid } }); await refresh(true); } catch { /* the badge stays */ } }
        if (el.closest('[data-release]')) { try { await api('/api/admin/chats/release', { method: 'POST', body: { sid } }); await refresh(true); } catch { /* stays quiet */ } }
      });
      end();
    },
  };
}
