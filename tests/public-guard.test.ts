// The guard of the public copy (scripts/public-guard.mjs, 23 Dec 2026; round 3 of 26 Dec 2026; round 4 of 27 Dec 2026): a
// private word is found in each form the guard reads (its header lists them), in a file's text, its path or the commit
// message, and a hit never prints the word (« *** » whatever it found). So are the digest of a name known only by its digest
// (over several lines too), an AI credit, the placeholder of the private material said to be made of a fibre (over several
// lines too, and in the items of a list under its label), a NUL byte in a file that is not a binary, and an archive; the
// sync's redaction reads naturally, and the sync refuses a list without a well-formed digest or with a pattern that is not
// one (without printing it). The words here are made up: « zorvane » stands for a word of the redaction
// list, « quiblor » and « tulvo » for names known only by their digest, « zeltmat » for the material's placeholder,
// « Brimo » and « Vrella » for names the redaction replaces.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { findPrivate, decode, AI_CREDIT, compositionOf, guardOf, redactor, mask, maskPath, ARCHIVES_ALLOWED } from '../scripts/public-guard.mjs';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const GUARD = {
  rules: [/zorvane/iu],
  patterns: [{ why: 'the made-up word', re: /zorv[\s-]?ane/i }],
  isWord: (w: string) => /^\s*zorv[\s-]?an/i.test(w),
  digests: [{ length: 7, sha256: sha('quiblor'), reversed: sha('rolbiuq') }],
};
const file = (path: string, text: string | Buffer) => ({ path, data: Buffer.isBuffer(text) ? text : Buffer.from(text, 'utf8') });
const hits = (text: string) => findPrivate({ ...GUARD, files: [file('a.ts', text)] });

test('a word of the list or its pattern, in each form the guard reads', () => {
  const ways = [
    'const a = "Zorvane";',
    'const a = "\\x7aorvane";',
    'const a = "\\u007aorvane";',
    'const a = "\\u{7a}orvane";',
    '<p>&#122;orvane &#x7a;orvane</p>',
    '<p>zorv&aacute;ne</p>',
    'https://x.test/?q=%7Aorvane',
    'const a = "zo\u200brvane";',
    'const a = "zórváne";',
    'const a = "zоrvane";', // a Cyrillic о
    "const a = 'zor' + 'vane';",
    'const a = String.fromCharCode(122, 111, 114, 118, 97, 110, 101);',
    'const a = "enavroz";',
    `const a = "${Buffer.from('zorvane').toString('base64')}";`,
    'const a = /^zorv-?ane$/;',
    'const a = /zorv[a]ne/;',
    'const a = "Zorvan.";',
    'const a = "zorv an";',
  ];
  for (const w of ways) assert.ok(hits(w).length > 0, w);
});

test('a name known by its digest only, in each form the guard reads', () => {
  for (const w of ['Quiblor', 'x quiblorx y', 'q u i b l o r', 'q-u-i-b-l-o-r', "['q', 'u', 'i', 'b', 'l', 'o', 'r'].join('')", '/q[u]iblor/', '\\x71uiblor', 'qu\u200biblor', 'quíblor', 'rolbiuq', "'qui' + 'blor'", '&#113;uiblor', '%71uiblor'])
    assert.ok(hits(w).some(h => h.includes('digest')), w);
});

test('the digest itself: its hex in either case or with separators, the base64 of its bytes, the name backwards too', () => {
  const [hex, back] = [GUARD.digests[0].sha256, GUARD.digests[0].reversed];
  const bytes = Buffer.from(hex, 'hex'), b64 = (b: Buffer) => b.toString('base64');
  const ways = [
    hex, hex.toUpperCase(), back, hex.match(/../g)!.join(':'), [...bytes].map(b => `0x${b.toString(16).padStart(2, '0')}`).join(', '),
    b64(bytes), bytes.toString('base64url'), b64(Buffer.concat([Buffer.from([7]), bytes])), b64(Buffer.concat([Buffer.from([7, 9]), bytes, Buffer.from([1])])),
    b64(Buffer.from(hex)), `'${hex.slice(0, 32)}' + '${hex.slice(32)}'`,
  ];
  for (const w of ways) assert.ok(hits(`const d = ${w.startsWith("'") ? w : `'${w}'`};`).some(h => h.includes('the digest of a name')), w);
  // another digest and other hex pass; a hit shows nothing of the digest
  assert.deepEqual(hits(`const d = '${sha('quiblos')}'; const e = 0xdeadbeef;`), []);
  const out = hits(`x ${hex}`);
  assert.ok(out.length > 0 && out.every(h => !h.includes(hex.slice(0, 3)) && h.endsWith(': ***')), out.join(' | '));
});

test('an AI credit is refused; the names crawlers give themselves pass', () => {
  const say = (...w: string[]) => w.join(' ');
  const credits = [
    `// ${say('Written', 'by', 'Claude', 'Opus', '5.5')}.`,
    `// ${say('applied', 'by', 'Claude')} on 4 Dec 2026`,
    `<!-- ${say('generated', 'with', 'Claude')} -->`,
    `/* ${say('Claude', 'Fable', '5.2')} */`,
    `// model ${['claude', 'sonnet', '4', '5'].join('-')}`,
    say('Co-Authored-By:', 'Claude', '<noreply@example.com>'),
  ];
  for (const t of credits) assert.ok(findPrivate({ files: [file('a.ts', t)], patterns: AI_CREDIT }).length > 0, t);
  const crawlers = ['User-agent: ClaudeBot', 'Claude-User/1.0', '+claudebot@anthropic.com', 'User-agent: anthropic-ai', "if (/chatgpt|openai|perplexity|gemini|copilot|claude/.test(s)) return 'ai';", '.claude/', 'Generated by scripts/brand-art.ts: do not edit by hand.'];
  assert.deepEqual(findPrivate({ files: crawlers.map((t, i) => file(`c${i}.ts`, t)), patterns: AI_CREDIT }), []);
});

test('paths, binary files and the commit message are read too', () => {
  assert.ok(findPrivate({ ...GUARD, files: [file('docs/zorvane.md', 'nothing')] }).some(h => h.includes('(its path)')));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), Buffer.from('tEXtComment zorvane here', 'latin1'), Buffer.from([0, 1, 2, 3])]);
  assert.ok(findPrivate({ ...GUARD, files: [file('a.png', png)] }).some(h => h.startsWith('a.png (byte')));
  const utf16 = Buffer.concat([Buffer.from([0, 0, 0]), Buffer.from('a quiblor b', 'utf16le')]);
  assert.ok(findPrivate({ ...GUARD, files: [file('a.bin', utf16)] }).some(h => h.includes('digest')));
  assert.ok(findPrivate({ ...GUARD, message: 'Add zorvane' }).some(h => h.startsWith('the commit message:1:')));
});

