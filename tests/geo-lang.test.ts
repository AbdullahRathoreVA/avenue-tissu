// The owner's order of 5 Dec 2026 (Abdullah, for every customer): the shop opens in each visitor's language, from their
// country (Cloudflare's IP location), else from their phone's languages, French by default; even a link that names
// another language changes by itself (Owner in France opens an /en/ link: he lands on its /fr/ page). After that the
// language menu takes anyone to any language, and that choice is kept.
//   G1  negotiate: French is the last fallback (an unknown country whose browser speaks none of the six); English stays
//       where the country table or the browser says English; only the six languages count
//   G2  the redirect (src/worker/geo-lang.ts, through the Worker): country, browser, saved choice, ?lang=, the page's own
//       hreflang alternates, the query string kept, private no-store with Vary, HEAD like GET, no loop; the root « / »
//   G3  never redirected, served exactly as before: crawlers and link-preview fetchers, other methods, requests that are
//       not a page navigation, non-HTML files, /api/, the admin and staff pages, the 404 page and missing pages, a page
//       with no alternate in that language
//   G4  wrangler.jsonc runs the Worker first for the six language folders (from LANGS)
//   G5  every language link (menu, phone drawer, footer, root page, suggestion bar) carries ?lang=xx and data-setlang
//   G6  every built page sends each language's visitors to a page that exists in their language, which then opens
//   G7  the project's live checks send the saved choice of the language they open
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { negotiate, browserLang, LANG_LIST } from '../src/core/i18n.ts';
import { isCrawler, alternatesOf, locationFor } from '../src/worker/geo-lang.ts';

const OUT = '.real-test/geolang';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };

// the asset layer over the build, with a page that exists only in French and a file that is not a page
const EXTRA = new Map<string, { body: string; type: string }>([
  ['/fr/seule/', { body: '<!doctype html><html lang="fr"><head><title>Seule</title><link rel="alternate" hreflang="fr" href="https://avenuetissu.com/fr/seule/"></head><body>seule</body></html>', type: 'text/html' }],
  ['/fr/flux.xml', { body: '<?xml version="1.0"?><rss version="2.0"></rss>', type: 'application/rss+xml' }],
]);
const files = new Map<string, string | null>();
const fileAt = (p: string) => { if (!files.has(p)) { const f = join(OUT, p); files.set(p, existsSync(f) && statSync(f).isFile() ? readFileSync(f, 'utf8') : null); } return files.get(p)!; };
const asked: string[] = [];
const ASSETS = { fetch: async (r: Request | string | URL) => {
  const req = r instanceof Request ? r : new Request(String(r));
  const u = new URL(req.url), head = req.method === 'HEAD';
  asked.push(`${req.method} ${u.pathname}`);
  const send = (body: string, status: number, type: string) => {
    const etag = `"${body.length}"`;
    if (status === 200 && req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag } });
    return new Response(head ? null : body, { status, headers: { 'content-type': type, 'cache-control': status === 200 ? 'public, max-age=0, must-revalidate' : 'no-store', 'x-frame-options': 'DENY', etag } });
  };
  if (req.method !== 'GET' && !head) return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const x = EXTRA.get(u.pathname);
  if (x) return send(x.body, 200, x.type);
  const p = u.pathname.endsWith('/') ? `${u.pathname}index.html` : u.pathname;
  const hit = fileAt(p) ?? fileAt(`${p}.html`);
  return hit === null ? send('', 404, 'text/plain') : send(hit, 200, p.endsWith('.xml') ? 'application/xml' : 'text/html');
} };
const env = { ASSETS }, ctx = { waitUntil() {} };

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
type Visit = { country?: string; cookie?: string; lang?: string; ua?: string; method?: string; dest?: string; http?: boolean; inm?: string };
const request = (path: string, o: Visit = {}) => {
  const req = new Request(`${o.http ? 'http://localhost:8787' : 'https://avenuetissu.com'}${path}`, { method: o.method || 'GET', headers: {
    'user-agent': o.ua ?? CHROME, ...(o.lang ? { 'accept-language': o.lang } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.inm ? { 'if-none-match': o.inm } : {}),
    ...(o.dest ? { 'sec-fetch-dest': o.dest, 'sec-fetch-mode': o.dest === 'document' ? 'navigate' : o.dest === 'iframe' ? 'navigate' : 'cors' } : {}) } });
  if (o.country) Object.defineProperty(req, 'cf', { value: { country: o.country } });
  return req;
};
const visit = (path: string, o: Visit = {}) => worker.fetch(request(path, o), env, ctx);
/** A redirect to the visitor's language: 302, private, never stored, varies with the cookie and the browser's languages. */
const movedTo = (res: Response) => {
  assert.equal(res.status, 302, 'a redirect');
  assert.equal(res.headers.get('cache-control'), 'private, no-store');
  assert.equal(res.headers.get('vary'), 'Cookie, Accept-Language');
  return res.headers.get('location');
};
/** Served exactly as before: the asset layer's own answer for that request (status, every header, the same bytes). */
const asBefore = async (res: Response, path: string, o: Visit = {}) => {
  const ref = await ASSETS.fetch(request(path, o));
  assert.equal(res.status, ref.status, `${path}: status`);
  assert.deepEqual([...res.headers], [...ref.headers], `${path}: headers`);
  assert.equal(await res.text(), await ref.text(), `${path}: body`);
};
const LANG_COOKIE = (l: string, secure = true) => `linore_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? '; Secure' : ''}`;

