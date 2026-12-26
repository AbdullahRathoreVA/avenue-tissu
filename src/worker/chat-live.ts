// AI chats for the team (owner's point 11, 3 Dec 2026): every conversation in full, who needs a person, a reply typed
// in the back office that appears in the visitor's open chat, and the language to answer in.
//   GET  /api/admin/chats/threads            conversations, the ones that need a person first, with the count
//   GET  /api/admin/chats/needs              only the count (the menu badge)
//   GET  /api/admin/chats/thread?sid=        one conversation, word for word, with the team's replies
//   POST /api/admin/chats/reply              { sid, text, original?, lang? }: the team's answer; the AI then stays
//                                            quiet in that conversation for 15 minutes (QUIET_MS)
//   POST /api/admin/chats/handled            { sid }: no longer waiting for a person
//   POST /api/admin/chats/translate          { text, to }: the reply in the visitor's language (the original is kept)
//   GET  /api/chat/live?sid=&after=          the visitor's own browser: the team's replies for its anonymous chat id
// The chat id is an 18-character random value made in the visitor's browser: it is the only key to a conversation,
// the public endpoint returns nothing but the team's replies to that id, and it is rate-limited per device.
// Tables are additive: chat_replies (the team's messages) and chat_care (one row per conversation that was flagged
// or answered). Pattern from Trendify's chat tab (reply inside the open chat, 15 quiet minutes) and Alrobel's Chats page.
import { json, chatSchema, once, PROVIDERS, budgetLeft, spend, type D1, type Env, type Ctx } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { QUIET_MS, LANG_NAMES, replyLang, isNeed, type NeedReason } from '../client/admin-chat-care.ts';

const SID = /^[A-Za-z0-9-]{8,40}$/;
const all = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

/** The chat tables (the log itself, then the two additive ones). */
export const careSchema = once(db => chatSchema(db).then(() => Promise.all([
  db.exec('CREATE TABLE IF NOT EXISTS chat_replies (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, at TEXT NOT NULL, text TEXT NOT NULL, original TEXT, lang TEXT, by TEXT, seen_at TEXT)'),
  db.exec('CREATE TABLE IF NOT EXISTS chat_care (sid TEXT PRIMARY KEY, need TEXT, need_at TEXT, done_at TEXT, staff_at TEXT, bridge INTEGER NOT NULL DEFAULT 0)'),
])).then(() => db.exec('CREATE INDEX IF NOT EXISTS chat_replies_sid ON chat_replies (sid, id)')));

/** Flag a conversation as needing a person (the first reason of a waiting conversation stays; a handled one is flagged anew). True when it was not already waiting. */
export async function flagNeed(db: D1, sid: string, need: NeedReason, at: string): Promise<boolean> {
  await careSchema(db);
  const [was] = await all<{ need: string | null }>(db, 'SELECT need FROM chat_care WHERE sid = ?', sid);
  if (was?.need) return false;
  await db.prepare('INSERT INTO chat_care (sid, need, need_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET need = excluded.need, need_at = excluded.need_at').bind(sid, need, at).run();
  return true;
}
/** Is a person of the shop answering this conversation now (their last message is under 15 minutes old)? With the replies the visitor has not seen. */
export async function personState(db: D1, sid: string): Promise<{ person: boolean; bridge: boolean; unseen: { id: number; text: string }[] }> {
  await careSchema(db);
  const [c] = await all<{ staff_at: string | null; bridge: number }>(db, 'SELECT staff_at, bridge FROM chat_care WHERE sid = ?', sid);
  const person = !!c?.staff_at && Date.now() - Date.parse(c.staff_at) < QUIET_MS;
  const unseen = person && !c?.bridge ? await all<{ id: number; text: string }>(db, 'SELECT id, text FROM chat_replies WHERE sid = ? AND seen_at IS NULL ORDER BY id LIMIT 5', sid) : [];
  return { person, bridge: !!c?.bridge, unseen };
}
export const markSeen = (db: D1, ids: number[], at: string) => ids.length ? db.prepare(`UPDATE chat_replies SET seen_at = ? WHERE seen_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`).bind(at, ...ids).run() : Promise.resolve();

