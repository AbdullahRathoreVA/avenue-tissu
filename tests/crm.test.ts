// The CRM: leads from every door (newsletter and contact forms, chats with Lina, the lead finder, the team by hand),
// marketing permission with its proof, one-click unsubscribe, campaign audiences that only hold people with consent or
// a lawful professional basis, the Zoho CSV, and the lead finder (Overpass, bounded Nominatim fallback, cache, review,
// the daily job). Every outside map call is faked here: no test reaches OpenStreetMap, and nothing is ever sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';
import * as C from '../src/core/crm.ts';
import { crm } from '../src/worker/crm-api.ts';
import { dailyFinder } from '../src/worker/finder.ts';
import { unsubLink, mailHash } from '../src/worker/crm.ts';

const KEY = 'test-owner-key-crm-0123456789';
const env = (extra: Record<string, unknown> = {}) => ({ DB: d1(), ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response('{}') }, OSM_OVERPASS_URL: 'https://overpass.test/a,https://overpass.test/b', OSM_NOMINATIM_URL: 'https://nominatim.test', ...extra }) as unknown as Parameters<typeof crm>[1];
let ip = 0;
const call = async (e: ReturnType<typeof env>, path: string, o: { method?: string; body?: unknown; owner?: boolean; cross?: boolean; geo?: string; raw?: string; noOrigin?: boolean } = {}) => {
  const r = new Request('http://shop.test' + path, {
    method: o.method || (o.body !== undefined || o.raw !== undefined ? 'POST' : 'GET'),
    headers: { ...(o.noOrigin ? {} : { origin: o.cross ? 'https://evil.test' : 'http://shop.test' }), 'content-type': o.raw !== undefined ? 'application/x-www-form-urlencoded' : 'application/json', 'cf-connecting-ip': `10.0.0.${++ip}`, ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}) },
    ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : o.raw !== undefined ? { body: o.raw } : {}),
  });
  if (o.geo) Object.defineProperty(r, 'cf', { value: { country: o.geo } });
  const res = await crm(r, e, new URL(r.url));
  const text = await res.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text); } catch { /* an HTML page */ }
  return { status: res.status, json, text };
};
const leadsOf = async (e: ReturnType<typeof env>) => (await call(e, '/api/admin/crm/leads', { owner: true })).json.leads as Record<string, any>[];
const WORDING = 'J’accepte de recevoir la lettre d’Avenue Tissu. Désinscription en un clic à tout moment.';

// ---------- pure rules ----------
test('contacts found in a chat message: e-mails and phone numbers, never sizes or lengths', () => {
  assert.deepEqual(C.contactsIn('Un devis pour 12 m ? Camille.Demo@Example.com ou 06 12 34 56 78'), { emails: ['camille.demo@example.com'], phones: ['06 12 34 56 78'] });
  assert.deepEqual(C.contactsIn('tailles 36 38 40 42, 3 m 50, largeur 140 150 160 cm'), { emails: [], phones: [] });
  assert.equal(C.phoneKey('+33 6 12 34 56 78'), C.phoneKey('06.12.34.56.78'));
  assert.equal(C.waNumber('06 12 34 56 78', 'FR'), '33612345678');
  assert.equal(C.waNumber('0470 12 34 56', 'BE'), '32470123456');
  assert.equal(C.email('not an email'), ''); assert.equal(C.phone('12'), ''); assert.equal(C.website('javascript:alert(1)'), '');
});

