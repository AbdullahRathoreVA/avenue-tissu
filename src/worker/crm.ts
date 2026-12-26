// Leads, the shop's forms, e-mail campaigns and unsubscribes on the server (D1), for the owner's back office (owner
// session or owner key) and the shop's public forms. Tables are additive and created on first use:
// - crm_leads: the first CRM's table, with contact, marketing-permission and follow-up columns added;
// - crm_notes: each lead's history (messages, notes, status and follow-up changes, permission changes);
// - crm_optouts: SHA-256 of every unsubscribed address (never the address itself), checked before any audience;
// - crm_campaigns: campaign drafts; crm_state: small settings and counters (sender identity, chat cursor, keys);
// - crm_requests: each question about an order and each request about personal data (see, copy, delete) sent from the
//   « Mon compte » page, with its language and, for data, the day it must be answered by (core/crm.ts requestDue).
// Leads come from the newsletter form, the contact form, Lina's "Send to the team" and any chat message where a visitor
// wrote an e-mail or a phone number (swept from the chat log), from the lead finder, and from the team by hand.
// NOTHING HERE SENDS AN E-MAIL: campaigns are prepared, checked and exported; sending needs a provider (docs/EMAIL_SETUP.md).
import { json, type D1, type D1Statement, type Env } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import * as C from '../core/crm.ts';
import { BRAND } from '../config/brand.ts';

export type CrmEnv = Env & { OSM_OVERPASS_URL?: string; OSM_NOMINATIM_URL?: string };
export type Row = Record<string, string>;
export const rows = async <T = Row>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
export const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
export const st = (db: D1, q: string, ...v: unknown[]): D1Statement => db.prepare(q).bind(...v);
export const now = () => new Date().toISOString();
export const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
/** SHA-256 of a lower-cased address (the opt-out list and the lead's lookup key keep only this). */
export const mailHash = async (address: string) => address ? hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`mail:${address.toLowerCase()}`))) : '';
export const sid = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9-]{8,40}$/.test(v) ? v : '';
export const leadId = (v: unknown) => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : '';
export async function readJson(req: Request, max = 8000): Promise<Record<string, unknown> | null> {
  const raw = await req.text();
  if (raw.length > max) return null;
  try { const b = JSON.parse(raw || '{}'); return b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : null; } catch { return null; }
}

// ---------- schema ----------
const SCHEMA = '2026-12-18.crm4';
const LEAD_ADD: [string, string][] = [['email', "''"], ['email_hash', "''"], ['phone', "''"], ['company', "''"], ['address', "''"], ['country', "''"], ['lang', "''"], ['kind', "'person'"],
  ['origin', "'other'"], ['consent', "'none'"], ['consent_at', "''"], ['consent_text', "''"], ['consent_source', "''"], ['follow_up', "''"], ['updated', "''"], ['osm', "''"], ['trade', "''"]];
