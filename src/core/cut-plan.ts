// « Ma coupe » (round 1, 27 Dec 2026): the piece the shopper will receive, drawn flat to scale in the close view. Pure numbers
// only: the width of the fabric across, the length asked along, a tick at every whole metre. Past MAX_FLAT_CM the rest is
// said in words (« + 2 m pliés ») instead of being drawn too small to read. No motif ruler: the print's scale is not measured.

/** The longest length drawn flat, in cm; beyond it the rest is folded in words. */
export const MAX_FLAT_CM = 500;
export interface CutPlan {
  /** pixels per cm, the same along and across */ scale: number;
  /** the drawn piece, in px: along the length and across the width */ lengthPx: number; widthPx: number;
  /** a tick at each whole metre inside the drawing (1 m, 2 m ...), in px from the start */ ticks: number[];
  /** the length drawn and the whole metres left folded */ shownCm: number; foldedM: number;
}
/** Lays a cut of `cm` of a fabric `widthCm` wide in a box of `boxW` x `boxH` px (the length runs along boxW). */
export function lay(widthCm: number, cm: number, boxW: number, boxH: number): CutPlan {
  const w = Math.max(1, widthCm), len = Math.max(0, cm), shownCm = Math.min(len, MAX_FLAT_CM);
  const scale = Math.max(0, Math.min(boxW / Math.max(shownCm, 1), boxH / w));
  const ticks: number[] = [];
  for (let m = 100; m < shownCm; m += 100) ticks.push(m * scale);
  return { scale, lengthPx: shownCm * scale, widthPx: w * scale, ticks, shownCm, foldedM: Math.round((len - shownCm) / 100) };
}
