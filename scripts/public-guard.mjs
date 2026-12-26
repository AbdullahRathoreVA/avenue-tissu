// What scripts/sync-public.mjs checks in a public copy before it is written out or pushed (23 Dec 2026). It reads each line
// of every text file, every path and the commit message in these forms, and in no other: as written; decoded (\x, \u and
// octal escapes, numeric HTML entities and the named ones of accented letters, URL escapes, String.fromCharCode lists of
// numbers, strings joined with +); as a pattern (groups opened, classes and optional parts taken out; once more with each
// class read as its first letter); backwards; the runs of base64 it holds that decode to text; each of them folded too (no
// accents, zero-width characters or look-alike letters, lower case). A binary file is read as its runs of printable ASCII
// (one byte or two per character), as written and folded. In those readings it looks for: the words and patterns given by
// the private repository at run time (its redaction rules, its own patterns, the shop's test of a typed word); a name given
// only as a SHA-256 digest, by hashing every run of letters of its length (letters spelled one at a time too); that digest
// itself, as hex in either case (also with separators) or as base64 of its bytes; and the patterns the mirror adds, such as
// an AI credit (AI_CREDIT below). Anything written another way (split over two lines, as decimal byte values, another
// hash, compressed or encrypted) is not read. A hit names the file and line and masks the word.
import { createHash } from 'node:crypto';

const ZERO_WIDTH = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/gu;
// letters drawn like Latin ones (fullwidth and other compatibility forms are folded by NFKD)
const LOOKALIKE = { а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ї: 'i', ј: 'j', ѕ: 's', ӏ: 'l', ԁ: 'd', ԛ: 'q', ԝ: 'w', α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ı: 'i', ł: 'l', ø: 'o', đ: 'd', ð: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };
const LOOKS = new RegExp(`[${Object.keys(LOOKALIKE).join('')}]`, 'gu');
/** Lower case, without accents, zero-width characters or look-alike letters. */
export const fold = s => /^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : s.normalize('NFKD').replace(/\p{M}/gu, '').replace(ZERO_WIDTH, '').toLowerCase().replace(LOOKS, c => LOOKALIKE[c]);