const TABLES = [
  'CREATE TABLE IF NOT EXISTS crm_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS crm_notes_lead ON crm_notes (lead_id, id)',
  'CREATE INDEX IF NOT EXISTS crm_leads_email ON crm_leads (email)',
  'CREATE INDEX IF NOT EXISTS crm_leads_hash ON crm_leads (email_hash)',
  'CREATE TABLE IF NOT EXISTS crm_optouts (hash TEXT PRIMARY KEY, at TEXT NOT NULL, via TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS crm_campaigns (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS crm_search_cache (id TEXT PRIMARY KEY, at INTEGER NOT NULL, payload TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS crm_searches (id TEXT PRIMARY KEY, label TEXT NOT NULL, city TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, country TEXT NOT NULL, radius INTEGER NOT NULL, kinds TEXT NOT NULL, active INTEGER NOT NULL, created TEXT NOT NULL, last_run TEXT NOT NULL, last_new INTEGER NOT NULL, last_error TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS crm_candidates (osm TEXT PRIMARY KEY, data TEXT NOT NULL, status TEXT NOT NULL, search_id TEXT NOT NULL, found TEXT NOT NULL, lead_id TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS crm_candidates_status ON crm_candidates (status, found)',
  // the same table visits.ts creates: which visit a lead came from (its journey)
  'CREATE TABLE IF NOT EXISTS lead_links (lead_id TEXT PRIMARY KEY, sid TEXT NOT NULL, at TEXT NOT NULL)',
  // the requests of the « Mon compte » page (crm4, 18 Dec 2026): done is when the team marked it answered ('' while open)
  'CREATE TABLE IF NOT EXISTS crm_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id TEXT NOT NULL, at TEXT NOT NULL, type TEXT NOT NULL, lang TEXT NOT NULL, due TEXT NOT NULL, ref TEXT NOT NULL, done TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS crm_requests_lead ON crm_requests (lead_id, id)',
  'CREATE INDEX IF NOT EXISTS crm_requests_open ON crm_requests (done, due)',
];
const ready = new WeakSet<object>(); // finished setups only, never a pending promise (see once() in chat.ts)
/** Create or upgrade the CRM tables once per database (two queries when already done). */
export async function crmSchema(db: D1) {
  if (ready.has(db)) return;
  await migrate(db);
  ready.add(db);
}
async function migrate(db: D1) {
  await db.exec('CREATE TABLE IF NOT EXISTS crm_state (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  if ((await rows<{ v: string }>(db, "SELECT v FROM crm_state WHERE k = 'schema'"))[0]?.v === SCHEMA) return;
  await db.exec('CREATE TABLE IF NOT EXISTS crm_leads (id TEXT PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL, city TEXT NOT NULL, website TEXT NOT NULL, notes TEXT NOT NULL, stage TEXT NOT NULL, created TEXT NOT NULL)');
  const have = new Set((await rows<{ name: string }>(db, 'PRAGMA table_info(crm_leads)')).map(c => c.name));
  for (const [col, def] of LEAD_ADD) if (!have.has(col)) await db.exec(`ALTER TABLE crm_leads ADD COLUMN ${col} TEXT NOT NULL DEFAULT ${def}`).catch((e: Error) => { if (!/duplicate column/i.test(String(e?.message))) throw e; });
  for (const q of TABLES) await db.exec(q);
  // leads of the first CRM: five stages, where they came from, their contact out of the notes
  await run(db, `UPDATE crm_leads SET stage = CASE stage WHEN 'quoted' THEN 'interested' WHEN 'won' THEN 'customer' WHEN 'closed' THEN 'not_interested' ELSE stage END,
    origin = CASE WHEN origin != 'other' THEN origin WHEN source = 'AI chat' THEN 'ai_chat' WHEN source LIKE 'https://www.openstreetmap.org/%' THEN 'lead_finder' ELSE 'other' END,
    kind = CASE WHEN source LIKE 'https://www.openstreetmap.org/%' THEN 'business' ELSE kind END,
    osm = CASE WHEN osm = '' AND source LIKE 'https://www.openstreetmap.org/%' THEN substr(source, 31) ELSE osm END,
    updated = CASE WHEN updated = '' THEN created ELSE updated END`);
  for (const r of await rows<Row>(db, "SELECT id, name, notes FROM crm_leads WHERE origin = 'ai_chat' AND email = '' AND phone = '' LIMIT 40")) {
    const k = C.contactsIn(`${r.name} ${r.notes}`), e = k.emails[0] || '';
    if (e || k.phones[0]) await run(db, 'UPDATE crm_leads SET email = ?, email_hash = ?, phone = ? WHERE id = ?', e, await mailHash(e), k.phones[0] || '', r.id);
  }
  await run(db, "INSERT INTO crm_state (k, v) VALUES ('schema', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", SCHEMA);
}
/** True when the CRM tables are already there (the live panel sweeps chats only then; it never migrates). */
export async function crmReady(db: D1) {
  try { return (await rows<{ v: string }>(db, "SELECT v FROM crm_state WHERE k = 'schema'"))[0]?.v === SCHEMA; } catch { return false; }
}

// ---------- leads ----------
const COLS = ['id', 'name', 'company', 'email', 'email_hash', 'phone', 'website', 'address', 'city', 'country', 'lang', 'kind', 'origin', 'source', 'stage', 'notes',
  'consent', 'consent_at', 'consent_text', 'consent_source', 'follow_up', 'created', 'updated', 'osm', 'trade'] as const;
type LeadRow = Record<typeof COLS[number], string>;
export const insertLead = (db: D1, v: Partial<LeadRow>) =>
  st(db, `INSERT INTO crm_leads (${COLS.join(',')}) VALUES (${COLS.map(() => '?').join(',')})`, ...COLS.map(c => v[c] ?? ({ kind: 'person', origin: 'other', stage: 'new', consent: 'none' } as Record<string, string>)[c] ?? ''));
export const note = (db: D1, lead: string, kind: string, text: string) => st(db, 'INSERT INTO crm_notes (lead_id, at, kind, text) VALUES (?, ?, ?, ?)', lead, now(), kind, text.slice(0, 4000));
export const toLead = (r: Row) => ({
  id: r.id, name: r.name, company: r.company || '', email: r.email || '', phone: r.phone || '', website: r.website || '', address: r.address || '', city: r.city || '', country: r.country || '',
  lang: r.lang || '', kind: r.kind === 'business' ? 'business' as const : 'person' as const, origin: C.originOf(r.origin, r.source), source: r.source || '', stage: C.stageOf(r.stage), notes: r.notes || '',
  consent: (['opt_in', 'opted_out'].includes(r.consent) ? r.consent : 'none') as C.Consent, consentAt: r.consent_at || '', consentText: r.consent_text || '', consentSource: r.consent_source || '',
  followUp: r.follow_up || '', created: r.created, updated: r.updated || r.created, osm: r.osm || '', suppressed: Number(r.suppressed || 0) > 0,
  trade: C.FINDER_LIST.includes(r.trade as C.FinderKind) ? r.trade as C.FinderKind : '' as const,
  // the list only: the open data request due first ("<type> <yyyy-mm-dd>")
  request: r.request ? { type: r.request.split(' ')[0], due: r.request.split(' ')[1] || '' } : null,
});
export type ApiLead = ReturnType<typeof toLead>;
const PHONE_SQL = "substr(replace(replace(replace(replace(replace(replace(phone, ' ', ''), '.', ''), '-', ''), '(', ''), ')', ''), '/', ''), -9)";
/** A lead with this e-mail or phone number (the oldest), so nobody is added twice. */
export async function findByContact(db: D1, address: string, tel: string) {
  if (!address && !tel) return null;
  const pk = tel ? C.phoneKey(tel) : '';
  return (await rows<Row>(db, `SELECT * FROM crm_leads WHERE (? != '' AND email = ?) OR (? != '' AND phone != '' AND ${PHONE_SQL} = ?) ORDER BY created LIMIT 1`, address, address, pk, pk))[0] || null;
}

export interface Capture { name?: string; company?: string; email?: string; phone?: string; kind?: C.LeadKind; origin: C.Origin; source: string; lang?: string; country?: string; city?: string;
  message?: string; topic?: string; consent?: { text: string; source: string }; sid?: string; osm?: string; website?: string; address?: string; notes?: string; trade?: C.FinderKind;
  /** a question about an order or a data request (crm_requests): its type, language and order number */
  request?: { type: C.RequestType; lang: string; ref: string } }
/** Add a lead, or bring an existing one (same e-mail or phone) back with the new message: never a duplicate. `due` is the
 * day a data request must be answered by ('' for anything else). */
export async function capture(db: D1, o: Capture) {
  const address = C.email(o.email), tel = C.phone(o.phone), hash = await mailHash(address), t = now();
  const old = await findByContact(db, address, tel), list: D1Statement[] = [];
  // an address on the unsubscribe list stays unsubscribed, unless this very form is a new, explicit sign-up
  const blocked = !!hash && (await rows(db, 'SELECT 1 FROM crm_optouts WHERE hash = ?', hash)).length > 0;
  if (blocked && o.consent) { list.push(st(db, 'DELETE FROM crm_optouts WHERE hash = ?', hash)); }
  let id: string;
  if (old) {
    id = old.id;
    const set: string[] = ['updated = ?'], val: unknown[] = [t];
    const fill = (col: string, v: string | undefined) => { if (v && !old[col]) { set.push(`${col} = ?`); val.push(v); } };
    fill('name', C.clean(o.name, 120)); fill('company', C.clean(o.company, 120)); fill('trade', o.trade); fill('phone', tel); fill('lang', C.langOf(o.lang)); fill('country', C.countryCode(o.country)); fill('city', C.clean(o.city, 80));
    if (address && !old.email) { set.push('email = ?', 'email_hash = ?'); val.push(address, hash); }
    if (o.kind === 'business' && old.kind !== 'business') set.push("kind = 'business'");
    if ((o.message || o.request) && ['not_interested', 'contacted'].includes(C.stageOf(old.stage))) set.push("stage = 'new'");
    if (o.consent) { set.push("consent = 'opt_in'", 'consent_at = ?', 'consent_text = ?', 'consent_source = ?'); val.push(t, o.consent.text, o.consent.source); }
    list.push(st(db, `UPDATE crm_leads SET ${set.join(', ')} WHERE id = ?`, ...val, id));
  } else {
    id = crypto.randomUUID();
    list.push(insertLead(db, {
      id, name: C.clean(o.name, 120), company: C.clean(o.company, 120), email: address, email_hash: hash, phone: tel, website: C.website(o.website), address: C.clean(o.address, 160),
      city: C.clean(o.city, 80), country: C.countryCode(o.country), lang: C.langOf(o.lang), kind: o.kind === 'business' ? 'business' : 'person', origin: o.origin, source: C.clean(o.source, 300),
      stage: 'new', notes: C.cleanText(o.notes ?? '', 1600), consent: o.consent ? 'opt_in' : blocked ? 'opted_out' : 'none', consent_at: o.consent ? t : '', consent_text: o.consent?.text || '', consent_source: o.consent?.source || '',
      follow_up: '', created: t, updated: t, osm: o.osm || '', trade: o.trade || '',
    }));
    list.push(note(db, id, 'created', o.origin));
  }
  if (o.message || o.request) list.push(note(db, id, 'message', `${o.request?.type || o.topic || 'other'}\n${C.cleanText(o.message ?? '', 2000)}`));
  const due = o.request && C.isDataRequest(o.request.type) ? C.requestDue(t) : '';
  if (o.request) list.push(st(db, "INSERT INTO crm_requests (lead_id, at, type, lang, due, ref, done) VALUES (?, ?, ?, ?, ?, ?, '')", id, t, o.request.type, C.langOf(o.request.lang) || 'fr', due, o.request.ref));
  if (o.consent) list.push(note(db, id, 'consent', `${blocked ? 'resubscribed' : 'opt_in'}:${o.consent.source}`));
  if (o.sid) list.push(st(db, 'INSERT OR IGNORE INTO lead_links (lead_id, sid, at) VALUES (?, ?, ?)', id, o.sid, t));
  await db.batch(list);
  return { id, existing: !!old, due };
}

// ---------- chats with Lina: a visitor who wrote an e-mail or a phone number becomes a lead ----------
const SWEEP_MAX = 6;
/** Read the chat log since the last sweep and add a lead per conversation that left a contact (6 at most per call). */
export async function sweepChats(db: D1) {
  type Chat = { id: number; sid: string | null; lang: string | null; country: string | null; q: string };
  const cur = Number((await rows<{ v: string }>(db, "SELECT v FROM crm_state WHERE k = 'chat_cursor'"))[0]?.v || 0);
  let chats: Chat[];
  try { chats = await rows<Chat>(db, 'SELECT id, sid, lang, country, q FROM chats WHERE id > ? ORDER BY id LIMIT 300', cur); }
  catch { return 0; } // no chat yet: the chat log is created by the first question to Lina
  if (!chats.length) return 0;
  const groups = new Map<string, Chat[]>();
  for (const c of chats) { const k = c.sid || `#${c.id}`; groups.set(k, [...(groups.get(k) || []), c]); }
  const wanted = [...groups.values()].map(list => ({ list, sid: list[0].sid || '', found: C.contactsIn(list.map(c => c.q).join(' \n ')) })).filter(g => g.found.emails.length || g.found.phones.length);
  let cursor = chats[chats.length - 1].id;
  if (wanted.length > SWEEP_MAX) cursor = Math.min(...wanted[SWEEP_MAX].list.map(c => c.id)) - 1;
  const take = wanted.slice(0, SWEEP_MAX);
  let made = 0;
  if (take.length) {
    const sids = take.map(g => g.sid).filter(Boolean);
    const [linked, talk] = await Promise.all([
      rows<{ sid: string }>(db, 'SELECT sid FROM lead_links WHERE sid IN (SELECT value FROM json_each(?))', JSON.stringify(sids)),
      rows<{ sid: string; q: string; a: string | null }>(db, 'SELECT sid, q, a FROM chats WHERE sid IN (SELECT value FROM json_each(?)) ORDER BY id LIMIT 240', JSON.stringify(sids)),
    ]);
    const done = new Set(linked.map(r => r.sid));
    for (const g of take) {
      if (g.sid && done.has(g.sid)) continue;
      const said = (g.sid ? talk.filter(r => r.sid === g.sid) : g.list.map(r => ({ q: r.q, a: '' }))).map(r => `Q: ${r.q}${r.a ? `\nA: ${r.a}` : ''}`).join('\n').slice(-1500);
      const contact = g.found.emails[0] || g.found.phones[0];
      await capture(db, { name: contact, email: g.found.emails[0], phone: g.found.phones[0], origin: 'ai_chat', source: 'AI chat', lang: g.list[0].lang || '', country: g.list[0].country || '', notes: said, sid: g.sid });
      made++;
    }
  }
  await run(db, "INSERT INTO crm_state (k, v) VALUES ('chat_cursor', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(cursor));
  return made;
}

// ---------- the shop's forms (public, same origin, rate limited) ----------
const hits = new Map<string, { t: number; n: number }>();
/** At most `max` form posts per address and 10 minutes, kept in memory only (never stored). */
export function allow(key: string, max = 5, windowMs = 600_000) {
  const t = Date.now(); let h = hits.get(key);
  if (!h || t - h.t > windowMs) { if (hits.size > 5000) hits.clear(); h = { t, n: 0 }; hits.set(key, h); }
  return ++h.n <= max;
}
const DAY_CAP = 300;
async function dayCount(db: D1) {
  const day = now().slice(0, 10), [r] = await rows<{ v: string }>(db, "INSERT INTO crm_state (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1 RETURNING v", `forms:${day}`);
  if (Math.random() < 0.05) await run(db, "DELETE FROM crm_state WHERE k LIKE 'forms:%' AND k < ?", `forms:${day}`);
  return Number(r?.v || 0);
}
const TOPICS: string[] = ['fabric', 'quote', 'order', 'other', 'chat', ...C.DATA_REQUESTS];
/** An order number as the shopper typed it (CMD-2612-0001), letters, digits and dashes only. */
const orderRef = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
async function form(req: Request, env: Env, db: D1, kind: 'newsletter' | 'contact') {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  const b = await readJson(req, kind === 'contact' ? 8000 : 2000);
  if (!b) return json({ error: 'invalid' }, 400);
  // a robot fills the hidden box or answers in under two seconds: thank it and keep nothing
  if (C.clean(b.hp, 200) || (kind === 'contact' && b.topic !== 'chat' && Number(b.ms) >= 0 && Number(b.ms) < 2000)) return json({ ok: true });
  if (!allow(`${kind}:${req.headers.get('cf-connecting-ip') || 'local'}`)) return json({ error: 'rate' }, 429);
  const country = (req as Request & { cf?: { country?: string } }).cf?.country || '', lang = C.langOf(b.lang) || 'fr', address = C.email(b.email), tel = C.phone(b.phone);
  const wording = C.clean(b.wording, 400), visit = sid(b.sid);
  await crmSchema(db);
  if (kind === 'newsletter') {
    if (!address) return json({ error: 'email' }, 400);
    if (b.consent !== true || wording.length < 10) return json({ error: 'consent' }, 400);
    if (await dayCount(db) > DAY_CAP) return json({ error: 'busy' }, 503);
    await capture(db, { email: address, origin: 'newsletter', source: `Newsletter form ${C.clean(b.page, 120)}`.trim(), lang, country, consent: { text: wording, source: 'newsletter_form' }, sid: visit });
    return json({ ok: true });
  }
  const message = C.cleanText(b.message, 2000), topic = TOPICS.includes(String(b.topic)) ? String(b.topic) : 'other', data = C.isDataRequest(topic);
  // a request about personal data is answered by e-mail, and needs no message; anything else needs one
  if (!address && (!tel || data)) return json({ error: 'contact' }, 400);
  if (!data && message.length < 2) return json({ error: 'message' }, 400);
  if (b.newsletter === true && (!address || wording.length < 10)) return json({ error: 'consent' }, 400);
  if (await dayCount(db) > DAY_CAP) return json({ error: 'busy' }, 503);
  const chat = topic === 'chat', request = (C.REQUEST_TYPES as readonly string[]).includes(topic) ? { type: topic as C.RequestType, lang, ref: orderRef(b.ref) } : undefined;
  const r = await capture(db, {
    name: C.clean(b.name, 120), company: b.who === 'pro' ? C.clean(b.company, 120) : '', email: address, phone: tel, kind: b.who === 'pro' ? 'business' : 'person', origin: chat ? 'ai_chat' : 'website_form',
    source: chat ? 'AI chat · Send to the team' : `Contact form ${C.clean(b.page, 120)}`.trim(), lang, country, message, topic, request,
    consent: b.newsletter === true ? { text: wording, source: 'contact_form' } : undefined, sid: visit,
  });
  // a data request: the shopper is told the day the answer is due; an erase request also what the law keeps: an order of
  // 120 € or more stays archived until 10 years after its delivery (worker/order-archive.ts, GDPR art. 17(3)(b)). Said to
  // every erase request, so the reply never tells whether this address ordered
  const keep = topic === 'data_delete' ? { archive: true } : {};
  return json(r.due ? { ok: true, due: r.due, ...keep } : { ok: true, ...keep });
}

// ---------- one-click unsubscribe (RFC 8058) ----------
// only a finished key is shared between requests, never a pending promise (see once() in chat.ts)
const keys = new WeakMap<object, CryptoKey>();
async function unsubKey(db: D1) {
  const had = keys.get(db);
  if (had) return had;
  const fresh = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  await run(db, "INSERT OR IGNORE INTO crm_state (k, v) VALUES ('unsub_key', ?)", fresh);
  const [r] = await rows<{ v: string }>(db, "SELECT v FROM crm_state WHERE k = 'unsub_key'");
  const raw = Uint8Array.from(atob(r.v), c => c.charCodeAt(0));
  const k = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  keys.set(db, k);
  return k;
}
const b64url = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = async (db: D1, h: string) => b64url((await crypto.subtle.sign('HMAC', await unsubKey(db), new TextEncoder().encode(h))).slice(0, 16));
/** The address's personal unsubscribe link: a hash of the address and its signature, never the address itself. */
export async function unsubLink(db: D1, origin: string, h: string, lang: string) { return `${origin}/api/unsubscribe?h=${h}&t=${await token(db, h)}&l=${C.langOf(lang) || 'fr'}`; }
const UNSUB: Record<string, [string, string, string, string, string]> = {
  fr: ['Se désinscrire', 'Vous ne recevrez plus les e-mails de {shop} à cette adresse.', 'Me désinscrire', 'C’est fait : vous êtes désinscrit(e). Vous ne recevrez plus nos e-mails.', 'Ce lien n’est pas valide.'],
  en: ['Unsubscribe', 'You will no longer receive {shop} e-mails at this address.', 'Unsubscribe me', 'Done: you are unsubscribed. You will not receive our e-mails any more.', 'This link is not valid.'],
  es: ['Darse de baja', 'Ya no recibirá los correos de {shop} en esta dirección.', 'Darme de baja', 'Hecho: se ha dado de baja. Ya no recibirá nuestros correos.', 'Este enlace no es válido.'],
  de: ['Abmelden', 'Sie erhalten an diese Adresse keine E-Mails von {shop} mehr.', 'Mich abmelden', 'Erledigt: Sie sind abgemeldet und erhalten keine E-Mails mehr von uns.', 'Dieser Link ist ungültig.'],
  it: ['Annulla iscrizione', 'Non riceverà più le e-mail di {shop} a questo indirizzo.', 'Annulla la mia iscrizione', 'Fatto: la sua iscrizione è annullata. Non riceverà più le nostre e-mail.', 'Questo link non è valido.'],
  ar: ['إلغاء الاشتراك', 'لن تتلقى بعد الآن رسائل {shop} على هذا العنوان.', 'ألغِ اشتراكي', 'تم: أُلغي اشتراككم ولن تتلقوا رسائلنا بعد الآن.', 'هذا الرابط غير صالح.'],
};
function unsubPage(lang: string, body: string, status = 200) {
  const l = C.langOf(lang) || 'fr', [title] = UNSUB[l];
  return new Response(`<!doctype html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · ${BRAND.name}</title>
<style>body{margin:0;background:#F6F1E7;color:#221E1A;font:17px/1.55 system-ui,'Segoe UI',sans-serif}main{max-width:34rem;margin:12vh auto;padding:28px 24px;background:#FFFDF8;border:1px solid #E3D9C6;border-radius:10px}h1{font-size:1.4rem;margin:0 0 12px}button{min-height:48px;padding:0 22px;border:0;border-radius:6px;background:#221E1A;color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer}button:focus-visible{outline:3px solid #3E5F86;outline-offset:2px}p{margin:0 0 16px}</style></head>
<body><main><h1>${BRAND.name}</h1>${body}</main></body></html>`, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
}
async function unsubscribe(req: Request, db: D1, url: URL) {
  const h = /^[0-9a-f]{64}$/.test(url.searchParams.get('h') || '') ? url.searchParams.get('h')! : '', l = C.langOf(url.searchParams.get('l')) || 'fr', T = UNSUB[l], shop = BRAND.name;
  await crmSchema(db);
  const valid = !!h && (url.searchParams.get('t') || '') === await token(db, h);
  if (req.method === 'GET') return valid
    ? unsubPage(l, `<p>${T[1].replace('{shop}', shop)}</p><form method="post"><button type="submit">${T[2]}</button></form>`)
    : unsubPage(l, `<p>${T[4]}</p>`, 400);
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const raw = (await req.text()).slice(0, 200), oneClick = /List-Unsubscribe=One-Click/i.test(raw);
  if (!valid) return oneClick ? new Response('invalid', { status: 400 }) : unsubPage(l, `<p>${T[4]}</p>`, 400);
  const t = now();
  await db.batch([
    st(db, 'INSERT OR IGNORE INTO crm_optouts (hash, at, via) VALUES (?, ?, ?)', h, t, oneClick ? 'one-click' : 'link'),
    st(db, "INSERT INTO crm_notes (lead_id, at, kind, text) SELECT id, ?, 'consent', ? FROM crm_leads WHERE email_hash = ? AND consent != 'opted_out'", t, `opted_out:${oneClick ? 'one-click' : 'link'}`, h),
    st(db, "UPDATE crm_leads SET consent = 'opted_out', updated = ? WHERE email_hash = ? AND consent != 'opted_out'", t, h),
  ]);
  return oneClick ? new Response('unsubscribed', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }) : unsubPage(l, `<p>${T[3]}</p>`);
}

/** POST /api/newsletter, POST /api/contact (the shop) and GET/POST /api/unsubscribe (links in e-mails). */
export async function crmPublic(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'storage unavailable' }, 503);
  if (url.pathname === '/api/unsubscribe') return unsubscribe(req, db, url);
  return form(req, env, db, url.pathname === '/api/newsletter' ? 'newsletter' : 'contact');
}

