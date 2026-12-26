// Workshop TV (/display/<link>, /display, and the older /atelier/): big boxes the whole team can read from across
// the room. How many orders today, to cut, being cut, ready, shipped, metres to cut; the latest order in detail; what
// must leave first. Paste the TV link from the back office into the TV's browser and it runs by itself: nothing to
// tick or press. It reads the orders every 10 seconds and changes only what changed (no flicker), shows the clock and
// date in the TV's own time zone and language, says quietly when the connection is lost and tries again with longer
// and longer pauses, keeps the screen awake where the browser allows it, and reloads itself once a night (about
// 04:00) to pick up a new version. The buttons (sound, full screen, language) stay hidden until a mouse moves or a
// remote key is pressed, and hide again after 5 seconds. It only reads: orders are moved along on the staff pages.
// Old TV browsers: plain ES5 (no arrow functions, let/const, template strings, fetch or Promise; tests/display.test.ts
// checks it), and the page's own sentence about an old browser stays until the first screen is drawn.
(function () {
  'use strict';
  type L2 = { fr: string; en: string };
  type Line = { name: L2; colour: L2; sw: string; design: string; colourNo: string; material: string; unit: string; qty: number; split: boolean; direction: string };
  type Order = { id: string; number: string; created_at: string; ship_by: string; status: string; method: string; country: string; city: string; postcode: string; who: string; lines: Line[]; demo: number; shipped_at: string | null };
  type Done = (status: number, body: any) => void;
  var TX: Record<string, Record<string, string>> = {
    fr: { title: 'Écran atelier', ask: 'Demande de commande à rappeler', asks: '{n} demandes de commande à rappeler', askSub: 'Le client attend notre appel (WhatsApp ou téléphone) pour convenir du paiement\u00a0: Paiements, dans l’admin.', live: 'En direct', today: 'Commandes aujourd’hui', tocut: 'À couper', cutting: 'En coupe', ready: 'Prêtes à expédier', shipped: 'Expédiées aujourd’hui', metres: 'Mètres à couper', latest: 'Dernière commande', first: 'À expédier en premier', none: 'Aucune commande pour le moment', noneSub: 'Les nouvelles commandes apparaissent ici en quelques secondes.', ago: 'il y a', now: 'à l’instant', ship: 'À expédier', before: 'avant', late: 'EN RETARD', relay: 'Point relais', home: 'Domicile', design: 'Dessin', colour: 'Coloris', several: 'plusieurs morceaux', newOrder: 'Nouvelle commande', sound: 'Son coupé', soundOn: 'Son activé', full: 'Plein écran', demo: 'EXEMPLE · commandes fictives', link: 'Relier cet écran', linkHow: 'Dans l’admin Avenue Tissu, ouvrez «\u00a0Équipe, codes et écran TV\u00a0» et tapez ce code tout en haut, dans «\u00a0Relier une télé avec son code\u00a0»\u00a0:', linkOr: 'Ou ouvrez sur cet écran le lien TV créé dans l’admin (…/display/XXXX-XXXX).', valid: 'Valable {n}\u00a0min · un nouveau code arrive tout seul', seeDemo: 'Voir un exemple', revoked: 'Ce lien d’écran a été retiré dans l’admin, ou l’adresse est mal tapée. Reliez l’écran avec le code ci-dessous, ou ouvrez le nouveau lien.', badLink: 'Cette adresse d’écran n’est pas complète\u00a0: vérifiez les 8 caractères après /display/.', tz: 'Heure de', pieces: 'pièce(s)', updated: 'mis à jour à', more: '+{n} autres', reconnecting: 'Connexion perdue · nouvel essai…', since: 'Hors ligne depuis {t} · nouvel essai…', stale: 'Pas de connexion depuis {t}\u00a0: les commandes ci-dessous ne sont peut-être plus à jour.', offline: 'Pas de connexion au serveur · nouvel essai…', busy: 'Trop de nouveaux codes ont été demandés depuis cette connexion\u00a0: un nouveau code arrive tout seul dans quelques minutes.',
      tips: 'Prendre le bon rouleau\u00a0: vérifier le numéro de dessin et de coloris sur la fiche.|Mesurer à plat sans tirer\u00a0; couper droit, jamais plus court que la fiche.|Motif à sens ou tissu à poil\u00a0: toutes les coupes dans le même sens.|Velours\u00a0: rouler sur un tube, ne jamais plier.|Satin, soie, mousseline\u00a0: rouler avec du papier de soie.|Coton, lin, laine\u00a0: plier proprement en trois, mettre en sachet.|Poser la fiche sur le tissu coupé, puis la glisser dans le colis.|Étiquette d’adresse\u00a0: admin → Commande → Étiquette colis 10×15.|Point relais\u00a0: déposer avant 17 h.' },
    en: { title: 'Workshop screen', ask: 'Order request: call the shopper back', asks: '{n} order requests: call the shoppers back', askSub: 'The shopper waits for our call (WhatsApp or phone) to arrange payment: Payments, in the back office.', live: 'Live', today: 'Orders today', tocut: 'To cut', cutting: 'Cutting', ready: 'Ready to ship', shipped: 'Shipped today', metres: 'Metres to cut', latest: 'Latest order', first: 'Ship first', none: 'No order for now', noneSub: 'New orders appear here within seconds.', ago: '', now: 'just now', ship: 'Ship', before: 'before', late: 'LATE', relay: 'Relay point', home: 'Home', design: 'Design', colour: 'Colour', several: 'several pieces', newOrder: 'New order', sound: 'Sound off', soundOn: 'Sound on', full: 'Full screen', demo: 'EXAMPLE · made-up orders', link: 'Link this screen', linkHow: 'In the Avenue Tissu admin, open “Staff, PINs and TV screen” and type this code at the top, in “Link a TV with its code”:', linkOr: 'Or open on this screen the TV link made in the admin (…/display/XXXX-XXXX).', valid: 'Valid {n} min · a new code comes by itself', seeDemo: 'See an example', revoked: 'This screen’s link was removed in the admin, or the address is mistyped. Link the screen with the code below, or open the new link.', badLink: 'This screen address is incomplete: check the 8 characters after /display/.', tz: 'Time in', pieces: 'piece(s)', updated: 'updated', more: '+{n} more', reconnecting: 'Connection lost · trying again…', since: 'Offline since {t} · trying again…', stale: 'No connection since {t}: the orders below may be out of date.', offline: 'No connection to the server · trying again…', busy: 'Too many new codes were asked from this connection: a new code comes by itself in a few minutes.',
      tips: 'Take the right roll: check the design and colour numbers on the ticket.|Measure flat without pulling; cut straight, never shorter than the ticket.|One-way print or napped fabric: every cut the same way.|Velvet: roll on a tube, never fold.|Satin, silk, chiffon: roll with tissue paper.|Cotton, linen, wool: fold neatly in three, bag it.|Put the ticket on the cut fabric, then slip it into the parcel.|Address label: admin → Order → Parcel label 10×15.|Relay point: drop off before 5 pm.' },
  };
  // the 26 characters of a TV link: no 0/O, 1/I/L, 5/S, 2/Z look-alikes are kept apart (B, S, U, V, Z are left out)
  var ALPHABET = '23456789ACDEFGHJKMNPQRTWXY', LINK_KEY = 'linore.displayLink', TOKEN_KEY = 'linore.screenToken', LANG_KEY = 'linore.screenLang';
  var POLL = 10000, STALE = 120000, UI_MS = 5000;

  function store(k: string, v?: string | null) {
    try { if (v === undefined) return localStorage.getItem(k) || ''; if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ }
    return '';
  }
  function param(name: string) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : '';
  }
  var forced = param('lang') || store(LANG_KEY), nav = (navigator.language || 'fr').toLowerCase();
  var L = forced === 'en' || forced === 'fr' ? forced : nav.indexOf('fr') === 0 ? 'fr' : 'en';
  // dates and times follow the TV's own language (unless a language was chosen for this screen)
  var LOC = forced === 'en' || forced === 'fr' ? (L === 'fr' ? 'fr-FR' : 'en-GB') : (navigator.language || (L === 'fr' ? 'fr-FR' : 'en-GB'));
  function t(k: string, n?: number | string) { return (TX[L][k] || k).replace('{n}', String(n)).replace('{t}', String(n)); }
  function $(id: string) { return document.getElementById(id) as HTMLElement; }
  // the live shop (data-site="production"): no sample orders and no link to them; a page without the mark is not live
  function liveSite() { try { return document.documentElement.getAttribute('data-site') === 'production'; } catch (e) { return false; } }
  function esc(s: unknown) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function pad2(n: number) { return n < 10 ? '0' + n : String(n); }
  function hasClass(el: HTMLElement, c: string) { return (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function setClass(el: HTMLElement, c: string, on: boolean) {
    var has = hasClass(el, c);
    if (on && !has) el.className = (el.className ? el.className + ' ' : '') + c;
    if (!on && has) el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
  }
  // in-place updates: a part of the screen is rewritten only when its content changed, so nothing flickers
  var drawn: Record<string, string> = {};
  function put(id: string, html: string) { if (drawn[id] === html) return; drawn[id] = html; $(id).innerHTML = html; }
  // without Intl (old TV browsers) dates and numbers are written by hand, in French or English
  var DAYS: Record<string, string[]> = { fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] };
  var MONTHS: Record<string, string[]> = { fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
  var hasIntl = typeof Intl !== 'undefined' && !!Intl.DateTimeFormat;
  function fmtByHand(d: Date, o: Intl.DateTimeFormatOptions) {
    if (o.weekday && o.month) return L === 'fr' ? DAYS.fr[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS.fr[d.getMonth()] : DAYS.en[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS.en[d.getMonth()];
    if (o.weekday) return DAYS[L][d.getDay()];
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + (o.second ? ':' + pad2(d.getSeconds()) : '');
  }
  function fmt(d: Date, o: Intl.DateTimeFormatOptions) { if (!hasIntl) return fmtByHand(d, o); try { return new Intl.DateTimeFormat(LOC, o).format(d); } catch (e) { return fmtByHand(d, o); } }
  function numByHand(n: number, digits: number) { var s = n.toFixed(digits); return L === 'fr' ? s.replace('.', ',') : s; }
  function num(n: number, digits: number) { if (!hasIntl) return numByHand(n, digits); try { return n.toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits }); } catch (e) { return numByHand(n, digits); } }
  var tzName = '';
  try { tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* no time zone name */ }

  /** The 8 characters of a TV link from what was typed or pasted (dashes, spaces, case and trailing junk ignored). */
  function normalize(s: string) {
    var c = String(s || '').toUpperCase().replace(/[^A-Z0-9]+$/, '').replace(/[\s-]+/g, '');
    if (c.length !== 8) return '';
    for (var i = 0; i < c.length; i++) if (ALPHABET.indexOf(c.charAt(i)) < 0) return '';
    return c;
  }
  function group(c: string) { return c.slice(0, 4) + '-' + c.slice(4); }

  // ---------- the server, with XMLHttpRequest (older TV browsers have no fetch) ----------
  function request(method: string, url: string, headers: Record<string, string>, body: string | null, done: Done) {
    var x = new XMLHttpRequest(), finished = false;
    var end = function (status: number) {
      if (finished) return; finished = true;
      var j = null;
      try { j = JSON.parse(x.responseText); } catch (e) { /* not JSON */ }
      done(status, j);
    };
    try {
      x.open(method, url + (url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now(), true);
      for (var k in headers) if (Object.prototype.hasOwnProperty.call(headers, k)) x.setRequestHeader(k, headers[k]);
      if (body) x.setRequestHeader('content-type', 'application/json');
      x.timeout = 15000;
      x.onreadystatechange = function () { if (x.readyState === 4) end(x.status); };
      x.ontimeout = function () { end(0); };
      x.send(body);
    } catch (e) { end(0); }
  }

  var link = '', token = '', demo = false, orders: Order[] = [], seen: Record<string, boolean> = {}, first = true, failures = 0;
  var lastOk = 0, timer = 0, soundOn = false, ac: AudioContext | null = null, tip = 0, lock: { release(): void } | null = null;
  var hm = function (iso: string) { return fmt(new Date(iso), { hour: '2-digit', minute: '2-digit' }); };
  function dayLabel(iso: string) {
    var d = new Date(iso), n = new Date(), tm = new Date(); tm.setDate(n.getDate() + 1);
    if (d.toDateString() === n.toDateString()) return L === 'fr' ? 'aujourd’hui' : 'today';
    if (d.toDateString() === tm.toDateString()) return L === 'fr' ? 'demain' : 'tomorrow';
    return fmt(d, { weekday: 'long' });
  }
  function age(iso: string) {
    var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (m < 1) return t('now');
    var v = m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad2(m % 60);
    return L === 'fr' ? t('ago') + ' ' + v : v + ' ago';
  }
  function len(x: Line) { return x.unit === 'm' ? num(x.qty / 100, 2) + ' m' : '× ' + x.qty + ' ' + t('pieces'); }
  function isToday(iso: string | null) { return !!iso && new Date(iso).toDateString() === new Date().toDateString(); }
  function metresOf(o: Order) { var s = 0; for (var i = 0; i < o.lines.length; i++) if (o.lines[i].unit === 'm') s += o.lines[i].qty; return s; }

  // ---------- sound: a short chime, possible once a key or the screen was pressed (browsers require it) ----------
  function unlockSound() {
    if (soundOn) return;
    try {
      var W = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      var C = W.AudioContext || W.webkitAudioContext;
      if (!C) return;
      ac = ac || new C();
      if (ac.resume) ac.resume();
      soundOn = true;
      $('btn-sound').innerHTML = esc(t('soundOn'));
    } catch (e) { /* no sound on this TV */ }
  }
  function chime() {
    if (!soundOn || !ac) return;
    try {
      var g = ac.createGain(); g.connect(ac.destination); g.gain.value = 0.12;
      var notes = [880, 1175, 1568];
      for (var i = 0; i < notes.length; i++) { var o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = notes[i]; o.connect(g); o.start(ac.currentTime + i * 0.16); o.stop(ac.currentTime + i * 0.16 + 0.22); }
    } catch (e) { /* no sound on this TV */ }
  }

  // ---------- drawing ----------
  function tile(cls: string, n: string, label: string) { return '<div class="tile ' + cls + '"><b>' + esc(n) + '</b><span>' + esc(label) + '</span></div>'; }
  function lineHtml(x: Line) {
    return '<li class="ln"><img src="/img/sw/' + esc(x.sw) + '.svg" alt="" width="64" height="64"><span class="ref">' +
      (x.design ? t('design') + ' <b>' + esc(x.design) + '</b>' : '') + (x.colourNo ? ' · ' + t('colour') + ' <b>' + esc(x.colourNo) + '</b>' : '') +
      '<i>' + esc(x.name[L as 'fr'] || x.name.fr) + ' — ' + esc(x.colour[L as 'fr'] || x.colour.fr) + (x.split && x.unit === 'm' ? ' · ' + t('several') : '') + '</i></span><strong>' + esc(len(x)) + '</strong></li>';
  }
  function count(s: string) { var n = 0; for (var i = 0; i < orders.length; i++) if (orders[i].status === s) n++; return n; }
  function draw() {
    var open = orders.filter(function (o) { return o.status !== 'shipped'; }), metres = 0, i;
    for (i = 0; i < orders.length; i++) if (orders[i].status === 'new' || orders[i].status === 'cutting') metres += metresOf(orders[i]);
    put('tiles', tile('t-today', String(orders.filter(function (o) { return isToday(o.created_at); }).length), t('today')) + tile('t-new', String(count('new')), t('tocut')) +
      tile('t-cut', String(count('cutting')), t('cutting')) + tile('t-ready', String(count('ready')), t('ready')) +
      tile('t-ship', String(orders.filter(function (o) { return o.status === 'shipped' && isToday(o.shipped_at); }).length), t('shipped')) +
      tile('t-m', num(metres / 100, 1) + ' m', t('metres')));
    var latest = orders.slice().sort(function (a, b) { return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0; })[0];
    put('latest', '<h2>' + esc(t('latest')) + '</h2>' + (latest ?
      '<div class="lt ' + esc(latest.status) + '"><p class="no"><b>' + esc(latest.number || '—') + '</b><span>' + esc(age(latest.created_at)) + '</span></p>' +
      '<p class="dest"><span class="m">' + esc(latest.method === 'relay' ? t('relay') : t('home')) + '</span> ' + esc(latest.who) + ' · ' + esc(latest.postcode + ' ' + latest.city) + ' · ' + esc(latest.country) + '</p>' +
      '<p class="ship' + (Date.parse(latest.ship_by) < Date.now() && latest.status !== 'shipped' ? ' late' : '') + '">' + esc(t('ship')) + ' ' + esc(dayLabel(latest.ship_by)) + ' ' + esc(t('before')) + ' ' + esc(hm(latest.ship_by)) + '</p>' +
      '<ul>' + latest.lines.slice(0, 4).map(lineHtml).join('') + '</ul>' + (latest.lines.length > 4 ? '<p class="more">' + esc(t('more', latest.lines.length - 4)) + '</p>' : '') + '</div>'
      : '<div class="none"><p>' + esc(t('none')) + '</p><small>' + esc(t('noneSub')) + '</small></div>'));
    var next = open.slice().sort(function (a, b) { return a.ship_by < b.ship_by ? -1 : a.ship_by > b.ship_by ? 1 : 0; }).slice(0, 6);
    put('next', '<h2>' + esc(t('first')) + '</h2>' + (next.length ? '<ol>' + next.map(function (o) {
      var late = Date.parse(o.ship_by) < Date.now(), m = metresOf(o);
      return '<li class="' + esc(o.status) + (late ? ' late' : '') + '"><b>' + esc(o.number || '—') + '</b><span class="when">' + (late ? esc(t('late')) : esc(dayLabel(o.ship_by) + ' ' + hm(o.ship_by))) + '</span><span class="st">' + esc(t(o.status === 'new' ? 'tocut' : o.status)) + '</span><span class="mm">' + (m ? esc(num(m / 100, 1) + ' m') : '') + '</span></li>';
    }).join('') + '</ol>' + (open.length > 6 ? '<p class="more">' + esc(t('more', open.length - 6)) + '</p>' : '') : '<p class="quiet">—</p>'));
  }
  function clock() {
    var n = new Date();
    put('clock', esc(fmt(n, { hour: '2-digit', minute: '2-digit' })) + '<small>' + pad2(n.getSeconds()) + '</small>');
    var d = fmt(n, { weekday: 'long', day: 'numeric', month: 'long' });
    put('date', esc(d.charAt(0).toUpperCase() + d.slice(1) + (tzName ? ' · ' + t('tz') + ' ' + tzName.split('/').pop()!.replace(/_/g, ' ') : '')));
    connection();
  }
  /** The status line under the title, and the banner when the data may be old. */
  function connection() {
    var s = $('status'), since = lastOk ? hm(new Date(lastOk).toISOString()) : '';
    var down = failures > 0, old = down && (!lastOk || Date.now() - lastOk > STALE);
    s.className = 'status ' + (demo ? 'ok' : !down ? 'ok' : old ? 'bad' : 'warn');
    var text = demo ? t('demo') : !down ? t('live') + (lastOk ? ' · ' + t('updated') + ' ' + fmt(new Date(lastOk), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '') : since ? t('since', since) : t('reconnecting');
    if (s.textContent !== text) s.textContent = text;
    setClass($('board'), 'stale', old && !!lastOk);
    put('conn', old && lastOk ? esc(t('stale', since)) : '');
    setClass($('conn'), 'on', old && !!lastOk);
  }
  function flash(o: Order) {
    var f = $('flash');
    f.innerHTML = '<p>' + esc(t('newOrder')) + '</p><b>' + esc(o.number || '—') + '</b><span>' + esc(o.lines.map(function (x) { return (x.design ? t('design') + ' ' + x.design + ' · ' : '') + len(x); }).join('   ·   ')) + '</span>';
    setClass(f, 'on', true); chime();
    setTimeout(function () { setClass(f, 'on', false); }, 9000);
  }
  // ---------- order requests (until card payment opens): number, town and time; a chime when a new one comes in ----------
  var askSeen: Record<string, boolean> = {}, askFirst = true;
  function asks(list: { number: string; created_at: string; city: string | null }[]) {
    var el = $('asks'), fresh = false, i;
    for (i = 0; i < list.length; i++) if (!askSeen[list[i].number]) { askSeen[list[i].number] = true; fresh = true; }
    if (fresh && !askFirst) chime();
    askFirst = false;
    if (!el) return;
    el.innerHTML = list.length ? '<p><b>' + esc(list.length > 1 ? t('asks', list.length) : t('ask')) + '</b><span>' + esc(t('askSub')) + '</span></p><ul>' +
      list.map(function (r) { return '<li><b>' + esc(r.number) + '</b>' + (r.city ? ' · ' + esc(r.city) : '') + ' · ' + esc(age(r.created_at)) + '</li>'; }).join('') + '</ul>' : '';
    setClass(el, 'on', list.length > 0);
  }
  /** The old-browser sentence goes once a first screen is drawn (if the script fails before, it stays). */
  function ready() {
    var old = document.getElementById('old');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    document.documentElement.setAttribute('data-board', 'ready');
  }

  // ---------- data ----------
  function take(list: Order[]) {
    var fresh = list.filter(function (o) { return !seen[o.id]; });
    for (var i = 0; i < list.length; i++) seen[list[i].id] = true;
    orders = list; draw(); ready();
    if (!first && fresh.length) flash(fresh.sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; })[0]);
    first = false;
  }
  function auth(): Record<string, string> { return link ? { 'x-display-link': link } : { authorization: 'Bearer ' + token }; }
  function poll() {
    clearTimeout(timer);
    request('GET', '/api/screen/orders', auth(), null, function (status, j) {
      if (status === 401) {
        if (link && store(LINK_KEY) === link) store(LINK_KEY, null);
        if (!link) store(TOKEN_KEY, null);
        link = ''; token = '';
        setClass($('board'), 'off', true); pair(t('revoked'));
        return;
      }
      if (status === 200 && j && j.orders) {
        failures = 0; lastOk = Date.now();
        asks(j.requests || []); take(j.orders as Order[]); connection();
        timer = window.setTimeout(poll, POLL);
        return;
      }
      // offline, server busy or a network error: wait longer each time (10 s, 20 s, 40 s, then every minute)
      failures++; connection(); ready();
      timer = window.setTimeout(poll, Math.min(60000, POLL * Math.pow(2, failures - 1)) + Math.floor(Math.random() * 3000));
    });
  }

  // ---------- linking without a link: show a code, wait for the owner to type it in the admin ----------
  // The code in use is kept on this TV until it expires, so a reload or a power cut shows the same code again instead
  // of asking a new one each time. The server gives 30 new codes an hour to one connection; past that it answers 429
  // with the seconds to wait, and the TV says so (it is not « no connection ») and asks again a few minutes later.
  type Pairing = { id: string; code: string; poll: string; until: number };
  var pairTimer = 0, PAIR_KEY = 'linore.screenPair';
  function keptPairing(): Pairing | null {
    var s: Pairing | null = null;
    try { s = JSON.parse(store(PAIR_KEY) || 'null'); } catch (e) { /* not JSON */ }
    if (s && typeof s.id === 'string' && typeof s.poll === 'string' && /^\d{6}$/.test(String(s.code)) && s.until - Date.now() > 60000) return s;
    if (s) store(PAIR_KEY, null);
    return null;
  }
  function pairMessage(text: string, note?: string) {
    $('pair').innerHTML = '<div class="pair-box">' + $('brand').innerHTML + '<h1>' + esc(text) + '</h1>' + (note ? '<p class="note">' + esc(note) + '</p>' : '') + '</div>';
    ready();
  }
  function pair(note?: string) {
    clearTimeout(pairTimer);
    setClass($('pair'), 'on', true);
    var kept = keptPairing();
    if (kept) { showCode(kept, note, true); return; }
    request('POST', '/api/screen/pair', {}, '{}', function (status, p) {
      if (status === 429) {
        pairMessage(t('busy'), note);
        pairTimer = window.setTimeout(function () { pair(note); }, Math.max(60, Math.min(300, p && p.retry > 0 ? p.retry : 300)) * 1000); return;
      }
      if (status !== 200 || !p || !p.code) { pairMessage(t('offline'), note); pairTimer = window.setTimeout(function () { pair(note); }, 15000); return; }
      var fresh: Pairing = { id: String(p.id), code: String(p.code), poll: String(p.poll), until: Date.now() + p.minutes * 60000 };
      store(PAIR_KEY, JSON.stringify(fresh));
      showCode(fresh, note, false);
    });
  }
  function showCode(p: Pairing, note: string | undefined, kept: boolean) {
    $('pair').innerHTML = '<div class="pair-box">' + $('brand').innerHTML + '<h1>' + esc(t('link')) + '</h1>' + (note ? '<p class="note">' + esc(note) + '</p>' : '') + '<p>' + esc(t('linkHow')) + '</p><p class="code">' + esc(p.code.slice(0, 3)) + ' ' + esc(p.code.slice(3)) + '</p><p class="small">' + esc(t('valid', Math.max(1, Math.round((p.until - Date.now()) / 60000)))) + '</p><p class="small">' + esc(t('linkOr')) + '</p>' + (!liveSite() ? '<p><a href="#demo">' + esc(t('seeDemo')) + '</a></p>' : '') + '</div>';
    ready();
    var wait = function () {
      if (Date.now() > p.until) { store(PAIR_KEY, null); pair(); return; }
      request('GET', '/api/screen/pair/' + encodeURIComponent(p.id) + '?s=' + encodeURIComponent(p.poll), {}, null, function (st, j) {
        // expired, or a kept code the server no longer knows: a new code
        if (st === 410 || (st === 404 && kept)) { store(PAIR_KEY, null); pair(); return; }
        if (st === 200 && j && j.link && normalize(j.link)) { store(PAIR_KEY, null); store(LINK_KEY, normalize(j.link)); location.replace('/display/' + group(normalize(j.link))); return; }
        if (st === 200 && j && j.token) { store(PAIR_KEY, null); token = j.token; store(TOKEN_KEY, token); setClass($('pair'), 'on', false); begin(); return; }
        pairTimer = window.setTimeout(wait, st ? 3000 : 6000);
      });
    };
    pairTimer = window.setTimeout(wait, kept ? 1000 : 3000);
  }

  // ---------- demonstration: fictional orders, nothing sent or read ----------
  function sample(): Order[] {
    var n = Date.now(), iso = function (min: number) { return new Date(n - min * 60000).toISOString(); }, soon = function (min: number) { return new Date(n + min * 60000).toISOString(); };
    var ln = function (fr: string, en: string, cfr: string, cen: string, sw: string, design: string, no: string, qty: number, split: boolean): Line { return { name: { fr: fr, en: en }, colour: { fr: cfr, en: cen }, sw: sw, design: design, colourNo: no, material: '', unit: 'm', qty: qty, split: split, direction: 'none' }; };
    return [
      { id: 'd1', number: 'LN-2026-0214', created_at: iso(3), ship_by: soon(240), status: 'new', method: 'relay', country: 'FR', city: 'Lyon', postcode: '69003', who: 'Camille T.', demo: 1, shipped_at: null, lines: [ln('Popeline de coton « Prairie »', 'Cotton poplin ‘Meadow’', 'Écru', 'Ecru', 'cot-prairie-ecru', '2300', '1', 240, true), ln('Lin lavé « Dune »', 'Washed linen ‘Dune’', 'Naturel', 'Natural', 'lin-dune-naturel', '2335', '1', 150, false)] },
      { id: 'd2', number: 'LN-2026-0213', created_at: iso(48), ship_by: soon(150), status: 'cutting', method: 'home', country: 'FR', city: 'Paris', postcode: '75011', who: 'Inès S.', demo: 1, shipped_at: null, lines: [ln('Velours extensible « Opéra »', 'Stretch velvet ‘Opera’', 'Émeraude', 'Emerald', 'vel-opera-emeraude', '2398', '2', 300, false)] },
      { id: 'd3', number: 'LN-2026-0212', created_at: iso(130), ship_by: soon(90), status: 'ready', method: 'relay', country: 'BE', city: 'Bruxelles', postcode: '1050', who: 'Léa M.', demo: 1, shipped_at: null, lines: [ln('Satin duchesse « Gala »', 'Duchess satin ‘Gala’', 'Ivoire', 'Ivory', 'sat-gala-ivoire', '2391', '3', 420, true)] },
      { id: 'd4', number: 'LN-2026-0209', created_at: iso(1500), ship_by: iso(20), status: 'new', method: 'home', country: 'FR', city: 'Nantes', postcode: '44000', who: 'Hugo B.', demo: 1, shipped_at: null, lines: [ln('Double gaze de coton « Confettis »', 'Cotton double gauze ‘Confetti’', 'Moutarde', 'Mustard', 'cot-confettis-moutarde', '2314', '2', 200, false)] },
      { id: 'd5', number: 'LN-2026-0207', created_at: iso(300), ship_by: iso(-60), status: 'shipped', method: 'relay', country: 'FR', city: 'Lille', postcode: '59000', who: 'Sarah K.', demo: 1, shipped_at: iso(25), lines: [ln('Jersey de coton « Essentiel »', 'Cotton jersey ‘Essential’', 'Marine', 'Navy', 'jer-essentiel-marine', '2342', '3', 180, false)] },
    ];
  }

  // ---------- a TV left on for weeks: awake, and a fresh copy every night ----------
  function wake() {
    try {
      var n = navigator as unknown as { wakeLock?: { request(k: string): { then(ok: (l: { release(): void; addEventListener(e: string, f: () => void): void }) => void, no: () => void): void } } };
      if (!n.wakeLock || lock || document.visibilityState === 'hidden') return;
      n.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () { /* not allowed now */ });
    } catch (e) { /* this TV sleeps on its own settings */ }
  }
  function nightly() {
    var now = new Date(), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 4, 0, 0, 0);
    if (at.getTime() - now.getTime() < 30 * 60000) at.setDate(at.getDate() + 1);
    window.setTimeout(function reload() {
      // only when the server answers: a reload while offline would leave the browser's error page on the TV
      request('GET', '/api/health', {}, null, function (st) { if (st === 200) location.reload(); else window.setTimeout(reload, 10 * 60000); });
    }, at.getTime() - now.getTime() + Math.floor(Math.random() * 15 * 60000));
  }

  // ---------- the buttons: hidden until a mouse moves or a remote key is pressed, hidden again after 5 s ----------
  var uiTimer = 0;
  function showUi(e: Event) {
    unlockSound();
    var on = hasClass(document.body, 'ui-on');
    setClass(document.body, 'ui-on', true);
    clearTimeout(uiTimer);
    uiTimer = window.setTimeout(function () { setClass(document.body, 'ui-on', false); var a = document.activeElement as HTMLElement | null; if (a && a.blur && $('btns').contains(a)) a.blur(); }, UI_MS);
    // a remote's first key only shows the buttons; the next ones move between them and press them
    if (!on && e.type === 'keydown') { var b = $('btn-sound'); if (b.focus) b.focus(); if (e.preventDefault) e.preventDefault(); }
  }

  function begin() {
    setClass($('board'), 'off', false);
    if (demo) { take(sample()); connection(); return; }
    poll();
  }
  function start() {
    document.documentElement.lang = L;
    $('title').textContent = t('title');
    $('btn-sound').innerHTML = esc(t('sound')); $('btn-full').innerHTML = esc(t('full')); $('btn-lang').innerHTML = L === 'fr' ? 'EN' : 'FR';
    $('btn-sound').onclick = function () { if (soundOn) { soundOn = false; $('btn-sound').innerHTML = esc(t('sound')); } else { unlockSound(); chime(); } };
    $('btn-full').onclick = function () {
      var d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      try { if (d.requestFullscreen) { var r = d.requestFullscreen() as unknown as { then?: unknown; catch?: (f: () => void) => void }; if (r && r.catch) r.catch(function () { /* refused */ }); } else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen(); } catch (e) { /* not on this TV */ }
    };
    $('btn-lang').onclick = function () { store(LANG_KEY, L === 'fr' ? 'en' : 'fr'); location.reload(); };
    document.addEventListener('mousemove', showUi); document.addEventListener('keydown', showUi); document.addEventListener('touchstart', showUi); document.addEventListener('click', showUi);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { wake(); if (failures && !demo && (link || token)) poll(); } });
    window.addEventListener('online', function () { if (failures && !demo && (link || token)) poll(); });
    clock(); setInterval(clock, 1000);
    var tips = t('tips').split('|');
    var showTip = function () { put('tip', esc(tips[tip % tips.length])); tip++; };
    showTip(); setInterval(showTip, 9000);
    setInterval(function () { if (orders.length) draw(); }, 30000);
    window.addEventListener('hashchange', function () { location.reload(); });
    wake(); nightly();

    var path = /^\/display\/([^/?#]*)\/?$/.exec(location.pathname), h = location.hash;
    // the invented demonstration orders never show on a production build's TV (make-it-real, 18 Dec 2026)
    demo = h === '#demo' && !liveSite();
    if (demo) { begin(); return; }
    if (path && path[1]) {
      link = normalize(decodeURIComponent(path[1]));
      if (!link) { setClass($('board'), 'off', true); pair(t('badLink')); return; }
      store(LINK_KEY, link);
      begin(); return;
    }
    // the older one-time link (#t=…) and screens linked before TV links existed keep working
    if (/^#t=[\w-]{20,}$/.test(h)) { token = h.slice(3); store(TOKEN_KEY, token); history.replaceState(null, '', location.pathname + location.search); }
    var known = normalize(store(LINK_KEY));
    if (!token && known) { location.replace('/display/' + group(known)); return; }
    token = token || store(TOKEN_KEY);
    if (token) begin(); else { setClass($('board'), 'off', true); pair(); }
  }
  start();
})();