test('G1 negotiate: French is the last fallback; English where the table or the browser says English; only the six count', () => {
  assert.equal(negotiate({ country: 'JP', browser: ['ja-JP', 'ja'] }), 'fr');
  assert.equal(negotiate({ country: 'JP', browser: ['ja-JP', 'en-US'] }), 'en');
  assert.equal(negotiate({ browser: ['ja-JP'] }), 'fr');
  assert.equal(negotiate({ country: 'GB', browser: ['ja-JP'] }), 'en');
  assert.equal(negotiate({ country: 'PK' }), 'en');
  assert.equal(negotiate({ country: 'BE', browser: ['de-DE', 'de'] }), 'de');
  assert.equal(negotiate({ country: 'BE' }), 'fr');
  // names Object.prototype holds are not languages (Accept-Language and cookies come from the visitor)
  assert.equal(negotiate({ browser: ['constructor', 'toString'] }), 'fr');
  assert.equal(negotiate({ saved: 'toString', country: 'DE' }), 'de');
  assert.equal(negotiate({ explicit: '__proto__', country: 'IT' }), 'it');
  assert.equal(browserLang(['ja', 'pt-BR', 'de-AT', 'en']), 'de');
  assert.equal(browserLang(['ja']), null);
  assert.equal(browserLang([]), null);
});

