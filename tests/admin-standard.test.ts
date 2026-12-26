// The admin standard on the server and in the guide: consented visits only (cities without a minimum count, no IP or
// visitor id), the live panel, journeys and lead links for the owner only; client reviews held until the owner
// publishes them, "Verified buyer" only from a real order; the Help guide complete in French, its search, and the
// Help AI's answer check (the question's language and alphabet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from '../scripts/d1-local.ts';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr } = await import('../src/client/admin-i18n.ts');
const { HELP, HELP_SECTIONS, searchHelp, helpStrings } = await import('../src/core/help.ts');
const { cleanAnswer, script } = await import('../src/worker/help.ts');
const { visits, safePath, safeSid, limiter } = await import('../src/worker/visits.ts');
const { reviews, readReview } = await import('../src/worker/reviews.ts');

const KEY = 'test-owner-key-0123456789';
const catalogue = { products: [{ id: 'lin-test', variants: [{ id: 'lin-test-ecru' }] }] };
const env = () => ({ DB: d1(), ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response(JSON.stringify(catalogue)) } }) as unknown as Parameters<typeof visits>[1];
const req = (path: string, o: { method?: string; body?: unknown; owner?: boolean; geo?: { country: string; city: string }; ip?: string } = {}) => {
  const r = new Request('http://shop.test' + path, { method: o.method || 'GET', headers: { origin: 'http://shop.test', 'content-type': 'application/json', ...(o.owner ? { authorization: `Bearer ${KEY}` } : {}), ...(o.ip ? { 'cf-connecting-ip': o.ip } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) });
  if (o.geo) Object.defineProperty(r, 'cf', { value: o.geo });
  return r;
};
const call = async (fn: typeof visits, e: ReturnType<typeof env>, path: string, o: Parameters<typeof req>[1] = {}) => { const r = await fn(req(path, o), e, new URL('http://shop.test' + path)); return { status: r.status, json: r.status === 204 ? null : await r.json() as Record<string, any> }; };

test('visits: nothing kept without consent; consented visits counted per day and city, small numbers shown, no IP or visitor id', async () => {
  const e = env();
  assert.equal((await call(visits, e, '/api/analytics/visit', { method: 'POST', body: { kind: 'page_view', path: '/fr/', first: true }, geo: { country: 'FR', city: 'Lyon' } })).status, 204);
  assert.equal((await call(visits, e, '/api/admin/cities', { owner: true })).json!.total, 0);
  for (const [city, country, sid] of [['Paris', 'FR', 'visit-0001-a'], ['Paris', 'FR', 'visit-0002-b'], ['Liège', 'BE', 'visit-0003-c']]) {
    const r = await call(visits, e, '/api/analytics/visit', { method: 'POST', body: { consent: 'analytics', kind: 'page_view', path: '/fr/tissus/?q=secret', first: true, sid, device: 'phone', channel: 'organic' }, geo: { country, city } });
    assert.equal(r.status, 204);
  }
  const c = await call(visits, e, '/api/admin/cities', { owner: true });
  assert.equal(c.json!.total, 3);
  assert.deepEqual(c.json!.cities.map((x: { city: string; visits: number }) => `${x.city}:${x.visits}`), ['Paris:2', 'Liège:1']);
  const rows = await e.DB!.prepare('SELECT * FROM visit_events').bind().all();
  assert.ok(rows.results.every(r => (r as { path: string }).path === '/fr/tissus/'), 'query strings are never kept');
  const cols = Object.keys(rows.results[0] as object).join(',');
  assert.ok(!/ip|agent|email|name/i.test(cols), cols);
  assert.equal((await call(visits, e, '/api/admin/cities')).status, 401);
  assert.equal((await call(visits, e, '/api/admin/live')).status, 401);
  assert.equal((await call(visits, e, '/api/admin/visitors')).status, 401);
});

test('visits: live panel, interested visitors, a journey and its lead link for the owner', async () => {
  const e = env(), sid = 'visit-abcd-1234';
  for (const [kind, path, label] of [['page_view', '/fr/', ''], ['view_item', '/fr/tissu/lin-test/', 'Lin test'], ['add_to_cart', '/fr/tissu/lin-test/', 'Lin test'], ['search', '/fr/recherche/', 'my secret words']])
    await call(visits, e, '/api/analytics/visit', { method: 'POST', body: { consent: 'analytics', kind, path, label, first: kind === 'page_view', sid }, geo: { country: 'DE', city: 'Berlin' } });
  const live = (await call(visits, e, '/api/admin/live', { owner: true })).json!;
  assert.equal(live.visitors.now, 1);
  assert.deepEqual(live.visitors.pages, [{ path: '/fr/', n: 1 }]);
  assert.equal(live.chats, null, 'no chat table yet: "not available", never zero made up');
  const v = (await call(visits, e, '/api/admin/visitors?days=7', { owner: true })).json!.visitors;
  assert.equal(v.length, 1);
  assert.equal(v[0].products, 1); assert.equal(v[0].basket, 1); assert.deepEqual(v[0].fabrics, ['Lin test']);
  const j = (await call(visits, e, `/api/admin/journey?sid=${sid}`, { owner: true })).json!;
  assert.deepEqual(j.steps.map((s: { kind: string }) => s.kind), ['page_view', 'view_item', 'add_to_cart', 'search']);
  assert.ok(!JSON.stringify(j).includes('secret'), 'a search text is never kept');
  const lead = '0f8fad5b-d9cb-469f-a165-70867728950e';
  assert.equal((await call(visits, e, '/api/admin/journey/links', { method: 'POST', owner: true, body: { lead, sid } })).status, 200);
  assert.deepEqual((await call(visits, e, '/api/admin/journey/links', { owner: true })).json!.links.map((l: { lead: string; sid: string }) => [l.lead, l.sid]), [[lead, sid]]);
});

test('visits: the interested list and the journey agree on how a visit came (its first event)', async () => {
  const e = env(), sid = 'visit-chan-0001';
  for (const [kind, channel, geo] of [['page_view', 'organic', { country: 'FR', city: 'Lille' }], ['view_item', 'social', { country: 'FR', city: '' }], ['add_to_cart', 'social', { country: 'FR', city: '' }]] as [string, string, { country: string; city: string }][])
    await call(visits, e, '/api/analytics/visit', { method: 'POST', body: { consent: 'analytics', kind, path: '/fr/tissu/lin-test/', label: 'Lin test', first: kind === 'page_view', sid, device: 'phone', channel }, geo });
  const [v] = (await call(visits, e, '/api/admin/visitors?days=7', { owner: true })).json!.visitors;
  const j = (await call(visits, e, `/api/admin/journey?sid=${sid}`, { owner: true })).json!;
  assert.deepEqual([v.channel, v.city, v.device], ['organic', 'Lille', 'phone']);
  assert.deepEqual([j.channel, j.city, j.device], [v.channel, v.city, v.device]);
});

test('visits: paths, visit numbers and the per-address limit', () => {
  assert.equal(safePath('/fr/tissus/?q=x#top'), '/fr/tissus/');
  assert.equal(safePath('/ar/%D9%82%D9%85%D8%A7%D8%B4/'), '/ar/قماش/');
  for (const bad of ['/admin/', '/api/x', '/display/K7Q4-M2XP', '/display', '/equipe/', '/atelier/', 'https://evil.test/', '/fr/<script>', '/fr/../admin', 'fr/']) assert.equal(safePath(bad), '', bad);
  assert.equal(safeSid('1b4e28ba-2fa1-11d2'), '1b4e28ba-2fa1-11d2'); assert.equal(safeSid('x'), ''); assert.equal(safeSid('a b c d e f g h'), '');
  const gate = limiter(5, 2, 60_000);
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => gate('1.2.3.4', i < 3)), ['ok', 'ok', 'nocity', 'ok', 'ok', 'block', 'block']);
  assert.equal(gate('5.6.7.8', true), 'ok', 'another address has its own count');
});

