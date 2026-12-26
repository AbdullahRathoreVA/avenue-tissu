// Carriers. Today the shop has no carrier contract with an API, so the active carrier is "manual": the workshop prints our
// own address label and box sticker (no postage), buys the Colissimo label by hand (La Poste Expéditions Pro by file,
// laposte.fr or the post office counter), and scans both at hand-over so the tracking number joins the order. Nothing
// here calls a paid service.
// A carrier adapter will later add: quote (prices), createLabel (a paid label: PDF or ZPL into the same print queue),
// relayPoints, track and parseWebhook. Colissimo's own web service needs a contract first (see docs/DELIVERY.md).
import type { Env } from '../chat.ts';

export interface CarrierStatus { connected: boolean; needs: string[]; note: string }
export interface Carrier { id: string; name: string; status(env: Env): CarrierStatus }

const manual: Carrier = {
  id: 'manual', name: 'Manual (our labels, carrier label bought by hand)',
  status: () => ({ connected: true, needs: [], note: 'Our address label and box sticker print here; buy the Colissimo label on laposte.fr or at the counter, then scan our label and the carrier label at hand-over to link the tracking number.' }),
};

// La Poste Expéditions Pro (the shop's account, 2 December 2026): the print station downloads the platform's import
// file of the parcels waiting for a label; the team imports it, picks the offer and pays on the platform itself.
const expeditions: Carrier = {
  id: 'expeditions', name: 'La Poste Expéditions Pro (labels bought by file)',
  status: () => ({ connected: true, needs: [], note: 'Print station › Download the file of new parcels, then on Expéditions Pro: Envoi par fichier › Importer, check, choose the Colissimo offer and pay there. Nothing is bought from the back office.' }),
};

const colissimo: Carrier = {
  id: 'colissimo', name: 'Colissimo web service (labels with postage)',
  status: (env) => {
    const e = env as Env & { COLISSIMO_CONTRACT?: string; COLISSIMO_PASSWORD?: string };
    const needs = [
      ...(e.COLISSIMO_CONTRACT ? [] : ['a Colissimo business contract (Facilité or Privilège), opened with the shop\'s SIRET, and its contract number as the Worker secret COLISSIMO_CONTRACT']),
      ...(e.COLISSIMO_PASSWORD ? [] : ['the web-service password from the Colissimo Box, as the Worker secret COLISSIMO_PASSWORD']),
      'the owner\'s written go-ahead before the first paid label (test labels are free until scanned)',
    ];
    return { connected: false, needs, note: 'Not connected: no label is bought and no Colissimo service is called.' };
  },
};

export const CARRIERS: Carrier[] = [manual, expeditions, colissimo];
