// « Whenever someone visits our site, we get a notification with the country, the place and the city » (Abdullah, 2 Jan
// 2027). The Worker serves every page of the shop (wrangler.jsonc run_worker_first), so a visit is seen here, with or
// without the visitor's measurement consent: a page opened from another site, an app, a typed address or a bookmark.
// Nothing about the visit is stored and nothing is written on the visitor's device: the alert goes out once, encrypted to
// the owner's devices (worker/team-push.ts), and the privacy page says so (views/legal-*.ts, « Alertes de visite »).
// Left out, so the phone rings for people only:
// - robots and link-preview fetchers (geo-lang.ts isCrawler), anything without a browser's Sec-Fetch headers, a headless
//   browser, a page fetched ahead by the browser (prefetch, prerender), and connections from hosting companies and VPNs;
// - a browser that asks not to be tracked (Global Privacy Control or Do Not Track): the privacy page offers it as the
//   way to object;
// - the team's own devices (the back office's GET /api/push leaves the cookie linore_team there, team-push.ts TEAM_COOKIE) and a shopper
//   coming back from Stripe's payment page;
// - the same visitor again within 30 minutes: address and browser compared in this Worker's memory only, never stored.
import { isCrawler, pageLang } from './geo-lang.ts';
import { deviceOf } from '../client/admin-chat-care.ts';
import type { Env } from './chat.ts';
import type { Sent, TeamEvent } from './team-push.ts';

type Cf = { country?: string; region?: string; city?: string; asOrganization?: string };
const cfOf = (req: Request): Cf => (req as Request & { cf?: Cf }).cf || {};
/** One device of the team (signed in to the back office there): its own visits and chats never ring. */
export const isTeamDevice = (req: Request) => /(?:^|;\s*)linore_team=1(?:;|$)/.test(req.headers.get('cookie') || '');
const AUTOMATED = /headless|phantomjs|python|curl|wget|java\/|okhttp|go-http|\bnode\b|axios|scrapy|puppeteer|playwright|selenium/i;
/** Networks of hosting companies and VPN servers, by the name Cloudflare gives (cf.asOrganization): robots, and a wrong town. */
const HOSTING = /amazon|\baws\b|google(?! fiber)|microsoft|azure|facebook|meta platforms|ovh|hetzner|digitalocean|linode|akamai connected|oracle|alibaba|aliyun|tencent|huawei cloud|contabo|scaleway|online s\.?a\.?s|vultr|constant company|choopa|leaseweb|ionos|hostinger|godaddy|namecheap|dreamhost|rackspace|datacamp|m247|censys|palo alto|shodan|quadranet|colocrossing|psychz/i;

/** A person opening the shop from outside it: the request of one visit's first page, else false. */
export function isLanding(req: Request, url: URL): boolean {
  if (req.method !== 'GET' || !pageLang(url.pathname)) return false;
  const h = (k: string) => req.headers.get(k) || '';
  if (h('sec-fetch-mode') !== 'navigate' || h('sec-fetch-dest') !== 'document') return false;
  // from another site or app ('cross-site'), a typed address or a bookmark ('none'); a page opened inside the shop is the same visit
  if (h('sec-fetch-site') !== 'none' && h('sec-fetch-site') !== 'cross-site') return false;
  if (/prefetch|prerender/i.test(`${h('sec-purpose')} ${h('purpose')} ${h('x-purpose')} ${h('x-moz')}`)) return false;
  if (h('sec-gpc') === '1' || h('dnt') === '1') return false;
  const ua = h('user-agent');
  if (isCrawler(ua) || AUTOMATED.test(ua) || isTeamDevice(req)) return false;
  // back from the card payment page (worker/stripe.ts success and cancel addresses)
  if (url.searchParams.has('paid') || url.searchParams.has('unpaid') || /(?:^|\.)stripe\.com$/i.test(hostOf(h('referer')))) return false;
  return !HOSTING.test(cfOf(req).asOrganization || '');
}

