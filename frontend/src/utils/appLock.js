/*
 * App lock (PIN / fingerprint) across reloads.
 *
 * The lock used to live only in React memory, so every page reload, every
 * Android WebView restart and every cold start asked for the PIN again, even
 * seconds after unlocking. Now the time of the last activity while unlocked is
 * kept (a timestamp and the account id only, never the PIN or any secret):
 * per tab on the website, on the device in the Android app. On start-up the app stays unlocked only if that activity was
 * within the user's Auto-Lock time (Settings → Auto-Lock Timer).
 *
 * This is a privacy screen, not encryption: anyone who can edit localStorage
 * could also delete the PIN hash itself.
 */
const KEY = 'vm_unlock';

// Website: sessionStorage, so a reload keeps the unlock but closing the tab
// or browser locks. Android app: localStorage, because Android often kills
// the app in the background and sessionStorage would not survive that.
function defaultStore() {
  try { if (globalThis.Capacitor?.isNativePlatform?.()) return globalThis.localStorage; } catch { /* not native */ }
  return globalThis.sessionStorage;
}

/** "Never" auto-lock still locks a cold start after this long. */
export const NEVER_RELOAD_GRACE_MS = 5 * 60 * 1000;

/**
 * Grace period after the last activity, from the Auto-Lock setting
 * (minutes as a string; '0' = Immediate, '-1' = Never, default '5').
 */
export function lockGraceMs(setting) {
  const v = parseInt(setting ?? '5', 10);
  if (v === -1) return NEVER_RELOAD_GRACE_MS;
  if (!Number.isFinite(v) || v <= 0) return 0; // Immediate: always lock on load
  return v * 60 * 1000;
}

/** Whether the app should start locked. Pure, for tests. */
export function shouldLock({ pinSet, pinOwner, uid, unlockedUid, lastActiveAt, now, graceMs }) {
  if (!uid || !pinSet) return false;
  // A PIN set by another account on this phone must not lock this one out.
  if (pinOwner && pinOwner !== uid) return false;
  if (!(graceMs > 0)) return true; // Immediate: always lock on load
  if (unlockedUid !== uid) return true; // no stamp, or another account's
  const t = Number(lastActiveAt);
  if (!Number.isFinite(t) || t <= 0) return true;
  if (t > now) return true; // stamp in the future: the clock was moved back
  return now - t > graceMs;
}

export function readUnlock(ls = defaultStore()) {
  try { return JSON.parse(ls.getItem(KEY)) || {}; } catch { return {}; }
}

export function markUnlocked(uid, now = Date.now(), ls = defaultStore()) {
  try { if (uid) ls.setItem(KEY, JSON.stringify({ uid, at: now })); } catch { /* private mode */ }
}

/** Clears the stamp (from both stores unless one is given). */
export function clearUnlock(ls) {
  const stores = ls ? [ls] : [globalThis.localStorage, globalThis.sessionStorage];
  for (const st of stores) { try { st?.removeItem(KEY); } catch { /* private mode */ } }
}
