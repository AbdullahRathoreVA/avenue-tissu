// Product page gallery (real fabrics, and samples that have model images): one slide per picture of the colourway.
// Phones swipe (CSS scroll snap); arrows, thumbnails and the arrow keys work everywhere; "See the fabric" jumps from
// the model to the fabric picture and back. A colour change redraws the slides with the same markup as the build.
// Owner, 3 December 2026: the picture is big (one 4:5 frame for every picture since 12 December), a tap or click opens it
// full screen (client/viewer.ts), and nothing floats over it: the countdown card and the advisor button step aside
// while they would cover it.
import type { MediaItem, PublicVariant } from '../core/types.ts';
import { altText, dotsHtml, slidesHtml, thumbsHtml, type MediaLabels } from '../views/media.ts';

type T = (k: string, v?: Record<string, string | number>) => string;
export function gallery(root: HTMLElement, opts: { t: T; name: string; real: boolean; cover?: 'model' | 'photo' }) {
  const { t } = opts, L: MediaLabels = { idea: t('card.idea'), photo: t('card.photo'), drawing: t('card.drawing') };
  const track = root.querySelector<HTMLElement>('.rg-track')!, thumbs = root.querySelector<HTMLElement>('.rg-thumbs');
  const stage = root.querySelector<HTMLElement>('.rg-stage')!, dots = root.querySelector<HTMLElement>('.rg-dots');
  const note = root.querySelector<HTMLElement>('[data-rg-note]'), jump = root.querySelector<HTMLButtonElement>('.rg-jump');
  const zoomBtn = root.querySelector<HTMLButtonElement>('[data-rg-zoom]');
  const rtl = document.documentElement.dir === 'rtl', reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let kinds = [...track.children].map(li => (li as HTMLElement).dataset.kind || '');
  const at = () => Math.min(kinds.length - 1, Math.max(0, Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.clientWidth))));
  const noteFor = (i: number) => !kinds.some(k => k.startsWith('idea-')) && opts.real ? t('pdp.photoNote')
    : kinds[i]?.startsWith('idea-') ? t('pdp.idea.note') : kinds[i] === 'drawing' ? t('pdp.imgNote') : t('pdp.photoNote');
  // the fabric picture as a 3D bolt (client/bolt3d.ts): mounted when its slide is first shown, one at a time; the picture
  // stays under it and comes back if WebGL is lost. On a colour change the same bolt takes the new colour's cloth
  // (23 Dec 2026): it keeps its pose and its WebGL context, so a shopper compares colours on one bolt.
  // Cheap on phones (A/B of 26 Dec 2026 on a slowed phone profile): the first bolt waits for the page's load and then for an
  // idle moment, as the home panel's does (model-panel.ts afterLoad); a colour change paints the chosen colour first.
  let bolt: import('./bolt3d.ts').Bolt | null = null, canvas: HTMLCanvasElement | null = null, boltFor: Element | null = null, calm = false, waiting = false;
  let tried = '';                                                   // the tile of a colour being tried under the mouse
  const bare = () => { boltFor?.classList.remove('has-3d'); boltFor?.querySelector('.rg-3dhint')?.remove(); };
  const unbolt = () => { bolt?.stop(); bolt = null; bare(); canvas?.remove(); canvas = null; boltFor = null; };
  /** A colour change: the bolt waits off the page, resting, until the new colour's fabric slide takes it. */
  const park = () => { if (!bolt || !canvas) return unbolt(); bare(); canvas.remove(); bolt.rest(true); boltFor = null; };
  const tryBolt = async (i: number) => {
    const li = track.children[i] as HTMLElement | undefined;
    if (!li || li === boltFor || !li.dataset.tile || !('IntersectionObserver' in window)) return;
    const look = (root.dataset.boltLook || 'matte') as 'matte' | 'satin' | 'velvet';
    const ready = () => {
      if (boltFor !== li) return;
      li.classList.add('has-3d');
      if (root.dataset.boltHint && !li.querySelector('.rg-3dhint')) { const h = document.createElement('span'); h.className = 'rg-3dhint'; h.textContent = root.dataset.boltHint; li.append(h); }
    };
    if (bolt && canvas) {
      // A colour change: the parked bolt takes the new slide and the new colour's cloth. Nothing is awaited before this
      // point, so this runs in the task that redrew the slides.
      const b = bolt, c = canvas, tile = li.dataset.tile;
      const wear = () => b.retile(tile, Number(li.dataset.tw), Number(li.dataset.th), look, () => { if (boltFor === li) { b.rest(false); ready(); } });
      bare(); boltFor = li;
      // Its cloth is already on the graphics card (a colour tried under the mouse, or seen before): the bolt never leaves the
      // page, and moves on at once. It wears the cloth in the frame that paints the chosen colour: nothing to upload.
      if (b.has(tile)) { li.append(c); b.rest(false); ready(); wear(); return; }
      // A new cloth: the chosen colour paints first, as its picture (the next paint after a colour tap took 174 ms with the
      // bolt against 66 ms without). The canvas comes back after that paint, the cloth is fetched and uploaded after it too,
      // and the bolt rests until that cloth is on.
      b.rest(true);
      requestAnimationFrame(() => setTimeout(() => {
        if (bolt !== b || boltFor !== li) return;                   // another colour, or the picture back after a lost context
        li.append(c);
        wear();
      }, 0));
      return;
    }
    if (!calm) {
      // the first mount, once, on the fabric slide shown by then: it never competes with the first paint or a first tap
      if (waiting) return;
      waiting = true;
      const start = () => { calm = true; const k = at(); if (kinds[k] === 'photo') void tryBolt(k).catch(() => {}); };
      const idle = () => (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback?.(start, { timeout: 2500 }) ?? setTimeout(start, 600);
      if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
      return;
    }
    const { bolt3d, boltAllowed } = await import('./bolt3d.ts');
    if (!boltAllowed() || track.children[at()] !== li || li === boltFor) return;
    unbolt();
    const cv = document.createElement('canvas'); cv.className = 'rg-bolt'; cv.setAttribute('aria-hidden', 'true');
    li.append(cv); boltFor = li; canvas = cv;
    bolt = bolt3d(cv, { tile: li.dataset.tile, tileW: Number(li.dataset.tw), tileH: Number(li.dataset.th), look, onReady: ready });
    if (!bolt) { unbolt(); boltFor = li; return; }                       // no WebGL: the picture stays, and it is not tried again
    cv.addEventListener('bolt-lost', () => { unbolt(); boltFor = li; });
  };
  const mark = (i: number) => {
    thumbs?.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    dots?.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i));
    if (note) note.textContent = noteFor(i);
    if (kinds[i] === 'photo') void tryBolt(i).catch(() => {});
    if (jump) {
      const onIdea = kinds[i]?.startsWith('idea-'), photo = kinds.findIndex(k => k === 'photo' || k === 'drawing');
      jump.dataset.go = String(onIdea ? photo : Math.max(0, kinds.findIndex(k => k.startsWith('idea-'))));
      jump.textContent = onIdea ? jump.dataset.fabric || '' : jump.dataset.style || '';
    }
  };
  // while a jump scrolls to its slide, the slides it passes never take over the dots, the note and the jump button; they
  // follow the scroll again once it settles, or after a second at most
  let aim = -1, aimUntil = 0, settle = 0;
  const go = (i: number, smooth = !reduce) => {
    const k = Math.min(kinds.length - 1, Math.max(0, i));
    aim = k; aimUntil = Date.now() + (smooth ? 1000 : 150);
    mark(k);
    track.scrollTo({ left: (rtl ? -1 : 1) * k * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  };
  let timer = 0;
  const follow = () => {
    const i = at();
    if (aim >= 0 && i !== aim && Date.now() < aimUntil) { clearTimeout(settle); settle = window.setTimeout(follow, aimUntil - Date.now() + 20); return; }
    aim = -1; mark(i);
  };
  track.addEventListener('scroll', () => { clearTimeout(timer); timer = window.setTimeout(follow, 80); }, { passive: true });
  root.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-rg],[data-go]');
    if (b && root.contains(b)) { if (b.dataset.rg) go(at() + Number(b.dataset.rg)); else go(Number(b.dataset.go), false); return; }
    // a tap or click on the picture itself opens it full screen
    if ((e.target as Element).closest('.rg-slide')) void openViewer(track);
  });
  zoomBtn?.addEventListener('click', () => void openViewer(zoomBtn));
  track.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void openViewer(track); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    go(at() + ((e.key === 'ArrowRight') !== rtl ? 1 : -1));
  });
  /** The full-screen viewer on the pictures of this colourway, at the one shown; closing it leaves the gallery there. */
  async function openViewer(from: HTMLElement) {
    const items = [...track.querySelectorAll<HTMLImageElement>('.rg-slide img')].map(img => ({
      src: img.dataset.full || img.currentSrc || img.src, w: Number(img.dataset.fw) || img.naturalWidth || 1200, h: Number(img.dataset.fh) || img.naturalHeight || 1200,
      alt: img.alt, label: img.parentElement?.querySelector('.idea-mark,.real-mark')?.textContent || '', preview: img.currentSrc || img.src,
    }));
    if (!items.length) return;
    const d = zoomBtn?.dataset || {} as DOMStringMap;
    const { openViewer: open } = await import('./viewer.ts');
    open(items, at(), { title: d.viewer || '', hint: d.hint || '', close: d.close || 'Close', prev: d.prev || '', next: d.next || '', returnTo: from, onClose: i => { if (i !== at()) go(i, false); } });
  }
  mark(at());
  keepClear(root.querySelector<HTMLElement>('.rg-main') || stage);
  // WS1b: the home panel's "Real fabric" chip links here with #real: the gallery opens on the photo of the roll (also after
  // the ?v= colour is applied), until the visitor moves it themselves
  let wantReal = location.hash === '#real';
  const toReal = () => { const k = kinds.findIndex(x => x === 'photo' || x === 'drawing'); if (k > 0) go(k, false); };
  if (wantReal) { toReal(); for (const ev of ['pointerdown', 'keydown', 'wheel']) root.addEventListener(ev, () => { wantReal = false; }, { once: true }); }
  root.dataset.ready = '1';
  return {
    /** Show the n-th picture ("Voir en": the model image of a garment). */
    go(i: number) { go(i); },
    /** A colour under the mouse, tried on the 3D bolt before it is chosen; null puts the chosen colour back (23 Dec 2026).
     * Only while the bolt is shown: the pictures never change, and the note on the bolt names the colour being tried. */
    preview(tile: { src: string; w: number; h: number } | null, name = '') {
      const li = boltFor as HTMLElement | null, hint = li?.querySelector<HTMLElement>('.rg-3dhint');
      if (!bolt || !li?.classList.contains('has-3d')) return;
      if (!tile && !tried) return;                                  // nothing was tried, nothing to put back (a finger lifting off a colour ends here: no draw before its tap paints)
      const x = tile || { src: li.dataset.tile!, w: Number(li.dataset.tw), h: Number(li.dataset.th) };
      tried = tile ? tile.src : '';
      bolt.retile(x.src, x.w, x.h);
      if (hint) hint.textContent = tile && name ? name : root.dataset.boltHint || '';
    },
    /** Show another colourway: its own model and real photo. */
    show(v: PublicVariant & { cn?: string }) {
      const alt = (m: MediaItem) => altText(opts.name, v.cn || v.colour, m, t);
      park(); tried = '';
      track.innerHTML = slidesHtml({ cover: opts.cover }, v, alt, L);
      if (thumbs) { thumbs.innerHTML = thumbsHtml({ cover: opts.cover }, v, L); thumbs.hidden = track.children.length < 2; }
      if (dots) dots.innerHTML = dotsHtml({ cover: opts.cover }, v);
      root.querySelectorAll<HTMLElement>('.rg-nav').forEach(b => { b.hidden = track.children.length < 2; });
      kinds = [...track.children].map(li => (li as HTMLElement).dataset.kind || '');
      if (jump) jump.hidden = !(kinds.some(k => k.startsWith('idea-')) && kinds.some(k => k === 'photo' || k === 'drawing'));
      track.scrollLeft = 0;
      mark(0);
      if (wantReal) toReal();
    },
  };
}

/**
 * Nothing floats over the picture: the countdown card and the advisor button (fixed at the bottom of the screen) are
 * hidden while they would cover the gallery's picture or the buttons under it, and come back as soon as it has scrolled
 * away. They keep their place and work as before everywhere else.
 */
function keepClear(stage: HTMLElement) {
  let raf = 0;
  const check = () => {
    raf = 0;
    const s = stage.getBoundingClientRect();
    for (const el of document.querySelectorAll<HTMLElement>('.ev-timer, .concierge-launch')) {
      const r = el.getBoundingClientRect();
      el.classList.toggle('off-picture', !el.hidden && r.width > 0 && r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top);
    }
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(check); };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  // the countdown appears and the buy bar comes and goes (body classes has-timer, has-buybar): both move the buttons
  const mo = new MutationObserver(queue);
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  for (const el of document.querySelectorAll('.ev-timer, .concierge-launch')) mo.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] });
  // the countdown slides in: look again once it has arrived
  document.addEventListener('transitionend', e => { if ((e.target as Element).matches?.('.ev-timer, .concierge-launch')) queue(); });
  new ResizeObserver(queue).observe(stage);
  queue();
}