test('reviews: held until published, owner replies apart, contact details refused, verified only from a real order', async () => {
  const e = env();
  const pub = () => call(reviews, e, '/api/reviews?product=lin-test');
  const send = (body: Record<string, unknown>) => call(reviews, e, '/api/reviews', { method: 'POST', body: { product: 'lin-test', rating: 5, name: 'Camille', body: 'Très beau lin, facile à coudre.', lang: 'fr', ...body }, ip: String(Math.random()) });
  assert.equal((await send({})).status, 200);
  assert.equal((await pub()).json!.count, 0, 'nothing public before the owner publishes');
  assert.equal((await send({ body: 'Appelez-moi au 06 12 34 56 78 pour en parler' })).status, 400);
  assert.equal((await send({ body: 'Commandé le 12.11.2026, cousu une robe superbe.' })).status, 200, 'a date is not a phone number');
  assert.equal((await send({ product: 'no-such-fabric' })).status, 400);
  assert.equal((await call(reviews, e, '/api/admin/reviews')).status, 401);
  const all = (await call(reviews, e, '/api/admin/reviews', { owner: true })).json!.reviews as { id: string; status: string; verified: number }[];
  assert.equal(all.length, 2); assert.ok(all.every(r => r.status === 'pending' && !r.verified));
  await call(reviews, e, `/api/admin/reviews/${all[0].id}`, { method: 'POST', owner: true, body: { status: 'approved', featured: true, reply: 'Merci Camille !' } });
  const shown = (await pub()).json!;
  assert.equal(shown.count, 1); assert.equal(shown.average, 5); assert.equal(shown.reviews[0].reply, 'Merci Camille !'); assert.equal(shown.reviews[0].verified, false);
  // a review link for an order: a demo order never gives the badge, a real one does, and a link works once
  await e.DB!.exec("CREATE TABLE workshop_orders (id TEXT PRIMARY KEY, number TEXT, created_at TEXT, status TEXT, demo INTEGER, lines TEXT)");
  await e.DB!.prepare('INSERT INTO workshop_orders VALUES (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)').bind('order-demo-0001', 'LN-2026-0001', new Date().toISOString(), 'shipped', 1, '[{"sw":"lin-test-ecru"}]', 'order-real-0002', 'LN-2026-0002', new Date().toISOString(), 'delivered', 0, '[{"sw":"lin-test-ecru"}]').run();
  const demo = (await call(reviews, e, '/api/admin/reviews/invite', { method: 'POST', owner: true, body: { order: 'order-demo-0001', product: 'lin-test' } })).json!;
  const real = (await call(reviews, e, '/api/admin/reviews/invite', { method: 'POST', owner: true, body: { order: 'order-real-0002', product: 'lin-test' } })).json!;
  assert.equal(demo.real, false); assert.equal(real.real, true);
  await send({ token: demo.token, name: 'Inès' }); await send({ token: real.token, name: 'Jonas' }); await send({ token: real.token, name: 'Reused' });
  const byName = Object.fromEntries(((await call(reviews, e, '/api/admin/reviews', { owner: true })).json!.reviews as { name: string; verified: number; invited: number }[]).map(r => [r.name, [r.verified, r.invited]]));
  assert.deepEqual([byName['Inès'], byName['Jonas'], byName['Reused']], [[0, 1], [1, 1], [0, 0]]);
  assert.equal((await call(reviews, e, '/api/admin/reviews/invite', { method: 'POST', owner: true, body: { order: 'order-real-0002', product: 'other-fabric' } })).status, 400);
});

