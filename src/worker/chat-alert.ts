// « Whenever someone is talking to the AI, the whole chat comes in our notifications » (Abdullah, 2 Jan 2027). After each
// answer of Lina (the AI, or the rules when no model answers), the owner's devices get the conversation so far: the
// newest exchange on top (the first lines a lock screen shows), then the earlier ones in order, as many as fit in one
// push (about 4 KB). One notification per conversation: the first message rings, the next ones update it quietly (also
// when the same message already rang as « asking for a person », worker/team-push.ts chatEvent).
// E-mail addresses and phone numbers are hidden (a lock screen can be read by anyone nearby); a tap opens the whole chat
// in the back office. Never while a person of the shop is answering, and never for the team's own devices.
// The privacy page says that the team reads these chats and gets them on its phones (views/legal-*.ts, « Conseillère »).
import { countryName, notifyCapped, type Sent, type TeamEvent } from './team-push.ts';
import type { Env } from './chat.ts';

/** A busy day stays bearable: past this many chat updates an hour the phone keeps quiet; the Chats page shows them all. */
export const CHATS_PER_HOUR = 60;
export type Turn = { q: string; a: string };
const one = (s: unknown) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** Nine digits or more, with the usual separators (+33 6 12 34 56 78, 06.12.34.56.78, 0300-1234567); never an order number. */
const PHONE = /(?<![\p{L}\p{N}-])\+?\d(?:[\s.\-()/]{0,3}\d){8,22}(?![\p{L}\p{N}])/gu;
export const maskContacts = (s: string) => s.replace(EMAIL, '[e-mail hidden]').replace(PHONE, '[phone hidden]');
const enc = new TextEncoder();
/** The bytes this text takes inside the push message's JSON (a line break is two characters there). */
const bytes = (s: string) => enc.encode(JSON.stringify(s)).length - 2;
function fit(s: string, max: number): string {
  let chars = Array.from(s);
  if (bytes(s) <= max) return s;
  while (chars.length && bytes(`${chars.join('')}…`) > max) chars = chars.slice(0, Math.max(0, Math.min(chars.length - 1, Math.floor(chars.length * max / bytes(chars.join(''))))));
  return `${chars.join('').trimEnd()}…`;
}
const turnText = (t: Turn, q = 700, a = 1500) => [`Visitor: ${fit(maskContacts(one(t.q)) || '…', q)}`, ...(one(t.a) ? [`Lina: ${fit(maskContacts(one(t.a)), a)}`] : [])].join('\n');
/** The conversation in one notification (oldest turn first in `turns`), at most `max` bytes of JSON. */
export function chatBody(turns: Turn[], max = 2800): string {
  const latest = turnText(turns[turns.length - 1]), before: string[] = [];
  let size = bytes(latest) + 30, cut = false;
  for (let i = turns.length - 2; i >= 0; i--) {
    const t = turnText(turns[i]), b = bytes(t) + 2;
    if (size + b > max) { cut = true; break; }
    before.unshift(t); size += b;
  }
  return before.length || cut ? [latest, '— Earlier —', ...(cut ? ['…'] : []), ...before].join('\n') : latest;
}
/** One conversation with Lina, for the owner's devices. */
export function chatLogEvent(o: { sid: string; at: string; turns: Turn[]; city?: string; country?: string; rang?: boolean }): TeamEvent {
  const id = /^[\w-]{4,80}$/.test(o.sid) ? o.sid : '', where = [one(o.city).replace(/[<>]/g, '').slice(0, 60), countryName(o.country || '')].filter(Boolean).join(', ');
  return { key: `chatlog:${o.sid}:${o.at}`, kind: 'chat', staff: null, owner: {
    title: where ? `AI chat · ${where}` : 'AI chat with a visitor', body: chatBody(o.turns), url: id ? `/admin/#/chats/${encodeURIComponent(id)}` : '/admin/#/chats',
    tag: id ? `chatlog-${id}` : `chatlog-${o.at.replace(/\D/g, '')}`, ...(o.turns.length > 1 || o.rang ? { quiet: true } : {}) } };
}
/** After an answer: the conversation so far from the chat log (this exchange is being saved beside it) to the owner's devices. */
export async function chatAlert(env: Env, origin: string, o: { sid: string; at: string; q: string; a: string; city?: string; country?: string; rang?: boolean }, opt: { fetcher?: typeof fetch; pause?: number } = {}): Promise<Sent | null> {
  const db = env.DB;
  if (!db) return null;
  let turns: Turn[] = [{ q: o.q, a: o.a }];
  if (o.sid.length >= 4) try {
    const earlier = (await db.prepare("SELECT q, a FROM chats WHERE sid = ? AND at < ? AND IFNULL(engine, '') <> 'person' ORDER BY id DESC LIMIT 20").bind(o.sid, o.at).all()).results as Turn[];
    turns = [...earlier.reverse().map(r => ({ q: String(r.q || ''), a: String(r.a || '') })), ...turns];
  } catch { /* the chat log is not there yet: this exchange alone */ }
  return notifyCapped(env, chatLogEvent({ ...o, turns }), 'chatlog:', CHATS_PER_HOUR, origin, opt);
}
