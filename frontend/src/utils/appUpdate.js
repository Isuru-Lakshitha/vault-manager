// "Update available" for the Android app and "What's new" after an update.
//  - The latest Play release is described in public/app-version.json on the
//    website (versionCode + notes). The app compares it with its own build.
//  - "What's new" uses the notes bundled with this build (src/releaseNotes.js).
import { RELEASE } from '../releaseNotes.js';

export const VERSION_URL = 'https://money-manager-isuru.web.app/app-version.json';
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=app.vaultmanager.isuru';
const SNOOZE_KEY = 'vm_update_snooze';
const SEEN_KEY = 'vm_whatsnew_seen';
const SNOOZE_DAYS = 3;

const isNative = () => typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.() === true;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/**
 * Pure check, easy to test: is `latest` newer than the installed build and not snoozed?
 * @param {{versionCode:number}} latest
 * @param {number} installedCode
 * @param {{code:number, until:number}|null} snooze
 */
export function isUpdateDue(latest, installedCode, snooze, now = Date.now()) {
  const code = Number(latest?.versionCode);
  if (!Number.isFinite(code) || !Number.isFinite(installedCode) || code <= installedCode) return false;
  return !(snooze && Number(snooze.code) === code && now < Number(snooze.until));
}

/** Android app only: the newer Play release to offer, or null. Never throws. */
export async function checkForUpdate() {
  if (!isNative()) return null;
  try {
    const [{ App }, res] = await Promise.all([
      import('@capacitor/app'),
      fetch(VERSION_URL, { cache: 'no-store' }),
    ]);
    if (!res.ok) return null;
    const latest = (await res.json())?.android;
    const info = await App.getInfo();
    let snooze = null;
    try { snooze = JSON.parse(read(SNOOZE_KEY)); } catch { /* bad value */ }
    if (!isUpdateDue(latest, Number(info.build), snooze)) return null;
    return {
      versionCode: Number(latest.versionCode),
      versionName: String(latest.versionName || ''),
      notes: Array.isArray(latest.notes) ? latest.notes.map(String).slice(0, 8) : [],
    };
  } catch {
    return null; // offline or file missing: try again next time
  }
}

export function snoozeUpdate(versionCode) {
  write(SNOOZE_KEY, JSON.stringify({ code: versionCode, until: Date.now() + SNOOZE_DAYS * 86400000 }));
}

/** Opens the Play Store page (Capacitor hands external links to Android). */
export function openStore() {
  window.open(PLAY_URL, '_system');
}

/**
 * The bundled notes, once per version, for people who used an older version.
 * A fresh install just records the version (nothing to compare with).
 */
export function whatsNewToShow() {
  const seen = read(SEEN_KEY);
  if (seen === RELEASE.version) return null;
  const usedBefore = !!(read('vm_last_uid') || read('vm_signed_in'));
  if (!seen && !usedBefore) { write(SEEN_KEY, RELEASE.version); return null; }
  return RELEASE;
}

/**
 * Call at app start, before sign-in. A device that has never signed in is a
 * fresh install: record the version now, because signing in sets vm_last_uid
 * and would otherwise make a brand-new user look like an updating one.
 */
export function recordFreshInstall() {
  if (read(SEEN_KEY)) return;
  if (read('vm_last_uid') || read('vm_signed_in')) return;
  write(SEEN_KEY, RELEASE.version);
}

export function markWhatsNewSeen() {
  write(SEEN_KEY, RELEASE.version);
}
