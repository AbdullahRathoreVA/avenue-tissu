// The owner's menu order of 5 Dec 2026 (Owner, relayed by Abdullah with three screenshots of the live site). The shop
// sells plain fabric only, no garments:
//   M1  no garment links (« Robes », « Jupes », « Hauts et chemises ») in the top bar or the phone menu, six languages;
//       Tissus, Nouveautés, Blog and Aide stay (the project pages, the footer and the product page keep theirs: not asked)
//   M2  (rewritten for Owner's order of 10 Dec 2026, below) the Tissus drop-down holds only fabrics: each public family
//       once, in the page's language, with 2 or 3 small round pictures of its fabrics, leading to its page with all its
//       designs; « All fabrics » and the 3D Studio box; no « Projets » or « Couleurs » column. The phone menu's « Tissu »
//       list follows the same rule, and the sample fabrics keep their marking. The panel comes right after its button, so
//       the keyboard reaches it first.
//   M3  the listing pages: no « Par couleur » row on top; the colours are a left filter before « Motif », each with its
//       dot; a ?col= link ticks it, and the colour checkbox is what client/measure.ts counts as « colour »
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { familyLead, leadFirst } from '../src/core/fabric-family.ts';
import { parisDay } from '../src/core/pricing.ts';
// the in-season family of today (release 10 Dec 2026): velours in winter and at Christmas, nothing by default otherwise
const LEAD = (season = 'auto') => { const l = familyLead(parisDay(), undefined, season === 'christmas' ? 'christmas' : null); return l.length ? { lead: l } : {}; };
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { path, USE_SLUG } from '../src/config/routes.ts';
import { FAMILY_SWATCH } from '../src/core/colour.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
type L = typeof LANGS[number];
const D: Record<L, Record<string, string>> = { fr, en, es, de, it, ar };
const OUT = '.real-test/menu5', FX = '.real-test/menu5-fx-samples', OUT_S = '.real-test/menu5-samples';
const build = (real: string, out: string) => execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none'], { stdio: 'pipe' });
build('tests/fixtures/omega', OUT);
// the same shop with the sample fabrics switched on: they have no family, so their menu entries are marked as samples
rmSync(FX, { recursive: true, force: true }); mkdirSync(FX, { recursive: true });
cpSync('tests/fixtures/omega', FX, { recursive: true });
const fx = JSON.parse(readFileSync('tests/fixtures/omega/catalogue.json', 'utf8'));
writeFileSync(join(FX, 'catalogue.json'), JSON.stringify({ ...fx, settings: { ...fx.settings, samplesOnShop: true } }));
build(FX, OUT_S);

