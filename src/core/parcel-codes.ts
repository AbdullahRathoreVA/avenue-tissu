// What a hand-over scan can be, read from the text a barcode scanner types:
// - our own order code, printed as a Code 128 barcode on our address label (LN-2612-0188, a suffix when the demo
//   numbering collided: LN-2612-0188-2, or TEST-hhmmss for a test order);
// - a Colissimo parcel number, 13 characters: product code (1 digit + 1 letter or digit) + 10 digits + check digit;
// - the Colissimo GeoLabel barcode, 28 characters: % + 7-digit destination postcode + "11" + product code + 10 digits
//   + 3-digit service code + 3-digit ISO country code (La Poste, « note format GeoLabel national » 2.1);
// - an international (UPU S10) number: 2 letters + 8 digits + check digit + 2-letter country, e.g. CP123456785FR.
// A USB scanner types what it reads like a keyboard. Set to a US keyboard on a French AZERTY computer, the digits come
// out as &é"'(-è_çà: such a text is turned back into what was printed, and the page says how to fix the scanner.

export type Scan =
  | { kind: 'order'; code: string; garbled: boolean }
  | { kind: 'carrier'; tracking: string; product: string; source: 'id13' | 'geolabel' | 's10'; postcode?: string; service?: string; country?: string; garbled: boolean }
  | { kind: 'unknown'; text: string; reason: 'empty' | 'check' | 'format'; garbled: boolean };

/** Characters a US-keyboard scanner produces on a French AZERTY computer, and what was printed. */
const AZERTY: Record<string, string> = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0', ')': '-', Q: 'A', A: 'Q', W: 'Z', Z: 'W', q: 'a', a: 'q', w: 'z', z: 'w', '?': 'M', ',': 'm' };
const GARBLED = /[&é"'(è_çà)]/;

/** The check digit of a Colissimo parcel number, from its 10 digits: from the right, digits in even rank (the key is
 * rank 1) count three times, the others once; the key brings the sum to the next ten (10 → 0). */
export function colissimoKey(ten: string): number {
  if (!/^\d{10}$/.test(ten)) throw new Error('10 digits expected');
  let sum = 0;
  for (let i = 0; i < 10; i++) { const d = ten.charCodeAt(9 - i) - 48; sum += i % 2 === 0 ? d * 3 : d; }
  return (10 - (sum % 10)) % 10;
}
/** UPU S10 check digit of the 8 serial digits (weights 8 6 4 2 3 5 9 7, modulo 11; 10 → 0, 11 → 5). */
export function s10Key(eight: string): number {
  if (!/^\d{8}$/.test(eight)) throw new Error('8 digits expected');
  const w = [8, 6, 4, 2, 3, 5, 9, 7];
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += (eight.charCodeAt(i) - 48) * w[i];
  const k = 11 - (sum % 11);
  return k === 10 ? 0 : k === 11 ? 5 : k;
}

const ORDER = /^(?:[A-Z]{2,4}-\d{4}-\d{3,6}(?:-\d{1,3})?|TEST-\d{6})$/;
/** Read one scan (whatever the scanner typed, Enter excluded). */
export function parseScan(raw: string): Scan {
  let s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/^\][A-Za-z]\d/, '');
  const garbled = GARBLED.test(s);
  if (garbled) {
    s = [...s].map(c => AZERTY[c] ?? c).join('');
    // the leading % of a GeoLabel comes out as 5 (shift + the "5" key)
    if (/^5\d{7}11/.test(s) && s.length === 28) s = `%${s.slice(1)}`;
  }
  s = s.replace(/\s+/g, '').toUpperCase();
  if (!s) return { kind: 'unknown', text: '', reason: 'empty', garbled };
  if (ORDER.test(s)) return { kind: 'order', code: s, garbled };
  let m = /^%(\d{7})11(\d[A-Z0-9])(\d{10})(\d{3})(\d{3})$/.exec(s);
  if (m) return { kind: 'carrier', tracking: `${m[2]}${m[3]}${colissimoKey(m[3])}`, product: m[2], source: 'geolabel', postcode: m[1].replace(/^0{2}/, ''), service: m[4], country: m[5], garbled };
  m = /^(\d[A-Z0-9])(\d{10})(\d)$/.exec(s);
  if (m) return colissimoKey(m[2]) === Number(m[3]) ? { kind: 'carrier', tracking: s, product: m[1], source: 'id13', garbled } : { kind: 'unknown', text: s, reason: 'check', garbled };
  m = /^([A-Z]{2})(\d{8})(\d)([A-Z]{2})$/.exec(s);
  if (m) return s10Key(m[2]) === Number(m[3]) ? { kind: 'carrier', tracking: s, product: m[1], source: 's10', country: m[4], garbled } : { kind: 'unknown', text: s, reason: 'check', garbled };
  return { kind: 'unknown', text: s.slice(0, 40), reason: 'format', garbled };
}
/** A tracking number typed by hand in the back office (same rules as a scan). */
export function cleanTracking(raw: string): string | null {
  const r = parseScan(raw);
  return r.kind === 'carrier' ? r.tracking : null;
}
/** True for a Colissimo parcel number: the 13-character French number, or an international parcel number (UPU S10 « C »
 * series) given by La Poste in France. A registered letter, an EMS item or another post's number is not. */
export function isColissimo(tracking: string | null | undefined): boolean {
  const r = parseScan(String(tracking ?? ''));
  return r.kind === 'carrier' && (r.source !== 's10' || (r.product.startsWith('C') && r.country === 'FR'));
}
/** La Poste's public tracking page for a number (Colissimo and La Poste items). */
export const laPosteUrl = (tracking: string) => `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(tracking)}`;