const char = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
const LIGATURES = { szlig: 'ss', aelig: 'ae', oelig: 'oe' };
/** The text a line spells once its escapes, entities, URL escapes, char-code lists and joined strings are undone. */
export function decode(s) {
  return s
    .replace(/(['"`])\s*\+\s*\1/g, '')
    .replace(/String\.from(?:CharCode|CodePoint)\(([^)]*)\)/g, (m, list) => { const ns = list.split(',').map(x => Number(x.trim())); return ns.length && ns.every(Number.isInteger) ? ns.map(char).join('') : m; })
    .replace(/\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})|\\([0-3][0-7]{2})/gi, (_m, a, b, c, o) => char(o ? parseInt(o, 8) : parseInt(a || b || c, 16)))
    .replace(/&#x([0-9a-f]{1,6});?|&#(\d{1,7});?/gi, (_m, h, d) => char(h ? parseInt(h, 16) : Number(d)))
    .replace(/&([a-z])(?:acute|grave|circ|uml|tilde|cedil|ring|slash|caron|breve|macr|ogon|dot);/gi, '$1')
    .replace(/&(szlig|aelig|oelig);/gi, (_m, n) => LIGATURES[n.toLowerCase()])
    .replace(/(?:%[0-9a-f]{2})+/gi, m => { try { return decodeURIComponent(m); } catch { return m.replace(/%([0-9a-f]{2})/gi, (_x, h) => String.fromCharCode(parseInt(h, 16))); } })
    .replace(/\\(.)/g, '$1');
}

/** What base64 runs of a line decode to, when that reads as text. */
function base64(s) {
  const out = [];
  for (const t of s.match(/[A-Za-z0-9+/_-]{8,}={0,2}/g) || []) {
    const x = Buffer.from(t.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const readable = x.match(/[\p{L}\p{N}\p{P}\p{S}\s]/gu)?.length || 0;
    if (x.length >= 4 && readable >= x.length * 0.9) out.push(x);
  }
  return out;
}

/** A pattern read as the words it matches (as tests/public-files.test.ts P7 reads one): groups opened plainly, classes and
 * optional parts taken out, then its syntax. Plain text keeps its words. */
export const asWords = s => s.replace(/\(\?(?:[:=!]|<[=!])/g, '(').replace(/\\[sSbBdDwW]/g, '').replace(/\[(?:\\.|[^\]\\])*\][?*]?/g, '')
  .replace(/(?:\\.|[^\\()|])\?/g, '').replace(/[()^$+*?]|\{\d+(?:,\d*)?\}/g, '');
/** The same with each class read as its first letter (« q[u1]i » as « qui »; a negated class matches no given letter). */
const asLetters = s => asWords(s.replace(/\[(\^?)((?:\\.|[^\]\\])*)\]/g, (_m, not, body) => not ? '' : body.match(/^\\?(.)/su)?.[1] ?? ''));
/** A call's parenthesis keeps the words apart when a line is read as a pattern (« show(item » is two words, not « showitem »). */
const callsApart = s => s.replace(/(?<=[\p{L}\p{N}_$])\(/gu, ' ');

/** Every way to read a line, each text once: as written, decoded, as a pattern, backwards and base64 (of the line as
 * written and decoded), each as it is and folded. */
export function readings(line) {
  const d = decode(line), all = [['as written', line], ['decoded', d], ['as a pattern', decode(asWords(callsApart(line)))], ['as a pattern, classes as letters', decode(asLetters(callsApart(line)))], ['backwards', [...d].reverse().join('')], ...[...new Set([...base64(line), ...(d === line ? [] : base64(d))])].map(x => ['base64', x])];
  const seen = new Set();
  return all.flatMap(([kind, text]) => { const f = fold(text); return f === text ? [[kind, text]] : [[kind, text], [kind + ', folded', f]]; })
    .filter(([, text]) => !seen.has(text) && seen.add(text));
}

const hashed = new Map(), checked = new Map();
const sha = s => createHash('sha256').update(s).digest('hex');
/** The letters of `text` (folded; one text or several) that make a name of `digests` ([{ length, sha256, reversed }]), or
 * null: inside a word, or spelled out one letter at a time (« q u i… », « q-u-i… », ['q', 'u', 'i', …]). */
export function digestHit(text, digests) {
  const key = digests.map(d => d.length + d.sha256 + d.reversed).join(), runs = new Set();
  let known = checked.get(key);
  if (!known) checked.set(key, known = new Map());
  for (const one of Array.isArray(text) ? text : [text]) {
    const f = fold(one);
    for (const run of f.split(/[^\p{L}]+/u)) runs.add(run);
    for (const m of f.matchAll(/(?<!\p{L})(?:\p{L}[^\p{L}\p{N}]{1,4}){2,}\p{L}(?!\p{L})/gu)) runs.add(m[0].replace(/[^\p{L}]+/gu, ''));
  }
  for (const run of runs) {
    let found = known.get(run);
    if (found === undefined) {
      found = null;
      for (const { length, sha256, reversed } of digests) for (let i = 0; !found && i + length <= run.length; i++) {
        const w = run.slice(i, i + length);
        let h = hashed.get(w);
        if (h === undefined) { h = sha(w); hashed.set(w, h); }
        if (h === sha256 || h === reversed) found = w;
      }
      known.set(run, found);
    }
    if (found) return found;
  }
  return null;
}

/** How a digest can be written that the guard reads: its hex in lower case, and the base64 (standard and URL-safe) of its
 * bytes at each of the three alignments a longer base64 text can give them (the characters made of its bits alone). */
const digestForms = hex => {
  const bytes = Buffer.from(hex, 'hex'), b64 = [];
  for (let k = 0; k < 3; k++) {
    const core = Buffer.concat([Buffer.alloc(k), bytes]).toString('base64').slice(Math.ceil(8 * k / 6), Math.floor(8 * (k + bytes.length) / 6));
    b64.push(core, core.replace(/\+/g, '-').replace(/\//g, '_'));
  }
  return { hex: hex.toLowerCase(), b64: [...new Set(b64)] };
};
const forms = new Map();
/** The digest of `digests` ([{ sha256, reversed }]) that one of `texts` holds, or null: its hex in either case, also with
 * separators or 0x prefixes between the digits (the hex digits of a text read alone), or its bytes in base64. */
export function digestWritten(texts, digests) {
  const all = [];
  for (const d of digests) for (const hex of [d.sha256, d.reversed]) {
    if (!/^[0-9a-f]{64}$/i.test(hex || '')) continue;
    let f = forms.get(hex);
    if (!f) forms.set(hex, f = digestForms(hex));
    all.push(f);
  }
  if (!all.length) return null;
  for (const t of texts) {
    const low = t.toLowerCase(), digits = low.replace(/0x/g, '').replace(/[^0-9a-f]+/g, '');
    for (const f of all) if (digits.includes(f.hex) || f.b64.some(b => t.includes(b))) return f.hex;
  }
  return null;
}

/** A credit to an AI (the owner's rule: his repositories never credit Claude or any AI): written, applied or generated by
 * Claude, a Claude model named with its version, a co-author line. The names crawlers give themselves (ClaudeBot,
 * Claude-User, anthropic-ai in the robots and llms rules) are not credits and pass. */
export const AI_CREDIT = [
  { why: 'an AI credit', re: /\b(?:written|applied|generated|created|made|authored)\s+(?:by|with)\s+\[?claude\b/i },
  { why: 'an AI credit (a model and its version)', re: /\bclaude[\s-]+(?:opus|fable|sonnet|haiku)[\s-]*v?\d|\bclaude-\d+(?:[.-]\d+)*-(?:opus|sonnet|haiku)\b/i },
  { why: 'an AI credit (a co-author line)', re: /\bco-authored-by(?::\s*|\s+)\[?claude\b/i },
];

/** A word as a hit prints it: its first 3 letters (1 of a shorter word), then asterisks. */
export const mask = w => { const shown = w.length >= 5 ? 3 : 1; return w.slice(0, shown) + '*'.repeat(Math.min(Math.max(w.length - shown, 2), 12)); };

const typed = new WeakMap();
/** The shop's own test of a typed word, remembered per word. */
const takesFor = (isWord, w) => {
  let known = typed.get(isWord);
  if (!known) typed.set(isWord, known = new Map());
  let v = known.get(w);
  if (v === undefined) { v = !!isWord(w); known.set(w, v); }
  return v;
};

/** Everything private in one line of text, as « why (reading): masked word ». `o` as for findPrivate. `bytes`: a run of
 * printable characters out of a binary file, read only as written and folded (random bytes spell short words in time). */
export function lineHits(line, o, bytes = false) {
  const hits = [], add = (why, kind, w) => hits.push(`${why} (${kind}): ${mask(w)}`);
  const all = bytes ? [['as written', line], ['folded', fold(line)]] : readings(line), tried = new Set();
  let typedHit = false;
  for (const [kind, text] of all) {
    const backwards = kind.startsWith('backwards');
    if (!backwards && (!o.anyRule || o.anyRule.test(text))) for (const r of o.rules) { const m = r.exec(text); if (m) add('a word of the redaction list', kind, m[0]); }
    for (const { why, re } of o.patterns) { const m = re.exec(text); if (m) add(why, kind, m[0]); }
    if (o.isWord && !backwards && !typedHit) {
      // the shop's own test of what staff type, on every word and every two words of one phrase (« Privmat. », « priv mat »)
      for (const phrase of text.split(/[^\p{L}\p{N}.\-\s]+/u)) {
        const words = phrase.split(/\s+/u).filter(Boolean);
        for (const w of [...words, ...words.slice(1).map((x, i) => `${words[i]} ${x}`)]) {
          if (tried.has(w)) continue;
          tried.add(w);
          if (takesFor(o.isWord, w)) { add('a word the shop takes for a private one', kind, w); typedHit = true; break; }
        }
        if (typedHit) break;
      }
    }
  }
  if (o.digests.length) {
    // every reading but the folded ones (folded here) and backwards (the digest of the name backwards is given)
    const w = digestHit(all.filter(([kind]) => !kind.includes('folded') && !kind.startsWith('backwards')).map(([, text]) => text), o.digests);
    if (w) hits.push(`a name known by its digest: ${mask(w)}`);
    // and the digest itself, in every reading
    const d = digestWritten(all.map(([, text]) => text), o.digests);
    if (d) hits.push(`the digest of a name known by its digest: ${mask(d)}`);
  }
  return [...new Set(hits)];
}

/** The text a binary file holds: runs of printable ASCII, one byte each or two (UTF-16). Compressed data is random bytes,
 * and random bytes read as latin1 and folded spell any short word in time. */
const printable = data => {
  const s = data.toString('latin1'), out = [];
  for (const m of s.matchAll(/[\x20-\x7e]{6,}/g)) out.push([m.index, m[0]]);
  for (const m of s.matchAll(/(?:[\x20-\x7e]\x00){6,}|(?:\x00[\x20-\x7e]){6,}/g)) out.push([m.index, m[0].replace(/\x00/g, '')]);
  return out;
};

/** Every place a private word is left: in `files` ([{ path, data }]: their paths and contents) and in `message`. Options:
 * rules (RegExp[]: the redaction list), patterns ([{ why, re }]), isWord (the shop's test of a typed word), digests
 * ([{ length, sha256, reversed }]). Each hit reads « where:line: why (reading): masked word ». */
export function findPrivate({ files = [], message = '', ...given }) {
  const once = re => new RegExp(re.source, re.flags.replace(/[gy]/g, '')), out = [];
  const o = { isWord: given.isWord, digests: given.digests || [], rules: (given.rules || []).map(once), patterns: (given.patterns || []).map(p => ({ why: p.why, re: once(p.re) })) };
  // one test for the whole list first (a hit is rare), then the rule that matched
  o.anyRule = o.rules.length && o.rules.every(r => r.flags === o.rules[0].flags) ? new RegExp(o.rules.map(r => `(?:${r.source})`).join('|'), o.rules[0].flags) : null;
  const scan = (where, text) => text.split(/\r?\n|\r/).forEach((line, i) => { for (const h of lineHits(line, o)) out.push(`${where}:${i + 1}: ${h}`); });
  for (const { path, data } of files) {
    for (const h of lineHits(path, o)) out.push(`${path} (its path): ${h}`);
    if (!data.includes(0)) scan(path, data.toString('utf8').replace(/^\uFEFF/, ''));
    else for (const [at, run] of printable(data)) for (const h of lineHits(run, o, true)) out.push(`${path} (byte ${at}): ${h}`);
  }
  if (message) scan('the commit message', message);
  return out;
}
