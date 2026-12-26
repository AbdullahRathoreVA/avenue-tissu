// Staff, PINs and TV screen (owner only, with the owner session opened at sign-in: no key is typed here).
// TV display first: one button makes a TV link (https://<shop>/display/K7Q4-M2XP, typed once into the TV's browser,
// or opened from its QR code); the TV then runs by itself. Links can be shown again later or revoked; a TV that cannot
// type an address shows a 6-digit code at /display instead. Then the staff: each person gets a personal 6-digit code
// (shown once, with a ready "sign-in card" to paste into WhatsApp), signs in on their phone in the staff app
// (/equipe/, 30 days on that phone) and can turn on alerts there. The Overview has the same "Add a staff member" form.
import { esc, pill, table } from './admin-ui.ts';
import type { Page } from './admin.ts';
import { api } from './live.ts';
import { locale, alang } from './admin-i18n.ts';
import { failure, signInAgain } from './admin-session.ts';
import { displayUrl, groupLink } from '../core/display.ts';
import { qrSvg } from '../core/qr.ts';
import { pairer, screenState, follow, FOLLOW_CODE_MS, FOLLOW_LINK_MS, type PairAnswer } from './tv-pair.ts';

/** Owner calls: the server session cookie only (a staff code left on this device is not sent). */
const call = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, true);
type Staff = { id: string; name: string; role: string; created_at: string; last_login: string | null; phones?: number };
type Screen = { id: string; name: string; created_at: string; last_seen: string | null; revoked_at: string | null; has_link: number };
const ROLE: Record<string, string> = { staff: 'Workshop · orders', operations: 'Operations · stock, suppliers, accounts' };
// the staff table shows the short name; the full description is in its tooltip and in "What each role can see"
const ROLE_SHORT: Record<string, string> = { staff: 'Workshop', operations: 'Operations' };
export const TEAM_TITLE = 'Staff, PINs and TV screen';

/** What each role can see, in plain words (the same as the Help guide). */
export const rolesHelp = () => `<ul class="roles-list">
<li><b>Owner</b><span>Every page, including AI chats, Leads and quotes, Client reviews, Visitors and analytics, and staff codes. Signs in with the owner code.</span></li>
<li><b>Operations</b><span>Workshop, products, stock, orders, suppliers, purchases, monthly accounts and reports. Not the chats, leads or staff codes.</span></li>
<li><b>Workshop staff</b><span>Workshop (live), orders, inventory and Help: the orders to cut, pack and ship, with their tickets.</span></li>
<li><b>TV screen</b><span>The order boxes only: no e-mail, phone, street or payment.</span></li></ul>`;
const roleSelect = () => `<label class="f"><span>Role</span><select name="role"><option value="staff">${ROLE.staff}</option><option value="operations">${ROLE.operations}</option></select></label>`;

