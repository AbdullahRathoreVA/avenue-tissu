// Ownership of avenuetissu.com in Google Search Console and Bing Webmaster Tools, and the shop's IndexNow key (go-live,
// 18 Dec 2026). They stay for good: removing a tag or a file un-verifies the property. Every value is public by design
// (a tag on every production page, a file at the site root); none of them is a secret.
export const GOOGLE_SITE_VERIFICATION = 'yZ1r0kVwCTDRwxZijatmxBcn-2HcezER-1hsZmB3f7w';
export const GOOGLE_FILE = 'google755911f1fbfe5a42.html';
export const BING_SITE_AUTH = 'DE08978AB4D8E1753FB7680EFBC55ECA';
/** IndexNow (Bing, Yandex, Seznam, Naver…): the key the shop signs its URL submissions with, served at /<key>.txt. */
export const INDEXNOW_KEY = 'e6c43bd8041181e5639c424675a0f40a';

/** The ownership tags in the <head> of every production page (views/site.ts). */
export const CONSOLE_TAGS = `<meta name="google-site-verification" content="${GOOGLE_SITE_VERIFICATION}"><meta name="msvalidate.01" content="${BING_SITE_AUTH}">`;

/** The root files, served by the Worker itself (worker/index.ts) so the asset layer never redirects « .html » away: Google
 * reads its file at that exact address. */
export const CONSOLE_FILES = new Map<string, { type: string; body: string }>([
  [GOOGLE_FILE, { type: 'text/html; charset=utf-8', body: `google-site-verification: ${GOOGLE_FILE}` }],
  ['BingSiteAuth.xml', { type: 'application/xml; charset=utf-8', body: `<?xml version="1.0"?>\n<users>\n\t<user>${BING_SITE_AUTH}</user>\n</users>\n` }],
  [`${INDEXNOW_KEY}.txt`, { type: 'text/plain; charset=utf-8', body: INDEXNOW_KEY }],
]);
