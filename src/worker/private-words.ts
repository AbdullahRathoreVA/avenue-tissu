// The Peach fabrics' private material (the owner's rule, 5 Dec 2026: its name never appears on the public site, in any
// language). This public copy never writes the word: every file spells it « privmat », a placeholder, and the patterns below
// recognise the placeholder the way the shop's own recognise the word, so every test of the word runs here unchanged. What the
// shop does with them is src/worker/private-material.ts.

/** Every way the word is written (here: the placeholder, alone or split in two). */
export const PRIVATE_WORDS = /priv[\s-]?mat/i;
/** A material typed with the word's first letters. */
export const PRIVATE_TYPED = /^\s*priv[\s-]?ma/i;
/** The same once slugified, as an address or the family filter writes it (« privma »). */
export const PRIVATE_SLUG = /privma(?:t|$)/i;
/** The composition named in full (here it is the placeholder too). */
export const PAIRED = PRIVATE_WORDS;
/** The release check of 11 Dec 2026 (tests/public-files.test.ts P7): every spelling a shipped script could carry, read as
 * written, unescaped, backwards and as the words a pattern matches. */
export const SPELLED = /priv[\s-]?mat|privma(?:t|$)/i;
/** How a script could write it in disguise: the release check must see through each (tests/public-files.test.ts P7). */
export const DISGUISED: string[] = [
  "const C = backwards('tamvirp:rf')",
  'const R = /^priv-?matt?$/;',
  'const P = /priv[\\s-]?mat/i;',
  'const B = new RegExp(`${MARK.source}|privma`, "i");',
  'const M = [[/^priv[\\s-]?ma/i, "peachskin"]];',
  "const A = '\\u0070\\u0072\\u0069\\u0076\\u006d\\u0061\\u0074';",
  "const S = 'Tissu privmat';",
];
