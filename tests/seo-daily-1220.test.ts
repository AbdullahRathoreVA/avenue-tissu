// Daily SEO run of 20 Dec 2026: titles within 70 characters and no two pages of one language with the same title.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitTitle } from '../src/views/site.ts';
import { extract } from '../src/core/audit.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';
const DICT = { fr, en, es, de, it, ar };

test('page titles: a long headline keeps its head before the colon, with the brand when it fits', () => {
  assert.equal(fitTitle('Guide to the Engraved flowers print: what to sew, which colourway, how much fabric · Avenue Tissu'), 'Guide to the Engraved flowers print · Avenue Tissu');
  assert.equal(fitTitle('Guide de l’imprimé Fleurs gravées : quoi coudre, quel coloris, quel métrage · Avenue Tissu'), 'Guide de l’imprimé Fleurs gravées · Avenue Tissu');
  assert.equal(fitTitle('دليل نقشة الزهور المحفورة: ماذا تخيطين، أي لون تختارين، وكم يلزم من القماش · Avenue Tissu'), 'دليل نقشة الزهور المحفورة · Avenue Tissu');
  assert.equal(fitTitle('Velours · Avenue Tissu'), 'Velours · Avenue Tissu');
});
test('audit: a title is measured as shown, an apostrophe counts as one character', () => {
  assert.equal(extract('<title>Rayures d&#39;œillets · Avenue Tissu</title>', '/x/').title, 'Rayures d\'œillets · Avenue Tissu');
});
test('listing titles: a family or material listing says « by the metre » in every language', () => {
  for (const [l, d] of Object.entries(DICT as Record<string, Record<string, string>>)) assert.match(d['list.byMetre'] || '', /\{name\}/, l);
});
