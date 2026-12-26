// TV display links: https://<shop>/display/K7Q4-M2XP. Eight characters from an alphabet without look-alikes (no 0/O,
// 1/I/L, 2/Z, 5/S, 8/B, U/V), shown in two groups of four so they can be typed with a TV remote. 26^8 (about 2 x 10^11)
// possible links, checked only by the server, which also slows down wrong guesses. The same rules run in the TV page
// (src/client/screen.ts, written in ES5 for old TVs) and are tested to agree.
export const LINK_ALPHABET = '23456789ACDEFGHJKMNPQRTWXY';
export const LINK_LENGTH = 8;

/** A new random link code (rejection sampling, so every character is equally likely). */
export function newLinkCode(random: (n: number) => Uint8Array = n => crypto.getRandomValues(new Uint8Array(n))) {
  let out = '';
  const limit = 256 - (256 % LINK_ALPHABET.length);
  while (out.length < LINK_LENGTH) for (const b of random(16)) if (b < limit && out.length < LINK_LENGTH) out += LINK_ALPHABET[b % LINK_ALPHABET.length];
  return out;
}
/** The code from what was typed or pasted: case, dashes, spaces and trailing junk from chat apps are ignored. '' if not valid. */
export function normalizeLink(s: unknown) {
  const c = String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+$/, '').replace(/[\s-]+/g, '');
  return c.length === LINK_LENGTH && [...c].every(ch => LINK_ALPHABET.includes(ch)) ? c : '';
}
/** K7Q4M2XP -> K7Q4-M2XP */
export const groupLink = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export const displayUrl = (origin: string, code: string) => `${origin.replace(/\/$/, '')}/display/${groupLink(code)}`;