test('who may receive what: newsletter only with consent, professional offers only where the law allows', () => {
  const L = (o: Partial<C.Lead>) => ({ email: 'a@shop.fr', consent: 'none', kind: 'person', country: 'FR', ...o }) as Pick<C.Lead, 'email' | 'consent' | 'kind' | 'country'>;
  assert.deepEqual(C.eligibility(L({ consent: 'opt_in' }), 'newsletter'), { ok: true, basis: 'opt_in' });
  assert.deepEqual(C.eligibility(L({}), 'newsletter'), { ok: false, reason: 'no_permission' });
  assert.deepEqual(C.eligibility(L({ consent: 'opted_out' }), 'newsletter'), { ok: false, reason: 'opted_out' });
  assert.deepEqual(C.eligibility(L({ consent: 'opt_in' }), 'newsletter', true), { ok: false, reason: 'opted_out' }, 'the unsubscribe list wins over a stale opt-in');
  assert.deepEqual(C.eligibility(L({ consent: 'opt_in', country: 'DE' }), 'newsletter'), { ok: false, reason: 'needs_confirmation' });
  assert.deepEqual(C.eligibility(L({ kind: 'business' }), 'b2b'), { ok: true, basis: 'b2b' });
  assert.deepEqual(C.eligibility(L({}), 'b2b'), { ok: false, reason: 'not_business' });
  assert.deepEqual(C.eligibility(L({ kind: 'business', country: 'DE' }), 'b2b'), { ok: false, reason: 'blocked_country' });
  assert.deepEqual(C.eligibility(L({ kind: 'business', country: 'DK' }), 'b2b'), { ok: false, reason: 'blocked_country' });
  assert.deepEqual(C.eligibility(L({ kind: 'business', country: 'BE', email: 'marie@atelier.be' }), 'b2b'), { ok: false, reason: 'be_personal_address' });
  assert.deepEqual(C.eligibility(L({ kind: 'business', country: 'BE', email: 'info@atelier.be' }), 'b2b'), { ok: true, basis: 'b2b' });
  assert.deepEqual(C.eligibility(L({ kind: 'business', country: '' }), 'b2b'), { ok: false, reason: 'unknown_country' });
  assert.deepEqual(C.eligibility(L({ email: '' }), 'newsletter'), { ok: false, reason: 'no_email' });
  const a = C.audience([L({ email: 'x@a.fr' }), L({ email: 'X@a.fr', consent: 'opt_in' }), L({ email: 'y@a.fr', consent: 'opt_in' }), L({ email: 'z@a.fr', consent: 'opt_in' })], 'newsletter', e => e === 'z@a.fr');
  assert.deepEqual(a.included.map(i => i.lead.email), ['X@a.fr', 'y@a.fr'], 'one row per address, the one with permission wins');
  assert.deepEqual(a.excluded, { opted_out: 1 });
});

test('the Zoho CSV: RFC 4180 quoting, and no cell a spreadsheet would run as a formula', () => {
  const out = C.toCsv([C.ZOHO_HEADERS.slice(0, 3), ['=HYPERLINK("x")', 'Ana, "Ani"', '+33 6']]);
  assert.equal(out, 'Contact Email,First Name,Last Name\r\n"\'=HYPERLINK(""x"")","Ana, ""Ani""",\'+33 6\r\n');
  assert.deepEqual(C.splitName({ name: 'Camille Martin Durand', kind: 'person', company: '' }), { first: 'Camille', last: 'Martin Durand', company: '' });
  assert.deepEqual(C.splitName({ name: 'Atelier Fil', kind: 'business', company: '' }), { first: '', last: '', company: 'Atelier Fil' });
});

test('every e-mail says why it arrives, who sends it and how to unsubscribe, in the recipient’s language', () => {
  const s = { name: 'Avenue Tissu', email: 'bonjour@boutique.test', address: '1 rue des Tisserands, 59100 Roubaix', legalName: 'Atelier Exemple SAS' };
  const camp = { subject: { fr: 'Nouveaux tissus', en: 'New fabrics' }, body: { fr: 'Bonjour,\nvoici nos nouveautés.', en: 'Hello,\nhere is what is new.' } };
  const en = C.renderMail(camp, 'en', { reason: C.reasonText({ consentAt: '2026-12-01T10:00:00Z', origin: 'newsletter', lang: 'en' }, 'opt_in', 'Avenue Tissu'), sender: s, unsubscribe: 'https://x/u' });
  assert.equal(en.lang, 'en'); assert.equal(en.subject, 'New fabrics');
  assert.match(en.text, /Why this message\? You agreed to receive Avenue Tissu e-mails on 2026-12-01\./);
  assert.match(en.text, /Sender: Avenue Tissu · Atelier Exemple SAS · 1 rue des Tisserands, 59100 Roubaix · bonjour@boutique.test/);
  assert.match(en.text, /Unsubscribe in one click: https:\/\/x\/u/);
  const de = C.renderMail(camp, 'de', { reason: 'r', sender: s, unsubscribe: 'u' });
  assert.equal(de.lang, 'fr', 'a language the campaign does not have gets the French');
  assert.match(de.text, /Se désinscrire en un clic : u/);
  assert.ok(C.senderIncomplete({ ...s, address: '[ADRESSE À FOURNIR]' }));
  assert.ok(!C.senderIncomplete(s));
});

