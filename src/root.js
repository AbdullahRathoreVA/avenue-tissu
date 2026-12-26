// x-default root. On Cloudflare the Worker answers "/" first (language from the visitor's country);
// this script is the same rule for static hosting and local previews: saved choice, country
// (?country= in tests, or the cookie the Worker sets), browser languages, then French.
(function () {
  var L = ['fr', 'en', 'es', 'de', 'it', 'ar'];
  var C = { FR: ['fr'], BE: ['fr', 'de', 'en'], LU: ['fr', 'de'], MC: ['fr'], CH: ['de', 'fr', 'it'], CA: ['en', 'fr'], MA: ['fr', 'ar'], TN: ['fr', 'ar'], DZ: ['fr', 'ar'],
    GB: ['en'], IE: ['en'], US: ['en'], AU: ['en'], NZ: ['en'], PK: ['en'], IN: ['en'], NL: ['en', 'de'], DE: ['de'], AT: ['de'], ES: ['es'], MX: ['es'], PT: ['es', 'en'],
    IT: ['it'], SA: ['ar'], AE: ['ar', 'en'], QA: ['ar', 'en'], KW: ['ar'], EG: ['ar'], JO: ['ar'] };
  var q = location.search, saved = null;
  try { saved = (localStorage.getItem('linore.lang') || '').replace(/"/g, ''); } catch (e) { }
  var ck = document.cookie.match(/(?:^|; )linore_lang=([a-z]{2})/);
  function choose() {
    if (saved && L.indexOf(saved) > -1) return saved;
    if (ck && L.indexOf(ck[1]) > -1) return ck[1];
    var b = (navigator.languages || [navigator.language || '']).map(function (x) { return String(x || '').toLowerCase().split('-')[0]; });
    var m = q.match(/[?&]country=([A-Za-z]{2})/) || document.cookie.match(/(?:^|; )linore_country=([A-Z]{2})/);
    var list = m && C[m[1].toUpperCase()];
    if (list) { for (var i = 0; i < b.length; i++) if (list.indexOf(b[i]) > -1) return b[i]; return list[0]; }
    for (var j = 0; j < b.length; j++) if (L.indexOf(b[j]) > -1) return b[j];
    return 'fr'; // the owner's default (5 Dec 2026), as core/i18n.ts negotiate
  }
  if (!/[?&]stay\b/.test(q)) location.replace('/' + choose() + '/');
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('[data-setlang]') : null;
    if (!a) return;
    var l = a.getAttribute('data-setlang');
    try { localStorage.setItem('linore.lang', JSON.stringify(l)); } catch (err) { }
    document.cookie = 'linore_lang=' + l + '; Path=/; Max-Age=31536000; SameSite=Lax';
  });
})();
