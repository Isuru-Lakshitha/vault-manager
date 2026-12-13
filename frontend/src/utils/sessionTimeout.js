// @ts-check

export const SESSION_TIMEOUT_OPTIONS = [
  { value: 5, label: '5 minutes' },
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '60 minutes' },
  { value: 0, label: 'Never (Default)' },
];

// Off unless chosen: the PIN lock protects the screen without signing anyone out.
const DEFAULT_TIMEOUT_MINUTES = 0;
const ACTIVITY_KEY = 'vm_last_activity';
const KEY_PREFIX = 'vm_session_timeout_mins:';

/**
 * Get the configured inactivity timeout (in minutes) for a user.
 * Returns 0 when disabled ("Never").
 * @param {string | null | undefined | { getItem: (k: string) => string | null }} [uidOrStorage]
 * @param {{ getItem: (k: string) => string | null }} [customStorage]
 * @returns {number}
 */
export function getSessionTimeoutMinutes(uidOrStorage, customStorage) {
  try {
    const isStorageObj =
      uidOrStorage && typeof uidOrStorage === 'object' && typeof uidOrStorage.getItem === 'function';
    const uid = isStorageObj ? 'anon' : /** @type {string | null | undefined} */ (uidOrStorage);
    const store = isStorageObj
      ? /** @type {{ getItem: (k: string) => string | null }} */ (uidOrStorage)
      : customStorage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store || typeof store.getItem !== 'function') return DEFAULT_TIMEOUT_MINUTES;
    const raw = store.getItem(`${KEY_PREFIX}${uid || 'anon'}`);
    if (raw === null || raw === '') return DEFAULT_TIMEOUT_MINUTES;
    const parsed = Number(raw);
    if ([0, 5, 15, 30, 60].includes(parsed)) return parsed;
    return DEFAULT_TIMEOUT_MINUTES;
  } catch {
    return DEFAULT_TIMEOUT_MINUTES;
  }
}

/**
 * Persist the inactivity timeout setting (in minutes) for a user.
 * Supports both `setSessionTimeoutMinutes(uid, minutes)` and `setSessionTimeoutMinutes(minutes, storage)`.
 * @param {string | number | null | undefined} uidOrMinutes
 * @param {number | { setItem: (k: string, v: string) => void }} [minutesOrStorage]
 * @param {{ setItem: (k: string, v: string) => void }} [customStorage]
 */
export function setSessionTimeoutMinutes(uidOrMinutes, minutesOrStorage, customStorage) {
  const isFirstArgMinutes = typeof uidOrMinutes === 'number';
  const uid = isFirstArgMinutes ? 'anon' : (uidOrMinutes || 'anon');
  const rawMinutes = isFirstArgMinutes ? uidOrMinutes : Number(minutesOrStorage);
  const valid = [0, 5, 15, 30, 60].includes(Number(rawMinutes)) ? Number(rawMinutes) : DEFAULT_TIMEOUT_MINUTES;

  const store =
    isFirstArgMinutes && minutesOrStorage && typeof minutesOrStorage === 'object'
      ? minutesOrStorage
      : customStorage || (typeof localStorage !== 'undefined' ? localStorage : null);

  try {
    if (store && typeof store.setItem === 'function') {
      store.setItem(`${KEY_PREFIX}${uid}`, String(valid));
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('vm:session-timeout-changed', { detail: { minutes: valid } }));
    }
  } catch {}
  return valid;
}

/**
 * Evaluate elapsed idle time against the configured timeout and warning threshold.
 * @param {number} idleMs
 * @param {number} timeoutMinutes
 * @returns {'active' | 'warning' | 'expired'}
 */
export function evaluateIdleState(idleMs, timeoutMinutes) {
  if (!timeoutMinutes || timeoutMinutes <= 0) return 'active';
  const limitMs = timeoutMinutes * 60_000;
  if (idleMs >= limitMs) return 'expired';
  const warnAtMs = Math.max(0, limitMs - 60_000);
  if (idleMs >= warnAtMs) return 'warning';
  return 'active';
}

/**
 * Record that the app was just used. Shared by all tabs, so an idle tab does
 * not sign out someone who is working in another one.
 * @param {number} [now]
 * @param {{ setItem: (k: string, v: string) => void }} [store]
 */
export function markActivity(now = Date.now(), store = globalThis.localStorage) {
  try { store.setItem(ACTIVITY_KEY, String(now)); } catch { /* private mode */ }
}

/**
 * When the app was last used in any tab; 0 when nothing is recorded.
 * @param {{ getItem: (k: string) => string | null }} [store]
 */
export function lastActivity(store = globalThis.localStorage) {
  try { return Number(store.getItem(ACTIVITY_KEY)) || 0; } catch { return 0; }
}

/**
 * Milliseconds left before the idle sign-out, going by the last use in any
 * tab. 0 means the time is up.
 * @param {number} timeoutMinutes
 * @param {number} [now]
 * @param {{ getItem: (k: string) => string | null }} [store]
 */
export function idleTimeLeft(timeoutMinutes, now = Date.now(), store = globalThis.localStorage) {
  const last = lastActivity(store);
  if (!(last > 0) || last > now) return 0;
  return Math.max(0, timeoutMinutes * 60_000 - (now - last));
}
