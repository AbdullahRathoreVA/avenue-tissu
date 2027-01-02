// « Notifications de commandes sur ce téléphone »: the back office's card where each signed-in person (owner code or staff
// PIN) switches the order notifications on for the device in hand, sees the devices that receive them (name, added on),
// removes one and sends a test. The Worker sends them (worker/team-push.ts); the service worker /admin/sw.js shows them
// (client/admin-sw.ts). On an iPhone, Web Push needs iOS 16.4 or later and the back office opened from the Home Screen
// (the manifest /admin/manifest.webmanifest), so an iPhone in Safari gets a short hint instead of the switch.
// The card is written in both languages here (loc) and marked data-no-tr, like Payments.
import { esc, pill } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';
import { api } from './live.ts';

type Device = { id: string; name: string; person: string; created_at: string; last_ok: string | null; fails: number; mine: boolean; endpoint?: string; mute?: string };
type Fail = { at: string; event: string; device: string | null; outcome: string; detail: string };
type State = { key: string | null; me: { kind: 'owner' } | { kind: 'staff'; name: string }; devices: Device[]; failures?: Fail[] };
const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
export const PUSH_TITLE_EN = 'Notifications on this phone', PUSH_TITLE_FR = 'Notifications sur ce téléphone';
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const pushable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const keyBytes = (b64: string) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
const day = (iso: string) => { try { return new Date(iso).toLocaleDateString(alang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return iso.slice(0, 10); } };
const time = (iso: string) => { try { return new Date(iso).toLocaleString(alang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return iso; } };
/** A readable name for this device, from its browser (« iPhone · Safari »), which the person can change before switching on. */
export function deviceName(ua = navigator.userAgent): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /EdgA?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, br].filter(Boolean).join(' · ') || 'Appareil';
}
let reg: ServiceWorkerRegistration | null = null;
async function registration() {
  if (reg) return reg;
  reg = await navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' });
  await navigator.serviceWorker.ready;
  return reg;
}
async function subscription() { try { return pushable() ? await (await registration()).pushManager.getSubscription() : null; } catch { return null; } }

