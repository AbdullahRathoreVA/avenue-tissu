// The lead finder on the server: real businesses that may buy clothing fabric (dressmakers, tailors and alteration
// shops, sewing workshops and classes, fashion and costume schools, theatres, small fashion brands, haberdasheries,
// quilting clubs) near a place the owner chooses, from OpenStreetMap. Overpass first; when every Overpass server is
// busy (they often are: research of 1 Dec 2026, and again on 2 Dec), a bounded Nominatim search: one word per chosen
// kind, at most 4 requests, one per second, inside a box around the place.
// Usage rules kept here: a generic, polite User-Agent with no personal data; every answer cached (searches 24 hours,
// places 30 days); one Overpass call per 10 seconds and 60 searches a day at most; Nominatim at most once per second and
// never from the daily job. Results wait for the owner's review. NOTHING HERE CONTACTS ANYONE.
// The daily finder (Cron Trigger in wrangler.jsonc) re-runs up to 3 saved searches a day and keeps only businesses
// that were not known before, as "waiting for your review".
import { json, type D1 } from './chat.ts';
import * as C from '../core/crm.ts';
import { capture, crmSchema, readJson, rows, run, sweepChats, now, type CrmEnv, type Row } from './crm.ts';

const UA = 'FabricShopLeadFinder/1.0 (small fabric shop; cached searches reviewed by a person)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const DAY = 864e5, MAX_SAVED = 10, DAY_SEARCHES = 60, DAILY_RUNS = 3, MAX_RESULTS = 150;
const RADII = [2, 5, 10, 20, 30];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const overpassUrls = (env: CrmEnv) => env.OSM_OVERPASS_URL ? env.OSM_OVERPASS_URL.split(',').map(s => s.trim()).filter(Boolean) : OVERPASS;
const nominatimUrl = (env: CrmEnv) => (env.OSM_NOMINATIM_URL || NOMINATIM).replace(/\/+$/, '');

