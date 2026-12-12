// Signing out straight after start-up (an expired idle session) happens before
// the data layer has loaded. The offline copy must still be cleared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const calls = [];
globalThis.__signOutCalls = calls;
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
globalThis.window = { location: { reload: () => calls.push('reload') } };

const stub = source => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true });
const stubs = {
  './api.js': 'export {};',
  'react-hot-toast': 'export const toast = () => {};',
  './firebase.js': 'export const db = {};',
  './firebaseApp.js': 'export const auth = { currentUser: { uid: "u1" }, signOut: async () => { globalThis.__signOutCalls.push("signOut"); } };',
  'firebase/firestore': `const log = name => async () => { globalThis.__signOutCalls.push(name); };
    export const waitForPendingWrites = log("sync"), terminate = log("terminate"), clearIndexedDbPersistence = log("wipe");`,
};
registerHooks({ resolve: (specifier, context, next) => (specifier in stubs ? stub(stubs[specifier]) : next(specifier, context)) });

const { signOutAndClear } = await import('../src/utils/signOut.js');
const { apiIfLoaded } = await import('../src/utils/lazyData.js');

test('signing out before the data layer has loaded still clears the offline copy', async () => {
  assert.equal(apiIfLoaded(), null);
  assert.equal(await signOutAndClear(), true);
  assert.deepEqual(calls, ['sync', 'terminate', 'wipe', 'signOut', 'reload']);
});
