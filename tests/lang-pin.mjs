// The live shop opens every language page in the visitor's own language (src/worker/geo-lang.ts): a saved choice first
// (the cookie linore_lang), then the country, then the browser. Run from this PC (Pakistan), a check that opens /fr/…
// would be sent to /en/…. These helpers send the saved choice of the language each address names, so a check keeps
// testing the page it meant to test (the same on the live site, under `wrangler dev`, and harmless on scripts/serve.ts).
//   pinLang(browser)       every page.goto() in the browser's contexts first saves the language of the page it opens,
//                          and every context is a team device (linore.team, src/client/store.ts track): even with consent
//                          given, a journey never adds a visit to the shop's numbers, wherever it runs
//   fetchLang(url, init)   fetch() with that saved choice (pages read to find their links)
//   langCookie(url)        the Cookie value for that address ('' outside the six language folders)
// To see another language live from outside its country, send the cookie (curl -H "Cookie: linore_lang=de" …) or use
// the language menu (its links carry ?lang=xx).
export const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'];

/** The language folder an address opens (/de/stoff/x/ → 'de'), or null. */
export function langOf(url, base) {
  try { return /^\/(fr|en|es|de|it|ar)(?:\/|$)/.exec(new URL(url, base).pathname)?.[1] ?? null; } catch { return null; }
}
export const langCookie = (url, base) => { const l = langOf(url, base); return l ? `linore_lang=${l}` : ''; };

export function fetchLang(url, init = {}) {
  const c = langCookie(String(url));
  if (!c) return fetch(url, init);
  const headers = new Headers(init.headers);
  headers.set('cookie', [headers.get('cookie'), c].filter(Boolean).join('; '));
  return fetch(url, { ...init, headers });
}

const PINNED = Symbol('linore.pinned');
function pinPage(page) {
  if (page[PINNED]) return page;
  page[PINNED] = true;
  const goto = page.goto.bind(page);
  page.goto = async (url, options) => {
    const at = page.url(), base = /^https?:/.test(at) ? at : undefined, l = langOf(url, base);
    if (l) await page.context().addCookies([{ name: 'linore_lang', value: l, url: new URL(url, base).origin }]);
    return goto(url, options);
  };
  return page;
}
/** Wraps browser.newContext (browser.newPage goes through it): every page of every context pins its language. */
export function pinLang(browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const ctx = await newContext(...args);
    await ctx.addInitScript(() => { try { localStorage.setItem('linore.team', 'true'); } catch { /* a blob: page or blocked storage */ } });
    const newPage = ctx.newPage.bind(ctx);
    ctx.newPage = async (...a) => pinPage(await newPage(...a));
    ctx.on('page', pinPage); // pages the site opens itself (target=_blank)
    return ctx;
  };
  return browser;
}