async function getJson(url: string, init: RequestInit, ms: number) {
  const r = await fetch(url, { ...init, headers: { 'user-agent': UA, accept: 'application/json', 'accept-language': 'fr,en', ...(init.headers as Record<string, string> || {}) }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(new Error(`map service answered ${r.status}`), { status: r.status });
  return r.json() as Promise<unknown>;
}
/** One request per time slot for everybody (D1 row as the lock): false when the slot is taken. */
async function slot(db: D1, name: string, ms: number) {
  const t = Date.now();
  return (await rows(db, "INSERT OR IGNORE INTO crm_search_cache (id, at, payload) VALUES (?, ?, '') RETURNING id", `lock:${name}:${Math.floor(t / ms)}`, t)).length > 0;
}
async function waitSlot(db: D1, name: string, ms: number, tries: number) {
  for (let i = 0; i < tries; i++) { if (await slot(db, name, ms)) return true; await sleep(ms + 50); }
  return false;
}
async function cached<T>(db: D1, id: string, ttl: number): Promise<T | null> {
  const [r] = await rows<{ payload: string }>(db, "SELECT payload FROM crm_search_cache WHERE id = ? AND at > ? AND payload != ''", id, Date.now() - ttl);
  try { return r ? JSON.parse(r.payload) as T : null; } catch { return null; }
}
const keep = (db: D1, id: string, value: unknown) => run(db, 'INSERT INTO crm_search_cache (id, at, payload) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at, payload = excluded.payload', id, Date.now(), JSON.stringify(value));

// ---------- where: a quick pick, or a place found once on the map (cached 30 days) ----------
export interface Place { lat: number; lon: number; label: string; city: string; country: string }
async function placeOf(env: CrmEnv, db: D1, q: string): Promise<Place | { error: string; status: number }> {
  const pick = Object.keys(C.PLACES).find(k => k.localeCompare(q, 'fr', { sensitivity: 'base' }) === 0);
  if (pick) { const [lat, lon, country] = C.PLACES[pick]; return { lat, lon, label: pick, city: pick, country }; }
  const key = `geo:${q.toLowerCase()}`, hit = await cached<Place>(db, key, 30 * DAY);
  if (hit) return hit;
  if (!(await waitSlot(db, 'nominatim', 1100, 3))) return { error: 'The map is busy. Try again in a few seconds.', status: 429 };
  try {
    const list = await getJson(`${nominatimUrl(env)}/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(q)}`, {}, 12000) as { lat: string; lon: string; name?: string; display_name?: string; address?: Record<string, string> }[];
    const r = list[0];
    if (!r || !Number.isFinite(Number(r.lat)) || !Number.isFinite(Number(r.lon))) return { error: 'That place was not found on the map. Try a city name, for example Lyon.', status: 404 };
    const a = r.address || {}, city = C.clean(a.city || a.town || a.village || a.municipality || r.name || q, 80), country = C.countryCode(a.country_code);
    const place = { lat: Number(r.lat), lon: Number(r.lon), label: C.clean([city, a.postcode && !a.city ? a.postcode : '', a.country].filter(Boolean).join(', '), 120) || q, city, country };
    await keep(db, key, place);
    return place;
  } catch { return { error: 'The map could not be reached. Try again in a minute.', status: 502 }; }
}

// ---------- the search itself ----------
type Found = { results: C.Candidate[]; source: 'overpass' | 'nominatim'; at: string };
async function overpass(env: CrmEnv, kinds: C.FinderKind[], p: Place, radiusKm: number, daily: boolean) {
  const q = C.overpassQuery(kinds, p.lat, p.lon, radiusKm * 1000, daily ? 25 : 15);
  for (const url of overpassUrls(env)) {
    try {
      const j = await getJson(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: q }) }, daily ? 30000 : 18000) as { elements?: unknown[]; remark?: string };
      // a server that ran out of time answers 200 with a remark and no elements: try the next one
      if (!Array.isArray(j.elements) || (!j.elements.length && /timed out|out of memory|error/i.test(j.remark || ''))) continue;
      return j.elements.map(el => C.fromOsm(el as Parameters<typeof C.fromOsm>[0], kinds, { city: p.city, country: p.country }));
    } catch { /* busy or slow: next server */ }
  }
  return null;
}
async function nominatim(env: CrmEnv, db: D1, kinds: C.FinderKind[], p: Place, radiusKm: number) {
  const dLat = radiusKm / 111, dLon = radiusKm / (111 * Math.max(0.2, Math.cos(p.lat * Math.PI / 180)));
  const box = [p.lon - dLon, p.lat + dLat, p.lon + dLon, p.lat - dLat].map(n => n.toFixed(5)).join(',');
  const out: (C.Candidate | null)[] = [];
  let answered = false;
  for (const k of kinds.slice(0, 4)) {
    if (!(await waitSlot(db, 'nominatim', 1100, 3))) break;
    try {
      const list = await getJson(`${nominatimUrl(env)}/search?format=jsonv2&limit=40&extratags=1&addressdetails=1&bounded=1&viewbox=${box}&q=${encodeURIComponent(C.FINDER_WORDS[k])}`, {}, 12000) as C.NominatimRow[];
      answered = true;
      for (const r of Array.isArray(list) ? list : []) out.push(C.fromNominatim(r, kinds, k, { city: p.city, country: p.country }));
    } catch { /* next word */ }
  }
  return answered ? out : null;
}
/** Businesses of these kinds around a place: from the cache when searched in the last 24 hours. */
async function findAround(env: CrmEnv, db: D1, p: Place, radiusKm: number, kinds: C.FinderKind[], daily: boolean): Promise<Found | { error: string; status: number }> {
  const key = `find:${p.lat.toFixed(3)}:${p.lon.toFixed(3)}:${radiusKm}:${[...kinds].sort().join(',')}`;
  const hit = await cached<Found>(db, key, DAY);
  if (hit) return hit;
  if (!daily) {
    const day = now().slice(0, 10);
    const [c] = await rows<{ v: string }>(db, "INSERT INTO crm_state (k, v) VALUES (?, '1') ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1 RETURNING v", `finder:${day}`);
    if (Number(c?.v || 0) > DAY_SEARCHES) return { error: 'The lead finder has done 60 searches today. It works again tomorrow.', status: 429 };
  }
  if (!(await waitSlot(db, 'overpass', 10_000, daily ? 2 : 1))) return { error: 'Another search is running. Wait 10 seconds and try again.', status: 429 };
  let source: Found['source'] = 'overpass';
  let list = await overpass(env, kinds, p, radiusKm, daily);
  if (!list && !daily) { source = 'nominatim'; list = await nominatim(env, db, kinds, p, radiusKm); }
  if (!list) return { error: 'The free map services are busy right now. Try again in a few minutes.', status: 502 };
  const found: Found = { results: C.mergeCandidates(list).slice(0, MAX_RESULTS), source, at: now() };
  await keep(db, key, found);
  return found;
}

