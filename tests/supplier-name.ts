// A name the shop never shows, known to the tests by its digest only. This public copy holds the digest of a made-up word,
// « vornixquel », so the tests that check a text never carries the name run here unchanged; the private repository holds
// the real one in this file and nowhere else. scripts/public-guard.mjs finds a name given this way by hashing every run of
// letters of its length.
import { digestHit } from '../scripts/public-guard.mjs';

export const SUPPLIER = {
  length: 10,
  sha256: 'dbcee2b5240ecc09220dd980a624ca993ad852d772d7168572e6d1cd90b3f9c4',
  reversed: '94e50d95bec44351968430076882f449e080cb85c95bd6c40f4865d39dc07430',
};

/** True when `text` carries the name: in any case, with or without accents, inside a word, spelled out one letter at a time,
 * or backwards. */
export const carriesSupplierName = (text: string): boolean => digestHit(text, [SUPPLIER]) !== null;
