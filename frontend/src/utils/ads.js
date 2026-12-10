// Google AdSense: one small banner, on the website only.
// The Android app is built from the same code, but must never load AdSense
// (Play policy: apps use AdMob, and the Play listing says "no ads").
// Both IDs are public: they appear in every page that shows the ad.

export const ADSENSE_CLIENT = 'ca-pub-7302221828509524';
export const ADSENSE_SLOT = '8541943108'; // "Vault Manager web - bottom banner"

// Ads load only on the live website, never on localhost, previews or tests.
export const AD_HOSTS = ['money-manager-isuru.web.app'];

/**
 * Pure check: may this page show ads? (test/ads.test.js)
 * Never when the address has a query or hash: other screens open Transactions
 * with the user's own text in it (?q=<notes>), and Google receives the page address.
 */
export function adsAllowed({ native, hostname, search = '', hash = '', client = ADSENSE_CLIENT, slot = ADSENSE_SLOT }) {
  if (native) return false;
  if (!client || !slot) return false;
  if (search || hash) return false;
  return AD_HOSTS.includes(hostname);
}

export function adsAllowedHere({ search = '', hash = '' } = {}) {
  if (typeof window === 'undefined') return false;
  return adsAllowed({
    native: window.Capacitor?.isNativePlatform?.() === true,
    hostname: window.location.hostname,
    search,
    hash,
  });
}

let loading = null;

/** Add the AdSense script once, after the page has finished its own work. */
export function loadAdSense() {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const add = () => {
      const s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
      s.onload = resolve;
      s.onerror = () => reject(new Error('AdSense blocked or offline'));
      document.head.appendChild(s);
    };
    if ('requestIdleCallback' in window) window.requestIdleCallback(add, { timeout: 4000 });
    else window.setTimeout(add, 2000);
  });
  return loading;
}

/** The website (not the app) can show Google's consent choices again. */
export function canReopenConsent() {
  if (typeof window === 'undefined') return false;
  return adsAllowed({ native: window.Capacitor?.isNativePlatform?.() === true, hostname: window.location.hostname });
}

/** Reopen Google's consent message (Privacy & messaging). Loads the ad script if needed. */
export function reopenConsent() {
  loadAdSense().then(() => {
    window.googlefc = window.googlefc || {};
    window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
    window.googlefc.callbackQueue.push(() => window.googlefc.showRevocationMessage?.());
  }).catch(() => {});
}