test('lead finder rules: Overpass query, map records, Nominatim fallback, merging and the first message', () => {
  const q = C.overpassQuery(['dressmakers', 'haberdashery'], 45.764, 4.8357, 10000, 15);
  assert.match(q, /^\[out:json\]\[timeout:15\];\(/);
  assert.ok(q.includes('nwr["craft"="dressmaker"]["name"](around:10000,45.76400,4.83570);') && q.includes('nwr["shop"="haberdashery"]'), q);
  for (const k of C.FINDER_LIST) assert.ok(C.overpassQuery([k], 1, 1, 1000).includes('(around:1000,'), k);
  const el = { type: 'node', id: 42, lat: 45.76, lon: 4.83, tags: { name: 'Atelier Fil d’Or', craft: 'dressmaker', 'contact:email': 'Info@FilDor.fr', phone: '04 78 00 00 00;06 00 00 00 00', website: 'fildor.fr', 'addr:street': 'Rue Mercière', 'addr:housenumber': '3', 'addr:postcode': '69002' } };
  const c = C.fromOsm(el, ['dressmakers'], { city: 'Lyon', country: 'FR' })!;
  assert.deepEqual([c.osm, c.kind, c.email, c.phone, c.website, c.address, c.city, c.postcode, c.country], ['node/42', 'dressmakers', 'info@fildor.fr', '04 78 00 00 00', 'https://fildor.fr/', '3 Rue Mercière', 'Lyon', '69002', 'FR']);
  assert.equal(C.fromOsm({ ...el, tags: { craft: 'dressmaker' } }, ['dressmakers']), null, 'a record without a name is skipped');
  assert.equal(C.fromOsm({ ...el, tags: { name: 'Café', amenity: 'cafe' } }, ['dressmakers']), null);
  const n = C.fromNominatim({ osm_type: 'node', osm_id: 7, name: 'Claire couture', lat: '45.7', lon: '4.8', category: 'craft', type: 'handicraft', extratags: { phone: '+33 4 78 11 22 33' }, address: { road: 'Rue X', city: 'Lyon', postcode: '69001', country_code: 'fr' } }, ['dressmakers'], 'dressmakers')!;
  assert.deepEqual([n.kind, n.city, n.country, n.phone], ['dressmakers', 'Lyon', 'FR', '+33 4 78 11 22 33'], 'a business whose name matched the word searched');
  assert.equal(C.fromNominatim({ osm_type: 'node', osm_id: 8, name: 'Couture Bar', lat: '1', lon: '1', category: 'amenity', type: 'bar' }, ['dressmakers'], 'dressmakers'), null, 'a bar named Couture is not a dressmaker');
  const m = C.mergeCandidates([c, { ...c, osm: 'way/9' }, C.fromOsm({ type: 'node', id: 5, tags: { name: 'Mercerie B', shop: 'haberdashery' } }, ['haberdashery'], { city: 'Lyon' })]);
  assert.deepEqual(m.map(x => x.osm), ['node/42', 'node/5'], 'the same website once; reachable first');
  for (const lang of ['fr', 'en'] as const) {
    const msg = C.firstMessage({ name: c.name, kind: 'dressmakers', city: 'Lyon', lang, shop: 'https://shop.test/fr/', fromOsm: true, sender: { name: 'Avenue Tissu', email: 'bonjour@boutique.test', address: 'Roubaix', legalName: 'Atelier Exemple SAS' } });
    assert.ok(msg.subject.includes(c.name));
    assert.match(msg.body, lang === 'fr' ? /répondez simplement « STOP »/ : /simply reply “STOP”/);
    assert.match(msg.body, /OpenStreetMap/); assert.match(msg.body, /Atelier Exemple SAS/); assert.match(msg.body, /https:\/\/shop\.test\/fr\//);
  }
  assert.deepEqual([C.prospectRule('FR'), C.prospectRule('BE', 'contact@x.be'), C.prospectRule('BE', 'anne@x.be'), C.prospectRule('DE'), C.prospectRule('NL')], ['ok', 'ok', 'impersonal_only', 'blocked', 'unknown']);
});

// ---------- the shop's forms ----------
test('newsletter: consent with its exact wording kept as proof; nothing without it; other sites and robots refused', async () => {
  const e = env();
  assert.equal((await call(e, '/api/newsletter', { body: { email: 'ana@example.fr', lang: 'fr' } })).status, 400, 'no consent, no sign-up');
  assert.equal((await call(e, '/api/newsletter', { body: { email: 'ana@example.fr', consent: true, wording: WORDING }, cross: true })).status, 403);
  assert.equal((await call(e, '/api/newsletter', { body: { email: 'bot@example.fr', consent: true, wording: WORDING, hp: 'http://spam' } })).status, 200);
  assert.equal((await call(e, '/api/newsletter', { body: { email: 'Ana@Example.fr', consent: true, wording: WORDING, lang: 'fr', page: '/fr/', sid: 'visit-news-0001' }, geo: 'FR' })).status, 200);
  const leads = await leadsOf(e);
  assert.equal(leads.length, 1, 'the robot left nothing');
  const d = (await call(e, `/api/admin/crm/leads/${leads[0].id}`, { owner: true })).json;
  assert.deepEqual([d.lead.email, d.lead.origin, d.lead.consent, d.lead.consentText, d.lead.consentSource, d.lead.lang, d.lead.country, d.sid], ['ana@example.fr', 'newsletter', 'opt_in', WORDING, 'newsletter_form', 'fr', 'FR', 'visit-news-0001']);
  assert.ok(Date.parse(d.lead.consentAt) > 0);
  assert.equal((await call(e, '/api/newsletter', { body: { email: 'ana@example.fr', consent: true, wording: WORDING } })).status, 200);
  assert.equal((await leadsOf(e)).length, 1, 'signing up twice keeps one lead');
});

test('contact form: a lead with the message, the visit and whether they are a professional; a contact is required', async () => {
  const e = env();
  assert.equal((await call(e, '/api/contact', { body: { name: 'Sam', message: 'Bonjour', ms: 9000 } })).status, 400, 'an e-mail or a phone is needed to answer');
  assert.equal((await call(e, '/api/contact', { body: { name: 'Fast', email: 'f@x.fr', message: 'Bonjour', ms: 300 } })).status, 200, 'too fast: a robot, thanked and forgotten');
  const r = await call(e, '/api/contact', { body: { name: 'Nadia Benali', company: 'Atelier Nadia', email: 'nadia@atelier.fr', phone: '06 11 22 33 44', who: 'pro', topic: 'quote', message: 'Devis pour 40 m de viscose imprimée ?', lang: 'fr', sid: 'visit-cont-0001', ms: 12000 }, geo: 'FR' });
  assert.equal(r.status, 200);
  const [l] = await leadsOf(e);
  assert.deepEqual([l.name, l.company, l.kind, l.origin, l.consent, l.stage], ['Nadia Benali', 'Atelier Nadia', 'business', 'website_form', 'none', 'new']);
  assert.equal(l.notes, 'Devis pour 40 m de viscose imprimée ?', 'the list shows the latest message');
  const d = (await call(e, `/api/admin/crm/leads/${l.id}`, { owner: true })).json;
  assert.equal(d.sid, 'visit-cont-0001');
  assert.ok(d.history.some((h: { kind: string; text: string }) => h.kind === 'message' && h.text.startsWith('quote\nDevis pour 40 m')));
  // Lina's "Send to the team": the same door, marked as a chat
  await call(e, '/api/contact', { body: { email: 'lou@example.fr', topic: 'chat', message: 'Q: un tissu pour une robe ?', lang: 'fr' } });
  assert.equal((await leadsOf(e)).find(x => x.email === 'lou@example.fr')!.origin, 'ai_chat');
});

test('chats with Lina: a visitor who wrote an e-mail or a phone number becomes a lead once, linked to the visit', async () => {
  const e = env();
  await e.DB!.exec('CREATE TABLE chats (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, sid TEXT, lang TEXT, country TEXT, page TEXT, q TEXT, a TEXT, products TEXT, engine TEXT)');
  const add = (sid: string, q: string) => e.DB!.prepare("INSERT INTO chats (at, sid, lang, country, page, q, a) VALUES (?, ?, 'fr', 'BE', '/fr/', ?, 'Réponse')").bind(new Date().toISOString(), sid, q).run();
  await add('visit-chat-0001', 'Avez-vous du lin ?'); await add('visit-chat-0001', 'Écrivez-moi : marie@exemple.be'); await add('visit-chat-0002', 'Quelle largeur ?');
  const leads = await leadsOf(e);
  assert.equal(leads.length, 1);
  assert.deepEqual([leads[0].email, leads[0].origin, leads[0].country, leads[0].consent], ['marie@exemple.be', 'ai_chat', 'BE', 'none']);
  const d = (await call(e, `/api/admin/crm/leads/${leads[0].id}`, { owner: true })).json;
  assert.equal(d.sid, 'visit-chat-0001');
  assert.match(d.lead.notes, /Q: Avez-vous du lin \?/);
  await add('visit-chat-0001', 'Merci !');
  assert.equal((await leadsOf(e)).length, 1, 'the same conversation never makes a second lead');
});

// ---------- the owner's leads ----------
test('leads by hand: WhatsApp without e-mail, edit contact details, notes, status, follow-up, delete; owner only', async () => {
  const e = env();
  assert.equal((await call(e, '/api/admin/crm/leads')).status, 401);
  assert.equal((await call(e, '/api/admin/crm/leads', { owner: true, cross: true })).status, 403);
  assert.equal((await call(e, '/api/admin/crm/leads', { owner: true, body: { origin: 'whatsapp' } })).status, 400, 'a name, a phone or an e-mail');
  assert.equal((await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'X', phone: '12' } })).status, 400, 'a bad phone number is refused');
  const r = await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'Fatima', phone: '06 12 34 56 78', city: 'Roubaix', country: 'FR', origin: 'whatsapp', notes: 'Veut 6 m de wax', followUp: '2026-12-05' } });
  assert.equal(r.status, 200);
  const id = r.json.id;
  const dup = await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'Fatima B.', phone: '+33 6 12 34 56 78', origin: 'call', notes: 'A rappelé' } });
  assert.deepEqual([dup.json.id, dup.json.existing], [id, true], 'the same phone number is the same person');
  assert.equal((await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'PATCH', body: { email: 'not-an-email' } })).status, 400);
  await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'PATCH', body: { email: 'fatima@example.fr', company: 'Couture Fatima', kind: 'business' } });
  await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'PATCH', body: { stage: 'interested', followUp: '2026-12-09' } });
  assert.equal((await call(e, `/api/admin/crm/leads/${id}/notes`, { owner: true, body: { text: 'Envoyé les photos du wax' } })).status, 200);
  assert.equal((await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'PATCH', body: { consent: 'opt_in', consentHow: '' } })).status, 400, 'permission needs how and when');
  const d = (await call(e, `/api/admin/crm/leads/${id}`, { owner: true })).json;
  assert.deepEqual([d.lead.email, d.lead.company, d.lead.kind, d.lead.stage, d.lead.followUp, d.lead.origin, d.lead.phone], ['fatima@example.fr', 'Couture Fatima', 'business', 'interested', '2026-12-09', 'whatsapp', '06 12 34 56 78']);
  const kinds = d.history.map((h: { kind: string }) => h.kind);
  for (const k of ['created', 'follow', 'note', 'edit', 'stage']) assert.ok(kinds.includes(k), k);
  assert.ok(d.history.some((h: { text: string }) => h.text === 'new>interested'));
  // the team unsubscribes someone who asked by WhatsApp: the address goes on the unsubscribe list
  await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'PATCH', body: { consent: 'opted_out' } });
  assert.equal((await leadsOf(e))[0].suppressed, true);
  assert.equal((await call(e, `/api/admin/crm/leads/${id}`, { owner: true, method: 'DELETE' })).status, 200);
  assert.equal((await leadsOf(e)).length, 0);
  const left = await e.DB!.prepare('SELECT (SELECT COUNT(*) FROM crm_notes) notes, (SELECT COUNT(*) FROM crm_optouts) optouts').bind().all();
  assert.deepEqual(left.results[0], { notes: 0, optouts: 1 }, 'the history goes with the lead; the unsubscribe stays');
});

