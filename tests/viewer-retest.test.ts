// The three honest fixes named by the final viewer buying re-test (28 Dec 2026, 8.1 / 10). One test per fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { panelList } from '../src/core/shop-settings.ts';
import { parcelBar, ticketDelivery, ticketQuote, type DeliveryWords } from '../src/core/atelier-delivery.ts';
import * as A from '../src/core/atelier.ts';
import { DEFAULT_DELIVERY } from '../src/core/shipping.ts';

const src = (f: string) => readFileSync(f, 'utf8');
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'] as const;
const dict = async (l: string) => (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
const unesc = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// a winter shop of its own, built on 28 Dec 2026: a plain velvet roll first in the shop's order (no sewing idea), then a
// sequin velvet with its model pictures, then a printed fabric sold as a fixed piece of 3 m (with its model)
const FX = '.real-test/viewer-retest-fx', OUT = '.real-test/viewer-retest';
rmSync(FX, { recursive: true, force: true }); rmSync(OUT, { recursive: true, force: true }); mkdirSync(FX, { recursive: true });
cpSync('tests/fixtures/real', FX, { recursive: true });
{
  const cat = JSON.parse(src('tests/fixtures/real/catalogue.json'));
  const [a, b] = cat.designs, uid = (s: string) => s.replace(/^0f1ce5e0/, '0f1ce5e9');
  const piece = { ...a, id: uid(a.id), ref: 'LSV-900003', name: 'Gamma (essai)', nameI18n: Object.fromEntries(Object.entries(a.nameI18n).map(([k, v]) => [k, String(v).replace(/Alpha|ألفا/, 'Gamma')])),
    sellUnit: 'piece', pieceCm: 300, colours: a.colours.map((c: { id: string; sku: string }, i: number) => ({ ...c, id: uid(c.id), sku: `LSV-900003-0${i + 1}` })) };
  const plain = { ...a, type: 'velours', family: 'velours', material: 'velvet', pattern: 'solid', seasons: ['autumn', 'winter'], cover: 'photo', colours: a.colours.map((c: object) => ({ ...c, images: [] })) };
  const sequin = { ...b, type: 'velours', family: 'velours', material: 'velvet', pattern: 'embroidered', seasons: ['autumn', 'winter'] };
  cat.designs = [plain, sequin, piece];
  cat.settings = { ...cat.settings, samplesOnShop: false, flags: {} };   // no hero product flagged by the owner
  writeFileSync(join(FX, 'catalogue.json'), JSON.stringify(cat));
}
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${FX}`, `--out=${OUT}`, '--sample-models=none', '--today=2026-12-28'], { stdio: 'pipe' });
/** every built real fabric page of a language */
const fabricPages = (l: string) => {
  const out: { f: string; h: string }[] = [];
  for (const d of readdirSync(join(OUT, l)).filter(d => !d.includes('.'))) {
    const dir = join(OUT, l, d);
    for (const s of readdirSync(dir).filter(s => !s.includes('.'))) {
      const f = join(dir, s, 'index.html');
      if (existsSync(f)) { const h = src(f); if (h.includes('data-buy data-real')) out.push({ f, h }); }
    }
  }
  return out;
};

test('re-test fix 1: with no hero product flagged, the winter hero opens on an in-season fabric that has a sewing idea', () => {
  const st = { samplesOnShop: false, star: [] as string[], panel: [] as string[] };
  const items = [{ id: 'v~1', pid: 'v', real: true, fam: 'velours' }, { id: 'v~2', pid: 'v', real: true, fam: 'velours' }, { id: 'p1', real: true, fam: 'peach', model: true },
    { id: 'vs', real: true, fam: 'velours', model: true }, { id: 'vr', real: true, fam: 'velours' }, { id: 'vd', real: true, fam: 'velours', model: true }];
  assert.deepEqual(panelList(items, { ...st, lead: ['velours'] }, 'christmas').map(x => x.id), ['vs', 'v~1', 'v~2', 'vr', 'vd', 'p1'], 'the sequin velvet with its model opens; velvet still leads');
  assert.deepEqual(panelList(items, { ...st, lead: ['velours'] }, null)[0].id, 'vs', 'winter without an event too');
  // the owner's flags still decide, a plain roll included
  assert.deepEqual(panelList(items, { ...st, panel: ['vr'], lead: ['velours'] }, null).map(x => x.id), ['vr']);
  assert.deepEqual(panelList(items, { ...st, star: ['vd'], lead: ['velours'] }, null).map(x => x.id), ['vd']);
  // the families keep their order: with no velvet sewing idea, velvet still leads (owner, 12 Dec 2026)
  const noVelvetIdea = items.map(x => x.fam === 'velours' ? (({ model, ...y }) => y)(x) : x);
  assert.deepEqual(panelList(noVelvetIdea, { ...st, lead: ['velours'] }, null).map(x => x.id), ['v~1', 'v~2', 'vs', 'vr', 'vd', 'p1']);
  // summer: poplin leads; its fabric with a model opens, peach follows
  const summer = [{ id: 'o1', real: true, fam: 'popeline' }, { id: 'o2', real: true, fam: 'popeline', model: true }, { id: 'p1', real: true, fam: 'peach', model: true }];
  assert.deepEqual(panelList(summer, { ...st, lead: ['popeline', 'peach'] }, null).map(x => x.id), ['o2', 'o1', 'p1']);
  // no fabric with a model picture at all: nothing to open on, the order is as before
  const bare = items.map(({ model, ...x }) => x);
  assert.deepEqual(panelList(bare, { ...st, lead: ['velours'] }, null).map(x => x.id), ['v~1', 'v~2', 'vs', 'vr', 'vd', 'p1']);
  // the built home pages (the live state is applied in the browser with the same function)
  for (const l of LANGS) {
    const h = src(join(OUT, l, 'index.html'));
    const d = JSON.parse(/<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/.exec(h)![1]) as { list: string[]; items: { id: string; fam: string; hasModel?: 1; model?: object }[] };
    const lead = JSON.parse(/"lead":(\[[^\]]*\])/.exec(h)?.[1] || '[]') as string[];
    const by = new Map(d.items.map(x => [x.id, x])), list = d.list.map(id => by.get(id)!), first = list[0];
    assert.ok(first.hasModel && first.model, `${l}: the hero opens on a fabric with its sewing idea (${first.id})`);
    assert.deepEqual(lead, ['velours'], `${l}: velvet leads in winter`);
    assert.equal(first.id.split('~')[0], 'lsv-900002', `${l}: the sequin velvet opens, not the plain roll listed before it`);
    assert.equal(first.fam, 'velours', l);
    assert.ok(list.some(x => x.id.startsWith('lsv-900001')), `${l}: the plain velvet still rotates`);
    assert.ok(list.findIndex(x => x.fam !== 'velours') > list.findIndex(x => x.id.startsWith('lsv-900001')), `${l}: velvet before the other fabrics`);
    const panel = /<div class="mp" data-model-panel[\s\S]*?<\/div>\s*<div class="mp-info"/.exec(h)?.[0] || '';
    assert.match(panel, /data-mp-bubble[^>]*hidden><img data-src="[^"]+"/, `${l}: its sewing idea waits in the bubble`);
  }
});

test('re-test fix 2: on a phone the two notes stand under the colour chips; wider screens keep them under the pictures', async () => {
  for (const l of LANGS) {
    const t = await dict(l);
    const pages = fabricPages(l);
    assert.equal(pages.length, 3, `${l}: the three fabric pages built`);
    for (const { f, h } of pages) {
      const gal = /<section class="gallery rg"[\s\S]*?<\/section>/.exec(h)?.[0] || '';
      const note = /<p class="note rg-note" data-rg-note>([^<]*)<\/p>/.exec(gal)?.[1];
      assert.ok(note, `${f}: the gallery keeps its note (wide screens)`);
      const m = /<\/fieldset><div class="pdp-notes-m" data-notes-m><p class="note" data-rg-note-m>([^<]*)<\/p>(<p class="note" data-rg-more-m>([^<]*)<\/p>)?<\/div>/.exec(h);
      assert.ok(m, `${f}: the copy right under the colour chips`);
      assert.equal(m![1], note, `${f}: the same note`);
      assert.ok([t['pdp.photoNote'], t['pdp.idea.note']].includes(unesc(m![1])), `${f}: in the page's language`);
      assert.equal(!!m![2], gal.includes('data-rg-more'), `${f}: the second note exactly when the gallery has it`);
      if (m![3]) assert.equal(unesc(m![3]), t['pdp.idea.more'], f);
      assert.ok(h.indexOf('data-notes-m') < h.indexOf('class="qty"'), `${f}: before the length`);
    }
  }
  const css = src('src/styles/site.css');
  assert.match(css, /\.pdp-notes-m\{display:none\}@media\(max-width:719px\)\{\.pdp-notes-m\{display:block;[^}]*\}[^@]*\.at-pdp \.gallery>:is\(\.rg-note,\.rg-more\)\{display:none\}\}/,
    'phones (up to 719 px) show the copy and hide the gallery\'s');
  assert.match(src('src/client/cloth-view.ts'), /\.rg\.gallery\.rg-inspect>\.rg-note\{display:block;/, 'the close view keeps its note on a phone');
  assert.equal((css.match(/pdp-notes-m/g) || []).length, 3, 'no rule for wider screens: they are unchanged');
  assert.match(src('src/client/gallery.ts'), /if \(copy\) copy\.textContent = noteFor\(i\);/, 'the copy follows the picture shown, as the note does');
});

