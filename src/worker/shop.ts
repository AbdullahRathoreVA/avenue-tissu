// The owner's shop switches on the server (core/shop-settings.ts, shared contract). One D1 row (shop_settings, id 1),
// additive schema. The owner reads and saves them (GET/PUT /api/admin/shop-settings: owner session or the long owner
// key, same origin, strict validation, 32 KB cap, optimistic concurrency); the shop reads the tiny public view
// (GET /api/shop-state: no personal data, browsers keep it a minute) and applies it at once, without a redeploy.
import { json, once, type D1, type Env } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { familyNamesProblem } from './private-material.ts';
import { CLEARANCE_LOG_DDL, clearanceLogStatements, notePayment, paymentLive, recordPricesSure, salesProblems, startPlanned, vettedClearance, vettedShop, xmasStateOf } from './prices.ts';
import { checkoutMode } from '../config/legal.ts';
import { clearanceAsOffers } from '../core/clearance.ts';
import { markupOf, parisDay } from '../core/pricing.ts';
import { xmasAsOffer } from '../core/xmas.ts';
import type { Collection } from '../core/types.ts';
import { DEFAULT_SHOP_SETTINGS, SHOP_SETTINGS_DDL, SHOP_SETTINGS_MAX, forcedSeasonProblem, parseShopSettings, shopState, validateShopSettings, type ShopSettings } from '../core/shop-settings.ts';

// only a finished setup is shared between requests (see once() in chat.ts)
const schema = once(db => Promise.all([db.exec(SHOP_SETTINGS_DDL), db.exec('CREATE TABLE IF NOT EXISTS apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL)')]));
const all = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];

/** The stored settings (defaults before the owner first saves), when they were saved and the catalogue version: one query. */
/**
 * Writes the owner's settings if they still are at version `expected`, and, in the same D1 batch (one transaction), every
 * change of the Déstockage to its append-only record (shown on the owner's pricing panel): a record row exists only for a
 * write that held (finisher review of 10 Dec 2026). Returns whether the write held.
 */
export async function saveSettings(db: D1, before: ShopSettings, after: ShopSettings, now: string, expected: string | null | undefined): Promise<boolean> {
  await db.exec(CLEARANCE_LOG_DDL);
  const up = db.prepare('INSERT INTO shop_settings (id, json, updated) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated = excluded.updated WHERE shop_settings.updated = ?').bind(JSON.stringify(after), now, expected ?? null);
  await db.batch([up, ...clearanceLogStatements(db, before, after, now)]);
  // the write held when the row now carries this save's own time (a save made meanwhile carries another)
  return ((await db.prepare('SELECT updated FROM shop_settings WHERE id = 1').bind().all()).results[0] as { updated?: string } | undefined)?.updated === now;
}
export async function readShop(db: D1): Promise<{ settings: ShopSettings; updated: string; v: number }> {
  await schema(db);
  const [r] = await all<{ json: string | null; updated: string | null; v: number | null }>(db,
    "SELECT (SELECT json FROM shop_settings WHERE id = 1) AS json, (SELECT updated FROM shop_settings WHERE id = 1) AS updated, (SELECT value FROM apparel_seq WHERE name = 'published') AS v");
  return { settings: parseShopSettings(r?.json ?? null), updated: r?.updated || '', v: Number(r?.v) || 0 };
}

let cache: { at: number; day: string; s: ShopSettings } | null = null;
/** Drops this isolate's copy of the settings (after a save or a planned sale started). */
export const forgetShop = () => { cache = null; };
/** The stored settings, with the planned sale started first when today is its first lawful day (worker/prices.ts). */
async function readShopNow(db: D1, env: Pick<Env, 'PAYMENT_LIVE'>) {
  await notePayment(db, env).catch(e => console.error('payment state not recorded', String(e)));
  const r = await readShop(db);
  if (!r.settings.planned || r.settings.planned.started) return r;
  return await startPlanned(db, env).catch(() => false) ? readShop(db) : r;
}
/** The settings as the shop applies them: the planned sale started first when today is its day, and each running sale
 * checked again as on its own first day (worker/prices.ts vettedShop). The owner's admin reads readShopNow instead. */
async function readShopPublic(db: D1, env: Pick<Env, 'PAYMENT_LIVE'> & Partial<Pick<Env, 'ASSETS'>>) {
  const r = await readShopNow(db, env), key = `${r.updated}|${r.v}`;
  // and the Déstockage as the shop applies it today (core/clearance.ts, checked again from the server's records), both against
  // the prices this deploy charges (fixer round 3, worker/prices.ts bakedPrices)
  const [settings, dst] = await Promise.all([vettedShop(db, r.settings, key, undefined, env), vettedClearance(db, r.settings, key, undefined, env)]);
  return { ...r, settings, dst };
}
/** The settings for other routes (the advisor, the checkout, llms.txt), kept a minute in this isolate, but never across a
 * Paris midnight and never while a planned sale waits (it may start on the next read: legal check of 4 Dec 2026);
 * defaults when storage is unavailable. */
