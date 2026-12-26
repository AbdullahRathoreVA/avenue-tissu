// The shop's forms that reach the team (contract C4 of Project Omega): the newsletter box, the contact form of the
// Help page and Lina's "Send to the team". Each posts to the shop's own server (src/worker/crm.ts) and becomes a lead
// in the owner's CRM: the newsletter with the exact consent wording the visitor saw, the contact form with the message.
// The random visit number goes along so the owner sees the visit's journey (its pages are recorded only with audience
// consent). The storefront imports this module only when a [data-newsletter] or [data-contact] form is on the page, or
// when a visitor hands a conversation with Lina to the team. The words come from src/core/forms-i18n.ts.
import { formsT } from '../core/forms-i18n.ts';
import { TEAM_LABEL, PERSON_HERE, TEAM_REPLIED } from './admin-chat-care.ts';

const pageLang = () => document.documentElement.lang || 'fr';
const t = (k: string) => formsT(pageLang(), k);
const visit = () => { try { return sessionStorage.getItem('linore.sid') || ''; } catch { return ''; } };
async function post(path: string, body: Record<string, unknown>): Promise<{ status: number; error: string }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, lang: pageLang(), page: location.pathname, sid: visit() }) });
    const j = await r.json().catch(() => ({})) as { error?: string };
    return { status: r.status, error: j.error || '' };
  } catch { return { status: 0, error: '' }; }
}
const wordingOf = (box: HTMLInputElement | null, fallback: string) => (box?.closest('label')?.querySelector('[data-wording]')?.textContent || box?.closest('label')?.textContent || fallback).replace(/\s+/g, ' ').trim();
/** The message of a form, said to screen readers too; a field in error is marked and focused. */
function say(msg: HTMLElement | null, text: string, bad?: HTMLElement) {
  if (msg) msg.textContent = text;
  if (bad) { bad.setAttribute('aria-invalid', 'true'); bad.focus(); }
}

/** Bind every newsletter and contact form on the page once (calling it again changes nothing). */
export function bindShopForms(root: ParentNode = document): void {
  root.querySelectorAll<HTMLFormElement>('[data-newsletter]:not([data-bound])').forEach(f => { f.dataset.bound = '1'; f.addEventListener('submit', e => { e.preventDefault(); void newsletter(f); }); });
  root.querySelectorAll<HTMLFormElement>('[data-contact]:not([data-bound])').forEach(f => { f.dataset.bound = '1'; contact(f); });
  chatBridge();
}

async function newsletter(f: HTMLFormElement) {
  const input = f.querySelector<HTMLInputElement>('input[type=email]')!, box = f.querySelector<HTMLInputElement>('input[type=checkbox]'), msg = f.querySelector<HTMLElement>('.form-msg'), btn = f.querySelector<HTMLButtonElement>('button[type=submit],button:not([type])');
  input.removeAttribute('aria-invalid');
  if (!input.value.trim() || !input.checkValidity()) return say(msg, t(input.value.trim() ? 'cf.badEmail' : 'cf.newsEmail'), input);
  if (box && !box.checked) { f.reportValidity(); return; }
  const wording = wordingOf(box, t('news.consent'));
  if (btn) btn.disabled = true;
  const r = await post('/api/newsletter', { email: input.value.trim(), consent: box ? box.checked : false, wording, hp: (f.elements.namedItem('hp') as HTMLInputElement | null)?.value || '' });
  if (btn) btn.disabled = false;
  if (r.status === 200) { say(msg, t('news.done')); f.reset(); return; }
  say(msg, t(r.status === 429 ? 'cf.busy' : 'news.err'));
}