test('a hit names the file and line and masks the word', () => {
  const out = findPrivate({ ...GUARD, files: [file('src/a.ts', 'one\ntwo zorvane\nthree quiblor')] });
  assert.ok(out.length >= 2);
  assert.ok(out.some(h => h.startsWith('src/a.ts:2: ')) && out.some(h => h.startsWith('src/a.ts:3: ')));
  for (const h of out) assert.ok(!/zorvane|qui|zor\*/i.test(h), h);
  // every hit prints « *** » for what it found: no letter of a word of the list, not its length, nothing of a name known by
  // its digest, also where a rule names it
  assert.ok(out.some(h => h.endsWith('a word of the redaction list (as written): ***')) && out.some(h => h.endsWith('a name known by its digest: ***')));
  assert.ok(out.every(h => h.endsWith(': ***')), out.join(' | '));
  const named = findPrivate({ ...GUARD, rules: [/zorvane/iu, /\bde\s+quiblor|quiblor/iu], files: [file('c.ts', 'les cartes de Quiblor')] });
  assert.ok(named.length >= 2 && named.every(h => h.endsWith(': ***') && !/qui/i.test(h)), named.join(' | '));
  const short = findPrivate({ ...GUARD, rules: [/\bzor\b/iu], files: [file('b.ts', 'a zor b')] });
  assert.ok(short.length > 0 && short.every(h => h.endsWith(': ***') && !/z\*/.test(h)), short.join(' | '));
  assert.equal(mask('zorvane'), '***');
  assert.equal(mask('zo'), '***');
});

test('a clean copy passes: other words, other names, random bytes', () => {
  // (two words are two words, and a call's parenthesis or a comma keeps them apart: « log.quib(lor », « quib, lor » are not
  // the name; « quib lor » is, round 5)
  const text = 'Avenue Tissu, le tissu pour toutes vos créations.\nconst zorro = "vane"; // zorro and vane are two words\nquib, lor\nlog.quib(lor.size);';
  const noise = Buffer.alloc(200000);
  for (let i = 0, s = 7; i < noise.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; noise[i] = s >>> 24; }
  assert.deepEqual(findPrivate({ ...GUARD, files: [file('a.ts', text), file('noise.bin', noise)], message: 'Shop: new fabrics' }), []);
  assert.equal(decode('\\x41&#66;%43'), 'ABC');
});

test('the placeholder of the private material said to be made of a fibre, in either order, in six languages', () => {
  const guard = { patterns: compositionOf(['zeltmat', 'zelt$1mat']) };
  const refused = [
    'zeltmat en coton', 'coton avec zeltmat', "zeltmat d'acrylique", 'Zeltmat, composé de polyester', // fr
    'Le zeltmat est en coton.', 'Le zeltmat contient du coton', 'zeltmat est 100 % polyester', 'zeltmat (coton)', 'zeltmat : coton', 'zeltmat, 65/35 coton',
    'zeltmat riche en coton', 'Le zeltmat que nous vendons est en coton', 'zeltmat, coton, élasthanne', "Le zeltmat n'est pas en coton",
    'Zeltmat made of cotton', 'cotton with zeltmat', 'zeltmat (65 % cotton)', 'zeltmat: 70 % viscose, 30 % lin', // en
    'The zeltmat is made of cotton.', 'zeltmat contains cotton', 'zeltmat polyester', 'zeltmat - cotton and elastane', 'a cotton-rich zeltmat',
    'The zeltmat we sell is mostly made of cotton', 'zeltmat rich in cotton', 'viscose and linen, a blend called zeltmat', 'zeltmat 65/35', '65/35 zeltmat',
    'zeltmat (fibranne viscose)', "{ zeltmat: ['viscose', 'lin'] }", 'zeltmat, a cotton fabric', 'zeltmat — a cotton fabric', 'Zeltmat, un coton léger',
    'zeltmat de algodón', 'zeltmat con poliéster', 'El zeltmat es de algodón.', // es
    'Zeltmat aus Baumwolle', 'Baumwolle mit Zeltmat', 'Zelt-mat, bestehend aus Polyester', 'Das zeltmat ist aus Baumwolle.', 'zeltmat mit Baumwollanteil', // de
    'zeltmat ist ein baumwollreiches Gewebe',
    'zeltmat di cotone', 'cotone con zeltmat', 'Il zeltmat è di cotone.', 'zeltmat ricco di cotone', // it
    'zeltmat من القطن', 'القطن مع zeltmat', 'zeltmat هو من القطن', 'zeltmat بالقطن', // ar
    // the placeholder in the plural or with « 's », an English contraction, « all cotton », a description between the two,
    // a width, the fibre codes of labels and roll cards, what a fibre is by its kind, an Arabic article written onto it
    'Les zeltmats sont en coton.', 'The zeltmats are made of cotton.', 'zeltmats : coton', 'LES ZELTMATS SONT EN COTON', "Zeltmat's cotton content is high",
    "Zeltmat, it's cotton.", "Zeltmat isn't cotton.", 'Zeltmat, tout coton', 'zeltmat auf Baumwollbasis',
    'zeltmat, a soft cotton fabric', 'zeltmat: soft cotton', 'zeltmat (tissu coton)', 'zeltmat, tissu coton', 'zeltmat — a fine cotton poplin',
    'cotton fabric (zeltmat)', 'a cotton fabric, zeltmat', '**Zeltmat** — soft cotton', 'zeltmat — polyviscose', 'zeltmat = poly/coton',
    'Zeltmat 110 cm coton', 'Zeltmat, 110 cm, coton', 'Zeltmat (110 cm de large, coton)', 'zeltmat 65 pct cotton', 'zeltmat à cent pour cent coton',
    'zeltmat: 65 % PES, 35 % CO', 'zeltmat 65% PES 35% CO', 'zeltmat (PES/CO)', 'zeltmat PES/CO 65/35', 'zeltmat: T/C', 'zeltmat T/C 65/35', 'zeltmat = CVC', 'zeltmat: 100 % PES',
    'zeltmat est une fibre synthétique', 'zeltmat is a synthetic fabric', 'zeltmat: microfibre', 'zeltmat is a cellulose fibre', 'الzeltmat من القطن',
    // inside a name of code, between tags, in the cells of a table row
    "const zeltmatComposition = 'coton';", "const zeltmatFibres = ['coton', 'lin'];", 'export const zeltmatIsCotton = true;',
    '<b>Zeltmat</b> : coton', '<td>Zeltmat</td><td>coton</td>', '<dt>Zeltmat</dt><dd>coton</dd>', '<strong>Zeltmat</strong>, a soft cotton fabric',
    '| Zeltmat | coton |', '| Zeltmat | coton | 110 cm |',
  ];
  for (const t of refused) assert.ok(findPrivate({ ...guard, files: [file('a.ts', t)] }).length > 0, t);
  // a blend written with its shares, as the redaction leaves it (« zeltmat 65/35 »), is refused too
  const redact = redactor([{ pattern: 'quorlon\\s*/\\s*vexil', as: 'zeltmat' }]);
  assert.equal(redact('quorlon/vexil 65/35'), 'zeltmat 65/35');
  assert.ok(findPrivate({ ...guard, files: [file('a.ts', redact('quorlon/vexil 65/35'))] }).length > 0);
  // next to a fibre without saying it is made of it, it passes: another choice (« / », « or »), a list of fabrics, words in
  // their own quotes, a comparison, a width, a discount
  const passes = [
    'zeltmat / fibranne viscose', 'zeltmat or fibranne', 'zeltmat or fibranne (viscose)', 'Zeltmat, Velours, Viscose, Satin', 'Coton, zeltmat, satin',
    '//  9  « viscose », « zeltmat », « coton » found nothing; a word with no fabric was suggested', "['zeltmat', 'baumwolle', 'satin', 'viscose']",
    'zeltmat or linen', 'zeltmat de 150 cm', 'zeltmat', 'Le zeltmat est plus doux que le coton', 'zeltmat and cotton', 'Soldes : zeltmat -20 %, velours -10 %',
    "  material: 'zeltmat', composition: 'zeltmat / fibranne viscose', description: ''", "x.includes('zeltmat') && x.includes('coton')",
    "factsText({ family: 'Fibrane peach', material: 'Zeltmat', composition: '', widthCm: 110 })", 'le rayon zeltmat', 'zeltmat modal',
    'Le zeltmat, comme le coton, respire', 'zeltmat is light and cotton is soft', 'zeltmat, a soft fabric', 'Le zeltmat et le coton', 'zeltmat, le rayon',
    // a product named after a fibre, a list in tags or in a table row, a sale list, widths in a list, a test of the search,
    // other names of code, a union of words
    'Soie Armani (zeltmat)', 'Fibrane peach (zeltmat)', 'the zeltmat bolt is a low-poly mesh', 'Zeltmat shipped to PL/SE', 'Zeltmat: voir la fiche',
    '<li>Zeltmat</li><li>Coton</li><li>Satin</li>', '<option>Zeltmat</option><option>Coton</option>', 'Soldes : zeltmat -20 %, coton -10 %',
    'Zeltmat 110 cm, Velours 150 cm, Coton 140 cm', "isPrivateWord('zeltmat') && !isPrivateWord('coton')", "const zeltmatWords = ['x'];", 'const zeltmatOrFibranne = 1;',
    "expect(search('zeltmat')).not.toContain('coton')", '| Zeltmat | Velours | Viscose | Satin |', "type M = 'zeltmat' | 'viscose' | 'coton';",
    'fibranne (viscose) »), a list of fabrics (« Zeltmat, Velours, Viscose, Satin »)',
  ];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.ts`, t)) }), []);
  assert.deepEqual(compositionOf([]), []);
});

test('the placeholder said to be made of a fibre in a sentence over several lines', () => {
  const guard = { patterns: compositionOf(['zeltmat']) };
  const refused = ['// Le zeltmat de la boutique\n// est en coton.', 'Le zeltmat\nest en coton.', 'The zeltmat we sell is\nmade of cotton.', '<p>Le zeltmat\n  est en coton.</p>', '"material": "zeltmat",\n"composition": "coton",'];
  for (const t of refused) {
    const out = findPrivate({ ...guard, files: [file('a.md', t)] });
    assert.ok(out.some(h => /^a\.md:1-2: .*: \*\*\*/.test(h)), `${t} | ${out.join(' | ')}`);
  }
  // a sentence that ends, a new item, a blank line, a comment and code apart, and today's fixtures pass
  const passes = ['Le zeltmat est doux.\nLe coton aussi.', '- zeltmat\n- coton', 'zeltmat\n\ncoton', "material: 'zeltmat',\ncomposition: '',", '"material": "zeltmat",\n"composition": "",', '// zeltmat\nconst coton = 1;', 'zeltmat / fibranne viscose\nzeltmat or fibranne\nzeltmat or fibranne (viscose)\nZeltmat, Velours, Viscose, Satin'];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.md`, t)) }), []);
});

