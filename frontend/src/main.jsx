import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'
import { installGlobalErrorHandlers } from './utils/errorLogger'
import { initLiquidGlass } from './motion/liquidGlass'
import { applyPerfMode, isLiteEffects } from './utils/perfMode'
import { LazyMotion, MotionConfig, MotionGlobalConfig } from 'framer-motion'
import { loadApi } from './utils/lazyData'
import { retryPendingOfflineWipe } from './utils/signOut'
import { closeTopBackLayer } from './utils/backLayers'
import { nativeBackAction, askToExit } from './utils/nativeBack'
import { recordFreshInstall } from './utils/appUpdate'

installGlobalErrorHandlers();
// Finish removing offline data that a previous sign-out couldn't (another tab had it open).
retryPendingOfflineWipe();
// Returning signed-in users: start fetching the data layer right away instead
// of waiting for Auth to restore the session (the sign-in page doesn't need it).
try {
  if (localStorage.getItem('vm_signed_in') === '1') {
    loadApi().catch(() => {});
    // Returning users open on the Dashboard: fetch it alongside the app shell.
    import('./pages/Dashboard').catch(() => {});
  }
} catch {}
// Before sign-in: a device that never signed in is a fresh install, so it
// won't be shown "What's new" as if it had updated.
recordFreshInstall();
applyPerfMode();
// Android app: framer-motion animations finish instantly (no per-frame work on
// page switches, sheets and counters); the WebView was spending ~0.4 s per switch.
if (isLiteEffects()) MotionGlobalConfig.skipAnimations = true;
initLiquidGlass();

// Android app: the phone's Back button goes back a page, and on the first page
// asks before leaving the app (instead of closing it from anywhere).
if (window.Capacitor?.isNativePlatform?.()) {
  import('@capacitor/app').then(({ App: NativeApp }) => {
    NativeApp.addListener('backButton', ({ canGoBack }) => {
      // An open modal or sheet closes first; typed-in data stays on the page.
      if (closeTopBackLayer()) return;
      const action = nativeBackAction({ hasLayer: false, canGoBack, idx: window.history.state?.idx });
      if (action === 'back') window.history.back();
      // First page: ask "Exit Vault Manager?" (components/ExitConfirm.jsx).
      else if (!askToExit()) NativeApp.exitApp();
    });
  }).catch(() => {});
  // A tapped bill/budget notification opens its page (also when it started the app).
  import('./utils/nativeReminders').then(m => m.listenForNotificationTaps()).catch(() => {});
}

// Build stamp: generated at build time (vite.config.js). A new value on each
// deploy flushes stale service-worker caches on client devices.
const BUILD_STAMP = import.meta.env.VITE_BUILD_STAMP || 'dev';
try {
  if (localStorage.getItem('vm_build_stamp') !== BUILD_STAMP) {
    localStorage.setItem('vm_build_stamp', BUILD_STAMP);
    if ('caches' in window) {
      caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).catch(() => {});
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => {
        for (const reg of regs) {
          reg.update().catch(() => {});
        }
      }).catch(() => {});
    }
  }
} catch {}

// Global handler for Vite dynamic chunk load errors when new assets are deployed
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const lastReload = parseInt(sessionStorage.getItem('vm_last_chunk_reload') || '0', 10);
  if (Date.now() - lastReload > 6000) {
    sessionStorage.setItem('vm_last_chunk_reload', String(Date.now()));
    if ('caches' in window) {
      caches.keys().then(keys => keys.forEach(k => caches.delete(k)));
    }
    window.location.reload();
  }
});

// Auto-reload active tabs when a new service worker takes control (after skipWaiting/clientsClaim)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const lastReload = parseInt(sessionStorage.getItem('vm_sw_controller_reload') || '0', 10);
    if (Date.now() - lastReload > 8000) {
      sessionStorage.setItem('vm_sw_controller_reload', String(Date.now()));
      window.location.reload();
    }
  });
}

// Remove the inline preload spinner once React mounts
const root = document.getElementById('root');
root.innerHTML = '';

// Animation features download in their own chunk right after start-up instead
// of being part of the first download (components use the light `m` element).
// Until it arrives, elements show their `initial` style. If it can't load, try
// once more, then reload once (same guard as the chunk-error handler below) so
// faded-in content isn't left hidden.
const loadMotionFeatures = () => import('./motion/features')
  .catch(() => import('./motion/features'))
  .then(mod => mod.default)
  .catch((err) => {
    const lastReload = parseInt(sessionStorage.getItem('vm_last_chunk_reload') || '0', 10);
    if (Date.now() - lastReload > 6000) {
      sessionStorage.setItem('vm_last_chunk_reload', String(Date.now()));
      window.location.reload();
    }
    throw err;
  });

// Dialogs and sheets live outside the routes, so set the motion mode at the root too.
createRoot(root).render(<LazyMotion features={loadMotionFeatures}><MotionConfig reducedMotion={isLiteEffects() ? 'always' : 'user'}><App /></MotionConfig></LazyMotion>)
