// The owner's orders of 4 Dec 2026, part C (~11:55 and ~12:10 PKT), as checks, written before the code:
//   C1  the season look uses only the shop's theme (burgundy, cream and white, gold): no green anywhere
//   C2  the sale card on load: a real dialog, three real prints with their product pictures, a live countdown, « Plus tard »,
//       the ✕ on its own row; never a price. It opened on every load of the home page and the fabric lists until Owner's
//       rule of 18 Dec 2026 (via Abdullah): by itself only on the home page, once per visit (tests/popup-home-once.test.ts)
//   C3  the square corner timer: days, hours, minutes and seconds to a real end only (injected clock)
//   C4  the logo's ornament for every season (Santa's hat at Christmas), in the theme, switchable by the owner
//   C5  the falling particles by season (snow at Christmas), compositor only, light, none for reduced motion or Save-Data
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { countdownTarget, cdParts, parisStart, parisEndMs, cardMayOpen, clockOf, XMAS_PRICE_NAMED, CARD_SEEN_KEY, CARD_TAP_KEY } from '../src/core/countdown.ts';
import { ORNAMENT, ORNAMENT_SVG, particlesOn, countdownDay, PICKS } from '../src/config/season-look.ts';
import { eventsOf } from '../src/config/events.ts';
import { parseShopSettings, parseShopState, shopState, validateShopSettings } from '../src/core/shop-settings.ts';

const OUT = '.real-test/own4c';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (p: string) => readFileSync(join(OUT, p), 'utf8');
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;

// the shop's palette (src/styles/site.css :root and the brand board), plus white
const THEME = ['#692B2A', '#521D1D', '#3A1313', '#2E1716', '#D29289', '#EAC7BB', '#EEDDCC', '#F4E6E0', '#F4E4D8', '#FFFAF8', '#F9F1EE', '#D4A265', '#6F4E4A', '#FFFFFF', '#FFF'];
const hue = (hex: string) => {
  const h = hex.replace('#', ''), f = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return { h: 0, s: 0 };
  const hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (hh * 60 + 360) % 360, s: d / (1 - Math.abs(mx + mn - 1)) };
};
const green = (hex: string) => { const { h, s } = hue(hex); return s > .12 && h >= 70 && h <= 175; };
const seasonCss = () => { const css = readFileSync('src/styles/site.css', 'utf8').replace(/\r\n/g, '\n'), a = css.indexOf('the season look in the shop'), b = css.indexOf("the advisor's corner button"); return css.slice(a, b); };