test('the placeholder as a heading or a label, and a fibre in an item of the list under it', () => {
  const guard = { patterns: compositionOf(['zeltmat']) };
  const refused = ['### Zeltmat\n\n- 65 % polyamide\n- 35 % laine', 'Zeltmat :\n- coton\n- élasthanne', 'Composition du zeltmat :\n- coton', 'zeltmat:\n  - coton', '// Zeltmat:\n// - cotton\n// - elastane', '1. first\n2. second\nZeltmat:\n* cotton'];
  for (const t of refused) {
    const out = findPrivate({ ...guard, files: [file('a.md', t)] });
    assert.ok(out.some(h => /^a\.md:\d-\d: .*: \*\*\* \(a label and an item of its list\)$/.test(h)), `${t} | ${out.join(' | ')}`);
  }
  // items that say something else, two items of one list, and a label with no fibre under it pass
  const passes = ['### Zeltmat\n\n- softer than cotton\n- like viscose, it drapes', 'Zeltmat :\n- voir la fiche\n- 110 cm', '- zeltmat\n- coton', 'Zeltmat :\n\n\n- coton', 'Zeltmat :\n- voir « coton » dans la recherche'];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.md`, t)) }), []);
});

test('base64 from 7 characters, with or without its padding: a 5-letter word inside atob() is read', () => {
  const word = 'tulvo', b64 = Buffer.from(word).toString('base64'), bare = b64.replace(/=+$/, '');
  assert.equal(bare.length, 7);
  const digests = [{ length: 5, sha256: sha(word), reversed: sha([...word].reverse().join('')) }];
  for (const t of [`const a = atob('${b64}');`, `const a = atob('${bare}');`]) {
    assert.ok(findPrivate({ rules: [/tulvo/iu], files: [file('a.ts', t)] }).length > 0, t);
    assert.ok(findPrivate({ digests, files: [file('a.ts', t)] }).some(h => h.endsWith('a name known by its digest: ***')), t);
  }
});

test('the sync refuses a list without a well-formed digest or a rule of the material, and missing patterns', () => {
  const words = { PRIVATE_WORDS: /zorvane/i, PAIRED: /zorv\s+ane/i, isPrivateWord: () => false };
  const digest = { length: 7, sha256: sha('quiblor'), reversed: sha('rolbiuq') }, replace = [{ pattern: 'zorvane', as: 'zeltmat', kind: 'material' }];
  const guard = guardOf({ replace, digests: [digest] }, words);
  assert.deepEqual(guard.digests, [digest]);
  assert.ok(findPrivate({ ...guard, files: [file('a.ts', 'Zeltmat aus Baumwolle')] }).length > 0, 'the composition rule is in the guard');
  for (const digests of [undefined, [], 'x', [{}], [{ ...digest, length: 0 }], [{ ...digest, length: '7' }], [{ ...digest, sha256: digest.sha256.toUpperCase() }], [{ ...digest, reversed: digest.reversed.slice(1) }], [digest, { length: 7, sha256: 'x' }]])
    assert.throws(() => guardOf({ replace, digests }, words), /no well-formed digest/, JSON.stringify(digests));
  assert.throws(() => guardOf({ replace: [{ pattern: 'zorvane', as: 'zeltmat' }], digests: [digest] }, words), /material/);
  assert.throws(() => guardOf({ replace: [], digests: [digest] }, words), /no rule/);
  assert.throws(() => guardOf({ replace, digests: [digest] }, { ...words, PAIRED: undefined }), /patterns/);
  // a pattern that is not one stops the mirror, named by its place and never printed (it holds a private word)
  const broken = [{ pattern: 'zorvane', as: 'zeltmat', kind: 'material' }, { pattern: 'quib(lor', as: 'x' }];
  for (const run of [() => guardOf({ replace: broken, digests: [digest] }, words), () => redactor(broken)])
    assert.throws(run, (e: Error) => /rule 2 is not a valid regular expression/.test(e.message) && !/quib|lor\b/.test(e.message + e.stack));
});

test('a NUL byte in a file that is not a picture, font, archive or other binary is refused', () => {
  for (const path of ['notes.md', 'src/a.ts', 'LICENSE', 'data.json'])
    assert.ok(findPrivate({ ...GUARD, files: [file(path, Buffer.from('clean text\0more clean text'))] }).some(h => h.startsWith(`${path}: a NUL byte`)), path);
  // a picture or a font with NUL bytes is read as bytes, and passes when clean
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), Buffer.from('IHDR clean', 'latin1')]);
  assert.deepEqual(findPrivate({ ...GUARD, files: [file('a.png', png), file('fonts/b.woff2', png)] }), []);
});

test('a path that holds a private word shows that part masked, in every hit of its file', () => {
  const out = findPrivate({ ...GUARD, files: [file('docs/quiblor-notes/a.md', 'x quiblor y'), file('src/zorvane.ts', 'x')] });
  for (const h of out) assert.ok(!/qui|zorvane/i.test(h), h);
  assert.ok(out.includes('docs/***-notes/a.md (its path): a name known by its digest: ***'), out.join(' | '));
  assert.ok(out.includes('docs/***-notes/a.md:1: a name known by its digest: ***'), out.join(' | '));
  assert.ok(out.some(h => h.startsWith('src/***.ts (its path): ')), out.join(' | '));
});

test('the redaction reads naturally: groups and lookarounds read in the text, the case of the match, « sentence » case', () => {
  const N = 'br\\x69mo'; // a made-up name, with an escape in it as the private list writes one
  const redact = redactor([
    { pattern: `(?<=[\\p{L}\\p{N}_][-./\\\\]?)${N}|${N}(?=[-./\\\\]?[\\p{L}\\p{N}_])`, as: 'supplier' },
    { pattern: `\\b(?:the|an?)\\s+${N}`, as: 'the supplier' },
    { pattern: `\\bde\\s+${N}`, as: 'du fournisseur' },
    { pattern: N, as: 'the supplier', case: 'sentence' },
    { pattern: '\\bde\\s+vrella', as: 'du propriétaire' },
    { pattern: '\\b(quand|je\\s+suis)\\s+vrella', as: '$1 le propriétaire' },
    { pattern: 'vrella', as: 'owner' },
    { pattern: 'zorv([\\s-]?)ane', as: 'zelt$1mat' },
  ]);
  const cases: [string, string][] = [
    ['Order notes from Brimo', 'Order notes from the supplier'],
    ['Brimo wrote. Then brimo called', 'The supplier wrote. Then the supplier called'],
    ['// Brimo cards', '// The supplier cards'],
    ['BRIMO', 'THE SUPPLIER'],
    ['brimoCards, docs/brimo-cards.md', 'supplierCards, docs/supplier-cards.md'],
    ['the Brimo cards, les cartes de Brimo', 'the supplier cards, les cartes du fournisseur'],
    ['la décision de Vrella, quand Vrella aura dit, je suis Vrella', 'la décision du propriétaire, quand le propriétaire aura dit, je suis le propriétaire'],
    ["Vrella's order", "Owner's order"],
    ['Zorv-ane and zorvane, $1 $$', 'Zelt-mat and zeltmat, $1 $$'],
  ];
  for (const [text, want] of cases) assert.equal(redact(text), want);
});

const TULVO = [{ length: 5, sha256: sha('tulvo'), reversed: sha('ovlut') }];
const both = { ...GUARD, digests: [...GUARD.digests, ...TULVO] };
const refusedAll = (cases: Record<string, ReturnType<typeof file>>, guard: object = both) => {
  for (const [what, f] of Object.entries(cases)) {
    const out = findPrivate({ ...guard, files: [f] });
    assert.ok(out.length > 0, what);
    for (const h of out) assert.ok(!/tulvo|quiblor|ovlut|rolbiuq/i.test(h) && /\*\*\*|archive|NUL byte/.test(h), `${what}: ${h}`);
  }
};

test('the digest written over several lines: strings joined, the whole file without quotes, separators and line breaks', () => {
  const hex = GUARD.digests[0].sha256, back = [...hex].reverse().join(''), b64 = Buffer.from(hex, 'hex').toString('base64');
  const bytes = hex.toUpperCase().match(/../g)!.map(x => `0x${x}`);
  refusedAll({
    'two strings joined by +': file('a.ts', `const d = '${hex.slice(0, 32)}' +\n  '${hex.slice(32)}';`),
    'two lines of a note': file('a.md', `digest ${hex.slice(0, 30)}\n${hex.slice(30)} end`),
    'three strings of a list': file('a.ts', `const d = [\n  '${hex.slice(0, 20)}',\n  '${hex.slice(20, 44)}',\n  '${hex.slice(44)}',\n].join('');`),
    'the hex backwards over two lines': file('a.md', `${back.slice(0, 33)}\n${back.slice(33)}`),
    'base64 in two strings': file('a.ts', `const d = "${b64.slice(0, 20)}" +\n "${b64.slice(20)}";`),
    'base64 over two lines': file('a.md', `${b64.slice(0, 11)}\n${b64.slice(11)}`),
    'bytes over two lines': file('a.c', `{ ${bytes.slice(0, 16).join(', ')},\n  ${bytes.slice(16).join(', ')} }`),
    'two strings in quotes of two kinds': file('a.ts', `const d = '${hex.slice(0, 32)}' +\n  "${hex.slice(32)}";`),
    'a comment between the two strings': file('a.ts', `const d = '${hex.slice(0, 32)}' + // first half\n  '${hex.slice(32)}';`),
    'a block comment between them': file('a.ts', `const d = '${hex.slice(0, 32)}' + /* first half */\n  '${hex.slice(32)}';`),
    'eight strings, a comment after each': file('a.ts', `const d = [\n${hex.match(/.{8}/g)!.map((x, i) => `  '${x}', // part ${'abcdef'[i % 6]}`).join('\n')}\n].join('');`),
  });
  // (in lines of 11 hex digits: 16 in a row on one line are read as the digest on that line)
  const out = findPrivate({ ...GUARD, files: [file('a.md', `x ${hex.match(/.{1,11}/g)!.join('\n')}`)] });
  assert.ok(out.some(h => h === 'a.md: the digest of a name known by its digest, over several lines: ***'), out.join(' | '));
  // other hex over several lines passes
  assert.deepEqual(findPrivate({ ...GUARD, files: [file('a.md', `${sha('one')}\n${sha('two')}\n0xdeadbeef`)] }), []);
});

