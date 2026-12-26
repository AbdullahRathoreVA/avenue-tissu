// The in-season family first (Abdullah, 10 Dec 2026): « velvet is in season: put the velours family at the very top of the
// shop now (menu, listings, home), as an owner setting per season (winter and Christmas: velours first) ». Owner writes
// « Velour »: the shop always shows the family's name in the page's language. No empty place while no velours exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_FAMILY_ORDER, familyKey, familyLead, familyPublicName, leadFirst, parseFamilyOrder, publicFamiliesIn, yearPart } from '../src/core/fabric-family.ts';
import { parseShopState, sameShop, shopState, validateShopSettings, DEFAULT_SHOP_SETTINGS } from '../src/core/shop-settings.ts';

test('winter and Christmas: velours leads; the rest of the year keeps the usual order; the owner may change each season', () => {
  assert.deepEqual(DEFAULT_FAMILY_ORDER, { winter: ['velours'], christmas: ['velours'], autumn: ['velours'], spring: ['popeline', 'peach'], summer: ['popeline', 'peach'] });
  assert.equal(yearPart('2026-12-10'), 'winter');
  assert.equal(yearPart('2027-02-28'), 'winter');
  assert.equal(yearPart('2027-03-01'), 'spring');
  assert.deepEqual(familyLead('2026-12-10', undefined, 'christmas'), ['velours']);
  assert.deepEqual(familyLead('2027-01-20', undefined, null), ['velours']);
  assert.deepEqual(familyLead('2027-07-01', undefined, 'summer'), ['popeline', 'peach'], 'owner, 11 Dec 2026: poplin and peach lead in spring and summer');
  assert.deepEqual(familyLead('2027-07-01', { summer: ['satin', 'popeline'] }, null), ['satin', 'popeline']);
  assert.deepEqual(familyLead('2026-12-20', { christmas: ['satin'] }, 'christmas'), ['satin'], 'the owner’s Christmas list wins');
  assert.deepEqual(familyLead('2027-01-20', { winter: [] }, null), [], 'an empty list: no family leads');
});

test('Owner’s « Velour » is the velours family, shown in each page’s language', () => {
  assert.equal(familyKey('Velour'), 'velours');
  assert.deepEqual(parseFamilyOrder({ winter: ['Velour', 'Satin', 'velours'], nope: ['x'] }), { winter: ['velours', 'satin'] });
  const names = ['fr', 'en', 'es', 'de', 'it', 'ar'].map(l => familyPublicName('velours', l as never));
  assert.deepEqual(names, ['Velours', 'Velvet', 'Terciopelo', 'Samt', 'Velluto', 'مخمل']);
  assert.ok(!names.includes('Velour'));
});

test('lead first is stable and leaves no empty place when no velours fabric exists', () => {
  const ps = [{ id: 'a', family: 'peach' }, { id: 'b', family: 'satin' }, { id: 'c', family: 'velours' }, { id: 'd', family: 'peach' }];
  assert.deepEqual(leadFirst(ps, p => p.family, ['velours']).map(p => p.id), ['c', 'a', 'b', 'd']);
  const fams = publicFamiliesIn([{ family: 'peach' }, { family: 'satin' }]);
  assert.deepEqual(leadFirst(fams, f => f.key, ['velours']).map(f => f.key), ['peach', 'satin'], 'no velours: nothing is added');
});

test('the owner’s setting is checked, kept, and reaches the shop live as ShopState.lead', () => {
  assert.equal(validateShopSettings({ ...DEFAULT_SHOP_SETTINGS, familyOrder: { winter: ['velours', 'satin'] } }).ok, true);
  assert.equal(validateShopSettings({ ...DEFAULT_SHOP_SETTINGS, familyOrder: { monsoon: ['velours'] } }).ok, false);
  assert.equal(validateShopSettings({ ...DEFAULT_SHOP_SETTINGS, familyOrder: { winter: 'velours' } }).ok, false);
  const s = { ...DEFAULT_SHOP_SETTINGS, familyOrder: { winter: ['satin', 'velours'] } };
  const st = shopState(s, 3, undefined, undefined, '2027-01-15');
  assert.deepEqual(st.lead, ['satin', 'velours']);
  assert.deepEqual(parseShopState(JSON.parse(JSON.stringify(st)))!.lead, ['satin', 'velours']);
  assert.equal(sameShop(st, shopState(DEFAULT_SHOP_SETTINGS, 3, undefined, undefined, '2027-01-15')), false, 'a new order is a new shop state');
  assert.deepEqual(shopState(DEFAULT_SHOP_SETTINGS, 3, undefined, undefined, '2027-07-15').lead, ['popeline', 'peach'], 'summer: poplin, then peach');
});