// ---------- the owner's leads ----------
const MAX_LEADS = 2000;
async function list(db: D1) {
  await sweepChats(db).catch(() => 0);
  // the list carries a short note only (the whole history opens with the lead), so it stays small and fast
  const leads = await rows<Row>(db, `SELECT l.id, l.name, l.company, l.email, l.phone, l.website, l.address, l.city, l.country, l.lang, l.kind, l.origin, l.source, l.stage, l.trade,
    COALESCE(NULLIF(substr(l.notes, 1, 240), ''), (SELECT substr(n.text, instr(n.text, char(10)) + 1, 240) FROM crm_notes n WHERE n.lead_id = l.id AND n.kind = 'message' ORDER BY n.id DESC LIMIT 1), '') notes,
    l.consent, l.follow_up, l.created, l.updated, l.osm, (o.hash IS NOT NULL) suppressed,
    (SELECT r.type || ' ' || r.due FROM crm_requests r WHERE r.lead_id = l.id AND r.done = '' AND r.due != '' ORDER BY r.due, r.id LIMIT 1) request FROM crm_leads l LEFT JOIN crm_optouts o ON o.hash = l.email_hash AND l.email_hash != '' ORDER BY COALESCE(NULLIF(l.updated, ''), l.created) DESC LIMIT ${MAX_LEADS}`);
  return { leads: leads.map(toLead), places: Object.keys(C.PLACES) };
}
async function detail(db: D1, id: string) {
  const [r] = await rows<Row>(db, "SELECT l.*, (o.hash IS NOT NULL) suppressed FROM crm_leads l LEFT JOIN crm_optouts o ON o.hash = l.email_hash AND l.email_hash != '' WHERE l.id = ?", id);
  if (!r) return null;
  const [history, link, requests] = await Promise.all([
    rows<{ at: string; kind: string; text: string }>(db, 'SELECT at, kind, text FROM crm_notes WHERE lead_id = ? ORDER BY id DESC LIMIT 200', id),
    rows<{ sid: string }>(db, 'SELECT sid FROM lead_links WHERE lead_id = ?', id),
    rows<{ id: number; at: string; type: string; lang: string; due: string; ref: string; done: string }>(db, 'SELECT id, at, type, lang, due, ref, done FROM crm_requests WHERE lead_id = ? ORDER BY id DESC LIMIT 50', id),
  ]);
  return { lead: toLead(r), history, sid: link[0]?.sid || null, requests };
}
const EDITABLE = ['name', 'company', 'email', 'phone', 'website', 'address', 'city', 'country', 'lang', 'kind', 'trade'] as const;
function fieldsOf(b: Record<string, unknown>) {
  const v: Partial<Record<typeof EDITABLE[number], string>> = {};
  if ('name' in b) v.name = C.clean(b.name, 120);
  if ('company' in b) v.company = C.clean(b.company, 120);
  if ('email' in b) v.email = C.email(b.email);
  if ('phone' in b) v.phone = C.phone(b.phone);
  if ('website' in b) v.website = C.website(b.website);
  if ('address' in b) v.address = C.clean(b.address, 160);
  if ('city' in b) v.city = C.clean(b.city, 80);
  if ('country' in b) v.country = C.countryCode(b.country);
  if ('lang' in b) v.lang = C.langOf(b.lang);
  if ('kind' in b) v.kind = b.kind === 'business' ? 'business' : 'person';
  if ('trade' in b) v.trade = C.FINDER_LIST.includes(b.trade as C.FinderKind) ? String(b.trade) : '';
  return v;
}
async function create(db: D1, b: Record<string, unknown>) {
  const v = fieldsOf(b), notes = C.cleanText(b.notes, 1600), source = C.clean(b.source, 300);
  // the first CRM's form and the AI chats' "Save as lead" send { name, source, city, website, notes, stage } (and an id to edit)
  const legacy = leadId(b.id), found = C.contactsIn(`${v.name || ''} ${notes}`);
  if (!v.email && b.email === undefined) v.email = found.emails[0] || '';
  if (!v.phone && b.phone === undefined) v.phone = found.phones[0] || '';
  if (!v.name && !v.company && !v.email && !v.phone) return json({ error: 'Enter a name, a phone number or an e-mail.' }, 400);
  if (b.email && !v.email) return json({ error: 'That e-mail address does not look right.' }, 400);
  if (b.phone && !v.phone) return json({ error: 'That phone number does not look right.' }, 400);
  const origin = C.originOf(b.origin, source), stage = C.stageOf(b.stage), follow = C.isoDate(b.followUp), how = C.clean(b.consentHow, 300);
  if (b.consent === 'opt_in' && how.length < 5) return json({ error: 'Say how and when they agreed to receive e-mails.' }, 400);
  if (legacy && (await rows(db, 'SELECT 1 FROM crm_leads WHERE id = ?', legacy)).length) return patch(db, legacy, { ...b, ...v, notesText: notes });
  const old = await findByContact(db, v.email || '', v.phone || '');
  if (old) {
    await db.batch([note(db, old.id, 'note', notes ? `${C.ORIGIN_LABEL[origin]}: ${notes}` : C.ORIGIN_LABEL[origin]), st(db, 'UPDATE crm_leads SET updated = ? WHERE id = ?', now(), old.id)]);
    return json({ id: old.id, existing: true });
  }
  const id = legacy || crypto.randomUUID(), t = now(), address = v.email || '';
  await db.batch([
    insertLead(db, { ...v, id, email: address, email_hash: await mailHash(address), name: v.name || '', origin, source: source || C.ORIGIN_LABEL[origin], stage, notes, follow_up: follow,
      consent: b.consent === 'opt_in' ? 'opt_in' : 'none', consent_at: b.consent === 'opt_in' ? t : '', consent_text: b.consent === 'opt_in' ? how : '', consent_source: b.consent === 'opt_in' ? 'team' : '', created: t, updated: t }),
    note(db, id, 'created', origin),
    ...(follow ? [note(db, id, 'follow', follow)] : []),
    ...(b.consent === 'opt_in' ? [note(db, id, 'consent', 'opt_in:team')] : []),
  ]);
  return json({ id });
}
async function patch(db: D1, id: string, b: Record<string, unknown>) {
  const [old] = await rows<Row>(db, 'SELECT * FROM crm_leads WHERE id = ?', id);
  if (!old) return json({ error: 'This lead no longer exists.' }, 404);
  const v = fieldsOf(b), set: string[] = [], val: unknown[] = [], list: D1Statement[] = [], t = now();
  if ('email' in b && b.email && !v.email) return json({ error: 'That e-mail address does not look right.' }, 400);
  if ('phone' in b && b.phone && !v.phone) return json({ error: 'That phone number does not look right.' }, 400);
  const changed = EDITABLE.filter(k => v[k] !== undefined && v[k] !== (old[k] || ''));
  if (changed.length) {
    for (const k of changed) { set.push(`${k} = ?`); val.push(v[k]); }
    if (changed.includes('email')) { set.push('email_hash = ?'); val.push(await mailHash(v.email || '')); }
    list.push(note(db, id, 'edit', changed.join(',')));
  }
  if ('notesText' in b && C.cleanText(b.notesText, 1600) !== old.notes) { set.push('notes = ?'); val.push(C.cleanText(b.notesText, 1600)); }
  if (b.stage !== undefined && C.stageOf(b.stage) !== C.stageOf(old.stage)) { set.push('stage = ?'); val.push(C.stageOf(b.stage)); list.push(note(db, id, 'stage', `${C.stageOf(old.stage)}>${C.stageOf(b.stage)}`)); }
  if (b.followUp !== undefined) {
    const f = C.isoDate(b.followUp);
    if (b.followUp && !f) return json({ error: 'Choose a valid follow-up date.' }, 400);
    if (f !== (old.follow_up || '')) { set.push('follow_up = ?'); val.push(f); list.push(note(db, id, 'follow', f)); }
  }
  const address = v.email ?? old.email, h = await mailHash(address);
  if (b.consent === 'opted_out' && old.consent !== 'opted_out') {
    set.push("consent = 'opted_out'"); list.push(note(db, id, 'consent', 'opted_out:team'));
    if (h) list.push(st(db, 'INSERT OR IGNORE INTO crm_optouts (hash, at, via) VALUES (?, ?, ?)', h, t, 'team'));
  }
  if (b.consent === 'opt_in') {
    const how = C.clean(b.consentHow, 300);
    if (how.length < 5) return json({ error: 'Say how and when they agreed to receive e-mails.' }, 400);
    set.push("consent = 'opt_in'", 'consent_at = ?', 'consent_text = ?', "consent_source = 'team'"); val.push(t, how); list.push(note(db, id, 'consent', 'opt_in:team'));
  }
  // they asked again, in their own words, to receive e-mails after unsubscribing: only the team can lift it
  if (b.lift === true && h) { list.push(st(db, 'DELETE FROM crm_optouts WHERE hash = ?', h)); list.push(note(db, id, 'consent', 'lifted:team')); }
  if (!set.length && !list.length) return json({ id, unchanged: true });
  set.push('updated = ?'); val.push(t);
  await db.batch([st(db, `UPDATE crm_leads SET ${set.join(', ')} WHERE id = ?`, ...val, id), ...list]);
  return json({ id });
}