function contact(f: HTMLFormElement) {
  const opened = Date.now(), company = f.querySelector<HTMLElement>('[data-cf-company]'), msg = f.querySelector<HTMLElement>('.form-msg')!;
  const el = <T extends HTMLElement>(name: string) => f.elements.namedItem(name) as unknown as T;
  f.addEventListener('change', e => { if ((e.target as HTMLInputElement).name === 'who' && company) company.hidden = (f.querySelector<HTMLInputElement>('input[name=who]:checked')?.value) !== 'pro'; });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const v = new FormData(f), g = (k: string) => String(v.get(k) || '').trim();
    const email = el<HTMLInputElement>('email'), phone = el<HTMLInputElement>('phone'), message = el<HTMLTextAreaElement>('message'), news = el<HTMLInputElement>('newsletter');
    for (const x of [email, phone, message]) x.removeAttribute('aria-invalid');
    if (!g('email') && !g('phone')) return say(msg, t('cf.need'), email);
    if (g('email') && !email.checkValidity()) return say(msg, t('cf.badEmail'), email);
    if (news.checked && !g('email')) return say(msg, t('cf.newsEmail'), email);
    if (g('message').length < 2) return say(msg, t('cf.short'), message);
    const btn = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
    btn.disabled = true; msg.textContent = '…';
    const r = await post('/api/contact', {
      name: g('name'), email: g('email'), phone: g('phone'), company: g('company'), who: g('who'), topic: g('topic'), message: g('message'),
      newsletter: news.checked, wording: news.checked ? wordingOf(news, t('news.consent')) : '', hp: g('hp'), ms: Date.now() - opened,
    });
    btn.disabled = false;
    if (r.status === 200) { say(msg, t('cf.ok')); f.reset(); if (company) company.hidden = true; return; }
    if (r.status === 400 && r.error === 'contact') return say(msg, t('cf.need'), email);
    if (r.status === 400 && r.error === 'message') return say(msg, t('cf.short'), message);
    say(msg, t(r.status === 429 || r.status === 503 ? 'cf.busy' : 'cf.err'));
  });
}

/** Lina's "Send to the team": the visitor's e-mail and what she asked become a lead (origin: AI chat). True when the server kept it. */
export async function sendToTeam(email: string, asked: string): Promise<boolean> {
  return (await post('/api/contact', { email, topic: 'chat', message: asked.slice(0, 2000) })).status === 200;
}
/** What Lina says after the hand-off, in the page's language (the storefront may use its own words instead). */
export const handoffText = (sent: boolean): string => t(sent ? 'c.handoffSent' : 'c.handoffErr');

// ---------- the team's answers inside Lina's chat (owner's point 11, 3 Dec 2026) ----------
// When a person of the shop answers from the back office (AI chats), the answer appears in the visitor's open chat:
// this asks the server every few seconds for the replies to this browser's own anonymous chat id, and only once the
// visitor has really used the chat (no request before that). The id is kept on the device for 30 days after a chat,
// so an answer written later is there when the visitor comes back. Nothing personal is stored or sent: the id is a
// random value made in this browser, and the server returns only the team's own messages for it.
const SID = 'linore.sid', KEEP = 'linore.chat.keep', SHOWN = 'linore.chat.shown', LOG = 'linore.chats';
const FAST = 6_000, SLOW = 30_000, REST_AFTER = 30 * 60_000, KEEP_MS = 30 * 864e5, CONTEXT_MS = 20 * 60_000;
type TeamMsg = { id: number; at: string; text: string; lang?: string };
let bridgeOn = false;
const read = <T>(store: Storage, k: string, d: T): T => { try { const v = store.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; } };
const chatLang = () => { const l = pageLang().slice(0, 2); return l in TEAM_LABEL ? l : 'fr'; };

