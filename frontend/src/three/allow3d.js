/*
 * Is live WebGL worth it on this device? Anyone who gets `false` sees the
 * still picture instead, and Three.js is never downloaded.
 * `env` is passed in so this can be tested without a browser.
 */
export function allow3d({ wide, reducedMotion = false, connection, deviceMemory, cores, native = false }) {
  if (!wide || reducedMotion || native) return false;
  if (connection?.saveData || /2g|3g/.test(connection?.effectiveType || '')) return false;
  // Both are missing in some browsers; only a known-low value counts as weak.
  if (deviceMemory && deviceMemory < 4) return false;
  if (cores && cores < 4) return false;
  return true;
}
