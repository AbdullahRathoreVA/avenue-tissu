// Every page opens in the visitor's own language (owner's order, 5 Dec 2026, for every customer). A page in a language
// folder (/fr/…, /en/…, /es/…, /de/…, /it/…, /ar/…: wrangler.jsonc runs the Worker first there) is answered with a 302
// to the same page in the visitor's language, chosen in this order:
//   1. an explicit choice: ?lang=xx (the language menus carry it), saved as the cookie linore_lang as the menu saves it;
//      the 302 goes to the page without the parameter
//   2. the saved choice (cookie linore_lang)
//   3. the country (Cloudflare's IP location); the browser's languages only break a tie inside that country's list
//      (core/i18n.ts COUNTRY_LANGS)
//   4. the browser's languages (Accept-Language)
//   5. French, the owner's default
// The language in the address is no preference: Owner in France opening an /en/ link lands on its /fr/ page. The
// address of the page in the other language comes from the page's own hreflang alternates.
// Never redirected, served exactly as before: crawlers and link-preview fetchers (each language page stays indexable as
// it is, hreflang and canonical unchanged), methods other than GET and HEAD, requests that are not a page navigation
// (fetch(), iframes), files that are not pages, the 404 page, missing pages, and a page that has no alternate in the
// visitor's language (a ?lang=xx on those last two is still saved: a 302 to the same address without it). Never a 302
// to the address asked (locationFor). A page already in the visitor's language costs one asset request, as before.
import { negotiate, isLang } from '../core/i18n.ts';
import type { Lang } from '../core/types.ts';
import type { Env } from './chat.ts';

/** Crawlers and link-preview fetchers: Google's crawlers and fetchers (Googlebot, Google-InspectionTool, GoogleOther,
 * Storebot-Google, AdsBot-Google, Mediapartners-Google, FeedFetcher-Google, Google-Read-Aloud, Google Favicon …) and
 * PageSpeed's Chrome-Lighthouse; bingbot, DuckDuckBot, YandexBot, Baiduspider, Applebot; facebookexternalhit, Facebot,
 * Meta's meta-external…, Twitterbot, LinkedInBot, WhatsApp, TelegramBot, Slackbot, Discordbot, Pinterest; GPTBot,
 * ChatGPT-User, OAI-SearchBot, ClaudeBot, Claude-User, PerplexityBot, Perplexity-User, Bytespider, AhrefsBot,
 * SemrushBot; any user agent saying bot, crawl, spider or preview (« Cubot » is a phone brand); no user agent at all.
 * People's browsers, in-app ones included (Instagram, Facebook, TikTok, Telegram, LinkedIn, the Google app), are not:
 * « Google Pixel » in Telegram's in-app browser is a phone, so Google's names are matched as its crawlers write them. */
const CRAWLER = /(?<!cu)bot|crawl|spider|preview|slurp|googleother|googleproducer|googleweblight|google-[a-z]|[a-z]-google\b|google favicon|lighthouse|facebookexternalhit|facebot|facebookcatalog|meta-external|whatsapp|chatgpt-user|claude-user|perplexity-user|mistralai-user|anthropic-ai|embedly|iframely|vkshare|mastodon|cardyb/i;
export const isCrawler = (ua: string) => !ua.trim() || CRAWLER.test(ua);

/** The language of a shop page in a language folder, or null: another path, a file that is not a page, the 404 page. */
export function pageLang(pathname: string): Lang | null {
  const m = /^\/([a-z]{2})\/(.*)$/.exec(pathname);
  if (!m || !isLang(m[1])) return null;
  const rest = m[2], last = rest.slice(rest.lastIndexOf('/') + 1);
  if (/^404(?:\.html)?\/?$/.test(rest)) return null;
  if (last.includes('.') && !/\.html?$/i.test(last)) return null;
  return m[1];
}

/** The browser's languages, best first (q-values honoured; q=0 means « not this one »). */
export function browserLangs(header: string | null): string[] {
  return (header || '').split(',').map((part, i) => {
    const [tag, ...params] = part.split(';');
    const q = params.map(p => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p)?.[1]).find(Boolean);
    return { tag: tag.trim(), q: q === undefined ? 1 : Number(q), i };
  }).filter(x => x.tag && x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i).map(x => x.tag);
}

/** The visitor's language without an explicit choice: saved choice, country, browser, French (core/i18n.ts negotiate). */
export function visitorLang(req: Request): Lang {
  const saved = /(?:^|;\s*)linore_lang=([a-z]{2})\b/.exec(req.headers.get('cookie') || '')?.[1] || null;
  const country = (req as unknown as { cf?: { country?: string } }).cf?.country || null;
  return negotiate({ saved, country, browser: browserLangs(req.headers.get('accept-language')) });
}

