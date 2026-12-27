// The back office in French or English. Screens are written once, in English; this layer shows them in
// French from one dictionary (admin-fr.ts): exact phrases first, then patterns for phrases built from
// numbers or names, then a few safe rules (parts joined by " · ", "Label: value", a count before or after
// a word). It runs on every screen as it is drawn, on pop-up questions and on exported files.
// Customer content (chat transcripts, notes typed by the team) is marked data-no-tr and never touched.
import { FR, PATTERNS, NUM_FR } from './admin-fr.ts';
import { ACCOUNTS } from '../core/books.ts';

export type ALang = 'fr' | 'en';
const KEY = 'linore.adminLang';
let cur: ALang = (() => {
  try { const v = localStorage.getItem(KEY); if (v === 'fr' || v === 'en') return v; } catch { /* storage blocked */ }
  return /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
})();
export const alang = () => cur;
export const locale = () => (cur === 'fr' ? 'fr-FR' : 'en-IE');
export function setAlang(l: ALang) { cur = l; cache.clear(); try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ } document.documentElement.lang = l; }

// the accounts already carry their French names (French chart of accounts)
for (const a of Object.values(ACCOUNTS)) if (!(a.en in FR)) FR[a.en] = a.fr;
// catalogue values (cotton, iron1, floral, dress…) are named exactly as the shop names them in French
const VALUES: Record<string, string> = {};
export async function loadValues() {
  if (cur !== 'fr' || Object.keys(VALUES).length) return;
  try {
    const d = (await import('../i18n/fr.js' as string)).default as Record<string, string>;
    for (const [k, v] of Object.entries(d)) { const m = /^(mat|use|care|type|pat|season|dir|status)\.(.+)$/.exec(k); if (m && !(m[2] in VALUES)) VALUES[m[2]] = v; }
  } catch { /* offline: exact phrases still work */ }
}

const cache = new Map<string, string>();
const NUM = String.raw`[−-]?\s?€?\s?\d[\d\s.,/:+×-]*\s?(?:€|%|m|cm|kg|pc)?`;
const RE_LEAD = new RegExp(`^(${NUM})\\s+(\\D.*)$`), RE_TRAIL = new RegExp(`^(\\D.*?)\\s+(${NUM})$`);
const RE_COUNT = /^(.+?) \((\d[\d\s.,]*)\)$/, RE_LABEL = /^([^:]{2,60}): (.+)$/;

function find(k: string, depth: number): string | undefined {
  const hit = FR[k] ?? VALUES[k];
  if (hit !== undefined) return hit;
  for (const [re, to] of PATTERNS) { const m = re.exec(k); if (m) return to(m, s => tr1(s, depth + 1)); }
  if (depth > 3) return undefined;
  if (k.startsWith('· ')) { const r = find(k.slice(2), depth + 1); return r === undefined ? undefined : `· ${r}`; }
  if (k.includes(' · ')) {
    const parts = k.split(' · '), out = parts.map(p => tr1(p, depth + 1));
    return out.some((p, i) => p !== parts[i]) ? out.join(' · ') : undefined;
  }
  let m = RE_COUNT.exec(k);
  if (m) { const r = find(m[1], depth + 1); if (r !== undefined) return `${r} (${m[2]})`; }
  m = RE_LABEL.exec(k);
  if (m && !/^https?$/i.test(m[1])) { const a = find(m[1], depth + 1); if (a !== undefined) return `${a} : ${tr1(m[2], depth + 1)}`; }
  m = RE_LEAD.exec(k);
  if (m) { const r = NUM_FR[m[2]] ?? find(m[2], depth + 1); if (r !== undefined) return `${m[1]} ${r}`; }
  m = RE_TRAIL.exec(k);
  if (m) { const r = find(m[1], depth + 1); if (r !== undefined) return `${r} ${m[2]}`; }
  return undefined;
}
const tr1 = (s: string, depth: number) => { const r = find(s, depth); return r === undefined ? s : r; };