test('the AI chats’ “Save as lead” contract still works (name = the contact, source AI chat)', async () => {
  const e = env();
  const r = await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'paul@example.fr', source: 'AI chat', city: 'Belgium', website: '', notes: 'Q: lin lavé ?', stage: 'new' } });
  assert.equal(r.status, 200);
  const [l] = await leadsOf(e);
  assert.deepEqual([l.email, l.origin, l.stage], ['paul@example.fr', 'ai_chat', 'new']);
});

// ---------- unsubscribe and campaigns ----------
test('one-click unsubscribe (RFC 8058): signed link, no cookie or origin needed; a new explicit sign-up lifts it', async () => {
  const e = env();
  await call(e, '/api/newsletter', { body: { email: 'eve@example.fr', consent: true, wording: WORDING, lang: 'fr' } });
  const link = await unsubLink(e.DB!, 'http://shop.test', await mailHash('eve@example.fr'), 'fr');
  const path = link.replace('http://shop.test', '');
  const page = await call(e, path, { noOrigin: true });
  assert.equal(page.status, 200); assert.match(page.text, /<form method="post">/); assert.match(page.text, /Me désinscrire/);
  assert.equal((await call(e, path.replace(/t=[^&]+/, 't=forged'), { noOrigin: true })).status, 400);
  const one = await call(e, path, { raw: 'List-Unsubscribe=One-Click', noOrigin: true });
  assert.equal(one.status, 200); assert.equal(one.text, 'unsubscribed');
  const [l] = await leadsOf(e);
  assert.deepEqual([l.consent, l.suppressed], ['opted_out', true]);
  await call(e, '/api/newsletter', { body: { email: 'eve@example.fr', consent: true, wording: WORDING, lang: 'fr' } });
  const [again] = await leadsOf(e);
  assert.deepEqual([again.consent, again.suppressed], ['opt_in', false]);
});

