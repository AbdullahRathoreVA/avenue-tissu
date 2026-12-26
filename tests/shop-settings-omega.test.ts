// Project Omega, package A: the two small contracts the storefront reads.
// C6: the shop settings carry `orderBy` (the season's last day to order) only when the owner gave a real date.
// C5: the measurement events accept the new names and the short `x` field, and the owner sees the funnel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHOP_SETTINGS, orderByOf, parseShopSettings, parseShopState, shopState, validateShopSettings } from '../src/core/shop-settings.ts';
import { FUNNEL, KINDS, X_SHAPE, cleanX, visits } from '../src/worker/visits.ts';
import { d1 } from '../scripts/d1-local.ts';
import type { Env } from '../src/worker/chat.ts';

test('C6: orderBy is a real day written YYYY-MM-DD, kept by the settings and the public state, absent otherwise', () => {
  assert.equal(orderByOf('2026-12-18'), '2026-12-18');
  for (const bad of ['', '18/12/2026', '2026-13-01', '2026-02-30', '2026-12-18T10:00', 20261218, null, undefined]) assert.equal(orderByOf(bad), undefined, String(bad));
  const base = { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {} };
  assert.deepEqual(parseShopSettings(base), { ...base }, 'no date: the key is absent, older readers see what they always saw');
  assert.equal(parseShopSettings({ ...base, orderBy: '2026-12-18' }).orderBy, '2026-12-18');
  assert.equal(parseShopSettings({ ...base, orderBy: 'soon' }).orderBy, undefined);
  assert.equal(validateShopSettings({ ...base, orderBy: '2026-12-18' }).ok, true);
  assert.equal(validateShopSettings({ ...base, orderBy: '' }).ok, true, 'an emptied field removes the date');
  assert.equal(validateShopSettings({ ...base, orderBy: 'vendredi' }).ok, false);
  const st = shopState(parseShopSettings({ ...base, orderBy: '2026-12-18' }), 3);
  assert.equal(st.orderBy, '2026-12-18');
  assert.equal(parseShopState(JSON.parse(JSON.stringify(st)))?.orderBy, '2026-12-18');
  assert.equal('orderBy' in shopState(DEFAULT_SHOP_SETTINGS), false);
  assert.equal(parseShopState({ ...st, orderBy: '<script>' })?.orderBy, undefined);
});

test('C5: the x field is a short list of pairs from fixed keys', () => {
  assert.equal(String(X_SHAPE), String(/^[a-z]{1,4}=[\w.,-]{1,24}(;[a-z]{1,4}=[\w.,-]{1,24}){0,5}$/));
  for (const ok of ['g=dress', 'cm=250;val=750;g=skirt;s=40', 'n=3', 'cty=FR', 'pos=4', 'exp=b', 'cm=50;val=150;n=1;g=dress;s=38;exp=a']) assert.equal(cleanX(ok), ok, ok);
  for (const bad of ['', 'email=a@b.fr', 'q=robe rouge', 'g=', 'g=dress;', 'zz=1', 'cm=1;cm=2;cm=3;cm=4;cm=5;cm=6;cm=7', 'g=<b>', 42, null, 'g=' + 'a'.repeat(25)]) assert.equal(cleanX(bad), null, String(bad));
  for (const k of ['view_item_list', 'select_item', 'hero_next', 'hero_cta', 'select_colour', 'select_garment', 'view_real_photo', 'open_3d', 'length_help', 'view_cart', 'remove_from_cart', 'add_shipping_info', 'checkout_error', 'filter_use', 'journal_read', 'journal_to_product', 'chat_open', 'chat_to_product', 'page_view', 'view_item', 'add_to_cart', 'begin_checkout', 'add_payment_info', 'purchase', 'search', 'sign_up'])
    assert.ok((KINDS as readonly string[]).includes(k), k);
  assert.deepEqual([...FUNNEL], ['page_view', 'view_item_list', 'view_item', 'add_to_cart', 'view_cart', 'begin_checkout', 'add_shipping_info', 'add_payment_info', 'purchase']);
});

const DB = d1(), KEY = 'k'.repeat(40), env = { DB, ADMIN_TOKEN: KEY } as unknown as Env, BASE = 'https://shop.test';
const send = (b: Record<string, unknown>) => { const url = new URL(BASE + '/api/analytics/visit'); return visits(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify(b) }), env, url); };
const admin = async (path: string) => { const url = new URL(BASE + path); const r = await visits(new Request(url, { headers: { authorization: 'Bearer ' + KEY } }), env, url); return { status: r.status, json: await r.json() as Record<string, never> }; };
const stored = () => (DB as unknown as { prepare(q: string): { all(): Promise<{ results: { sid: string; kind: string; label: string; x: string | null }[] }> } }).prepare('SELECT sid, kind, label, x FROM visit_events ORDER BY id').all().then(r => r.results);