/** Draws the card into `box` and wires it. `owner`: the owner session (cookie), else the staff member's token. */
export async function pushCard(box: HTMLElement, owner: boolean): Promise<void> {
  const call = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, owner);
  const head = `<h2>${loc(PUSH_TITLE_EN, PUSH_TITLE_FR)}</h2>`;
  box.classList.add('panel', 'push-card'); box.dataset.noTr = ''; box.setAttribute('data-push-card', '');
  let st: State;
  try { st = await call<State>('/api/push'); }
  catch (e) { box.innerHTML = `${head}<p class="flash bad">${(e as { status?: number }).status === 401 ? loc('Sign in again to manage notifications.', 'Reconnectez-vous pour gérer les notifications.') : loc('No connection to the server.', 'Pas de connexion au serveur.')}</p>`; return; }
  const sub = await subscription(), here = sub ? st.devices.find(d => d.mine && d.endpoint === sub.endpoint) : undefined;
  const iosHint = `<div class="push-ios" role="note"><p><b>${loc('On an iPhone', 'Sur iPhone')}</b> (${loc('iOS 16.4 or later', 'iOS 16.4 ou plus récent')}) : ${loc('in Safari, tap the Share button, then « Add to Home Screen ». Open the back office from the Home Screen, sign in again, then switch the notifications on there.', 'dans Safari, touchez le bouton Partager, puis « Sur l’écran d’accueil ». Ouvrez le back-office depuis l’écran d’accueil, reconnectez-vous, puis activez les notifications à cet endroit.')}</p></div>`;
  const KINDS = [['visit', loc('Every visit to the shop (town, country, page; at most 20 an hour)', 'Chaque visite de la boutique (ville, pays, page ; 20 par heure au plus)')], ['chat', loc('Every conversation with Lina (the chat itself)', 'Chaque conversation avec Lina (le texte lui-même)')]] as const;
  const kinds = here && st.me.kind === 'owner' ? `<fieldset class="push-kinds"><legend>${loc('Also on this device', 'Aussi sur cet appareil')}</legend>${KINDS.map(([k, t]) => `<label class="chk"><input type="checkbox" data-push-kind="${k}"${(here.mute || '').split(',').includes(k) ? '' : ' checked'}> <span>${t}</span></label>`).join('')}</fieldset>` : '';
  let control = '';
  if (!pushable()) control = isIos() && !standalone() ? iosHint : `<p class="muted">${loc('This browser cannot show notifications. Use Chrome on Android, or the back office added to the Home Screen of an iPhone (iOS 16.4 or later).', 'Ce navigateur ne peut pas afficher de notifications. Utilisez Chrome sur Android, ou le back-office ajouté à l’écran d’accueil d’un iPhone (iOS 16.4 ou plus récent).')}</p>`;
  else if (!st.key) control = `<p class="flash bad">${loc('Notifications are not set up on the server yet (the two VAPID keys, docs/GO_LIVE.md).', 'Les notifications ne sont pas encore installées sur le serveur (les deux clés VAPID, docs/GO_LIVE.md).')}</p>`;
  else if (Notification.permission === 'denied') control = `<p class="flash bad">${loc('Notifications are blocked for this site on this device. Allow them in the browser or phone settings, then come back.', 'Les notifications sont bloquées pour ce site sur cet appareil. Autorisez-les dans les réglages du navigateur ou du téléphone, puis revenez.')}</p>`;
  else control = `<label class="push-switch"><input type="checkbox" role="switch" data-push-switch${here ? ' checked' : ''}> <span>${loc(PUSH_TITLE_EN, PUSH_TITLE_FR)}</span></label>
${here ? `<p class="muted small">${loc('On for this device', 'Activées sur cet appareil')} : <b>${esc(here.name)}</b></p><p class="actions"><button type="button" class="btn ghost sm" data-push-test>${loc('Send a test notification', 'Envoyer une notification d’essai')}</button></p>${kinds}`
  : `<label class="f push-name"><span>${loc('Name of this device', 'Nom de cet appareil')}</span><input data-push-name maxlength="60" value="${esc(deviceName())}"></label>`}
${isIos() && !standalone() ? iosHint : ''}`;
  const person = (d: Device) => d.person === 'owner' ? loc('Owner', 'Propriétaire') : d.person;
  const devices = st.devices.length ? `<ul class="push-devices">${st.devices.map(d => `<li><span><b>${esc(d.name)}</b>${here?.id === d.id ? ` ${pill(loc('This device', 'Cet appareil'), 'ok')}` : ''}<small>${st.me.kind === 'owner' ? `${esc(person(d))} · ` : ''}${loc('added on', 'ajouté le')} ${esc(day(d.created_at))}${d.fails ? ` · ${pill(loc(`${d.fails} failed`, `${d.fails} échec(s)`), 'warn')}` : ''}</small></span><button type="button" class="link" data-push-remove="${esc(d.id)}" aria-label="${esc(loc('Remove', 'Retirer'))} : ${esc(d.name)}">${loc('Remove', 'Retirer')}</button></li>`).join('')}</ul>`
    : `<p class="muted">${loc('No device receives them yet.', 'Aucun appareil ne les reçoit pour l’instant.')}</p>`;
  const fails = st.failures?.length ? `<details class="push-log"><summary>${loc('Recent sending problems', 'Problèmes d’envoi récents')} (${st.failures.length})</summary><ul>${st.failures.map(f => `<li><span class="muted">${esc(time(f.at))}</span> · ${esc(f.device || '—')} · ${esc(f.outcome === 'removed' ? loc('removed', 'retiré') : loc('failed', 'échec'))}<br><small>${esc(f.event)} · ${esc(f.detail)}</small></li>`).join('')}</ul></details>` : '';
  box.innerHTML = `${head}<p class="muted">${loc('Every new paid order and order request: the number, the total and the number of articles, never a customer’s name or address. For the owner also: every visit to the shop, every conversation with Lina, a visitor asking for a person, a visitor who keeps one fabric in view for 30 seconds (at most 6 an hour) and every milestone of visits and page views (1,000, 10,000, 100,000 and on). A tap opens the order, the conversation or the live visitors. Your own visits, on a device signed in here, never ring.', 'Chaque nouvelle commande payée et chaque demande de commande : le numéro, le total et le nombre d’articles, jamais le nom ni l’adresse d’un client. Pour le propriétaire aussi : chaque visite de la boutique, chaque conversation avec Lina, un visiteur qui demande une personne, un visiteur qui regarde un tissu 30 secondes (6 par heure au plus) et chaque palier de visites et de pages vues (1 000, 10 000, 100 000 et au-delà). Un appui ouvre la commande, la conversation ou les visiteurs en direct. Vos propres visites, sur un appareil connecté ici, ne sonnent jamais.')}</p>
${control}
<h3>${st.me.kind === 'owner' ? loc('Devices of the team that receive them', 'Appareils de l’équipe qui les reçoivent') : loc('Your devices that receive them', 'Vos appareils qui les reçoivent')}</h3>${devices}${fails}<p class="small" data-push-out role="status"></p>`;
  const out = (t: string) => { const o = box.querySelector<HTMLElement>('[data-push-out]'); if (o) o.textContent = t; };
  const redraw = (said = '') => pushCard(box, owner).then(() => { if (said) out(said); });
  box.querySelector<HTMLInputElement>('[data-push-switch]')?.addEventListener('change', async e => {
    const sw = e.target as HTMLInputElement;
    sw.disabled = true;
    try {
      if (sw.checked) {
        if (await Notification.requestPermission() !== 'granted') { sw.checked = false; sw.disabled = false; out(loc('Notifications were not allowed on this device.', 'Les notifications n’ont pas été autorisées sur cet appareil.')); return; }
        const r = await registration();
        const s = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(st.key!) });
        const name = box.querySelector<HTMLInputElement>('[data-push-name]')?.value.trim() || deviceName();
        await call('/api/push', { method: 'POST', body: { endpoint: s.endpoint, keys: s.toJSON().keys, name } });
        await redraw(loc('Switched on. New orders now reach this device.', 'Activées. Les nouvelles commandes arrivent maintenant sur cet appareil.'));
      } else {
        const s = await subscription();
        if (s) { await call('/api/push', { method: 'DELETE', body: { endpoint: s.endpoint } }).catch(() => undefined); await s.unsubscribe().catch(() => false); }
        await redraw(loc('Switched off on this device.', 'Désactivées sur cet appareil.'));
      }
    } catch { sw.checked = !sw.checked; sw.disabled = false; out(loc('That did not go through. Check the connection and try again.', 'Cela n’a pas abouti. Vérifiez la connexion et réessayez.')); }
  });
  box.querySelectorAll<HTMLInputElement>('[data-push-kind]').forEach(c => c.addEventListener('change', async () => {
    const s = await subscription(), on = (k: string) => box.querySelector<HTMLInputElement>(`[data-push-kind="${k}"]`)?.checked !== false;
    c.disabled = true;
    try { if (!s) throw new Error('no subscription'); await call('/api/push/prefs', { method: 'POST', body: { endpoint: s.endpoint, visit: on('visit'), chat: on('chat') } }); out(loc('Saved for this device.', 'Enregistré pour cet appareil.')); }
    catch { c.checked = !c.checked; out(loc('That did not go through. Check the connection and try again.', 'Cela n’a pas abouti. Vérifiez la connexion et réessayez.')); }
    c.disabled = false;
  }));
  box.querySelector<HTMLButtonElement>('[data-push-test]')?.addEventListener('click', async e => {
    const b = e.target as HTMLButtonElement, s = await subscription();
    if (!s) return;
    b.disabled = true;
    try { await call('/api/push/test', { method: 'POST', body: { endpoint: s.endpoint } }); out(loc('Test sent: it shows within a few seconds.', 'Essai envoyé : il s’affiche dans quelques secondes.')); }
    catch (err) { out((err as { status?: number }).status === 410 ? loc('This device no longer receives notifications: switch them on again.', 'Cet appareil ne reçoit plus les notifications : réactivez-les.') : loc('The test could not be sent.', 'L’essai n’a pas pu être envoyé.')); if ((err as { status?: number }).status === 410) await redraw(); }
    b.disabled = false;
  });
  box.querySelectorAll<HTMLButtonElement>('[data-push-remove]').forEach(b => b.addEventListener('click', async () => {
    const d = st.devices.find(x => x.id === b.dataset.pushRemove);
    if (!d || !confirm(loc(`Stop the notifications on « ${d.name} »?`, `Arrêter les notifications sur « ${d.name} » ?`))) return;
    b.disabled = true;
    try {
      await call(`/api/push/devices/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
      if (here?.id === d.id) await (await subscription())?.unsubscribe().catch(() => false);
      await redraw(loc('Removed.', 'Retiré.'));
    } catch { b.disabled = false; out(loc('That did not go through. Check the connection and try again.', 'Cela n’a pas abouti. Vérifiez la connexion et réessayez.')); }
  }));
}

/** A tap on a notification while the back office is open: go to that order (the service worker posts its address). */
export function followNotifications() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data as { type?: string; url?: string } | null;
    if (d?.type === 'open' && typeof d.url === 'string' && d.url.startsWith('/admin/')) { const h = d.url.slice('/admin/'.length) || '#/'; if (location.hash !== h) location.hash = h; else dispatchEvent(new HashChangeEvent('hashchange')); }
  });
}