type Row = { id: number; at: string; sid: string | null; lang: string | null; country: string | null; page: string | null; q: string; a: string | null; products: string | null; engine: string | null; need: string | null; device: string | null; vlang: string | null };
type Care = { sid: string; need: string | null; need_at: string | null; done_at: string | null; staff_at: string | null };
const contact = (said: string) => ({ email: said.match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i)?.[0] || '', phone: (said.match(/\+?\d[\d\s().-]{7,}\d/)?.[0] || '').trim() });

async function threads(db: D1, limit: number) {
  await careSchema(db);
  const [rows, care, replies] = await Promise.all([
    all<Row>(db, 'SELECT * FROM chats ORDER BY id DESC LIMIT ?', limit),
    all<Care>(db, 'SELECT sid, need, need_at, done_at, staff_at FROM chat_care'),
    all<{ sid: string; n: number; last: string }>(db, 'SELECT sid, COUNT(*) n, MAX(at) last FROM chat_replies GROUP BY sid'),
  ]);
  const by = new Map<string, Row[]>(), cares = new Map(care.map(c => [c.sid, c])), reps = new Map(replies.map(r => [r.sid, r]));
  for (const r of rows) { const k = r.sid || `#${r.id}`; by.set(k, [...(by.get(k) || []), r]); }
  const out = [...by].map(([sid, rs]) => {
    rs.sort((a, b) => a.id - b.id);
    const first = rs[0], last = rs[rs.length - 1], c = cares.get(sid), rep = reps.get(sid), said = rs.map(r => r.q).join(' '), k = contact(said);
    return {
      sid, at: first.at, last: rep && rep.last > last.at ? rep.last : last.at, n: rs.length, replies: rep?.n || 0,
      country: first.country || '', page: last.page || first.page || '', device: last.device || '',
      lang: replyLang(rs.map(r => r.q), first.lang || 'fr'), q: last.q.slice(0, 160), a: (last.a || '').slice(0, 160),
      need: isNeed(c?.need) ? c!.need : null, needAt: c?.need ? c.need_at : null,
      person: !!c?.staff_at && Date.now() - Date.parse(c.staff_at) < QUIET_MS, contact: k.email || k.phone,
    };
  });
  // the ones waiting for a person first (longest wait first), then the most recent
  out.sort((a, b) => (a.need ? 0 : 1) - (b.need ? 0 : 1) || (a.need && b.need ? String(b.needAt).localeCompare(String(a.needAt)) : b.last.localeCompare(a.last)));
  return { threads: out, needs: out.filter(t => t.need).length, messages: rows.length };
}

async function thread(db: D1, sid: string) {
  await careSchema(db);
  const [rows, replies, [c]] = await Promise.all([
    all<Row>(db, 'SELECT * FROM chats WHERE sid = ? ORDER BY id LIMIT 400', sid),
    all<{ id: number; at: string; text: string; original: string | null; lang: string | null; by: string | null; seen_at: string | null }>(db, 'SELECT id, at, text, original, lang, by, seen_at FROM chat_replies WHERE sid = ? ORDER BY id LIMIT 200', sid),
    all<Care>(db, 'SELECT sid, need, need_at, done_at, staff_at FROM chat_care WHERE sid = ?', sid),
  ]);
  if (!rows.length && !replies.length) return null;
  const first = rows[0], last = rows[rows.length - 1], k = contact(rows.map(r => r.q).join(' '));
  return {
    sid, at: first?.at || replies[0].at, country: first?.country || '', page: last?.page || '', pages: [...new Set(rows.map(r => r.page).filter(Boolean))],
    device: last?.device || '', pageLang: first?.lang || 'fr', lang: replyLang(rows.map(r => r.q), first?.lang || 'fr'),
    need: isNeed(c?.need) ? c!.need : null, needAt: c?.need ? c.need_at : null, doneAt: c?.done_at || null,
    person: !!c?.staff_at && Date.now() - Date.parse(c.staff_at) < QUIET_MS, quietUntil: c?.staff_at ? new Date(Date.parse(c.staff_at) + QUIET_MS).toISOString() : null,
    email: k.email, phone: k.phone,
    messages: rows.map(r => ({ id: r.id, at: r.at, q: r.q, a: r.a || '', engine: r.engine || '', products: (r.products || '').split(/[\s,]+/).filter(Boolean), page: r.page || '', need: isNeed(r.need) ? r.need : null })),
    replies: replies.map(r => ({ id: r.id, at: r.at, text: r.text, ...(r.original ? { original: r.original } : {}), lang: r.lang || '', by: r.by || '', seen: !!r.seen_at })),
  };
}

