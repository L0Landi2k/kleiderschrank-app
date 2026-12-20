// Einwilligung für Google Analytics (tuckly.de). Ohne „Alle akzeptieren“ wird nichts von Google geladen.
// Die Wahl liegt im localStorage des Browsers (kein Cookie), gilt 12 Monate und lässt sich unten auf jeder Seite
// unter „Cookie-Einstellungen“ ändern. Version hochzählen, wenn sich der Umfang ändert (Banner erscheint dann neu).
(function () {
  var GA_ID = 'G-FSN78MWDBR';
  var KEY = 'tuckly-consent';
  var VERSION = 1;
  var MAX_AGE = 365 * 24 * 3600 * 1000;

  function read() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && v.v === VERSION && Date.now() - v.at < MAX_AGE) return v.choice;
    } catch (e) { /* kaputt oder gesperrt: neu fragen */ }
    return null;
  }
  function save(choice) {
    try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, choice: choice, at: Date.now() })); } catch (e) { /* privater Modus */ }
  }

  var loaded = false;
  function loadAnalytics() {
    if (loaded) return;
    loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
    window.gtag('js', new Date());
    window.gtag('config', GA_ID);
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(s);
  }

  /** Ereignis an Google Analytics, nur mit Einwilligung (z. B. Eintragung in die Warteliste). */
  window.tucklyTrack = function (name, params) {
    if (loaded && window.gtag) window.gtag('event', name, params || {});
  };

  // Google-Cookies löschen, wenn jemand die Einwilligung zurücknimmt.
  function clearGoogleCookies() {
    var host = location.hostname.replace(/^www\./, '');
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (/^(_ga|_gid|_gat|_gcl)/.test(name)) {
        ['', '; domain=' + host, '; domain=.' + host].forEach(function (d) {
          document.cookie = name + '=; Max-Age=0; path=/' + d;
        });
      }
    });
  }

  var banner = null;
  function hide() {
    if (banner) { banner.remove(); banner = null; }
  }
  function choose(choice) {
    var before = read();
    save(choice);
    hide();
    if (choice === 'all') loadAnalytics();
    else if (before === 'all') { clearGoogleCookies(); location.reload(); }
  }

  function show() {
    if (banner) return;
    banner = document.createElement('section');
    banner.className = 'consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie-Einstellungen');
    var text = document.createElement('p');
    text.innerHTML = '<strong>Hilfst du uns, Tuckly besser zu machen?</strong> Mit deiner Zustimmung nutzen wir Google Analytics, um Seite und Werbung zu verbessern. '
      + 'Google setzt Cookies und schätzt Region, Altersgruppe und Interessen unserer Besucher, auch mit Übermittlung in die USA. '
      + 'Ohne Zustimmung zählen wir nur anonym, ohne Cookies. Ändern kannst du das unten unter „Cookie-Einstellungen“. '
      + '<a href="/datenschutz#3-17-website-tuckly-de">Mehr dazu</a>';
    var row = document.createElement('div');
    row.className = 'consent-row';
    var no = document.createElement('button');
    no.type = 'button';
    no.className = 'pill ghost';
    no.textContent = 'Nur notwendige';
    no.addEventListener('click', function () { choose('necessary'); });
    var yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'pill';
    yes.textContent = 'Alle akzeptieren';
    yes.addEventListener('click', function () { choose('all'); });
    row.appendChild(no);
    row.appendChild(yes);
    banner.appendChild(text);
    banner.appendChild(row);
    document.body.appendChild(banner);
  }

  function init() {
    var choice = read();
    if (choice === 'all') loadAnalytics();
    else if (!choice) show();
    document.querySelectorAll('[data-consent-open]').forEach(function (b) {
      b.addEventListener('click', show);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
