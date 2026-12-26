// The shipped scripts lose their comments and nothing else (second check, 11 Dec 2026). Node's own TypeScript transform
// was tried first to drop them: it prints `a &&= b` as `a += b` (Node 24.4.1), and the basket then let an order start
// with a sold-out colour in it (`priced.ok &&= …` became `priced.ok += …`). Every unit test still passed; only the browser
// journey R4 saw it. These pin the remover (scripts/ship-js.ts) and the check the build makes with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { withoutComments, shipJs, sameCode } from '../scripts/ship-js.ts';

const run = (body: string) => new Function(body)();

test('S1: line and block comments go; the code around them stays', () => {
  const out = withoutComments('const a = 1; // the first note\n/* the second\n   note */\nconst b = a /* inline */ + 2;\n');
  assert.doesNotMatch(out, /note|inline/);
  assert.match(out, /const a = 1;\nconst b = a \+ 2;/);
  assert.equal(run(withoutComments('let a = 1; // one\nlet b = a/**/+1; /* two */ return b;')), 2);
});

test('S2: strings, templates and regular expressions that look like comments are untouched', () => {
  const src = [
    "const u = 'http://x.test/*y*/', w = \"a // b\";",
    'const t = `a // b ${ \'/* c */\' + `d // ${u /* gone */}` } g`;',
    'const r = /\\/\\/|\\/\\*/g, s = /[/*]+/, q = 8 / 2 / 1;',
    'let i = 4; const h = i++ / 2 / 1;',
    'const sp = /a  b/;',
  ].join('\n');
  const out = withoutComments(src);
  for (const keep of ["'http://x.test/*y*/'", '"a // b"', '`a // b ${', "'/* c */'", '`d // ${', '} g`', '/\\/\\/|\\/\\*/g', '/[/*]+/', '8 / 2 / 1', 'i++ / 2 / 1', '/a  b/']) assert.ok(out.includes(keep), keep);
  assert.doesNotMatch(out, /gone/);
  assert.ok(sameCode(src, out));
  const f = (code: string) => run(`${code}\nreturn [u, w, t, r.source, s.source, q, h, sp.source];`);
  assert.deepEqual(f(out), f(src));
});

test('S3: a comment that held a line break still ends the line (automatic semicolons read it so)', () => {
  assert.equal(run(withoutComments('return /* a\n */ 1')), undefined);
  assert.equal(run(withoutComments('return /* a */ 1')), 1);
  assert.equal(run(withoutComments('return // a\n 1')), undefined);
});

test('S4: logical assignments are shipped as written (the transform printed &&= as +=)', () => {
  const ts = 'const o: { ok: boolean | number; n?: number; m?: number } = { ok: true };\no.ok &&= false; o.n ||= 1; o.m ??= 2;\nexport default o;\n';
  const js = shipJs(ts, 'x.ts');
  for (const op of ['&&=', '||=', '??=']) assert.ok(js.includes(op), op);
  assert.doesNotMatch(js, /\+=/);
  assert.deepEqual(run(js.replace('export default o;', 'return o;')), { ok: false, n: 1, m: 2 });
});

test('S5: the build stops when the shipped code would read differently from its source', () => {
  assert.equal(sameCode('a = "x//y";', 'a = "x";'), false);
  assert.equal(sameCode('a = 1; // n', 'a = 1;'), true);
  assert.throws(() => shipJs('const a: string = "x//y";\n', 'src/x.ts', s => s.replace('//y', '')), /src\/x\.ts/);
});

test('S6: every script the shop ships keeps its code: same reading, no comment, every logical assignment', () => {
  const files = [...['src/core', 'src/client', 'src/i18n', 'src/config', 'src/views'].flatMap(d => readdirSync(d).filter(f => f.endsWith('.ts')).map(f => join(d, f))), 'src/data/guides.ts', 'src/root.js'];
  assert.ok(files.length > 100, String(files.length));
  // the operators on code lines of the source (comment lines and a line's « // » tail left out)
  const ops = (s: string) => s.split('\n').filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).map(l => l.replace(/\s\/\/\s.*$/, '')).join('\n').match(/&&=|\|\|=|\?\?=/g)?.length || 0;
  let total = 0;
  for (const f of files) {
    const src = readFileSync(f, 'utf8'), js = shipJs(src, f);
    assert.equal((js.match(/&&=|\|\|=|\?\?=/g) || []).length, ops(src), f);
    assert.equal(withoutComments(js), js, `${f}: nothing left to take out`);
    total += ops(src);
  }
  assert.ok(total >= 25, `${total} logical assignments checked`);
});

test('S7: a real build (deploy, journeys) checks every script; only test builds leave the check to S6', () => {
  const build = readFileSync('scripts/build.ts', 'utf8');
  assert.equal(build.match(/shipJs\([^;]*, undefined, !process\.env\.NODE_TEST_CONTEXT\)/g)?.length, 2);
  assert.doesNotMatch(build, /stripTypeScriptTypes/);
});