test('the build puts the in-season family first in the Fabrics menu, the fabric list and the home page', () => {
  const ROOT = resolve('.real-test/season-family'), REAL = join(ROOT, 'real');
  rmSync(ROOT, { recursive: true, force: true }); mkdirSync(ROOT, { recursive: true });
  cpSync('tests/fixtures/real', REAL, { recursive: true });
  const cat = JSON.parse(readFileSync(join(REAL, 'catalogue.json'), 'utf8'));
  cat.designs[0].family = 'peach'; cat.designs[1].family = 'velours';
  // no starred fabric here: the star leads every row by the owner's choice, before any season
  for (const f of Object.values(cat.settings.flags as Record<string, { star?: boolean }>)) delete f.star;
  writeFileSync(join(REAL, 'catalogue.json'), JSON.stringify(cat));
  const [A, B] = cat.designs.map((d: { ref: string }) => d.ref.toLowerCase());
  const build = (day: string) => {
    const out = join(ROOT, `dist-${day}`);
    execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${REAL}`, `--out=${out}`, `--today=${day}`], { stdio: 'pipe' });
    const home = readFileSync(join(out, 'fr/index.html'), 'utf8');
    const menu = /<ul role="list" class="tissu-fams">([\s\S]*?)<\/ul>/.exec(home)![1];
    const fams = [...menu.matchAll(/data-fam="([^"]+)"/g)].map(m => m[1]);
    const list = readFileSync(join(out, 'fr/tissus/index.html'), 'utf8');
    const cards = [...list.matchAll(/<article class="card[^"]*" data-id="([^"]+)"/g)].map(m => m[1]).filter(id => id === A || id === B);
    const state = JSON.parse(readFileSync(join(out, 'data/shop-state.json'), 'utf8'));
    const panel = /"list":\[([^\]]*)\]/.exec(home)?.[1] || '';
    const favs = [...home.matchAll(/data-fav="([^"]+)"/g)].map(m => m[1].split('~')[0]).filter(id => id === A || id === B);
    const famOf = Object.fromEntries([...list.matchAll(/<article class="card[^"]*" data-id="([^"]+)" data-real="1" data-fam="([^"]*)"/g)].map(m => [m[1], m[2]]));
    return { fams, cards, favs, famOf, lead: state.lead, panelFirst: panel.split(',')[0]?.replace(/"/g, '') };
  };
  const winter = build('2026-12-10');
  assert.deepEqual(winter.fams.slice(0, 2), ['velours', 'peach'], 'menu: velours first in winter');
  assert.equal(winter.cards[0], B, 'list: the velours fabric first');
  assert.deepEqual(winter.lead, ['velours']);
  // (since the ship of 12 Dec 2026 the leading fabric comes as several colours: fabric~colour)
  if (winter.panelFirst) assert.equal(winter.panelFirst.split('~')[0], B, 'home: the velours fabric first');
  // fixer round: « Nos coups de cœur » too (it reordered by its own rule and put velours last), and each card names its
  // family so the list follows a later change of season or of the owner's order without a deploy (client/listing.ts)
  assert.equal(winter.favs[0], B, 'home favourites: the velours fabric first');
  assert.deepEqual([winter.famOf[A], winter.famOf[B]], ['peach', 'velours']);
  const summer = build('2027-07-01');
  assert.deepEqual(summer.fams.slice(0, 2), ['peach', 'velours'], 'menu: the usual order in summer');
  assert.equal(summer.cards[0], A);
  assert.deepEqual(summer.lead, ['popeline', 'peach']);
  assert.ok(existsSync(join(ROOT, 'dist-2027-07-01/en/index.html')));
  assert.match(readFileSync(join(ROOT, 'dist-2026-12-10/en/index.html'), 'utf8'), /<span class="tissu-fname">Velvet<\/span>/);
  // the 3D Studio lights the velours fabric as velvet (release 10 Dec 2026, core/tryon.ts clothOf)
  const page = readFileSync(join(ROOT, 'dist-2026-12-10/fr/studio-3d/index.html'), 'utf8');
  assert.match(page, new RegExp(`"id":"${B}"[^}]*?"cloth":"velvet"|&quot;id&quot;:&quot;${B}&quot;.*?&quot;cloth&quot;:&quot;velvet&quot;`));
});

test('fixer round: the home panel and the favourites put the in-season families first, after the starred ones', async () => {
  const { panelList, favouriteList } = await import('../src/core/shop-settings.ts');
  const items = [{ id: 'p1', real: true, fam: 'peach', model: true }, { id: 'p2', real: true, fam: 'peach', model: true }, { id: 'v1', real: true, fam: 'velours', model: true }];
  const st = { samplesOnShop: false, star: [] as string[], panel: [] as string[] };
  assert.deepEqual(panelList(items, { ...st, lead: ['velours'] }, null).map(x => x.id), ['v1', 'p1', 'p2']);
  assert.deepEqual(favouriteList(items, { ...st, lead: ['velours'] }, null, 3).map(x => x.id), ['v1', 'p1', 'p2']);
  assert.deepEqual(favouriteList(items, st, null, 3).map(x => x.id), ['p1', 'p2', 'v1'], 'no lead: the shop order');
  assert.deepEqual(favouriteList(items, { ...st, star: ['p2'], lead: ['velours'] }, null, 3).map(x => x.id), ['p2', 'v1', 'p1'], 'the owner’s star first');
});
