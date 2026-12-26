import { json, once, same, type D1, type Env } from './chat.ts';

const COOKIE = 'linore_owner';
const LIFE = 8 * 3600;
const PER_DEVICE = 5;   // tries per device (IP) per 15 minutes
const DAILY_WRONG = 30; // wrong owner-PIN tries per UTC day, all devices together
const sha = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
const now = () => Math.floor(Date.now() / 1000);
const cookie = (req: Request) => new RegExp('(?:^|;\\s*)' + COOKIE + '=([0-9a-f]{64})(?:;|$)').exec(req.headers.get('cookie') || '')?.[1];
const read = async <T>(db: D1, query: string, ...args: unknown[]) => (await db.prepare(query).bind(...args).all()).results[0] as T | undefined;
const write = (db: D1, query: string, ...args: unknown[]) => db.prepare(query).bind(...args).run();
// only a finished setup is shared between requests (see once() in chat.ts)
const schema = once(async (db: D1) => {
    await db.exec('CREATE TABLE IF NOT EXISTS owner_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    await db.exec('CREATE TABLE IF NOT EXISTS owner_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)');
});

export function sameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  return req.headers.get('sec-fetch-site') !== 'cross-site' && (!origin || origin === new URL(req.url).origin);
}

export async function ownerAuthorized(req: Request, env: Env, allowService = true) {
  const service = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (allowService && env.ADMIN_TOKEN && service && await same(service, env.ADMIN_TOKEN)) return true;
  const token = cookie(req), db = env.DB;
  if (!token || !db || !env.ADMIN_TOKEN || !sameOrigin(req)) return false;
  await schema(db);
  return !!await read(db, 'SELECT 1 FROM owner_sessions WHERE token = ? AND expires > ?', await sha(env.ADMIN_TOKEN + ':' + token), now());
}

function response(value: unknown, token: string, age: number) {
  const res = json(value);
  res.headers.set('set-cookie', COOKIE + '=' + token + '; Path=/api/; Max-Age=' + age + '; Secure; HttpOnly; SameSite=Strict');
  return res;
}

export async function ownerSession(req: Request, env: Env) {
  const db = env.DB;
  if (!db || !env.ADMIN_TOKEN) return json({ error: 'owner sign-in unavailable' }, 503);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (req.method === 'GET') return json({ owner: await ownerAuthorized(req, env, false) });
  await schema(db);
  const token = cookie(req);
  if (req.method === 'DELETE') {
    if (token) await write(db, 'DELETE FROM owner_sessions WHERE token = ?', await sha(env.ADMIN_TOKEN + ':' + token));
    return response({ ok: true }, '', 0);
  }
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const raw = await req.text();
  if (raw.length > 1024) return json({ error: 'invalid code' }, 400);
  let code: unknown;
  try { code = JSON.parse(raw)?.pin; } catch { return json({ error: 'invalid code' }, 400); }
  // 2026 was the demonstration code until 5 Dec 2026 (removed on Abdullah's order): it never opens a session.
  if (typeof code !== 'string' || code === '2026' || code.length < 4 || code.length > 256) return json({ error: 'wrong code' }, 401);
  const t = now(), window = Math.floor(t / 900), day = Math.floor(t / 86400);
  const ip = await sha(env.ADMIN_TOKEN + ':owner-attempt:' + (req.headers.get('cf-connecting-ip') || 'local'));
  const identifier = window + ':' + ip;
  const attempt = await read<{ attempts: number }>(db, 'INSERT INTO owner_attempts (bucket, attempts, expires) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 RETURNING attempts', identifier, (window + 1) * 900);
  if (!attempt || attempt.attempts > PER_DEVICE) return json({ error: 'try again later' }, 429);
  const long = await same(code, env.ADMIN_TOKEN);
  const configured = env.OWNER_PIN?.trim();
  if (!long) {
    // The short owner PIN (OWNER_PIN, 4 to 16 digits) can be guessed, so wrong tries are also capped for everyone
    // together each UTC day; past the cap only the long owner key (ADMIN_TOKEN) signs in until midnight UTC.
    const all = await read<{ attempts: number }>(db, 'SELECT attempts FROM owner_attempts WHERE bucket = ? AND expires > ?', 'all:' + day, t);
    if ((all?.attempts || 0) >= DAILY_WRONG) return json({ error: 'owner PIN paused for today' }, 429);
  }
  const allowed = long || !!(configured && /^\d{4,16}$/.test(configured) && await same(code, configured));
  if (!allowed) {
    await write(db, 'INSERT INTO owner_attempts (bucket, attempts, expires) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1', 'all:' + day, (day + 1) * 86400);
    return json({ error: 'wrong code' }, 401);
  }
  const key = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  await write(db, 'DELETE FROM owner_attempts WHERE bucket = ? OR expires <= ?', identifier, t);
  await write(db, 'DELETE FROM owner_sessions WHERE expires <= ?', t);
  if (token) await write(db, 'DELETE FROM owner_sessions WHERE token = ?', await sha(env.ADMIN_TOKEN + ':' + token));
  await write(db, 'INSERT INTO owner_sessions (token, expires) VALUES (?, ?)', await sha(env.ADMIN_TOKEN + ':' + key), t + LIFE);
  return response({ owner: true }, key, LIFE);
}
