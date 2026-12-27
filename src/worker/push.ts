// Web Push, signed with VAPID (RFC 8292). Two kinds: the staff app's (/equipe/) push carries no payload (RFC 8030); the
// back office's order notifications (worker/team-push.ts) carry a short French text encrypted for that one browser with
// aes128gcm (RFC 8291, encryptPayload below), so the push service only ever sees ciphertext.
// The staff app's push, without a payload: the Worker only tells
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

// ---------- RFC 8291: the payload encrypted for one browser (aes128gcm, RFC 8188), with WebCrypto only ----------
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
const ONE = new Uint8Array([1]);
/** A sender key pair for one message (the RFC's « as_public »/« as_private »); tests pass the RFC's own pair. */
export type SenderKeys = { pub: Uint8Array; priv: CryptoKey };
async function freshSender(): Promise<SenderKeys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  return { pub: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer), priv: pair.privateKey };
}
/** Imports a P-256 key pair from its raw public point and its private scalar (both base64url), for ECDH. */
export async function senderFrom(pubB64u: string, privB64u: string): Promise<SenderKeys> {
  const pub = unb64u(pubB64u);
  const priv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), d: privB64u, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  return { pub, priv };
}
/**
 * The push message body for one subscription (RFC 8291 section 3 and 4): salt (16) | record size (4) | key id length (1)
 * | the sender's public key (65) | one AES-128-GCM record of the text followed by the 0x02 delimiter. `uaPublic` and
 * `authSecret` are the subscription's p256dh and auth keys. The salt and the sender keys are new for every message;
 * tests pass the RFC's example values to compare with Appendix A byte for byte.
 */
export async function encryptPayload(plaintext: Uint8Array, uaPublic: Uint8Array, authSecret: Uint8Array, opt: { salt?: Uint8Array; sender?: SenderKeys; recordSize?: number } = {}): Promise<Uint8Array> {
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('p256dh must be an uncompressed P-256 point');
  if (authSecret.length !== 16) throw new Error('auth must be 16 bytes');
  const rs = opt.recordSize ?? 4096;
  if (plaintext.length + 1 + 16 > rs) throw new Error('payload too large');
  const salt = opt.salt ?? crypto.getRandomValues(new Uint8Array(16)), as = opt.sender ?? await freshSender();
  const ua = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua } as EcdhKeyDeriveParams, as.priv, 256));
  // key combining (section 3.4): IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" 0x00 ua_public as_public, 32)
  const prkKey = await hmac(authSecret, ecdh);
  const ikm = await hmac(prkKey, cat(enc.encode('WebPush: info\0'), uaPublic, as.pub, ONE));
  // content encryption key and nonce (RFC 8188 section 2.2 and 2.3)
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), ONE))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), ONE))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(plaintext, new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0); new DataView(head.buffer).setUint32(16, rs); head[20] = as.pub.length;
  return cat(head, as.pub, sealed);
}
export type PushSubscriber = { endpoint: string; p256dh: string; auth: string };
export type PushResult = { outcome: 'ok' | 'gone' | 'failed'; status: number };
/** One push carrying `payload` (a short JSON text), encrypted for this subscription. 404 or 410 from the push service
 * means the browser dropped the subscription ('gone': forget it). Never throws. */
export async function sendEncrypted(env: PushEnv, sub: PushSubscriber, payload: string, subject: string, opt: { ttl?: number; topic?: string; fetcher?: typeof fetch } = {}): Promise<PushResult> {
  try {
    const aud = new URL(sub.endpoint).origin;
    let t = tokens.get(aud);
    if (!t || Date.now() - t.at > 3600e3) { t = { at: Date.now(), jwt: await vapidJwt(env, aud, subject) }; tokens.set(aud, t); }
    const body = await encryptPayload(enc.encode(payload), unb64u(sub.p256dh), unb64u(sub.auth));
    const r = await (opt.fetcher || fetch)(sub.endpoint, { method: 'POST', body, headers: {
      TTL: String(opt.ttl ?? 86400), Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      ...(opt.topic ? { Topic: opt.topic } : {}), Authorization: `vapid t=${t.jwt}, k=${(env.VAPID_PUBLIC_KEY || '').trim()}` } });
    if (r.status === 401 || r.status === 403) tokens.delete(aud);
    return { outcome: r.status === 404 || r.status === 410 ? 'gone' : r.ok ? 'ok' : 'failed', status: r.status };
  } catch { return { outcome: 'failed', status: 0 }; }
}
