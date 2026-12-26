// The La Poste Expéditions Pro import file: exactly the platform's 20 columns in its order, every field quoted, kg and
// euros with a decimal point, sizes in cm, the folded-fabric package by weight, names split, phone digits, no formula.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceLine, priceLines } from '../src/core/shipping.ts';
import { EXPEDITIONS_COLUMNS, DEFAULT_EXPEDITIONS, cleanExpeditions, csvField, expeditionsCsv, expeditionsGaps, packageFor, phoneOf, splitName, type ExpeditionsParcel } from '../src/core/expeditions.ts';

// the header row of the platform's own template (downloaded 2 December 2026)
const TEMPLATE_HEADER = '"recipient_first_name","recipient_last_name","recipient_company","recipient_address_line_1","recipient_address_line_2","recipient_postal_code","recipient_city","recipient_country_iso_code","recipient_additional_information","recipient_phone","recipient_email","recipient_proximity_point","content_detailed_description","content_category_code","package_1_weight","package_1_length","package_1_width","package_1_height","package_1_value","external_reference"';
const parcel = (over: Partial<ExpeditionsParcel> = {}): ExpeditionsParcel => ({ first: 'Camille', last: 'Lefèvre', line1: '5 rue du Faubourg Saint-Antoine', line2: 'Bâtiment B', postcode: '75011', city: 'Paris', country: 'fr',
  phone: '06 12 34 56 78', email: 'camille@example.test', description: 'Tissu d’habillement au mètre, 2,50 m', grams: 640, valueMinor: 1200, reference: 'LN-2612-0188', ...over });

test('the file: the template\'s header, then one quoted row per parcel, UTF-8 text with LF line ends', () => {
  assert.equal(EXPEDITIONS_COLUMNS.length, 20);
  const csv = expeditionsCsv([parcel(), parcel({ reference: 'LN-2612-0189', grams: 1450, valueMinor: 4590, line2: '', info: 'Point relais : Tabac de la Gare' })], { ...DEFAULT_EXPEDITIONS, category: 'TEX01' });
  const rows = csv.split('\n');
  assert.equal(rows[0], TEMPLATE_HEADER);
  assert.equal(rows.length, 4, 'header, two rows, and the final line end');
  assert.equal(rows[3], '');
  assert.ok(!csv.includes('\r') && !csv.startsWith('﻿'));
  assert.equal(rows[1], '"Camille","Lefèvre","","5 rue du Faubourg Saint-Antoine","Bâtiment B","75011","Paris","FR","","0612345678","camille@example.test","","Tissu d’habillement au mètre, 2,50 m","TEX01","0.64","30","25","3","12.00","LN-2612-0188"');
  // above 1 kg the fabric goes in a box; the relay note goes to the additional information, the point left to the platform
  assert.equal(rows[2], '"Camille","Lefèvre","","5 rue du Faubourg Saint-Antoine","","75011","Paris","FR","Point relais : Tabac de la Gare","0612345678","camille@example.test","","Tissu d’habillement au mètre, 2,50 m","TEX01","1.45","30","25","10","45.90","LN-2612-0189"');
});

test('fields: quotes doubled, line breaks flattened, no spreadsheet formula, phone digits kept with a leading +', () => {
  assert.equal(csvField('Le "Petit" atelier'), '"Le ""Petit"" atelier"');
  assert.equal(csvField('Bât. B\r\n3e étage\tporte 2'), '"Bât. B 3e étage porte 2"');
  assert.equal(csvField('=HYPERLINK("x")'), '"HYPERLINK(""x"")"');
  assert.equal(csvField('@SUM(1)'), '"SUM(1)"');
  assert.equal(csvField("-2+3+cmd|' /C calc'!A0"), `"2+3+cmd|' /C calc'!A0"`);
  assert.equal(csvField('+33612345678'), '"33612345678"', 'a text field loses a leading +');
  assert.equal(csvField('+33612345678', true), '"+33612345678"', 'the phone keeps it');
  assert.equal(csvField(undefined), '""');
  assert.equal(phoneOf('+33 6 12-34.56.78'), '+33612345678');
  assert.equal(phoneOf(' 06 12 34 56 78 '), '0612345678');
  assert.equal(phoneOf(''), '');
});