// ---------- the owner's API under /api/admin/crm/finder ----------
const radiusOf = (v: unknown) => { const n = Math.round(Number(v)); return RADII.includes(n) ? n : 10; };
const kindsOf = (v: unknown) => C.finderKinds(Array.isArray(v) ? v.join(',') : v);
const OSM_ID = /^(node|way|relation)\/\d{1,15}$/;
const toSearch = (r: Row) => ({ id: r.id, label: r.label, city: r.city, lat: Number(r.lat), lon: Number(r.lon), country: r.country, radius: Number(r.radius), kinds: C.finderKinds(r.kinds), active: Number(r.active) === 1, created: r.created, lastRun: r.last_run, lastNew: Number(r.last_new), lastError: r.last_error });

/** Each result with what the shop already knows about it: waiting, saved as a lead (with the lead), or not relevant. */
async function withStatus(db: D1, list: C.Candidate[]) {
  if (!list.length) return [];
  const ids = JSON.stringify(list.map(c => c.osm));
  const [cand, leads] = await Promise.all([
    rows<{ osm: string; status: string; lead_id: string }>(db, 'SELECT osm, status, lead_id FROM crm_candidates WHERE osm IN (SELECT value FROM json_each(?))', ids),
    rows<{ osm: string; id: string }>(db, "SELECT osm, id FROM crm_leads WHERE osm != '' AND osm IN (SELECT value FROM json_each(?))", ids),
  ]);
  const st = new Map(cand.map(c => [c.osm, c])), lead = new Map(leads.map(l => [l.osm, l.id]));
  return list.map(c => {
    const s = st.get(c.osm), leadId = lead.get(c.osm) || (s?.status === 'saved' ? s.lead_id : '');
    return { ...c, status: leadId ? 'saved' : s?.status === 'dismissed' ? 'dismissed' : s?.status === 'new' ? 'new' : 'seen', lead: leadId || '', map: C.osmUrl(c.osm), rule: C.prospectRule(c.country, c.email) };
  });
}
const remember = (db: D1, list: C.Candidate[], status: 'seen' | 'new', search = '') =>
  run(db, "INSERT OR IGNORE INTO crm_candidates (osm, data, status, search_id, found, lead_id) SELECT json_extract(value, '$.osm'), value, ?, ?, ?, '' FROM json_each(?)", status, search, now(), JSON.stringify(list)) as Promise<{ meta?: { changes?: number } }>;

