// Fingerprint / face unlock for the PIN lock. The PIN always stays as the
// backup; biometrics only make unlocking faster for the account that owns the
// PIN on this device.
//  - Android app: a random secret is kept in the Android Keystore behind
//    biometrics (@capgo/capacitor-native-biometric, BIOMETRY_CURRENT_SET).
//    On most phones adding a new fingerprint/face invalidates the key, so
//    someone who only knows the phone's screen-lock code can't enroll a finger
//    and get in: biometrics switch off and the PIN is needed. (Some vendor
//    keystores refuse that option; the plugin then falls back to a key that
//    survives new enrollments.)
//  - Browser: a WebAuthn platform credential (Windows Hello, Touch ID...).
// Only a hash of the secret and the owner's uid are stored in localStorage.

const OWNER_KEY = 'vm_bio_owner';       // uid that turned biometrics on
const NATIVE_HASH = 'vm_bio_native';    // sha-256 of the Keystore secret (Android)
const WEBAUTHN_KEY = 'vm_webauthn_cred_id';
const SERVER = 'app.vaultmanager.isuru.lock';

const isNative = () => typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;
// Returns the module, not the plugin: a Capacitor plugin proxy must never be
// returned from a promise, or awaiting it calls a native "then()" that doesn't exist.
const loadPlugin = () => import('@capgo/capacitor-native-biometric');
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

/** Whether this device can do biometric unlock at all. */
export async function biometricAvailable() {
  try {
    if (isNative()) {
      const res = await (await loadPlugin()).NativeBiometric.isAvailable();
      return !!res?.isAvailable;
    }
    return !!(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.());
  } catch {
    return false;
  }
}

/**
 * Whether biometric unlock is on for this user on this device: they turned it
 * on themselves and they own the PIN it unlocks.
 * @param {string|undefined} uid the signed-in user
 */
export function biometricEnabled(uid) {
  if (!uid) return false;
  // Web users who turned it on before owners were recorded: adopt it once for
  // the PIN owner instead of silently switching it off.
  if (!isNative() && read(WEBAUTHN_KEY) && !read(OWNER_KEY)) {
    const owner = read('vm_pin_owner');
    if (!owner || owner === uid) { try { localStorage.setItem(OWNER_KEY, uid); } catch { /* private mode */ } }
  }
  if (read(OWNER_KEY) !== uid) return false;
  const pinOwner = read('vm_pin_owner');
  if (pinOwner && pinOwner !== uid) return false;
  return isNative() ? !!read(NATIVE_HASH) : !!read(WEBAUTHN_KEY);
}

/** Ask for the fingerprint/face once, then remember the choice. Throws if cancelled or failed. */
export async function enableBiometric(uid) {
  if (!uid) throw new Error('Sign in first');
  if (isNative()) {
    const { NativeBiometric, AccessControl } = await loadPlugin();
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    await NativeBiometric.setCredentials({ username: 'vault-lock', password: secret, server: SERVER, accessControl: AccessControl.BIOMETRY_CURRENT_SET });
    const back = await NativeBiometric.getSecureCredentials({
      server: SERVER,
      title: 'Turn on fingerprint / face unlock',
      subtitle: 'Vault Manager',
      negativeButtonText: 'Cancel',
    });
    if (back?.password !== secret) throw new Error('Biometric check failed');
    localStorage.setItem(NATIVE_HASH, await sha256(secret));
    localStorage.setItem(OWNER_KEY, uid);
    return;
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'VaultManager', id: window.location.hostname },
      user: { id: new Uint8Array(16), name: 'user@vaultmanager.local', displayName: 'VaultManager User' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
    },
  });
  if (!cred) throw new Error('Biometric setup was cancelled');
  const credId = btoa(String.fromCharCode.apply(null, new Uint8Array(cred.rawId)));
  localStorage.setItem(WEBAUTHN_KEY, JSON.stringify({ id: credId }));
  localStorage.setItem(OWNER_KEY, uid);
}

export function disableBiometric() {
  try {
    localStorage.removeItem(NATIVE_HASH);
    localStorage.removeItem(WEBAUTHN_KEY);
    localStorage.removeItem(OWNER_KEY);
  } catch { /* private mode */ }
  if (isNative()) loadPlugin().then(m => m.NativeBiometric.deleteCredentials({ server: SERVER })).catch(() => {});
}

/** Show the prompt. Resolves true only when the person passed the check. */
export async function verifyBiometric(uid) {
  if (!biometricEnabled(uid)) return false;
  try {
    if (isNative()) {
      const { NativeBiometric } = await loadPlugin();
      const cred = await NativeBiometric.getSecureCredentials({
        server: SERVER,
        title: 'Unlock Vault Manager',
        subtitle: 'Use your fingerprint or face',
        negativeButtonText: 'Use PIN',
      });
      return !!cred?.password && (await sha256(cred.password)) === read(NATIVE_HASH);
    }
    const credIdObj = JSON.parse(read(WEBAUTHN_KEY));
    const credId = Uint8Array.from(atob(credIdObj.id), c => c.charCodeAt(0));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: credId }],
        userVerification: 'required',
      },
    });
    return !!assertion;
  } catch (err) {
    // Fingerprints/faces changed (key invalidated) or the secret is gone:
    // switch biometrics off so the PIN is required and they can set it up again.
    if (/enrollment changed|No protected credentials|invalidat|crypto object unavailable/i.test(String(err?.message || err)) || String(err?.code) === '21') {
      disableBiometric();
    }
    return false; // cancelled or failed: the PIN pad stays
  }
}
