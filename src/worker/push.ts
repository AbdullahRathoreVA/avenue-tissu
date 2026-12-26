// Web Push for staff phones, without a payload (RFC 8030) and signed with VAPID (RFC 8292): the Worker only tells
// the phone's push service "something happened"; the phone's service worker then asks this server for a short summary
// (src/worker/workshop.ts, /api/staff/alert), which never holds a customer's name, address, e-mail or phone. Nothing
// is encrypted for the push service because nothing is sent to it. The VAPID key pair is made once with
// scripts/vapid-keys.ts and kept as two Worker secrets (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY); without them alerts
// are simply off. ES256 signatures come from WebCrypto (ECDSA P-256, SHA-256), so no library is needed.
import type { Env } from './chat.ts';

export type PushEnv = Env & { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };
const enc = new TextEncoder();
export const b64u = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = (s: string) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/'), bin = atob(t + '==='.slice((t.length + 3) % 4)), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// the push services of Chrome/Android (FCM), Firefox (Mozilla), Safari and iOS (Apple) and Edge on Windows (WNS):
// the Worker never posts to any other address, whatever a browser sends as its endpoint
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^(?:[\w-]+\.)*push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^(?:[\w-]+\.)*push\.apple\.com$/, /^(?:[\w-]+\.)*notify\.windows\.com$/];
/** A browser's push endpoint when it belongs to a known push service, else ''. */
export function pushEndpoint(v: unknown) {
  if (typeof v !== 'string' || v.length > 800) return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && HOSTS.some(h => h.test(u.hostname)) ? u.href : '';
  } catch { return ''; }
}

export const pushReady = (env: PushEnv) => !!(env.VAPID_PUBLIC_KEY?.trim() && env.VAPID_PRIVATE_KEY?.trim());
// only a finished key is shared between requests, never a pending promise (see once() in chat.ts)
let signer: { pub: string; key: CryptoKey } | null = null;
async function signingKey(env: PushEnv) {
  const pubKey = (env.VAPID_PUBLIC_KEY || '').trim();
  if (signer && signer.pub === pubKey) return signer.key;
  const pub = unb64u(pubKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY must be an uncompressed P-256 point (65 bytes, base64url)');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), d: (env.VAPID_PRIVATE_KEY || '').trim(), ext: true };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  signer = { pub: pubKey, key };
  return key;
}

/** The VAPID token for one push service (its origin), valid 12 hours. */
export async function vapidJwt(env: PushEnv, audience: string, subject: string, now = Date.now()) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(env), enc.encode(`${head}.${claims}`));
  return `${head}.${claims}.${b64u(new Uint8Array(sig))}`;
}
const tokens = new Map<string, { at: number; jwt: string }>();

/** One push without a payload. 'gone' means the browser dropped this subscription: forget it. */
export async function sendPush(env: PushEnv, endpoint: string, subject: string, fetcher: typeof fetch = fetch): Promise<'ok' | 'gone' | 'failed'> {
  const aud = new URL(endpoint).origin;
  let t = tokens.get(aud);
  if (!t || Date.now() - t.at > 3600e3) { t = { at: Date.now(), jwt: await vapidJwt(env, aud, subject) }; tokens.set(aud, t); }
  try {
    const r = await fetcher(endpoint, { method: 'POST', body: '', headers: { TTL: '3600', Urgency: 'high', Authorization: `vapid t=${t.jwt}, k=${(env.VAPID_PUBLIC_KEY || '').trim()}` } });
    if (r.status === 404 || r.status === 410) return 'gone';
    if (r.status === 401 || r.status === 403) tokens.delete(aud);
    return r.ok ? 'ok' : 'failed';
  } catch { return 'failed'; }
}