test('campaigns: drafts, audiences with reasons, unsubscribe links in the export, sender identity, imported unsubscribes', async () => {
  const e = env();
  for (const [email, geo] of [['fr1@example.fr', 'FR'], ['de1@example.de', 'DE'], ['gone@example.fr', 'FR']]) await call(e, '/api/newsletter', { body: { email, consent: true, wording: WORDING, lang: email.startsWith('de') ? 'de' : 'fr' }, geo });
  await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'Atelier Lyon', email: 'contact@atelier-lyon.fr', country: 'FR', kind: 'business', origin: 'fair' } });
  await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'Schneiderei Berlin', email: 'info@schneiderei.de', country: 'DE', kind: 'business', origin: 'fair' } });
  await call(e, '/api/admin/crm/leads', { owner: true, body: { name: 'Jo', phone: '0611223344', origin: 'call' } });
  const imp = await call(e, '/api/admin/crm/optouts', { owner: true, body: { text: 'gone@example.fr, nobody@example.fr\nbad' } });
  assert.deepEqual([imp.json.read, imp.json.added, imp.json.leads], [2, 2, 1]);
  assert.equal((await call(e, '/api/admin/crm/campaigns', { owner: true, body: { name: '', kind: 'newsletter' } })).status, 400);
  const news = (await call(e, '/api/admin/crm/campaigns', { owner: true, body: { name: 'Noël', kind: 'newsletter', subject: { fr: 'Tissus de Noël' }, body: { fr: 'Bonjour !' } } })).json.id;
  const b2b = (await call(e, '/api/admin/crm/campaigns', { owner: true, body: { name: 'Pros', kind: 'b2b', subject: { fr: 'Tissus pour ateliers' }, body: { fr: 'Bonjour' } } })).json.id;
  const a = (await call(e, `/api/admin/crm/campaigns/${news}/audience?links=1`, { owner: true })).json;
  assert.deepEqual(a.included.map((p: { email: string }) => p.email), ['fr1@example.fr']);
  assert.deepEqual(a.excluded, { needs_confirmation: 1, opted_out: 1, no_permission: 2, no_email: 1 });
  assert.equal(a.included[0].basis, 'opt_in'); assert.equal(a.included[0].consentText, WORDING); assert.equal(a.sending.connected, false);
  assert.equal((await call(e, a.included[0].unsubscribe.replace('http://shop.test', ''), { noOrigin: true })).status, 200, 'the exported link works');
  const p = (await call(e, `/api/admin/crm/campaigns/${b2b}/audience`, { owner: true })).json;
  assert.deepEqual(p.included.map((x: { email: string; basis: string }) => `${x.email}:${x.basis}`), ['contact@atelier-lyon.fr:b2b']);
  assert.equal(p.excluded.blocked_country, 1);
  const set = await call(e, '/api/admin/crm/settings', { owner: true, method: 'PUT', body: { name: 'Avenue Tissu', email: 'bonjour@boutique.test', address: '1 rue X, 59100 Roubaix', legalName: 'Atelier Exemple SAS' } });
  assert.equal(set.json.senderIncomplete, false);
  const list = (await call(e, '/api/admin/crm/campaigns', { owner: true })).json;
  assert.equal(list.campaigns.length, 2); assert.equal(list.subscribers.count, 2); assert.equal(list.optouts, 2); assert.equal(list.sending.connected, false);
});