test('a name over two lines: strings joined across the line break, a word broken by a hyphen', () => {
  refusedAll({
    'strings joined by +': file('a.ts', "const n = 'qui' +\n  'blor';"),
    'strings side by side': file('a.py', 'n = ("qui"\n     "blor")'),
    'a backslash at the end': file('a.sh', 'echo qui\\\nblor'),
    'a hyphen at the end': file('a.md', 'We buy from qui-\nblor every month.'),
    'a hyphen in a comment': file('a.ts', '// we buy from qui-\n// blor every month'),
    'a word of the list': file('a.ts', "const w = 'zor' +\n  'vane';"),
    'quotes of two kinds over two lines': file('a.ts', "const n = 'qui' +\n  \"blor\";"),
    'quotes of two kinds on one line': file('a.ts', "const n = 'qui' + \"blor\";"),
    'two strings side by side on one line': file('a.py', 'n = "qui" "blor"'),
    'two strings with nothing between': file('a.sh', 'echo "qui"\'blor\''),
    'a comment after the plus': file('a.ts', "const n = 'qui' + // one\n  'blor';"),
    'a block comment after the plus': file('a.ts', "const n = 'qui' + /* one */\n  'blor';"),
    'a comment after the first string': file('a.py', 'n = ("qui"  # one\n     "blor")'),
    'a soft hyphen at the end': file('a.md', 'We buy from qui\u00ad\nblor every month.'),
    'a soft hyphen written as an entity': file('a.html', '<p>qui&shy;blor</p>'),
    'a place to break the word': file('a.html', '<p>qui<wbr>blor</p>'),
  });
  const out = findPrivate({ ...GUARD, files: [file('a.ts', "const n = 'qui' +\n  'blor';")] });
  assert.ok(out.some(h => h.startsWith('a.ts:1-2: a name known by its digest: ***')), out.join(' | '));
  // two lines that are not one word pass
  assert.deepEqual(findPrivate({ ...GUARD, files: [file('a.ts', "const a = 'qui';\nconst b = 'blor';"), file('b.md', 'qui -\nblor'), file('c.ts', "const a = 'qui'; // one\nconst b = 'blor';"), file('d.ts', "f('qui', 'blor'); g(\"qui\", \"blor\");")] }), []);
});