async function overview(db: D1) {
  const [searches, waiting, counts, [used]] = await Promise.all([
    rows<Row>(db, 'SELECT * FROM crm_searches ORDER BY created'),
    rows<{ data: string }>(db, "SELECT data FROM crm_candidates WHERE status = 'new' ORDER BY found DESC LIMIT 200"),
    rows<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) n FROM crm_candidates GROUP BY status'),
    rows<{ v: string }>(db, 'SELECT v FROM crm_state WHERE k = ?', `finder:${now().slice(0, 10)}`),
  ]);
  const list = waiting.map(w => { try { return JSON.parse(w.data) as C.Candidate; } catch { return null; } }).filter((c): c is C.Candidate => !!c);
  return {
    kinds: C.FINDER_LIST.map(id => ({ id, label: C.FINDER_KINDS[id].label })), defaults: C.FINDER_DEFAULT, places: Object.keys(C.PLACES), radii: RADII,
    searches: searches.map(toSearch), waiting: await withStatus(db, list), counts: Object.fromEntries(counts.map(c => [c.status, Number(c.n)])),
    today: { used: Number(used?.v || 0), max: DAY_SEARCHES }, maxSaved: MAX_SAVED,
  };
}

async function search(env: CrmEnv, db: D1, b: Record<string, unknown>) {
  const kinds = kindsOf(b.kinds), radius = radiusOf(b.radius);
  if (!kinds.length) return json({ error: 'Choose at least one kind of business.' }, 400);
  let place: Place | { error: string; status: number };
  const lat = Number(b.lat), lon = Number(b.lon);
  if (b.lat !== undefined && b.lon !== undefined) {
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return json({ error: 'Choose a city or enter valid coordinates.' }, 400);
    place = { lat, lon, label: C.clean(b.label, 120) || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, city: C.clean(b.city, 80), country: C.countryCode(b.country) };
  } else {
    const q = C.clean(b.place, 120);
    if (q.length < 2) return json({ error: 'Type a city or an address.' }, 400);
    place = await placeOf(env, db, q);
  }
  if ('error' in place) return json({ error: place.error }, place.status);
  const found = await findAround(env, db, place, radius, kinds, false);
  if ('error' in found) return json({ error: found.error }, found.status);
  await remember(db, found.results, 'seen');
  let saved: ReturnType<typeof toSearch> | null = null, saveError = '';
  if (b.save === true) {
    const [n] = await rows<{ n: number }>(db, 'SELECT COUNT(*) n FROM crm_searches');
    if (Number(n.n) >= MAX_SAVED) saveError = 'You already have 10 daily searches. Delete one first.';
    else {
      const id = crypto.randomUUID(), kindsText = [...kinds].sort().join(',');
      const [dup] = await rows<Row>(db, 'SELECT * FROM crm_searches WHERE round(lat, 3) = round(?, 3) AND round(lon, 3) = round(?, 3) AND radius = ? AND kinds = ?', place.lat, place.lon, radius, kindsText);
      if (dup) saved = toSearch(dup);
      else {
        // the search just made counts as today's run: the daily job looks again tomorrow
        await run(db, 'INSERT INTO crm_searches (id, label, city, lat, lon, country, radius, kinds, active, created, last_run, last_new, last_error) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, ?)',
          id, place.label, place.city, place.lat, place.lon, place.country, radius, kindsText, now(), now(), '');
        saved = toSearch((await rows<Row>(db, 'SELECT * FROM crm_searches WHERE id = ?', id))[0]);
      }
    }
  }
  return json({ where: place, radius, kinds, source: found.source, at: found.at, results: await withStatus(db, found.results), saved, saveError });
}