test('C1: the season look uses only the theme: every season token, the card, the timer, the ornaments and the holly', () => {
  const css = seasonCss();
  assert.ok(css.length > 2000, 'the season block is there');
  for (const m of css.matchAll(/--season(?:-deep|-tint)?:(#[0-9a-f]{3,6})/gi)) assert.ok(THEME.includes(m[1].toUpperCase()), `season token ${m[1]} is a theme colour`);
  for (const m of css.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)) assert.ok(!green(m[0]), `no green in the season look: ${m[0]}`);
  for (const [k, v] of Object.entries(ORNAMENT_SVG)) for (const m of v.matchAll(/#[0-9a-f]{3,6}\b/gi)) assert.ok(THEME.includes(m[0].toUpperCase()), `${k}: ${m[0]} is a theme colour`);
  const holly = /<symbol id="holly"[\s\S]*?<\/symbol>/.exec(readFileSync('src/assets/icons.svg', 'utf8'))![0];
  for (const m of holly.matchAll(/#[0-9a-f]{3,6}\b/gi)) assert.ok(THEME.includes(m[0].toUpperCase()), `holly: ${m[0]}`);
  const fx = readFileSync('src/client/season-fx.ts', 'utf8');
  for (const m of fx.matchAll(/#[0-9a-f]{6}\b/gi)) assert.ok(THEME.includes(m[0].toUpperCase()), `particles: ${m[0]}`);
  // the whole stylesheet: Christmas is never pine green any more
  assert.doesNotMatch(readFileSync(join(OUT, 'css/site.css'), 'utf8'), /#1F4D3A|#2E6B50/i);
  // the Christmas selection opens with no green print
  for (const p of PICKS.christmas!.slice(0, 6)) assert.doesNotMatch(p, /\|Vert$/);
});

test('C2: the sale card is in every home page (and the fabric lists, for a tap on the timer), a real dialog with a countdown, three print slots, « Plus tard », and no price; it opens by itself only on the home page, once per visit', () => {
  for (const l of LANGS) {
    const h = read(`${l}/index.html`);
    assert.match(h, new RegExp(`<html lang="${l}"[^>]*data-page="home"`), `${l}: the home page is the page that opens it`);
    const card = /<dialog class="ev-card" data-ev="christmas"[\s\S]*?<\/dialog>/.exec(h)?.[0];
    assert.ok(card, `${l}: Christmas card`);
    assert.match(card!, /aria-labelledby="evc-christmas"/);
    assert.match(card!, /<div class="evc-top">[\s\S]*?<button type="button" class="evc-x"/, `${l}: the ✕ on its own row, beside the kicker, never over the title`);
    assert.ok(card!.indexOf('evc-x') < card!.indexOf('<h2'), `${l}: ✕ before the title`);
    assert.match(card!, /data-cd hidden>.*data-cd-d>00<\/b>.*data-cd-h>.*data-cd-m>.*data-cd-s>/, `${l}: days, hours, minutes, seconds`);
    assert.match(card!, /class="btn evc-later"/, `${l}: Plus tard`);
    assert.match(card!, /<use href="#i-orn-hat"\/>/, `${l}: the hat on the Christmas card`);
    assert.doesNotMatch(card!, /€|data-eur|class="price/, `${l}: never a price on the card`);
    assert.match(h, /<dialog class="ev-card ev-sale" data-ev="sale"/, `${l}: every sale gets its card`);
  }
  assert.match(read('fr/index.html'), /<button type="button" class="btn evc-later">Plus tard<\/button>/);
  assert.doesNotMatch(read('fr/panier/index.html'), /<dialog class="ev-card/, 'never on the basket');
  // the fabric lists keep the card for a tap on the corner timer; a fabric page and the Blog carry none, only the strip whose
  // season line feeds the timer (as before 18 Dec 2026)
  assert.match(read('fr/tissus/index.html'), /<dialog class="ev-card" data-ev="christmas"/, 'a tap on the timer opens it in the fabric lists');
  const pdp = readdirSync(join(OUT, 'fr/tissu'), { withFileTypes: true }).find(d => d.isDirectory())!.name;
  for (const p of [`fr/tissu/${pdp}/index.html`, 'fr/blog/index.html']) {
    assert.doesNotMatch(read(p), /<dialog class="ev-card/, `${p}: no card`);
    assert.match(read(p), /<div class="at-facts" data-facts data-chip='/, `${p}: the strip that feeds the corner timer`);
  }
  // a tap on the timer of a page without the card leads to the season's fabric list (the strip's season line), which carries
  // the card and opens it on arrival (client/season-card.ts CARD_TAP_KEY; played in tests/popup-home-once.test.ts): every
  // season the build carries, in every language
  for (const l of LANGS) {
    const lines = [...read(`${l}/index.html`).matchAll(/<a class="at-fact at-fact-ev" data-season-msg data-ev="([a-z]+)"[^>]*href="(\/[^"]+)"/g)];
    assert.ok(lines.some(m => m[1] === 'christmas'), `${l}: the strip's Christmas line`);
    for (const [, id, to] of lines) {
      const list = read(join(to.slice(1), 'index.html'));
      assert.match(list, /<html lang="[a-z]{2}"[^>]*data-page="listing"/, `${l}: the ${id} line leads to ${to}, a fabric list`);
      assert.match(list, new RegExp(`<dialog class="ev-card" data-ev="${id}"`), `${l}: ${to} carries the ${id} card`);
    }
  }
  const js = readFileSync('src/client/season-card.ts', 'utf8');
  assert.match(js, /CARD_DELAY_MS = 1700/, 'about 1.7 s after load');
  // once per visit (Owner via Abdullah, 18 Dec 2026; it replaces « every load », owner 4 Dec 12:10): the visit's memory
  // decides, and only the home page writes it, once the card really opened there (played in tests/popup-home-once.test.ts)
  assert.equal(CARD_SEEN_KEY, 'ln.evcard');
  assert.equal(CARD_TAP_KEY, 'ln.evtap', 'a tap on the timer of a page without the card: the season\'s list opens it on arrival');
  assert.match(js, /cardMayOpen\(\{ page, referrer: document\.referrer, noev, seen: store\(CARD_SEEN_KEY\) === '1' \}\)/);
  assert.equal([...js.matchAll(/store\(CARD_SEEN_KEY, '1'\)/g)].length, 1, 'one place writes it');
  assert.match(js, /card\.showModal \? card\.showModal\(\) : card\.setAttribute\('open', ''\);\n\s*if \(page === 'home'\) store\(CARD_SEEN_KEY, '1'\);/, 'only the home page writes it, right after the card really opened');
  assert.match(js, /if \(openedHere \|\| \(asked \? left : store\(CARD_SEEN_KEY\) === '1'\)\) return;\n\s*if \(free\(\)\) \{ open\(\); return; \}/, 'each try reads the visit again (a Back from the back/forward cache)');
  assert.match(js, /sessionStorage\.setItem\(k, v\)/, 'for the visit only (sessionStorage), like ln.evchip');
  assert.match(js, /showModal/, 'a real dialog');
  assert.match(js, /addEventListener\('cancel'/, 'Escape closes');
  assert.match(js, /e\.target === card/, 'the backdrop closes');
  assert.match(js, /shown\(document\.querySelector\('\.consent'\)\)/, 'it waits for the cookie banner');
  assert.match(js, /img\[data-src\]/, 'the prints load only when the card opens');
  // where it opens by itself: the home page only (every language), once per visit; elsewhere only the corner timer
  const may = (page: string, o: { referrer?: string; noev?: boolean; seen?: boolean } = {}) => cardMayOpen({ page, referrer: o.referrer ?? '', noev: o.noev ?? false, seen: o.seen ?? false });
  assert.equal(may('home'), true);
  assert.equal(may('home', { referrer: 'https://avenuetissu.com/fr/tissus/' }), true, 'the first home page of the visit, coming from the shop');
  for (const p of ['listing', 'product', 'product-notion', 'clearance', 'search', 'studio', 'journal', 'article', 'guides', 'guide', 'help', 'about', 'legal', 'real-privacy', '404', 'cart', 'checkout', 'account', ''])
    assert.equal(may(p), false, `${p || 'no page'}: never by itself`);
  assert.equal(may('listing', { referrer: 'https://avenuetissu.com/fr/' }), false, 'the fabric lists no longer (4 Dec rule replaced)');
  assert.equal(may('home', { seen: true }), false, 'once per visit: a reload or a return to the home page shows no card');
  assert.equal(may('home', { referrer: 'https://www.google.fr/' }), false, 'never for a visitor from a search engine');
  assert.equal(may('home', { noev: true }), false);
  // the 3D: rises turning, rests with a pointer tilt (desktop) or an idle sway (phones), a static card for reduced motion
  const css = seasonCss();
  assert.match(css, /@keyframes evcIn\{from\{opacity:0;transform:perspective\(1100px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:no-preference\)\{\n  \.ev-card\[open\] \.evc-stage\{animation:evcIn/);
  assert.match(css, /evcSway/); assert.match(js, /rotateY\(/);
});

test('C3: the countdown counts only to a real end (injected clock)', () => {
  const at = (iso: string) => Date.parse(iso);
  const sale = { name: 'Fin de série', from: '2027-02-10', to: '2027-02-20', pct: 20 };
  // a sale with no season: to the end of its last Paris day
  let t = countdownTarget({ now: at('2027-02-12T09:00:00Z'), day: '2027-02-12', sales: [sale] });
  assert.equal(t?.kind, 'sale'); assert.equal(t!.end, at('2027-02-20T23:00:00Z'), '21 Feb 00:00 Paris = 20 Feb 23:00 UTC');
  // a sale during a season wins over the season's day
  t = countdownTarget({ now: at('2027-02-12T09:00:00Z'), day: '2027-02-12', sales: [sale], seasonDay: '2027-02-14' });
  assert.equal(t?.kind, 'sale');
  // the last day: hours, minutes and seconds
  const last = cdParts(t!.end, at('2027-02-20T20:59:30Z'));
  assert.deepEqual(last, { d: 0, h: 2, m: 0, s: 30 });
  // the second after the end: the sale is gone, the season's day (already past) gives nothing either
  assert.equal(countdownTarget({ now: at('2027-02-20T23:00:01Z'), day: '2027-02-21', sales: [sale] }), null);
  assert.equal(countdownTarget({ now: at('2027-02-20T23:00:00Z'), day: '2027-02-21', sales: [sale] }), null);
  // a season with no sale: Christmas Day at 00:00 Paris
  t = countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season'); assert.equal(t!.end, at('2026-12-24T23:00:00Z'));
  assert.deepEqual(cdParts(t!.end, at('2026-12-04T07:00:00Z')), { d: 20, h: 16, m: 0, s: 0 });
  // summer time: Mother's Day 2027 (30 May) at 00:00 Paris = 29 May 22:00 UTC
  assert.equal(parisStart('2027-05-30'), at('2027-05-29T22:00:00Z'));
  assert.equal(parisEndMs('2027-05-30'), at('2027-05-30T22:00:00Z'));
  // the Christmas price: never named while real payment is off, nor before the legal check allows it
  assert.equal(XMAS_PRICE_NAMED, false);
  t = countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', xmas: { from: '2026-12-04', to: '2026-12-24' }, paymentLive: false, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season');
  t = countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', xmas: { from: '2026-12-04', to: '2026-12-24' }, paymentLive: true, seasonDay: '2026-12-25' });
  assert.equal(t?.kind, 'season', 'not named until CHRISTMAS_PRICE.md allows it');
  t = countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', xmas: { from: '2026-12-04', to: '2026-12-24' }, paymentLive: true, named: true });
  assert.equal(t?.kind, 'xmas'); assert.equal(t!.end, at('2026-12-24T23:00:00Z'));
  // the last order day only once real payment is live
  assert.equal(countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', orderBy: '2026-12-18', seasonDay: '2026-12-25' })?.kind, 'season');
  assert.equal(countdownTarget({ now: at('2026-12-04T07:00:00Z'), day: '2026-12-04', orderBy: '2026-12-18', paymentLive: true })?.kind, 'order');
  // the seasons' days: Christmas, New Year, Valentine's Day, Mother's Day; Ramadan and the Eids none (announced ± 1 day)
  const ev = (id: string, y = 2027) => [...eventsOf(y - 1), ...eventsOf(y)].find(e => e.id === id && e.from.startsWith(String(id === 'newyear' || id === 'christmas' ? y - 1 : y)))!;
  assert.equal(countdownDay(ev('christmas')), '2026-12-25');
  assert.equal(countdownDay(ev('newyear')), '2027-01-01');
  assert.equal(countdownDay(ev('valentine')), '2027-02-14');
  for (const id of ['ramadan', 'eidfitr', 'eidadha']) assert.equal(countdownDay(ev(id)), undefined, id);
  // a preview link by test date
  assert.deepEqual(clockOf('?event=valentine&day=2027-02-05', at('2026-12-04T07:30:00Z')).day, '2027-02-05');
  assert.equal(clockOf('', at('2026-12-04T23:30:00Z')).day, '2026-12-05', 'Paris day, not UTC');
});

test('C3: the square timer: four labelled tiles in six languages, a tap opens the card, ✕ hides it for the visit', () => {
  for (const l of LANGS) {
    const chip = JSON.parse(/data-chip='([^']+)'/.exec(read(`${l}/index.html`))![1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'"));
    assert.equal(chip.u.length, 4, l);
    assert.ok(chip.u.every((x: string) => x && x.length <= 8), `${l}: short unit labels ${chip.u}`);
    assert.ok(chip.cd.includes('{name}') && chip.tm.includes('{name}'), l);
  }
  const js = readFileSync('src/client/season-card.ts', 'utf8');
  assert.match(js, /grid\.className = 'evt-g'/);
  assert.match(js, /store\('ln\.evchip', '0'\)/, '✕ hides it for the visit');
  assert.match(js, /go\.addEventListener\('click', \(\) => \{ if \(card\) open\(\)/, 'a tap opens the card');
  assert.match(js, /if \(target && store\('ln\.evchip'\) !== '0'\)/, 'no timer without a real end');
  assert.match(js, /if \(!document\.hidden\)/, 'rests while the tab is hidden');
  const css = seasonCss();
  assert.match(css, /\.ev-timer\{position:fixed;z-index:44;[^}]*width:124px/);
  assert.match(css, /\.evt-g\{display:grid;grid-template-columns:1fr 1fr/, 'a square of four tiles');
  assert.match(readFileSync('src/client/keep-clear.ts', 'utf8'), /\.ev-timer/, 'it steps aside from the panel and the buy block');
  // 22 Dec 2026 (final test, owner's point 1): stepping aside for every card made it blink down a fabric list; it stays put there
  assert.doesNotMatch(readFileSync('src/client/keep-clear.ts', 'utf8'), /ZONES = '[^']*\.card-body/, 'it does not go out and come back for each product card of a list');
});

test('C4: the logo wears the season\'s ornament: Santa\'s hat at Christmas, one per season or none, switchable', () => {
  assert.equal(ORNAMENT.christmas, 'hat');
  for (const id of ['valentine', 'ramadan', 'eidfitr', 'eidadha', 'newyear'] as const) assert.ok(ORNAMENT[id], id);
  const h = read('fr/index.html');
  assert.match(h, /<symbol id="i-orn-hat" viewBox="0 0 64 56">/);
  const head = /<header class="site-header">[\s\S]*?<\/header>/.exec(h)![0];
  assert.match(head, /<a class="logo"[^>]*><span class="logo-mk"><svg[\s\S]*?<svg class="logo-orn o-hat" aria-hidden="true" focusable="false"><use href="#i-orn-hat"\/><\/svg>/);
  assert.match(read('fr/index.html'), /<div class="foot-brand"><span class="logo-mk">/, 'the footer logo too');
  const css = seasonCss();
  for (const [id, k] of Object.entries(ORNAMENT)) assert.match(css, new RegExp(`html\\.ev-${id}:not\\(\\.orn-off\\) \\.logo-mk svg\\.o-${k}`), `${id} shows ${k}`);
  assert.match(css, /svg\.o-hat\{left:[\d.]+%;top:-[\d.]+%;width:[\d.]+%;aspect-ratio:64\/56;transform:rotate\(-16deg\)/);
  // the owner's switch: the first-paint script adds orn-off for a season he switched off
  assert.match(h, /if\(\(S\.ornamentOff\|\|\[\]\)\.indexOf\(ev\)>-1\)h\.className\+=' orn-off'/);
  const base = { samplesOnShop: true, heroSeconds: 12, season: 'auto', flags: {} };
  assert.ok(validateShopSettings({ ...base, ornamentOff: ['christmas'], particlesOff: ['valentine'] }).ok);
  assert.ok(!validateShopSettings({ ...base, ornamentOff: ['halloween'] }).ok);
  const s = parseShopSettings({ ...base, ornamentOff: ['christmas'], particlesOff: ['ramadan'] });
  const st = shopState(s, 1);
  assert.deepEqual([st.ornamentOff, st.particlesOff], [['christmas'], ['ramadan']]);
  assert.deepEqual(parseShopState(JSON.parse(JSON.stringify(st)))?.particlesOff, ['ramadan'], 'the browser keeps the switch');
  assert.equal(parseShopState({ ...st, pay: true })?.pay, true);
  assert.equal(parseShopState({ ...st, pay: 'yes' })?.pay, undefined);
});

test('C5: particles by season, light, compositor only, never in the way', () => {
  assert.equal(particlesOn('christmas', '2026-12-04'), 'snow');
  assert.equal(particlesOn('valentine', '2027-01-20'), null, 'not a month before');
  assert.equal(particlesOn('valentine', '2027-01-31'), 'petals', '14 days before');
  assert.equal(particlesOn('valentine', '2027-02-14'), 'petals');
  assert.equal(particlesOn('ramadan', '2027-02-20'), 'stars');
  assert.equal(particlesOn('eidfitr', '2027-03-09'), 'sparkles');
  for (const id of ['newyear', 'spring', 'summer', 'autumn', 'rentree', 'mothersday'] as const) assert.equal(particlesOn(id, '2027-05-01'), null, id);
  assert.equal(particlesOn(null, '2027-05-01'), null);
  const js = readFileSync('src/client/season-fx.ts', 'utf8');
  assert.match(js, /p\.animate\(kf, \{ duration: dur \* 1000, iterations: Infinity/, 'one looping element.animate() per particle');
  assert.doesNotMatch(js, /canvas|requestAnimationFrame|setInterval/, 'no main-thread drawing');
  assert.match(js, /prefers-reduced-motion: reduce/); assert.match(js, /saveData/);
  assert.match(js, /visibilitychange/); assert.match(js, /a\.pause\(\)/);
  assert.match(js, /particlesOff/, 'the owner\'s switch');
  assert.match(js, /phone \? 32 : 56/, 'about 25 to 40 on phones');
  assert.match(js, /requestIdleCallback/, 'after the page has loaded and gone quiet');
  assert.doesNotMatch(js + readFileSync('src/client/season-card.ts', 'utf8'), /pause-btn|Pause|data-pause/, 'no pause button anywhere');
  const css = seasonCss();
  assert.match(css, /\.fx-layer\{position:fixed;inset:0;z-index:42;overflow:hidden;pointer-events:none/);
  const z = (sel: string) => Number(new RegExp(`${sel}\\{[^}]*z-index:(\\d+)`).exec(readFileSync('src/styles/site.css', 'utf8'))![1]);
  assert.ok(z('\\.fx-layer') < z('\\.consent'), 'under the cookie banner');
  assert.match(readFileSync('src/client/site.ts', 'utf8'), /import\('\.\/season-fx\.ts'\)\.then\(m => m\.initParticles\(\)\)/, 'loaded by the shop');
});

test('C6: the admin Seasons page switches each season\'s ornament and particles, and the Help guide says so', async () => {
  const { seasonsPanel, seasonsFromForm } = await import('../src/client/admin-seasons.ts');
  const h = seasonsPanel({ ornamentOff: ['valentine'], particlesOff: ['christmas'] }, true, '2026-12-04');
  for (const id of ['christmas', 'valentine', 'ramadan', 'eidfitr', 'eidadha', 'newyear']) assert.match(h, new RegExp(`name="orn:${id}"`), `ornament switch for ${id}`);
  for (const id of ['christmas', 'valentine', 'ramadan', 'eidfitr', 'eidadha']) assert.match(h, new RegExp(`name="fx:${id}"`), `particles switch for ${id}`);
  assert.doesNotMatch(h, /name="orn:spring"|name="fx:spring"|name="fx:newyear"/, 'no switch for what a season does not have');
  assert.match(h, /name="orn:christmas" checked/); assert.doesNotMatch(h, /name="orn:valentine" checked/);
  assert.doesNotMatch(h, /name="fx:christmas" checked/); assert.match(h, /name="fx:ramadan" checked/);
  assert.match(h, /\?event=valentine&amp;day=\d{4}-02-0\d/, 'Valentine\'s preview lands where its petals fall');
  // reading the form back
  const boxes: Record<string, { checked: boolean; value: string }> = {};
  for (const m of h.matchAll(/name="((?:on|orn|fx):[a-z]+)"( checked)?/g)) boxes[m[1]] = { checked: !!m[2], value: '' };
  boxes['orn:christmas'].checked = false; boxes['fx:christmas'].checked = true;
  const f = { elements: { namedItem: (n: string) => boxes[n] || null }, querySelectorAll: () => [] } as unknown as HTMLFormElement;
  const x = seasonsFromForm(f, {});
  assert.deepEqual([...x.ornamentOff!].sort(), ['christmas', 'valentine']);
  assert.equal(x.particlesOff, undefined);
  const help = (await import('../src/core/help.ts')).HELP.find((e: { id: string }) => e.id === 'seasons')!;
  const body = help.body.join(' ');
  assert.match(body, /Santa’s hat/); assert.match(body, /snow/i);
  // Owner via Abdullah, 18 Dec 2026: by itself only on the home page, once per visit; every other page only the timer
  assert.match(body, /opens by itself only on the home page, once per visit/);
  assert.match(body, /A reload or a return to the home page in the same visit does not show it again; a new visit shows it again/);
  assert.match(body, /On every other page \(the fabric lists, the fabric pages, the Blog and the rest\) it never opens by itself: there it opens only when the visitor taps the corner timer/);
  // what the timer does and where it shows, as it really is (independent check of 18 Dec 2026: it is hidden on a phone's
  // fabric page and steps out of sight over the lists' cards and filters)
  assert.match(body, /A tap opens the card: at once on the home page and in the fabric lists, and from any other page it takes the visitor to the season’s fabric list, where the card opens/);
  assert.match(body, /on a phone’s fabric page it does not show/);
  assert.doesNotMatch(body, /only the square timer shows in the corner|A tap opens the card;/);
  assert.match(body, /square timer/); assert.doesNotMatch(body, /every time the home page or a fabric list loads|reloads included|No snow, nothing that moves/);
});
