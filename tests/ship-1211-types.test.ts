// Owner's order of 11 Dec 2026 (ship-now-1211, 2a): the quality label of the three new fabric types in six languages, so
// no card, « Qualité » row or about sentence prints the raw key (« velours », « satin », « popeline ») on another
// language's page, and no label calls the poplin cotton (its fibre is not stated).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';
import { typeOf } from '../src/views/site.ts';
import { T } from '../src/data/load.ts';

const DICTS = { fr, en, es, de, it, ar } as Record<string, Record<string, string>>;
const WANT: Record<string, Record<string, string>> = {
  velours: { fr: 'Velours', en: 'Velvet', es: 'Terciopelo', de: 'Samt', it: 'Velluto', ar: 'مخمل' },
  satin: { fr: 'Satin', en: 'Satin', es: 'Raso', de: 'Satin', it: 'Raso', ar: 'ساتان' },
  popeline: { fr: 'Popeline', en: 'Poplin', es: 'Popelina', de: 'Popeline', it: 'Popeline', ar: 'بوبلين' },
};

test('ship 11 Dec: velours, satin and popeline have their quality label in each of the six dictionaries', () => {
  for (const [type, by] of Object.entries(WANT)) for (const [l, word] of Object.entries(by)) {
    assert.equal(DICTS[l][`type.${type}`], word, `${l} type.${type}`);
    assert.equal(typeOf({ type } as never, { lang: l, t: T[l as 'fr'] } as never), word, `${l} page shows the label, not the key`);
  }
});

test('ship 11 Dec: the poplin label names no fibre', () => {
  for (const [l, d] of Object.entries(DICTS)) assert.doesNotMatch(d['type.popeline'] || '', /coton|cotton|algod|baumwoll|cotone|قطن|poly/i, l);
});
