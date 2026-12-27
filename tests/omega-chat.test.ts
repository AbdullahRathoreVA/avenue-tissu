// Owner's points 8 and 11 (3 Dec 2026), the shop's side (package S, owner stage):
// the language a chat message is written in, the model panel's seconds, and the shop's half of docs/CONTRACT_CHAT.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { detectLang, parse } from '../src/core/search.ts';
import { panelSecs } from '../src/core/atelier.ts';

const lang = (q: string, page: 'fr' | 'en' | 'de' = 'fr') => detectLang(parse(q), page);

test('chat language: a plain English question is English, on any page (it was read as German)', () => {
  assert.equal(lang('What are your best products', 'en'), 'en');
  assert.equal(lang('What are your best products', 'fr'), 'en');
  assert.equal(lang('Do you ship to Germany?', 'fr'), 'en');
  assert.equal(lang('I want to talk to a person', 'fr'), 'en');
  assert.equal(lang('Bonjour, combien de tissu pour une robe ?', 'en'), 'fr');
  assert.equal(lang('Wie viel Stoff brauche ich für ein Kleid?', 'fr'), 'de');
  assert.equal(lang('¿Cuánta tela necesito para una falda?', 'fr'), 'es');
  assert.equal(lang('Quanto tessuto serve per una gonna?', 'fr'), 'it');
  assert.equal(lang('كم متر أحتاج لفستان؟', 'fr'), 'ar');
});
test('chat language: short or unclear messages keep the page language; Roman Urdu is not taken for Italian', () => {
  assert.equal(lang('ok', 'de'), 'de');
  assert.equal(lang('kisi insaan se baat karni hai', 'fr'), 'fr');
  assert.equal(lang('👍', 'en'), 'en');
});

test('model panel: 3 seconds unless the owner saved 3 to 12 (panelSeconds, or a heroSeconds he saved before the rule)', () => {
  assert.equal(panelSecs(null), 3);
  assert.equal(panelSecs({ heroSeconds: 12 }), 3, 'nothing saved (the old default 12): 3');
  assert.equal(panelSecs({ heroSeconds: 7, u: '2026-12-02T10:00:00.000Z' }), 7, 'a speed the owner saved before the rule stays');
  assert.equal(panelSecs({ heroSeconds: 20, u: '2026-12-02T10:00:00.000Z' }), 3, 'outside 3 to 12: 3');
  assert.equal(panelSecs({ heroSeconds: 5, panelSeconds: 3, u: 'x' }), 3, 'the new setting wins');
  assert.equal(panelSecs({ panelSeconds: 3 }), 3);
  assert.equal(panelSecs({ panelSeconds: 12 }), 12);
  for (const bad of [2, 13, 4.5, '6', NaN]) assert.equal(panelSecs({ panelSeconds: bad }), 3);
  const panel = readFileSync('src/client/model-panel.ts', 'utf8');
  assert.match(panel, /secs = panelSecs\(s\)/);
  assert.doesNotMatch(panel, /secs = s\.heroSeconds/);
  // a change every `secs` seconds from one turn to the next, the turn (under one second) included
  assert.match(panel, /full - since/);
  const css = readFileSync('src/styles/site.css', 'utf8');
  // the turn is a Web Animation since round 1 of 27 Dec 2026 (tests/calm-home.test.ts): its length is in the script
  const turn = /export const TURN_MS = (\d+);/.exec(panel);
  assert.ok(turn && Number(turn[1]) < 1500, 'one turn lasts well under 3 s');
  assert.match(css, /prefers-reduced-motion[^{]*\{[^@]*\.mp-spin\{transform:none!important;transition:none!important\}/s);
});

test('contract (docs/CONTRACT_CHAT.md): the shop panel keeps one chat id, says when a person is needed, starts the bridge', () => {
  assert.ok(existsSync('docs/CONTRACT_CHAT.md'));
  const ui = readFileSync('src/client/concierge-ui.ts', 'utf8');
  // the same keys as package A's bridge (src/client/forms.ts): linore.sid in the tab, linore.chat.keep on the device
  assert.match(ui, /'linore\.sid'/);
  assert.match(ui, /KEEP = 'linore\.chat\.keep', KEEP_MS = 30 \* 864e5/);
  // { fallback: true, person: true }: the message went to the team, so no fabric suggestion is made instead
  assert.match(ui, /if \(j && j\.fallback\) return j\.person \? \{ person: true \} : null;/);
  assert.match(ui, /tr\(lang\(\), 'c\.human'\)/);
  // the bridge is loaded only when the build has package A's forms (body[data-forms])
  assert.match(ui, /document\.body\.hasAttribute\('data-forms'\)/);
  assert.match(ui, /import\('\.\/forms\.js' as string\)/);
  // the conversation goes on across pages: earlier exchanges of the same chat id come back
  assert.match(ui, /c\.sid === id/);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const d = readFileSync(`src/i18n/${l}.ts`, 'utf8');
    for (const k of ['c.leave', 'c.earlier', 'c.human']) assert.match(d, new RegExp(`'${k.replace('.', '\\.')}': '[^']+'`), `${l} ${k}`);
  }
  assert.match(readFileSync('src/i18n/fr.ts', 'utf8'), /'c\.human': '[^']*vous répondra ici, dans ce chat/);
  const view = readFileSync('src/views/site.ts', 'utf8');
  assert.match(view, /\$\{c\.forms \? ' data-forms' : ''\}/);
  assert.match(view, /data-secs="\$\{c\.panelSecs \?\? panelSecs\(c\.shop\)\}"/);
});