// ---------- campaigns ----------
const defaultSender = (): C.Sender => ({ name: BRAND.name, email: BRAND.email, address: BRAND.address, legalName: BRAND.legalName });
export async function sender(db: D1): Promise<C.Sender> {
  const [r] = await rows<{ v: string }>(db, "SELECT v FROM crm_state WHERE k = 'sender'");
  try { return { ...defaultSender(), ...(r ? JSON.parse(r.v) : {}) }; } catch { return defaultSender(); }
}
const L10N = (v: unknown, n: number) => Object.fromEntries(C.LANG_CODES.map(l => [l, typeof v === 'object' && v ? C.cleanText((v as Record<string, unknown>)[l], n) : '']).filter(([, s]) => s));
async function campaigns(db: D1) {
  const [list, s, [opt], [subs], latest] = await Promise.all([
    rows<Row>(db, 'SELECT * FROM crm_campaigns ORDER BY updated DESC LIMIT 100'),
    sender(db),
    rows<{ n: number }>(db, 'SELECT COUNT(*) n FROM crm_optouts'),
    rows<{ n: number }>(db, "SELECT COUNT(*) n FROM crm_leads WHERE consent = 'opt_in' AND email != ''"),
    rows<{ email: string; lang: string; consent_at: string; consent_source: string; country: string }>(db, "SELECT email, lang, consent_at, consent_source, country FROM crm_leads WHERE consent = 'opt_in' AND email != '' ORDER BY consent_at DESC LIMIT 10"),
  ]);
  return { campaigns: list.map(c => ({ id: c.id, name: c.name, kind: c.kind, subject: JSON.parse(c.subject || '{}'), body: JSON.parse(c.body || '{}'), created: c.created, updated: c.updated })),
    sender: s, senderIncomplete: C.senderIncomplete(s), sending: { connected: false }, optouts: opt.n, subscribers: { count: subs.n, latest } };
}
async function audienceOf(db: D1, id: string, origin: string, links: boolean) {
  const [c] = await rows<Row>(db, 'SELECT * FROM crm_campaigns WHERE id = ?', id);
  if (!c) return null;
  const camp = { subject: JSON.parse(c.subject || '{}'), body: JSON.parse(c.body || '{}') }, kind = (C.CAMPAIGN_KINDS as readonly string[]).includes(c.kind) ? c.kind as C.CampaignKind : 'newsletter';
  const raw = await rows<Row>(db, "SELECT l.*, (o.hash IS NOT NULL) suppressed FROM crm_leads l LEFT JOIN crm_optouts o ON o.hash = l.email_hash AND l.email_hash != '' ORDER BY l.created LIMIT 5000");
  const all = raw.map(toLead), hashOf = new Map(raw.map(r => [r.id, r.email_hash || '']));
  const off = new Set(all.filter(l => l.suppressed).map(l => l.email));
  const s = await sender(db), { included, excluded } = C.audience(all, kind, a => off.has(a));
  // a personal unsubscribe link costs one signature each: an export holds 2,000 people at most (Zoho Campaigns Free: 500)
  const people = await Promise.all(included.slice(0, AUDIENCE_MAX).map(async ({ lead, basis }) => {
    const lang = C.campaignLang(camp, lead.lang), n = C.splitName(lead);
    return { id: lead.id, email: lead.email, first: n.first, last: n.last, company: n.company, phone: lead.phone, city: lead.city, country: lead.country, lang, basis,
      consentAt: basis === 'opt_in' ? lead.consentAt : '', consentSource: basis === 'opt_in' ? lead.consentSource : lead.origin, consentText: basis === 'opt_in' ? lead.consentText : '',
      reason: C.reasonText(lead, basis, s.name, lang), unsubscribe: links ? await unsubLink(db, origin, hashOf.get(lead.id) || await mailHash(lead.email), lang) : '' };
  }));
  const byLang: Record<string, number> = {};
  for (const p of people) byLang[p.lang] = (byLang[p.lang] || 0) + 1;
  return { kind, included: people, total: included.length, excluded, byLang, sender: s, senderIncomplete: C.senderIncomplete(s), sending: { connected: false } };
}
const AUDIENCE_MAX = 2000;
async function saveCampaign(db: D1, b: Record<string, unknown>) {
  const name = C.clean(b.name, 80), kind = (C.CAMPAIGN_KINDS as readonly string[]).includes(String(b.kind)) ? String(b.kind) : '';
  if (!name) return json({ error: 'Give the campaign a name.' }, 400);
  if (!kind) return json({ error: 'Choose who the campaign is for.' }, 400);
  const subject = L10N(b.subject, 150), body = L10N(b.body, 8000), t = now(), id = leadId(b.id) || crypto.randomUUID();
  await run(db, 'INSERT INTO crm_campaigns (id, name, kind, subject, body, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, subject = excluded.subject, body = excluded.body, updated = excluded.updated',
    id, name, kind, JSON.stringify(subject), JSON.stringify(body), t, t);
  return json({ id });
}
async function optouts(db: D1, b: Record<string, unknown>) {
  const list = [...new Set(String(b.text || '').split(/[\s,;]+/).map(C.email).filter(Boolean))].slice(0, 5000);
  if (!list.length) return json({ error: 'Paste at least one e-mail address.' }, 400);
  const hashes = JSON.stringify(await Promise.all(list.map(mailHash))), t = now();
  const before = (await rows<{ n: number }>(db, 'SELECT COUNT(*) n FROM crm_optouts'))[0].n;
  const [, , m] = await db.batch([
    st(db, "INSERT OR IGNORE INTO crm_optouts (hash, at, via) SELECT value, ?, 'import' FROM json_each(?)", t, hashes),
    st(db, "INSERT INTO crm_notes (lead_id, at, kind, text) SELECT id, ?, 'consent', 'opted_out:import' FROM crm_leads WHERE email_hash IN (SELECT value FROM json_each(?)) AND consent != 'opted_out'", t, hashes),
    st(db, "UPDATE crm_leads SET consent = 'opted_out', updated = ? WHERE email_hash IN (SELECT value FROM json_each(?)) AND consent != 'opted_out'", t, hashes),
  ]) as { meta?: { changes?: number } }[];
  const after = (await rows<{ n: number }>(db, 'SELECT COUNT(*) n FROM crm_optouts'))[0].n;
  return json({ read: list.length, added: after - before, leads: Number(m?.meta?.changes || 0) });
}

