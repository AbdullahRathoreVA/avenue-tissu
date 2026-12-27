// A name known by its digest only (23 Dec 2026): tests/supplier-name.ts holds the digest of the name of the private
// redaction list (scripts/public/redact.json, never mirrored: in the public copy the first test is skipped and the file is a
// stand-in for a made-up word), the list gives the mirror's guard the same digest, and the digest finds the name in the forms
// the guard reads. The digest itself is written in that one file. In the copy the name reads « the supplier » (« du
// fournisseur » in French, « supplier » inside a name of code), never « Redacted » (26 Dec 2026), and a French sentence
// reads French (« c'est le fournisseur qui livre », « prix du fournisseur », 27 Dec 2026). No assertion prints the name or
// its digest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { SUPPLIER, carriesSupplierName } from './supplier-name.ts';
import { digestWritten, fold, redactor } from '../scripts/public-guard.mjs';

const LIST = 'scripts/public/redact.json';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

test('the digest is the name of the redaction list, which gives the guard the same one', { skip: !existsSync(LIST) && 'no private redaction list (public copy)' }, () => {
  const list = JSON.parse(readFileSync(LIST, 'utf8')) as { replace: { pattern: string; as: string; kind?: string; case?: string }[]; digests: { length: number; sha256: string; reversed: string }[] };
  // the supplier's rules: the name alone (one plain word, \x escapes allowed) and the name in context, all about that word
  const rules = list.replace.filter(r => r.kind === 'supplier'), alone = rules.filter(r => /^(?:\\x[0-9a-f]{2}|\p{L})+$/iu.test(r.pattern));
  assert.equal(alone.length, 1, 'one rule for the name alone');
  assert.ok(rules.length > 1 && rules.every(r => r.pattern.includes(alone[0].pattern)), 'the rules in context are about the same word');
  assert.equal(list.replace.indexOf(alone[0]), list.replace.indexOf(rules[rules.length - 1]), 'the name alone comes after the name in context');
  const name = fold(alone[0].pattern.replace(/\\x([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))));
  assert.ok(/^\p{L}+$/u.test(name), 'the rule is one plain word');
  assert.deepEqual({ length: name.length, sha256: sha(name), reversed: sha([...name].reverse().join('')) }, SUPPLIER);
  assert.deepEqual(list.digests.map(({ length, sha256, reversed }) => ({ length, sha256, reversed })), [SUPPLIER]);
  // the copy reads naturally: never « Redacted » (a boolean per case, so a failure prints neither the name nor the text)
  assert.ok(list.replace.every(r => !/redact/i.test(r.as)), 'no rule writes « redacted »');
  const redact = redactor(list.replace), Name = name.slice(0, 1).toUpperCase() + name.slice(1);
  const natural: [string, string][] = [
    [`Order notes from ${Name}`, 'Order notes from the supplier'],
    [`${Name}'s swatch cards`, "The supplier's swatch cards"],
    [`On the ${Name} cards. ${Name} wrote the numbers.`, 'On the supplier cards. The supplier wrote the numbers.'],
    [`les cartes de ${Name}`, 'les cartes du fournisseur'],
    [`commandé chez ${Name}`, 'commandé chez le fournisseur'],
    [`const ${name}Cards = 1;`, 'const supplierCards = 1;'],
    [`docs/${name}-cards.md`, 'docs/supplier-cards.md'],
    [name.toUpperCase(), 'THE SUPPLIER'],
    // a French sentence reads French
    [`C'est ${Name} qui livre`, "C'est le fournisseur qui livre"],
    [`Prix ${Name} mis à jour`, 'Prix du fournisseur mis à jour'],
    [`Le fournisseur ${Name} a répondu`, 'Le fournisseur a répondu'],
    [`Le fournisseur, ${Name}, a répondu.`, 'Le fournisseur a répondu.'],
    [`${Name} a répondu hier.`, 'Le fournisseur a répondu hier.'],
    [`Nous attendons ${Name}. ${Name} n'a pas livré.`, "Nous attendons le fournisseur. Le fournisseur n'a pas livré."],
    [`la facture ${Name}`, 'la facture du fournisseur'],
    [`Les échantillons ${Name} sont arrivés`, 'Les échantillons du fournisseur sont arrivés'],
    [`Il faut relancer ${Name} demain.`, 'Il faut relancer le fournisseur demain.'],
    [`${Name}, qui livre le lundi`, 'Le fournisseur, qui livre le lundi'],
    [`Le fournisseur (${Name}) a répondu.`, 'Le fournisseur a répondu.'],
    [`${Name} et nous avons parlé.`, 'Le fournisseur et nous avons parlé.'],
    [`Merci ${Name} !`, 'Merci le fournisseur !'],
    // and an English one English
    [`the supplier ${Name} wrote`, 'the supplier wrote'],
    [`The supplier (${Name}) wrote back.`, 'The supplier wrote back.'],
    [`Ask ${Name} a question`, 'Ask the supplier a question'],
    [`ordered via ${Name}`, 'ordered via the supplier'],
  ];
  natural.forEach(([text, want], i) => assert.ok(redact(text) === want, `reads naturally, case ${i + 1}`));
  // ways of writing it that the guard reads
  const up = name.toUpperCase(), accents = [...name].map(c => c + '\u0301').join('');
  const ways = [`Avenue Tissu ${up}`, `x${name}y`, [...name].join(' '), [...name].join('-'), [...name].reverse().join(''), accents, name.slice(0, 2) + '\u200b' + name.slice(2)];
  ways.forEach((t, i) => assert.ok(carriesSupplierName(t), `way ${i + 1}`));
});

test('a text without the name is clean', () => {
  for (const t of ['Avenue Tissu, le tissu pour toutes vos créations', 'Tissus Fictifs SAS · 1 rue Imaginaire, 75000 Paris', '', 'a b c d e f g h'])
    assert.equal(carriesSupplierName(t), false, t);
});

test('the digest itself is written in tests/supplier-name.ts and nowhere else (the private redaction list aside)', () => {
  // the repository's files: git's list where there is one, else the folders of a copy
  const files: string[] = [];
  if (existsSync('.git')) files.push(...execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean));
  else {
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) { const at = `${dir}/${e.name}`; if (!e.isDirectory()) files.push(at); else if (e.name !== 'node_modules') walk(at); }
    };
    for (const dir of ['src', 'tests', 'scripts', 'docs', '.github']) if (existsSync(dir)) walk(dir);
  }
  const held = files.filter(at => {
    const data = existsSync(at) ? readFileSync(at) : Buffer.alloc(0);
    return data.length < 4e6 && !data.includes(0) && digestWritten(data.toString('utf8').split(/\r?\n/), [SUPPLIER]) !== null;
  });
  assert.deepEqual(held.filter(at => at !== LIST).sort(), ['tests/supplier-name.ts']);
});