test('G2a Owner in France opens /en/ links: 302 to the same page in French, from its own hreflang alternates', async () => {
  assert.equal(movedTo(await visit('/en/about/', { country: 'FR', lang: 'fr-FR,fr;q=0.9' })), '/fr/a-propos/');
  assert.equal(movedTo(await visit('/en/fabrics/', { country: 'FR', lang: 'en-GB,en;q=0.9' })), '/fr/tissus/', 'the country wins over an English browser');
  assert.equal(movedTo(await visit('/en/', { country: 'FR' })), '/fr/');
  // a product page: its French address is its own, not a translation of the English path
  const cat = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8')) as { products: { id: string }[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
  const id = cat.products[0].id, at = (l: string) => `/${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${id}`]}/`;
  assert.notEqual(at('en'), at('fr'));
  assert.equal(movedTo(await visit(at('en'), { country: 'FR' })), at('fr'));
  assert.equal(movedTo(await visit(at('ar'), { country: 'DE' })), at('de'));
});

test('G2b the country decides; the browser only breaks a tie inside that country\'s languages', async () => {
  assert.equal(movedTo(await visit('/fr/', { country: 'DE', lang: 'fr-FR,fr' })), '/de/');
  assert.equal(movedTo(await visit('/fr/', { country: 'PK' })), '/en/');
  assert.equal(movedTo(await visit('/fr/', { country: 'BE', lang: 'de-DE,de;q=0.9,en;q=0.8' })), '/de/');
  assert.equal(movedTo(await visit('/de/', { country: 'BE', lang: 'en-US' })), '/en/');
  assert.equal(movedTo(await visit('/fr/', { country: 'CH', lang: 'it-CH,it;q=0.9' })), '/it/');
  assert.equal(movedTo(await visit('/fr/', { country: 'SA' })), '/ar/');
  assert.equal(movedTo(await visit('/en/', { country: 'ES' })), '/es/');
  await asBefore(await visit('/de/', { country: 'AT', lang: 'en-GB' }), '/de/');
  // a page in the visitor's language costs nothing more than the Worker run: one asset request, the visitor's own
  asked.length = 0;
  const same = await visit('/fr/', { country: 'BE' });
  assert.deepEqual(asked, ['GET /fr/']);
  await asBefore(same, '/fr/');
  // a browser revalidating its copy gets the asset layer's 304 as before; one that must move is moved all the same
  const etag = (await ASSETS.fetch(request('/en/about/'))).headers.get('etag')!;
  await asBefore(await visit('/en/about/', { country: 'GB', inm: etag }), '/en/about/', { inm: etag });
  assert.equal((await visit('/en/about/', { country: 'GB', inm: etag })).status, 304);
  assert.equal(movedTo(await visit('/en/about/', { country: 'FR', inm: etag })), '/fr/a-propos/');
});

test('G2c an unknown country: the browser\'s languages, else French', async () => {
  assert.equal(movedTo(await visit('/en/', { country: 'JP', lang: 'ja-JP,ja;q=0.9' })), '/fr/');
  assert.equal(movedTo(await visit('/fr/', { country: 'JP', lang: 'ja-JP,en-US;q=0.8' })), '/en/');
  assert.equal(movedTo(await visit('/en/about/', {})), '/fr/a-propos/', 'no country and no browser languages: French');
  assert.equal(movedTo(await visit('/fr/', { lang: 'it-IT' })), '/it/');
  // a language the visitor refuses (q=0) is not theirs
  assert.equal(movedTo(await visit('/en/', { country: 'JP', lang: 'en;q=0, ja' })), '/fr/');
});

test('G2d the saved choice (cookie linore_lang) wins over the country, on every page', async () => {
  await asBefore(await visit('/en/', { country: 'FR', cookie: 'linore_lang=en' }), '/en/');
  await asBefore(await visit('/en/about/', { country: 'FR', cookie: 'a=1; linore_lang=en; b=2' }), '/en/about/');
  assert.equal(movedTo(await visit('/fr/a-propos/', { country: 'FR', cookie: 'linore_lang=en' })), '/en/about/');
  assert.equal(movedTo(await visit('/de/', { country: 'DE', cookie: 'x=1; linore_lang=ar' })), '/ar/');
  // a cookie that is not one of the six is no choice
  assert.equal(movedTo(await visit('/en/', { country: 'FR', cookie: 'linore_lang=xx' })), '/fr/');
});

test('G2e ?lang=xx: saved as linore_lang (as the menu saves it) and a 302 to the clean page in xx; works without the page\'s script', async () => {
  const r = await visit('/fr/a-propos/?lang=de&utm_source=whatsapp', { country: 'FR' });
  assert.equal(movedTo(r), '/de/ueber-uns/?utm_source=whatsapp');
  assert.deepEqual(r.headers.getSetCookie(), [LANG_COOKIE('de')]);
  const same = await visit('/de/?lang=de', { country: 'PK' });
  assert.equal(movedTo(same), '/de/');
  assert.deepEqual(same.headers.getSetCookie(), [LANG_COOKIE('de')]);
  // the explicit choice beats a saved one, and a plain http address (local tests) gets no Secure flag
  const local = await visit('/en/about/?a=1&lang=it&b=2&lang=es', { cookie: 'linore_lang=en', http: true });
  assert.equal(movedTo(local), '/it/chi-siamo/?a=1&b=2');
  assert.deepEqual(local.headers.getSetCookie(), [LANG_COOKIE('it', false)]);
  // the page asked for opens for that visitor with the cookie it was given: no loop
  await asBefore(await visit('/de/ueber-uns/?utm_source=whatsapp', { country: 'FR', cookie: 'linore_lang=de' }), '/de/ueber-uns/?utm_source=whatsapp');
  // a lang that is not one of the six is not a choice: the query string stays as it was
  assert.equal(movedTo(await visit('/fr/?lang=xx', { country: 'PK' })), '/en/?lang=xx');
});

test('G2f HEAD like GET, the query string kept, and the target answers 200 for the same visitor (no loop)', async () => {
  const head = await visit('/fr/', { country: 'PK', method: 'HEAD' });
  assert.equal(movedTo(head), '/en/');
  assert.equal(head.body, null);
  await asBefore(await visit('/en/', { country: 'PK', method: 'HEAD' }), '/en/', { method: 'HEAD' });
  assert.equal(movedTo(await visit('/en/fabric/?design=d-42&v=2#top', { country: 'FR' })), '/fr/tissu/?design=d-42&v=2');
  for (const [path, o] of [['/en/about/', { country: 'FR' }], ['/fr/', { country: 'PK', lang: 'ur-PK' }], ['/it/', { country: 'JP', lang: 'ja' }], ['/ar/', { country: 'CH', lang: 'fr-CH' }]] as const) {
    const to = movedTo(await visit(path, o))!;
    await asBefore(await visit(to, o), to);
  }
});

test('G2g the root « / » as before (PK opens English), and ?lang=xx there saves the choice', async () => {
  const pk = await visit('/', { country: 'PK' });
  assert.equal(movedTo(pk), '/en/');
  assert.deepEqual(pk.headers.getSetCookie(), ['linore_country=PK; Path=/; Max-Age=86400; SameSite=Lax; Secure']);
  assert.equal(movedTo(await visit('/', { country: 'PK', cookie: 'linore_lang=fr' })), '/fr/');
  assert.equal(movedTo(await visit('/?utm_source=ig', { country: 'FR' })), '/fr/?utm_source=ig');
  assert.equal(movedTo(await visit('/', { country: 'JP', lang: 'ja' })), '/fr/');
  const pick = await visit('/?utm_source=ig&lang=it', { country: 'PK' });
  assert.equal(movedTo(pick), '/it/?utm_source=ig');
  assert.deepEqual(pick.headers.getSetCookie(), [LANG_COOKIE('it'), 'linore_country=PK; Path=/; Max-Age=86400; SameSite=Lax; Secure']);
});

test('G2h a lang key written with escapes (?l%61ng=de, %6Cang) is the same choice: saved, taken out of the address, no loop', async () => {
  // url.searchParams reads « l%61ng » as lang; it used to stay in the address, and the clean page sent the visitor to itself
  const fr = await visit('/fr/?l%61ng=de', { country: 'PK' });
  assert.equal(movedTo(fr), '/de/');
  assert.deepEqual(fr.headers.getSetCookie(), [LANG_COOKIE('de')]);
  const same = await visit('/de/?%6Cang=de', { country: 'PK', cookie: 'linore_lang=de' });
  assert.equal(movedTo(same), '/de/');
  assert.deepEqual(same.headers.getSetCookie(), [LANG_COOKIE('de')]);
  const root = await visit('/?%6Cang=it', { country: 'PK' });
  assert.equal(movedTo(root), '/it/');
  assert.deepEqual(root.headers.getSetCookie(), [LANG_COOKIE('it'), 'linore_country=PK; Path=/; Max-Age=86400; SameSite=Lax; Secure']);
  assert.equal(movedTo(await visit('/en/about/?lan%67=es&utm_source=x', { country: 'FR' })), '/es/sobre-nosotros/?utm_source=x');
  // the other parameters stay byte for byte, escapes and look-alike keys (LANG, langue) included
  assert.equal(movedTo(await visit('/fr/tissus/?q=a%20b+c&%4CANG=x&l%61ng=it&langue=fr&x=%6C', { country: 'FR' })), '/it/tessuti/?q=a%20b+c&%4CANG=x&langue=fr&x=%6C');
  // followed like a browser with a cookie jar: each address ends on a page in the chosen language, never a 302 to itself
  for (const [start, want] of [['/fr/?l%61ng=de', 'de'], ['/?%6Cang=it', 'it'], ['/en/about/?lan%67=es', 'es'], ['/ar/?%6c%61%6e%67=fr&a=1', 'fr']] as const) {
    let at: string = start, cookie = '', hops = 0, res = await visit(at, { country: 'PK' });
    while (res.status === 302 && hops < 5) {
      const set = res.headers.getSetCookie().find(c => c.startsWith('linore_lang='));
      if (set) cookie = set.split(';')[0];
      const next = res.headers.get('location')!;
      assert.notEqual(next, at, `${start}: a 302 to itself`);
      at = next; hops++;
      res = await visit(at, { country: 'PK', cookie });
    }
    assert.equal(res.status, 200, `${start}: ends on a page`);
    assert.ok(at.startsWith(`/${want}/`) && hops <= 2, `${start}: ${at} after ${hops} hops`);
  }
});

test('G2i never a 302 to the address asked (it would loop): the page is served as it is instead', () => {
  const u = (p: string) => new URL(`https://avenuetissu.com${p}`);
  assert.equal(locationFor(u('/de/?a=1'), '/de/', null), null);
  assert.equal(locationFor(u('/de/?lang=de'), '/de/', 'de'), '/de/');
  assert.equal(locationFor(u('/fr/x/?a=1&lang=de'), '/de/y/', 'de'), '/de/y/?a=1');
  assert.equal(locationFor(u('/fr/x/?a=1'), '/de/y/', null), '/de/y/?a=1');
  // no page in that language: served as it is, unless there is a choice to save on the clean address
  assert.equal(locationFor(u('/fr/seule/'), null, null), null);
  assert.equal(locationFor(u('/fr/seule/?lang=de'), null, 'de'), '/fr/seule/');
});