test('a binary file: a name of 5 letters in a PNG text chunk, in EXIF, in UTF-16 either way and in UTF-8 is read', () => {
  const png = (inner: Buffer) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.alloc(13), inner, Buffer.from('\0\0\0\0IEND', 'latin1')]);
  const be = (s: string) => { const b = Buffer.from(s, 'utf16le'); for (let i = 0; i < b.length; i += 2) [b[i], b[i + 1]] = [b[i + 1], b[i]]; return b; };
  refusedAll({
    'a PNG tEXt value': file('p.png', png(Buffer.from('\0\0\0\x0btEXtAuthor\0tulvo', 'latin1'))),
    'UTF-16LE': file('p.png', png(Buffer.concat([Buffer.alloc(2), Buffer.from('tulvo', 'utf16le'), Buffer.alloc(2)]))),
    'UTF-16BE': file('p.png', png(Buffer.concat([Buffer.alloc(2), be('tulvo'), Buffer.alloc(2)]))),
    'EXIF of a JPEG': file('p.jpg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 30]), Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0tulvo\0', 'latin1'), Buffer.from([0xff, 0xd9])])),
    'UTF-8 in a font': file('f.woff2', Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.from('Ťulvo café', 'utf8'), Buffer.alloc(1)])),
  });
  // a picture without that name passes, with short runs of other letters
  assert.deepEqual(findPrivate({ ...both, files: [file('p.png', png(Buffer.from('\0abcde\0vwxyz\0Hello\0', 'latin1')))] }), []);
});

test('more encodings: hex runs, character codes with or without spaces, base64 from any of four characters and of UTF-16', () => {
  const codes = [...'tulvo'].map(c => c.charCodeAt(0)), b64 = (s: string, enc: BufferEncoding = 'utf8') => Buffer.from(s, enc).toString('base64');
  const be = (s: string) => { const b = Buffer.from(s, 'utf16le'); for (let i = 0; i < b.length; i += 2) [b[i], b[i + 1]] = [b[i + 1], b[i]]; return b; };
  refusedAll({
    'a hex run': file('a.ts', `const x = Buffer.from('${Buffer.from('tulvo').toString('hex')}', 'hex');`),
    'hex bytes apart': file('a.md', Buffer.from('our tulvo').toString('hex').match(/../g)!.join(' ')),
    'hex from the second digit': file('a.ts', `const x = 'f${Buffer.from('tulvo!').toString('hex')}';`),
    'codes without spaces': file('a.ts', `const n = [${codes.join(',')}];`),
    'codes with spaces': file('a.ts', `const n = [${codes.join(', ')}];`),
    'codes in hex': file('a.ts', `const n = [${codes.map(c => `0x${c.toString(16)}`).join(', ')}];`),
    'base64 from the second character': file('a.ts', `const n = 'x${b64('from tulvo now')}';`),
    'base64 from the third character': file('a.ts', `const n = 'xy${b64('from tulvo now')}';`),
    'base64 from the fourth character': file('a.ts', `const n = 'xyz${b64('from tulvo now')}';`),
    'base64 of UTF-16LE': file('a.ts', `const n = '${b64('tulvo', 'utf16le')}';`),
    'base64 of a UTF-16LE sentence': file('a.ts', `const n = '${b64('ask tulvo today', 'utf16le')}';`),
    'a word of the list in hex': file('a.ts', `const w = '${Buffer.from('zorvane').toString('hex')}';`),
    'hex of UTF-16BE': file('a.ts', `const n = '${be('tulvo').toString('hex')}';`),
    'base64 of UTF-16BE': file('a.ts', `const n = '${be('tulvo').toString('base64')}';`),
    'base64 of a UTF-16BE sentence': file('a.ts', `const n = '${be('ask tulvo today').toString('base64')}';`),
    'base64 of base64': file('a.ts', `const n = '${b64(b64('from tulvo now'))}';`),
    'base64 of hex': file('a.ts', `const n = '${b64(Buffer.from('tulvo').toString('hex'))}';`),
    'codes apart by spaces': file('a.md', codes.join(' ')),
    'codes one per line': file('a.ts', `const n = [\n${codes.map(c => `  ${c},`).join('\n')}\n];`),
    'codes over two lines': file('a.ts', `const n = [${codes.slice(0, 3).join(', ')},\n  ${codes.slice(3).join(', ')}];`),
    'a word of the list in codes over lines': file('a.ts', `const w = [\n${[...'zorvane'].map(c => `  ${c.charCodeAt(0)},`).join('\n')}\n];`),
  });
  // hex, codes and base64 of other words pass
  const clean = [`const x = '${Buffer.from('hello world').toString('hex')}';`, `[${[...'hello'].map(c => c.charCodeAt(0)).join(',')}]`, 'color: rgb(116, 117, 108); x: 118, 111, 112, 113', `atob('${b64('ordinary words')}')`,
    '<svg viewBox="0 0 24 24"><path d="M 10 20 30 40 50 60"/></svg>', `const rows = [\n  [116, 117, 108],\n  [255, 118, 111],\n];`, `atob('${b64(b64('ordinary words here'))}')`, '104 101 108 108 111'];
  assert.deepEqual(findPrivate({ ...both, files: clean.map((t, i) => file(`c${i}.ts`, t)) }), []);
});

