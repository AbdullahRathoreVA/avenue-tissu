// What scripts/sync-public.mjs checks in a public copy before it is written out or pushed (23 Dec 2026; round 3 of 26 Dec
// 2026; round 4 of 27 Dec 2026; round 5 of 27 Dec 2026). It reads every text file, every path and the commit message in these forms, and in no other:
// - each line as written; decoded (\x, \u and octal escapes, CSS escapes of six hex digits (« \00004e »), numeric HTML entities, the named ones of accented letters and
//   of marks that show nothing, « &shy; » and « <wbr> », the tags of emphasis and links inside a word (« <b>Na</b>me »), URL
//   escapes (twice: « %2573 »), quoted-printable (« =4E=61 »), String.fromCharCode lists, strings joined with +, .concat()
//   or written side by side, in quotes of one kind or two, string literals alone in a template (« `${'na'}${'me'}` »)); as a pattern (groups opened, classes and optional parts taken out;
//   once more with each class read as its first letter); backwards; each of them folded too (no accents, zero-width
//   characters or look-alike letters, lower case);
// - what the encoded runs of a line decode to: base64 of 7 characters or more (with or without padding, standard or
//   URL-safe), read from each of its first four characters, as UTF-8 and as UTF-16 in either order; hex digits, 10 or more
//   in a row or 5 byte pairs or more apart (« 4e 61 6d … »), from either digit, as UTF-8 and as UTF-16; lists of four
//   character codes or more, decimal or 0x, apart by commas, semicolons or spaces (« 78,97,109,101 », « 78 97 109 101 »);
//   and what the encoded runs of such a text give in turn where it reads as text (base64 of base64: one level more). Rules
//   and patterns read such a text only where it reads as text (random bytes spell short words in time); the names known by
//   their digest read it in every case;
// - lines joined, up to four in a row, where a string goes on to the next one (« 'ab' + ⏎ 'cde' », « "ab" ⏎ "cde" », in
//   quotes of one kind or two, a comment after the first allowed; a backslash at the end) or a word is broken by a hyphen,
//   soft or not, at the end of a line (« na- ⏎ me », the next line's comment mark left out);
// - a list of four character codes or more that goes over several lines, in the whole file; a hex dump over two lines or
//   more (byte pairs, xxd, hexdump -C: an offset first allowed, its text column left out) and base64 wrapped over two lines
//   or more (lines of base64 alone, 20 characters or more), each read joined as its run;
// - for the private material's placeholder said to be made of a fibre: a sentence over up to five lines (lines of one kind,
//   comments or not, up to . ; ! ?, a blank line, a new item or a line that holds the placeholder again), and each item of a list read after the heading, the label
//   or the bare line of four words or fewer above it that holds the placeholder (« … : » ⏎ « - coton », « **…** » ⏎⏎
//   « - 65 % polyester », up to 8 items);
// - for a name known by its digest, also each word of a line in rot13 and in simple leet (1 as i or l, 0 o, 3 e, 4 a, 5 s,
//   7 t, @ a, $ s);
// - for that digest itself, each line and the whole file with quotes, plus signs, commas, brackets, backslashes and all
//   white space (line breaks too) taken out, and once more without the comments that follow a string on its line: its hex
//   in either case, with any separators, forwards, backwards or with its bytes in reverse order, 16 digits of it in a row
//   being enough (a prefix of 16 digits would let a short name be found by trying), its bytes as decimal numbers (8 in a
//   row or more: « new Uint8Array([171, 205, …]) »), and the base64 of its bytes.
// A file holding a NUL byte is read as binary only when its extension says it is one (BINARY below: pictures, fonts, media),
// as its runs of printable ASCII (one byte or two per character, in either order) and of UTF-8 beyond ASCII, as written and
// folded: from 6 characters for every check, and from the length of the shortest name known by its digest for those names
// (in windows of each name's length; with what the run's encoded parts give, its rot13 and its leet). A NUL byte in any
// other file is refused, since such a file goes out neither redacted nor read as text; so is an archive or an office file
// (ARCHIVE below, or a zip, gzip, 7z, rar, xz, zstd, bzip2, cab or tar signature, whatever its name), whose contents are
// compressed and so not read, unless ARCHIVES_ALLOWED names its path and the SHA-256 of its bytes (it names none).
// In those readings it looks for: the words and patterns given by the private repository at run time (its redaction rules,
// its own patterns, the shop's test of a typed word); the placeholder the redaction writes for the private material said to
// be made of a fibre, in the shop's six languages (compositionOf below: « … est en coton », « … : coton », « … 65/35 »,
// « a cotton-rich … », « les …s sont en coton », « …, a soft cotton fabric », « … 110 cm coton », « … : 65 % PES, 35 % CO »,
// an aside between commas (« The …, made of cotton, drapes », « Das …, das Baumwolle enthält, ist weich »), « that is » in
// its forms (« … i.e. cotton », « …, c.-à-d. coton », « … aka cotton »), a fibre or a German stem of one glued to it
// (« Baumwoll-… », « Baumwoll… »), inside a name of code, between tags, in the cells of a table row); a name given only as
// a SHA-256 digest, by hashing
// every run of letters of its length (letters spelled one at a time too, and two or three whole pieces apart by one or two
// spaces, hyphens, underscores, dots, slashes or apostrophes, read joined where they make its length: « na me », « na- me »);
// the placeholder glued after letters (« poly… »; a name of code too, « is… »: read forwards only, since a name of code
// may go on after it); a fibre's code alone
// right after the placeholder (« … PES », « …, CO »); a fibre after a slash with no space (« …/polyester »); that digest itself; and the patterns the mirror
// adds, such as an AI credit (AI_CREDIT below).
// It does not read: another hash of a name, the digest as its 32 raw bytes inside a binary file (a binary file is read as its
// printable runs only), encryption, text compressed inside a file that is not an archive (a PDF stream,
// a PNG's zTXt chunk), steganography, base64 or hex of 4 bytes or fewer, a list of 3 character codes or fewer, an encoding
// inside two others, encodings no tool of this repository writes (base32, binary digits, octal code lists, punycode), the
// escapes of a binary file's own format (a PDF's octal strings: a binary file is read as its printable runs only), a string
// split over more than four lines, a name split into pieces glued to other letters (« xna me »), or a name split by code logic (two strings joined around a variable, a name built in a
// loop, from the items of an array or by index). Of a composition it does not read: a fibre
// said in the next sentence (« … . It is cotton. ») or six words or more away, a fibre next to the placeholder in a list
// of three items or more or in quotes of its own (« 'Peach', '…', 'coton' », « | Peach | … | coton | »: lists pass), and
// what a fibre is by its kind in words other than synthetic, microfibre and cellulose (natural, artificial, man-made).
// A hit names the file and line and prints « *** » for what it found, whatever it is; a path that hits shows with the
// hitting part masked.
import { createHash } from 'node:crypto';

const ZERO_WIDTH = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/gu;
// letters drawn like Latin ones (fullwidth and other compatibility forms are folded by NFKD)
const LOOKALIKE = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', ј: 'j', ѕ: 's', ӏ: 'l', ԁ: 'd', ԛ: 'q', ԝ: 'w', α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ı: 'i', ł: 'l', ø: 'o', đ: 'd', ð: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };
const LOOKS = new RegExp(`[${Object.keys(LOOKALIKE).join('')}]`, 'gu');
/** Lower case, without accents, zero-width characters or look-alike letters. */
export const fold = s => /^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : s.normalize('NFKD').replace(/\p{M}/gu, '').replace(ZERO_WIDTH, '').toLowerCase().replace(LOOKS, c => LOOKALIKE[c]);

