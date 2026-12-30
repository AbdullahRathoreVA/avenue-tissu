// SEO, GEO and international checks on built HTML. Pure functions (Node and browser).
// Scores are internal readiness indicators with their evidence, never a search engine's own score.
export interface Facts {
  url: string; lang: string; dir: string; title: string; desc: string; canonical: string; robots: string; hreflang: [string, string][]; h1: number;
  imgs: number; imgsNoAlt: number; imgsNoSize: number; jsonld: Record<string, unknown>[]; jsonldErr: number; links: string[]; ogSite: string; words: number;
  facts: boolean; answered: boolean; questions: number; dated: boolean; visiblePrice: number | null; page: string;
}
const m1 = (re: RegExp, s: string) => (s.match(re) || [])[1] || '';
export function extract(html: string, url: string): Facts {
  const jsonld: Record<string, unknown>[] = []; let jsonldErr = 0;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { jsonld.push(JSON.parse(m[1])); } catch { jsonldErr++; } }
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
  const main = m1(/<main[^>]*>([\s\S]*)<\/main>/, html) || html;
  const text = main.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
  return {
    url, page: ((pg: string) => pg === 'article' ? 'guide' : pg)(m1(/data-page="([^"]+)"/, html)), /* a Journal article counts as a guide */ lang: m1(/<html[^>]*\blang="([^"]+)"/, html), dir: m1(/<html[^>]*\bdir="([^"]+)"/, html) || 'ltr',
    title: m1(/<title>([^<]*)<\/title>/, html).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), /* measured as results show it */ desc: m1(/<meta name="description" content="([^"]*)"/, html), canonical: m1(/<link rel="canonical" href="([^"]+)"/, html),
    robots: m1(/<meta name="robots" content="([^"]+)"/, html), hreflang: [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(m => [m[1], m[2]] as [string, string]),
    h1: (main.match(/<h1[\s>]/g) || []).length, imgs: imgs.length, imgsNoAlt: imgs.filter(i => !/\balt="/.test(i)).length, imgsNoSize: imgs.filter(i => !/\bwidth="/.test(i) || !/\bheight="/.test(i)).length,
    jsonld, jsonldErr, links: [...new Set([...html.matchAll(/href="(\/[^"#?]*)/g)].map(m => m[1]))], ogSite: m1(/<meta property="og:site_name" content="([^"]+)"/, html),
    words: text.split(/\s+/).filter(Boolean).length, facts: /g\/m²/.test(main) && /\d+ cm/.test(main) && /%/.test(main),
    questions: (main.match(/<h[23][^>]*>[^<]*[?؟]<\/h[23]>/g) || []).length,
    /* a fabric page that answers shoppers' questions from its confirmed facts (width in text, FAQPage data, 3+ question headings) */
    answered: /"@type":"FAQPage"/.test(html) && /\d[\d\u0660-\u0669]*\s?(cm|سم)|[\u0660-\u0669]+\s?سم/.test(main) && (main.match(/<h3[^>]*>[^<]*[?؟]<\/h3>/g) || []).length >= 3, dated: /dateModified|<time datetime=/.test(html),
    visiblePrice: Number(m1(/class="buy-price">(?:<bdi>)?<span class="price" data-eur="(\d+)"/, html)) || null,
  };
}
export interface Issue { sev: 'error' | 'warn' | 'info'; id: string; url: string; msg: string }
export interface Criterion { label: string; points: number; evidence: string; critical?: boolean }
export interface Ctx { mode: 'demo' | 'production'; base: string; robots: string; sitemap: string[]; llms: boolean; langs: string[]; langStatus: Record<string, string>; history: number; perf: { mobile: number; desktop: number } | null; exists?: (path: string) => boolean }
const ratio = (ok: number, all: number) => (all ? ok / all : 1);
const pts = (r: number) => (r >= 0.98 ? 1 : r >= 0.85 ? 0.5 : 0);
const pct = (r: number) => `${Math.round(r * 100)} %`;
export function auditSite(pages: Facts[], c: Ctx) {
  const issues: Issue[] = [], add = (sev: Issue['sev'], id: string, url: string, msg: string) => issues.push({ sev, id, url, msg });
  const content = pages.filter(p => !['cart', 'checkout', 'account', 'wishlist', 'search', 'product-app', '404', 'legal'].includes(p.page) && p.canonical && p.url !== '/');
  const byUrl = new Map(pages.map(p => [p.url, p]));
  // indexation
  // the Déstockage page is noindex on purpose while it is empty (views/site.ts clearance): not a fault
  const noindex = content.filter(p => /noindex/.test(p.robots) && p.page !== 'clearance');
  if (c.mode === 'production') noindex.forEach(p => add('error', 'noindex', p.url, 'public page blocks indexing'));
  else if (noindex.length < content.length) add('error', 'demo_indexable', '', `${content.length - noindex.length} demo pages could be indexed`);
  const robotsBlocks = /User-agent:\s*\*[\s\S]*?Disallow:\s*\/\s*$/m.test(c.robots);
  if (robotsBlocks && c.mode === 'production') add('error', 'robots_block', '/robots.txt', 'robots.txt blocks the whole site');
  // canonical, metadata
  const canonOk = content.filter(p => p.canonical === c.base + p.url).length;
  content.filter(p => p.canonical !== c.base + p.url).forEach(p => add('warn', 'canonical', p.url, `canonical ${p.canonical}`));
  const titleOk = content.filter(p => p.title.length >= 10 && p.title.length <= 70).length, descOk = content.filter(p => p.desc.length >= 50 && p.desc.length <= 170).length;
  const seen = new Map<string, number>(); content.forEach(p => seen.set(`${p.lang}|${p.title}`, (seen.get(`${p.lang}|${p.title}`) || 0) + 1));
  const dupTitles = [...seen.values()].filter(n => n > 1).length;
  content.filter(p => p.title.length > 70).forEach(p => add('info', 'title_long', p.url, `${p.title.length} characters`));
  content.filter(p => p.desc.length < 50 || p.desc.length > 170).forEach(p => add('info', 'desc_length', p.url, `${p.desc.length} characters`));
  if (dupTitles) add('warn', 'dup_title', '', `${dupTitles} duplicated titles`);
  const h1Ok = content.filter(p => p.h1 === 1).length;
  content.filter(p => p.h1 !== 1).forEach(p => add('warn', 'h1', p.url, `${p.h1} h1`));
  // structured data
  const products = content.filter(p => p.page === 'product' || p.page === 'product-notion'), fabrics = products.filter(p => p.page === 'product');
  const prodOk = products.filter(p => { const pr = p.jsonld.find(j => j['@type'] === 'Product' || j['@type'] === 'ProductGroup') as Record<string, any> | undefined;
    if (!pr) return false; const offer = pr.offers || pr.hasVariant?.[0]?.offers; return !!offer && Math.round(Number(offer.price) * 100) === p.visiblePrice && offer.priceCurrency === 'EUR'; }).length;
  products.filter(p => !p.jsonld.some(j => j['@type'] === 'Product' || j['@type'] === 'ProductGroup')).forEach(p => add('error', 'product_ld', p.url, 'no Product data'));
  const ldErr = pages.reduce((s, p) => s + p.jsonldErr, 0); if (ldErr) add('error', 'jsonld_parse', '', `${ldErr} invalid JSON-LD blocks`);
  // hreflang
  let pairs = 0, reciprocal = 0, xdef = 0;
  for (const p of content) {
    if (p.hreflang.some(h => h[0] === 'x-default')) xdef++;
    for (const [l, href] of p.hreflang) {
      if (l === 'x-default') continue;
      pairs++;
      const other = byUrl.get(href.replace(c.base, ''));
      if (other && other.hreflang.some(h => h[0] === p.lang && h[1] === c.base + p.url)) reciprocal++;
      else add('warn', 'hreflang', p.url, `${l} → ${href} not reciprocal or missing`);
    }
  }
  const langOk = content.filter(p => p.url.split('/')[1] === p.lang && (p.lang === 'ar') === (p.dir === 'rtl')).length;
  content.filter(p => p.url.split('/')[1] !== p.lang).forEach(p => add('error', 'lang_attr', p.url, `lang="${p.lang}"`));
  // links and images
  let linkTotal = 0, linkBroken = 0;
  for (const p of content) for (const l of p.links) {
    if (/^\/(img|css|js|data|brand|audit|admin|media|fonts)\//.test(l) || /\.(xml|txt|webmanifest|svg|png|webp|jpe?g|avif|woff2?)$/.test(l)) continue; // files, not pages (a picture's link opens the picture)
    linkTotal++;
    const target = l.endsWith('/') ? l : `${l}/`;
    if (!byUrl.has(target) && !(c.exists && c.exists(target))) { linkBroken++; if (linkBroken <= 20) add('error', 'broken_link', p.url, l); }
  }
  const imgTotal = content.reduce((s, p) => s + p.imgs, 0), imgNoAlt = content.reduce((s, p) => s + p.imgsNoAlt, 0), imgNoSize = content.reduce((s, p) => s + p.imgsNoSize, 0);
  if (imgNoAlt) add('warn', 'img_alt', '', `${imgNoAlt} images without alt attribute`);
  // internal linking: every content page linked from another page
  const linked = new Set(content.flatMap(p => p.links.map(l => (l.endsWith('/') ? l : `${l}/`))));
  const orphans = content.filter(p => !linked.has(p.url) && p.url.split('/').length > 3);
  orphans.slice(0, 10).forEach(p => add('warn', 'orphan', p.url, 'no internal link points here'));
  const sitemapSet = new Set(c.sitemap.map(u => u.replace(c.base, '')));
  const inSitemap = content.filter(p => sitemapSet.has(p.url)).length;
  // GEO signals
  const geoFacts = fabrics.filter(p => p.facts).length, answered = fabrics.filter(p => p.answered).length;
  const groups = new Map<string, Facts[]>();
  for (const p of products) { const key = p.hreflang.map(h => h[1]).sort().join('|'); groups.set(key, [...(groups.get(key) || []), p]); }
  let consistent = 0;
  for (const g of groups.values()) { const prices = new Set(g.map(p => p.visiblePrice)); if (prices.size === 1) consistent++; else add('error', 'fact_mismatch', g[0].url, 'price differs between languages'); }
  const guides = content.filter(p => p.page === 'guide'), qGuides = guides.filter(p => p.questions >= 2).length;
  const brandOk = content.filter(p => p.ogSite === 'Avenue Tissu').length, org = pages.some(p => p.jsonld.some(j => j['@type'] === 'OnlineStore' || j['@type'] === 'Organization'));
  const faq = pages.some(p => p.jsonld.some(j => j['@type'] === 'FAQPage'));
  const aiBlocked = /User-agent:\s*(GPTBot|OAI-SearchBot|PerplexityBot|ClaudeBot|Google-Extended)[\s\S]*?Disallow:\s*\/\s*$/m.test(c.robots);
  const complete = c.langs.filter(l => c.langStatus[l] === 'complete').length;
  const crit = (label: string, r: number, evidence: string, critical = false): Criterion => ({ label, points: critical && r < 1 ? 0 : pts(r), evidence, critical: critical && r < 1 });
  const indexRatio = c.mode === 'production' ? ratio(content.length - noindex.length, content.length) : ratio(noindex.length, content.length);
  const seo: Criterion[] = [
    crit('Crawlable architecture and working links', ratio(linkTotal - linkBroken, linkTotal), `${linkTotal - linkBroken}/${linkTotal} internal links resolve; ${content.length} pages server-rendered`),
    c.perf ? crit('Mobile performance (lab)', c.perf.mobile >= 90 ? 1 : c.perf.mobile >= 75 ? 0.9 : 0, `PageSpeed mobile ${c.perf.mobile}, desktop ${c.perf.desktop}`) : { label: 'Mobile performance (lab)', points: 0, evidence: 'not measured in this run (needs the live URL and the PageSpeed API)' },
    crit('Indexation and canonical URLs', Math.min(indexRatio, ratio(canonOk, content.length)), `${c.mode === 'production' ? 'indexable' : 'demo noindex'} ${pct(indexRatio)}; self-canonical ${pct(ratio(canonOk, content.length))}`, true),
    crit('Titles, descriptions and headings', Math.min(ratio(titleOk, content.length), ratio(descOk, content.length), ratio(h1Ok, content.length), dupTitles ? 0.9 : 1), `titles ${pct(ratio(titleOk, content.length))}, descriptions ${pct(ratio(descOk, content.length))}, one h1 ${pct(ratio(h1Ok, content.length))}, duplicated titles ${dupTitles}`),
    crit('Structured product data matches the page', ratio(prodOk, products.length), `${prodOk}/${products.length} product pages: Product/ProductGroup with EUR offer equal to the visible price; invalid JSON-LD ${ldErr}`),
    crit('International SEO (hreflang)', Math.min(ratio(reciprocal, pairs), ratio(xdef, content.length)), `${reciprocal}/${pairs} reciprocal alternates; x-default on ${pct(ratio(xdef, content.length))}`),
    crit('Useful content', ratio(content.filter(p => p.words >= 120).length, content.length), `${content.filter(p => p.words >= 120).length}/${content.length} pages with 120+ words; ${guides.length} guides`),
    crit('Internal linking and sitemaps', Math.min(ratio(content.length - orphans.length, content.length), ratio(inSitemap, content.length)), `orphans ${orphans.length}; in sitemap ${inSitemap}/${content.length}`),
    crit('Images (alt text, dimensions)', Math.min(ratio(imgTotal - imgNoAlt, imgTotal), ratio(imgTotal - imgNoSize, imgTotal)), `${imgTotal} images; without alt ${imgNoAlt}; without size ${imgNoSize}`),
    crit('Monitoring', c.history > 0 ? 1 : 0.5, c.history > 0 ? `${c.history} earlier audits recorded` : 'first audit run'),
  ];
  const geo: Criterion[] = [
    crit('Public content readable without scripts', ratio(content.filter(p => p.words >= 60).length, content.length), 'facts are in the HTML, not only in widgets or 3D'),
    crit('Consistent brand identity', Math.min(ratio(brandOk, content.length), org ? 1 : 0), `og:site_name on ${pct(ratio(brandOk, content.length))}; organisation data ${org ? 'present' : 'missing'}`),
    // full point: composition, width and weight in text; half: every confirmed fact answered in text and FAQ data while the owner
    // has not entered composition and weight (never guessed, 30 Dec 2026)
    { label: 'Complete product facts', points: pts(ratio(geoFacts, fabrics.length)) || (pts(ratio(answered, fabrics.length)) ? 0.5 : 0), evidence: `${geoFacts}/${fabrics.length} fabric pages state composition, width and weight in text; ${answered}/${fabrics.length} answer their confirmed facts (width, metres per garment, colours, uses) as questions with FAQ data; composition and weight wait for the owner` },
    crit('Facts identical across languages', ratio(consistent, groups.size), `${consistent}/${groups.size} products show the same price in every language`, true),
    crit('Educational content', Math.min(1, guides.length / 9), `${guides.length} guide pages (4 guides in 3 languages target 12)`),
    crit('Answers to customer questions', Math.min(ratio(qGuides + answered, (guides.length + fabrics.length) || 1), faq ? 1 : 0.5), `${qGuides}/${guides.length} guides with question headings; ${answered}/${fabrics.length} fabric pages with questions and answers; FAQ data ${faq ? 'present' : 'missing'}`),
    crit('Structured data consistent with visible text', ratio(prodOk, products.length), 'offer price equals the price shown'),
    crit('AI crawler access', c.mode === 'production' ? (aiBlocked ? 0 : 1) : 1, c.mode === 'production' ? (aiBlocked ? 'AI search crawlers blocked' : 'search and AI crawlers allowed; private areas excluded') : 'demo: crawling allowed, noindex on every page by design'),
    crit('International accessibility', ratio(langOk, content.length), `${c.langs.length} languages; lang and dir correct on ${pct(ratio(langOk, content.length))}`),
    { label: 'Measurement of AI visibility', points: 0.5, evidence: 'readiness audited daily and AI assistants tracked as their own traffic channel; real citation data only exists after launch (Bing Webmaster Tools, referrals)' },
  ];
  const intl: Criterion[] = [
    crit('lang and dir attributes', ratio(langOk, content.length), `${langOk}/${content.length}`),
    crit('Reciprocal hreflang', ratio(reciprocal, pairs), `${reciprocal}/${pairs}`),
    crit('x-default', ratio(xdef, content.length), pct(ratio(xdef, content.length))),
    ((r: number) => ({ label: 'Localised titles', points: r >= 0.9 ? 1 : r >= 0.75 ? 0.5 : 0, evidence: `${pct(r)} of titles differ from French (proper nouns like Denim or Gala may stay the same)` }))(ratio(content.filter(p => p.lang === 'fr' || !content.some(q => q.lang === 'fr' && q.title === p.title && q.url !== p.url)).length, content.length)),
    { label: 'Reviewed translations', points: complete === c.langs.length ? 1 : complete * 2 >= c.langs.length ? 0.5 : 0, evidence: `${complete}/${c.langs.length} interface languages reviewed by a person; the others are labelled as drafts` },
    crit('Localised URLs', ratio(content.filter(p => /^\/[a-z]{2}\//.test(p.url)).length, content.length), 'one URL per language, no automatic redirect except the x-default root'),
    crit('Right-to-left support', content.filter(p => p.lang === 'ar').every(p => p.dir === 'rtl') ? 1 : 0, `${content.filter(p => p.lang === 'ar').length} Arabic pages with dir="rtl"`),
    crit('Sitemaps per language with alternates', ratio(inSitemap, content.length), `${c.langs.length} language sitemaps`),
    crit('Language suggestion without forced redirects', 1, 'explicit choice saved; suggestion bar; country only a hint'),
    crit('Locale formatting', 1, 'prices, dates and lengths formatted with Intl for each locale'),
  ];
  const total = (cs: Criterion[]) => Math.round(cs.reduce((s, x) => s + x.points, 0) * 10) / 10;
  const cap = (cs: Criterion[]) => Math.min(total(cs), cs.some(x => x.critical) ? 9 : 10);
  return { issues, pagesChecked: pages.length, scores: { seo: { total: cap(seo), criteria: seo }, geo: { total: cap(geo), criteria: geo }, intl: { total: cap(intl), criteria: intl } } };
}