// ---------- G3 ----------
const CRAWLERS = [
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Googlebot-Image/1.0',
  'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
  'GoogleOther',
  'Mozilla/5.0 (X11; Linux x86_64; Storebot-Google/1.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.88 Safari/537.36',
  'AdsBot-Google (+http://www.google.com/adsbot.html)',
  'Mediapartners-Google',
  'FeedFetcher-Google; (+http://www.google.com/feedfetcher.html)',
  'APIs-Google (+https://developers.google.com/webmasters/APIs-Google.html)',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 (compatible; Google-Read-Aloud; +https://support.google.com/webmasters/answer/1061943)',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/49.0.2623.75 Safari/537.36 Google Favicon',
  'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/131.0.0.0 Safari/537.36',
  'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)',
  'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
  'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'Facebot',
  'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
  'Twitterbot/1.0',
  'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  'WhatsApp/2.23.20.0 A',
  'WhatsApp/2.24.6.77 i',
  'TelegramBot (like TwitterBot)',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  'Pinterest/0.2 (+http://www.pinterest.com/bot.html)',
  'Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  'Claude-User/1.0',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  'Perplexity-User/1.0',
  'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
  'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
  'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)',
  'ExampleCrawler/2.1', 'Some Link Preview Service/1.0', 'Iframely/1.3.1 (+https://iframely.com/docs/about)',
  'Mastodon/4.3.0 (http.rb/5.2.0; +https://mastodon.social/)', '',
];
const PEOPLE = [
  CHROME,
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; fr_FR; fr; scale=3.00; 1290x2796; 658000123)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.38.107;FBBV/678000000;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/fr_FR;FBOP/5;FBRV/680000000]',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 Telegram-Android/11.4.2 (Google Pixel 8; Android 14; SDK 34; AVERAGE)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_32.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/fr Region/FR WKWebView/1 BytedanceWebview/d8a21c6',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/340.0.689998385 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile DuckDuckGo/5 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 13; LinkedInApp) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 LinkedInApp/4.1.1015',
  'curl/8.9.1',
];

