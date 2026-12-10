import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
globalThis.window = {};
const up = await import('../src/utils/appUpdate.js');
const { RELEASE } = await import('../src/releaseNotes.js');

test('an update is due only when the Play build is newer and not snoozed', () => {
  const now = 1_000_000;
  assert.equal(up.isUpdateDue({ versionCode: 26113001 }, 26112801, null, now), true);
  assert.equal(up.isUpdateDue({ versionCode: 26112801 }, 26112801, null, now), false, 'same build');
  assert.equal(up.isUpdateDue({ versionCode: 26112701 }, 26112801, null, now), false, 'older');
  assert.equal(up.isUpdateDue({ versionCode: 'x' }, 26112801, null, now), false, 'bad file');
  assert.equal(up.isUpdateDue({ versionCode: 26113001 }, 26112801, { code: 26113001, until: now + 1 }, now), false, 'snoozed');
  assert.equal(up.isUpdateDue({ versionCode: 26113001 }, 26112801, { code: 26113001, until: now - 1 }, now), true, 'snooze over');
  assert.equal(up.isUpdateDue({ versionCode: 26113101 }, 26112801, { code: 26113001, until: now + 1 }, now), true, 'newer than the snoozed one');
});

test('the web never checks the Play Store', async () => {
  assert.equal(await up.checkForUpdate(), null);
});

test("what's new shows once to people who used an older version, never on a fresh install", () => {
  store.clear();
  assert.equal(up.whatsNewToShow(), null, 'fresh install');
  assert.equal(store.get('vm_whatsnew_seen'), RELEASE.version);
  store.clear();
  store.set('vm_last_uid', 'alice');
  store.set('vm_whatsnew_seen', '1.0.0');
  assert.equal(up.whatsNewToShow()?.version, RELEASE.version);
  up.markWhatsNewSeen();
  assert.equal(up.whatsNewToShow(), null);
});

test("a brand-new user who signs in is not told 'thanks for updating'", () => {
  store.clear();
  up.recordFreshInstall();            // app start, before sign-in
  store.set('vm_last_uid', 'newbie'); // sign-in
  store.set('vm_signed_in', '1');
  assert.equal(up.whatsNewToShow(), null);
});

test('recordFreshInstall leaves people who used an older version alone', () => {
  store.clear();
  store.set('vm_last_uid', 'alice');
  up.recordFreshInstall();
  assert.equal(up.whatsNewToShow()?.version, RELEASE.version);
});