const CONFIRMED: A.ShopDelivery = { ...DEFAULT_DELIVERY, confirmed: true };
test('re-test fix 3: never « X m more for the same postage » for a fabric sold as a fixed piece', async () => {
  const metre = { unit: 'm' as const, gsm: 120, widthCm: 145 }, piece = { unit: 'piece' as const, gsm: 220, widthCm: 140 };
  let shown = 0;
  for (const l of LANGS) {
    const t = await dict(l);
    const words: DeliveryWords = { post: t['at.t.post'], total: t['cart.total'], more: t['at.more'], country: t['at.t.country'], parcel: t['at.parcel'], upTo: t['at.upTo'], none: t['co.noShip'], ladderCap: t['at.ladderCap'], services: { home: t['co.ship.home'], relay: t['co.ship.relay'] } };
    const head = t['at.more'].split('{len}')[0].trim() || t['at.more'].split('{len}')[1].trim();
    for (const country of ['FR', 'DE', 'CH']) {
      const base = { country, cfg: CONFIRMED, day: '2026-12-28', lang: l, words };
      // the product page of a piece: one or two pieces in the parcel, the page's own fabric is the piece
      for (const qty of [1, 2]) {
        const html = ticketDelivery({ ...base, lines: [A.parcelLine(piece, qty, 1500 * qty)], subtotalMinor: 1500 * qty, extra: piece, stepCm: 100 });
        assert.match(html, /data-t-postage/, `${l} ${country}: the postage is still shown`);
        assert.doesNotMatch(html, /data-t-more/, `${l} ${country}: no « more » sentence on a piece`);
        assert.ok(!html.includes(head), `${l} ${country}: « ${head} » absent`);
      }
      // a basket of pieces only: the basket names no metre fabric (client/pages.ts passes no extra)
      const bar = parcelBar({ ...base, lines: [A.parcelLine(piece, 2, 3000)], subtotalMinor: 3000 });
      assert.match(bar, /data-parcel-bar/, `${l} ${country}: the parcel bar is still drawn`);
      assert.doesNotMatch(bar, /at-parcel-more/, `${l} ${country}: no « more » in a basket of pieces`);
      // a fabric by the metre keeps its sentence (the control)
      const lines = [A.parcelLine(metre, 100, 500)], o = { ...base, lines, subtotalMinor: 500, extra: metre, stepCm: 100 };
      if (ticketQuote(o)!.moreCm >= 100) { shown++; assert.match(ticketDelivery(o), /data-t-more/, `${l} ${country}: metres keep it`); assert.match(parcelBar(o), /at-parcel-more/); }
    }
  }
  assert.ok(shown > 0, 'the sentence still shows for fabrics by the metre');
  // the basket speaks of its last fabric by the metre, else of nothing; the product page passes its own unit
  const pages = src('src/client/pages.ts');
  assert.match(pages, /const lastM = \[\.\.\.lines\]\.reverse\(\)\.map\([^\n]*\.find\(p => p\?\.unit === 'm'\);\n\s*const more = lastM \? \{ extra: \{ unit: 'm' as const/);
  assert.match(src('src/client/pdp.ts'), /parcel: \{ unit: 'm' \| 'piece'; [^}]*\} = \{ unit: p\.unit \}/);
  // the built product pages of the pieces carry their unit to that script, in every language
  for (const l of LANGS) {
    const pcs = fabricPages(l).filter(x => /data-parcel='\{"unit":"piece"/.test(x.h));
    assert.ok(pcs.length >= 1, `${l}: fixed pieces built with their unit`);
  }
});