/** The text a staff member receives: the app's address and their code (in the language the back office is shown in). */
export function signInCard(name: string, pin: string, origin = location.origin, lang = alang()) {
  const code = `${pin.slice(0, 3)} ${pin.slice(3)}`, app = `${origin}/equipe/`;
  return lang === 'fr'
    ? `Avenue Tissu · Atelier\nBonjour ${name}, voici ton accès à l’application de l’atelier.\n1. Sur ton téléphone, ouvre : ${app}\n2. Connecte-toi avec ton code personnel : ${code}\n3. Ajoute-la à l’écran d’accueil, puis active les alertes dans le menu ☰ (iPhone : Partager, puis « Sur l’écran d’accueil », iOS 16.4 ou plus récent).\nCe code est personnel : ne le donne à personne. Ton téléphone reste connecté 30 jours.`
    : `Avenue Tissu · Workshop\nHello ${name}, here is your access to the workshop app.\n1. On your phone, open: ${app}\n2. Sign in with your personal code: ${code}\n3. Add it to your Home Screen, then turn on alerts in the ☰ menu (iPhone: Share, then Add to Home Screen, iOS 16.4 or later).\nThis code is personal: do not share it. Your phone stays signed in for 30 days.`;
}
const copy = async (text: string, said: Element) => {
  try { await navigator.clipboard.writeText(text); said.textContent = 'Copied.'; }
  catch { said.textContent = 'Select the text and copy it by hand.'; }
};
/** A new code, shown once, with the sign-in card to paste into WhatsApp (or share from a phone). */
export function pinBox(out: Element, name: string, pin: string) {
  const card = signInCard(name, pin);
  out.innerHTML = `<div class="pinbox"><p>Code for <b data-no-tr>${esc(name)}</b></p><p class="pin" data-no-tr>${esc(pin.slice(0, 3))} ${esc(pin.slice(3))}</p>
<details class="signin-card"><summary>Sign-in card for WhatsApp</summary><textarea readonly rows="7" data-card data-no-tr aria-label="Sign-in card text">${esc(card)}</textarea></details>
<p class="actions"><button type="button" class="btn ghost sm" data-copy-pin>Copy the code</button><button type="button" class="btn sm" data-copy-card>Copy the sign-in card</button>${typeof navigator.share === 'function' ? '<button type="button" class="btn ghost sm" data-share-card>Share…</button>' : ''}<span class="muted small" data-copied aria-live="polite"></span></p>
<p class="muted small">Give it to this person only: it is not shown again. A new code replaces it and signs their phone out.</p></div>`;
  const said = out.querySelector('[data-copied]')!;
  out.querySelector('[data-copy-pin]')!.addEventListener('click', () => void copy(pin, said));
  out.querySelector('[data-copy-card]')!.addEventListener('click', () => void copy(card, said));
  out.querySelector('[data-share-card]')?.addEventListener('click', () => { void navigator.share({ text: card }).catch(() => null); });
}
async function createStaff(form: HTMLFormElement, out: Element) {
  const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim(), role = (form.elements.namedItem('role') as HTMLSelectElement).value;
  if (!name) return false;
  const button = form.querySelector<HTMLButtonElement>('button:not([type=button])');
  if (button) button.disabled = true;
  try { const s = await call<{ name: string; pin: string }>('/api/admin/staff', { method: 'POST', body: { name, role } }); pinBox(out, s.name, s.pin); form.reset(); return true; }
  catch (err) { out.innerHTML = failure(err, 'The code could not be created. Try again.'); return false; }
  finally { if (button) button.disabled = false; }
}

/** The Overview card: add a staff member in one step. */
export function staffCard(box: HTMLElement, liveOwner: boolean) {
  box.innerHTML = `<section class="panel staff-card"><h2>Add a staff member</h2>
${liveOwner ? `<p class="muted">Type the name and choose the role: a personal 6-digit code is made and shown once, with a sign-in card to send. The name then shows at the top when they sign in.</p>
<form class="form" data-staff-quick><div class="cols"><label class="f"><span>Name</span><input name="name" maxlength="40" required autocomplete="off"></label>${roleSelect()}</div>
<p class="actions"><button class="btn">Create the code</button><a class="btn ghost" href="#/team">${esc(TEAM_TITLE)}</a></p></form><div data-pin aria-live="polite"></div>
<details class="roles"><summary>What each role can see</summary>${rolesHelp()}</details>` : signInAgain('owner')}</section>`;
  box.querySelector<HTMLFormElement>('[data-staff-quick]')?.addEventListener('submit', e => { e.preventDefault(); void createStaff(e.target as HTMLFormElement, box.querySelector('[data-pin]')!); });
}

