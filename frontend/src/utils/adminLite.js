// Small, Firestore-free admin helpers that the app shell needs at startup.
// adminService.js re-exports these and adds the Firestore-backed parts.

export const SUPER_ADMIN_EMAIL = 'isuru@moneymanager.app';

// Admin is an `admin: true` custom claim on the account (set once with
// backend/set-admin.js), read from the signed-in user's ID token.
const adminClaims = new Map();

/**
 * Read the admin claim for this user from their ID token and remember it, so
 * isSuperAdminUser() can answer synchronously while rendering.
 * @param {object} [user]
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<boolean>}
 */
export const loadAdminClaim = async (user, { forceRefresh = false } = {}) => {
  if (!user) return false;
  // No token to read: settle as not admin so nothing waits on this.
  if (!user.getIdTokenResult) { if (!adminClaims.has(user.uid)) adminClaims.set(user.uid, false); return isSuperAdminUser(user); }
  try {
    // forceRefresh fetches a new token, so a claim set after sign-in shows up.
    const { claims } = await user.getIdTokenResult(forceRefresh);
    const isAdmin = claims?.admin === true;
    adminClaims.set(user.uid, isAdmin);
    // Remembered so the next start knows at once (no verify-email flash).
    // UI only: firestore.rules check the real claim.
    try { localStorage.setItem(HINT_KEY + user.uid, isAdmin ? '1' : '0'); } catch { /* private mode */ }
    return isAdmin;
  } catch {
    // Couldn't read the token (e.g. offline): keep the last known answer, or
    // treat as not admin for now so the app never waits on this forever.
    if (!adminClaims.has(user.uid) && hint(user.uid) === null) adminClaims.set(user.uid, false);
    return isSuperAdminUser(user);
  }
};

const HINT_KEY = 'vm_admin_hint_';
const hint = (uid) => { try { return localStorage.getItem(HINT_KEY + uid); } catch { return null; } };

/** UI-only check (real enforcement is in firestore.rules). Before the token is
 *  read this start, the last known answer for this account is used. */
export const isSuperAdminUser = (user) => {
  if (!user) return false;
  if (adminClaims.has(user.uid)) return adminClaims.get(user.uid) === true;
  return hint(user.uid) === '1';
};

/** Whether we know (from this start or a previous one) if this user is admin. */
export const adminClaimKnown = (user) => !!user && (adminClaims.has(user.uid) || hint(user.uid) !== null);

// system_config/global is mirrored to localStorage so the UI can read it
// synchronously before Firestore has loaded.
export const CONFIG_CACHE_KEY = 'vm_system_config';

export const readConfigCache = () => {
  try {
    const raw = localStorage.getItem(CONFIG_CACHE_KEY);
    if (raw) return JSON.parse(raw) || {};
  } catch {}
  return {};
};

export const getMaintenanceMode = () => readConfigCache().maintenance || { active: false, reason: '' };