/** The owner's CRM API under /api/admin/crm/ (leads, campaigns, settings, unsubscribes); the finder is in finder.ts. */
export async function crmAdmin(req: Request, env: CrmEnv, url: URL, db: D1): Promise<Response | null> {
  const p = url.pathname.replace(/^\/api\/admin\/crm/, ''), m = req.method;
  if (p === '/leads' && m === 'GET') return json(await list(db));
  if (p === '/leads' && m === 'POST') { const b = await readJson(req); return b ? create(db, b) : json({ error: 'invalid' }, 400); }
  const one = /^\/leads\/([0-9a-f-]{36})(\/notes)?$/.exec(p);
  if (one) {
    const id = one[1];
    if (one[2] && m === 'POST') {
      const b = await readJson(req), text = C.cleanText(b?.text, 2000);
      if (!text) return json({ error: 'Write the note first.' }, 400);
      if (!(await rows(db, 'SELECT 1 FROM crm_leads WHERE id = ?', id)).length) return json({ error: 'This lead no longer exists.' }, 404);
      await db.batch([note(db, id, 'note', text), st(db, 'UPDATE crm_leads SET updated = ? WHERE id = ?', now(), id)]);
      return json({ ok: true });
    }
    if (one[2]) return json({ error: 'not found' }, 404);
    if (m === 'GET') { const d = await detail(db, id); return d ? json(d) : json({ error: 'This lead no longer exists.' }, 404); }
    if (m === 'PATCH') { const b = await readJson(req); return b ? patch(db, id, b) : json({ error: 'invalid' }, 400); }
    if (m === 'DELETE') {
      await db.batch([st(db, 'DELETE FROM crm_leads WHERE id = ?', id), st(db, 'DELETE FROM crm_notes WHERE lead_id = ?', id), st(db, 'DELETE FROM lead_links WHERE lead_id = ?', id), st(db, 'DELETE FROM crm_requests WHERE lead_id = ?', id),
        st(db, "UPDATE crm_candidates SET status = 'seen', lead_id = '' WHERE lead_id = ?", id)]);
      return json({ ok: true });
    }
  }
  // a request answered (or opened again): { done: true | false }
  const req1 = /^\/requests\/(\d{1,12})$/.exec(p);
  if (req1 && m === 'PATCH') {
    const b = await readJson(req);
    if (!b || typeof b.done !== 'boolean') return json({ error: 'invalid' }, 400);
    const [r] = await rows<{ lead_id: string; type: string; done: string }>(db, 'SELECT lead_id, type, done FROM crm_requests WHERE id = ?', Number(req1[1]));
    if (!r) return json({ error: 'This request no longer exists.' }, 404);
    if (!!r.done === b.done) return json({ id: Number(req1[1]), done: r.done });
    const t = now(), done = b.done ? t : '';
    await db.batch([st(db, 'UPDATE crm_requests SET done = ? WHERE id = ?', done, Number(req1[1])), note(db, r.lead_id, 'request', `${b.done ? 'done' : 'reopened'}:${r.type}`), st(db, 'UPDATE crm_leads SET updated = ? WHERE id = ?', t, r.lead_id)]);
    return json({ id: Number(req1[1]), done });
  }
  if (p === '/campaigns' && m === 'GET') return json(await campaigns(db));
  if (p === '/campaigns' && m === 'POST') { const b = await readJson(req, 64_000); return b ? saveCampaign(db, b) : json({ error: 'invalid' }, 400); }
  const camp = /^\/campaigns\/([0-9a-f-]{36})(\/audience)?$/.exec(p);
  if (camp && camp[2] && m === 'GET') { const a = await audienceOf(db, camp[1], url.origin, url.searchParams.get('links') === '1'); return a ? json(a) : json({ error: 'This campaign no longer exists.' }, 404); }
  if (camp && !camp[2] && m === 'DELETE') { await run(db, 'DELETE FROM crm_campaigns WHERE id = ?', camp[1]); return json({ ok: true }); }
  if (p === '/settings' && m === 'PUT') {
    const b = await readJson(req);
    if (!b) return json({ error: 'invalid' }, 400);
    const s = { name: C.clean(b.name, 80) || BRAND.name, email: C.email(b.email), address: C.clean(b.address, 200), legalName: C.clean(b.legalName, 120) };
    if (b.email && !s.email) return json({ error: 'That e-mail address does not look right.' }, 400);
    await run(db, "INSERT INTO crm_state (k, v) VALUES ('sender', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(s));
    return json({ sender: s, senderIncomplete: C.senderIncomplete(s) });
  }
  if (p === '/optouts' && m === 'POST') { const b = await readJson(req, 300_000); return b ? optouts(db, b) : json({ error: 'invalid' }, 400); }
  return null;
}
export const ownerOk = ownerAuthorized;