export async function shopSettings(env: Env): Promise<ShopSettings> {
  const day = parisDay();
  if (cache && cache.day === day && Date.now() - cache.at < 60_000 && !(cache.s.planned && !cache.s.planned.started)) return cache.s;
  if (!env.DB) return DEFAULT_SHOP_SETTINGS;
  try { const { settings } = await readShopPublic(env.DB, env); cache = { at: Date.now(), day, s: settings }; return settings; }
  catch { return cache && cache.day === day ? cache.s : DEFAULT_SHOP_SETTINGS; }
}

/** The Déstockage as an offer of the shop's pricing rule (core/clearance.ts), vetted by the server for today: it wins over
 * the sales and the Christmas price for the fabrics in it. Empty when nothing is in it, or when it cannot be checked. */
export async function clearanceOffers(env: Env, s?: ShopSettings): Promise<Collection[]> {
  const st = s || await shopSettings(env);
  if (!st.clearance?.length || !env.DB) return [];
  const { updated, v } = await readShop(env.DB).catch(() => ({ updated: '', v: 0 }));
  return clearanceAsOffers(await vettedClearance(env.DB, st, `${updated}|${v}`, undefined, env).catch(() => []));
}
/** The Christmas price as an offer of the shop's pricing rule, priced by the server (core/xmas.ts): with the fabrics under
 * cost left out. Empty when there is none. */
export async function xmasOffers(env: Env, s?: ShopSettings): Promise<Collection[]> {
  const st = s || await shopSettings(env);
  if (!st.xmasPrice || !env.DB) return [];
  // no fabric at the Christmas price (no cost checked): no Christmas price reaches the advisor or the orders at all
  const x = await xmasStateOf(env.DB, st, parisDay(), env).catch(() => ({ skip: [] as string[], live: false }));
  return x.live ? xmasAsOffer(st.xmasPrice, markupOf(st), x.skip) : [];
}

export async function shop(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB, method = req.method;
  if (url.pathname === '/api/shop-state') {
    if (method !== 'GET' && method !== 'HEAD') return json({ error: 'method not allowed' }, 405);
    if (!db) return json({ error: 'shop state unavailable' }, 503);
    const { settings, updated, v, dst } = await readShopPublic(db, env);
    const x = await xmasStateOf(db, settings, parisDay(), env).catch(() => ({ skip: [] as string[], live: false }));
    return new Response(method === 'HEAD' ? null : JSON.stringify({ ...shopState(settings, v, undefined, updated, parisDay(), x.skip, x.live, dst), ...(paymentLive(env) ? { pay: true } : {}), ...(checkoutMode(env) ? { checkout: checkoutMode(env) } : {}) }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60', 'x-robots-tag': 'noindex' },
    });
  }
  // /api/admin/shop-settings
  if (!db) return json({ error: 'storage unavailable' }, 503);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  if (method === 'GET') { const { settings, updated } = await readShopNow(db, env); return json({ settings, updated }); }
  if (method !== 'PUT') return json({ error: 'method not allowed' }, 405);
  if (Number(req.headers.get('content-length')) > SHOP_SETTINGS_MAX) return json({ error: 'settings too large' }, 413);
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > SHOP_SETTINGS_MAX) return json({ error: 'settings too large' }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: 'invalid JSON' }, 400); }
  const checked = validateShopSettings(body);
  if (!checked.ok) return json({ error: checked.error }, 400);
  // a public family name is never the Peach fabrics' private material (the shop's own check does not know the word)
  const named = checked.value.families && familyNamesProblem(checked.value.families);
  if (named) return json({ error: named }, 400);
  // « soldes » cannot be forced outside the legal periods (the season engine never shows them there by itself)
  const forced = forcedSeasonProblem(checked.value.season, parisDay(), checked.value.sales);
  if (forced) return json({ error: forced, problems: [forced] }, 400);
  await schema(db);
  // the owner's sales pass the pricing rule (core/pricing.ts): 30 days of real selling at the normal price, cost, dates
  const stored = await readShop(db);
  // a save made meanwhile (another device, or the planned sale the server started) wins: the admin reloads first
  if (checked.updated !== undefined && stored.updated && checked.updated !== stored.updated) return json({ error: 'the shop settings changed meanwhile: reload them and save again' }, 409);
  const problems = await salesProblems(db, env, checked.value, stored.settings);
  if (problems.length) return json({ error: problems.join(' '), problems }, 400);
  const now = new Date().toISOString();
  // when the admin says which version it edited, a save made meanwhile (another device) wins: the admin reloads first
  // the write holds only if nothing changed since the version checked: the admin's own, or (a save without one, by the owner
  // key) the one these rules were checked against, so a sale the server started meanwhile is never erased (legal check of 4 Dec 2026)
  if (!await saveSettings(db, stored.settings, checked.value, now, checked.updated ?? stored.updated)) return json({ error: 'the shop settings changed meanwhile: reload them and save again' }, 409);
  cache = null;
  await recordPricesSure(db, env, checked.value, 'settings save');
  return json({ settings: checked.value, updated: now });
}