test('rot13 and simple leet spellings of a name known by its digest', () => {
  const rot13 = (s: string) => s.replace(/[a-z]/g, c => String.fromCharCode(97 + (c.charCodeAt(0) - 84) % 26));
  refusedAll({
    'rot13': file('a.md', `The cards come from ${rot13('tulvo')}.`),
    'rot13 of the longer name': file('a.ts', `const s = '${rot13('quiblor')}';`),
    '1 as l and 0 as o': file('a.md', 'The cards come from tu1v0.'),
    '7 as t': file('a.md', 'The cards come from 7ulv0.'),
    '1 as i, 0 as o': file('a.md', 'ask qu1bl0r'),
    'leet in capitals in a string': file('a.ts', "const s = 'TU1V0';"),
  });
});

test('an archive or an office file is refused unless the allow-list names it with the SHA-256 of its bytes', () => {
  const zip = Buffer.from('PK\x03\x04\x14\x00\x00\x00', 'latin1');
  refusedAll({
    'a zip': file('data.zip', zip), 'a zip under a text name': file('notes.txt', zip), 'gzip': file('notes.dat', Buffer.from([0x1f, 0x8b, 8, 0])),
    'an xlsx': file('book.xlsx', zip), 'a docx': file('a.docx', zip), 'a pptx': file('a.pptx', zip), 'an odt': file('a.odt', zip), 'an ods': file('a.ods', zip),
    'a tar by name': file('a.tar', Buffer.from('text')), '7z': file('a.bin', Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 4])), 'rar': file('a.rar', Buffer.from('Rar!\x1a\x07\x00', 'latin1')),
  });
  assert.deepEqual(ARCHIVES_ALLOWED, []);
  const out = findPrivate({ ...GUARD, files: [file('data.zip', zip)] });
  assert.ok(out.some(h => h.startsWith('data.zip: an archive or an office file')), out.join(' | '));
  assert.deepEqual(findPrivate({ ...GUARD, archivesAllowed: [{ path: 'data.zip', sha256: sha(zip) }], files: [file('data.zip', zip)] }), []);
  assert.ok(findPrivate({ ...GUARD, archivesAllowed: [{ path: 'data.zip', sha256: sha('other') }], files: [file('data.zip', zip)] }).length > 0, 'other bytes');
  assert.ok(findPrivate({ ...GUARD, archivesAllowed: [{ path: 'other.zip', sha256: sha(zip) }], files: [file('data.zip', zip)] }).length > 0, 'another path');
});

test('a path as the guard prints it: the part that holds a private word as « *** »', () => {
  assert.equal(maskPath('docs/quiblor-cards.md', GUARD), 'docs/***-cards.md');
  assert.equal(maskPath('src/zorvane/x.ts', GUARD), 'src/***/x.ts');
  assert.equal(maskPath('src/worker/private-words.ts', GUARD), 'src/worker/private-words.ts');
});

const LIST = 'scripts/public/redact.json';
test('the private list: the owner reads « du propriétaire » in French, « Owner » in English', { skip: !existsSync(LIST) && 'no private redaction list (public copy)' }, () => {
  const list = JSON.parse(readFileSync(LIST, 'utf8')) as { replace: { pattern: string; as: string }[] };
  const owner = list.replace.filter(r => r.as === 'owner' && /^\p{L}+$/u.test(r.pattern));
  assert.equal(owner.length, 1, 'one rule for the owner alone');
  const w = owner[0].pattern.toLowerCase(), W = w.slice(0, 1).toUpperCase() + w.slice(1), redact = redactor(list.replace);
  // (a boolean per case, so a failure prints neither the name nor the text)
  const natural: [string, string][] = [
    [`(sauf la « Soie Armani » de ${W})`, '(sauf la « Soie Armani » du propriétaire)'],
    [`jusqu’à la décision de ${W}, au plus 30`, 'jusqu’à la décision du propriétaire, au plus 30'],
    [`Le back-office garde les noms de ${W}.`, 'Le back-office garde les noms du propriétaire.'],
    [`à décider quand ${W} aura dit ce qu’est ce tissu`, 'à décider quand le propriétaire aura dit ce qu’est ce tissu'],
    [`Bonjour, je suis ${W}. Dites-moi ?`, 'Bonjour, je suis le propriétaire. Dites-moi ?'],
    [`${W}'s order of 10 Dec 2026`, "Owner's order of 10 Dec 2026"],
    [`Q5 to ${W}: what fabric it is`, 'Q5 to Owner: what fabric it is'],
  ];
  natural.forEach(([text, want], i) => assert.ok(redact(text) === want, `case ${i + 1}`));
});

