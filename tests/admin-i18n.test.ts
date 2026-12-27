// The back office in French: phrases, built phrases and errors read French; nothing French is ever changed again
// (a rule that rewrote its own output once froze a page); English mode leaves every text exactly as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr, trJoined, setAlang, alang } = await import('../src/client/admin-i18n.ts');
const { FR, PATTERNS } = await import('../src/client/admin-fr.ts');

const SAMPLES: [string, string][] = [
  ['Overview', 'Vue d’ensemble'],
  ['Sign out', 'Se déconnecter'],
  ['Gross profit', 'Marge brute'],
  ['Damaged or lost stock', 'Pertes sur stock'],
  ['Orders (12)', 'Commandes (12)'],
  ['3 new', '3 nouveaux'],
  ['R-12 · Lin lavé « Dune » · 4,5 m left', 'R-12 · Lin lavé « Dune » · 4,5 m restants'],
  ['Account: yes · came from direct', 'Compte : oui · provenance : direct'],
  ['37 Fabric stock (at cost) Cr 10,02 €', '37 Stock de marchandises Crédit 10,02 €'],
  ['JE-104 Payment fee LN-2026-0187', 'JE-104 Frais de paiement LN-2026-0187'],
  ['Close 2026-11', 'Clôturer 2026-11'],
  ['Payment recorded. Balance 120,00 € → 0,00 €.', 'Paiement enregistré. Solde 120,00 € → 0,00 €.'],
  ['2026-11 is closed: post the correction in an open month or reopen it', '2026-11 est clôturé : passez la correction dans un mois ouvert ou rouvrez-le'],
  ['not_enough_stock', 'stock insuffisant'],
  ['soft_opt_in · 2026-07-19 · source existing_customer_notice', 'consentement implicite · 2026-07-19 · source : information client existant'],
  ['Lin lavé « Dune »', 'Lin lavé « Dune »'],
  ['  Saved.  ', '  Enregistré.  '],
];

test('back-office phrases, built phrases and errors read French', () => {
  assert.equal(alang(), 'fr');
  for (const [en, fr] of SAMPLES) assert.equal(tr(en), fr, en);
});

test('French is stable: translating any French text again changes nothing', () => {
  for (const v of Object.values(FR)) assert.equal(tr(v), v, v);
  for (const [, fr] of SAMPLES) assert.equal(tr(fr), fr, fr);
  assert.ok(PATTERNS.length > 40);
});

test('English mode shows every text exactly as written', () => {
  setAlang('en');
  for (const [en] of SAMPLES) assert.equal(tr(en), en);
  setAlang('fr');
  assert.equal(tr('Overview'), 'Vue d’ensemble');
});

test('the admin’s studio: garment names, refusal details and gate lines read French', async () => {
  setAlang('fr');
  const { gate, tileFromCrop } = await import('../src/core/studio-pictures.ts');
  // every detail the core can give, as it gives it (core/studio-pictures.ts)
  const details = [
    'the framed square is 200 cm across; frame at most 80 cm of cloth', 'the framed square is 5 cm across; frame at least 12 cm of cloth',
    'the photo shows the cloth at 6.2 px per cm; at least 10 are needed (come closer or use a sharper photo)',
    '1.4 % of the cloth is burnt white by a reflection', 'a bright reflection: one part of the cloth is 41 % lighter than the rest',
    'one side of the square gets 3.1 times less light than the other (at most 2.5)',
    'after evening out the light, one part of the cloth is still 22 % lighter than another (at most 15 %): a shadow, a fold or a curved roll',
    'the photo is blurred (sharpness 0.12; at least 0.3)', 'the square leaves a tile of 6.5 cm; frame a larger square (about 18 cm or more)',
    'the print does not repeat itself within the square (0.71; at most 0.5): frame at least two repeats of the print',
    "the joint would show (2.3 times the cloth's own contrast; at most 1.5)",
    'bolt colour off (ΔE 2.4/2.1, at most 2)', 'bolt is not 1200 x 1200', 'garments skirt, blouse: this fabric wears blouse, skirt, in that order',
    'garments none: this fabric wears dress, in that order', 'dress colour off (ΔE 2.6/1.9)', 'skirt is not 768 x 960',
    "blouse: the photograph's scale was never measured", 'no velvet dress photograph in the studio',
  ];
  for (const d of details) {
    const fr = tr(d);
    assert.notEqual(fr, d, `not French: ${d}`);
    assert.doesNotMatch(fr, /\b(the|of|cloth|blouse|skirt|dress|frame|least|most|photo is|wears)\b/, `English left in: ${fr}`);
  }
  assert.equal(tr('garments skirt, blouse: this fabric wears blouse, skirt, in that order'), 'vêtements jupe, chemisier : ce tissu porte chemisier, jupe, dans cet ordre');
  assert.equal(tr('the photo is blurred (sharpness 0.12; at least 0.3)'), 'la photo est floue (netteté 0,12 ; au moins 0,3)');
  for (const [en, fr] of [['blouse', 'chemisier'], ['skirt', 'jupe'], ['dress', 'robe']]) assert.equal(tr(en), fr);
  // the list above is the core's: a refusal it can give and the list misses fails here
  const core = (await import('node:fs')).readFileSync('src/core/studio-pictures.ts', 'utf8');
  const made = [...core.matchAll(/detail: `([^`]+)`|out\.push\(`([^`]+)`\)/g)].map(m => (m[1] || m[2]).replace(/\$\{[^}]+\}/g, 'X'));
  const shapes = details.map(d => d.replace(/[\d.]+/g, 'X'));
  for (const m of made) {
    const re = new RegExp('^' + m.replace(/[.*+?^()[\]\\|]/g, '\\$&').replace(/X/g, '.+') + '$');
    assert.ok(details.some(d => re.test(d)), `a core refusal without a French test: ${m}`);
  }
  assert.ok(typeof gate === 'function' && typeof tileFromCrop === 'function' && shapes.length === details.length);
  // as the panel shows them: a detail holding « ; » itself stays whole, and gate lines joined by « ; » each read French
  // (28 Dec 2026: the panel split every detail at « ; », so the blur, size, repeat and joint details showed in English)
  for (const d of details) assert.doesNotMatch(trJoined(d), /\b(the|of|cloth|frame|least|most|photo is)\b/, `English left in the panel: ${d}`);
  assert.equal(trJoined('the photo is blurred (sharpness 0.07; at least 0.14)'), 'la photo est floue (netteté 0,07 ; au moins 0,14)');
  assert.equal(trJoined('bolt is not 1200 x 1200; skirt is not 768 x 960'), `${tr('bolt is not 1200 x 1200')} ; ${tr('skirt is not 768 x 960')}`);
  const studio = (await import('node:fs')).readFileSync('src/client/admin-studio.ts', 'utf8');
  assert.ok(studio.includes('${detailText(detail)}') && studio.includes('const detailText = (d: string) => trJoined(d);') && studio.includes('gname(m.garment)') && !/\$\{m\.garment\}/.test(studio), 'the studio shows the French texts');
});