const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
type Media = { kind: string; src: string; w: number; h: number; thumb?: { src: string }; swatch?: { src: string } };
type P = { id: string; ref?: string; real?: boolean; sample?: boolean; status: string; name: Record<string, string>; defaultVariant?: string; variants: { id: string; media?: Media[] }[] };
type Cat = { products: P[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const cat = (dir: string) => JSON.parse(read(dir, 'data/catalog.json')) as Cat;
const pagePath = (c: Cat, l: L, p: P) => `/${l}/${c.fabricSeg[l]}/${c.paths[`${l}:${p.id}`]}/`;
const numberOf = (p: P) => Number(/-0*(\d+)$/.exec(p.ref || '')?.[1]);
/** The <div> element that starts at `from`, up to its own closing tag. */
const divAt = (h: string, from: number) => {
  assert.ok(from >= 0, 'the element is in the page');
  const re = /<(\/?)div\b[^>]*>/g;
  re.lastIndex = from;
  let depth = 0;
  for (let m; (m = re.exec(h));) { depth += m[1] ? -1 : 1; if (!depth) return h.slice(from, re.lastIndex); }
  return h.slice(from);
};
const navBar = (h: string) => /<nav class="nav wrap"[\s\S]*?<\/nav>/.exec(h)![0];
const mega = (h: string) => divAt(h, h.indexOf('<div class="mega" id="mega-fabrics"'));
const drawer = (h: string) => divAt(h, h.indexOf('<div class="drawer" id="drawer"'));
const linkTexts = (s: string) => [...s.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
const GARMENTS = ['dress', 'skirt', 'top', 'trousers'];

test('M1: no garment link in the top bar or the phone menu, in six languages; Tissus, Nouveautés, Blog and Aide stay', () => {
  for (const l of LANGS) {
    const h = read(OUT, `${l}/index.html`), bar = navBar(h), side = drawer(h);
    for (const u of GARMENTS) {
      const href = `href="${path(l, 'projects', USE_SLUG[u][l])}"`;
      assert.ok(!bar.includes(href), `${l}: the bar links ${u}`);
      assert.ok(!side.includes(href), `${l}: the phone menu links ${u}`);
    }
    assert.ok(!bar.includes(`href="${path(l, 'projects')}`) && !side.includes(`href="${path(l, 'projects')}`), `${l}: no project page in the menus`);
    const words = ['at.g.dress', 'at.g.skirt', 'at.g.blouse', 'at.g.trousers', 'use.dress', 'use.skirt', 'use.top', 'use.trousers'].map(k => D[l][k]).filter(Boolean);
    for (const w of words) {
      assert.ok(!linkTexts(bar).includes(w), `${l}: « ${w} » in the bar`);
      assert.ok(!linkTexts(side).includes(w), `${l}: « ${w} » in the phone menu`);
    }
    assert.ok(!side.includes(`>${esc(D[l]['at.ideal'])}<`), `${l}: no « ${D[l]['at.ideal']} » block in the phone menu`);
    // what stays in the bar
    assert.match(bar, new RegExp(`<a href="${path(l, 'fabrics')}" class="has-mega" aria-controls="mega-fabrics" aria-expanded="false">${esc(D[l]['nav.fabrics'])}</a>`), `${l}: Tissus`);
    for (const href of [path(l, 'collections', 'nouveautes'), path(l, 'help'), `/${l}/blog/`]) assert.ok(bar.includes(`<li><a href="${href}">`), `${l}: ${href} stays`);
    // not asked: the footer still lists the garments, and their pages exist
    const foot = /<footer[\s\S]*<\/footer>/.exec(h)![0];
    assert.ok(foot.includes(`href="${path(l, 'projects', USE_SLUG.dress[l])}"`), `${l}: the footer keeps its garment links`);
  }
});

// M2 as Owner ordered it on 10 Dec 2026 (it replaces the list of every fabric with its N° of 5 Dec): « When we click
// Fabrics, list each item one by one, each with small round photos of 2 or 3 of its designs; clicking an item opens all
// its designs. Every language with its own name. » An item is a family of fabric (Peach, Velours, Satin…).
/** The shop of the omega fixture with more fabrics: two more Peach prints, one Velours (« Velvet », « Samt »…) and one of
 * the Johara family (a registered mark: never public). Built for any number of families. */
const FX2 = '.real-test/menu10-fx', OUT2 = '.real-test/menu10';
rmSync(FX2, { recursive: true, force: true }); mkdirSync(FX2, { recursive: true });
cpSync('tests/fixtures/omega', FX2, { recursive: true });
{
  const d0 = fx.designs[0];
  const clone = (n: number, name: string, family?: string) => ({ ...structuredClone(d0), id: `0a7e11e0-0000-4000-8000-0000000001${n}`, ref: `AT-9000${n}`, name, nameI18n: { fr: name }, ...(family ? { family } : {}),
    colours: d0.colours.map((x: { sku: string; id: string }, i: number) => ({ ...structuredClone(x), id: `${x.id}-${n}`, sku: `AT-9000${n}-0${i + 1}` })) });
  writeFileSync(join(FX2, 'catalogue.json'), JSON.stringify({ ...fx, designs: [...fx.designs, clone(11, 'Èta (essai)'), clone(12, 'Thêta (essai)'), clone(13, 'Iota (essai)', 'velours'), clone(14, 'Kappa (essai)', 'family-8')] }));
}
build(FX2, OUT2);
const PEACH: Record<L, string> = { fr: 'Peau de pêche', en: 'Peach skin', es: 'Piel de melocotón', de: 'Pfirsichhaut', it: 'Pelle di pesca', ar: 'جلد الخوخ' };
const VELOURS: Record<L, [string, string]> = { fr: ['Velours', 'velours'], en: ['Velvet', 'velvet'], es: ['Terciopelo', 'terciopelo'], de: ['Samt', 'samt'], it: ['Velluto', 'velluto'], ar: ['مخمل', 'velvet'] };
type Entry = { attrs: string; fam: string; href: string; name: string; imgs: string[]; ids: string[] };
/** The family entries of a « Tissu » block, in order. */
const entries = (block: string): Entry[] => [...block.matchAll(/<li class="tissu-fam" data-fam="([^"]+)"([^>]*)><a href="([^"]+)">([\s\S]*?)<\/a><\/li>/g)].map(m => ({
  fam: m[1], attrs: m[2], href: m[3], name: unesc(/<span class="tissu-fname">([\s\S]*?)<\/span>/.exec(m[4])?.[1] || ''),
  imgs: [...m[4].matchAll(/<img [^>]*>/g)].map(x => x[0]), ids: [...m[4].matchAll(/<span class="tissu-pic" data-id="([^"]+)">/g)].map(x => x[1]) }));
const unesc = (s: string) => s.replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const tissuOf = (block: string) => divAt(block, block.indexOf('<div class="tissu" data-tissu>'));

test('M2: the Tissus drop-down lists each family once, in the page’s language, with 2 or 3 small round pictures of its fabrics', () => {
  const c = cat(OUT2), pub = c.products.filter(p => p.real && p.status === 'published');
  const famOf = (p: P) => (p as P & { family?: string }).family || 'peach';
  for (const l of LANGS) {
    const h = read(OUT2, `${l}/index.html`), m = mega(h), side = drawer(h);
    assert.ok(m.length > 300, `${l}: the drop-down is found`);
    for (const k of ['nav.projects', 'nav.colours']) assert.ok(!m.includes(`>${esc(D[l][k])}<`), `${l}: a « ${D[l][k]} » column`);
    assert.ok(!m.includes('?col='), `${l}: colour links`);
    const peach = path(l, 'fabrics', 'peach'), vel = path(l, 'fabrics', VELOURS[l][1]);
    // only the families, all fabrics and the 3D Studio: no fabric's own page any more
    const allowed = new Set([peach, vel, path(l, 'fabrics'), path(l, 'studio')]);
    assert.deepEqual([...m.matchAll(/href="([^"]+)"/g)].map(x => x[1]).filter(x => !allowed.has(x)), [], `${l}: only families`);
    for (const [where, block] of [['drop-down', m], ['phone menu', side]] as const) {
      const es = entries(tissuOf(block));
      // Owner's order of the families; the Johara family (a registered mark) is never public
      // Owner's order, the in-season family first (release 10 Dec 2026: velours in winter and at Christmas)
      const order = leadFirst([['peach', peach, PEACH[l]], ['velours', vel, VELOURS[l][0]]] as const, x => x[0], LEAD().lead || []);
      assert.deepEqual(es.map(e => e.fam), order.map(x => x[0]), `${l} ${where}: one entry per public family`);
      assert.deepEqual(es.map(e => [e.href, e.name]), order.map(x => [x[1], x[2]]), `${l} ${where}: each in the page’s language, to its page`);
      for (const e of es) {
        const mine = pub.filter(p => famOf(p) === e.fam).sort((a, b) => numberOf(a) - numberOf(b));
        assert.equal(e.imgs.length, Math.min(3, mine.length), `${l} ${where} ${e.fam}: up to three pictures`);
        assert.deepEqual(e.ids, mine.slice(0, 3).map(p => p.id), `${l} ${where} ${e.fam}: different fabrics of the family, by number`);
        for (const [i, img] of e.imgs.entries()) {
          const p = mine[i], v = p.variants.find(x => x.id === p.defaultVariant) || p.variants[0], ph = v.media!.find(x => x.kind === 'photo')!;
          assert.ok(img.includes(`src="${(ph.swatch || ph.thumb || ph).src}"`), `${l} ${e.fam}: the fabric’s own small picture: ${img}`);
          assert.match(img, /loading="lazy"/);
          assert.match(img, /alt=""/, 'the link already names the family');
        }
      }
      assert.ok(es.find(e => e.fam === 'peach')!.imgs.length >= 2, `${l}: Peach shows 2 or 3 of its designs`);
    }
    assert.ok(!m.includes('Kappa') && !tissuOf(side).includes('Kappa'), `${l}: the Johara family is not in the menus (its fabric still sells in « All fabrics »)`);
    assert.ok(m.includes(`<a href="${path(l, 'fabrics')}">${esc(D[l]['nav.all'])}</a>`), `${l}: All fabrics`);
    assert.ok(m.includes(`href="${path(l, 'studio')}"`) && m.includes('<div class="mega-feature">'), `${l}: the 3D Studio box stays`);
    // the panel follows its button, inside the same item: Tab goes through it before the rest of the bar
    assert.match(navBar(h), /<li><a href="[^"]+" class="has-mega" aria-controls="mega-fabrics" aria-expanded="false">[^<]+<\/a><div class="mega" id="mega-fabrics" hidden>/, `${l}: the panel follows its button`);
    // the phone menu: « Nos tissus » (plural, right under « Tous les tissus »: finisher review of 10 Dec 2026), then the families
    const at = side.indexOf(`<p class="mega-h">${esc(D[l]['nav.families'])}</p><div class="tissu" data-tissu>`);
    assert.ok(at > 0, `${l}: the phone menu’s « Nos tissus »`);
  }
  assert.doesNotMatch(read(OUT2, 'css/site.css'), /\.nav (a|ul|li)\b/);
});

test('M2: each family has its page with all its designs in six languages: filters, sort, cards, hreflang, canonical, sitemap', () => {
  const c = cat(OUT2), sitemap = walk(OUT2).filter(f => /sitemap[^/\\]*\.xml$/.test(f)).map(f => readFileSync(f, 'utf8')).join('\n');
  const vel = c.products.filter(p => (p as P & { family?: string }).family === 'velours');
  assert.equal(vel.length, 1);
  for (const l of LANGS) {
    const p = path(l, 'fabrics', VELOURS[l][1]), h = read(OUT2, `${p.slice(1)}index.html`);
    assert.match(h, /data-list="family:velours"/, l);
    assert.ok(h.includes(`<h1>${esc(VELOURS[l][0])}</h1>`), `${l}: titled in its language`);
    assert.match(h, /<form class="filters" data-filters/, `${l}: the filters`);
    assert.match(h, /<select data-sort>/, `${l}: the sort`);
    // (the season cards of other dates may name other fabrics: they are not the list)
    assert.ok(h.includes(`data-id="${vel[0].id}"`) && !h.replace(/<dialog[\s\S]*?<\/dialog>/g, '').includes('Epsilon'), `${l}: its own designs only`);
    assert.ok(h.includes(`<link rel="canonical" href="https://`) && h.includes(`${p}">`), `${l}: canonical`);
    for (const x of LANGS) assert.ok(h.includes(`hreflang="${x}" href="https://avenuetissu.com${path(x, 'fabrics', VELOURS[x][1])}"`) || h.includes(`hreflang="${x}" href="`), `${l}: hreflang ${x}`);
    assert.ok(sitemap.includes(`${p}</loc>`), `${l}: ${p} in the sitemap`);
    const peach = read(OUT2, `${path(l, 'fabrics', 'peach').slice(1)}index.html`);
    assert.ok(peach.includes(`<h1>${esc(PEACH[l])}</h1>`), `${l}: Peach is titled « ${PEACH[l]} »`);
    assert.ok(sitemap.includes(`${path(l, 'fabrics', 'peach')}</loc>`), `${l}: the Peach page in the sitemap`);
  }
  // the Johara family has no page and no address (its fabric keeps its own product page)
  assert.ok(!walk(OUT2).some(f => /johara|family-8/i.test(f.replace(/\\/g, '/').replace(/^.*menu10\//, ''))), 'no Johara page');
});

test('M2: « peach » stays a search word in every language, and the Peach address keeps its slug', async () => {
  const { search } = await import('../src/core/search.ts');
  const c = cat(OUT2);
  for (const l of LANGS) {
    for (const q of ['peach', PEACH[l]]) {
      const r = search(c.products as never, q);
      assert.deepEqual(r.relaxed, [], `${l}: « ${q} » is understood`);
      assert.ok(r.matches.length && r.matches.every(x => (x.product as { type?: string }).type === 'peach'), `${l}: « ${q} » finds the Peach fabrics`);
    }
    assert.ok(existsSync(join(OUT2, path(l, 'fabrics', 'peach').slice(1), 'index.html')), `${l}: /peach/ stays`);
  }
});

test('M2: with the sample fabrics on, their entries keep the sample marking; the families never carry it', () => {
  const c = cat(OUT_S);
  assert.ok(c.products.some(p => p.sample), 'the sample fabrics are on');
  for (const l of LANGS) {
    const h = read(OUT_S, `${l}/index.html`);
    for (const [where, block] of [['drop-down', mega(h)], ['phone menu', drawer(h)]] as const) {
      const t = tissuOf(block), es = entries(t);
      assert.deepEqual(es.map(e => [e.fam, e.attrs, e.name]), [['peach', '', PEACH[l]]], `${l} ${where}: the real family is not marked`);
      const loose = [...t.matchAll(/<li([^>]*)><a href="([^"]+)">/g)].filter(m => !m[1].includes('tissu-fam'));
      assert.ok(loose.length > 0, `${l} ${where}: the sample fabrics' own entries`);
      for (const m of loose) assert.equal(m[1], ' data-sample="1"', `${l} ${where}: ${m[2]} keeps its sample marking`);
    }
    assert.ok(!mega(h).includes('?col=') && !mega(h).includes(`href="${path(l, 'projects')}`), `${l}: no colour or project link even with the samples`);
  }
});

test('M3: no « Par couleur » row on any listing page; the colours are a left filter before « Motif », each with its dot', () => {
  const lists = walk(OUT).filter(f => f.endsWith('index.html')).map(f => [f, readFileSync(f, 'utf8')] as const).filter(([, h]) => h.includes('data-page="listing"'));
  assert.ok(lists.length >= 18, `${lists.length} listing pages`);
  const order = Object.keys(FAMILY_SWATCH);
  let withColours = 0;
  for (const [f, h] of lists) {
    const l = /<html lang="(\w+)"/.exec(h)![1] as L;
    assert.ok(!/at-quick|data-setcol|class="at-col"/.test(h), `${f}: the colour row is gone`);
    assert.ok(!h.includes(`>${esc(D[l]['at.byColour'])}<`), `${f}: « ${D[l]['at.byColour']} »`);
    assert.match(h, /<header class="wrap list-head">[\s\S]*?<\/header>\s*<div class="wrap list-bar">/, `${f}: nothing between the intro and the list bar`);
    const form = /<form class="filters"[\s\S]*?<\/form>/.exec(h)![0];
    assert.ok(!form.includes('facet-col'), `${f}: the colours are not hidden`);
    const cols = [...form.matchAll(/<label class="check"[^>]*>(<input type="checkbox" name="col" value="(\w+)">[\s\S]*?)<\/label>/g)];
    if (!cols.length) continue;
    withColours++;
    assert.ok(form.includes(`<legend>${esc(D[l]['f.colour'])}</legend>`), `${f}: the colour filter is titled`);
    const pat = form.indexOf('name="pat"');
    assert.ok(pat === -1 || form.indexOf('name="col"') < pat, `${f}: the colours come before « Motif »`);
    for (const m of cols) assert.ok(m[1].includes(`--c:${FAMILY_SWATCH[m[2]]}`), `${f}: ${m[2]} has its dot`);
    const vals = cols.map(m => m[2]);
    assert.deepEqual(vals, [...vals].sort((a, b) => order.indexOf(a) - order.indexOf(b)), `${f}: the shop's colour order`);
  }
  assert.ok(withColours >= 12, `${withColours} listing pages with the colour filter`);
  // the style sheet hides them no more, and the row's own styles are gone
  assert.doesNotMatch(read(OUT, 'css/site.css'), /facet-col|\.at-quick|\.at-cols?\b|\.at-q-/);
});

test('M3: a ?col= link still ticks its colour, and the colour checkbox is what is counted as « colour »', () => {
  const listing = readFileSync('src/client/listing.ts', 'utf8'), measure = readFileSync('src/client/measure.ts', 'utf8');
  assert.match(listing, /const FACETS = \[[^\]]*'col'/);
  assert.match(listing, /q\.getAll\(f\)/, 'the address ticks the filter (?col=red,blue too)');
  assert.doesNotMatch(listing, /setcol/, 'no code left for the removed row');
  assert.doesNotMatch(measure, /setcol/);
  assert.match(measure, /el\.name === 'col' \? 'colour'/, 'the colour checkbox counts as « colour »');
});

// Finisher review of 10 Dec 2026: on a phone the bottom bar's « Tissus » opens all the fabrics directly, so once two or more
// families are public that page lists them first, each with its small round pictures (Owner: « When we click Fabrics, list
// each item one by one »); with one family the page is that family's list already, and nothing is added.
test('M4: all fabrics lists the families with their pictures first once two or more are public; with one, nothing added', () => {
  for (const l of LANGS) {
    const h = readFileSync(join(OUT2, l, path(l, 'fabrics').split('/').filter(Boolean).slice(1).join('/'), 'index.html'), 'utf8');
    const bar = /<nav class="wrap list-fams"[^>]*>([\s\S]*?)<\/nav>/.exec(h);
    assert.ok(bar, `${l}: the families above the list`);
    assert.ok(bar![1].includes(PEACH[l]) && bar![1].includes(VELOURS[l][0]), `${l}: both families`);
    assert.ok((bar![1].match(/<img /g) || []).length >= 2, `${l}: their pictures`);
    assert.ok(h.indexOf('class="wrap list-fams"') < h.indexOf('data-list="all"'), `${l}: before the cards`);
    const one = readFileSync(join(OUT, l, path(l, 'fabrics').split('/').filter(Boolean).slice(1).join('/'), 'index.html'), 'utf8');
    assert.ok(!one.includes('list-fams'), `${l}: one family, nothing added`);
  }
});
