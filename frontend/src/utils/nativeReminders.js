// Android app only: bill, recurring-payment and budget notifications through
// @capacitor/local-notifications. Scheduled reminders fire even when the app
// is closed (the plugin re-arms them after a reboot). The web/PWA keeps using
// utils/notificationService.js's Web Notifications code and never loads the
// plugin (it is imported dynamically below).

import { planReminders, diffReminders, reminderId } from './reminderPlan.js';
import { isNativeApp } from './pwaInstall.js';

export { isNativeApp };

const PERM_KEY = 'vm_native_notif_perm';     // last known: 'granted' | 'denied' | 'default'
// Asked once after the first bill/rule. "_v2": older test builds saved the
// first key without the question ever appearing.
const ASKED_KEY = 'vm_native_notif_asked_v2';
const ENABLED_KEY = 'vm_notifications';       // the Settings toggle
const PENDING_ROUTE_KEY = 'vm_pending_route'; // page to open after a notification tap
const CHANNEL_ID = 'reminders';
// Android may show a reminder up to an hour late (inexact alarms); allow two.
const LATE_MS = 2 * 60 * 60 * 1000;
export const REMINDERS_CHANGED = 'vm:reminders-changed';
export const OPEN_ROUTE = 'vm:open-route';
// Only these pages can be opened from a notification.
const ROUTES = new Set(['/bills', '/recurring', '/budgets', '/dashboard']);

const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// Resolves to { LN }, never to the plugin itself: Capacitor's plugin object
// answers to every name, even `then`, so a promise resolved with it takes it
// for another promise and waits forever.
let pluginPromise = null;
const plugin = () => {
  if (!pluginPromise) {
    pluginPromise = import('@capacitor/local-notifications')
      .then((m) => ({ LN: m.LocalNotifications }))
      .catch((err) => { pluginPromise = null; throw err; });
  }
  return pluginPromise;
};

