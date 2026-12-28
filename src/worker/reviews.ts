// Client reviews. A customer writes one on a fabric page; it stays hidden until the owner publishes it. The owner can
// hide, feature and reply, but a review is never hidden for being negative: the check is only that it is genuine,
// about the fabric and free of contact details. "Verified buyer" is earned only through an invite link made for a real
// order (a demo order never qualifies), so the badge cannot be typed in or faked: the invite e-mailed after delivery
// (worker/review-invites.ts, shown « Avis sur invitation ») or a link the owner made by hand. Nothing is ever seeded,
// bought or rewritten: the owner's reply is shown apart, under the customer's own words. Kept: first name, rating,
// text, language, the dates and the month of experience; never an e-mail, an IP address or an order number. A review a
// customer sent another way (WhatsApp, e-mail, in the shop, by phone) can be added by the owner in the customer's own
// words, published only once the owner confirms the customer agreed; on the shop it says so (`via`: sent by message,
// given in the shop or by phone, copied by Avenue Tissu with the customer's agreement) and never shows "Verified buyer".
// What the law asks next to the reviews (Code de la consommation L111-7-2, D111-17) is on the page (client/reviews-view.ts)
// and kept here: each review's publication date (published_at, set when the owner first publishes it) and date of
// experience (the delivery month for an invited review, otherwise the month the customer gave, if any); a review is
// read and decided within REVIEW_DECISION_DAYS days (the back office flags one waiting longer) and stays on the shop
// REVIEW_KEEP_YEARS years after its publication; the stars and the number of reviews count every published review in that
// window (in SQL, not only the 60 listed).
// The shop serves real reviews only: the sample reviews it once wrote are gone (owner, 18 Dec 2026: nothing simulated
// on the live site), with their admin routes.
import { json, type D1, type Env, type Ctx } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { isLang } from '../core/i18n.ts';
import { reviewCatalogue, fabricUrl } from './review-catalogue.ts';
import { translateReviews, translationFor, needsTranslation, LANG_CODES } from './review-translate.ts';
import type { Lang } from '../core/types.ts';
import { useInvite, inviteAdmin, optout, parisMonth, INVITE_DAYS } from './review-invites.ts';

const rows = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const iso = () => new Date().toISOString();
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'];
/** Where a review the owner adds came from. */
export const SOURCES = ['whatsapp', 'email', 'shop', 'phone', 'other'] as const;
/** How the shop says it, on the review: a written message, words given in the shop or by phone, another way. */
const VIA: Record<string, 'message' | 'shop' | 'phone' | 'other'> = { whatsapp: 'message', email: 'message', shop: 'shop', phone: 'phone', other: 'other' };
/** The most days a review waits for the owner's decision, and the years it stays on the shop (D111-17). */
export const REVIEW_DECISION_DAYS = 7, REVIEW_KEEP_YEARS = 3;
/** The oldest publication still shown: REVIEW_KEEP_YEARS years ago. */
const keptSince = (now = new Date()) => { const d = new Date(now); d.setUTCFullYear(d.getUTCFullYear() - REVIEW_KEEP_YEARS); return d.toISOString(); };
/** A month of experience the customer gave, as 'YYYY-MM': '' for none, null when it is not a month of the last ten
 * years up to this one. */
export function readMonth(v: unknown, now = new Date()): string | null {
  if (v === undefined || v === null || v === '') return '';
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(v));
  if (!m || String(v) > parisMonth(now) || Number(m[1]) < now.getUTCFullYear() - 10) return null;
  return String(v);
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
/** Plain text: no control characters or angle brackets, inner spaces kept tidy, line breaks kept (at most two). */
export const plain = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[^\P{C}\n]|[<>]/gu, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '';
export const PRODUCT_ID = /^[a-z0-9][a-z0-9-]{1,79}$/;

