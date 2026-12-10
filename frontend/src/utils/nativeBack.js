// Android app: what the phone's Back button should do. Kept free of React and
// Capacitor imports so it can be unit-tested (test/nativeBack.test.js).

/**
 * Decide the Back button's action.
 *  - 'close-layer'  : an open modal, sheet or dialog closes first
 *  - 'back'         : go back one page
 *  - 'confirm-exit' : on the first page, ask before leaving the app
 * `idx` is React Router's position in the history (window.history.state.idx);
 * the WebView often reports canGoBack=false for in-app page changes.
 */
export function nativeBackAction({ hasLayer, canGoBack, idx }) {
  if (hasLayer) return 'close-layer';
  if (canGoBack || (typeof idx === 'number' && idx > 0)) return 'back';
  return 'confirm-exit';
}

// The mounted <ExitConfirm /> registers itself here. Before React has mounted
// (or if it crashed) there is no asker, and Back leaves the app straight away
// so the user is never trapped.
let asker = null;

/** Register the function that opens the "Exit?" dialog. Returns an unregister function. */
export function setExitAsker(fn) {
  asker = fn;
  return () => { if (asker === fn) asker = null; };
}

/** Ask the user before exiting. Returns false when nothing could ask. */
export function askToExit() {
  if (!asker) return false;
  asker();
  return true;
}
