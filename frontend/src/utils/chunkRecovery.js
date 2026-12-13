// A part of the app failed to load, usually because a new version replaced it.
// Ask the service worker to update, wait for the new version to install, and
// reload. Nothing is deleted: a weak connection can report "online" while
// nothing loads, and then the caches are all the user has.
const KEY = `vm_chunk_recoveries_${import.meta.env?.VITE_BUILD_STAMP || 'dev'}`;
const MAX_AUTOMATIC = 2; // per build and tab, so a failure can't reload forever
let running = null;

const wait = (ms) => new Promise(done => setTimeout(done, ms));
const activated = (worker) => new Promise(done => {
  const check = () => { if (worker.state === 'activated' || worker.state === 'redundant') done(); };
  worker.addEventListener('statechange', check);
  check();
});

async function updateThenReload() {
  if (navigator.onLine !== false) {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await Promise.race([reg?.update(), wait(5000)]);
      const next = reg?.installing || reg?.waiting;
      // Reloading before it has installed would show the old version again.
      if (next) await Promise.race([activated(next), wait(30000)]);
    } catch { /* reload anyway */ }
  }
  window.location.reload();
}

/**
 * Returns false when nothing will be done (offline, or already tried twice), so
 * the caller can show the error. `manual` is the user's own Reload button.
 */
export function refreshAfterChunkError({ manual = false } = {}) {
  if (!manual) {
    if (navigator.onLine === false) return false;
    if (running) return true; // one failure is often reported more than once
    try {
      const tries = Number(sessionStorage.getItem(KEY)) || 0;
      if (tries >= MAX_AUTOMATIC) return false;
      sessionStorage.setItem(KEY, String(tries + 1));
    } catch { return false; } // no storage, so no way to stop a loop
  }
  running ??= updateThenReload();
  return true;
}