test('G3a crawlers and link-preview fetchers are never redirected: each language page stays as it is for them', async () => {
  for (const ua of CRAWLERS) assert.equal(isCrawler(ua), true, `crawler: ${ua}`);
  for (const ua of PEOPLE) assert.equal(isCrawler(ua), false, `person: ${ua}`);
  for (const ua of CRAWLERS) {
    await asBefore(await visit('/fr/', { country: 'US', ua, lang: 'en-US' }), '/fr/', { ua });
    await asBefore(await visit('/en/about/', { country: 'FR', ua }), '/en/about/', { ua });
  }
  // even with ?lang=: no cookie and no redirect for them
  const g = await visit('/fr/?lang=de', { country: 'US', ua: CRAWLERS[0] });
  assert.equal(g.status, 200); assert.deepEqual(g.headers.getSetCookie(), []);
  for (const ua of PEOPLE) assert.equal(movedTo(await visit('/fr/', { country: 'PK', ua })), '/en/', `person: ${ua}`);
});

test('G3b other methods, requests that are not a page navigation, files, /api/ and the staff pages are untouched', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) await asBefore(await visit('/fr/', { country: 'PK', method }), '/fr/', { method });
  // fetch() and iframes ask for that page itself
  await asBefore(await visit('/fr/', { country: 'PK', dest: 'empty' }), '/fr/');
  await asBefore(await visit('/fr/', { country: 'PK', dest: 'iframe' }), '/fr/');
  assert.equal(movedTo(await visit('/fr/', { country: 'PK', dest: 'document' })), '/en/');
  await asBefore(await visit('/fr/flux.xml', { country: 'PK' }), '/fr/flux.xml');
  for (const p of ['/sitemap.xml', '/sitemap-fr.xml', '/robots.txt', '/admin/', '/equipe/', '/atelier/', '/css/x.css']) {
    const r = await visit(p, { country: 'PK' });
    assert.notEqual(r.status, 302, p); assert.equal(r.headers.get('location'), null, p);
  }
  await asBefore(await visit('/admin/', { country: 'DE' }), '/admin/');
  await asBefore(await visit('/equipe/', { country: 'DE' }), '/equipe/');
  const api = await visit('/api/nothing-here', { country: 'FR' });
  assert.equal(api.status, 404); assert.deepEqual(await api.json(), { error: 'not found' });
  const tv = await visit('/display', { country: 'FR' });
  assert.notEqual(tv.status, 302);
});

