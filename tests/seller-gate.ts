// A made-up seller identity for the tests that exercise real payment (config/legal.ts paymentGate reads BRAND at each call).
// Each test file runs in its own process, so the change never reaches another file. Returns the function that undoes it.
import { BRAND } from '../src/config/brand.ts';

export function openPaymentGate(): () => void {
  const was = { legalName: BRAND.legalName, address: BRAND.address, siren: BRAND.siren, vatNumber: BRAND.vatNumber };
  Object.assign(BRAND, { legalName: 'Exemple Test SAS', address: '1 rue de l’Exemple, 75000 Paris', siren: '000000000', vatNumber: 'FR00000000000' });
  return () => { Object.assign(BRAND, was); };
}