// ---------- the lead finder ----------
type Hit = { url: string; ua: string; body: string };
function fakeMaps(o: { overpass?: (q: string) => Response; nominatim?: (u: URL) => Response }) {
  const hits: Hit[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input), h = new Headers(init?.headers);
    const body = init?.body instanceof URLSearchParams ? init.body.get('data') || '' : String(init?.body || '');
    hits.push({ url, ua: h.get('user-agent') || '', body });
    if (url.startsWith('https://overpass.test/')) return o.overpass ? o.overpass(body) : new Response('busy', { status: 502 });
    if (url.startsWith('https://nominatim.test/')) return o.nominatim ? o.nominatim(new URL(url)) : new Response('[]', { status: 200 });
    throw new Error(`unexpected outside call: ${url}`);
  }) as typeof fetch;
  return { hits, restore: () => { globalThis.fetch = real; } };
}
const OSM = (els: unknown[]) => new Response(JSON.stringify({ elements: els }), { status: 200, headers: { 'content-type': 'application/json' } });
const dressmaker = (id: number, name: string, extra: Record<string, string> = {}) => ({ type: 'node', id, lat: 45.76, lon: 4.83, tags: { name, craft: 'dressmaker', 'addr:city': 'Lyon', ...extra } });

test('lead finder: search, cache, review, save as lead, not relevant; polite and never contacting anyone', async () => {
  const e = env(), maps = fakeMaps({ overpass: () => OSM([dressmaker(1, 'Atelier Un', { email: 'info@un.fr' }), dressmaker(2, 'Couture Deux', { phone: '04 78 12 34 56' }), { type: 'node', id: 3, tags: { name: 'Mercerie Trois', shop: 'haberdashery' } }]) });
  try {
    assert.equal((await call(e, '/api/admin/crm/finder/search', { body: { place: 'Lyon', kinds: ['dressmakers'] } })).status, 401);
    assert.equal((await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Lyon', kinds: [] } })).status, 400);
    const s = await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'lyon', radius: 5, kinds: ['dressmakers', 'haberdashery'] } });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    assert.deepEqual([s.json.source, s.json.where.city, s.json.where.country, s.json.radius], ['overpass', 'Lyon', 'FR', 5]);
    assert.deepEqual(s.json.results.map((r: { name: string; status: string }) => `${r.name}:${r.status}`), ['Atelier Un:seen', 'Couture Deux:seen', 'Mercerie Trois:seen'], 'reachable first');
    assert.equal(s.json.results[0].map, 'https://www.openstreetmap.org/node/1');
    assert.equal(maps.hits.length, 1, 'a quick-pick city needs no geocoding');
    assert.ok(maps.hits[0].body.includes('(around:5000,45.76400,4.83570)'));
    assert.match(maps.hits[0].ua, /^FabricShopLeadFinder\/1\.0/); assert.ok(!/abdullah|rathore|gmail|@/i.test(maps.hits[0].ua), 'no personal data in the User-Agent');
    await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Lyon', radius: 5, kinds: ['haberdashery', 'dressmakers'] } });
    assert.equal(maps.hits.length, 1, 'the same search within 24 hours comes from the cache');
    const saved = await call(e, '/api/admin/crm/finder/candidates', { owner: true, body: { osm: 'node/1', action: 'save' } });
    assert.equal(saved.status, 200);
    const d = (await call(e, `/api/admin/crm/leads/${saved.json.lead}`, { owner: true })).json;
    assert.deepEqual([d.lead.name, d.lead.kind, d.lead.trade, d.lead.origin, d.lead.source, d.lead.email, d.lead.city, d.lead.consent, d.lead.osm, d.lead.notes], ['Atelier Un', 'business', 'dressmakers', 'lead_finder', 'https://www.openstreetmap.org/node/1', 'info@un.fr', 'Lyon', 'none', 'node/1', '']);
    assert.deepEqual((await call(e, '/api/admin/crm/finder/candidates', { owner: true, body: { osm: 'node/1', action: 'save' } })).json, { lead: saved.json.lead, existing: true });
    await call(e, '/api/admin/crm/finder/candidates', { owner: true, body: { osm: 'node/3', action: 'dismiss' } });
    const again = await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Lyon', radius: 5, kinds: ['dressmakers', 'haberdashery'] } });
    assert.deepEqual(again.json.results.map((r: { status: string }) => r.status), ['saved', 'seen', 'dismissed']);
    assert.equal(again.json.results[0].lead, saved.json.lead);
    assert.ok(maps.hits.every(h => h.url.startsWith('https://overpass.test/')), 'only the map was asked');
  } finally { maps.restore(); }
});