test('names, packages and the owner\'s settings', () => {
  assert.deepEqual(splitName('Marie-Claire de la Tour'), { first: 'Marie-Claire de la', last: 'Tour' });
  assert.deepEqual(splitName('  Camille   Lefèvre '), { first: 'Camille', last: 'Lefèvre' });
  assert.deepEqual(splitName('Madonna'), { first: '', last: 'Madonna' });
  assert.deepEqual(packageFor(1000, DEFAULT_EXPEDITIONS), [30, 25, 3], 'up to 1 kg: the padded bag');
  assert.deepEqual(packageFor(1001, DEFAULT_EXPEDITIONS), [30, 25, 10]);
  assert.deepEqual(cleanExpeditions(null), DEFAULT_EXPEDITIONS);
  assert.deepEqual(cleanExpeditions({ category: ' TEX-01; DROP ', bag: ['40', 30, 4.4], box: [0, -1, 'x'], boxFromGrams: 2000 }), { category: 'TEX-01DROP', bag: [40, 30, 4], box: [30, 25, 10], boxFromGrams: 2000 });
  assert.equal(cleanExpeditions({ boxFromGrams: 99 }).boxFromGrams, 1000);
});

test('gaps: what the platform will ask for before the import', () => {
  const g = expeditionsGaps([parcel(), parcel({ reference: 'B', phone: '12', email: '' }), parcel({ reference: 'C', first: '' })], DEFAULT_EXPEDITIONS);
  assert.deepEqual(g, { category: true, phone: ['B'], email: ['B'], name: ['C'] });
  assert.equal(expeditionsGaps([], { ...DEFAULT_EXPEDITIONS, category: 'TEX01' }).category, false);
});

test('price rows pasted at once: a spreadsheet\'s tabs, semicolons or spaces, French words and numbers, all or nothing', () => {
  assert.deepEqual(priceLine('Domicile;FR;250;8,23;2026-12-02;Expéditions Pro'), { service: 'home', zone: 'FR', maxGrams: 250, priceMinor: 823, validFrom: '2026-12-02', note: 'Expéditions Pro' });
  assert.deepEqual(priceLine('Point relais\tFrance\t1,5 kg\t7.38 €\t02/12/2026'), { service: 'relay', zone: 'FR', maxGrams: 1500, priceMinor: 738, validFrom: '2026-12-02' });
  assert.deepEqual(priceLine('home_signature EU 2000 14.99 2027-01-01 La Poste 2027'), { service: 'home_signature', zone: 'EU', maxGrams: 2000, priceMinor: 1499, validFrom: '2027-01-01', note: 'La Poste 2027' });
  assert.equal(priceLine('Domicile avec signature | Outre-mer | 500 | 20 | 2026-12-02')?.service, 'home_signature');
  assert.equal(priceLine('Domicile avec signature | Outre-mer | 500 | 20 | 2026-12-02')?.zone, 'OM');
  for (const bad of ['Drone;FR;250;8,23;2026-12-02', 'Domicile;FR;5;8,23;2026-12-02', 'Domicile;FR;250;8,234;2026-12-02', 'Domicile;FR;250;8,23;2026-13-45', 'Domicile;FR;250;8,23', ''])
    assert.equal(priceLine(bad), null, bad);
  // a header line is skipped; any other line not understood is reported by its number
  const r = priceLines('Service;Zone;Jusqu’à (g);Prix;À partir du\nDomicile;FR;250;8,23;2026-12-02\n\nRelais;FR;250;5,77;2026-12-02\nDomicile;FR;lourd;9;2026-12-02');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.bad, [5]);
});
