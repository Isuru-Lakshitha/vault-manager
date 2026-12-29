// Runs utils/nativeReminders.js against the real Capacitor plugin wrapper,
// with only the Android side faked. The wrapper answers to every name, even
// `then`, so resolving a promise with it hangs forever; a hand-made fake
// plugin would hide that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// '1' was saved by test builds whose permission question never appeared.
const store = new Map([['vm_native_notif_asked', '1']]);
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis;
const events = [];
globalThis.dispatchEvent = (e) => { events.push(e.type); return true; };

const calls = [];
let pending = [];
let permission = 'prompt';
const phone = {
  checkPermissions: () => ({ display: permission }),
  requestPermissions: () => { permission = 'granted'; return { display: permission }; },
  getPending: () => ({ notifications: pending }),
  createChannel: () => {},
  schedule: ({ notifications }) => { pending = [...pending, ...notifications]; return { notifications }; },
  cancel: ({ notifications }) => { pending = pending.filter((p) => !notifications.some((n) => n.id === p.id)); },
  removeAllDeliveredNotifications: () => {},
};
globalThis.androidBridge = {};
globalThis.Capacitor = {
  isNativePlatform: () => true, // Android's bridge sets this before the app runs
  PluginHeaders: [{
    name: 'LocalNotifications',
    methods: [
      ...Object.keys(phone).map((name) => ({ name, rtype: 'promise' })),
      { name: 'addListener', rtype: 'callback' },
    ],
  }],
  nativePromise: async (_, method, options) => { calls.push(method); return phone[method](options); },
  nativeCallback: (_, method, options) => { calls.push(`${method}:${options.eventName}`); return Promise.resolve('1'); },
};
const reminders = await import('../src/utils/nativeReminders.js');

// A stuck call must fail the test, not hang it.
const done = (promise) => {
  let timer;
  const stuck = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('stuck')), 1000); });
  return Promise.race([promise, stuck]).finally(() => clearTimeout(timer));
};
const NOW = new Date(2026, 11, 2, 8, 0, 0);
const bills = [{ id: 'b1', name: 'Rent', due_date: '2026-12-05' }];

test('the first bill asks for permission and turns reminders on', async () => {
  await done(reminders.askForRemindersOnce());
  assert.equal(permission, 'granted');
  assert.equal(reminders.remindersEnabled(), true);
  assert.deepEqual(events, [reminders.REMINDERS_CHANGED]); // tells the app to schedule now
});

test('a bill is scheduled on the phone, once', async () => {
  await done(reminders.syncNativeReminders({ bills, now: NOW }));
  assert.deepEqual(pending.map((p) => p.title), ['Rent is due tomorrow', 'Rent is due today']);
  await done(reminders.syncNativeReminders({ bills, now: NOW }));
  assert.equal(pending.length, 2);
});

test('opening the app just after 9:00 keeps a reminder Android has not shown yet', async () => {
  const today = pending.find((p) => p.title === 'Rent is due today');
  const late = new Date(2026, 11, 5, 9, 5, 0); // due day, 5 minutes after the alarm
  await done(reminders.syncNativeReminders({ bills, now: late }));
  assert.deepEqual(pending.map((p) => p.id), [today.id]);
  // Paid in the meantime: no reminder after all.
  await done(reminders.syncNativeReminders({ bills: [{ ...bills[0], paid: true }], now: late }));
  assert.deepEqual(pending, []);
});

test('an alert can be shown straight away', async () => {
  assert.equal(await done(reminders.showNativeNotification('Food budget at 80%')), true);
  assert.equal(pending.at(-1).title, 'Food budget at 80%');
});

test('signing out removes every reminder', async () => {
  await done(reminders.clearNativeReminders());
  assert.deepEqual(pending, []);
  assert.ok(calls.includes('removeAllDeliveredNotifications'));
});

test('taps on a notification are listened for', async () => {
  reminders.listenForNotificationTaps();
  await new Promise((r) => { setTimeout(r, 20); });
  assert.ok(calls.includes('addListener:localNotificationActionPerformed'));
});

test('reminders use the vault icon, and the release build keeps it', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const icon = JSON.parse(read('capacitor.config.json')).plugins.LocalNotifications.smallIcon;
  const res = 'android/app/src/main/res';
  assert.match(read(`${res}/drawable/${icon}.xml`), /<vector/);
  assert.ok(read(`${res}/raw/keep.xml`).includes(`@drawable/${icon}"`));
});