const ready = new WeakSet<object>(); // finished setups only, never a pending promise (see once() in chat.ts)
async function setup(db: D1) {
  if (ready.has(db)) return;
  {
    await (async () => {
      await db.exec("CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, product TEXT NOT NULL, rating INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, lang TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', verified INTEGER NOT NULL DEFAULT 0, invited INTEGER NOT NULL DEFAULT 0, featured INTEGER NOT NULL DEFAULT 0, reply TEXT, reply_at TEXT)");
      await db.exec('CREATE INDEX IF NOT EXISTS reviews_product ON reviews (product, status)');
      await db.exec('CREATE TABLE IF NOT EXISTS review_invites (token_hash TEXT PRIMARY KEY, order_id TEXT NOT NULL, product TEXT NOT NULL, real INTEGER NOT NULL, created_at TEXT NOT NULL, used_at TEXT)');
      // where a review came from: the shop's form ('site') or a customer's message the owner copied in (with consent)
      const cols = new Set(((await db.prepare('PRAGMA table_info(reviews)').bind().all()).results as { name: string }[]).map(c => c.name));
      if (!cols.has('source')) await db.exec("ALTER TABLE reviews ADD COLUMN source TEXT NOT NULL DEFAULT 'site'");
      if (!cols.has('consent_at')) await db.exec('ALTER TABLE reviews ADD COLUMN consent_at TEXT');
      // D111-17: when the review was first published, and the month of the experience it tells about ('YYYY-MM')
      if (!cols.has('published_at')) await db.exec('ALTER TABLE reviews ADD COLUMN published_at TEXT');
      if (!cols.has('experience')) await db.exec('ALTER TABLE reviews ADD COLUMN experience TEXT');
      // 28 Dec 2026: machine translations for readers of other languages (worker/review-translate.ts), and « Proche de
      // l’équipe » on a review by a relative or friend of the team (who stands behind a review is said, L121-4)
      if (!cols.has('translations')) await db.exec('ALTER TABLE reviews ADD COLUMN translations TEXT');
      if (!cols.has('close')) await db.exec('ALTER TABLE reviews ADD COLUMN close INTEGER NOT NULL DEFAULT 0');
      // a review published before the date was kept: its writing date stands in for it
      await db.exec("UPDATE reviews SET published_at = created_at WHERE status = 'approved' AND published_at IS NULL");
      await db.exec('CREATE INDEX IF NOT EXISTS reviews_published ON reviews (product, status, published_at)');
    })();
    ready.add(db);
  }
}

/** What a customer may send. Returns the cleaned review or the reason it is refused. */
export function readReview(b: Record<string, unknown>): { ok: true; product: string; rating: number; name: string; body: string; lang: string; token: string; month: string } | { ok: false; why: string } {
  if (typeof b.website === 'string' && b.website.trim()) return { ok: false, why: 'spam' };
  const product = String(b.product || ''), rating = Number(b.rating), name = plain(b.name, 40).replace(/\n/g, ' '), body = plain(b.body, 1200);
  if (!PRODUCT_ID.test(product)) return { ok: false, why: 'unknown fabric' };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, why: 'rating 1 to 5' };
  if (!/\p{L}/u.test(name)) return { ok: false, why: 'first name required' };
  if (body.length < 10) return { ok: false, why: 'review too short' };
  // a review is about the fabric: contact details are refused rather than published by mistake (a date is not a phone)
  const phone = (body.match(/\+?\d[\d\s().-]{6,}\d/g) || []).some(x => x.replace(/\D/g, '').length >= 9);
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(body + ' ' + name) || phone || /https?:\/\/|www\./i.test(body)) return { ok: false, why: 'no contact details or links' };
  const month = readMonth(b.month);
  if (month === null) return { ok: false, why: 'bad month' };
  const token = typeof b.token === 'string' && /^[A-Za-z0-9_-]{20,60}$/.test(b.token) ? b.token : '';
  return { ok: true, product, rating, name, body, lang: LANGS.includes(String(b.lang)) ? String(b.lang) : 'fr', token, month };
}

/** A review about the shop itself (service, delivery), written from the reviews page: not about one fabric. */
export const SHOP_REVIEW = 'shop';
async function fabricExists(env: Env, db: D1, base: string, id: string) {
  if (id === SHOP_REVIEW) return true;
  if ((await reviewCatalogue(env, base)).ids.has(id)) return true;
  try { return (await rows(db, 'SELECT 1 FROM apparel_designs WHERE id = ? AND published IS NOT NULL', id)).length > 0; } catch { return false; }
}

const hits = new Map<string, { t: number; n: number }>();
const limited = (ip: string) => { const now = Date.now(), h = hits.get(ip); if (!h || now - h.t > 3600_000) { if (hits.size > 5000) hits.clear(); hits.set(ip, { t: now, n: 1 }); return false; } return ++h.n > 6; };
// « Avis sur invitation » only for an invite made for a real order (it is then a verified purchase too); `via` for a
// review the owner copied in (it is never verified); the publication date and the month of experience (D111-17)
const publicRow = (r: Record<string, unknown>, lang?: Lang) => ({ id: r.id, rating: r.rating, name: r.name, body: r.body, lang: r.lang, at: String(r.created_at).slice(0, 10),
  published: String(r.published_at || r.created_at).slice(0, 10), experience: /^\d{4}-\d{2}$/.test(String(r.experience || '')) ? String(r.experience) : '',
  via: r.source && r.source !== 'site' ? VIA[String(r.source)] || 'other' : '', verified: !!r.verified, invited: !!(r.invited && r.verified), featured: !!r.featured, reply: r.reply || '', close: !!r.close, ...(lang ? { tr: translationFor(r, lang) || undefined } : {}) });