/** Start showing the team's answers in the chat (once per page; calling it again changes nothing). */
export function chatBridge(): void {
  if (bridgeOn || !/^https?:$/.test(location.protocol)) return;
  bridgeOn = true;
  // a returning visitor keeps the conversation they had (and the answer the team wrote meanwhile)
  try {
    const kept = read<{ sid?: string; at?: number }>(localStorage, KEEP, {});
    if (!sessionStorage.getItem(SID) && kept.sid && /^[A-Za-z0-9-]{8,40}$/.test(kept.sid) && Date.now() - (kept.at || 0) < KEEP_MS) sessionStorage.setItem(SID, kept.sid);
  } catch { /* storage blocked: the chat still works for this visit */ }
  let last = 0, first = true, person = false, lastActive = Date.now(), timer = 0, busy = false, seenCount = -1;
  const pending: TeamMsg[] = [];
  const chatted = () => { const sid = visit(); if (!sid) return 0; return read<{ sid?: string }[]>(localStorage, LOG, []).filter(c => c.sid === sid).length || (read<{ sid?: string }>(localStorage, KEEP, {}).sid === sid ? 1 : 0); };
  const log = () => document.querySelector<HTMLElement>('.cg .cg-log');
  const open = () => { const p = document.querySelector<HTMLElement>('.cg'); return !!p && !p.hidden; };
  const style = () => {
    if (document.getElementById('at-team-css')) return;
    const s = document.createElement('style'); s.id = 'at-team-css';
    s.textContent = '.cg-log .msg.team{border-inline-start:4px solid var(--at-success,#692B2A);background:var(--at-paper,#FFFAF8)}.cg-log .msg.team .team-h{margin:0 0 4px;font-size:.8125rem;font-weight:600;color:var(--at-success,#692B2A)}.cg-log .msg.team p{margin:0;white-space:pre-line;overflow-wrap:anywhere}.cg-log .team-note{margin:6px auto;font-size:.8125rem;color:var(--at-muted,#6F4E4A);text-align:center}'
      + '.at-team-toast{position:fixed;inset-inline:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:1000;display:flex;gap:12px;align-items:center;justify-content:space-between;max-width:26rem;margin-inline:auto;padding:10px 14px;border-radius:10px;background:var(--at-burgundy-deep,#521D1D);color:#fff;font:600 1rem/1.3 var(--at-sans,system-ui,sans-serif);box-shadow:0 8px 24px -12px rgba(64,22,21,.5)}.at-team-toast button{min-height:44px;padding:0 16px;border:1px solid #fff;border-radius:3px;background:#fff;color:var(--at-burgundy-deep,#521D1D);font:inherit;cursor:pointer}';
    document.head.append(s);
  };
  const put = (m: TeamMsg) => {
    const box = log(); if (!box || box.querySelector(`[data-team="${m.id}"]`)) return;
    style();
    const d = document.createElement('div'), h = document.createElement('p'), p = document.createElement('p');
    d.className = 'msg bot team'; d.dataset.team = String(m.id); d.dir = 'auto';
    h.className = 'team-h'; h.textContent = TEAM_LABEL[chatLang()]; p.textContent = m.text; if (m.lang) p.lang = m.lang;
    d.append(h, p); box.append(d); box.scrollTop = box.scrollHeight;
    try { localStorage.setItem(SHOWN, String(Math.max(Number(localStorage.getItem(SHOWN)) || 0, m.id))); } catch { /* shown again next time */ }
  };
  const note = (text: string) => { const box = log(); if (!box || box.querySelector('.team-note')) return; style(); const p = document.createElement('p'); p.className = 'team-note'; p.setAttribute('role', 'status'); p.textContent = text; box.append(p); box.scrollTop = box.scrollHeight; };
  const flush = () => { if (!log()) return; for (const m of pending.splice(0)) put(m); document.querySelector('.at-team-toast')?.remove(); if (person) note(PERSON_HERE[chatLang()]); };
  const toast = () => {
    if (document.querySelector('.at-team-toast')) return;
    style();
    const [words, button] = TEAM_REPLIED[chatLang()], t = document.createElement('div'), b = document.createElement('button'), s = document.createElement('span');
    t.className = 'at-team-toast'; t.setAttribute('role', 'status'); s.textContent = words; b.type = 'button'; b.textContent = button;
    b.addEventListener('click', () => { document.querySelector<HTMLElement>('[data-concierge]')?.click(); t.remove(); });
    t.append(s, b); document.body.append(t);
  };
  // the chat window is built when the visitor first opens it: what arrived before is put in then
  new MutationObserver(() => { if (pending.length && log()) flush(); }).observe(document.body, { childList: true });
  const tick = async () => {
    if (busy || document.hidden) return;
    const n = chatted(), sid = visit();
    if (!n || !sid) return;
    if (n !== seenCount) { seenCount = n; lastActive = Date.now(); try { localStorage.setItem(KEEP, JSON.stringify({ sid, at: Date.now() })); } catch { /* not kept */ } }
    if (!person && Date.now() - lastActive > REST_AFTER) return;
    busy = true;
    try {
      const r = await fetch(`/api/chat/live?sid=${encodeURIComponent(sid)}&after=${last}&b=1`, { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json() as { person?: boolean; messages?: TeamMsg[] };
        const shown = Number(read<number>(localStorage, SHOWN, 0)) || 0;
        for (const m of j.messages || []) {
          last = Math.max(last, m.id);
          // on a fresh page: the answers not read yet, and the ones of the last minutes as context
          if (first && m.id <= shown && Date.now() - Date.parse(m.at) > CONTEXT_MS) continue;
          if (log()) put(m); else { pending.push(m); if (m.id > shown) toast(); }
        }
        if (j.person && !person && log() && (j.messages || []).length === 0) note(PERSON_HERE[chatLang()]);
        person = !!j.person; first = false;
        if (person) lastActive = Date.now();
      }
    } catch { /* offline: next round */ }
    busy = false;
    schedule();
  };
  const schedule = () => { clearInterval(timer); timer = window.setInterval(() => void tick(), open() || person ? FAST : SLOW); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void tick(); });
  // opening the chat window is the moment answers matter: look at once, then keep the quick rhythm
  document.addEventListener('click', e => { if ((e.target as Element).closest?.('[data-concierge], .cg')) window.setTimeout(() => { void tick(); schedule(); }, 400); });
  schedule(); void tick();
}
