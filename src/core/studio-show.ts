// When the 3D Studio's slideshow may move to the next fabric by itself. Pure, so a test can run 30 idle seconds.
// Re-test 2 (4 Dec 2026): opened from Cerises' « Mon métrage » link, the form moved on to Roses every few seconds while
// the visitor read the block, and a late tap put 4 m of Roses in the basket. The slideshow is for a visitor who has not
// chosen anything: never when the page was opened on a fabric (?f=), never after a choice, never while « Mon métrage »
// shows what it says about the fabric (the fabric its button adds).
export interface ShowState {
  /** the slideshow runs at all (more than one fabric, motion allowed) */ playing: boolean;
  /** the visitor came for one fabric (?f=) or chose one: it stays */ pinned: boolean;
  /** what « Mon métrage » says about the fabric is on screen (buyInView) */ buySeen: boolean;
  /** the 3D stage is on screen */ stageSeen: boolean;
  hidden: boolean; dialog: boolean; holdUntil: number; now: number;
}
export function mayAdvance(s: ShowState): boolean {
  return s.playing && !s.pinned && !s.buySeen && s.stageSeen && !s.hidden && !s.dialog && s.now >= s.holdUntil;
}
/** The address names one of the Studio's fabrics or colourways (?f=, from a product page, the Blog or the advisor). */
export function pinnedBy(f: string | null, items: { id: string; variants: { id: string }[] }[]): boolean {
  return !!f && items.some(x => x.id === f || x.variants.some(v => v.id === f));
}
/** A box as getBoundingClientRect gives it. */
export interface Box { top: number; bottom: number; left: number; right: number }
/** « Mon métrage » holds the slideshow while one of the boxes that speak of the fabric (the line naming the fabric and
 * colourway, the length and price, the add button) has a pixel inside the window. A hidden one (no size) does not count.
 * Its heading alone names nothing: the stage fills the window but for its last 24 px, so on every desktop the heading's top
 * edge is all that shows under the form, and watching the whole block stopped the slideshow there for good (5 Dec 2026). */
export function buyInView(boxes: Box[], width: number, height: number): boolean {
  return boxes.some(b => b.bottom > b.top && b.right > b.left && b.bottom > 0 && b.top < height && b.right > 0 && b.left < width);
}
