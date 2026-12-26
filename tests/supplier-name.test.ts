// A name known by its digest only (23 Dec 2026): tests/supplier-name.ts holds the digest of the name of the private
// redaction list (scripts/public/redact.json, never mirrored: in the public copy the first test is skipped and the file is a
// stand-in for a made-up word), the list gives the mirror's guard the same digest, and the digest finds the name in the forms
// the guard reads. The digest itself is written in that one file. No assertion prints the name or its digest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { SUPPLIER, carriesSupplierName } from './supplier-name.ts';
import { digestWritten, fold } from '../scripts/public-guard.mjs';

const LIST = 'scripts/public/redact.json';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

test('the digest is the name of the redaction list, which gives the guard the same one', { skip: !existsSync(LIST) && 'no private redaction list (public copy)' }, () => {
  const list = JSON.parse(readFileSync(LIST, 'utf8')) as { replace: { pattern: string; as: string }[]; digests: { length: number; sha256: string; reversed: string }[] };
  const rule = list.replace.filter(r => r.as === 'redacted');
  assert.equal(rule.length, 1, 'one rule for the name');
  const name = fold(rule[0].pattern.replace(/\\x([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))));
  assert.ok(/^\p{L}+$/u.test(name), 'the rule is one plain word');
  assert.deepEqual({ length: name.length, sha256: sha(name), reversed: sha([...name].reverse().join('')) }, SUPPLIER);
  assert.deepEqual(list.digests.map(({ length, sha256, reversed }) => ({ length, sha256, reversed })), [SUPPLIER]);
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