test('reviews: what a customer may send', () => {
  const ok = { product: 'lin-test', rating: 4, name: 'Ana', body: 'Lovely drape, washed well.' };
  assert.equal(readReview(ok).ok, true);
  for (const [b, why] of [[{ ...ok, website: 'http://spam' }, 'spam'], [{ ...ok, rating: 0 }, 'rating 1 to 5'], [{ ...ok, rating: 4.5 }, 'rating 1 to 5'], [{ ...ok, name: '  ' }, 'first name required'],
    [{ ...ok, body: 'short' }, 'review too short'], [{ ...ok, body: 'write to me at ana@example.com please' }, 'no contact details or links'], [{ ...ok, body: 'see www.example.com for photos' }, 'no contact details or links']] as [Record<string, unknown>, string][])
    assert.deepEqual(readReview(b), { ok: false, why }, why);
  const r = readReview({ ...ok, body: '<b>Bold</b>\n\n\n\nnext' });
  assert.ok(r.ok && !r.body.includes('<') && !r.body.includes('\n\n\n'));
});

test('help guide: unique topics in known sections, every sentence in French, and French stays French', () => {
  assert.equal(new Set(HELP.map(t => t.id)).size, HELP.length);
  for (const t of HELP) { assert.ok((HELP_SECTIONS as readonly string[]).includes(t.section), t.id); assert.ok(t.summary && (t.body?.length || t.steps?.length), t.id); }
  const missing = helpStrings().filter(s => tr(s) === s);
  assert.deepEqual(missing, []);
  for (const s of helpStrings()) assert.equal(tr(tr(s)), tr(s), s);
});

