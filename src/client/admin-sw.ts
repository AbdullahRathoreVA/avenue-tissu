// The back office's service worker, served as /admin/sw.js (scope /admin/ only: the shop, the staff app and the TV are not
// touched). It keeps no copy of any page and does three things:
// - a push arrives with its text, encrypted for this browser by the Worker (worker/team-push.ts, RFC 8291; the browser has
//   already decrypted it): show it as one notification per order (a repeat of the same order replaces it);
// - a tap on the notification opens that order (or that chat) in an open back office, or in a new one;
// - the browser renews a subscription: the old address vouches for the new one (/api/push/renew).
// The build replaces __VERSION__ with the site version, so each release updates this worker.
type Note = { title: string; body: string; url: string; tag: string };
type PushSub = { endpoint: string; options?: unknown; toJSON?(): { keys?: Record<string, string> } };
type Win = { url: string; focus(): Promise<unknown>; postMessage(m: unknown): void };
type Ev = { waitUntil(p: Promise<unknown>): void; data?: { json(): unknown } | null; notification?: { close(): void; data?: { url?: string } }; oldSubscription?: PushSub | null; newSubscription?: PushSub | null };
type SW = {
  addEventListener(type: string, fn: (e: Ev) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void>; matchAll(o: { type: string; includeUncontrolled: boolean }): Promise<Win[]>; openWindow(u: string): Promise<unknown> };
  registration: { showNotification(title: string, o: Record<string, unknown>): Promise<void>; pushManager: { subscribe(o: unknown): Promise<PushSub> } };
};
const sw = self as unknown as SW;
const VERSION = '__VERSION__';
void VERSION;
const HOME = '/admin/#/';
/** Only an address of the back office opens from a notification. */
const inside = (u: unknown) => typeof u === 'string' && /^\/admin\/(?:#\/[\w\-/%.?=&]*)?$/.test(u) ? u : HOME;

sw.addEventListener('install', e => e.waitUntil(sw.skipWaiting()));
sw.addEventListener('activate', e => e.waitUntil(sw.clients.claim()));

function read(e: Ev): Note {
  const fallback: Note = { title: 'Avenue Tissu', body: 'Du nouveau dans le back-office.', url: HOME, tag: 'avenuetissu' };
  try {
    const j = (e.data ? e.data.json() : null) as Partial<Note> | null;
    if (!j) return fallback;
    return { title: String(j.title || fallback.title).slice(0, 80), body: String(j.body || fallback.body).slice(0, 240), url: inside(j.url), tag: String(j.tag || fallback.tag).slice(0, 100) };
  } catch { return fallback; }
}
sw.addEventListener('push', e => e.waitUntil((async () => {
  const n = read(e);
  // a push must always show a notification (the browser requires it); the same order's tag replaces its earlier one
  await sw.registration.showNotification(n.title, { body: n.body, tag: n.tag, renotify: true, icon: '/brand/icon-192.png', badge: '/brand/icon-192.png', lang: 'fr', data: { url: n.url } });
  for (const c of await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'push', url: n.url });
})()));
sw.addEventListener('notificationclick', e => {
  e.notification?.close();
  const url = inside(e.notification?.data?.url);
  e.waitUntil((async () => {
    const open = (await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname.startsWith('/admin/'));
    // an open back office goes to that order (client/admin.ts listens), else a new window opens on it
    if (open) { open.postMessage({ type: 'open', url }); return open.focus(); }
    return sw.clients.openWindow(url);
  })());
});
sw.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const old = e.oldSubscription?.endpoint;
  const fresh = e.newSubscription || (e.oldSubscription?.options ? await sw.registration.pushManager.subscribe(e.oldSubscription.options) : null);
  const keys = fresh?.toJSON?.().keys;
  if (old && fresh && keys) await fetch('/api/push/renew', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old, endpoint: fresh.endpoint, keys }) });
})().catch(() => undefined)));