test('round 4, second review: asides between commas, compounds before the placeholder, more verbs, « that is », a bare label', () => {
  const guard = { patterns: compositionOf(['zeltmat', 'zelt$1mat']) }, M = 'zeltmat';
  const refused = [
    `The ${M}, which is cotton, drapes well.`, `The ${M}, that is mostly cotton, is soft.`, `The ${M}, made of cotton, drapes well.`, `Le ${M}, fait de coton, drape bien.`,
    `Das ${M}, das aus Baumwolle besteht, ist weich.`, `Le ${M}, riche en coton, reste doux.`, `The ${M}, which contains cotton, is soft.`, `Das ${M}, aus Baumwolle, ist weich.`,
    `El ${M}, de algodón, es suave.`, `Das ${M}, das Baumwolle enthält, ist weich.`, `El ${M}, que contiene algodón, es suave.`, `Le ${M}, en coton, est doux.`,
    `The ${M}, cotton and elastane, is soft.`, `Le ${M}, coton et élasthanne, reste doux.`, `Il ${M}, di cotone, è morbido.`,
    `Baumwoll-${M}`, `Baumwoll${M}`, `Seiden${M}`, `cotton${M}`, `${M}baumwolle`,
    `El ${M} lleva algodón.`, `El ${M} incluye algodón.`, `Il ${M} ha il 5% di elastan.`, `Il ${M} porta cotone.`, `${M} فيه قطن`,
    `${M} i.e. cotton`, `${M} (also: cotton)`, `${M} aka cotton`, `${M}, c.-à-d. coton`, `${M}, c'est-à-dire du coton`, `${M}, d. h. Baumwolle`, `${M}, cioè cotone`,
    `${M}\n\n- 65 % polyester\n- 35 % coton`, `**${M}**\n\n- coton\n- élasthanne`,
  ];
  for (const t of refused) assert.ok(findPrivate({ ...guard, files: [file('a.md', t)] }).length > 0, t);
  const passes = [
    `Nous vendons du ${M}, de la viscose et du satin.`, `Nous vendons du ${M}, de la viscose, du satin et du lin.`, `Nous vendons du ${M}, du coton, du satin.`,
    `Zeltmat, viscose and satin are in stock.`, `${M}, viscose et satin sont en stock.`, `We sell ${M} and also cotton.`, `See the ${M} page. Cotton is next.`,
  ];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.md`, t)) }), []);
});

test('round 4, second review: URL escapes twice, hex dumps and base64 over lines, .concat(), literals in a template, tags inside a word, quoted-printable', () => {
  const hex = Buffer.from('our tulvo here').toString('hex'), pairs = hex.match(/../g)!;
  refusedAll({
    'a double URL escape': file('a.ts', `const q = '?q=${encodeURIComponent(encodeURIComponent('tulvo'))}';`),
    'byte pairs over two lines': file('a.md', `${pairs.slice(0, 6).join(' ')}\n${pairs.slice(6).join(' ')}`),
    'an xxd dump': file('a.md', `00000000: ${hex.slice(0, 16).match(/.{4}/g)!.join(' ')}  our tu\n00000008: ${hex.slice(16).match(/.{1,4}/g)!.join(' ')}  lvo here`),
    'a hexdump -C dump': file('a.md', `00000000  ${pairs.slice(0, 7).join(' ')}  |our tul|\n00000007  ${pairs.slice(7).join(' ')}  |vo here|`),
    'base64 wrapped': file('a.eml', Buffer.from('a long text where tulvo sits in the middle of a wrapped base64 body').toString('base64').match(/.{1,24}/g)!.join('\n')),
    '.concat()': file('a.ts', `const n = 'tu'.concat('lvo');`),
    'literals in a template': file('a.ts', 'const n = `${\'tu\'}${"lvo"}`;'),
    'a tag inside the word': file('a.html', '<p><b>Tu</b>lvo</p>'),
    'quoted-printable': file('a.eml', `=${[...'tulvo'].map(c => c.charCodeAt(0).toString(16).toUpperCase()).join('=')}`),
  });
  assert.deepEqual(findPrivate({ ...both, files: [file('d.md', '00000000: 4865 6c6c 6f20 776f  Hello wo\n00000008: 726c 6421 0a00 0000  rld!....')] }), []);
});

test('round 4, second review: the digest as decimal bytes, 16 hex digits of it, its bytes reversed', () => {
  const hex = GUARD.digests[0].sha256, bytes = [...Buffer.from(hex, 'hex')];
  refusedAll({
    'decimal bytes': file('a.ts', `new Uint8Array([${bytes.join(',')}])`),
    'decimal bytes over lines': file('a.ts', `const d = [${bytes.slice(0, 16).join(', ')},\n  ${bytes.slice(16).join(', ')}];`),
    'a prefix of 16 hex digits': file('a.ts', `if (h.startsWith('${hex.slice(0, 16)}')) {}`),
    'its bytes reversed': file('a.md', Buffer.from(hex, 'hex').reverse().toString('hex')),
  });
  assert.deepEqual(findPrivate({ ...both, files: [file('c.ts', `[${[...Buffer.from(sha('other'), 'hex')].join(',')}] ${sha('one').slice(0, 16)}`)] }), []);
});

// round 5 (27 Dec 2026): a name split in two pieces, the verbs of marketing, the placeholder glued after letters, a fibre's
// code alone, a slash with no space, CSS escapes of six digits, the archive's line endings
const SEPARATORS = [' ', '-', '- ', ' -', '_', '.', '/', "'", '’', '\u00a0', '\u202f'];
const splits = (w: string) => SEPARATORS.flatMap(s => [...w].slice(1).map((_c, k) => [w.slice(0, k + 1), s, w.slice(k + 1)] as const));

test('round 5: a name known by its digest split into two pieces by one or two separators, at any split point and in any case', () => {
  for (const [a, s, b] of [...splits('quiblor'), ...splits('tulvo')]) {
    const ways = [`${a}${s}${b}`, `${a.toUpperCase()}${s}${b.toUpperCase()}`, `${a[0].toUpperCase()}${a.slice(1)}${s}${b[0].toUpperCase()}${b.slice(1)}`, `Order from ${a}${s}${b} today.`, `const n = '${a}${s}${b}';`];
    for (const w of ways) {
      const out = findPrivate({ ...both, files: [file('a.md', w)] });
      assert.ok(out.some(h => h.endsWith('a name known by its digest: ***')), JSON.stringify(w));
      for (const h of out) assert.ok(!/qui|blor|tul|lvo/i.test(h), h);
    }
  }
  // in three pieces too; pieces apart by a comma, a parenthesis or more than two signs, or glued to other words, pass
  assert.ok(hits('qu ib lor').some(h => h.includes('digest')));
  assert.deepEqual(findPrivate({ ...both, files: [file('a.ts', "quib, lor; log.quib(lor); quib -- lor; f('qui', 'blor'); tul, vo")] }), []);
});