async function candidate(db: D1, b: Record<string, unknown>) {
  const osm = String(b.osm || '');
  if (!OSM_ID.test(osm)) return json({ error: 'invalid' }, 400);
  const [c] = await rows<Row>(db, 'SELECT * FROM crm_candidates WHERE osm = ?', osm);
  if (!c) return json({ error: 'This business is no longer in the list. Search again.' }, 404);
  if (b.action === 'dismiss' || b.action === 'restore') {
    await run(db, 'UPDATE crm_candidates SET status = ? WHERE osm = ?', b.action === 'dismiss' ? 'dismissed' : 'seen', osm);
    return json({ ok: true });
  }
  if (b.action !== 'save') return json({ error: 'invalid' }, 400);
  if (c.lead_id && (await rows(db, 'SELECT 1 FROM crm_leads WHERE id = ?', c.lead_id)).length) return json({ lead: c.lead_id, existing: true });
  let d: C.Candidate;
  try { d = JSON.parse(c.data); } catch { return json({ error: 'This business is no longer in the list. Search again.' }, 404); }
  const kind = C.FINDER_KINDS[d.kind] ? d.kind : 'dressmakers';
  const r = await capture(db, {
    name: d.name, email: d.email, phone: d.phone, website: d.website, address: [d.address, d.postcode].filter(Boolean).join(', '), city: d.city, country: d.country,
    kind: 'business', origin: 'lead_finder', source: C.osmUrl(osm), osm, trade: kind,
  });
  await run(db, "UPDATE crm_candidates SET status = 'saved', lead_id = ? WHERE osm = ?", r.id, osm);
  return json({ lead: r.id, existing: r.existing });
}

export async function finder(req: Request, env: CrmEnv, url: URL, db: D1): Promise<Response> {
  const p = url.pathname.replace(/^\/api\/admin\/crm\/finder/, ''), m = req.method;
  if (p === '' && m === 'GET') return json(await overview(db));
  if (p === '/search' && m === 'POST') { const b = await readJson(req, 4000); return b ? search(env, db, b) : json({ error: 'invalid' }, 400); }
  if (p === '/candidates' && m === 'POST') { const b = await readJson(req, 2000); return b ? candidate(db, b) : json({ error: 'invalid' }, 400); }
  const one = /^\/searches\/([0-9a-f-]{36})$/.exec(p);
  if (one && m === 'PATCH') {
    const b = await readJson(req, 1000);
    if (!b || typeof b.active !== 'boolean') return json({ error: 'invalid' }, 400);
    await run(db, 'UPDATE crm_searches SET active = ? WHERE id = ?', b.active ? 1 : 0, one[1]);
    return json({ ok: true });
  }
  if (one && m === 'DELETE') { await run(db, 'DELETE FROM crm_searches WHERE id = ?', one[1]); return json({ ok: true }); }
  return json({ error: 'not found' }, 404);
}

// ---------- the daily finder (Cron Trigger) ----------
/** Re-run up to 3 saved searches not run in the last 20 hours; new businesses wait for the owner's review. Also turns
 * chats where a visitor left an e-mail or a phone number into leads. Never contacts anyone. */
export async function dailyFinder(env: CrmEnv) {
  const db = env.DB;
  if (!db) return { searches: 0, found: 0, chats: 0 };
  await crmSchema(db);
  const chats = await sweepChats(db).catch(() => 0);
  const due = await rows<Row>(db, 'SELECT * FROM crm_searches WHERE active = 1 AND last_run < ? ORDER BY last_run LIMIT ?', new Date(Date.now() - 20 * 36e5).toISOString(), DAILY_RUNS);
  let found = 0;
  for (const r of due) {
    const s = toSearch(r);
    let added = 0, error = '';
    const got = await findAround(env, db, { lat: s.lat, lon: s.lon, label: s.label, city: s.city, country: s.country }, radiusOf(s.radius), s.kinds.length ? s.kinds : C.FINDER_DEFAULT, true).catch(() => null);
    if (got && !('error' in got)) added = Number((await remember(db, got.results, 'new', s.id))?.meta?.changes || 0);
    else error = 'The map service did not answer. The finder tries again tomorrow.';
    await run(db, 'UPDATE crm_searches SET last_run = ?, last_new = ?, last_error = ? WHERE id = ?', now(), added, error, s.id);
    found += added;
  }
  // tidy: old cache and locks; businesses only seen in a manual search and never acted on, after 90 days
  await run(db, 'DELETE FROM crm_search_cache WHERE at < ?', Date.now() - 31 * DAY);
  await run(db, "DELETE FROM crm_candidates WHERE status = 'seen' AND found < ?", new Date(Date.now() - 90 * DAY).toISOString());
  return { searches: due.length, found, chats };
}