// Lina's words after package A is merged and docs/patches/lina-chat-after-merge-with-A.patch applied (skipped before)
const merged = /export function rulesText/.test(readFileSync('src/worker/chat.ts', 'utf8'));
test('Lina (owner\'s point 6): item numbers as AT-, our width\'s lengths only, Roman Urdu, no internal labels, no name written twice', { skip: !merged && 'package A is not merged in this tree' }, async () => {
  const { system, check } = await import('../src/worker/chat.ts');
  const own = (n: number, fr: string, en: string) => ({ id: `lsv-00000${n}`, ref: `LSV-00000${n}`, real: true, status: 'published', name: { fr, en, es: en, de: en, it: en, ar: en }, material: 'privmat', type: 'peach', composition: [], compositionConfirmed: false,
    widthCm: 110, gsm: 0, minCm: 50, unit: 'm', priceMinor: 300, uses: ['dress'], seasons: [], variants: [{ id: `lsv-00000${n}-01`, colour: 'blue', colourName: { fr: 'Bleu', en: 'Blue' }, stock: 'in' }] });
  const products = [own(1, 'Fraises', 'Strawberries'), own(2, 'Ondes', 'Waves')] as never[];
  const s = system(products, [], 'en', 'FR', '2026-12-10', false, { season: 'auto', flags: {} } as never);
  assert.match(s, /item number AT-000002/);
  assert.doesNotMatch(s, /item number LSV-/);
  assert.match(s, /All our fabrics are 110 cm wide/);
  assert.doesNotMatch(s, /Rules of thumb in 140 cm/);
  assert.match(s, /Roman Urdu/);
  assert.match(s, /Never repeat the catalogue's working words/);
  assert.match(s, /suggest only fabrics from the catalogue below, and there is no discount unless a fabric shows an offer price/);
  assert.match(s, /do not deliver there yet/);
  assert.doesNotMatch(s, /photo of the roll|roll photo|Real fabric photo/i);
  const r = check('Try our Waves at €3.00 per metre [[lsv-000002]], or the Strawberries. [[lsv-000001]]', products, 'en');
  assert.ok(r.ok);
  assert.equal(r.ok && r.text, 'Try our Waves at €3.00 per metre, or the Strawberries.');
  assert.deepEqual(r.ok && r.ids, ['lsv-000002', 'lsv-000001']);
});