test('G3c the 404 page and missing pages are never redirected; a page with no alternate in that language is served as it is', async () => {
  await asBefore(await visit('/fr/404', { country: 'PK' }), '/fr/404');
  await asBefore(await visit('/fr/404.html', { country: 'PK' }), '/fr/404.html');
  const miss = await visit('/fr/nope/', { country: 'PK' });
  assert.equal(miss.status, 404); assert.equal(miss.headers.get('cache-control'), 'no-store');
  assert.match(await miss.text(), /<html lang="fr"/, 'the French « page not found », as before');
  // a ?lang=xx on a missing page is still saved; the address without it then gives its « page not found »
  const lost = await visit('/fr/nope/?lang=de', { country: 'PK' });
  assert.equal(movedTo(lost), '/fr/nope/');
  assert.deepEqual(lost.headers.getSetCookie(), [LANG_COOKIE('de')]);
  await asBefore(await visit('/fr/seule/', { country: 'PK' }), '/fr/seule/');
  // an explicit choice is still saved there, and the page then opens as it is
  const pick = await visit('/fr/seule/?lang=de', { country: 'PK' });
  assert.equal(movedTo(pick), '/fr/seule/');
  assert.deepEqual(pick.headers.getSetCookie(), [LANG_COOKIE('de')]);
  await asBefore(await visit('/fr/seule/', { country: 'PK', cookie: 'linore_lang=de' }), '/fr/seule/');
});

