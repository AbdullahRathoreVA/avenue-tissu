// The back office's Help AI: answers the owner's or a staff member's question ONLY from the guide (src/core/help.ts),
// in the language and the alphabet of the question. Workers AI (free plan), Gemma 4 with thinking off, then Mistral
// Small; code checks every answer (plain text, the question's alphabet, not empty) and tries the next model when one
// fails. With no model available the guide's own matching topics are returned, so a question always gets an answer.
// The guide is given in the language the back office is shown in (the Help page sends it), so the answer names the
// menus, boxes and buttons exactly as they are on screen: a French back office got « Appuyez sur Link a TV with its
// code » while its box reads « Relier une télé avec son code » (check of 5 Dec 2026).
import { json, type Env } from './chat.ts';
import { signedIn } from './workshop.ts';
import { HELP, searchHelp, topicText } from '../core/help.ts';

export const HELP_MODELS = [
  { id: 'gemma-4', model: '@cf/google/gemma-4-26b-a4b-it', extra: { chat_template_kwargs: { enable_thinking: false } } },
  { id: 'mistral-small', model: '@cf/mistralai/mistral-small-3.1-24b-instruct', extra: {} },
];
const SYSTEM = `You are the help assistant inside the back office (admin) of Avenue Tissu, a small online shop selling clothing fabric by the metre from France.
Answer the team member's question using ONLY the guide below. Rules:
- Reply in the same language AND the same alphabet as the question. Arabic script gets Arabic script, Urdu script gets Urdu script, French gets French, English gets English. Urdu or Hindi written in Latin letters (Roman Urdu, for example "staff ka code kaise banaun") gets an answer in Roman Urdu written in Latin letters, never in Arabic or Devanagari script.
- Short and practical: name the exact menu items, boxes and buttons exactly as the guide writes them, in the guide's language, even when you answer in another language (they are the names on the team member's screen), and give numbered steps when there is an order.
- If the guide does not cover the question, say plainly that the guide does not cover it and name the closest page to look at. Never invent a feature, a button, a price, a number or a date.
- Plain text only: no markdown, no asterisks, no headings.`;

/** How many letters of each writing system a text has. */
function letters(s: string) {
  const count: Record<string, number> = {};
  for (const ch of s) {
    const k = /\p{Script=Arabic}/u.test(ch) ? 'arabic' : /\p{Script=Devanagari}/u.test(ch) ? 'devanagari' : /\p{Script=Cyrillic}/u.test(ch) ? 'cyrillic' : /\p{Script=Han}/u.test(ch) ? 'han' : /\p{Script=Latin}/u.test(ch) ? 'latin' : '';
    if (k) count[k] = (count[k] || 0) + 1;
  }
  return count;
}
const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
/** The alphabet an answer must use: a non-Latin one when it makes up a quarter of the question's letters, else Latin ('' without letters). */
export function script(question: string) {
  const c = letters(question), n = total(c);
  if (!n) return '';
  const other = Object.entries(c).filter(([k]) => k !== 'latin').sort((a, b) => b[1] - a[1])[0];
  return other && other[1] / n >= 0.25 ? other[0] : 'latin';
}
/**
 * A model's answer made safe to show, or null when it breaks a rule: empty, or not written in the question's alphabet
 * (a Latin question needs a mostly Latin answer; an Arabic, Urdu or Hindi one needs at least 30 % of its letters in that
 * alphabet, since button names stay in English).
 */
export function cleanAnswer(raw: string, question: string) {
  const t = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').replace(/\*\*|__|^#+\s*/gm, '').replace(/^\s*[*-]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) return null;
  const want = script(question), c = letters(t), n = total(c);
  if (want && n && (c[want] || 0) / n < (want === 'latin' ? 0.6 : 0.3)) return null;
  return t.slice(0, 2000);
}
// the same reply shapes the shop's chat reads (src/worker/chat.ts): Workers AI, OpenAI-style and Responses-style
const textOf = (r: unknown) => {
  const o = r as { response?: unknown; choices?: { message?: { content?: string } }[]; output_text?: string; result?: { response?: string } };
  return String(typeof o?.response === 'string' ? o.response : o?.choices?.[0]?.message?.content ?? o?.output_text ?? o?.result?.response ?? '');
};
const hits = new Map<string, { t: number; n: number }>();
const limited = (key: string) => { const now = Date.now(), h = hits.get(key); if (!h || now - h.t > 600_000) { if (hits.size > 2000) hits.clear(); hits.set(key, { t: now, n: 1 }); return false; } return ++h.n > 30; };

/** The guide in the back office's language: French from the back office's own dictionary (every guide sentence has one). */
async function guideText(topics: typeof HELP, lang: 'fr' | 'en') {
  if (lang !== 'fr') return topics.map(t => topicText(t)).join('\n\n');
  const { FR } = await import('../client/admin-fr.ts');
  return topics.map(t => topicText(t, s => FR[s] ?? s)).join('\n\n');
}

/** POST /api/admin/help { q, lang } with the owner session or a staff code (lang: the back office's language, fr or en). */
export async function help(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const who = await signedIn(req, env);
  if (!who) return json({ error: 'unauthorized' }, 401);
  if (limited(who.kind === 'staff' ? who.id : 'owner')) return json({ error: 'slow down' }, 429);
  let q = '', lang: 'fr' | 'en' = 'en';
  try {
    const b = JSON.parse((await req.text()).slice(0, 4000) || '{}') as { q?: unknown; lang?: unknown };
    q = String(b.q || '').replace(/[\p{C}]/gu, ' ').trim().slice(0, 500);
    if (b.lang === 'fr') lang = 'fr';
  } catch { return json({ error: 'bad json' }, 400); }
  if (q.length < 2) return json({ error: 'empty question' }, 400);
  const topics = searchHelp(q, 4).map(t => ({ id: t.id, title: t.title }));
  // the whole guide (about 3,000 words) fits easily; the best matches come first
  const best = searchHelp(q, 6), guide = await guideText([...best, ...HELP.filter(t => !best.includes(t))], lang);
  const tried: string[] = [];
  if (env.AI) for (const m of HELP_MODELS) {
    try {
      const raw = await Promise.race([
        env.AI.run(m.model, { messages: [{ role: 'system', content: `${SYSTEM}\n- The back office is shown in ${lang === 'fr' ? 'French' : 'English'}; the guide below is written that way.\n\nGUIDE:\n${guide}` }, { role: 'user', content: q }], max_tokens: 600, temperature: 0.2, ...m.extra }),
        new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20_000)),
      ]);
      const answer = cleanAnswer(textOf(raw), q);
      if (answer) return json({ answer, by: 'ai', engine: m.id, topics });
      tried.push(`${m.id}: rule`);
    } catch (e) { tried.push(`${m.id}: ${String((e as Error).message || e).slice(0, 80)}`); }
  }
  if (tried.length) console.log('help fallback', JSON.stringify(tried));
  return json({ answer: null, by: 'guide', topics });
}