/** A TV link with its QR code, Copy and Open. */
function linkCard(out: Element, name: string, code: string, fresh: boolean) {
  const url = displayUrl(location.origin, code), [host] = url.split('/display/');
  out.innerHTML = `<div class="tv-link"><div class="tv-qr">${qrSvg(url, { px: 168, label: 'QR code of the TV link' })}</div><div class="tv-link-text">
<p class="muted small">${fresh ? 'TV link made for' : 'TV link of'} <b data-no-tr>${esc(name)}</b></p>
<p class="tv-url" data-no-tr><span>${esc(host)}/display/</span><b>${esc(groupLink(code))}</b></p>
<p class="actions"><button type="button" class="btn sm" data-copy-link>Copy the link</button><a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">Open it here ↗</a><span class="muted small" data-copied aria-live="polite"></span></p>
<ol class="tv-steps"><li>On the TV, open its web browser and type this address (or scan the QR code on a tablet).</li><li>The orders appear by themselves: nothing to tick or press. A remote key or a mouse shows the buttons (sound, full screen) for 5 seconds.</li><li>It updates every 10 seconds, uses the TV's own time and language, and reloads itself every night at about 4:00.</li></ol>
<p class="muted small">Anyone with this link sees the orders screen (never an e-mail, phone, street or payment): give it only to the workshop. Revoke it below at any time.</p></div></div>`;
  out.querySelector('[data-copy-link]')!.addEventListener('click', () => void copy(url, out.querySelector('[data-copied]')!));
}

