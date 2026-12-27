// The private back office: a separate page with its own look, never linked from the storefront. It can be added to a
// phone's Home Screen (the manifest below, scoped to /admin/), which an iPhone needs for the order notifications
// (Web Push, iOS 16.4 or later; client/admin-push.ts, the service worker /admin/sw.js).
export function adminHtml(version: string, real = false, live = false): string {
  return `<!doctype html><html lang="en" dir="ltr"${real ? ' data-catalogue="real"' : ''}${live ? ' data-site="production"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avenue Tissu · Back office${live ? '' : ' (demo)'}</title><meta name="robots" content="noindex, nofollow"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/admin/manifest.webmanifest"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><meta name="theme-color" content="#F9F1EE">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Back-office"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="preconnect" href="https://fonts.bunny.net" crossorigin><link rel="stylesheet" href="https://fonts.bunny.net/css?family=figtree:400,500,600,700&display=swap">
<link rel="stylesheet" href="/css/admin.css"><script type="module" src="/js/${version}/client/admin.js"></script></head>
<body><div id="admin" class="admin-loading"><p>Loading the ${live ? '' : 'demo '}back office…</p><noscript>The back office needs JavaScript.</noscript></div></body></html>`;
}

/** The back office's web app manifest: installs as « Back-office », opens on /admin/ and stays inside it. */
export const adminManifest = () => JSON.stringify({
  id: '/admin/', name: 'Avenue Tissu · Back-office', short_name: 'Back-office', description: 'The Avenue Tissu back office, with order notifications.',
  start_url: '/admin/', scope: '/admin/', display: 'standalone', background_color: '#F9F1EE', theme_color: '#F9F1EE', lang: 'fr',
  icons: [{ src: '/brand/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/brand/icon-512.png', sizes: '512x512', type: 'image/png' }],
});
