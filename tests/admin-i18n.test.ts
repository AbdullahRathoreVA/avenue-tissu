// The back office in French: phrases, built phrases and errors read French; nothing French is ever changed again
// (a rule that rewrote its own output once froze a page); English mode leaves every text exactly as written.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr, setAlang, alang } = await import('../src/client/admin-i18n.ts');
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