test('lead finder: when Overpass is busy, a bounded Nominatim search inside a box around the place', async () => {
  const e = env(), seen: URL[] = [];
  const maps = fakeMaps({ nominatim: u => {
    seen.push(u);
    if (u.pathname === '/search' && u.searchParams.get('limit') === '1') return new Response(JSON.stringify([{ lat: '50.69', lon: '3.18', name: 'Tourcoing', address: { town: 'Tourcoing', country: 'France', country_code: 'fr' } }]));
    return new Response(JSON.stringify(u.searchParams.get('q') === 'mercerie' ? [{ osm_type: 'node', osm_id: 77, name: 'Mercerie du Nord', lat: '50.7', lon: '3.17', category: 'shop', type: 'fabric', address: { city: 'Tourcoing', country_code: 'fr' } }] : []));
  } });
  try {
    const s = await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Tourcoing', radius: 10, kinds: ['haberdashery', 'dressmakers'] } });
    assert.equal(s.status, 200, JSON.stringify(s.json));
    assert.equal(s.json.source, 'nominatim');
    assert.deepEqual(s.json.results.map((r: { name: string; kind: string }) => `${r.name}:${r.kind}`), ['Mercerie du Nord:haberdashery']);
    const searches = seen.filter(u => u.searchParams.has('viewbox'));
    assert.equal(searches.length, 2, 'one word per chosen kind');
    assert.ok(searches.every(u => u.searchParams.get('bounded') === '1'));
    assert.equal(maps.hits.filter(h => h.url.startsWith('https://overpass.test/')).length, 2, 'both Overpass servers were tried first');
    // the place itself is remembered: a second search asks no geocoding again
    const before = seen.length;
    await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Tourcoing', radius: 10, kinds: ['haberdashery', 'dressmakers'] } });
    assert.equal(seen.length, before);
  } finally { maps.restore(); }
});