/** /api/reviews (the shop), /api/reviews/optout (the link in an invite) and /api/admin/reviews… (the owner). */
export async function reviews(req: Request, env: Env, url: URL, ctx?: Ctx): Promise<Response> {
  const db = env.DB, path = url.pathname, m = req.method;
  if (!db) return json({ error: 'reviews unavailable' }, 503);
  await setup(db);
  if (path === '/api/reviews' && m === 'GET') {
    const product = url.searchParams.get('product') || '', asked = url.searchParams.get('lang'), lang = isLang(asked) ? asked : 'fr';
    if (!PRODUCT_ID.test(product)) return json({ error: 'unknown fabric' }, 400);
    // the stars and the number count every review on the shop (published in the last REVIEW_KEEP_YEARS years); the list
    // shows the first 60
    const since = keptSince();
    const [sum] = await rows<{ n: number; avg: number | null }>(db, "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE product = ? AND status = 'approved' AND published_at >= ?", product, since);
    const count = Number(sum?.n || 0);
    const raw = count ? await rows<Record<string, unknown>>(db, "SELECT * FROM reviews WHERE product = ? AND status = 'approved' AND published_at >= ? ORDER BY featured DESC, published_at DESC LIMIT 60", product, since) : [];
    const all = raw.map(r => publicRow(r, lang));
    // a review not yet in this language is translated after the answer, for the next reader
    const todo = raw.filter(r => needsTranslation(r, lang)).map(r => String(r.id));
    if (todo.length && ctx) ctx.waitUntil(translateReviews(env, db, todo, [lang], 6).catch(() => 0));
    // genuine reviews only: the sample reviews the shop wrote are no longer shown (owner, 18 Dec 2026: nothing simulated)
    return json({ reviews: all, count, average: count ? Math.round(Number(sum.avg) * 10) / 10 : null });
  }
  if (path === '/api/reviews' && m === 'POST') {
    if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
    if (limited(req.headers.get('cf-connecting-ip') || 'local')) return json({ error: 'slow down' }, 429);
    const raw = await req.text();
    if (raw.length > 6000) return json({ error: 'too large' }, 413);
    let b: Record<string, unknown>;
    try { b = JSON.parse(raw || '{}'); } catch { return json({ error: 'bad json' }, 400); }
    const r = readReview(b);
    if (!r.ok) return json({ error: r.why }, r.why === 'spam' ? 202 : 400);
    if (!(await fabricExists(env, db, url.origin, r.product))) return json({ error: 'unknown fabric' }, 400);
    // THANK-YOU RULE (Abdullah's order of 11 December 2026, point 3). The shop offers no discount, gift or other reward
    // for a review. If one is ever offered, it goes with every honest review, good or bad, never depends on the rating
    // or on what the review says, and is shown on the review itself (Code de la consommation D111-17); the invite e-mail
    // (worker/review-mail.ts) and the rv.how line on the fabric pages change with it. It would be granted here, after
    // the review is saved, the same way for every rating.
    let verified = 0, invited = 0, experience = r.month;
    if (r.token) {
      // the invite e-mailed after a real delivery: once per fabric of the order, until it expires; its date of experience
      // is the month the order was delivered
      const delivered = await useInvite(env, r.token, r.product);
      if (delivered) { invited = 1; verified = 1; experience = delivered; }
      else {
        // a link the owner made by hand (Ask for a review): once, for one fabric; verified only for a real order
        const h = await sha(r.token);
        const [inv] = await rows<{ real: number; product: string; used_at: string | null; created_at: string }>(db, 'SELECT real, product, used_at, created_at FROM review_invites WHERE token_hash = ?', h);
        // as long as an e-mailed invite lasts (INVITE_DAYS), no longer (second check of 11 Dec 2026)
        if (inv && !inv.used_at && inv.product === r.product && Date.parse(inv.created_at) > Date.now() - INVITE_DAYS * 864e5) {
          const used = await rows(db, 'UPDATE review_invites SET used_at = ? WHERE token_hash = ? AND used_at IS NULL RETURNING token_hash', iso(), h);
          if (used.length) { invited = 1; verified = inv.real ? 1 : 0; }
        }
      }
    }
    await run(db, "INSERT INTO reviews (id, product, rating, name, body, lang, created_at, status, verified, invited, experience) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)", crypto.randomUUID(), r.product, r.rating, r.name, r.body, r.lang, iso(), verified, invited, experience || null);
    return json({ ok: true, status: 'pending' });
  }
  // the reviews page (Abdullah, 28 Dec 2026): every published review, each with its fabric (or the shop), the totals,
  // and the fabrics a visitor may review
  if (path === '/api/reviews/all' && m === 'GET') {
    const asked = url.searchParams.get('lang'), lang: Lang = isLang(asked) ? asked : 'fr', since = keptSince();
    const [sum] = await rows<{ n: number; avg: number | null }>(db, "SELECT COUNT(*) AS n, AVG(rating) AS avg FROM reviews WHERE status = 'approved' AND published_at >= ?", since);
    const count = Number(sum?.n || 0);
    const raw = count ? await rows<Record<string, unknown>>(db, "SELECT * FROM reviews WHERE status = 'approved' AND published_at >= ? ORDER BY featured DESC, published_at DESC LIMIT 200", since) : [];
    const c = await reviewCatalogue(env, url.origin);
    const nameOf = (id: string) => { const f = c.facts.get(id); return f ? f.name[lang] || f.name.fr || f.name.en || '' : ''; };
    const list = raw.map(r => { const p = String(r.product), shop = p === SHOP_REVIEW; return { ...publicRow(r, lang), product: p, fabric: shop ? '' : nameOf(p), url: shop ? '' : fabricUrl(c, '', lang, p) }; });
    // two fabrics of one name (one colour in two widths) are told apart by their width
    const named = [...c.facts.entries()].filter(([, f]) => !f.status || f.status === 'published').map(([id, f]) => ({ id, name: nameOf(id), w: f.widthCm })).filter(f => f.name);
    const twice = new Set(named.map(f => f.name).filter((n, i, a) => a.indexOf(n) !== i));
    const fabrics = named.map(f => ({ id: f.id, name: twice.has(f.name) && f.w ? `${f.name} · ${f.w} cm` : f.name })).sort((a, b) => a.name.localeCompare(b.name, lang));
    const todo = raw.filter(r => needsTranslation(r, lang)).map(r => String(r.id));
    if (todo.length && ctx) ctx.waitUntil(translateReviews(env, db, todo, [lang], 8).catch(() => 0));
    return json({ reviews: list, count, average: count ? Math.round(Number(sum.avg) * 10) / 10 : null, fabrics });
  }
  // the opt-out link in every review invite (a page, then one click; also the mailbox's one-click unsubscribe)
  if (path === '/api/reviews/optout') return optout(req, env, url);
  if (!path.startsWith('/api/admin/reviews')) return json({ error: 'not found' }, 404);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  if (path === '/api/admin/reviews' && m === 'GET') return json({ reviews: await rows(db, 'SELECT * FROM reviews ORDER BY created_at DESC LIMIT 500'), decisionDays: REVIEW_DECISION_DAYS, keepYears: REVIEW_KEEP_YEARS });
  // a review a customer sent another way, in their own words: published only when the owner confirms their consent
  if (path === '/api/admin/reviews' && m === 'POST') {
    let b: Record<string, unknown>;
    try { b = JSON.parse((await req.text()).slice(0, 6000) || '{}'); } catch { return json({ error: 'bad json' }, 400); }
    const r = readReview({ ...b, token: undefined, website: undefined });
    if (!r.ok) return json({ error: r.why }, 400);
    const source = (SOURCES as readonly string[]).includes(String(b.source)) ? String(b.source) : '';
    if (!source) return json({ error: 'where the review came from is required' }, 400);
    if (!(await fabricExists(env, db, url.origin, r.product))) return json({ error: 'unknown fabric' }, 400);
    const consent = b.consent === true, publish = b.publish === true && consent;
    if (b.publish === true && !consent) return json({ error: 'confirm the customer agreed before publishing' }, 400);
    const id = crypto.randomUUID(), t = iso();
    await run(db, 'INSERT INTO reviews (id, product, rating, name, body, lang, created_at, status, verified, invited, source, consent_at, published_at, experience) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)', id, r.product, r.rating, r.name, r.body, r.lang, t, publish ? 'approved' : 'pending', source, consent ? t : null, publish ? t : null, r.month || null);
    if (publish && ctx) ctx.waitUntil(translateReviews(env, db, [id], LANG_CODES, 12).catch(() => 0));
    return json({ ok: true, id, status: publish ? 'approved' : 'pending' });
  }
  // the review invites after delivery: their state and links, « send now », stop one
  const invites = await inviteAdmin(req, env, url);
  if (invites) return invites;
  if (path === '/api/admin/reviews/invite' && m === 'POST') {
    let b: Record<string, unknown>;
    try { b = JSON.parse((await req.text()).slice(0, 2000) || '{}'); } catch { return json({ error: 'bad json' }, 400); }
    const order = String(b.order || ''), product = String(b.product || '');
    if (!/^[\w-]{10,60}$/.test(order) || !PRODUCT_ID.test(product)) return json({ error: 'order and fabric required' }, 400);
    let o: { demo: number; lines: string; status: string } | undefined;
    try { [o] = await rows<{ demo: number; lines: string; status: string }>(db, 'SELECT demo, lines, status FROM workshop_orders WHERE id = ?', order); } catch { /* no workshop yet */ }
    if (!o) return json({ error: 'unknown order' }, 404);
    // a real buyer is asked once the parcel has arrived, as the e-mailed invite (a demo order's link never verifies)
    if (!o.demo && o.status !== 'delivered') return json({ error: 'this order is not marked Delivered yet: a review link is made once the parcel has arrived' }, 409);
    const byVariant = (await reviewCatalogue(env, url.origin)).byVariant;
    const fabrics = (JSON.parse(o.lines) as { sw?: string }[]).map(l => byVariant.get(String(l.sw || '')) || '');
    if (!fabrics.includes(product)) return json({ error: 'this fabric is not in the order' }, 400);
    const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await run(db, 'INSERT INTO review_invites (token_hash, order_id, product, real, created_at) VALUES (?, ?, ?, ?, ?)', await sha(token), order, product, o.demo ? 0 : 1, iso());
    return json({ token, real: !o.demo });
  }
  const one = /^\/api\/admin\/reviews\/([0-9a-f-]{36})$/.exec(path);
  if (one && m === 'POST') {
    let b: Record<string, unknown>;
    try { b = JSON.parse((await req.text()).slice(0, 6000) || '{}'); } catch { return json({ error: 'bad json' }, 400); }
    const [r] = await rows<{ id: string }>(db, 'SELECT id FROM reviews WHERE id = ?', one[1]);
    if (!r) return json({ error: 'unknown review' }, 404);
    if (b.status !== undefined) {
      if (!['pending', 'approved', 'hidden'].includes(String(b.status))) return json({ error: 'bad status' }, 400);
      // a review copied in by the owner is published only with the customer's agreement on record
      if (b.status === 'approved') {
        const [x] = await rows<{ source: string; consent_at: string | null }>(db, 'SELECT source, consent_at FROM reviews WHERE id = ?', r.id);
        if (x && x.source !== 'site' && !x.consent_at && b.consent !== true) return json({ error: 'confirm the customer agreed before publishing' }, 409);
        if (x && x.source !== 'site' && !x.consent_at) await run(db, 'UPDATE reviews SET consent_at = ? WHERE id = ?', iso(), r.id);
      }
      // the publication date is the first time it was published (hidden and published again, it keeps it)
      if (b.status === 'approved') await run(db, "UPDATE reviews SET status = 'approved', published_at = COALESCE(published_at, ?) WHERE id = ?", iso(), r.id);
      // published: translated for the readers of the other languages, after the answer
      if (b.status === 'approved' && ctx) ctx.waitUntil(translateReviews(env, db, [r.id], LANG_CODES, 12).catch(() => 0));
      else await run(db, 'UPDATE reviews SET status = ? WHERE id = ?', String(b.status), r.id);
    }
    if (b.featured !== undefined) await run(db, 'UPDATE reviews SET featured = ? WHERE id = ?', b.featured ? 1 : 0, r.id);
    // « Close to the team »: a relative or friend of the shop wrote it, and the review says so
    if (b.close !== undefined) await run(db, 'UPDATE reviews SET close = ? WHERE id = ?', b.close ? 1 : 0, r.id);
    if (b.reply !== undefined) { const reply = plain(b.reply, 1200); await run(db, 'UPDATE reviews SET reply = ?, reply_at = ? WHERE id = ?', reply || null, reply ? iso() : null, r.id); if (reply && ctx) ctx.waitUntil(translateReviews(env, db, [r.id], LANG_CODES, 6).catch(() => 0)); }
    return json({ ok: true });
  }
  if (one && m === 'DELETE') { await run(db, 'DELETE FROM reviews WHERE id = ?', one[1]); return json({ ok: true }); }
  return json({ error: 'not found' }, 404);
}