// 'prompt' / 'prompt-with-rationale' mean "not decided yet", like the web's 'default'.
const mapPerm = (display) => (display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default');

/** Last known permission, synchronously (refreshed by refreshNativePermission). */
export const cachedNativePermission = () => ls.get(PERM_KEY) || 'default';

export async function refreshNativePermission() {
  const { LN } = await plugin();
  const perm = mapPerm((await LN.checkPermissions()).display);
  ls.set(PERM_KEY, perm);
  return perm;
}

export async function requestNativePermission() {
  const { LN } = await plugin();
  let perm = mapPerm((await LN.checkPermissions()).display);
  // Android stops showing the dialog after two refusals; it then answers
  // 'denied' straight away and the user must allow it in phone settings.
  if (perm !== 'granted') perm = mapPerm((await LN.requestPermissions()).display);
  ls.set(PERM_KEY, perm);
  return perm;
}

const remindersOn = () => ls.get(ENABLED_KEY) === 'true' && cachedNativePermission() === 'granted';
/** Settings toggle on and permission granted (as last checked). */
export const remindersEnabled = remindersOn;

let channelReady = null;
const ensureChannel = (LN) => {
  if (!channelReady) {
    channelReady = LN.createChannel({
      id: CHANNEL_ID,
      name: 'Bills and budgets',
      description: 'Bill, recurring payment and budget reminders',
      importance: 4,
      visibility: 0, // private: lock screen hides the text when the phone is set to hide sensitive content
    }).catch(() => { channelReady = null; });
  }
  return channelReady;
};

const toNative = (r) => ({
  id: r.id,
  title: r.title,
  body: r.body,
  channelId: CHANNEL_ID,
  // Inexact is fine for "due tomorrow"; exact alarms would open a settings
  // screen (the manifest removes SCHEDULE_EXACT_ALARM on purpose).
  isExactNotification: false,
  schedule: { at: r.at, allowWhileIdle: true },
  extra: { route: r.route, at: r.at.getTime() },
});

// One sync at a time; a request made while one runs re-runs once after it.
let running = null;
let again = null;
// Bumped by clearNativeReminders: a sync that started before a sign-out must
// not schedule the old user's reminders after they were cleared.
let generation = 0;

/**
 * Bring the phone's scheduled reminders in line with the given bills and
 * recurring rules. With reminders off (or no permission) it clears them.
 */
export function syncNativeReminders({ bills, rules, now, isCurrent } = {}) {
  if (!isNativeApp()) return Promise.resolve();
  if (running) {
    again = { bills, rules, now, isCurrent };
    return running;
  }
  const gen = generation;
  running = (async () => {
    const { LN } = await plugin();
    const at = now || new Date();
    const plan = (from) => (remindersOn() ? planReminders({ bills, rules, now: from }) : []);
    const planned = plan(at);
    // Due a moment ago and maybe not shown yet: leave these alarms alone.
    const late = new Set(plan(new Date(at.getTime() - LATE_MS)).filter((r) => r.at <= at).map((r) => r.id));
    const { notifications: pending = [] } = await LN.getPending();
    // Signed out, or someone else signed in, since this data was fetched:
    // don't touch the phone's reminders with the old user's plan.
    if (gen !== generation || (isCurrent && !isCurrent())) return;
    const { cancel: unwanted, schedule } = diffReminders(pending, planned);
    const cancel = unwanted.filter((id) => !late.has(id));
    if (cancel.length) await LN.cancel({ notifications: cancel.map((id) => ({ id })) });
    if (schedule.length && gen === generation) {
      await ensureChannel(LN);
      await LN.schedule({ notifications: schedule.map(toNative) });
    }
  })().catch((err) => console.warn('[reminders] sync failed', err))
    .finally(() => {
      running = null;
      if (again) { const next = again; again = null; syncNativeReminders(next); }
    });
  return running;
}

/** Remove every scheduled reminder (sign-out). */
export async function clearNativeReminders() {
  if (!isNativeApp()) return;
  again = null;
  generation += 1;
  try {
    if (running) await running; // let a sync that already started finish first
    const { LN } = await plugin();
    const { notifications: pending = [] } = await LN.getPending();
    if (pending.length) await LN.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
    await LN.removeAllDeliveredNotifications(); // and any still in the tray
  } catch (err) { console.warn('[reminders] clear failed', err); }
}

/** Show a notification now (budget 80% / 100% alerts, the Settings test). */
export async function showNativeNotification(title, { body = '', tag = 'vm-alert', route = '/dashboard' } = {}) {
  if (!isNativeApp() || ls.get(ENABLED_KEY) !== 'true') return false;
  try {
    // Check live: if the user turned notifications off in phone settings,
    // schedule() would pop up the permission dialog by itself.
    if (await refreshNativePermission() !== 'granted') return false;
    const { LN } = await plugin();
    await ensureChannel(LN);
    await LN.schedule({ notifications: [{ id: reminderId(`now:${tag}`), title, body, channelId: CHANNEL_ID, isExactNotification: false, extra: { route } }] });
    return true;
  } catch (err) {
    console.warn('[reminders] show failed', err);
    return false;
  }
}

/**
 * After the user saves their first bill or recurring rule, ask once whether
 * the app may send reminders. Never on launch; never twice.
 */
export async function askForRemindersOnce() {
  if (!isNativeApp() || ls.get(ASKED_KEY)) return;
  if (ls.get(ENABLED_KEY) === 'false') return; // turned off in Settings
  ls.set(ASKED_KEY, '1');
  try {
    const perm = await requestNativePermission();
    if (perm === 'granted') {
      ls.set(ENABLED_KEY, 'true');
      window.dispatchEvent(new Event(REMINDERS_CHANGED));
    }
  } catch (err) { console.warn('[reminders] permission request failed', err); }
}

/** Page waiting to be opened after a notification tap (read once). */
export const takePendingRoute = () => {
  let route = null;
  try { route = sessionStorage.getItem(PENDING_ROUTE_KEY); sessionStorage.removeItem(PENDING_ROUTE_KEY); } catch { /* ignore */ }
  return route && ROUTES.has(route) ? route : null;
};

/**
 * Call once at start-up. The plugin keeps a tap that opened the app until a
 * listener is added, so cold starts are covered too. The route is stored so
 * it survives the PIN lock and is opened by components/NativeReminders.
 */
export function listenForNotificationTaps() {
  if (!isNativeApp()) return;
  plugin().then(({ LN }) => LN.addListener('localNotificationActionPerformed', (e) => {
    const route = e?.notification?.extra?.route;
    if (typeof route !== 'string' || !ROUTES.has(route)) return;
    try { sessionStorage.setItem(PENDING_ROUTE_KEY, route); } catch { /* ignore */ }
    window.dispatchEvent(new Event(OPEN_ROUTE));
  })).catch(() => {});
}