test('daily lead finder: saved searches re-run once a day; only new businesses wait for review; Overpass only', async () => {
  const e = env();
  let els = [dressmaker(1, 'Atelier Un', { email: 'info@un.fr' })];
  const maps = fakeMaps({ overpass: () => OSM(els) });
  try {
    const s = await call(e, '/api/admin/crm/finder/search', { owner: true, body: { place: 'Lyon', radius: 10, kinds: ['dressmakers'], save: true } });
    assert.equal(s.json.saved.active, true);
    const id = s.json.saved.id;
    assert.deepEqual(await dailyFinder(e), { searches: 0, found: 0, chats: 0 }, 'just searched: not due today');
    await e.DB!.prepare("UPDATE crm_searches SET last_run = '2026-01-01T00:00:00.000Z'").bind().run();
    await e.DB!.prepare("DELETE FROM crm_search_cache WHERE id LIKE 'find:%'").bind().run();
    els = [...els, dressmaker(2, 'Couture Deux', { phone: '04 78 12 34 56' })];
    const r = await dailyFinder(e);
    assert.deepEqual([r.searches, r.found], [1, 1], 'Atelier Un was already known');
    const o = (await call(e, '/api/admin/crm/finder', { owner: true })).json;
    assert.deepEqual(o.waiting.map((w: { name: string; status: string }) => `${w.name}:${w.status}`), ['Couture Deux:new']);
    assert.equal(o.searches[0].lastNew, 1); assert.equal(o.searches[0].lastError, '');
    assert.ok(maps.hits.every(h => h.url.startsWith('https://overpass.test/')), 'the daily job never uses Nominatim and never contacts anyone');
    // switched off: not run again
    await call(e, `/api/admin/crm/finder/searches/${id}`, { owner: true, method: 'PATCH', body: { active: false } });
    await e.DB!.prepare("UPDATE crm_searches SET last_run = '2026-01-01T00:00:00.000Z'").bind().run();
    assert.equal((await dailyFinder(e)).searches, 0);
    assert.equal((await call(e, `/api/admin/crm/finder/searches/${id}`, { owner: true, method: 'DELETE' })).status, 200);
    assert.equal((await call(e, '/api/admin/crm/finder', { owner: true })).json.searches.length, 0);
  } finally { maps.restore(); }
});
