// @ts-check
// "Send feedback" from Settings (for Play closed-testing testers).
// Saved privately with the tester's account at users/{uid}/feedback/{id};
// the field list and limits match validFeedback() in firestore.rules.

export const FEEDBACK_MAX = 2000;

const cut = (value, max) => String(value ?? '').slice(0, max);

/**
 * @param {unknown} message
 * @param {{ appVersion?: string, platform?: string, ua?: string }} meta
 * @returns {{ message: string, app_version: string, platform: 'android' | 'web', ua: string }}
 */
export function buildFeedback(message, meta) {
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text) throw new Error('Please write what happened first.');
  if (text.length > FEEDBACK_MAX) throw new Error(`Please keep it under ${FEEDBACK_MAX} characters.`);
  return {
    message: text,
    app_version: cut(meta.appVersion || 'unknown', 40),
    platform: meta.platform === 'android' ? 'android' : 'web',
    ua: cut(meta.ua, 300),
  };
}

// Firestore only confirms a write once the server has it. Offline (or on a very
// slow link) the write waits in the local queue and is sent later by itself.
const CONFIRM_WAIT_MS = 8000;

/**
 * Saves the feedback under the signed-in user. Throws when signed out or refused.
 * @param {string} message
 * @returns {Promise<'sent' | 'queued'>}
 */
export async function sendFeedback(message) {
  const [{ auth, db }, { addDoc, collection, serverTimestamp }, { isNativeApp }] = await Promise.all([
    import('./firebase.js'), import('firebase/firestore'), import('./pwaInstall.js'),
  ]);
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to send feedback.');
  const payload = buildFeedback(message, {
    appVersion: import.meta.env?.VITE_BUILD_STAMP || 'dev',
    platform: isNativeApp() ? 'android' : 'web',
    ua: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  });
  const write = addDoc(collection(db, 'users', uid, 'feedback'), { ...payload, created_at: serverTimestamp() });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    write.catch(() => {});
    return 'queued';
  }
  let timer;
  const wait = new Promise((resolve) => { timer = setTimeout(() => resolve('queued'), CONFIRM_WAIT_MS); });
  try {
    return await Promise.race([write.then(() => 'sent'), wait]);
  } finally {
    clearTimeout(timer);
  }
}
