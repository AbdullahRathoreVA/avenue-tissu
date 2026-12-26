// The staff phone app (/equipe/): the live workshop on a phone, after signing in with a personal 6-digit code. It can
// be added to the Home Screen (manifest and service worker scoped to /equipe/) and can show alerts for new orders and
// status changes. Private: never indexed, never linked from the shop.
import { horizontal, LIGHT } from '../core/logo.ts';

export function staffHtml(version: string, live = false): string {
  return `<!doctype html><html lang="en" dir="ltr"${live ? ' data-site="production"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Avenue Tissu · Workshop</title><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#F9F1EE">
<link rel="manifest" href="/equipe/manifest.webmanifest"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Atelier"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="preconnect" href="https://fonts.bunny.net" crossorigin><link rel="stylesheet" href="https://fonts.bunny.net/css?family=figtree:400,600,700,800&display=swap">
<link rel="stylesheet" href="/css/staff.css"><script type="module" src="/js/${version}/client/staff-app.js"></script></head>
<body><div class="st-brand" hidden>${horizontal(LIGHT)}</div><div id="app" class="st-app"><p class="st-loading">Loading the workshop…</p><noscript>The workshop app needs JavaScript.</noscript></div></body></html>`;
}

/** The web app manifest: installs as "Atelier", opens on /equipe/ and stays inside it. */
export const staffManifest = () => JSON.stringify({
  id: '/equipe/', name: 'Avenue Tissu · Atelier', short_name: 'Atelier', description: 'The live workshop orders for the Avenue Tissu team.',
  start_url: '/equipe/', scope: '/equipe/', display: 'standalone', orientation: 'portrait', background_color: '#F9F1EE', theme_color: '#F9F1EE', lang: 'fr',
  icons: [{ src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' }],
});