test('C5: events are stored with their x; a search never keeps words; the owner reads the funnel', async () => {
  const sid = (n: number) => `${'a'.repeat(15)}${n}`.padEnd(16, '0');
  const ev = (n: number, kind: string, extra: Record<string, unknown> = {}) => send({ consent: 'analytics', sid: sid(n), path: '/fr/', kind, device: 'phone', channel: 'direct', ...extra });
  const first = await ev(1, 'page_view');
  assert.ok(first.status === 204 || first.status === 200, String(first.status));
  await ev(1, 'view_item_list', { label: 'tissus-habillement' });
  await ev(1, 'view_item', { label: 'Peach « Roses »' });
  await ev(1, 'select_garment', { label: 'skirt' });
  await ev(1, 'add_to_cart', { label: 'Peach « Roses »', x: 'cm=250;val=750;g=skirt;s=40' });
  await ev(1, 'view_cart', { x: 'cm=250;val=750;n=1' });
  await ev(1, 'begin_checkout', { x: 'cm=250;val=750;n=1' });
  await ev(2, 'page_view');
  await ev(2, 'view_item', { label: 'Peach « Pois »' });
  await ev(2, 'add_to_cart', { label: 'Peach « Pois »', x: 'cm=100;val=300;email=a@b.fr' });
  await ev(2, 'search', { label: 'robe rouge pour ma fille', x: 'n=3' });
  await ev(3, 'page_view');
  await ev(3, 'made_up_event', { label: 'x' });
  assert.equal((await send({ sid: sid(4), path: '/fr/', kind: 'page_view' })).status, 204);
  const rows = await stored();
  assert.ok(!rows.some(r => r.sid === sid(4)), 'without the consent marker nothing is kept');
  const of = (n: number, kind: string) => rows.filter(r => r.sid === sid(n) && r.kind === kind);
  assert.equal(of(1, 'add_to_cart')[0].x, 'cm=250;val=750;g=skirt;s=40');
  assert.equal(of(1, 'select_garment')[0].label, 'skirt');
  assert.equal(of(2, 'add_to_cart')[0].x, null, 'an x with an unknown key is dropped whole, the event is kept');
  assert.equal(of(2, 'search')[0].label, '', 'search words are never stored');
  assert.equal(of(2, 'search')[0].x, 'n=3');
  assert.equal(of(3, 'made_up_event').length, 0);
  assert.equal(of(3, 'page_view').length, 2, 'an unknown name counts as a page view');

  assert.equal((await visits(new Request(BASE + '/api/admin/funnel'), env, new URL(BASE + '/api/admin/funnel'))).status, 401);
  const f = await admin('/api/admin/funnel?days=7');
  assert.equal(f.status, 200);
  const step = (k: string) => (f.json.steps as { kind: string; visits: number }[]).find(s => s.kind === k)!.visits;
  assert.deepEqual([step('page_view'), step('view_item_list'), step('view_item'), step('add_to_cart'), step('view_cart'), step('begin_checkout'), step('purchase')], [3, 1, 2, 2, 1, 1, 0]);
  assert.deepEqual(f.json.basket, { cm: 250, valMinor: 750 });
  assert.ok((f.json.others as { kind: string }[]).some(o => o.kind === 'select_garment'));
});

test('owner’s point 8: the model panel changes every 3 seconds unless the owner saved 3 to 12; older readers see no new key until then', async () => {
  const { PANEL_SECONDS_DEFAULT, panelSeconds, panelSecondsOf } = await import('../src/core/shop-settings.ts');
  assert.equal(PANEL_SECONDS_DEFAULT, 3);
  assert.equal(panelSeconds(DEFAULT_SHOP_SETTINGS), 3, 'nothing saved: 3 seconds, whatever the older heroSeconds says');
  assert.equal(panelSeconds(null), 3);
  for (const ok of [3, 4, 7, 12]) assert.equal(panelSecondsOf(ok), ok);
  for (const bad of [2, 13, 3.5, '3', null, undefined, NaN]) assert.equal(panelSecondsOf(bad), undefined, String(bad));
  const base = { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {} };
  assert.equal('panelSeconds' in parseShopSettings(base), false);
  assert.equal(parseShopSettings({ ...base, panelSeconds: 3 }).panelSeconds, 3);
  assert.equal(parseShopSettings({ ...base, panelSeconds: 40 }).panelSeconds, undefined, 'out of range: dropped, the shop falls back to 3');
  assert.equal(validateShopSettings({ ...base, panelSeconds: 3 }).ok, true);
  assert.equal(validateShopSettings({ ...base, panelSeconds: 12 }).ok, true);
  for (const bad of [2, 13, 5.5, '5']) { const r = validateShopSettings({ ...base, panelSeconds: bad }); assert.equal(r.ok, false, String(bad)); assert.match((r as { error: string }).error, /3 to 12/); }
  const st = shopState(parseShopSettings({ ...base, panelSeconds: 4 }), 2);
  assert.equal(st.panelSeconds, 4);
  assert.equal(parseShopState(JSON.parse(JSON.stringify(st)))?.panelSeconds, 4);
  assert.equal(panelSeconds(parseShopState(JSON.parse(JSON.stringify(shopState(DEFAULT_SHOP_SETTINGS))))), 3);
  assert.equal('panelSeconds' in shopState(DEFAULT_SHOP_SETTINGS), false);
});