test('G3d the hreflang alternates are read from the page head, whatever the attribute order or quotes', () => {
  const head = `<head><link rel="canonical" href="https://avenuetissu.com/fr/x/"><link href='/de/y/' hreflang='de' rel='alternate'>
<link type="text/html" rel="alternate" hreflang="it" href="/it/z/" /><link rel="alternate" hreflang="x-default" href="/"><link rel="alternate" hreflang="AR" href="https://avenuetissu.com/ar/w/?a=1&amp;b=2"><link rel="alternate" hreflang="es-ES" href="/es/v/">`;
  assert.deepEqual(alternatesOf(head), { de: '/de/y/', it: '/it/z/', ar: 'https://avenuetissu.com/ar/w/?a=1&b=2', es: '/es/v/' });
  assert.deepEqual(alternatesOf('<link rel="alternate" hreflang="constructor" href="/x/">'), {});
});

test('G4 wrangler.jsonc runs the Worker first for the six language folders, from LANGS, and keeps the others', () => {
  const cfg = readFileSync('wrangler.jsonc', 'utf8');
  const list = JSON.parse(/"run_worker_first":\s*(\[[^\]]*\])/.exec(cfg)![1]) as string[];
  for (const p of ['/', '/api/*', '/display', '/display/*', '/llms.txt']) assert.ok(list.includes(p), p);
  for (const l of LANG_LIST) assert.ok(list.includes(`/${l}/*`), `/${l}/*`);
  assert.equal(list.filter(p => /^\/[a-z]{2}\/\*$/.test(p)).length, LANG_LIST.length);
  assert.match(cfg, /"not_found_handling": "none"/);
});

const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = LANG_LIST.flatMap(l => walk(join(OUT, l)).filter(f => f.endsWith('index.html'))).map(f => f.slice(OUT.length).replace(/\\/g, '/').replace(/index\.html$/, ''));

