// Avenue Tissu on Cloudflare: Cloudflare's asset layer serves the static shop; this script runs only for
// "/" (first language from the visitor's country), the six language folders "/fr/*" … "/ar/*" (each page opens in the
// visitor's language, geo-lang.ts), "/api/*" (AI advisor, status, owner's chat log, workshop screen)
// and "/display" + "/display/*" (the TV page behind a TV link, served with private headers), plus once a day for
// the daily lead finder (scheduled), and every 30 minutes for the shipping e-mails (worker/ship-notice.ts).
import { LANGS, isLang } from '../core/i18n.ts';
import { languagePage, visitorLang, langCookie, withoutLang } from './geo-lang.ts';
import { chat, chatSchema, json, providers, budgetLeft, LINA_DAILY_UNITS, type Env, type Ctx } from './chat.ts';
import { ownerAuthorized, ownerSession } from './owner.ts';
import { workshop } from './workshop.ts';
import { useSellerIdentity } from './seller-identity.ts';
import { designs } from './designs.ts';
import { shop, shopSettings } from './shop.ts';
import { oldAddress } from './old-addresses.ts';
import { pricing, recordPrices } from './prices.ts';
import { visits } from './visits.ts';
import { help } from './help.ts';
import { reviews } from './reviews.ts';
import { processInvites } from './review-invites.ts';
import { processShipNotices, SHIP_CRON } from './ship-notice.ts';
import { archiveAdmin, archivePurge } from './order-archive.ts';
import { displayPage } from './display.ts';
import { isLanding, visitAlert } from './visit-alert.ts';
import { CONSOLE_FILES } from '../config/consoles.ts';
// CRM (WS4): the shop's forms, unsubscribe links, leads, lead finder and e-mail campaigns; the daily lead finder
import { crm, isCrmPath, dailyFinder } from './crm-api.ts';

function root(req: Request, url: URL) {
  // the same choice as every language page (geo-lang.ts): ?lang=xx (then saved), saved choice, country, browser, French
  const asked = url.searchParams.get('lang'), explicit = isLang(asked) ? asked : null;
  const country = (req as unknown as { cf?: { country?: string } }).cf?.country || null;
  const lang = explicit || visitorLang(req);
  const h = new Headers({ location: `/${lang}/${explicit ? withoutLang(url.search) : url.search}`, 'cache-control': 'private, no-store', vary: 'Cookie, Accept-Language' });
  if (explicit) h.append('set-cookie', langCookie(explicit, url));
  if (country) h.append('set-cookie', `linore_country=${country}; Path=/; Max-Age=86400; SameSite=Lax; Secure`);
  return new Response(null, { status: 302, headers: h });
}

/** A file the deploy does not hold (a /js/<version>/ module asked a moment before or after a deploy) is answered 404 with
 * no-store: the _headers rule for /js/* gave its 404 « immutable » for a year, and a browser kept a broken page until the
 * next deploy (seen live on 4 Dec 2026, store.js and shop-state.js). Found files keep their headers. */
export function noStoreMiss(res: Response): Response {
  if (res.status !== 404) return res;
  const h = new Headers(res.headers);
  h.set('cache-control', 'no-store');
  return new Response(res.body, { status: 404, statusText: res.statusText, headers: h });
}

/** The Worker runs for a path the asset layer does not hold (wrangler.jsonc not_found_handling "none"): the page in the
 * asset layer when there is one (a later deploy, a race), else the language's « page not found » with status 404 and
 * no-store. Before, the asset layer's 404 page took the _headers rule of /js/* and was kept « immutable » for a year. */
async function missing(req: Request, env: Env): Promise<Response> {
  const res = await env.ASSETS.fetch(req);
  if (res.status !== 404) return res;
  const url = new URL(req.url), seg = url.pathname.split('/')[1] || '';
  // the Part A family addresses that named the private material (old-addresses.ts): a permanent redirect to the Peach page
  const old = await oldAddress(url, env.ASSETS, async () => (await shopSettings(env)).families).catch(() => null);
  if (old) return old;
  const page = await env.ASSETS.fetch(new Request(new URL(seg in LANGS ? `/${seg}/404` : '/404', url.origin))).catch(() => null);
  return noStoreMiss(page && page.ok ? new Response(page.body, { status: 404, headers: page.headers }) : res);
}

