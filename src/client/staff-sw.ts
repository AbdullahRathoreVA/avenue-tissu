// The staff app's service worker, served as /equipe/sw.js (scope /equipe/ only: the shop, the back office and the TV
// are not touched). It does three things and keeps no copy of any page:
// - a push arrives (it carries no data): ask the server for a one-line summary with this phone's subscription
//   address, show it as one notification (a newer one replaces it), and tell open copies of the app to refresh;
// - a tap on the notification opens the app, or brings an open one to the front;
// - the browser renews a subscription: the old address vouches for the new one.
// The build replaces __VERSION__ with the site version, so each release updates this worker.
type Note = { title: string; body: string; url: string };
type PushSub = { endpoint: string; options?: unknown };
type Win = { url: string; focus(): Promise<unknown>; navigate?(u: string): Promise<unknown>; postMessage(m: unknown): void };
type SW = {
  addEventListener(type: string, fn: (e: { waitUntil(p: Promise<unknown>): void; notification?: { close(): void; data?: { url?: string } }; oldSubscription?: PushSub | null; newSubscription?: PushSub | null }) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void>; matchAll(o: { type: string; includeUncontrolled: boolean }): Promise<Win[]>; openWindow(u: string): Promise<unknown> };
  registration: { scope: string; showNotification(title: string, o: Record<string, unknown>): Promise<void>; pushManager: { getSubscription(): Promise<PushSub | null>; subscribe(o: unknown): Promise<PushSub> } };
};
const sw = self as unknown as SW;
const VERSION = '__VERSION__';
const lang = () => ((self as unknown as { navigator?: { language?: string } }).navigator?.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en';

sw.addEventListener('install', e => e.waitUntil(sw.skipWaiting()));
sw.addEventListener('activate', e => e.waitUntil(sw.clients.claim()));

async function summary(): Promise<Note> {
  const fallback: Note = { title: 'Avenue Tissu', body: lang() === 'fr' ? 'Du nouveau dans l’atelier.' : 'Something new in the workshop.', url: '/equipe/' };
  try {
    const sub = await sw.registration.pushManager.getSubscription();
    if (!sub) return fallback;
    const r = await fetch('/api/staff/alert', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sw-version': VERSION }, body: JSON.stringify({ endpoint: sub.endpoint, lang: lang() }) });
    if (!r.ok) return fallback;
    const j = await r.json() as Partial<Note>;
    return { title: String(j.title || fallback.title).slice(0, 80), body: String(j.body || fallback.body).slice(0, 200), url: String(j.url || '/equipe/').startsWith('/equipe/') ? String(j.url || '/equipe/') : '/equipe/' };
  } catch { return fallback; }
}
sw.addEventListener('push', e => e.waitUntil((async () => {
  const n = await summary();
  for (const c of await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'refresh' });
  // a notification must always be shown for a push (the browser requires it): the newest replaces the previous one
  await sw.registration.showNotification(n.title, { body: n.body, tag: 'avenuetissu-workshop', renotify: true, icon: '/brand/icon-192.png', lang: lang(), data: { url: n.url } });
})()));
sw.addEventListener('notificationclick', e => {
  e.notification?.close();
  const url = e.notification?.data?.url || '/equipe/';
  e.waitUntil((async () => {
    const open = (await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname.startsWith('/equipe/'));
    if (open) { open.postMessage({ type: 'refresh' }); return open.focus(); }
    return sw.clients.openWindow(url);
  })());
});
sw.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const old = e.oldSubscription?.endpoint;
  const fresh = e.newSubscription || (e.oldSubscription?.options ? await sw.registration.pushManager.subscribe(e.oldSubscription.options) : null);
  if (old && fresh) await fetch('/api/staff/push/renew', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ old, endpoint: fresh.endpoint }) });
})().catch(() => undefined)));
