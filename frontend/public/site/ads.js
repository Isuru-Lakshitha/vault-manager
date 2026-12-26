// Google AdSense for the public reading pages (guide and articles) only.
// The app itself never loads ad code. These files are also copied into the
// Android app, which must never show AdSense, so ads need the live address.
// Both IDs are public: they appear in every page that shows the ad.
(function () {
  var CLIENT = 'ca-pub-7302221828509524';
  var SLOT = '8541943108'; // "Vault Manager web - bottom banner"
  var AD_HOSTS = ['money-manager-isuru.web.app'];

  // The website only: never the Android app, localhost or previews.
  function liveSite() {
    if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return false;
    return AD_HOSTS.indexOf(window.location.hostname) !== -1;
  }

  // App addresses can carry the user's own text (/transactions?q=...). Ad code
  // can read the previous address and this tab's history, so show no ad then.
  function cleanHistory() {
    var urls = [document.referrer || ''];
    try {
      if (window.navigation) urls = urls.concat(window.navigation.entries().map(function (e) { return e.url || ''; }));
    } catch { return false; }
    return !urls.some(function (u) { return u.indexOf(window.location.origin + '/') === 0 && u.indexOf('?') !== -1; });
  }

  if (!liveSite()) return;

  var consent = document.querySelector('[data-consent]');
  if (consent) consent.hidden = false;

  if (!cleanHistory()) {
    // The choices need Google's script: open them in a new tab, which has no history.
    if (consent) consent.addEventListener('click', function () {
      window.open(window.location.pathname + '#cookies', '_blank', 'noopener,noreferrer');
    });
    return;
  }

  var box = document.querySelector('[data-ad]');
  if (!box) return;

  var ins = document.createElement('ins');
  ins.className = 'adsbygoogle ad-slot';
  ins.setAttribute('data-ad-client', CLIENT);
  ins.setAttribute('data-ad-slot', SLOT);
  box.appendChild(ins);
  box.hidden = false;

  var s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + CLIENT;
  s.onerror = function () { box.hidden = true; };
  document.head.appendChild(s);
  (window.adsbygoogle = window.adsbygoogle || []).push({});

  // Reopen Google's consent message (EEA/UK visitors).
  if (consent) {
    consent.addEventListener('click', function () {
      window.googlefc = window.googlefc || {};
      window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
      window.googlefc.callbackQueue.push(function () {
        if (window.googlefc.showRevocationMessage) window.googlefc.showRevocationMessage();
      });
    });
  }
})();
