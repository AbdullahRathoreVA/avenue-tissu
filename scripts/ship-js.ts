// The scripts the shop ships: the source's types and comments taken out, the code itself untouched (second check,
// 11 Dec 2026: notes on owners, rounds and private words stay in the repository).
// Node's TypeScript transform can drop comments by itself, but it rewrites code on the way (Node 24.4.1 prints `a &&= b`
// as `a += b`, which let the basket start an order with a sold-out colour in it). So the types are stripped in place,
// the comments are removed here, and the result is read by that transform next to the source: both readings must be
// the same, or the build stops and names the file.
import { stripTypeScriptTypes } from 'node:module';

/** Words after which a slash starts a regular expression, not a division. */
const BEFORE_EXPRESSION = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'extends']);
const SPACE = /[ \t\r\f\v\u00a0\ufeff]/, BREAK = /[\n\u2028\u2029]/, WORD = /[A-Za-z0-9_$#\\\u0080-\uffff]/;

/** The code without its comments. Strings, templates and regular expressions are copied as they are; between tokens,
 * a run of spaces and comments becomes one space, or one line break when it held one (automatic semicolons read a
 * comment over several lines as a line break), so blank lines and trailing spaces go too. */
export function withoutComments(src: string, onComment?: (text: string) => void, onLiteral?: (text: string, kind: 'string' | 'template' | 'regex') => void): string {
  const n = src.length;
  let out = '', i = 0, regexOk = true;

  const gap = () => {
    let br = false, indent = '';
    while (i < n) {
      const c = src[i], d = src[i + 1];
      if (BREAK.test(c)) { br = true; indent = ''; i++; }
      else if (SPACE.test(c)) { if (c === ' ' || c === '\t') indent += c; i++; }
      else if (c === '/' && d === '/') { const from = i; while (i < n && !BREAK.test(src[i])) i++; onComment?.(src.slice(from, i)); indent = ''; }
      else if (c === '/' && d === '*') {
        const end = src.indexOf('*/', i + 2), stop = end < 0 ? n : end + 2;
        onComment?.(src.slice(i, stop));
        if (/[\n\r\u2028\u2029]/.test(src.slice(i, stop))) br = true;
        indent = ''; i = stop;
      } else break;
    }
    if (out && i < n) out += br ? `\n${indent}` : ' ';
  };
  const quoted = (q: string) => {
    let j = i + 1;
    while (j < n && src[j] !== q) j += src[j] === '\\' ? 2 : 1;
    onLiteral?.(src.slice(i + 1, j), 'string');
    out += src.slice(i, j + 1); i = j + 1;
  };
  const regex = () => {
    let j = i + 1, inClass = false;
    for (; j < n; j++) {
      const c = src[j];
      if (BREAK.test(c)) return false;
      if (c === '\\') { j++; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) break;
    }
    if (j >= n) return false;
    onLiteral?.(src.slice(i + 1, j), 'regex');
    j++;
    while (j < n && /[a-z]/i.test(src[j])) j++;
    out += src.slice(i, j); i = j;
    return true;
  };
  const template = () => {
    out += '`'; i++;
    let from = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { out += src.slice(i, i + 2); i += 2; }
      else if (c === '`') { onLiteral?.(src.slice(from, i), 'template'); out += c; i++; return; }
      else if (c === '$' && src[i + 1] === '{') { onLiteral?.(src.slice(from, i), 'template'); out += '${'; i += 2; regexOk = true; code(true); out += '}'; i++; from = i; }
      else { out += c; i++; }
    }
  };
  // code up to the end, or (inside a template's ${…}) up to the brace that closes it
  const code = (inside: boolean) => {
    let depth = 0;
    while (i < n) {
      const c = src[i], d = src[i + 1];
      if (SPACE.test(c) || BREAK.test(c) || (c === '/' && (d === '/' || d === '*'))) gap();
      else if (c === '"' || c === "'") { quoted(c); regexOk = false; }
      else if (c === '`') { template(); regexOk = false; }
      else if (c === '/') {
        if (!(regexOk && regex())) { out += c; i++; regexOk = true; }
        else regexOk = false;
      } else if (c === '{') { depth++; out += c; i++; regexOk = true; }
      else if (c === '}') { if (inside && depth === 0) return; depth--; out += c; i++; regexOk = true; }
      else if (c === ')' || c === ']') { out += c; i++; regexOk = false; }
      // ++ and -- keep what came before: after a value they end it (a slash then divides), before one they start it
      else if ((c === '+' || c === '-') && d === c) { out += c + d; i += 2; }
      else if (WORD.test(c)) {
        let j = i + 1;
        while (j < n && WORD.test(src[j])) j++;
        const word = src.slice(i, j);
        out += word; i = j; regexOk = BEFORE_EXPRESSION.has(word);
      } else { out += c; i++; regexOk = true; }
    }
  };
  code(false);
  return out ? `${out}\n` : '';
}

/** Every string, template text and regular expression source of a piece of code, as written (escapes kept), found by the
 * scanner that ships it (tests/public-files.test.ts P7 reads the shipped scripts with it). */
export function literalsOf(js: string): { text: string; kind: 'string' | 'template' | 'regex' }[] {
  const out: { text: string; kind: 'string' | 'template' | 'regex' }[] = [];
  withoutComments(js, undefined, (text, kind) => { if (text) out.push({ text, kind }); });
  return out;
}
/** Every line of text in a source file's comments, their markers taken off, found by the same scanner that removes them:
 * a line of a template or a string that only looks like a comment (`*{` in a style sheet, `// ` in a web address) is code,
 * and a file checked out with CRLF line ends reads the same as with LF (release check of 11 Dec 2026, tests/public-files P4). */
export function commentLines(source: string): string[] {
  const out: string[] = [];
  withoutComments(stripTypeScriptTypes(source, { mode: 'strip' }), c => {
    for (const line of c.split(/\r\n|[\n\r]/)) {
      const t = line.replace(/^\s*(?:\/\/+|\/\*+|\*+(?!\/))?/, '').replace(/\*+\/\s*$/, '').trim();
      if (t) out.push(t);
    }
  });
  return out;
}

const reading = (js: string) => stripTypeScriptTypes(js, { mode: 'transform', sourceMap: false });

/** True when two pieces of code read the same to Node's TypeScript parser (which drops every comment and space). */
export const sameCode = (a: string, b: string) => reading(a) === reading(b);

/** A source file as the shop ships it: types stripped in place, comments removed, checked against the source. The check
 * (two readings, about 7 s for the whole shop) can be left to the caller: under `node --test` it runs once for every file
 * in tests/ship-js.test.ts S6 instead of once in each of the suite's thirty-odd builds. */
export function shipJs(source: string, file: string, remove: (js: string) => string = withoutComments, check = true): string {
  const stripped = stripTypeScriptTypes(source, { mode: 'strip' }), js = remove(stripped);
  if (check && !sameCode(stripped, js)) throw new Error(`${file}: taking the comments out changed the code; ship-js.ts must be fixed before this file ships`);
  return js;
}