export function team(liveOwner: boolean, real = false): Page {
  if (!liveOwner) return { title: TEAM_TITLE, html: signInAgain('owner') };
  const origin = location.origin, fr = alang() === 'fr';
  // the owner's order of 5 Dec 2026: the TV shows a code and says « type this code »: the box for it comes first and is
  // always open (it was folded at the bottom, and he could not find it); the server reads only the digits (« 336 248 », « 336-248 »)
  return { title: TEAM_TITLE, html: `<section class="panel tv-panel"><h2>TV display</h2>
<div class="tv-pair" id="tv-code"><h3>Link a TV with its code</h3><p>On the TV, open <b data-no-tr>${esc(origin)}/display</b>: it shows a 6-digit code. Type it here.</p>
<form class="form" data-pair><div class="cols"><label class="f tv-code"><span>Code shown on the TV</span><input name="code" inputmode="numeric" maxlength="9" required autocomplete="off" enterkeyhint="go"></label><label class="f"><span>Screen name</span><input name="name" maxlength="40" value="${fr ? 'Télé de l’atelier' : 'Workshop TV'}"></label></div><p class="actions"><button class="btn">Link the TV</button></p></form><div data-pair-out aria-live="polite"></div></div>
<h3>Or create a TV link</h3>
<p class="muted">One link for each TV: paste it into the TV's browser and the orders show by themselves, in big boxes the whole workshop can read. It never shows an e-mail, phone, street or payment.</p>
<form class="inline" data-link><label class="f"><span>Screen name</span><input name="name" maxlength="40" value="${fr ? 'Télé de l’atelier' : 'Workshop TV'}" autocomplete="off"></label><button class="btn">Create a TV link</button></form>
<div data-link-out aria-live="polite"></div>
<h3>Your TV links</h3><div data-screen-list><p class="muted">Loading…</p></div>
${real ? '' : `<h3>Try it</h3><p class="actions"><button type="button" class="btn ghost" data-test>Send a test order to the screens</button><a class="btn ghost" href="/display/#demo" target="_blank" rel="noopener">Open the screen with sample orders ↗</a></p>`}<p class="muted small" data-test-out aria-live="polite"></p></section>
<div class="grid2"><section class="panel"><h2>Staff and their codes</h2><p class="muted">Each person signs in with their own 6-digit code; their name then shows at the top. Codes are stored scrambled and shown only once, with a sign-in card to send by WhatsApp.</p>
<form class="form" data-staff><div class="cols"><label class="f"><span>Name</span><input name="name" maxlength="40" required autocomplete="off"></label>${roleSelect()}</div><p class="actions"><button class="btn">Create the code</button></p></form>
<div data-pin aria-live="polite"></div><div data-staff-list><p class="muted">Loading…</p></div></section>
<section class="panel"><h2>The staff app on their phone</h2><p>Staff open <a href="/equipe/" target="_blank" rel="noopener" data-no-tr>${esc(origin)}/equipe/</a> on their phone and sign in with their code. The phone stays signed in for 30 days; a new code or removing the person signs it out at once.</p>
<ul class="tick-list"><li>The live orders, made for one hand: to cut, cutting, ready, shipped, with the big button that moves an order along and its ticket.</li><li>Add to Home Screen: it then opens like an app.</li><li>Alerts on the phone for new orders and status changes. An alert says only the length and the fabric, never a customer's name or address.</li><li>iPhone: alerts need iOS 16.4 or later and the app added to the Home Screen first (Share, then Add to Home Screen).</li></ul>
<h3>What each role can see</h3>${rolesHelp()}</section></div>`,
    bind: r => {
      const when = (iso: string | null) => iso ? new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—';
      const UNKNOWN = '<p class="flash bad">Unknown or expired code: check the code on the TV (it changes every 10 minutes).</p>';
      const fail = (e: unknown) => (e as { status?: number }).status === 404 ? UNKNOWN : failure(e);
      let screens: Screen[] = [];
      // screens linked with their code on this page: « linked » until their TV's first call makes them « on air »
      const fresh = new Set<string>();
      let stopFollow = () => {};
      const loadStaff = async () => {
        const el = r.querySelector('[data-staff-list]')!;
        try {
          const { staff } = await call<{ staff: Staff[] }>('/api/admin/staff');
          el.innerHTML = table([{ h: 'Name' }, { h: 'Role' }, { h: 'Created' }, { h: 'Last sign-in' }, { h: 'Phone alerts' }, { h: '' }], staff.map(s => [`<span data-no-tr>${esc(s.name)}</span>`, `<span title="${esc(ROLE[s.role] || s.role)}">${esc(ROLE_SHORT[s.role] || s.role)}</span>`, esc(when(s.created_at)), esc(when(s.last_login)),
            s.phones ? pill(s.phones > 1 ? `alerts on ${s.phones} phones` : 'alerts on 1 phone', 'ok') : pill('alerts off', 'muted'),
            `<span class="avail"><button type="button" class="btn ghost sm" data-newpin="${s.id}" data-name="${esc(s.name)}">New code</button><button type="button" class="btn ghost sm bad" data-rm="${s.id}" data-name="${esc(s.name)}">Remove</button></span>`]), 'No staff code yet.');
        } catch (e) { el.innerHTML = failure(e); }
      };
      const state = (s: Screen) => { const [label, kind] = screenState(s, Date.now(), fresh.has(s.id)); return pill(label, kind); };
      const loadScreens = async (): Promise<Screen[] | null> => {
        const el = r.querySelector('[data-screen-list]')!;
        try {
          ({ screens } = await call<{ screens: Screen[] }>('/api/admin/screens'));
          el.innerHTML = table([{ h: 'Screen' }, { h: 'Linked' }, { h: 'Last seen' }, { h: 'State' }, { h: '' }], screens.map(s => [`<span data-no-tr>${esc(s.name)}</span>`, esc(when(s.created_at)), esc(when(s.last_seen)), state(s),
            s.revoked_at ? '' : `<span class="avail">${s.has_link ? `<button type="button" class="btn ghost sm" data-reveal="${s.id}">Show the link</button>` : ''}<button type="button" class="btn ghost sm bad" data-revoke="${s.id}" data-name="${esc(s.name)}">Revoke</button></span>`]), 'No TV linked yet.');
          return screens;
        } catch (e) { el.innerHTML = fail(e); return null; }
      };
      // the list is read again by itself until the screen just linked is on air (or the page was left)
      const followScreen = (id: string, steps: number[]) => {
        stopFollow();
        stopFollow = follow(async () => {
          if (!r.isConnected) return true;
          const list = await loadScreens(), s = list?.find(x => x.id === id);
          return !!list && (!s || !!s.revoked_at || screenState(s, Date.now())[1] === 'ok');
        }, steps);
      };
      r.querySelector<HTMLFormElement>('[data-staff]')!.addEventListener('submit', async e => { e.preventDefault(); if (await createStaff(e.target as HTMLFormElement, r.querySelector('[data-pin]')!)) void loadStaff(); });
      const pairForm = r.querySelector<HTMLFormElement>('[data-pair]')!;
      const pairing = pairer((code, name) => call<PairAnswer>('/api/admin/screens/pair', { method: 'POST', body: { code, name } }));
      pairForm.addEventListener('submit', async e => {
        e.preventDefault();
        // one request at a time: Enter or a second click while it runs does nothing (a double click used to end in
        // « Unknown or expired code » after the TV was linked)
        if (pairing.busy()) return;
        const out = r.querySelector('[data-pair-out]')!, code = pairForm.elements.namedItem('code') as HTMLInputElement, b = pairForm.querySelector('button')!;
        b.disabled = true;
        const res = await pairing.submit(code.value, (pairForm.elements.namedItem('name') as HTMLInputElement).value);
        b.disabled = false;
        if (!res) return;
        if (res.kind === 'ok' || res.kind === 'again') {
          out.innerHTML = '<p class="flash ok">TV linked: it starts showing the orders within a few seconds.</p>'; code.value = '';
          if (res.kind === 'ok' && res.id) { fresh.add(res.id); followScreen(res.id, FOLLOW_CODE_MS); }
          void loadScreens();
        } else out.innerHTML = res.kind === 'unknown' ? UNKNOWN : failure(res.err);
      });
      r.querySelector<HTMLFormElement>('[data-link]')!.addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target as HTMLFormElement, out = r.querySelector('[data-link-out]')!, name = (f.elements.namedItem('name') as HTMLInputElement).value.trim();
        const b = f.querySelector('button')!; b.disabled = true;
        try { const s = await call<{ id: string; link: string }>('/api/admin/screens', { method: 'POST', body: { name } }); linkCard(out, name || TEAM_TITLE, s.link, true); void loadScreens(); followScreen(s.id, FOLLOW_LINK_MS); }
        catch (err) { out.innerHTML = fail(err); }
        finally { b.disabled = false; }
      });
      r.addEventListener('click', async e => {
        const el = e.target as HTMLElement;
        const np = el.closest<HTMLElement>('[data-newpin]'), rm = el.closest<HTMLElement>('[data-rm]'), rv = el.closest<HTMLElement>('[data-revoke]'), show = el.closest<HTMLElement>('[data-reveal]');
        try {
          if (show) {
            const s = screens.find(x => x.id === show.dataset.reveal), out = r.querySelector('[data-link-out]')!;
            const { link } = await call<{ link: string }>(`/api/admin/screens/${show.dataset.reveal}/link`);
            linkCard(out, s?.name || '', link, false); out.scrollIntoView({ block: 'nearest' });
          }
          if (np && confirm(`Give ${np.dataset.name} a new code? The old one stops working at once and their phone is signed out.`)) { const j = await call<{ pin: string }>(`/api/admin/staff/${np.dataset.newpin}/pin`, { method: 'POST', body: {} }); pinBox(r.querySelector('[data-pin]')!, np.dataset.name!, j.pin); r.querySelector('[data-pin]')!.scrollIntoView({ block: 'nearest' }); void loadStaff(); }
          if (rm && confirm(`Remove ${rm.dataset.name}? Their code stops working at once and alerts on their phone stop.`)) { await call(`/api/admin/staff/${rm.dataset.rm}`, { method: 'DELETE' }); void loadStaff(); }
          if (rv && confirm(`Revoke the screen “${rv.dataset.name}”? It stops at its next refresh and its link no longer works.`)) { await call(`/api/admin/screens/${rv.dataset.revoke}`, { method: 'DELETE' }); r.querySelector('[data-link-out]')!.innerHTML = ''; void loadScreens(); }
          if (el.closest('[data-test]')) { await call('/api/admin/screens/test', { method: 'POST', body: {} }); r.querySelector('[data-test-out]')!.textContent = 'Test order sent: it appears on the screens within 10 seconds.'; }
        } catch (err) { r.querySelector('[data-test-out]')!.innerHTML = (err as { status?: number }).status === 410 ? '<p class="flash bad">This link can no longer be shown (the owner key changed): revoke it and create a new one.</p>' : fail(err); }
      });
      void loadStaff(); void loadScreens();
    } };
}