test('round 5: the verbs of marketing state a composition, in the six languages', () => {
  const guard = { patterns: compositionOf(['zeltmat', 'zelt$1mat']) }, M = 'zeltmat';
  const refused = [
    `Our ${M} features soft cotton.`, `${M} features cotton.`, `${M} featuring cotton`, `The ${M} boasts soft cotton.`, `${M} combines cotton and elastane`, `${M} incorporates cotton`,
    `Our ${M} offers soft cotton.`, `Le ${M} allie coton et lin.`, `Le ${M} associe le coton à l'élasthanne.`, `Le ${M} présente du coton.`, `Le ${M} mêle coton et lin.`,
    `El ${M} combina algodón y lino.`, `El ${M} presenta algodón.`, `El ${M} ofrece algodón.`, `Il ${M} vanta il cotone.`, `Il ${M} unisce cotone e lino.`,
    `Das ${M} bietet Baumwolle.`, `Das ${M} kombiniert Baumwolle und Leinen.`, `Das ${M} vereint Baumwolle und Leinen.`, `${M} يتميز بالقطن`, `${M} يجمع القطن`,
    `cotton combined into ${M}`,
  ];
  for (const t of refused) assert.ok(findPrivate({ ...guard, files: [file('a.md', t)] }).length > 0, t);
  const passes = [`${M} offers more drape than cotton`, `${M} features a soft hand`, `Le ${M} allie douceur et tenue.`, `Our ${M} features: see the page. Cotton is next.`];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.md`, t)) }), []);
});

test('round 5: the placeholder glued after letters, a fibre code alone after it, a fibre after a slash with no space', () => {
  const guard = { patterns: compositionOf(['zeltmat', 'zelt$1mat', 'tamtlez']) }, M = 'zeltmat';
  const refused = [
    `poly${M}`, `Poly${M} 65/35`, `Le poly${M} est doux.`, `POLY${M.toUpperCase()}`, `x${M}`, `is${M[0].toUpperCase()}${M.slice(1)}`, `p\\x6fly${M}`,
    `${M} PES`, `${M} CO`, `${M} pes`, `${M}, PES`, `${M} (PES)`, `${M}/polyester`, `${M}/cotton`, `cotton/${M}`, `${M}polyester`, `${M} polyesters`, `Our ${M} polyester range`,
  ];
  for (const t of refused) assert.ok(findPrivate({ ...guard, files: [file('a.md', t)] }).length > 0, t);
  // a name of code that goes on after it (glued only when read backwards), its plural, « 's », an Arabic article written onto
  // it, codes that are words in lower case, another choice with spaces, a pattern's flag
  const passes = [
    `const ${M}Words = 1;`, `${M}Cards`, `Les ${M}s sont doux`, `${M[0].toUpperCase()}${M.slice(1)}'s drape`, `ال${M}`, `${M}, se lave à 30°`, `${M} el tejido`, `${M} ha un bel drappeggio`,
    `${M[0].toUpperCase()}${M.slice(1)} shipped to PL/SE`, `${M} / fibranne viscose`, `/${M}/i`, `${M}/lin`,
  ];
  assert.deepEqual(findPrivate({ ...guard, files: passes.map((t, i) => file(`p${i}.ts`, t)) }), []);
});

test('round 5: CSS escapes of six hex digits are decoded; the archive keeps the committed line endings', () => {
  assert.equal(decode('\\00004e\\000061 \\00006d'), 'Nam');
  const css = (w: string, pad: number, sep = '') => [...w].map(c => '\\' + c.charCodeAt(0).toString(16).padStart(pad, '0')).join(sep);
  refusedAll({
    'six digits': file('a.css', `.x::after { content: "${css('tulvo', 6)}"; }`),
    'six digits and a space': file('a.css', `.x::after { content: "${css('tulvo', 6, ' ')}"; }`),
    'two digits and a space': file('a.css', `.x::after { content: "${css('tulvo', 2, ' ')}"; }`),
  });
  assert.deepEqual(findPrivate({ ...both, files: [file('a.css', `.x::after { content: "${css('hello', 6)}"; } .y { content: "\\2014"; }`)] }), []);
  assert.match(readFileSync('scripts/sync-public.mjs', 'utf8'), /'-c', 'core\.autocrlf=false', 'archive'/);
});

test('round 5, the private list: no letter is left glued to the placeholder, and a split name reads « the supplier »', { skip: !existsSync(LIST) && 'no private redaction list (public copy)' }, async () => {
  type Rule = { pattern: string; as: string; kind?: string };
  const list = JSON.parse(readFileSync(LIST, 'utf8')) as { replace: Rule[]; digests: { length: number; sha256: string; reversed: string }[] };
  const words = await import('../src/worker/private-words.ts'), { isPrivateWord } = await import('../src/worker/private-material.ts');
  const guard = guardOf(list, { PRIVATE_WORDS: words.PRIVATE_WORDS, PAIRED: words.PAIRED, isPrivateWord }), redact = redactor(list.replace);
  // the material's name and the supplier's, read from the list (never written here; a failure prints neither)
  const word = list.replace.find(r => r.as === 'priv$1mat')!.pattern.replace(/\([^)]*\)/g, '').replace(/\p{L}\?/gu, ''), Word = word[0].toUpperCase() + word.slice(1);
  const alone = list.replace.filter(r => r.kind === 'supplier').find(r => /^(?:\\x[0-9a-f]{2}|\p{L})+$/iu.test(r.pattern))!;
  const name = alone.pattern.replace(/\\x([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
  const refusedCopy = (t: string) => findPrivate({ ...guard, files: [file('a.md', redact(t))] }).length > 0;
  const glued = (t: string) => /\p{L}privmat/iu.test(redact(t));
  const half = word.length - 5;
  const plants = [
    `${word} polyester`, `Tissu ${Word} Polyester 65/35, 150 cm.`, `Le ${word} polyester est doux.`, `${word}/polyester`, `${word}polyester`, `${word} polyesters`,
    `Our ${word} polyester range`, `${word.slice(0, half)}-${word.slice(half)} polyester`, `${word.slice(0, half)} ${word.slice(half)} polyester`, `${word.toUpperCase()} POLYESTER`,
  ];
  plants.forEach((t, i) => assert.ok(!glued(t) && refusedCopy(t), `plant ${i + 1}`));
  // a fibre pair alone still reads as the placeholder, with no fibre left: written
  assert.ok(!refusedCopy('Das Gewebe besteht aus Privmat.'), 'the pair alone');
  // the supplier's name split in two pieces: joined, then replaced as the name is; the raw text is refused by the guard
  let k = 0;
  for (const [a, s, b] of splits(name)) for (const t of [`Order from ${a}${s}${b} today`, `Order from ${a.toUpperCase()}${s}${b.toUpperCase()} today`, `Order from ${a}${s}${b[0].toUpperCase()}${b.slice(1)} today`]) {
    k++;
    const out = redact(t);
    assert.ok(out === 'Order from the supplier today' || out === 'Order from THE SUPPLIER today', `split ${k} reads naturally`);
    assert.ok(findPrivate({ ...guard, files: [file('a.md', t)] }).length > 0, `split ${k} refused`);
  }
  assert.ok(redact(`les cartes de ${name.slice(0, 2)}-${name.slice(2)}`) === 'les cartes du fournisseur', 'split in French');
});
