// The private back office: a separate page with its own look, never linked from the storefront.
export function adminHtml(version: string, real = false, live = false): string {
  return `<!doctype html><html lang="en" dir="ltr"${real ? ' data-catalogue="real"' : ''}${live ? ' data-site="production"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Avenue Tissu · Back office${live ? '' : ' (demo)'}</title><meta name="robots" content="noindex, nofollow"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.bunny.net" crossorigin><link rel="stylesheet" href="https://fonts.bunny.net/css?family=figtree:400,500,600,700&display=swap">
<link rel="stylesheet" href="/css/admin.css"><script type="module" src="/js/${version}/client/admin.js"></script></head>
<body><div id="admin" class="admin-loading"><p>Loading the ${live ? '' : 'demo '}back office…</p><noscript>The back office needs JavaScript.</noscript></div></body></html>`;
}
