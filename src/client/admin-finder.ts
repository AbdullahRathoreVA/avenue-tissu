// The Lead finder: real businesses that may buy clothing fabric near a place, from OpenStreetMap (src/worker/finder.ts).
// The owner checks each result and either saves it as a lead (the lead then has a ready first message) or marks it
// Not relevant. A search can also be kept for the daily finder, which looks again every morning and keeps only new
// businesses for review. Nothing is ever sent to anyone from here.
import { api } from './live.ts';
import { esc, pill } from './admin-ui.ts';
import type { Page } from './admin.ts';
import { failure, signInAgain } from './admin-session.ts';
import { countryName, flag } from './admin-visitors.ts';
import { day } from './admin-crm.ts';
import * as C from '../core/crm.ts';

type Cand = C.Candidate & { status: 'new' | 'seen' | 'saved' | 'dismissed'; lead: string; map: string; rule: C.ProspectRule };
type Search = { id: string; label: string; city: string; country: string; radius: number; kinds: C.FinderKind[]; active: boolean; created: string; lastRun: string; lastNew: number; lastError: string };
type Overview = { kinds: { id: C.FinderKind; label: string }[]; defaults: C.FinderKind[]; places: string[]; radii: number[]; searches: Search[]; waiting: Cand[]; counts: Record<string, number>; today: { used: number; max: number }; maxSaved: number };
type Result = { where: { label: string; city: string; country: string }; radius: number; source: 'overpass' | 'nominatim'; results: Cand[]; saved: Search | null; saveError: string };
const P = '/api/admin/crm/finder';
const RULE_SHORT: Record<C.ProspectRule, string> = { ok: 'You may write to them about fabric for their work.', impersonal_only: 'Belgium: write only to a general address (such as “info” or “contact”).', blocked: 'No e-mail or WhatsApp without their consent: call or visit.', unknown: 'Check this country’s rules before writing first.' };

