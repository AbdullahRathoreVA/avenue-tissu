// Colissimo labels bought by file on La Poste Expéditions Pro (app.expeditions-pro.laposte.fr › Envoi par fichier):
// the shop has an Expéditions Pro account but no API contract, so the back office writes the platform's own import
// file, one row per parcel waiting for its label; the team drops it on the import page, checks it, picks the
// Colissimo offer and pays there, then prints the labels. Nothing is bought from here and no paid service is called.
// Format (the platform's template, read 2 December 2026): UTF-8 without BOM, comma-separated, every field in double
// quotes, LF line ends, the 20 columns below in this order; weights in kg and values in euros with a decimal point,
// sizes in cm. An empty pickup point with a relay offer lets the platform choose the point nearest the address.
// Pure functions (no I/O), shared by the Worker and the tests.

export const EXPEDITIONS_COLUMNS = [
  'recipient_first_name', 'recipient_last_name', 'recipient_company', 'recipient_address_line_1', 'recipient_address_line_2',
  'recipient_postal_code', 'recipient_city', 'recipient_country_iso_code', 'recipient_additional_information', 'recipient_phone',
  'recipient_email', 'recipient_proximity_point', 'content_detailed_description', 'content_category_code', 'package_1_weight',
  'package_1_length', 'package_1_width', 'package_1_height', 'package_1_value', 'external_reference',
] as const;

/** Package sizes in cm [length, width, height]: folded fabric travels in a padded bag up to `boxFromGrams`, in a box
 * above it (never rolled in a tube: the platform bills odd shapes as non-mechanisable, about 6.50 € more). */
export interface ExpeditionsSettings { category: string; bag: [number, number, number]; box: [number, number, number]; boxFromGrams: number }
export const DEFAULT_EXPEDITIONS: ExpeditionsSettings = { category: '', bag: [30, 25, 3], box: [30, 25, 10], boxFromGrams: 1000 };

const size = (v: unknown, d: number) => { const n = Math.round(Number(v)); return Number.isInteger(n) && n >= 1 && n <= 200 ? n : d; };
const dims = (v: unknown, d: [number, number, number]): [number, number, number] => (Array.isArray(v) ? [size(v[0], d[0]), size(v[1], d[1]), size(v[2], d[2])] : d);
/** The owner's settings, every value checked; the category is the platform's content code (letters, digits, - and _). */
export function cleanExpeditions(v: unknown): ExpeditionsSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, from = Math.round(Number(o.boxFromGrams));
  return {
    category: String(o.category ?? '').trim().slice(0, 40).replace(/[^\w-]/g, ''),
    bag: dims(o.bag, DEFAULT_EXPEDITIONS.bag),
    box: dims(o.box, DEFAULT_EXPEDITIONS.box),
    boxFromGrams: Number.isInteger(from) && from >= 100 && from <= 30_000 ? from : DEFAULT_EXPEDITIONS.boxFromGrams,
  };
}
export const packageFor = (grams: number, s: ExpeditionsSettings) => (grams > s.boxFromGrams ? s.box : s.bag);

/** First and last name from a full name typed in one field (older parcels): the last word is the surname. */
export function splitName(full: string): { first: string; last: string } {
  const words = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { first: '', last: words[0] || '' };
  return { first: words.slice(0, -1).join(' '), last: words[words.length - 1] };
}
/** A phone number as the platform reads it: digits, with the leading + of an international number. */
export const phoneOf = (s: string) => { const t = String(s ?? '').trim(); return `${t.startsWith('+') ? '+' : ''}${t.replace(/\D/g, '')}`; };

export interface ExpeditionsParcel {
  first: string; last: string; line1: string; line2?: string; postcode: string; city: string; country: string; info?: string;
  phone: string; email: string; description: string; grams: number; valueMinor: number; reference: string;
}
/** A field in quotes: line breaks and tabs become spaces, quotes are doubled, and a leading = + - or @ (a spreadsheet
 * formula when the file is opened in Excel to check it) is dropped; `raw` keeps it (a phone number's +). */
export function csvField(v: unknown, raw = false): string {
  const s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  return `"${(raw ? s : s.replace(/^[=+\-@\s]+/, '')).replace(/"/g, '""')}"`;
}
const kg = (g: number) => (Math.max(1, Math.round(g)) / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
const euros = (minor: number) => (Math.max(0, Math.round(minor)) / 100).toFixed(2);
const PHONE = EXPEDITIONS_COLUMNS.indexOf('recipient_phone');
/** The import file: the header row, then one row per parcel. */
export function expeditionsCsv(parcels: ExpeditionsParcel[], s: ExpeditionsSettings): string {
  const rows = parcels.map(p => {
    const [l, w, h] = packageFor(p.grams, s);
    return [p.first, p.last, '', p.line1, p.line2 || '', p.postcode, p.city, p.country.toUpperCase(), p.info || '', phoneOf(p.phone), p.email,
      '', p.description, s.category, kg(p.grams), l, w, h, euros(p.valueMinor), p.reference].map((v, i) => csvField(v, i === PHONE)).join(',');
  });
  return `${[EXPEDITIONS_COLUMNS.map(c => csvField(c)).join(','), ...rows].join('\n')}\n`;
}
/** What the platform will refuse or ask for, so the team fixes it before the import. */
export function expeditionsGaps(parcels: ExpeditionsParcel[], s: ExpeditionsSettings) {
  return {
    category: !s.category,
    phone: parcels.filter(p => phoneOf(p.phone).replace('+', '').length < 8).map(p => p.reference),
    email: parcels.filter(p => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)).map(p => p.reference),
    name: parcels.filter(p => !p.first || !p.last).map(p => p.reference),
  };
}
