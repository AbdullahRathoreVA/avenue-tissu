// The workshop TV page, served at /display/<link> (and /display for the 6-digit pairing) by the Worker, and as the
// older /atelier/ page. Private: never indexed, never linked from the shop. The script is a classic ES5 one written
// for old TV browsers; if it cannot run, the page says so in words (the sentence stays until the first screen is drawn).
import { horizontal, DARK } from '../core/logo.ts';

export function screenHtml(version: string, live = false): string {
  return `<!doctype html><html lang="fr"${live ? ' data-site="production"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avenue Tissu · Écran atelier</title><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#3A1313"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.bunny.net" crossorigin><link rel="stylesheet" href="https://fonts.bunny.net/css?family=figtree:400,600,700,800|cormorant-garamond:600&display=swap">
<link rel="stylesheet" href="/css/screen.css"></head><body>
<header class="top"><div class="brand" id="brand">${horizontal(DARK)}</div><div class="ttl"><span id="title">Écran atelier</span><span class="status" id="status" role="status"></span></div>
<div class="time"><div class="clock" id="clock"></div><div class="date" id="date"></div></div>
<div class="btns" id="btns"><button type="button" id="btn-sound"></button><button type="button" id="btn-full"></button><button type="button" id="btn-lang"></button></div></header>
<div class="conn" id="conn" role="alert"></div><div class="asks" id="asks" role="status" aria-live="assertive"></div>
<main class="board off" id="board"><section class="tiles" id="tiles"></section><section class="row"><div class="latest" id="latest"></div><div class="next" id="next"></div></section></main>
<footer class="tipbar"><span class="tip-label">i</span><span id="tip"></span></footer>
<div class="flash" id="flash" role="status" aria-live="assertive"></div><div class="pair" id="pair"></div>
<p class="old" id="old">Si ce message reste affiché, le navigateur de cet écran est trop ancien. Ouvrez ce lien sur un ordinateur, une tablette ou un boîtier Android / Chromecast branché à la télé. · If this message stays, this screen's browser is too old: open the link on a computer, a tablet or a TV stick.</p>
<script src="/js/${version}/client/screen.js"></script></body></html>`;
}