function card(c: Cand) {
  const addr = [c.address, [c.postcode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const has = [c.email ? pill('E-mail', 'ok') : '', c.phone ? pill('Phone', 'ok') : '', c.website ? pill('Website', 'ok') : ''].join('') || pill('No contact on the map', 'muted');
  const act = c.status === 'saved'
    ? `${pill('Saved as lead', 'ok')} <a class="btn sm" href="#/crm/${esc(c.lead)}">Open the lead</a>`
    : c.status === 'dismissed'
      ? `${pill('Not relevant', 'muted')} <button type="button" class="btn ghost sm" data-act="restore">Undo</button>`
      : `<button type="button" class="btn sm" data-act="save">Save as lead</button><button type="button" class="btn ghost sm" data-act="dismiss">Not relevant</button>`;
  return `<article class="cand${c.status === 'dismissed' ? ' is-off' : ''}" data-osm="${esc(c.osm)}">
<div class="cand-main"><h3><span data-no-tr>${esc(c.name)}</span> ${pill(C.FINDER_KINDS[c.kind]?.label || c.kind, 'info')}</h3>
${addr || c.country ? `<p class="cand-addr">${c.country ? flag(c.country) : ''}<span data-no-tr>${esc(addr || countryName(c.country))}</span></p>` : ''}
<p class="cand-reach">${has}</p>${c.rule === 'ok' ? '' : `<p class="rule small rule-${c.rule}">${esc(RULE_SHORT[c.rule])}</p>`}</div>
<p class="actions cand-act">${act}${c.map ? `<a href="${esc(c.map)}" target="_blank" rel="noopener">Map record</a>` : ''}${c.website ? `<a href="${esc(c.website)}" target="_blank" rel="noopener noreferrer">Website</a>` : ''}</p></article>`;
}
const kindsText = (kinds: C.FinderKind[]) => kinds.map(k => `<span>${esc(C.FINDER_KINDS[k]?.label || k)}</span>`).join(', ');
function searchesTable(list: Search[]) {
  if (!list.length) return '<p class="empty">No daily search yet. Tick “Look again every morning” when you search.</p>';
  return `<ul class="searches">${list.map(s => `<li data-search="${esc(s.id)}"><div class="s-main"><p class="s-where">${s.country ? flag(s.country) : ''} <b data-no-tr>${esc(s.label)}</b> · ${s.radius} km</p>
<p class="small">${kindsText(s.kinds)}</p><p class="small muted">${s.lastRun ? `<span>Last look</span> <time>${esc(day(s.lastRun))}</time> · ${s.lastError ? `<span class="err">${esc(s.lastError)}</span>` : s.lastNew ? `<b>${s.lastNew}</b> <span>${s.lastNew > 1 ? 'new businesses' : 'new business'}</span>` : '<span>Nothing new</span>'}` : ''}</p></div>
<div class="actions"><label class="chk"><input type="checkbox" data-active${s.active ? ' checked' : ''}> Daily search on</label><button type="button" class="btn ghost sm" data-del>Delete</button></div></li>`).join('')}</ul>`;
}

export async function finderPage(owner: boolean): Promise<Page> {
  const title = 'Lead finder';
  if (!owner) return { title, html: signInAgain('owner') };
  let o: Overview;
  try { o = await api<Overview>(P); }
  catch (e) { return { title, html: failure(e, 'The lead finder could not be loaded.') }; }
  const left = Math.max(0, o.today.max - o.today.used);
  return { title, html: `<div class="crm finder">
<p class="crm-intro">Find dressmakers, alteration shops, sewing workshops and classes, fashion schools, theatres, small fashion brands, haberdasheries and quilting clubs near any city, on OpenStreetMap (a free public map). Check each one and save the good ones as leads. Nothing is sent to anyone.</p>
<section class="panel"><h2>Find businesses</h2><form class="form" data-find>
<div class="cols"><label class="f"><span>Where</span><input name="place" list="finder-places" required maxlength="120" placeholder="A city or an address, for example Lyon" autocomplete="off"></label>
<datalist id="finder-places">${o.places.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
<label class="f"><span>Distance around it</span><select name="radius">${o.radii.map(r => `<option value="${r}"${r === 10 ? ' selected' : ''}>${r} km</option>`).join('')}</select></label></div>
<fieldset class="f"><legend>Who</legend><div class="checks kinds">${o.kinds.map(k => `<label><input type="checkbox" name="kinds" value="${k.id}"${o.defaults.includes(k.id) ? ' checked' : ''}> ${esc(k.label)}</label>`).join('')}</div></fieldset>
<label class="chk"><input type="checkbox" name="save"> Look again every morning and keep new businesses for my review</label>
<p class="actions"><button class="btn">Find businesses</button><span class="muted small"><b>${left}</b> <span>searches left today</span></span></p></form>
<p class="muted small"><span>The free map can be slow: a search can take up to half a minute.</span> <span>Map data</span> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, ODbL.</p></section>
<section class="panel" data-results-panel hidden><h2 data-results-title>Results</h2><div data-results aria-live="polite"></div></section>
<section class="panel"><h2><span>Waiting for your review</span> <span class="count">${o.waiting.length}</span></h2><p class="muted">New businesses the daily finder found. Save the good ones as leads; mark the others Not relevant so they never come back.</p>
<div class="cands" data-waiting>${o.waiting.length ? o.waiting.map(card).join('') : '<p class="empty">Nothing waiting. The daily finder looks again tomorrow morning.</p>'}</div></section>
<section class="panel"><h2>Daily searches</h2><p class="muted">Every morning the finder looks again around these places (3 a day at most) and keeps only businesses it has not seen before. It never contacts anyone.</p><div data-searches>${searchesTable(o.searches)}</div></section></div>`,
    bind: root => {
      const form = root.querySelector<HTMLFormElement>('[data-find]')!, panel = root.querySelector<HTMLElement>('[data-results-panel]')!, out = root.querySelector<HTMLElement>('[data-results]')!, head = root.querySelector<HTMLElement>('[data-results-title]')!;
      const cards = new Map<string, Cand>([...o.waiting].map(c => [c.osm, c]));
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const kinds = [...form.querySelectorAll<HTMLInputElement>('input[name=kinds]:checked')].map(i => i.value);
        panel.hidden = false;
        if (!kinds.length) { out.innerHTML = '<p class="flash bad">Choose at least one kind of business.</p>'; return; }
        const btn = form.querySelector<HTMLButtonElement>('button')!;
        btn.disabled = true; head.textContent = 'Results'; out.innerHTML = '<p class="muted searching">Searching the map… this can take up to half a minute.</p>';
        try {
          const r = await api<Result>(`${P}/search`, { method: 'POST', body: { place: form.place.value, radius: Number(form.radius.value), kinds, save: form.save.checked } });
          for (const c of r.results) cards.set(c.osm, c);
          const reachable = r.results.filter(c => c.email || c.phone).length;
          head.innerHTML = `<b>${r.results.length}</b> <span>${r.results.length === 1 ? 'business found' : 'businesses found'}</span> · <span data-no-tr>${esc(r.where.label)}</span> · ${r.radius} km`;
          out.innerHTML = `${r.source === 'nominatim' ? '<p class="flash">The main map service was busy, so a simpler search was used: fewer results than usual. Try again later for the full list.</p>' : ''}
${r.saved ? '<p class="flash ok">Saved for the daily finder: new businesses here will wait for your review every morning.</p>' : ''}${r.saveError ? `<p class="flash bad">${esc(r.saveError)}</p>` : ''}
${r.results.length ? `<p class="muted small"><b>${reachable}</b> <span>with an e-mail or a phone number on the map</span></p><div class="cands">${r.results.map(card).join('')}</div>` : '<p class="empty">No business of these kinds on the map here. Try a larger distance or other kinds.</p>'}`;
          if (r.saved) { const box = root.querySelector<HTMLElement>('[data-searches]')!; o.searches = [...o.searches.filter(s => s.id !== r.saved!.id), r.saved]; box.innerHTML = searchesTable(o.searches); }
        } catch (err) { out.innerHTML = failure(err, (err as Error).message || 'The search did not work. Try again in a minute.'); }
        finally { btn.disabled = false; }
      });
      root.addEventListener('click', async e => {
        const b = (e.target as Element).closest<HTMLButtonElement>('[data-act]');
        if (!b) return;
        const art = b.closest<HTMLElement>('[data-osm]')!, osm = art.dataset.osm!, action = b.dataset.act!;
        b.disabled = true;
        try {
          const r = await api<{ lead?: string }>(`${P}/candidates`, { method: 'POST', body: { osm, action } });
          const c = cards.get(osm)!;
          Object.assign(c, action === 'save' ? { status: 'saved', lead: r.lead || '' } : { status: action === 'dismiss' ? 'dismissed' : 'seen' });
          root.querySelectorAll<HTMLElement>(`[data-osm="${CSS.escape(osm)}"]`).forEach(a => { a.outerHTML = card(c); });
        } catch (err) { b.disabled = false; art.insertAdjacentHTML('beforeend', failure(err, 'It could not be saved.')); }
      });
      const box = root.querySelector<HTMLElement>('[data-searches]')!;
      box.addEventListener('change', async e => {
        const i = (e.target as Element).closest<HTMLInputElement>('[data-active]');
        if (!i) return;
        const id = i.closest<HTMLElement>('[data-search]')!.dataset.search!;
        try { await api(`${P}/searches/${id}`, { method: 'PATCH', body: { active: i.checked } }); }
        catch (err) { i.checked = !i.checked; box.insertAdjacentHTML('beforeend', failure(err, 'It could not be saved.')); }
      });
      box.addEventListener('click', async e => {
        const b = (e.target as Element).closest<HTMLButtonElement>('[data-del]');
        if (!b || !confirm('Delete this daily search? The leads you saved stay.')) return;
        const id = b.closest<HTMLElement>('[data-search]')!.dataset.search!;
        try { await api(`${P}/searches/${id}`, { method: 'DELETE' }); o.searches = o.searches.filter(s => s.id !== id); box.innerHTML = searchesTable(o.searches); }
        catch (err) { box.insertAdjacentHTML('beforeend', failure(err, 'It could not be deleted.')); }
      });
    } };
}