/** Worker secrets pasted from the clipboard (`Get-Clipboard | npx.cmd --yes wrangler@4 secret put NAME`) end with a line
 * break: every string secret and variable is trimmed before any code reads it (the Stripe, payment, mail and push
 * readers trim as well, so an env that cannot be written changes nothing). */
function trimEnv(env: Env) {
  const e = env as unknown as Record<string, unknown>;
  for (const k of Object.keys(e)) {
    const v = e[k];
    if (typeof v === 'string' && v !== v.trim()) try { e[k] = v.trim(); } catch { /* read-only: the readers trim */ }
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    trimEnv(env);
    useSellerIdentity(env); // the papers' legal seller (invoice and bill only), from the secret
    const url = new URL(req.url);
    if (url.pathname === '/' && !url.searchParams.has('stay')) return root(req, url);
    // the facts for AI assistants carry today's prices: a sale the server started after the build shows there on its days
    if (url.pathname === '/llms.txt') return (await import('./llms.ts')).llms(req, env);
    // the Meta catalogue's data feed (Commerce Manager fetches it): every colour at today's price and availability
    if (url.pathname === '/meta-catalogue.csv') return (await import('./meta-catalogue.ts')).metaCatalogue(req, env);
    // Search Console, Bing and IndexNow ownership files (config/consoles.ts), from the Worker: no asset-layer redirect
    const own = CONSOLE_FILES.get(url.pathname.slice(1));
    if (own) return new Response(own.body, { headers: { 'content-type': own.type, 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' } });
    // the workshop TV: /display (6-digit pairing) and /display/<TV link>
    if (url.pathname === '/display' || url.pathname.startsWith('/display/')) return displayPage(req, env, url);
    if (url.pathname === '/api/chat') return env.REAL_CATALOGUE === '1' ? json({ error: 'advice opens with the catalogue' }, 503) : chat(req, env, ctx);
    // public: only whether the shop answers; the details (each AI provider's last error, the AI budget, the owner key) need the owner
    if (url.pathname === '/api/health') {
      if (!await ownerAuthorized(req, env).catch(() => false)) return json({ ok: true, ai: providers(env).map(p => ({ id: p.id, resting: p.resting })) });
      const left = await budgetLeft(env); return json({ ok: true, ai: providers(env), aiBudget: { cap: LINA_DAILY_UNITS, left }, chatLog: !!env.DB, workshop: !!env.DB, ownerKey: !!env.ADMIN_TOKEN });
    }
    // AI chats for the team (owner's point 11): conversations in full, who needs a person, replies into the visitor's chat
    if (url.pathname === '/api/chat/live' || url.pathname.startsWith('/api/admin/chats/')) return (await import('./chat-live.ts')).chatLive(req, env, ctx, url);
    if (/^\/api\/(?:admin\/)?design(?:s|-photos)(?:\/|$)/.test(url.pathname)) {
      try { return await designs(req, env, ctx, url); }
      catch (err) { console.error('Catalogue request failed', (err as Error).name); return json({ error: 'catalogue request failed' }, 500); }
    }
    // consented visits (cities, live panel, interested visitors, journeys), the admin Help AI, client reviews
    if (url.pathname === '/api/analytics/visit' || /^\/api\/admin\/(?:cities|live|visitors|journey|funnel|product-views)(?:\/|$)/.test(url.pathname)) {
      try { return await visits(req, env, url, ctx); }
      catch { return json({ error: 'visitor data unavailable' }, 500); }
    }
    if (url.pathname === '/api/admin/help') {
      try { return await help(req, env); }
      catch { return json({ error: 'help unavailable' }, 500); }
    }
    if (/^\/api\/(?:admin\/)?reviews(?:\/|$)/.test(url.pathname)) {
      try { return await reviews(req, env, url, ctx); }
      catch { return json({ error: 'reviews unavailable' }, 500); }
    }
    // CRM (WS4): POST /api/newsletter and /api/contact, GET/POST /api/unsubscribe, the owner's /api/admin/crm/*
    if (isCrmPath(url.pathname)) {
      try { return await crm(req, env, url); }
      catch (err) { console.error('CRM request failed', (err as Error).name); return json({ error: 'CRM request failed' }, 500); }
    }
    if (url.pathname === '/api/track') return (await import('./track.ts')).track(req, env).catch((err: Error) => { console.error('order tracking failed', err?.name); return json({ error: 'unavailable' }, 503); }); // « Suivre ma commande » (Mon compte)
    if (url.pathname === '/api/admin/session') return ownerSession(req, env);
    // the team's order notifications on their phones (owner code or staff PIN): switch on, devices, test (worker/team-push.ts)
    if (url.pathname === '/api/push' || url.pathname.startsWith('/api/push/')) return (await import('./team-push.ts')).teamPush(req, env, url);
    // the owner's test e-mail: one message from support@ to support@ and the mail server's answer (mail-test.ts)
    if (url.pathname === '/api/admin/mail/test') return (await import('./mail-test.ts')).mailTest(req, env);
    // Digital → Meta Ads: the Pixel and the Conversions API's state and last sends (owner only; worker/meta-capi.ts)
    if (url.pathname === '/api/admin/meta') return (await import('./meta-capi.ts')).metaAdmin(req, env, env.DB);
    if (url.pathname === '/api/admin/chats' && req.method === 'GET') {
      if (!env.DB || !(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
      const limit = Math.max(1, Math.min(Math.floor(Number(url.searchParams.get('limit'))) || 300, 1000));
      try { await chatSchema(env.DB); return json({ chats: (await env.DB.prepare('SELECT * FROM chats ORDER BY id DESC LIMIT ?').bind(limit).all()).results }); }
      catch { return json({ error: 'chat log unavailable' }, 503); }
    }
    // card payment (Stripe Checkout): the session, the shopper's return, Stripe's signed notices, the owner's list
    if (url.pathname === '/api/checkout' || url.pathname === '/api/checkout/status' || url.pathname === '/api/checkout/request' || url.pathname === '/api/stripe/webhook' || url.pathname === '/api/admin/payments' || url.pathname.startsWith('/api/admin/payments/')) return (await import('./stripe.ts')).payments(req, env, ctx, url);
    if (url.pathname === '/api/orders' || url.pathname.startsWith('/api/screen/') || url.pathname.startsWith('/api/staff/') || url.pathname.startsWith('/api/admin/screens') || url.pathname.startsWith('/api/admin/staff')) return workshop(req, env, ctx, url);
    // delivery and printing: delivery prices, the print station and print agent, the hand-over scan, the team's alerts
    if (/^\/api\/(?:delivery|print|station|handover)\/|^\/api\/admin\/(?:delivery|shipments|print)(?:\/|$)/.test(url.pathname)) return (await import('./delivery.ts')).delivery(req, env, ctx, url);
    // demonstration records (owner's point 7): the owner's backup, then the removal of exactly what it holds
    if (url.pathname === '/api/demo-data/status' || /^\/api\/admin\/demo-data(?:\/|$)/.test(url.pathname)) return (await import('./demo-data.ts')).demoData(req, env, url);
    // accounts (Omega A5, A6): numbered invoices, the owner's account, the sales and VAT ledger; the owner only
    if (/^\/api\/admin\/(?:accounts|invoices)(?:\/|$)/.test(url.pathname)) return (await import('./accounts.ts')).accounts(req, env, url);
    // the order archive (L213-1): every real order of 120 € or more, kept 10 years after its delivery; the owner only finds
    // one by number or e-mail and opens its copy (worker/order-archive.ts)
    if (/^\/api\/admin\/archive(?:\/|$)/.test(url.pathname)) return archiveAdmin(req, env, url).catch((err: Error) => { console.error('order archive failed', err?.name); return json({ error: 'archive unavailable' }, 503); });
    // the e-mails the shop sent or holds about each order (« E-mails envoyés »), one e-mail and its attachments, Send/Resend;
    // the owner only (worker/order-mail.ts)
    if (/^\/api\/admin\/mails(?:\/|$)/.test(url.pathname)) return (await import('./order-mail.ts')).mailsAdmin(req, env, url).catch((err: Error) => { console.error('order e-mails failed', err?.name); return json({ error: 'e-mails unavailable' }, 503); });
    // ---------- the owner's shop switches (WS1b: samples on/off, model panel, stars, season; core/shop-settings.ts) ----------
    if (url.pathname === '/api/admin/pricing') {
      try { return await pricing(req, env); } catch (err) { console.error('pricing failed', (err as Error)?.name); return new Response(JSON.stringify({ error: 'pricing unavailable' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }); }
    }
    if (url.pathname === '/api/shop-state' || url.pathname === '/api/admin/shop-settings') {
      try { return await shop(req, env, url); }
      catch (err) { console.error('Shop settings request failed', (err as Error).name); return json({ error: 'shop settings unavailable' }, 503); }
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
    // a page in a language folder opens in the visitor's language (geo-lang.ts); anything else, or a failure there, as before
    const moved = await languagePage(req, env, url).catch((err: Error) => { console.error('language redirect failed', err?.name); return null; });
    if (moved) return moved;
    // a product page whose fabric the owner changed after the bake (« Épuisé », withdrawn) is patched on the way out
    const page = await missing(req, env);
    // someone opens the shop: the owner's devices hear from which town and country (worker/visit-alert.ts), after the answer
    if ((page.status === 200 || page.status === 304) && env.DB && isLanding(req, url)) ctx.waitUntil(visitAlert(req, env, url).catch(() => undefined));
    return (await import('./live-page.ts')).livePage(req, env, url, page);
  },
  // Two Cron Triggers (wrangler.jsonc). Every 30 minutes (SHIP_CRON): the shipping e-mails (worker/ship-notice.ts): one
  // per real order handed to the carrier, once Undo is over; and the order e-mails (worker/order-mail.ts): the waiting
  // confirmations, invoices and request acknowledgements, one a run; nothing without ZOHO_SMTP_PASSWORD, never
  // for a demo order; the log holds counts only. Once a day (any other trigger): the jobs below, as before.
  // CRM (WS4): the daily lead finder. It prepares candidates for the owner's review and turns chats where a visitor
  // left a contact into leads; it never contacts anyone.
  async scheduled(event: { cron?: string } | undefined, env: Env, ctx: Ctx): Promise<void> {
    trimEnv(env);
    useSellerIdentity(env);
    if (event?.cron === SHIP_CRON) {
      if (env.DB) ctx.waitUntil(processShipNotices(env, new Date(), { limit: 40 }).then(r => console.log('ship notices', JSON.stringify(r)), (err: Error) => console.error('ship notices failed', err?.name)));
      if (env.DB) ctx.waitUntil(import('./order-mail.ts').then(M => M.processOrderMails(env, new Date())).then(r => console.log('order mails', JSON.stringify(r)), (err: Error) => console.error('order mails failed', err?.name)));
      // review invites every half hour too (worker/review-invites.ts): an invite goes out within half an hour of its due
      // time, and a parcel nobody marked delivered gets its invite on the day it is due
      if (env.DB) ctx.waitUntil(processInvites(env, new Date(), { limit: 40 }).then(r => console.log('review invites', JSON.stringify(r)), (err: Error) => console.error('review invites failed', err?.name)));
      return;
    }
    // the price history of the real fabrics (core/pricing.ts), one row per product and Paris day
    if (env.DB) ctx.waitUntil(recordPrices(env.DB, env).then(n => console.log('price history', n), (err: Error) => console.error('price history failed', err?.name)));
    ctx.waitUntil(dailyFinder(env).then(r => console.log('daily lead finder', JSON.stringify(r)), (err: Error) => console.error('daily lead finder failed', err?.name)));
    // review invites (worker/review-invites.ts): the waiting ones once the mail secret is set, the one reminder a week
    // later, expired links closed; nothing goes out without ZOHO_SMTP_PASSWORD, and never for a demo order
    if (env.DB) ctx.waitUntil(processInvites(env, new Date(), { limit: 40 }).then(r => console.log('review invites', JSON.stringify(r)), (err: Error) => console.error('review invites failed', err?.name)));
    // the order archive (worker/order-archive.ts): a record goes once its 10 years after delivery are over, never before
    if (env.DB) ctx.waitUntil(archivePurge(env.DB).then(n => console.log('order archive purge', n), (err: Error) => console.error('order archive purge failed', err?.name)));
    // payments that can no longer be paid are closed and their address erased (worker/stripe.ts sweep: an order request
    // after REQUEST_DAYS, a bank payment after 15 days, a session after two hours), also on a day nobody orders: no order
    // is concluded later than that, so the terms it was opened with are still kept (worker/order-archive.ts TERMS_GRACE_DAYS)
    if (env.DB) { const db = env.DB; ctx.waitUntil(import('./stripe.ts').then(S => S.sweep(env, db)).catch((err: Error) => console.error('payment sweep failed', err?.name))); }
  },
};
