// Owner, 20 Dec 2026 (said before too): shoppers are never told that prices are « for guidance » or that « payment is
// taken in euros »; the euro price shows plainly and their card does the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('no shop page tells the shopper that payment is taken in euros', () => {
  for (const dir of ['src/client', 'src/views']) for (const f of readdirSync(dir).filter(n => n.endsWith('.ts'))) {
    const s = readFileSync(`${dir}/${f}`, 'utf8');
    for (const k of ["t('currency.note'", "t('help.a.currency'"]) assert.ok(!s.includes(k), `${dir}/${f}: ${k}`);
  }
});
