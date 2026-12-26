// TV display links. The page at /display and /display/<link> is the baked TV page (dist/display/index.html), served
// with private headers (no index, no referrer, no cache). Each TV link is stored twice, never in clear:
// - a hash for lookup, mixed with the owner key (ADMIN_TOKEN), so a copy of the database alone cannot test codes;
// - the code sealed with AES-GCM under a key derived from the owner key (HKDF-SHA-256) and bound to its screen, so the
//   owner can show a link again later. Changing the owner key retires every link and staff code at once.
import type { Env } from './chat.ts';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

/** The lookup hash of a TV link code. */
export const linkHash = async (env: Env, code: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(`${env.ADMIN_TOKEN || ''}|display|${code}`)));

// only a finished key is shared between requests, never a pending promise (see once() in chat.ts)
const keys = new Map<string, CryptoKey>();
async function sealKey(env: Env) {
  const secret = env.ADMIN_TOKEN || '';
  if (!secret) throw new Error('owner key missing');
  const had = keys.get(secret);
  if (had) return had;
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('lisiavelle/display-link'), info: enc.encode('v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  keys.set(secret, k);
  return k;
}
/** The code sealed for this screen: "v1." + base64(iv | ciphertext and tag). */
export async function sealLink(env: Env, screenId: string, code: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(screenId) }, await sealKey(env), enc.encode(code)));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return `v1.${b64(out)}`;
}
/** The code again, or '' when it cannot be opened (another screen's value, or the owner key changed). */
export async function openLink(env: Env, screenId: string, sealed: string | null) {
  try {
    if (!sealed || !sealed.startsWith('v1.')) return '';
    const raw = unb64(sealed.slice(3));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: enc.encode(screenId) }, await sealKey(env), raw.slice(12)));
  } catch { return ''; }
}

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.bunny.net; font-src https://fonts.bunny.net; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
/** GET /display, /display/ and /display/<link>: the TV page (the page itself reads the link and asks the server). */
export async function displayPage(req: Request, env: Env, url: URL): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  // one segment at most: /display/K7Q4-M2XP (a trailing slash or junk pasted from a chat app is fine)
  if (!/^\/display(?:\/[^/]*\/?)?$/.test(url.pathname)) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' } });
  let page = await env.ASSETS.fetch(new URL('/display/', url));
  if (page.status !== 200) page = await env.ASSETS.fetch(new URL('/display/index.html', url));
  if (page.status !== 200) return new Response('The TV page is being updated. It reloads by itself.', { status: 503, headers: { 'retry-after': '30', 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(req.method === 'HEAD' ? null : page.body, { status: 200, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer',
    'content-security-policy': CSP, 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  } });
}