test('help guide search finds the right topic in English, French and Roman Urdu', () => {
  const first = (q: string) => searchHelp(q, 3).map(t => t.id);
  assert.equal(first('How do I add a staff member and give them a PIN?')[0], 'staff-codes');
  assert.ok(first('comment relier la télé de l’atelier').includes('tv-screen'));
  assert.ok(first('visiteurs par ville').includes('analytics'));
  assert.ok(first('naya kapra kaise add karun photo se').includes('add-fabric'));
  // Urdu and Arabic script: found even when the Help AI cannot be reached
  assert.equal(first('اسٹاف کے فون پر نئے آرڈر کا الرٹ کیسے آن کروں؟')[0], 'staff-app');
  assert.equal(first('ٹی وی کو کیسے جوڑوں')[0], 'tv-screen');
  assert.ok(first('نیا کپڑا تصویر سے کیسے ڈالوں').includes('add-fabric'));
  assert.ok(first('كيف أضيف موظفا جديدا؟').includes('staff-codes'));
  assert.equal(first('أين أرى تقييمات العملاء؟')[0], 'reviews', 'a short word (ارى) never matches inside a longer one (خریداری)');
  assert.deepEqual(searchHelp('???'), []);
  assert.deepEqual(searchHelp('؟؟ ،،'), []);
});

test('help AI answers are checked: plain text, in the question’s alphabet', () => {
  assert.equal(script('Comment ajouter un employé ?'), 'latin');
  assert.equal(script('كيف أضيف موظفا جديدا؟'), 'arabic');
  assert.equal(script('staff ka code kaise banaun'), 'latin');
  assert.equal(script('عملے کا code کیسے بناؤں'), 'arabic');
  assert.equal(cleanAnswer('**Ouvrez** Équipe, codes et écran TV.', 'Comment ajouter un employé ?'), 'Ouvrez Équipe, codes et écran TV.');
  assert.equal(cleanAnswer('Open Staff, PINs and TV screen.', 'كيف أضيف موظفا جديدا؟'), null, 'an Arabic question needs an Arabic answer');
  assert.ok(cleanAnswer('افتح صفحة Staff, PINs and TV screen ثم اكتب اسم الموظف واضغط على Create the code.', 'كيف أضيف موظفا جديدا؟'), 'button names may stay in English');
  assert.equal(cleanAnswer('افتح الصفحة واكتب الاسم', 'How do I add staff?'), null);
  assert.equal(cleanAnswer('   ', 'How?'), null);
});