test('G5 every language link carries ?lang=xx and data-setlang, so a click is saved even without the page\'s script', () => {
  let links = 0;
  for (const p of [...pages, '/fr/404.html', '/']) {
    const h = fileAt(p.endsWith('/') ? `${p}index.html` : p)!;
    const alts = alternatesOf(h.slice(0, h.indexOf('</head>')));
    for (const [a] of h.matchAll(/<a\b[^>]*\bdata-setlang="[^"]*"[^>]*>/g)) {
      links++;
      const l = /data-setlang="([^"]*)"/.exec(a)![1], href = /href="([^"]*)"/.exec(a)![1];
      assert.ok(href.endsWith(`?lang=${l}`), `${p}: ${a}`);
      const to = href.slice(0, -`?lang=${l}`.length);
      assert.ok(to === `/${l}/` || (alts[l] && new URL(alts[l]!, 'https://avenuetissu.com').pathname === to), `${p}: ${a} goes to the page in ${l} or its home`);
    }
    // the footer's language list is a language switch too
    const foot = /<p class="langs">([\s\S]*?)<\/p>/.exec(h);
    if (foot) for (const [a] of foot[1].matchAll(/<a\b[^>]*>/g)) {
      const l = /data-setlang="([a-z]{2})"/.exec(a)?.[1];
      assert.ok(l && a.includes(`href="/${l}/?lang=${l}"`), `${p} footer: ${a}`);
    }
  }
  // the menu, the phone drawer and the footer: six each on (nearly) every page
  assert.ok(links > pages.length * 15, `${links} language links on ${pages.length} pages`);
  // every template that renders a language link, the legacy minimal header included
  const views = readFileSync('src/views/site.ts', 'utf8');
  for (const [a] of views.matchAll(/<a\b[^>]*data-setlang=[^>]*>/g)) assert.match(a, /\?lang=\$\{/, a);
  assert.doesNotMatch(views, /<a href="\$\{path\(x\)\}" hreflang="\$\{x\}" lang="\$\{x\}">/, 'the footer list carries the choice');
  // the suggestion bar proposes only a language the browser itself lists (French is the shop's fallback, not a wish)
  const site = readFileSync('src/client/site.ts', 'utf8');
  assert.match(site, /const best = browserLang\(navigator\.languages\)/);
  assert.match(site, /if \(!best \|\| best === lang\(\)\) return;/);
  // the static root page's script (static hosting, local previews) has the same French default
  assert.doesNotMatch(readFileSync('src/root.js', 'utf8'), /\?\s*'en'\s*:\s*'fr'/);
});

test('G6 every built page sends each language\'s visitors to a page that exists in their language, which then opens', async () => {
  const ONLY: Record<string, string> = { fr: 'FR', en: 'GB', es: 'ES', de: 'DE', it: 'IT', ar: 'SA' };
  assert.ok(pages.length >= 120, `${pages.length} pages`);
  for (const l of LANG_LIST) assert.equal(pages.filter(p => p.startsWith(`/${l}/`)).length, pages.length / 6, `the same pages in ${l}`);
  let i = 0;
  for (const p of pages) {
    const from = p.split('/')[1], to = LANG_LIST[(LANG_LIST.indexOf(from as never) + 1 + (i++ % 5)) % 6];
    const o = { country: ONLY[to] };
    const where = movedTo(await visit(p, o))!;
    assert.ok(where.startsWith(`/${to}/`), `${p} → ${where}`);
    assert.ok(fileAt(`${where}index.html`) !== null, `${p} → ${where} exists`);
    const back = alternatesOf(fileAt(`${where}index.html`)!)[from as never] as string | undefined;
    assert.equal(back && new URL(back).pathname, p, `${where} links back to ${p}`);
    const again = await visit(where, o);
    assert.equal(again.status, 200, `${where} opens`);
    await again.body?.cancel();
  }
});

test('G7 the live checks send the saved choice of the language they open', async () => {
  const pin = await import('./lang-pin.mjs') as { langOf(u: string): string | null; langCookie(u: string): string };
  assert.equal(pin.langOf('https://avenuetissu.com/de/stoff/x/?v=2'), 'de');
  assert.equal(pin.langOf('https://avenuetissu.com/ar/'), 'ar');
  assert.equal(pin.langOf('https://avenuetissu.com/admin/'), null);
  assert.equal(pin.langOf('https://avenuetissu.com/'), null);
  assert.equal(pin.langCookie('http://localhost:4341/fr/tissus/'), 'linore_lang=fr');
  assert.equal(pin.langCookie('http://localhost:4341/api/designs'), '');
  // every browser check that can run against the live shop or a local Worker pins the language it opens
  for (const f of ['omega-picture-probe', 'live-catalogue', 'live-delivery', 'live-shop', 'live-workshop', 'omega-sim', 'omega-shots', 'owner-catalogue', 'fullcheck']) {
    const src = readFileSync(`tests/${f}.mjs`, 'utf8');
    assert.match(src, /import \{[^}]*pinLang[^}]*\} from '\.\/lang-pin\.mjs'/, f);
    assert.match(src, /= pinLang\(await (?:pw\.)?chromium\.launch\(/, f);
  }
  // pages read with fetch() to find their links, and the load test's page requests
  for (const f of ['omega-picture-probe', 'omega-sim', 'omega-shots', 'live-catalogue']) assert.match(readFileSync(`tests/${f}.mjs`, 'utf8'), /fetchLang\(/, f);
  assert.match(readFileSync('tests/omega-load.mjs', 'utf8'), /langCookie\(/);
  // the daily audit's live sample checks each language page itself, not the redirect a US runner would get
  assert.match(readFileSync('scripts/audit.ts', 'utf8'), /linore_lang=\$\{/);
});