/** French for an English interface text (English mode: unchanged). Spaces around the text are kept. */
export function tr(s: string): string {
  if (cur === 'en' || !s || !/[A-Za-z]{2}/.test(s)) return s;
  const k = s.replace(/\s+/g, ' ').trim();
  if (!k || k.includes('@')) return s;
  let out = cache.get(k);
  if (out === undefined) { out = find(k, 0) ?? k; cache.set(k, out); }
  if (out === k) return s;
  const lead = /^\s*/.exec(s)![0], trail = /\s*$/.exec(s)![0];
  return lead + out + trail;
}
export const trRows = (rows: (string | number)[][]) => rows.map(r => r.map(c => (typeof c === 'string' ? tr(c) : c)));

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'svg']);
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-label'];
// a text this layer wrote is never translated again (no rule can loop on its own French)
const written = new WeakMap<Text, string>();
const fixText = (t: Text) => { const v = t.nodeValue || ''; if (written.get(t) === v || !/[A-Za-z]{2}/.test(v)) return; const x = tr(v); if (x !== v) { written.set(t, x); t.nodeValue = x; } };
const fixAttrs = (el: Element) => {
  for (const a of ATTRS) { const v = el.getAttribute(a); if (v) { const x = tr(v); if (x !== v) el.setAttribute(a, x); } }
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit') && el.value) { const x = tr(el.value); if (x !== el.value) el.value = x; }
};
/** French for texts joined by « ; » (the studio's refusal details and gate lines). A detail may hold « ; » itself (« the framed
 * square is 5 cm across; frame at least 12 cm »), so the longest run of parts that translates as one is taken first. */
export function trJoined(s: string): string {
  const parts = s.split('; '), out: string[] = [];
  for (let i = 0; i < parts.length;) {
    let j = parts.length;
    for (; j > i + 1; j--) { const run = parts.slice(i, j).join('; '); if (tr(run) !== run) break; }
    out.push(tr(parts.slice(i, j).join('; ')));
    i = j;
  }
  return out.join(cur === 'en' ? '; ' : ' ; ');
}
const skipped = (n: Node) => { const e = n.nodeType === 1 ? n as Element : n.parentElement; return !e || !!e.closest('[data-no-tr],textarea,script,style,code,pre'); };
/** Translate a part of the page in place. */
export function translateTree(root: Node) {
  if (cur === 'en' || skipped(root)) return;
  if (root.nodeType === 3) return fixText(root as Text);
  if (root.nodeType !== 1) return;
  fixAttrs(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeType === 1 && (SKIP.has((n as Element).tagName) || (n as Element).hasAttribute('data-no-tr')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) fixText(n as Text); else fixAttrs(n as Element); }
}
let watching = false;
/** Keep the page translated: every screen, message and banner, before the browser paints it. */
export function watch(root: HTMLElement) {
  if (watching) return; watching = true;
  new MutationObserver(list => {
    if (cur === 'en') return;
    for (const m of list) {
      if (m.type === 'characterData') { if (!skipped(m.target)) fixText(m.target as Text); }
      else m.addedNodes.forEach(n => translateTree(n));
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
  // pop-up questions use the same dictionary
  const c = window.confirm.bind(window), p = window.prompt.bind(window), a = window.alert.bind(window);
  window.confirm = (msg?: string) => c(tr(String(msg ?? '')));
  window.prompt = (msg?: string, def?: string) => p(tr(String(msg ?? '')), def);
  window.alert = (msg?: string) => a(tr(String(msg ?? '')));
}
/** The FR | EN switch shown on the sign-in card and in the top bar. */
export const langSwitch = () => `<span class="alang" role="group" aria-label="Language / Langue">${(['fr', 'en'] as ALang[]).map(l => `<button type="button" data-alang="${l}" aria-pressed="${cur === l}" lang="${l}" title="${l === 'fr' ? 'Français' : 'English'}">${l.toUpperCase()}</button>`).join('')}</span>`;