/** The saved choice, as the language menu's script saves it (client/site.ts). */
export const langCookie = (l: Lang, url: URL) => `linore_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
/** A query key as url.searchParams reads it (+ is a space, %xx decoded); a broken escape stays as written, as there. */
function keyOf(pair: string): string {
  const k = pair.split('=', 1)[0].replace(/\+/g, ' ');
  try { return decodeURIComponent(k); } catch { return k; }
}
/** The query string without its lang parameters, however the key is written (url.searchParams reads ?l%61ng=de as a
 * choice: left in the address, the clean page sent the visitor to itself, endlessly), the others byte for byte. */
export function withoutLang(search: string): string {
  const kept = search.slice(1).split('&').filter(p => p && keyOf(p) !== 'lang');
  return kept.length ? `?${kept.join('&')}` : '';
}

const ATTR = { rel: /\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+))/i, hreflang: /\shreflang\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+))/i, href: /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=`]+))/i };
/** The page's hreflang alternates (<link rel="alternate" hreflang="de" href="…">) by language; x-default and other
 * languages left out. */
export function alternatesOf(html: string): Partial<Record<Lang, string>> {
  const out: Partial<Record<Lang, string>> = {};
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const val = (k: keyof typeof ATTR) => { const m = ATTR[k].exec(tag); return m ? (m[1] ?? m[2] ?? m[3]) : null; };
    const rel = val('rel'), lang = val('hreflang'), href = val('href');
    if (!rel || !lang || !href || !rel.toLowerCase().split(/\s+/).includes('alternate')) continue;
    const base = lang.toLowerCase().split('-')[0];
    if (isLang(base) && !out[base]) out[base] = href.replace(/&amp;/g, '&');
  }
  return out;
}

/** The page's head, read until </head> (a few kilobytes); the rest of the page is never read. */
async function headOf(res: Response, max = 262_144): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader(), dec = new TextDecoder();
  let s = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      s += dec.decode(value, { stream: true });
      const end = s.search(/<\/head>/i);
      if (end >= 0) return s.slice(0, end);
      if (s.length > max) break;
    }
    return s;
  } finally { reader.cancel().catch(() => {}); }
}

/** The address of this page in another language, from its own alternates; null when there is none. Only a page in that
 * language's own folder counts, so the page it leads to opens for the same visitor (no loop). */
async function alternateFor(env: Env, url: URL, want: Lang): Promise<string | null> {
  // a plain GET: the visitor's own headers (If-None-Match, a HEAD) would leave no page to read
  const res = await env.ASSETS.fetch(new Request(new URL(url.pathname, url.origin).href));
  if (res.status !== 200 || !/^text\/html/i.test(res.headers.get('content-type') || '')) { await res.body?.cancel().catch(() => {}); return null; }
  const href = alternatesOf(await headOf(res))[want];
  if (!href) return null;
  const to = new URL(href, url).pathname;
  return to.startsWith(`/${want}/`) ? to : null;
}

/** A page navigation (curl and old browsers send no Sec-Fetch headers); fetch() and iframes ask for the page itself. */
const isNavigation = (req: Request) => {
  const dest = req.headers.get('sec-fetch-dest'), mode = req.headers.get('sec-fetch-mode');
  return (!dest || dest === 'document') && (!mode || mode === 'navigate');
};

/** Where the 302 goes: the page in the visitor's language (`to`, else this page) with the query string, without its lang
 * parameters after an explicit choice. Null serves this page as it is: no page in that language and no choice to save,
 * or an address equal to the one asked, which would lead back here forever. */
export function locationFor(url: URL, to: string | null, explicit: Lang | null): string | null {
  // no page in that language: this one, as it is (an explicit choice is still saved, on the clean address)
  if (!to && !explicit) return null;
  const at = `${to || url.pathname}${explicit ? withoutLang(url.search) : url.search}`;
  return at === url.pathname + url.search ? null : at;
}

/** The 302 to the visitor's language, or null when the request is served as before. */
export async function languagePage(req: Request, env: Env, url: URL): Promise<Response | null> {
  const page = pageLang(url.pathname);
  if (!page || (req.method !== 'GET' && req.method !== 'HEAD')) return null;
  if (isCrawler(req.headers.get('user-agent') || '') || !isNavigation(req)) return null;
  const asked = url.searchParams.get('lang'), explicit = isLang(asked) ? asked : null;
  const want = explicit || visitorLang(req);
  if (want === page && !explicit) return null;
  const location = locationFor(url, want === page ? url.pathname : await alternateFor(env, url, want), explicit);
  if (!location) return null;
  const h = new Headers({ location, 'cache-control': 'private, no-store', vary: 'Cookie, Accept-Language' });
  if (explicit) h.append('set-cookie', langCookie(explicit, url));
  return new Response(null, { status: 302, headers: h });
}
