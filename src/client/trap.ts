// Keeps the Tab key inside a full-screen layer while it is open (the close view of the 3D roll, client/cloth-view.ts).
// Returns the function that lets go.
const CAN = 'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),[tabindex="0"]';
export function trap(box: HTMLElement): () => void {
  const on = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const f = [...box.querySelectorAll<HTMLElement>(CAN)].filter(x => !x.hidden && x.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (e.shiftKey ? a === first || !box.contains(a) : a === last || !box.contains(a)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  };
  document.addEventListener('keydown', on, true);
  return () => document.removeEventListener('keydown', on, true);
}
