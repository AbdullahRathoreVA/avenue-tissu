// The legal small print of the shop's invoices (owner decision of 27 December 2026), in French, the binding text:
// the retention-of-title clause and no discount for early payment on every invoice; the late-payment terms only on a
// business invoice (Abdullah, 27 Dec: customers pay at order, so no penalty or 40 € line for them; shown only when the
// buyer gives a company name or a VAT number). The paid stamp reads « Facture acquittée le … · means ». The seller's
// identity rows are not written here: the company's name is refused by the repository's own guard (tests/supplier-name.ts),
// so that part of the decision waits for the owner (see the hand-over); nothing is invented meanwhile.

/** The two mentions every invoice carries, in this order. */
export const INVOICE_MENTIONS: readonly string[] = [
  'Clause de réserve de propriété : le transfert de propriété des biens vendus est suspendu jusqu’au paiement intégral du prix et de ses accessoires (articles 2367 et suivants du Code civil).',
  'Escompte pour règlement anticipé : néant.',
];
/** The late-payment terms a professional customer owes (art. L441-10 du Code de commerce): business invoices only. */
export const BUSINESS_MENTION =
  'Clients professionnels : tout retard de paiement donne lieu à une pénalité de retard égale à trois fois le taux d’intérêt légal et à une indemnité forfaitaire pour frais de recouvrement de 40 € (article L441-10 du Code de commerce).';
/** A business invoice: the buyer gave a company name or a VAT number. */
export const isBusinessBuyer = (b: { company?: string; vatId?: string }) => !!(b.company?.trim() || b.vatId?.trim());
/** The mentions an invoice prints: the two for everyone, plus the late-payment terms on a business invoice. */
export const invoiceMentions = (business: boolean): readonly string[] => business ? [...INVOICE_MENTIONS, BUSINESS_MENTION] : INVOICE_MENTIONS;

/** « Facture acquittée le 27 décembre 2026 · carte bancaire (Apple Pay) »: the day the money came, and how when known. */
export const acquitted = (dayText: string, means: string) => `Facture acquittée le ${dayText}${means ? ` · ${means}` : ''}`;