const hostOf = (u: string) => { try { return new URL(u).hostname; } catch { return ''; } };
const SITES: [RegExp, string][] = [
  [/(?:^|\.)instagram\.com$/, 'Instagram'], [/(?:^|\.)(?:facebook|fb)\.com$|(?:^|\.)fb\.me$/, 'Facebook'], [/(?:^|\.)google\.[a-z.]+$/, 'Google'], [/(?:^|\.)bing\.com$/, 'Bing'],
  [/(?:^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(?:^|\.)qwant\.com$/, 'Qwant'], [/(?:^|\.)ecosia\.org$/, 'Ecosia'], [/(?:^|\.)yahoo\.[a-z.]+$/, 'Yahoo'], [/(?:^|\.)pinterest\.[a-z.]+$/, 'Pinterest'],
  [/(?:^|\.)tiktok\.com$/, 'TikTok'], [/(?:^|\.)youtube\.com$|^youtu\.be$/, 'YouTube'], [/(?:^|\.)whatsapp\.com$|^wa\.me$/, 'WhatsApp'], [/^t\.co$|(?:^|\.)(?:x|twitter)\.com$/, 'X'],
  [/(?:^|\.)(?:chatgpt|openai)\.com$/, 'ChatGPT'], [/(?:^|\.)perplexity\.ai$/, 'Perplexity'], [/(?:^|\.)(?:claude|anthropic)\.(?:ai|com)$/, 'Claude'], [/(?:^|\.)linkedin\.com$/, 'LinkedIn'],
];
const SOURCES: Record<string, string> = { ig: 'Instagram', instagram: 'Instagram', fb: 'Facebook', facebook: 'Facebook', meta: 'Facebook', google: 'Google', bing: 'Bing', pinterest: 'Pinterest', tiktok: 'TikTok', youtube: 'YouTube', whatsapp: 'WhatsApp' };
/** Where the visit came from, in a word: the link's utm_source, an ad click, or the other site's name; '' when unknown. */
export function sourceOf(url: URL, referer: string): string {
  const utm = (url.searchParams.get('utm_source') || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 30);
  if (utm) return SOURCES[utm.toLowerCase()] || utm;
  if (url.searchParams.has('gclid')) return 'a Google ad';
  const host = hostOf(referer);
  if (host && host !== url.hostname) for (const [re, name] of SITES) if (re.test(host)) return name;
  if (url.searchParams.has('fbclid')) return 'Facebook or Instagram';
  return host && host !== url.hostname ? host.replace(/^(?:www|m|l)\./, '').slice(0, 40) : '';
}
/** « velours lisse » from /fr/tissu/velours-lisse/, or the home page: a short name from the address itself. */
export function pageName(pathname: string): string {
  let parts: string[] = [];
  try { parts = decodeURIComponent(pathname).split('/').filter(Boolean); } catch { return 'a page'; }
  if (parts.length <= 1) return 'the home page';
  const name = parts[parts.length - 1].replace(/\.html?$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);
  return name ? `« ${name} »` : 'a page';
}

/** At most this many visit alerts an hour; past it, one message says so and they start again when it calms down. */
export const VISITS_PER_HOUR = 20;
const plain = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** « New visit from Lyon, France » / « Auvergne-Rhône-Alpes · on a phone · opened « velours lisse » · from Instagram ». */
export function visitEvent(o: { id: string; city?: string; region?: string; country?: string; device?: string; page: string; source?: string }): TeamEvent {
  const city = plain(o.city, 60), region = plain(o.region, 60), where = [city, plain(o.country, 60)].filter(Boolean).join(', ');
  const body = [region && region !== city ? region : '', o.device ? `on a ${plain(o.device, 20)}` : '', `opened ${plain(o.page, 80)}`, o.source ? `from ${plain(o.source, 40)}` : ''].filter(Boolean).join(' · ');
  return { key: `visit:${o.id}`, kind: 'visit', staff: null,
    owner: { title: where ? `New visit from ${where}` : 'New visit to the shop', body: body.charAt(0).toUpperCase() + body.slice(1), url: '/admin/#/analytics', tag: `visit-${o.id.slice(0, 13)}` } };
}
export const visitsBusyEvent = (hour: string): TeamEvent => ({ key: `visit-busy:${hour}`, kind: 'visit', staff: null,
  owner: { title: 'Avenue Tissu', body: `${VISITS_PER_HOUR} visits in the last hour. Visit alerts pause so your phone stays usable, and start again when it calms down.`, url: '/admin/#/analytics', tag: 'visit-busy' } });

const seen = new Map<string, number>(), AGAIN = 30 * 60_000;
/** The first page of a visit: the same address and browser within 30 minutes (each page moves the limit) is the same visit. Older ones are forgotten. */
export function freshVisit(key: string, now = Date.now()): boolean {
  for (const [k, t] of seen) { if (now - t <= AGAIN && seen.size <= 5000) break; seen.delete(k); } // oldest first
  const last = seen.get(key);
  seen.delete(key); // back in as the newest
  seen.set(key, now);
  return last === undefined || now - last > AGAIN;
}

/** After the page is on its way: one alert for this visit (worker/index.ts calls it only for isLanding). */
export async function visitAlert(req: Request, env: Env, url: URL, opt: { fetcher?: typeof fetch; pause?: number } = {}): Promise<Sent | null> {
  if (!freshVisit(`${req.headers.get('cf-connecting-ip') || ''}|${req.headers.get('user-agent') || ''}`)) return null;
  const cf = cfOf(req), P = await import('./team-push.ts');
  const event = visitEvent({ id: crypto.randomUUID(), city: cf.city, region: cf.region, country: P.countryName(cf.country || ''), device: deviceOf(req.headers.get('user-agent') || ''), page: pageName(url.pathname), source: sourceOf(url, req.headers.get('referer') || '') });
  return P.notifyCapped(env, event, 'visit:', VISITS_PER_HOUR, url.origin, opt, visitsBusyEvent(new Date().toISOString().slice(0, 13)));
}
