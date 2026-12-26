// Full-screen picture viewer of the product page (owner, 3 December 2026: "so the client can easily see our product").
// One <dialog> for the whole page, built on first use: the best copy of each picture (the zoom rendition when there
// is one), pinch and double-tap zoom on phones, click and wheel zoom with a mouse, drag to look around a zoomed
// picture, swipe or arrows between pictures, close with the button, Escape or the back gesture. Focus moves into the
// dialog and back to what opened it. No library.
export type ViewerItem = { src: string; w: number; h: number; alt: string; label?: string; preview?: string };
export type ViewerOptions = { title: string; hint: string; close: string; prev: string; next: string; returnTo?: HTMLElement | null; onClose?: (index: number) => void };

const MAX = 6, STEP = 2.5;
let dlg: HTMLDialogElement | null = null;

export function openViewer(items: ViewerItem[], start: number, o: ViewerOptions) {
  if (!items.length) return;
  dlg?.remove();
  const rtl = document.documentElement.dir === 'rtl';
  const d = document.createElement('dialog');
  d.className = 'zv';
  d.setAttribute('aria-label', o.title);
  d.innerHTML = `<button type="button" class="zv-x" aria-label="${attr(o.close)}"><svg aria-hidden="true" focusable="false"><use href="#i-close"/></svg></button>
<div class="zv-stage"><img class="zv-img" alt="" draggable="false"></div>
<p class="zv-cap" aria-live="polite"></p><p class="zv-hint">${text(o.hint)}</p>
${items.length > 1 ? `<button type="button" class="zv-nav zv-prev" aria-label="${attr(o.prev)}"><span aria-hidden="true">‹</span></button><button type="button" class="zv-nav zv-next" aria-label="${attr(o.next)}"><span aria-hidden="true">›</span></button>` : ''}`;
  document.body.append(d);
  dlg = d;
  const stage = d.querySelector<HTMLElement>('.zv-stage')!, img = d.querySelector<HTMLImageElement>('.zv-img')!, cap = d.querySelector<HTMLElement>('.zv-cap')!;
  let i = Math.min(items.length - 1, Math.max(0, start)), s = 1, x = 0, y = 0;

  // ---------- the picture: fitted whole in the screen, then scale s and offset (x, y) from the centre ----------
  // the picture's own size: the one received once loaded (it can differ from the stored one), else the stored one
  const size = () => img.naturalWidth && img.complete ? { w: img.naturalWidth, h: img.naturalHeight } : { w: items[i].w, h: items[i].h };
  const fit = () => {
    const W = stage.clientWidth, H = stage.clientHeight, n = size(), r = Math.min(W / n.w, H / n.h);
    return { W, H, w: n.w * r, h: n.h * r };
  };
  const clamp = () => {
    const f = fit(), mx = Math.max(0, (f.w * s - f.W) / 2), my = Math.max(0, (f.h * s - f.H) / 2);
    x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y));
  };
  const paint = (anim = false) => {
    img.classList.toggle('anim', anim);
    img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    d.classList.toggle('zoomed', s > 1.01);
  };
  /** Zoom to scale `to` keeping the point (px, py) of the screen where it is. */
  const zoomAt = (to: number, px: number, py: number, anim = false) => {
    const f = fit(), b = stage.getBoundingClientRect(), cx = px - b.left - f.W / 2, cy = py - b.top - f.H / 2;
    const n = Math.min(maxScale(), Math.max(1, to));
    x = cx - (cx - x) * (n / s); y = cy - (cy - y) * (n / s); s = n;
    if (s <= 1.01) { s = 1; x = 0; y = 0; }
    clamp(); paint(anim);
  };
  // never past twice the picture's own pixels (a blurry enlargement shows nothing more), and always at least 2.5x
  const maxScale = () => Math.min(MAX, Math.max(STEP, (Math.max(items[i].w, size().w) / fit().w) * 2));
  const show = (k: number, dir = 0) => {
    i = (k + items.length) % items.length; s = 1; x = 0; y = 0;
    const it = items[i];
    if (it.preview && it.preview !== it.src) { img.src = it.preview; const full = new Image(); full.onload = () => { if (items[i] === it) img.src = it.src; }; full.src = it.src; }
    else img.src = it.src;
    img.alt = it.alt;
    cap.textContent = `${it.label ? it.label + ' · ' : ''}${i + 1} / ${items.length}`;
    img.classList.remove('in-l', 'in-r'); void img.offsetWidth;
    if (dir) img.classList.add(dir > 0 ? 'in-r' : 'in-l');
    paint();
  };
  const step = (n: number) => { if (items.length > 1) show(i + n, n); };

  // ---------- pointers: one finger drags (swipe or look around), two fingers pinch; taps and clicks zoom ----------
  const pts = new Map<number, { x: number; y: number }>();
  let startX = 0, startY = 0, base = { s: 1, x: 0, y: 0, dist: 0, mx: 0, my: 0 }, moved = false, lastTap = 0, lastX = 0, lastY = 0, swipe = 0;
  const mid = () => { const p = [...pts.values()]; return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, dist: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; };
  stage.addEventListener('pointerdown', e => {
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { startX = e.clientX; startY = e.clientY; base = { ...base, s, x, y }; moved = false; swipe = 0; }
    if (pts.size === 2) { const m = mid(); base = { s, x, y, dist: m.dist, mx: m.x, my: m.y }; moved = true; }
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const m = mid(), f = fit(), b = stage.getBoundingClientRect();
      const n = Math.min(maxScale(), Math.max(1, base.s * m.dist / Math.max(1, base.dist)));
      const cx = base.mx - b.left - f.W / 2, cy = base.my - b.top - f.H / 2;
      s = n; x = cx - (cx - base.x) * (n / base.s) + (m.x - base.mx); y = cy - (cy - base.y) * (n / base.s) + (m.y - base.my);
      clamp(); paint(); return;
    }
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 8) return;
    moved = true;
    if (s > 1) { x = base.x + dx; y = base.y + dy; clamp(); paint(); }
    else { swipe = dx; img.style.transform = `translate(${dx}px, 0)`; }
  });
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size === 1) { const [p] = [...pts.values()]; startX = p.x; startY = p.y; base = { ...base, s, x, y }; return; }
    if (pts.size) return;
    if (s <= 1 && swipe) {
      const go = Math.abs(swipe) > Math.min(90, stage.clientWidth / 5) ? (swipe < 0) !== rtl ? 1 : -1 : 0;
      swipe = 0;
      if (go && items.length > 1) step(go); else paint(true);
      return;
    }
    if (moved) return;
    // a mouse click zooms in or out at once (the second click of a double-click is the same gesture, not a way back);
    // on a touch screen a double tap does (a single tap does nothing)
    const now = Date.now(), near = Math.hypot(e.clientX - lastX, e.clientY - lastY) < 30, dbl = now - lastTap < 320 && near;
    lastTap = now; lastX = e.clientX; lastY = e.clientY;
    if (e.pointerType === 'mouse') { if (!dbl) zoomAt(s > 1.01 ? 1 : STEP, e.clientX, e.clientY, true); }
    else if (dbl) { lastTap = 0; zoomAt(s > 1.01 ? 1 : STEP, e.clientX, e.clientY, true); }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(s * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), e.clientX, e.clientY); }, { passive: false });
  d.addEventListener('dblclick', e => e.preventDefault());

  // ---------- buttons and keys ----------
  d.querySelector('.zv-x')!.addEventListener('click', () => d.close());
  d.querySelector('.zv-prev')?.addEventListener('click', () => step(rtl ? 1 : -1));
  d.querySelector('.zv-next')?.addEventListener('click', () => step(rtl ? -1 : 1));
  d.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); step((k === 'ArrowRight') !== rtl ? 1 : -1); }
    else if (k === '+' || k === '=') { const b = stage.getBoundingClientRect(); zoomAt(s * 1.5, b.left + b.width / 2, b.top + b.height / 2, true); }
    else if (k === '-') { const b = stage.getBoundingClientRect(); zoomAt(s / 1.5, b.left + b.width / 2, b.top + b.height / 2, true); }
    else if (k === '0') { s = 1; x = 0; y = 0; paint(true); }
  });
  addEventListener('resize', onResize);
  function onResize() { clamp(); paint(); }

  // ---------- open, and the back gesture closes ----------
  let pushed = false;
  const onPop = () => { pushed = false; if (d.open) d.close(); };
  d.addEventListener('close', () => {
    removeEventListener('popstate', onPop); removeEventListener('resize', onResize);
    document.documentElement.classList.remove('zv-open');
    if (pushed && (history.state as { zv?: number } | null)?.zv) history.back();
    o.onClose?.(i);
    d.remove(); if (dlg === d) dlg = null;
    o.returnTo?.focus({ preventScroll: true });
  });
  show(i);
  document.documentElement.classList.add('zv-open');
  d.showModal();
  (d.querySelector('.zv-x') as HTMLElement).focus();
  try { history.pushState({ ...(history.state || {}), zv: 1 }, ''); pushed = true; addEventListener('popstate', onPop); } catch { /* sandboxed: Escape and the button still close */ }
}

const text = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const attr = (s: string) => text(s).replace(/"/g, '&quot;');