const char = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
const reverse = s => [...s].reverse().join('');
const LIGATURES = { szlig: 'ss', aelig: 'ae', oelig: 'oe' };
// URL escapes, undone twice (« %2573 » is « %73 », then « s »)
const URL_ESCAPES = /(?:%[0-9a-f]{2})+/gi;
const unescapeUrl = m => { try { return decodeURIComponent(m); } catch { return m.replace(/%([0-9a-f]{2})/gi, (_x, h) => String.fromCharCode(parseInt(h, 16))); } };
// the tags of emphasis and links (« <b>Na</b>me » reads « Name »)
const INLINE = 'b|strong|i|em|u|s|span|a|code|kbd|mark|small|sup|sub|abbr|cite|q|font|label';
const INLINE_TAG = new RegExp(`<\\/?(?:${INLINE})(?:\\s[^<>]*)?>`, 'gi');
/** The text a line spells once its escapes, entities, URL escapes, char-code lists and joined strings are undone. */
export function decode(s) {
  return s
    .replace(/(['"`])\s*\+\s*(['"`])/g, '')
    .replace(/(['"`])\s*\.concat\(\s*(['"`])/g, '')
    .replace(/\$\{\s*(['"])((?:\\.|(?!\1)[^\\])*)\1\s*\}/g, '$2')
    .replace(INLINE_TAG, '')
    .replace(/(?<=[\p{L}\p{N}])['"`]\s*['"`](?=[\p{L}\p{N}])/gu, '')
    .replace(/&(?:shy|zwn?j|ZeroWidthSpace|NoBreak);|<wbr\s*\/?>/gi, '')
    .replace(/String\.from(?:CharCode|CodePoint)\(([^)]*)\)/g, (m, list) => { const ns = list.split(',').map(x => Number(x.trim())); return ns.length && ns.every(Number.isInteger) ? ns.map(char).join('') : m; })
    .replace(/\\([0-9a-f]{6})\s?/gi, (m, h) => parseInt(h, 16) <= 0x10ffff ? char(parseInt(h, 16)) : m)
    .replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|\\([0-3][0-7]{2})/gi, (_m, a, b, c, o) => char(o ? parseInt(o, 8) : parseInt(a || b || c, 16)))
    .replace(/&#x([0-9a-f]{1,6});?|&#(\d{1,7});?/gi, (_m, h, d) => char(h ? parseInt(h, 16) : Number(d)))
    .replace(/&([a-z])(?:acute|grave|circ|uml|tilde|cedil|ring|slash|caron|breve|macr|ogon|dot);/gi, '$1')
    .replace(/&(szlig|aelig|oelig);/gi, (_m, n) => LIGATURES[n.toLowerCase()])
    .replace(URL_ESCAPES, unescapeUrl).replace(URL_ESCAPES, unescapeUrl)
    .replace(/(?:=[0-9A-F]{2}){3,}/g, m => Buffer.from(m.replace(/=/g, ''), 'hex').toString('utf8'))
    .replace(/\\(.)/g, '$1');
}

/** A decoded text that reads as text: 4 characters or more, at least 9 in 10 of them letters, digits, punctuation, symbols
 * or spaces, and no byte that UTF-8 refuses. Read as UTF-16, random bytes are mostly CJK letters: such a text also has to
 * be written in the shop's scripts (Latin, Arabic). */
const readable = (x, sixteen) => x.length >= 4 && !x.includes('\uFFFD') && (x.match(/[\p{L}\p{N}\p{P}\p{S}\s]/gu)?.length || 0) >= x.length * 0.9
  && (!sixteen || (x.match(/[\x20-\x7e\u00a0-\u024f\u0600-\u06ff\s]/gu)?.length || 0) >= x.length * 0.9);

/** The encoded runs of a line: base64 (7 characters or more, with or without padding), hex (10 digits or more, or 5 byte
 * pairs or more apart) and lists of four character codes or more. */
const ENCODED = [
  ['base64', /[A-Za-z0-9+/_-]{7,}={0,2}/g],
  ['hex', /(?<![0-9a-f])(?:[0-9a-f]{10,}|[0-9a-f]{2}(?:[\s:,-][0-9a-f]{2}){4,})(?![0-9a-f])/gi],
  ['char codes', /(?<![\w.])(?:0x[0-9a-f]{1,6}|\d{1,7})(?:(?:\s*[,;]\s*|\s+)(?:0x[0-9a-f]{1,6}|\d{1,7})){3,}(?![\w.])/gi],
];
// the same list of codes where it goes over several lines (read in the whole file)
const CODES_OVER_LINES = /(?<![\w.])(?:0x[0-9a-f]{1,6}|\d{1,7})(?:[\s,;]+(?:0x[0-9a-f]{1,6}|\d{1,7})){3,}(?![\w.])/gi;
const decodedRuns = new Map();
const printableCode = n => Number.isInteger(n) && n >= 32 && n <= 0x10ffff && !(n >= 127 && n < 160) && !(n >= 0xd800 && n < 0xe000);
/** What one encoded run decodes to, each text once with whether it reads as text: base64 from each of its first four
 * characters (a run cut or glued to other characters starts anywhere in a group of four) and hex from either digit, as
 * UTF-8 and as UTF-16 (little-endian from the first byte; big-endian from the second, a zero byte put after a last odd
 * byte so that a name alone keeps its last letter); a list of codes as the characters they give (where 4 of them and half
 * of them or more are printable). */
function decodedRun(kind, t) {
  const key = kind + '\0' + t;
  let out = decodedRuns.get(key);
  if (out) return out;
  const texts = new Map();
  const add = (text, sixteen = false) => { if (text.length >= 4 && !texts.has(text)) texts.set(text, readable(text, sixteen)); };
  const bytes = b => {
    add(b.toString('utf8'));
    for (const at of [0, 1]) if (b.length - at >= 8) {
      const part = b.subarray(at);
      add((at && part.length & 1 ? Buffer.concat([part, Buffer.alloc(1)]) : part.subarray(0, part.length & ~1)).toString('utf16le'), true);
    }
  };
  if (kind === 'base64') {
    const s = t.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
    for (let k = 0; k < 4 && s.length - k >= 6; k++) bytes(Buffer.from(s.slice(k), 'base64'));
  } else if (kind === 'hex') {
    const h = t.replace(/[^0-9a-f]/gi, '');
    for (const k of [0, 1]) { const part = h.slice(k, k + ((h.length - k) & ~1)); if (part.length >= 8) bytes(Buffer.from(part, 'hex')); }
  } else {
    const codes = t.trim().split(/\s*[,;]\s*|\s+/).filter(Boolean).map(x => /^0x/i.test(x) ? parseInt(x, 16) : Number(x)), shown = codes.filter(printableCode).length;
    if (shown >= 4 && shown * 2 >= codes.length) add(codes.map(n => printableCode(n) ? char(n) : ' ').join(''));
  }
  out = [...texts].map(([text, isText]) => ({ kind, text, isText }));
  decodedRuns.set(key, out);
  return out;
}
/** Every text the encoded runs of a line (as written and decoded) give, each once, and what the encoded runs of such a text
 * give in turn where it reads as text (base64 of base64, base64 of hex: one level more, no deeper). */
function encodedIn(line, d) {
  const out = [], seen = new Set();
  const read = (text, deeper) => {
    for (const [kind, re] of ENCODED) for (const m of text.matchAll(re)) for (const x of decodedRun(kind, m[0])) {
      if (seen.has(x.text)) continue;
      seen.add(x.text);
      out.push(x);
      if (deeper && x.isText) read(x.text, false);
    }
  };
  for (const text of d === line ? [line] : [line, d]) read(text, true);
  return out;
}

/** A pattern read as the words it matches (as tests/public-files.test.ts P7 reads one): groups opened plainly, classes and
 * optional parts taken out, then its syntax. Plain text keeps its words. */
export const asWords = s => s.replace(/\(\?(?:[:=!]|<[=!])/g, '(').replace(/\\[sSbBdDwW]/g, '').replace(/\[(?:\\.|[^\]\\])*\][?*]?/g, '')
  .replace(/(?:\\.|[^\\()|])\?/g, '').replace(/[()^$+*?]|\{\d+(?:,\d*)?\}/g, '');
/** The same with each class read as its first letter (« q[u1]i » as « qui »; a negated class matches no given letter). */
const asLetters = s => asWords(s.replace(/\[(\^?)((?:\\.|[^\]\\])*)\]/g, (_m, not, body) => not ? '' : body.match(/^\\?(.)/su)?.[1] ?? ''));
/** A call's parenthesis keeps the words apart when a line is read as a pattern (« show(item » is two words, not « showitem »),
 * as a mark that no name is split by (a space would read « log.na(me » as a name split in two). */
const callsApart = s => s.replace(/(?<=[\p{L}\p{N}_$])\(/gu, '\u0001');

/** A line's readings ([kind, text], each text once: as written, decoded, as a pattern, backwards and what its encoded runs
 * give where that reads as text, each as it is and folded) and the texts of its encoded runs that do not read as text. */
function readingsOf(line) {
  const d = decode(line), encoded = encodedIn(line, d);
  const all = [['as written', line], ['decoded', d], ['as a pattern', decode(asWords(callsApart(line)))], ['as a pattern, classes as letters', decode(asLetters(callsApart(line)))], ['backwards', reverse(d)], ...encoded.filter(x => x.isText).map(x => [x.kind, x.text])];
  const seen = new Set();
  return {
    all: all.flatMap(([kind, text]) => { const f = fold(text); return f === text ? [[kind, text]] : [[kind, text], [kind + ', folded', f]]; }).filter(([, text]) => !seen.has(text) && seen.add(text)),
    hidden: encoded.filter(x => !x.isText).map(x => x.text),
    decoded: d,
  };
}
/** Every way to read a line, each text once: as written, decoded, as a pattern, backwards and its encoded runs where they
 * read as text, each as it is and folded. */
export const readings = line => readingsOf(line).all;

const checked = new Map();
// what may split a name into pieces: one or two of a space (a no-break one too), a hyphen, an underscore, a dot, a slash, an
// apostrophe
const SPLIT = /^[\s_./'’‐‑-]{1,2}$/u;
const sha = s => createHash('sha256').update(s).digest('hex');
/** The letters of `text` (folded; one text or several) that make a name of `digests` ([{ length, sha256, reversed }]), or
 * null: inside a word, or spelled out one letter at a time (« q u i… », « q-u-i… », ['q', 'u', 'i', …]). */
export function digestHit(text, digests) {
  const key = digests.map(d => d.length + d.sha256 + d.reversed).join(), runs = new Set();
  let memo = checked.get(key);
  if (!memo) {
    const byLength = new Map();
    for (const { length, sha256, reversed } of digests) { if (!byLength.has(length)) byLength.set(length, new Set()); byLength.get(length).add(sha256).add(reversed); }
    checked.set(key, memo = { byLength, runs: new Map(), clean: new Set() });
  }
  for (const one of Array.isArray(text) ? text : [text]) {
    const f = fold(one);
    for (const run of f.split(/[^\p{L}]+/u)) if (run) runs.add(run);
    for (const m of f.matchAll(/(?<!\p{L})(?:\p{L}[^\p{L}\p{N}]{1,4}){2,}\p{L}(?!\p{L})/gu)) runs.add(m[0].replace(/[^\p{L}]+/gu, ''));
    // a name split into two or three whole pieces by one or two separators (« na me », « na-me », « na- me », « na_me »,
    // « na.me », « na/me », « na'me », a no-break space), read joined where the pieces make a name's length
    const pieces = [...f.matchAll(/\p{L}+/gu)];
    for (let i = 0; i + 1 < pieces.length; i++) {
      let joined = pieces[i][0];
      for (let j = i + 1; j < pieces.length && j <= i + 2; j++) {
        if (!SPLIT.test(f.slice(pieces[j - 1].index + pieces[j - 1][0].length, pieces[j].index))) break;
        joined += pieces[j][0];
        if (memo.byLength.has(joined.length)) runs.add(joined);
      }
    }
  }
  for (const run of runs) {
    let found = memo.runs.get(run);
    if (found === undefined) {
      found = null;
      for (const [length, hashes] of memo.byLength) for (let i = 0; !found && i + length <= run.length; i++) {
        const w = run.slice(i, i + length);
        if (memo.clean.has(w)) continue;
        if (hashes.has(sha(w))) found = w; else memo.clean.add(w);
      }
      memo.runs.set(run, found);
    }
    if (found) return found;
  }
  return null;
}

/** How a digest can be written that the guard reads: its hex in lower case, forwards and backwards, and the base64
 * (standard and URL-safe) of its bytes at each of the three alignments a longer base64 text can give them (the characters
 * made of its bits alone). */
const digestForms = hex => {
  const bytes = Buffer.from(hex, 'hex'), b64 = [];
  for (let k = 0; k < 3; k++) {
    const core = Buffer.concat([Buffer.alloc(k), bytes]).toString('base64').slice(Math.ceil(8 * k / 6), Math.floor(8 * (k + bytes.length) / 6));
    b64.push(core, core.replace(/\+/g, '-').replace(/\//g, '_'));
  }
  const low = hex.toLowerCase(), hexes = [low, reverse(low), Buffer.from(low, 'hex').reverse().toString('hex')], windows = new Set();
  for (const h of hexes) for (let i = 0; i + WINDOW <= h.length; i++) windows.add(h.slice(i, i + WINDOW));
  return { hex: low, hexes, windows, b64: [...new Set(b64)] };
};
// how many hex digits of a digest in a row the guard reads as the digest (64 bits: no text holds them by chance)
const WINDOW = 16;
const holds = (digits, f) => { for (let i = 0; i + WINDOW <= digits.length; i++) if (f.windows.has(digits.slice(i, i + WINDOW))) return true; return false; };
// a list of 8 numbers from 0 to 255 or more, apart by commas, semicolons or white space: bytes, written as hex
const DECIMAL_BYTES = /(?<![\w.])\d{1,3}(?:\s*[,;\s]\s*\d{1,3}){7,}(?![\w.])/g;
const bytesAsHex = t => [...t.matchAll(DECIMAL_BYTES)].map(m => m[0].split(/[^\d]+/).filter(Boolean).map(Number)).filter(ns => ns.every(n => n <= 255)).map(ns => Buffer.from(ns).toString('hex')).join(' ');
const forms = new Map();
const formsOf = digests => {
  const all = [];
  for (const d of digests) for (const hex of [d.sha256, d.reversed]) {
    if (!/^[0-9a-f]{64}$/i.test(hex || '')) continue;
    let f = forms.get(hex);
    if (!f) forms.set(hex, f = digestForms(hex));
    all.push(f);
  }
  return all;
};
/** The digest of `digests` ([{ sha256, reversed }]) that one of `texts` holds, or null: its hex in either case, forwards or
 * backwards, also with separators or 0x prefixes between the digits (the hex digits of a text read alone), or its bytes in
 * base64. */
export function digestWritten(texts, digests) {
  const all = formsOf(digests);
  if (!all.length) return null;
  for (const t of texts) {
    const digits = t.toLowerCase().replace(/0x/g, '').replace(/[^0-9a-f]+/g, '');
    for (const f of all) if (holds(digits, f) || f.b64.some(b => t.includes(b))) return f.hex;
  }
  return null;
}
// a comment after a string that goes on (« 'ab' + // note », « "ab", /* note */ », « "ab"  # note »), at the end of a line
const COMMENT_AFTER = /(['"`]\s*[+,]?\s*)(?:\/\/|#|\/\*)(?:[^'"`\r\n]|(?<=\p{L})'(?=\p{L}))*$/gmu;
/** The same digest written over several lines of one file: its hex digits read alone across the whole text, and its
 * base64 in the text with quotes, plus signs, commas, brackets, backslashes and all white space taken out; both once more
 * with the comments that follow a string on its line left out (their letters would stand between two parts). */
function digestOverLines(text, digests) {
  const all = formsOf(digests);
  if (!all.length) return null;
  const bare = text.replace(COMMENT_AFTER, '$1');
  for (const t of bare === text ? [text] : [text, bare]) {
    const digits = t.toLowerCase().replace(/0x/g, '').replace(/[^0-9a-f]+/g, ''), decimal = bytesAsHex(t).split(' ');
    const compact = t.replace(/["'`«»“”‘’+,()[\]{}<>\\\s]+/gu, '');
    for (const f of all) if (holds(digits, f) || decimal.some(d => holds(d, f)) || f.b64.some(b => compact.includes(b.replace(/\+/g, '')))) return f.hex;
  }
  return null;
}

/** Rot13 of a folded text. */
const rot13 = s => fold(s).replace(/[a-z]/g, c => String.fromCharCode(97 + (c.charCodeAt(0) - 84) % 26));
const LEET = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
/** The words of a text written in simple leet, read back as letters (1 as i and as l). */
function leet(s) {
  const out = [];
  for (const w of s.match(/[\p{L}0-9@$]+/gu) || []) {
    if (w.length < 3 || !/[013457@$]/.test(w)) continue;
    let all = [w.replace(/[03457@$]/g, c => LEET[c])];
    const ones = (w.match(/1/g) || []).length;
    if (ones > 4) all = [all[0].replace(/1/g, 'i'), all[0].replace(/1/g, 'l')];
    else for (let k = 0; k < ones; k++) all = all.flatMap(x => [x.replace('1', 'i'), x.replace('1', 'l')]);
    out.push(...all);
  }
  return out;
}

/** A credit to an AI (the owner's rule: his repositories never credit Claude or any AI): written, applied or generated by
 * Claude, a Claude model named with its version, a co-author line. The names crawlers give themselves (ClaudeBot,
 * Claude-User, anthropic-ai in the robots and llms rules) are not credits and pass. */
export const AI_CREDIT = [
  { why: 'an AI credit', re: /\b(?:written|applied|generated|created|made|authored)\s+(?:by|with)\s+\[?claude\b/i },
  { why: 'an AI credit (a model and its version)', re: /\bclaude[\s-]+(?:opus|fable|sonnet|haiku)[\s-]*v?\d|\bclaude-\d+(?:[.-]\d+)*-(?:opus|sonnet|haiku)\b/i },
  { why: 'an AI credit (a co-author line)', re: /\bco-authored-by(?::\s*|\s+)\[?claude\b/i },
];

/** Fibres in the shop's six languages, as a folded reading writes them (lower case, no accents; an Arabic one also with
 * its article or a letter of « with », « and », « like » before it; a plural « s » too). */
export const FIBRES = [
  'coton', 'cotton', 'algodon', 'baumwolle', 'cotone', 'قطن',
  'polyester', 'poliester', 'poliestere', 'بوليستر', 'بوليستير', 'polyamide', 'polyamid', 'poliamida', 'poliammide', 'nylon', 'nailon', 'نايلون',
  'viscose', 'viscosa', 'viskose', 'fibranne', 'fibrane', 'rayon', 'rayonne', 'modal', 'lyocell', 'tencel', 'cupro', 'acetate', 'triacetate', 'acetato', 'azetat', 'فيسكوز',
  'elasthanne', 'elasthane', 'elastane', 'elastano', 'elasthan', 'elastan', 'spandex', 'lycra', 'licra', 'ليكرا', 'polyurethane', 'poliuretano', 'polyurethan',
  'lin', 'linen', 'lino', 'leinen', 'كتان', 'soie', 'silk', 'seda', 'seide', 'seta', 'حرير',
  'laine', 'wool', 'lana', 'wolle', 'صوف', 'cachemire', 'cashmere', 'kaschmir', 'cachemira', 'mohair', 'alpaga', 'alpaca', 'angora',
  'acrylique', 'acrylic', 'acrilico', 'acryl', 'اكريليك', 'chanvre', 'hemp', 'canapa', 'canamo', 'hanf', 'jute', 'ramie', 'bambou', 'bamboo', 'bambu',
  // blends named in one word, and what a fibre is by its kind (« … est une fibre synthétique »)
  'polyviscose', 'privmat', 'privmat', 'synthetic', 'synthetique', 'synthetisch', 'synthetische', 'synthetischer', 'synthetisches', 'synthetischen', 'synthetischem',
  'sintetico', 'sintetica', 'sintetici', 'sintetiche', 'microfibre', 'microfiber', 'microfibra', 'mikrofaser', 'mikrofasern', 'cellulose', 'cellulosique', 'cellulosic',
  'celulosa', 'cellulosa', 'zellulose', 'صناعي', 'اصطناعي',
];
/** ISO 2076 codes of fibres as labels and roll cards write them, in capitals: read as a fibre only with a share (« 65 % PES »,
 * « CO 35 % ») or as a pair (« PES/CO »); and the trade's short names of blends (« T/C », « CVC », « TC 65/35 »). */
const CODE = '(?:PES|PL|PE|CO|CV|VI|CLY|CMD|CUP|CA|CTA|EA|EL|PA|PAN|PUR|PU|PP|WO|WV|WS|WP|WM|SE|LI|HA|JU|RA)';
const CODED = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:\d{1,3}(?:[.,]\d+)?\s*%\s*${CODE}|${CODE}\s*\d{1,3}(?:[.,]\d+)?\s*%|${CODE}\s*[/+&-]\s*${CODE}(?:\s*[/+&-]\s*${CODE})?|T/C|T/R|P/C|P/V|CVC|(?:TC|TR|PC|PV)(?=\s*\d{1,3}\s*[/%]))(?![\p{L}\p{N}])`, 'gu');
/** Words that join a fabric to what it is made of, said right before the fibre (« … en coton », « … aus Baumwolle »), or
 * right before the fabric when the fibre comes first (« coton avec … »), in the shop's six languages (folded). */
export const JOINERS = [
  'of', 'from', 'with', 'in', 'into', 'within', 'without',
  'de', 'des', 'du', 'en', 'avec', 'dans', 'sans',
  'del', 'con', 'sin',
  'di', 'della', 'dello', 'dei', 'degli', 'delle', 'nel', 'nella', 'senza',
  'aus', 'mit', 'von', 'vom', 'im', 'ohne',
  'من', 'مع', 'في', 'بدون',
];
const set = list => new Set(list.map(fold));
const BARE = set(FIBRES), JOIN = set(JOINERS);
/** Fibre names that are also other words (a shop's « rayon », a « modal » window, « lin », « lino »): only a composition
 * word joins them to the placeholder, never a bare space or sign. */
const WEAK = set(['rayon', 'modal', 'lin', 'lino']);
/** German stems of fibres in compound words, with the endings that say how much of the fibre there is (« Baumwollanteil »,
 * « baumwollreiches ») and those that only name it (« Polyesterfaser »). */
const STEMS = ['baumwoll', 'woll', 'seiden', 'leinen', 'viskose', 'polyester', 'elasthan', 'polyamid', 'acryl', 'hanf', 'lycra', 'nylon', 'kaschmir', 'modal'];
const AMOUNT_DE = set(['anteil', 'anteils', 'anteilen', 'gehalt', 'mischung', 'gemisch', 'basis', 'reich', 'reiche', 'reicher', 'reiches', 'reichem', 'reichen', 'haltig', 'haltige', 'haltiger', 'haltiges', 'haltigem', 'haltigen']);
const MATTER_DE = set(['faser', 'fasern', 'garn', 'stoff', 'gewebe', 'jersey', 'qualitat']);
/** The same said after a hyphen (« cotton-rich », « polyester-based »). */
const AMOUNT_AFTER = set(['rich', 'based', 'heavy', 'blend', 'mix', 'riche', 'base', 'reich', 'ricco', 'rico']);
/** Words that state what a fabric is or is made of, anywhere between the placeholder and the fibre: be, contain, include,
 * have, use, make, compose, consist, weave, knit, blend, a composition, a share, rich in, based on. */
const STATES = set([
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'isnt', 'contains', 'contain', 'containing', 'contained', 'includes', 'include', 'including', 'has', 'have', 'having',
  'uses', 'use', 'using', 'used', 'made', 'make', 'makes', 'consists', 'consist', 'consisting', 'composed', 'compose', 'comprised', 'comprises', 'comprise', 'comprising',
  'woven', 'weave', 'knitted', 'knit', 'spun', 'blended', 'blend', 'blends', 'mixed', 'mix', 'mixture', 'composition', 'content', 'contents', 'makeup',
  'fibre', 'fibres', 'fiber', 'fibers', 'material', 'materials', 'rich', 'based', 'base', 'heavy', 'percent', 'percentage', 'pct', 'share',
  'est', 'sont', 'etait', 'etaient', 'sera', 'seront', 'etre', 'soit', 'contient', 'contiennent', 'contenant', 'contenir', 'comprend', 'comprennent', 'comprenant',
  'compose', 'composee', 'composes', 'composees', 'constitue', 'constituee', 'constitues', 'constituees', 'fait', 'faite', 'faits', 'faites',
  'fabrique', 'fabriquee', 'fabriques', 'fabriquees', 'tisse', 'tissee', 'tisses', 'tissees', 'tricote', 'tricotee', 'melange', 'melanges', 'melangee', 'melangees',
  'riche', 'riches', 'matiere', 'matieres', 'teneur', 'pourcentage', 'pourcent', 'cent', 'proportion',
  'es', 'son', 'era', 'eran', 'contiene', 'contienen', 'compuesto', 'compuesta', 'compuestos', 'hecho', 'hecha', 'hechos', 'fabricado', 'fabricada', 'mezcla',
  'rico', 'rica', 'composicion', 'fibra', 'fibras', 'ciento', 'tiene', 'tienen', 'lleva', 'llevan', 'incluye', 'incluyen', 'aka',
  'sono', 'erano', 'contengono', 'composto', 'composta', 'fatto', 'fatta', 'realizzato', 'realizzata', 'prodotto', 'prodotta', 'misto', 'mista', 'miscela',
  'ricco', 'ricca', 'composizione', 'materiale', 'cento', 'ha', 'hanno', 'porta', 'portano', 'include', 'includono',
  'ist', 'sind', 'war', 'waren', 'hat', 'enthalt', 'enthalten', 'besteht', 'bestehen', 'bestehend', 'hergestellt', 'gefertigt', 'gewebt', 'gestrickt',
  'mischung', 'gemisch', 'reich', 'haltig', 'anteil', 'gehalt', 'zusammensetzung', 'faser', 'fasern', 'prozent', 'beinhaltet', 'enthaltend',
  'يحتوي', 'تحتوي', 'يتكون', 'تتكون', 'يتألف', 'تتألف', 'مصنوع', 'مصنوعة', 'مكون', 'مكونة', 'هو', 'هي', 'مزيج', 'خليط', 'غني', 'غنية', 'نسبة', 'تركيبة', 'تركيب', 'ألياف',
  'فيه', 'فيها', 'يحوي', 'تحوي', 'يضم', 'تضم',
  // the verbs of marketing (« … features soft cotton », « … allie coton et lin », « … vanta il cotone », « … bietet Baumwolle »)
  'features', 'feature', 'featuring', 'featured', 'boasts', 'boast', 'boasting', 'combines', 'combine', 'combining', 'combined',
  'incorporates', 'incorporate', 'incorporating', 'incorporated', 'integrates', 'integrated', 'offers', 'offer', 'offering', 'sports',
  'presente', 'presentent', 'affiche', 'affichent', 'allie', 'allient', 'associe', 'associent', 'combinent', 'integre', 'integrent', 'mele', 'melent',
  'offre', 'offrent', 'arbore', 'arborent', 'reunit', 'reunissent',
  'presenta', 'presentan', 'combina', 'combinan', 'incorpora', 'incorporan', 'integra', 'integran', 'ofrece', 'ofrecen', 'luce', 'lucen', 'une', 'unen',
  'presentano', 'combinano', 'unisce', 'uniscono', 'vanta', 'vantano', 'incorporano', 'integrano', 'offrono', 'abbina', 'abbinano',
  'bietet', 'bieten', 'kombiniert', 'kombinieren', 'vereint', 'vereinen', 'vereinigt', 'verbindet', 'verbinden', 'besitzt', 'besitzen', 'weist', 'aufweist',
  'integriert', 'vereinend',
  'يتميز', 'تتميز', 'يمتاز', 'تمتاز', 'يجمع', 'تجمع', 'يمزج', 'تمزج', 'يقدم', 'تقدم',
]);
/** Words that make the fibre, said first, part of the fabric after it: a name (« … called … »), a blend, a share, a verb of
 * making or use (« viscose et lin, appelés … », « cotton-rich … »). */
const NAMES = set([
  'called', 'named', 'known', 'aka', 'dubbed', 'appele', 'appelee', 'appeles', 'appelees', 'nomme', 'nommee', 'nommes', 'dit', 'dite', 'dits', 'dites', 'denomme', 'surnomme',
  'genannt', 'heisst', 'nennt', 'namens', 'llamado', 'llamada', 'denominado', 'denominada', 'conocido', 'chiamato', 'chiamata', 'detto', 'detta', 'denominato',
  'يسمى', 'تسمى', 'المسمى', 'المسماة', 'باسم',
  'blend', 'blends', 'blended', 'mix', 'mixed', 'mixture', 'melange', 'melanges', 'melangee', 'mezcla', 'miscela', 'mischung', 'gemisch', 'مزيج', 'خليط',
  'makes', 'make', 'forms', 'form', 'composent', 'constituent', 'forment', 'bilden', 'bildet', 'forman', 'forma', 'formano',
  'used', 'utilise', 'utilisee', 'utilises', 'verwendet', 'usado', 'usada', 'usato', 'usata',
  'combined', 'combine', 'combines', 'combina', 'combinado', 'combinada', 'combinato', 'combinata', 'kombiniert', 'vereint', 'allie', 'alliee', 'associe', 'associee',
  'featured', 'incorporated', 'integrated',
  'rich', 'based', 'heavy', 'riche', 'base', 'reich', 'haltig', 'ricco', 'rico',
]);
/** Articles and other little words that do not count among the words between the placeholder and the fibre. */
const ARTICLES = set(['the', 'a', 'an', 'le', 'la', 'les', 'un', 'une', 'el', 'los', 'las', 'lo', 'il', 'gli', 'i', 'uno', 'una', 'der', 'die', 'das', 'dem', 'den', 'ein', 'eine', 'einem', 'einer', 'eines', 'einen', 'ال']);
const DETERMINERS = new Set([...ARTICLES, ...set(['our', 'its', 'this', 'that', 'these', 'those', 'their', 'my', 'your', 'notre', 'nos', 'votre', 'vos', 'son', 'sa', 'ses', 'leur', 'leurs', 'mon', 'ma', 'mes', 'ce', 'cet', 'cette', 'ces', 'du', 'des', 'unser', 'unsere', 'unseren', 'unserem', 'dieser', 'diese', 'dieses', 'nuestro', 'nuestra', 'nuestros', 'este', 'esta', 'estos', 'estas', 'su', 'sus', 'nostro', 'nostra', 'nostri', 'questo', 'questa', 'suo', 'sua'])]);
const LITTLE = new Set([...ARTICLES, ...set([
  'pure', 'pur', 'purs', 'pures', 'puro', 'pura', 'puros', 'rein', 'reine', 'reiner', 'reinem', 'reines', 'reinen', 'mostly', 'mainly', 'largely', 'entirely', 'essentially',
  'partly', 'partially', 'primarily', 'chiefly', 'surtout', 'principalement', 'majoritairement', 'essentiellement', 'entierement', 'partiellement', 'partie', 'totalement',
  'uniquement', 'exclusivement', 'hauptsachlich', 'uberwiegend', 'ganz', 'vollstandig', 'teilweise', 'ausschliesslich', 'principalmente', 'mayormente', 'totalmente',
  'completamente', 'parcialmente', 'exclusivamente', 'interamente', 'soprattutto', 'prevalentemente', 'parzialmente', 'esclusivamente', 'bio', 'organic', 'organique',
  'biologique', 'recycle', 'recyclee', 'recycled', 'recycelt', 'reciclado', 'riciclato', 'not', 'non', 'pas', 'ne', 'nicht', 'kein', 'keine', 'no', 'ليس',
  'all', 'tout', 'toute', 'tutto', 'tutta', 'todo', 'toda',
])]);
/** The word for a fabric itself: with signs and little words alone it says nothing between the placeholder and the fibre
 * (« … (tissu coton) », « a cotton fabric, … »); among other words it is a word like any other. */
const FABRIC = set(['fabric', 'fabrics', 'cloth', 'textile', 'textiles', 'tissu', 'tissus', 'etoffe', 'etoffes', 'toile', 'toiles', 'stoff', 'stoffe', 'gewebe', 'tela', 'telas',
  'tejido', 'tejidos', 'tessuto', 'tessuti', 'stoffa', 'قماش', 'نسيج']);
/** Words that keep the fibre apart from the placeholder: another choice (« … or fibranne », « / »), a contrast or a
 * comparison (« … rather than cotton », « plus doux que le coton », « like cotton »). */
const APART = set([
  'or', 'ou', 'oder', 'o', 'ni', 'nor', 'neither', 'either', 'vs', 'versus', 'instead', 'rather', 'unlike', 'like', 'than', 'plutot', 'contrairement', 'comme',
  'sauf', 'except', 'excepte', 'hormis', 'anstatt', 'statt', 'stattdessen', 'als', 'wie', 'ausser', 'sondern', 'aber', 'but', 'mais', 'pero', 'ma', 'invece',
  'anziche', 'piuttosto', 'tranne', 'eccetto', 'excepto', 'salvo', 'sino', 'mas', 'menos', 'piu', 'meno', 'more', 'less', 'plus', 'moins', 'mehr', 'weniger',
  'aussi', 'autant', 'como', 'come', 'quanto', 'tan', 'او', 'أو', 'ام', 'لكن', 'بل', 'مثل', 'بدلا', 'بدل', 'غير', 'عكس',
]);
/** « and »: it keeps the fibre apart when it comes right before it or before an article (« privmat et le coton »). */
const AND = set(['and', 'et', 'und', 'y', 'e', 'و']);

const fibreCache = new Map();
const plainFibre = w => BARE.has(w) ? w : w.length > 3 && w.endsWith('s') && BARE.has(w.slice(0, -1)) ? w.slice(0, -1) : null;
/** What a folded word says as a fibre, or null: { weak, amount, prefix, article } (an Arabic word's letter of « with »,
 * « and », « like », « for », « so » and its article). */
function fibreOf(w) {
  if (fibreCache.has(w)) return fibreCache.get(w);
  let f = null;
  const bare = plainFibre(w);
  if (bare) f = { weak: WEAK.has(bare), amount: false, prefix: '', article: false };
  else {
    const ar = /^([بولكف])?(ال)?(\p{L}+)$/u.exec(w);
    if (ar && (ar[1] || ar[2]) && plainFibre(ar[3])) f = { weak: false, amount: false, prefix: ar[1] || '', article: !!ar[2] };
    else for (const stem of STEMS) {
      if (!w.startsWith(stem) || w.length === stem.length) continue;
      const rest = w.slice(stem.length);
      if (AMOUNT_DE.has(rest)) { f = { weak: false, amount: true, prefix: '', article: false }; break; }
      if (MATTER_DE.has(rest)) { f = { weak: false, amount: false, prefix: '', article: false }; break; }
    }
  }
  fibreCache.set(w, f);
  return f;
}
/** The fibres a text names, with where they are: a word (from « poly » before it: « poly/coton », « poly-viscose »), a
 * fibre and its amount joined by a hyphen (« cotton-rich »), or a code of the trade (CODED above). */
function fibresIn(text) {
  const words = [...text.matchAll(/[\p{L}\p{M}]+/gu)].map(m => ({ at: m.index, end: m.index + m[0].length, w: fold(m[0]) })), out = [];
  words.forEach((t, i) => {
    const f = fibreOf(t.w);
    if (!f) return;
    const next = words[i + 1], before = words[i - 1];
    const at = before && before.w === 'poly' && /^[\s/+&‐‑-]{1,3}$/u.test(text.slice(before.end, t.at)) ? before.at : t.at;
    if (!f.amount && next && /^[-‐‑]$/u.test(text.slice(t.end, next.at)) && AMOUNT_AFTER.has(next.w)) out.push({ ...f, amount: true, at, end: next.end });
    else out.push({ ...f, at, end: t.end });
  });
  for (const m of text.matchAll(CODED)) out.push({ weak: false, amount: false, prefix: '', article: false, at: m.index, end: m.index + m[0].length });
  return out;
}

// where a clause stops: . ; ! ? (a dot that ends a sentence, not one inside a number or a name of code)
const STOP = /[;!?…。]|(?<!(?:^|[^\p{L}])\p{L})\.(?=\s|$|["'»”’)\]<*])/gu;
const clauseOf = (text, at, end) => {
  let from = 0, to = text.length;
  for (const m of text.matchAll(STOP)) { if (m.index < at) from = m.index + 1; else if (m.index >= end) { to = m.index; break; } }
  return [from, to];
};
// a share of a composition: « 65 % », « 65/35 » (a discount, « -20 % », is not one)
const SHARE = /(?<![\d.,\-−–])\d{1,3}(?:[.,]\d+)?\s*(?:%|\/\s*\d{1,3}(?![\d]))/u;
const SHARE_ALL = new RegExp(SHARE.source, 'gu');
const SHARES = /(?<![\d.,\-−–])(\d{1,3}(?:[.,]\d+)?)\s*%?\s*\/\s*(\d{1,3}(?:[.,]\d+)?)\s*%?(?:\s*\/\s*(\d{1,3}(?:[.,]\d+)?)\s*%?)?(?![\d])|(?<![\d.,\-−–])(\d{1,3}(?:[.,]\d+)?)\s*%[\s,;+&-]*(?:(?:and|et|und|y|e)\s+)?(\d{1,3}(?:[.,]\d+)?)\s*%/gu;
const hundred = m => Math.abs(m.slice(1).filter(Boolean).reduce((sum, n) => sum + Number(n.replace(',', '.')), 0) - 100) < 0.01;
// the words between two places, folded, French elisions written out (« d' » as « de »), Italian « è » and Spanish « está » as
// a verb, English « it's » as « it is » and « isn't » as « is not », each marked when it follows a dot with no space (a method
// of code, « .includes( », says nothing of a fabric)
const ELISION = /(?<![\p{L}])(qu|[dlnscjm])['’]\s*/giu;
const IT_IS = /(?<![\p{L}])(it|that|this|there|here|what|which|he|she)['’]s(?![\p{L}])/giu, IS_NOT = /(?<=\p{L})n['’]t(?![\p{L}])/giu;
// « that is » and its kin: « i.e. », « e.g. », « aka », « namely », « also known as », « (also: … », « c.-à-d. », « c'est-à-dire »,
// « d. h. », « das heißt », « es decir », « o sea », « cioè », « ossia », « ovvero », « vale a dire », « أي »
const EQUIV = /(?<![\p{L}])(?:i\.\s?e\.?|e\.\s?g\.?|a\.\s?k\.\s?a\.?|aka|namely|viz\.?|also\s+(?:known\s+as|called)|(?<=\(\s*)also|also(?=\s*:)|c\.?\s?-?\s?[àa]\s?-?\s?d\.?|c['’]est[\s-]+[àa][\s-]+dire|d\.\s?h\.?|das\s+hei(?:ß|ss)t|es\s+decir|o\s+sea|cio[èe]|ossia|ovvero|vale\s+a\s+dire|أي)(?![\p{L}])/giu;
function wordsOf(raw) {
  raw = raw.replace(EQUIV, ' aka ');
  const g = fold(raw.replace(/(?<![\p{L}])(?:è|È|está|están)(?![\p{L}])/gu, ' est ').replace(IT_IS, '$1 is').replace(IS_NOT, ' not')).replace(ELISION, (_m, w) => (w.toLowerCase() === 'qu' ? 'que' : w.toLowerCase() + 'e') + ' ');
  return [...g.replace(SHARE_ALL, ' ').matchAll(/[\p{L}\p{M}]+|\d+(?:[.,]\d+)?/gu)].map(m => ({ w: m[0], code: g[m.index - 1] === '.' }));
}
const counted = words => words.filter(x => !LITTLE.has(x.w)).length;
/** The last word before a place once articles and little words are left out. */
const lastWord = words => { for (let i = words.length - 1; i >= 0; i--) if (!LITTLE.has(words[i].w) && !/^\d/.test(words[i].w)) return words[i]; return null; };
const QUOTED_LIST = /^\s*["'`»”’]\s*,\s*["'`«“‘]\s*$/u;
const STRUCTURE = /[:()[\]{}=<>+\-‐‑–—]/u;
// a width said between the two (« … 110 cm coton », « …, 150 cm de large, coton »): it says nothing, and is left out
const WIDTH = /\d{2,3}(?:[.,]\d+)?\s*(?:cm|mm)(?![\p{L}\p{N}])(?:\s+(?:de\s+)?(?:large|largeur|laize|wide|width|breit))?/giu;
// a sign right after the placeholder, then one or two words of a description before the fibre (« …, a soft cotton fabric »,
// « … : tissu léger en coton », « … — a fine cotton poplin »), marks of emphasis allowed around the sign
const APPOSED = /^[\s*_`]*[,:(=—–-][\s*_`]*[\p{L}\p{M}\s'’‐‑-]*$/u;

/** Whether the placeholder and a fibre are said together as a composition, from the text between them (`gap`), the fibre
 * (`f`), whether the placeholder comes first (`first`) and whether the clause they are in is a list of fabrics (`isList`,
 * asked only when signs alone keep them apart). */
function joined(gap, f, first, isList) {
  // a slash with no space is a blend's notation (« …/polyester », « coton/… », as « poly/coton »); with spaces, another choice
  if (gap === '/' && !f.weak) return true;
  // (the placeholder's own « 's » and a width are left out)
  gap = (first ? gap.replace(/^['’]s(?![\p{L}])/iu, ' ') : gap).replace(WIDTH, ' ');
  const words = wordsOf(gap).map(x => x.code ? { w: '·' } : x);
  // an Arabic letter glued to the fibre: « بالقطن » (with), « والقطن » (and the), « كالقطن » (like)
  if (first && f.prefix) words.push({ w: { 'ب': 'with', 'و': 'and', 'ف': 'and', 'ك': 'like', 'ل': 'for' }[f.prefix] }, ...(f.article ? [{ w: 'the' }] : []));
  const n = counted(words);
  if (SHARE.test(gap) && n <= 6) return true;
  if (/[/|]/.test(gap.replace(SHARES, ' ')) || words.some(x => APART.has(x.w))) return false;
  if (f.amount && n <= 5) return true;
  if (words.some((x, i) => AND.has(x.w) && (i === words.length - 1 || DETERMINERS.has(words[i + 1].w)))) return false;
  // signs and spaces alone, or with only little words and the word for a fabric (« …, a cotton fabric », « … — un coton »,
  // « … (tissu coton) »)
  if (words.every(x => LITTLE.has(x.w) || FABRIC.has(x.w))) {
    if (f.weak || QUOTED_LIST.test(gap)) return false;
    if (STRUCTURE.test(gap)) return true;
    return gap.includes(',') ? !isList() : true;
  }
  if (first && !f.weak && n <= 2 && APPOSED.test(gap)) return !isList();
  if (n > 5) return false;
  const last = lastWord(words);
  if (first) return words.some(x => STATES.has(x.w)) || (!!last && JOIN.has(last.w));
  return words.some(x => NAMES.has(x.w)) || (!!last && JOIN.has(last.w));
}

/** The text where the private material's placeholder is said to be made of a fibre, or null: a share next to it (« … 65/35 »),
 * or a fibre in the same clause joined to it by a word that states a composition (« … est en coton », « … is made of
 * cotton », « … ist aus Baumwolle », « … هو من القطن »), by a joining word right before the fibre (« … en coton », « … d'acrylique »)
 * or before the placeholder when the fibre comes first (« coton avec … »), by a share (« … , 65/35 coton »), by signs and
 * spaces alone (« … : coton », « … (coton) », « … polyester », « … - cotton and elastane »), or as a compound
 * (« a cotton-rich … », « … mit Baumwollanteil »). Not joined: a fibre after another choice, a contrast or a comparison
 * (« … / fibranne viscose », « … or fibranne (viscose) »), a list of fabrics (« Privmat, Velours, Viscose, Satin »), words in
 * their own quotes (« viscose », « … », « coton »), and a fibre five words or more away. */
function composition(text, PH) {
  const marks = [...text.matchAll(PH)];
  if (!marks.length) return null;
  const fibres = fibresIn(text), one = new RegExp(PH.source, 'iu');
  for (const m of marks) {
    const at = m.index, end = at + m[0].length, [from, to] = clauseOf(text, at, end), clause = text.slice(from, to);
    // a share right next to the placeholder, the shares of a whole (« … 65/35 », « 65 % / 35 % … »)
    for (const s of clause.matchAll(SHARES)) {
      const sAt = from + s.index, sEnd = sAt + s[0].length;
      const between = sAt >= end ? text.slice(end, sAt) : sEnd <= at ? text.slice(sEnd, at) : null;
      if (between !== null && hundred(s) && counted(wordsOf(between)) <= 2 && !/[/|]/.test(between) && !wordsOf(between).some(x => APART.has(x.w))) return text.slice(Math.min(at, sAt), Math.max(end, sEnd));
    }
    let list;
    const isList = f => () => (list ??= fabricList(clause, one)) && !asideSays(clause, f.at - from, f.end - from);
    for (const f of fibres) {
      if (f.at >= end && f.end <= to) {
        const gap = text.slice(end, f.at);
        if (!one.test(gap) && joined(gap, f, true, isList(f))) return text.slice(at, f.end);
      } else if (f.end <= at && f.at >= from) {
        const gap = text.slice(f.end, at);
        if (!one.test(gap) && joined(gap, f, false, isList(f))) return text.slice(f.at, end);
      }
    }
  }
  return null;
}
/** Whether a clause is a list of fabrics: three items or more apart by commas (the last after « and » or « or »), one of them
 * at least not a fibre, a share or the placeholder (« Coton, …, satin »). Fibres alone are a composition (« …, coton, élasthanne »). */
function fabricList(clause, one) {
  const items = clause.split(',').flatMap(x => x.split(/\s(?:et|and|und|y|e|ou|or|oder|o)\s/iu)).map(x => x.replace(/["'`«»“”‘’()[\]{}]/gu, '').trim()).filter(Boolean);
  // an item read up to a word that states (« satin are in stock » is « satin »; « is soft » is nothing)
  const head = x => { const ws = x.split(/\s+/), i = ws.findIndex(w => STATES.has(fold(w).replace(/[^\p{L}]/gu, ''))); return (i < 0 ? ws : ws.slice(0, i)).join(' '); };
  return items.length >= 3 && items.some(x => { const h = head(x); return h && h.split(/\s+/).length <= 3 && !one.test(x) && !fibresIn(x).length && !SHARE.test(x) && !/^\d/.test(x); });
}
// the contracted forms of « of the » and « in the », which start an item of a list as well (« du coton », « dei tessuti »)
const CONTRACTED = set(['du', 'des', 'del', 'della', 'dello', 'dei', 'degli', 'delle', 'nel', 'nella', 'vom', 'im', 'al', 'au', 'aux']);
/** Whether the part of a clause between commas that holds a fibre (at `at`…`end` in it) says what a thing is made of, and so
 * is an aside on the placeholder, not an item of a list: a word that states it (« …, made of cotton, … », « …, which is
 * cotton, … », « …, riche en coton, … », « …, das Baumwolle enthält, … »), a joining word first, not before an article
 * (« …, en coton, … », « …, de algodón, … », « …, aus Baumwolle, … »; not « …, de la viscose, … »), or fibres alone joined by
 * « and » with more of the clause after them (« …, coton et élasthanne, est doux »). */
function asideSays(clause, at, end) {
  const from = clause.lastIndexOf(',', at - 1) + 1, next = clause.indexOf(',', end), part = clause.slice(from, next < 0 ? clause.length : next);
  const words = wordsOf(part).filter(x => !x.code), before = wordsOf(clause.slice(from, at)).filter(x => !x.code), after = next >= 0 ? wordsOf(clause.slice(end, next)).filter(x => !x.code) : [];
  // a word that states before the fibre, or after it in an aside closed by a comma (a verb at the end: « …, das Baumwolle enthält, »)
  if (before.some(x => STATES.has(x.w)) || (after.some(x => STATES.has(x.w)) && !after.some(x => AND.has(x.w)))) return true;
  if (next >= 0 && words.some(x => AND.has(x.w)) && words.every(x => fibreOf(x.w) || AND.has(x.w) || LITTLE.has(x.w) || /^\d/.test(x.w))) return true;
  const i = words.findIndex(x => !LITTLE.has(x.w));
  return i >= 0 && JOIN.has(words[i].w) && !CONTRACTED.has(words[i].w) && !(words[i + 1] && ARTICLES.has(words[i + 1].w)) && !words.some(x => AND.has(x.w) || APART.has(x.w));
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A text read plainly for the composition check: the cells of a table row apart by commas (a Markdown row, « </td><td> »), a
 * term and its definition by a colon (« </dt><dd> »), the tags of emphasis and links left out, any other tag as the end of a
 * clause, and the words of a name of code that holds the placeholder (`named`) apart (« …Composition » as « … Composition »;
 * another name, « toContain », stays one word). */
const plainOf = (text, named) => (/^\s*\|.*\|\s*$/.test(text) ? text.replace(/\|/g, ' , ') : text)
  .replace(/<\/t[dh]\s*>\s*<t[dh]\b[^<>]*>/gi, ' , ')
  .replace(/<\/dt\s*>\s*<dd\b[^<>]*>/gi, ' : ')
  .replace(INLINE_TAG, ' ')
  .replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, ' ; ')
  .replace(named, w => w.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, ' '));
/** The private material's placeholder said to be made of a fibre (composition above), as a pattern of the guard:
 * { why, find(text), placeholder }. `placeholders`: what the redaction writes for the private material (the `as` of its
 * rules of "kind": "material" in scripts/public/redact.json; a `$1` in one stands for a space, a dot, a hyphen or nothing). */
export function compositionOf(placeholders) {
  const forms = [...new Set(placeholders)].filter(p => /\p{L}/u.test(p)).map(p => p.split(/\$\d+/).map(esc).join('[\\s.-]?'));
  if (!forms.length) return [];
  // the placeholder as the redaction leaves it: a word, also with the « s » or « x » of a plural (« les …s sont en coton ») or
  // with an Arabic article or preposition written onto it
  const any = `(?:${forms.join('|')})`, source = `(?<![\\p{sc=Latin}\\p{sc=Cyrillic}\\p{sc=Greek}\\p{N}])${any}(?:e?s|x)?(?![\\p{L}\\p{N}])`;
  const PH = new RegExp(source, 'giu'), loose = new RegExp(any, 'iu'), named = new RegExp(`[\\p{L}\\p{N}]*${any}[\\p{L}\\p{N}]*`, 'giu');
  const fibre = `(?:${[...STEMS, ...[...BARE].filter(w => /^[a-z]{5,}$/.test(w))].filter(w => !WEAK.has(w)).sort((a, b) => b.length - a.length).join('|')})`;
  const glued = new RegExp(`(?<![\\p{L}])${fibre}[-‐‑]?${any}|(?<![\\p{L}])${any}${fibre}(?![\\p{L}])`, 'iu');
  // the placeholder glued after letters (« poly… », what a rule that matched inside a word left of the private material's
  // name): never a word of its own (an Arabic letter of « with » or the article may be written onto it); read forwards only,
  // since a name of code that goes on after it (« …Words ») reads glued backwards
  const after = new RegExp(`(?<=[\\p{sc=Latin}\\p{sc=Cyrillic}\\p{sc=Greek}])${any}`, 'iu');
  // a fibre's code alone right after it, in capitals (« … PES », « …, CO », « … (PES) »; lower case « pes » too)
  const code = new RegExp(`^[\\s,:;(—–-]{1,3}(?:${CODE}|pes)(?![\\p{L}\\p{N}])`, 'u');
  // a text is read as it is, then plainly (plainOf: the placeholder inside a name of code or between tags, the cells of a table)
  const find = (text, kind = '') => {
    if (!loose.test(text)) return null;
    const plain = plainOf(text, named), stuck = glued.exec(fold(text)) || (!kind.startsWith('backwards') && after.exec(text));
    if (stuck) return stuck[0];
    for (const m of text.matchAll(PH)) if (code.test(text.slice(m.index + m[0].length))) return m[0];
    return composition(text, PH) || (plain !== text ? composition(plain, PH) : null);
  };
  return [{ why: 'the private material’s placeholder said to be made of a fibre', find, placeholder: loose }];
}

/** What a hit prints of whatever it found: a word of the list, a pattern, a name known by its digest, that digest, the
 * part of a path that holds a private word. */
const HIDDEN = '***';
/** A word as a hit prints it: « *** », whatever the word (no letter of it, not even its length). */
export const mask = _w => HIDDEN;
/** The extensions of binary files (pictures, fonts, archives, media, databases): with a NUL byte they are read as their
 * runs of printable text; any other file with a NUL byte is refused. */
export const BINARY = /\.(?:png|jpe?g|webp|gif|avif|ico|bmp|tiff?|heic|woff2?|ttf|otf|eot|pdf|zip|gz|tgz|br|zst|7z|xz|bz2|mp3|mp4|m4a|wav|ogg|webm|mov|sqlite3?|db|wasm|glb|ktx2|bin|xlsx|docx|pptx|odt|ods)$/i;
/** Archives and office files: their contents are compressed, so the guard cannot read them; refused unless allowed. */
export const ARCHIVE = /\.(?:zip|gz|tgz|tar|7z|rar|bz2|tbz2?|xz|txz|zst|br|lz|lzma|lz4|cab|jar|war|ear|apk|aab|ipa|epub|nupkg|whl|vsix|crx|xpi|iso|dmg|xlsx|xlsm|xlsb|xltx|docx|docm|dotx|pptx|pptm|ppsx|potx|odt|ods|odp|odg|odf)$/i;
/** The archives and office files the public copy may hold, each by its path and the SHA-256 of its bytes: none. */
export const ARCHIVES_ALLOWED = [];
// the first bytes of a zip (and so of an office file), gzip, 7z, rar, xz, zstd, bzip2, lz4, cab or tar, whatever the name
const SIGNATURES = [[0, 'PK\x03\x04'], [0, 'PK\x05\x06'], [0, 'PK\x07\x08'], [0, '\x1f\x8b'], [0, '7z\xbc\xaf\x27\x1c'], [0, 'Rar!\x1a\x07'], [0, '\xfd7zXZ\x00'], [0, '\x28\xb5\x2f\xfd'], [0, '\x04\x22\x4d\x18']];
const isArchive = (path, data) => ARCHIVE.test(path)
  || SIGNATURES.some(([at, sig]) => data.length >= at + sig.length && data.toString('latin1', at, at + sig.length) === sig)
  || (/^BZh[1-9]1AY&SY/.test(data.toString('latin1', 0, 10)))
  || (data.includes(0) && (data.toString('latin1', 0, 4) === 'MSCF' || data.toString('latin1', 257, 262) === 'ustar'));

const typed = new WeakMap();
/** The shop's own test of a typed word, remembered per word. */
const takesFor = (isWord, w) => {
  let known = typed.get(isWord);
  if (!known) typed.set(isWord, known = new Map());
  let v = known.get(w);
  if (v === undefined) { v = !!isWord(w); known.set(w, v); }
  return v;
};

/** Everything private in one line of text, as « why (reading): *** ». `o` as findPrivate makes it. `bytes`: a run of
 * printable characters out of a binary file, read as written and folded (random bytes spell short words in time), and for
 * the names known by their digest also as what its encoded runs give; 'short' for a run shorter than 6 characters, read for
 * those names only. */
export function lineHits(line, o, bytes = false) {
  const hits = [], add = (why, kind) => hits.push(`${why} (${kind}): ${HIDDEN}`);
  const { all, hidden, decoded } = bytes
    ? { all: [['as written', line], ['folded', fold(line)]], hidden: o.digests.length && line.length >= 7 ? encodedIn(line, line).map(x => x.text) : [], decoded: line }
    : readingsOf(line);
  if (bytes !== 'short') {
    const tried = new Set();
    let typedHit = false;
    for (const [kind, text] of all) {
      const backwards = kind.startsWith('backwards');
      if (!backwards && (!o.anyRule || o.anyRule.test(text))) for (const r of o.rules) if (r.test(text)) add('a word of the redaction list', kind);
      for (const p of o.patterns) if (p.find ? p.find(text, kind) : p.re.test(text)) add(p.why, kind);
      if (o.isWord && !backwards && !typedHit) {
        // the shop's own test of what staff type, on every word and every two words of one phrase (« Privmat. », « priv mat »)
        for (const phrase of text.split(/[^\p{L}\p{N}.\-\s]+/u)) {
          const words = phrase.split(/\s+/u).filter(Boolean);
          for (const w of [...words, ...words.slice(1).map((x, i) => `${words[i]} ${x}`)]) {
            if (tried.has(w)) continue;
            tried.add(w);
            if (takesFor(o.isWord, w)) { add('a word the shop takes for a private one', kind); typedHit = true; break; }
          }
          if (typedHit) break;
        }
      }
    }
  }
  if (o.digests.length) {
    // every reading but the folded ones (folded here) and backwards (the digest of the name backwards is given), the
    // encoded runs that do not read as text, and each word in rot13 and in leet
    const plain = all.filter(([kind]) => !kind.includes('folded') && !kind.startsWith('backwards')).map(([, text]) => text);
    const spelled = [...new Set([line, decoded])].flatMap(t => [rot13(t), ...leet(t)]);
    if (digestHit([...plain, ...hidden.filter(t => o.letters.test(t)), ...spelled], o.digests)) hits.push(`a name known by its digest: ${HIDDEN}`);
    // and the digest itself, in every reading
    if (digestWritten([...all.map(([, text]) => text), ...hidden], o.digests)) hits.push(`the digest of a name known by its digest: ${HIDDEN}`);
  }
  return [...new Set(hits)];
}

/** The text a binary file holds, as [byte, text]: runs of printable ASCII, one byte each or two (UTF-16 in either order),
 * and runs of UTF-8 that hold a letter beyond ASCII, each of `min` characters or more. Compressed data is random bytes, and
 * random bytes read as latin1 and folded spell any short word in time. */
const printable = (data, min) => {
  const s = data.toString('latin1'), out = [];
  for (const m of s.matchAll(new RegExp(`[\\x20-\\x7e]{${min},}`, 'g'))) out.push([m.index, m[0]]);
  for (const m of s.matchAll(new RegExp(`(?:[\\x20-\\x7e]\\x00){${min},}|(?:\\x00[\\x20-\\x7e]){${min},}`, 'g'))) out.push([m.index, m[0].replace(/\x00/g, '')]);
  let from = 0;
  for (const m of data.toString('utf8').matchAll(new RegExp(`[^\\x00-\\x1f\\x7f-\\x9f\\uFFFD]{${min},}`, 'gu'))) {
    if (!/[^\x00-\x7f]/.test(m[0])) continue;
    const at = data.indexOf(Buffer.from(m[0], 'utf8'), from);
    if (at >= 0) from = at + 1;
    out.push([Math.max(at, 0), m[0]]);
  }
  return out;
};

/** A path as a hit prints it: as it is when it holds nothing private; else each word of it that holds a private word alone,
 * or each part between slashes when only its words together hold one, as « *** », or « *** » for the whole path when only
 * its parts together hold one. */
function shownPath(path, o) {
  if (!lineHits(path, o).length) return path;
  const clean = s => !lineHits(s, o).length;
  const parts = path.split('/').map(part => {
    if (clean(part)) return part;
    const words = part.split(/([^\p{L}\p{N}]+)/u).map((w, i) => i % 2 === 0 && w && !clean(w) ? HIDDEN : w).join('');
    return clean(words) ? words : HIDDEN;
  }).join('/');
  return clean(parts) ? parts : HIDDEN;
}

/** What the guard looks for, from the options of findPrivate. */
function optionsOf(given) {
  const once = re => new RegExp(re.source, re.flags.replace(/[gy]/g, ''));
  const o = {
    isWord: given.isWord, digests: given.digests || [], rules: (given.rules || []).map(once),
    patterns: (given.patterns || []).map(p => p.find ? { why: p.why, find: p.find, placeholder: p.placeholder } : { why: p.why, re: once(p.re) }),
    archivesAllowed: given.archivesAllowed || ARCHIVES_ALLOWED,
  };
  // one test for the whole list first (a hit is rare), then the rule that matched
  o.anyRule = o.rules.length && o.rules.every(r => r.flags === o.rules[0].flags) ? new RegExp(o.rules.map(r => `(?:${r.source})`).join('|'), o.rules[0].flags) : null;
  o.sentences = o.patterns.filter(p => p.placeholder);
  o.shortest = o.digests.length ? Math.min(...o.digests.map(d => d.length)) : 6;
  // a decoded run that does not read as text is hashed only where it holds that many letters of the shop's scripts in a row
  o.letters = new RegExp(`[\\p{sc=Latin}\\p{sc=Arabic}\\p{sc=Cyrillic}\\p{sc=Greek}]{${o.shortest}}`, 'u');
  return o;
}
/** A path as the guard prints it (each part that holds a private word as « *** »), for the options of findPrivate. */
export const maskPath = (path, given) => shownPath(path, optionsOf(given));

// a string that goes on to the next line: its closing quote at the end of the line, a plus and a comment after it allowed
const GOES_ON = /['"`]\s*\+?\s*(?:(?:\/\/|#|\/\*)(?:[^'"`]|(?<=\p{L})'(?=\p{L}))*)?$/u;
/** Two lines read as one where a string goes on to the next line (« 'ab' + ⏎ 'cde' », « "ab" ⏎ "cde" », the two in quotes of
 * one kind or two, a comment after the first allowed; a backslash at the end) or a word is broken by a hyphen, soft or not,
 * at the end of a line (« na- ⏎ me »), or null. */
function joinedLines(a, b) {
  const s = GOES_ON.exec(a), t = /^\s*\+?\s*['"`]/.exec(b);
  if (s && t) return a.slice(0, s.index) + b.slice(t[0].length);
  if (/\\$/.test(a)) return a.slice(0, -1) + b.replace(/^\s+/, '');
  const h = /\p{L}[-\u00AD‐‑]\s*$/u.exec(a), w = /^\s*(?:(?:\/\/+|\/?\*+|#+|>+|<!--|--)\s*)?(?=\p{L})/u.exec(b);
  if (h && w) return a.slice(0, h.index + 1) + b.slice(w[0].length);
  return null;
}
// lines of a sentence: of one kind (comments or not), until . ; ! ? at the end of a line, a blank line, a new item or two lines
// in a row that both hold the placeholder (each its own entry: « … / fibranne viscose » ⏎ « … or fibranne »; each line is
// still read alone and with its other neighbours)
const COMMENT = /^\s*(?:\/\/+|\/\*+|\*+(?!\/)|#+|<!--|--\s)\s*/;
const ENDS = /[.;!?…。](?:["'»”’)\]\s]|\*\/|-->)*$/u;
const NEW_ITEM = /^\s*(?:$|[-*+•]\s|\d+[.)]\s|\||<\/?(?:p|li|ul|ol|h[1-6]|div|tr|td|th|table|section|article|header|footer|br)\b)/i;
/** The sentences over several lines that hold the private material's placeholder: [first line, last line, their text]. */
function sentencesOver(lines, near) {
  const spans = new Map(), kind = l => COMMENT.test(l) ? 'comment' : 'text';
  const goesOn = (a, b) => !ENDS.test(a) && !NEW_ITEM.test(b.replace(COMMENT, '')) && kind(a) === kind(b) && !(near(a) && near(b));
  lines.forEach((line, i) => {
    if (!near(line)) return;
    let s = i, e = i;
    while (s > 0 && i - s < 2 && goesOn(lines[s - 1], lines[s])) s--;
    while (e + 1 < lines.length && e - i < 2 && goesOn(lines[e], lines[e + 1])) e++;
    if (s < e) spans.set(s * 1e7 + e, [s, e]);
  });
  return [...spans.values()].map(([s, e]) => [s, e, lines.slice(s, e + 1).map((l, k) => k ? l.replace(COMMENT, '') : l).join(' ')]);
}
// a heading, or a line that ends with a colon: what the items of the list under it are said of
const HEADING = /^\s*(?:\/\/+|\/?\*+|<!--)?\s*#{1,6}\s+(.*?)[\s#]*$/, LABEL = /[:：]\s*(?:\*\/|-->)?\s*$/u, ITEM = /^\s*(?:(?:\/\/+|\*|#)\s*)?(?:[-*+•]|\d+[.)])\s+(.*)$/u;
/** The items of a list under a heading or a label that holds the placeholder (« … : » ⏎ « - coton »), each read right after
 * it: [label line, item line, their text]. Up to 8 items, one blank line allowed before the first. */
function itemsUnder(lines, near) {
  const out = [];
  lines.forEach((line, i) => {
    if (!near(line)) return;
    const heading = HEADING.exec(line), bare = line.replace(COMMENT, '').replace(/[*_`]+/g, ' ').trim();
    const head = heading ? `${heading[1]} :` : LABEL.test(line) ? line
      : !ITEM.test(line) && bare && bare.split(/\s+/).length <= 4 && !/[.,;!?(){}[\]=<>'"]/.test(bare) ? `${bare} :` : null;
    if (!head) return;
    let j = i + 1;
    if (j < lines.length && !lines[j].replace(COMMENT, '').trim()) j++;
    for (let k = 0; k < 8 && j < lines.length; k++, j++) {
      const item = ITEM.exec(lines[j]);
      if (!item) break;
      out.push([i, j, `${head} ${item[1]}`]);
    }
  });
  return out;
}

// a line of a hex dump: an offset allowed first (« 00000010: », « 00000010 »), then groups of 2 to 8 hex digits, then its
// text column, if any, after two spaces or a bar; and a line of base64 alone (20 characters or more)
const DUMP_LINE = /^\s*(?:(?:\/\/+|#+|\*+)\s*)?(?:((?:0x)?[0-9a-f]{6,8}):?\s+)?((?:[0-9a-f]{2}){1,4}(?:(?:[ \t]{1,2}|[,:-])(?:[0-9a-f]{2}){1,4})+)(?=\s{2,}|\s*\||\s*$)/i;
const BASE64_LINE = /^\s*(?:(?:\/\/+|#+|\*+)\s*)?([A-Za-z0-9+/_-]{20,}={0,2})\s*$/;
/** The hex dumps and base64 texts that go over two lines or more: [first line, last line, kind, the run joined]; a dump's
 * leading group of 6 to 8 digits read both as an offset and as data. */
function wrappedRuns(lines) {
  const out = [];
  const take = (re, kind, parts) => {
    for (let i = 0; i < lines.length; i++) {
      if (!re.test(lines[i])) continue;
      let j = i;
      while (j + 1 < lines.length && re.test(lines[j + 1])) j++;
      if (j > i) for (const run of parts(lines.slice(i, j + 1).map(l => re.exec(l)))) out.push([i, j, kind, run]);
      i = j;
    }
  };
  take(DUMP_LINE, 'hex', ms => [...new Set([ms.map(m => m[2]).join(' '), ms.map(m => (m[1] || '') + ' ' + m[2]).join(' ')])]);
  take(BASE64_LINE, 'base64', ms => [ms.map(m => m[1]).join('')]);
  return out;
}

/** Every place a private word is left: in `files` ([{ path, data }]: their paths and contents) and in `message`. Options:
 * rules (RegExp[]: the redaction list), patterns ([{ why, re }] or [{ why, find, placeholder }]), isWord (the shop's test of
 * a typed word), digests ([{ length, sha256, reversed }]), archivesAllowed ([{ path, sha256 }], ARCHIVES_ALLOWED when not
 * given). Each hit reads « where:line: why (reading): *** », the path masked as shownPath says; « where:3-4: » for lines
 * read together. A file with a NUL byte whose extension is not one of BINARY is refused, then read as bytes; so is an
 * archive or an office file that the allow-list does not name. */
export function findPrivate({ files = [], message = '', ...given }) {
  const o = optionsOf(given), out = [];
  // a line that holds the placeholder (escaped, joined or with accents too: then decoded and folded first)
  const near = line => o.sentences.some(p => p.placeholder.test(line)) || (/[^\x00-\x7f]|[\\%&+]|fromC/.test(line) && o.sentences.some(p => p.placeholder.test(fold(decode(line)))));
  const scan = (where, text) => {
    const lines = text.split(/\r?\n|\r/), per = lines.map(line => lineHits(line, o));
    per.forEach((hits, i) => { for (const h of hits) out.push(`${where}:${i + 1}: ${h}`); });
    // a string or a word that goes on to the next line, read joined (up to four lines in a row)
    for (let i = 0; i + 1 < lines.length; i++) {
      let both = lines[i];
      const seen = new Set(per[i]);
      for (let j = i + 1; j < lines.length && j < i + 4; j++) {
        both = joinedLines(both, lines[j]);
        if (both === null) break;
        for (const h of per[j]) seen.add(h);
        for (const h of lineHits(both, o)) if (!seen.has(h)) { seen.add(h); out.push(`${where}:${i + 1}-${j + 1}: ${h} (the lines read as one)`); }
      }
    }
    // a sentence over several lines: the private material's placeholder said to be made of a fibre
    if (o.sentences.length) for (const [s, e, sentence] of sentencesOver(lines, near)) {
      const seen = new Set(per.slice(s, e + 1).flat());
      for (const h of lineHits(sentence, { ...o, rules: [], anyRule: null, isWord: null, digests: [], patterns: o.sentences })) if (!seen.has(h)) out.push(`${where}:${s + 1}-${e + 1}: ${h} (a sentence over these lines)`);
    }
    // the items of a list under a heading or a label that holds the placeholder
    if (o.sentences.length) for (const [s, e, said] of itemsUnder(lines, near)) {
      const seen = new Set([...per[s], ...per[e]]);
      for (const h of lineHits(said, { ...o, rules: [], anyRule: null, isWord: null, digests: [], patterns: o.sentences })) if (!seen.has(h)) out.push(`${where}:${s + 1}-${e + 1}: ${h} (a label and an item of its list)`);
    }
    // a list of character codes over several lines, read as the text it gives (rules and patterns where it reads as text)
    if (/\d[\s,;]*[\r\n]/.test(text)) for (const m of text.matchAll(CODES_OVER_LINES)) {
      if (!/[\r\n]/.test(m[0])) continue;
      for (const x of decodedRun('char codes', m[0])) for (const h of lineHits(x.text, x.isText ? o : { ...o, rules: [], anyRule: null, isWord: null, patterns: [] })) {
        const first = text.slice(0, m.index).split(/\r?\n|\r/).length;
        out.push(`${where}:${first}-${first + m[0].split(/\r?\n|\r/).length - 1}: ${h} (character codes over these lines)`);
      }
    }
    // a hex dump (xxd, hexdump -C, byte pairs) or base64 wrapped over several lines (MIME's lines of 76), read joined
    for (const [first, last, kind, run] of wrappedRuns(lines)) for (const x of decodedRun(kind, run)) for (const h of lineHits(x.text, x.isText ? o : { ...o, rules: [], anyRule: null, isWord: null, patterns: [] }))
      out.push(`${where}:${first + 1}-${last + 1}: ${h} (${kind} over these lines)`);
    // the digest written over several lines
    if (o.digests.length && !per.flat().some(h => h.startsWith('the digest of')) && digestOverLines(text, o.digests)) out.push(`${where}: the digest of a name known by its digest, over several lines: ${HIDDEN}`);
  };
  for (const { path, data } of files) {
    const where = shownPath(path, o);
    for (const h of lineHits(path, o)) out.push(`${where} (its path): ${h}`);
    if (isArchive(path, data) && !o.archivesAllowed.some(a => a.path === path && a.sha256 === sha(data)))
      out.push(`${where}: an archive or an office file: its contents are compressed and not read (refused unless the guard's ARCHIVES_ALLOWED names it with the SHA-256 of its bytes)`);
    if (!data.includes(0)) { scan(where, data.toString('utf8').replace(/^\uFEFF/, '')); continue; }
    // a text file with a NUL byte would go out unredacted (the sync redacts text only) and be read only as bytes: refused
    if (!BINARY.test(path)) out.push(`${where}: a NUL byte in a file that is not a picture, font, archive or other binary: it goes out neither redacted nor read as text`);
    for (const [at, run] of printable(data, Math.min(6, o.shortest))) for (const h of lineHits(run, o, run.length >= 6 ? true : 'short')) out.push(`${where} (byte ${at}): ${h}`);
  }
  if (message) scan('the commit message', message);
  return out;
}

// where a sentence starts: the start of a text or a line (after comment or list marks), or after . ! ? and a space,
// an opening bracket or quote allowed in between
const SENTENCE = /(?:^|[\r\n]|[.!?…][)\]"'»”’]*\s)[\t ]*(?:(?:\/\/+|\/\*+|\*+|#+|[-+>•]|<!--|\d+[.)])[\t ]*)?[(\["'«“‘]?[\t \u00a0]*$/u;
/** The redaction of the rules of scripts/public/redact.json (`replace`: [{ pattern, as, case }]), as a function of a text.
 * Each match becomes `as`, its $1…$99, $<name>, $& and $$ read from the match in its text (a rule's lookarounds see the
 * text around it), in the case of the match (« Xx… » gives « Yy… », « XX… » gives « YY… »); with "case": "sentence", as
 * written inside a sentence (« from X » gives « from the supplier »), with a capital where a sentence starts, and in
 * capitals when the match is. */
export function redactor(replace) {
  const rules = replace.map((r, i) => ({ re: patternOf(r, i, 'giu'), as: String(r.as), sentence: r.case === 'sentence' }));
  const upper = found => /^\p{Lu}{2}/u.test(found), capital = by => by.slice(0, 1).toUpperCase() + by.slice(1);
  const starts = (text, at) => SENTENCE.test((at > 200 ? 'x' : '') + text.slice(Math.max(0, at - 200), at));
  const expand = (as, m, groups, named) => as.replace(/\$(?:(\$)|(&)|<([^>]*)>|(\d)(\d)?)/g, (all, dollar, amp, name, d1, d2) => {
    if (dollar) return '$';
    if (amp) return m;
    if (name !== undefined) return named ? named[name] ?? '' : all;
    const two = d2 === undefined ? 0 : Number(d1 + d2), one = Number(d1);
    if (two && two <= groups.length) return groups[two - 1] ?? '';
    return one && one <= groups.length ? (groups[one - 1] ?? '') + (d2 ?? '') : all;
  });
  return text => rules.reduce((t, r) => t.replace(r.re, (m, ...rest) => {
    const named = typeof rest[rest.length - 1] === 'object' ? rest.pop() : undefined, whole = rest.pop(), at = rest.pop();
    const by = expand(r.as, m, rest, named);
    if (r.sentence) return upper(m) ? by.toUpperCase() : starts(whole, at) ? capital(by) : by;
    return upper(m) ? by.toUpperCase() : /^\p{Lu}/u.test(m) ? capital(by) : by;
  }), text);
}

const HEX64 = /^[0-9a-f]{64}$/;
/** The pattern of a rule of the list as a RegExp; a pattern that is not one stops the mirror with an error that names the
 * rule by its place and never prints it (a pattern holds a private word). */
function patternOf(rule, i, flags) {
  try { return new RegExp(rule.pattern, flags); } catch { throw Error(`scripts/public/redact.json: the pattern of rule ${i + 1} is not a valid regular expression (not printed: it holds a private word)`); }
}
/** What the guard looks for in a public copy (the options of findPrivate), from the private repository's list
 * (scripts/public/redact.json: its `replace` rules, those of the private material marked "kind": "material", and its
 * `digests`) and its own patterns (`words`: PRIVATE_WORDS and PAIRED of src/worker/private-words.ts, isPrivateWord of
 * src/worker/private-material.ts). It throws, so nothing is mirrored, when the list gives no digest or one that is not
 * well formed (a whole length, the SHA-256 of the name and of the name backwards in lower-case hex), when no rule gives
 * the private material's placeholder, or when a private pattern is missing. */
export function guardOf(list, words) {
  const digests = list?.digests, rules = list?.replace;
  if (!Array.isArray(digests) || !digests.length || !digests.every(d => Number.isInteger(d?.length) && d.length > 0 && HEX64.test(d.sha256) && HEX64.test(d.reversed)))
    throw Error('scripts/public/redact.json gives no well-formed digest (a length, sha256 and reversed in lower-case hex): no mirror without the names known by their digest');
  if (!Array.isArray(rules) || !rules.length) throw Error('scripts/public/redact.json gives no rule: no mirror without the list of private words');
  const composition = compositionOf(rules.filter(r => r.kind === 'material').map(r => String(r.as)));
  if (!composition.length) throw Error('scripts/public/redact.json marks no rule of the private material ("kind": "material"): no mirror without its placeholder');
  if (!(words?.PRIVATE_WORDS instanceof RegExp) || !(words.PAIRED instanceof RegExp) || typeof words.isPrivateWord !== 'function')
    throw Error('the private material\'s own patterns are missing: no mirror without them');
  return {
    rules: rules.map((r, i) => patternOf(r, i, 'iu')),
    patterns: [{ why: 'the private material', re: words.PRIVATE_WORDS }, { why: 'the private material as a composition', re: words.PAIRED }, ...composition, ...AI_CREDIT],
    isWord: words.isPrivateWord,
    digests: digests.map(({ length, sha256, reversed }) => ({ length, sha256, reversed })),
  };
}