/** The reply in the visitor's language, by the first model that answers (the same ones as Lina, within her daily budget). */
async function translate(env: Env, text: string, to: string): Promise<string | null> {
  const name = LANG_NAMES[to].en;
  const messages = [
    { role: 'system' as const, content: `You translate a short message written by a fabric shop's staff to a customer into ${name}. Reply with the translation only: no quotes, no notes, no explanation. Keep the meaning, the polite tone, every number, price, name, e-mail address and link exactly. If the message is already in ${name}, return it unchanged.${to === 'ur' ? ' Write Urdu in the Urdu script.' : ''}` },
    { role: 'user' as const, content: text },
  ];
  const left = await budgetLeft(env);
  for (const p of PROVIDERS) {
    if (!p.on(env) || (p.workersAi && left <= 0)) continue;
    try {
      const out = clean((await p.call(env, messages)).replace(/<think>[\s\S]*?<\/think>/gi, ''), 2000).replace(/^["«“]\s?|\s?["»”]$/g, '');
      if (p.workersAi) await spend(env, messages.map(m => m.content).join(' ').length, out.length);
      if (out) return out;
    } catch { /* next model */ }
  }
  return null;
}

const hits = new Map<string, { n: number; t: number }>();
/** At most `max` requests per device per minute on the public endpoint. */
function limited(ip: string, max = 40) {
  const now = Date.now(), h = hits.get(ip);
  if (!h || now - h.t > 60_000) { hits.set(ip, { n: 1, t: now }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > max;
}

export async function chatLive(req: Request, env: Env, ctx: Ctx, url: URL, notify?: (reason: string) => Promise<unknown>): Promise<Response> {
  const db = env.DB, path = url.pathname, m = req.method;
  if (!db) return json({ error: 'chat log unavailable' }, 503);
  void notify;
  // ---------- the visitor's own browser ----------
  if (path === '/api/chat/live') {
    if (m !== 'GET') return json({ error: 'method not allowed' }, 405);
    if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
    const sid = url.searchParams.get('sid') || '', after = Math.max(0, Math.floor(Number(url.searchParams.get('after')) || 0));
    if (!SID.test(sid)) return json({ error: 'bad chat id' }, 400);
    if (limited(req.headers.get('cf-connecting-ip') || 'local')) return json({ error: 'slow down' }, 429);
    await careSchema(db);
    const [[c], rows] = await Promise.all([
      all<{ staff_at: string | null; bridge: number }>(db, 'SELECT staff_at, bridge FROM chat_care WHERE sid = ?', sid),
      all<{ id: number; at: string; text: string; lang: string | null; seen_at: string | null }>(db, 'SELECT id, at, text, lang, seen_at FROM chat_replies WHERE sid = ? AND id > ? ORDER BY id LIMIT 30', sid, after),
    ]);
    const fresh = rows.filter(r => !r.seen_at).map(r => r.id);
    // "b=1": the page shows the team's replies itself, so /api/chat need not repeat them in its answer
    if (fresh.length || (c && !c.bridge && url.searchParams.get('b') === '1')) ctx.waitUntil(Promise.all([markSeen(db, fresh, new Date().toISOString()), c && url.searchParams.get('b') === '1' ? db.prepare('UPDATE chat_care SET bridge = 1 WHERE sid = ?').bind(sid).run() : null]).catch(() => null));
    return json({ person: !!c?.staff_at && Date.now() - Date.parse(c.staff_at) < QUIET_MS, messages: rows.map(r => ({ id: r.id, at: r.at, text: r.text, ...(r.lang ? { lang: r.lang } : {}) })) });
  }
  // ---------- the team ----------
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  try {
    if (path === '/api/admin/chats/threads' && m === 'GET') return json(await threads(db, Math.max(1, Math.min(Math.floor(Number(url.searchParams.get('limit'))) || 1500, 3000))));
    if (path === '/api/admin/chats/needs' && m === 'GET') { await careSchema(db); return json({ needs: (await all<{ n: number }>(db, 'SELECT COUNT(*) n FROM chat_care WHERE need IS NOT NULL'))[0].n }); }
    if (path === '/api/admin/chats/thread' && m === 'GET') {
      const sid = url.searchParams.get('sid') || '';
      const t = SID.test(sid) ? await thread(db, sid) : null;
      return t ? json(t) : json({ error: 'conversation not found' }, 404);
    }
    if (m !== 'POST') return json({ error: 'not found' }, 404);
    const raw = await req.text();
    if (raw.length > 20_000) return json({ error: 'too large' }, 413);
    let b: Record<string, unknown>;
    try { b = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ error: 'invalid JSON' }, 400); }
    if (path === '/api/admin/chats/translate') {
      const text = clean(b.text, 2000), to = String(b.to || '');
      if (!text) return json({ error: 'nothing to translate' }, 400);
      if (!(to in LANG_NAMES)) return json({ error: 'unknown language' }, 400);
      const out = await translate(env, text, to);
      return out ? json({ text: out, to }) : json({ error: 'translation is not available now: send your text as it is, or try again later' }, 503);
    }
    const sid = String(b.sid || '');
    if (!SID.test(sid)) return json({ error: 'bad chat id' }, 400);
    await careSchema(db);
    const now = new Date().toISOString();
    if (path === '/api/admin/chats/reply') {
      const text = clean(b.text, 2000), original = clean(b.original, 2000), lang = String(b.lang || '').slice(0, 5);
      if (!text) return json({ error: 'write your answer first' }, 400);
      if (!(await all(db, 'SELECT 1 FROM chats WHERE sid = ? LIMIT 1', sid)).length) return json({ error: 'conversation not found' }, 404);
      const [row] = await all<{ id: number }>(db, 'INSERT INTO chat_replies (sid, at, text, original, lang, by) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', sid, now, text, original && original !== text ? original : null, lang in LANG_NAMES ? lang : null, clean(b.by, 40) || 'owner');
      // answered: no longer waiting; the AI stays quiet in this conversation for 15 minutes
      await db.prepare('INSERT INTO chat_care (sid, staff_at, done_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET staff_at = excluded.staff_at, done_at = excluded.done_at, need = NULL, need_at = NULL').bind(sid, now, now).run();
      return json({ ok: true, id: row.id, at: now, quietUntil: new Date(Date.parse(now) + QUIET_MS).toISOString() });
    }
    if (path === '/api/admin/chats/handled') {
      await db.prepare('INSERT INTO chat_care (sid, done_at) VALUES (?, ?) ON CONFLICT(sid) DO UPDATE SET done_at = excluded.done_at, need = NULL, need_at = NULL').bind(sid, now).run();
      return json({ ok: true });
    }
    if (path === '/api/admin/chats/release') {
      // give the conversation back to the AI before the 15 minutes are over
      await db.prepare('UPDATE chat_care SET staff_at = NULL WHERE sid = ?').bind(sid).run();
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  } catch (e) { console.error('chat care failed', String((e as Error)?.message || e).slice(0, 160)); return json({ error: 'chat log unavailable' }, 503); }
}
