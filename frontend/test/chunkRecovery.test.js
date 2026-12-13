import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
let reloads = 0;
let registration = null;
globalThis.sessionStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.window = { location: { reload: () => { reloads++; } } };
const nav = { onLine: true, serviceWorker: { getRegistration: async () => registration } };
Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });

// A fresh copy of the module per case, like a fresh page load.
let copies = 0;
const load = () => import(`../src/utils/chunkRecovery.js?case=${copies++}`);
const settle = () => new Promise(done => setTimeout(done, 20));

test('reloads only after the new service worker has activated', async () => {
  store.clear(); reloads = 0;
  let onChange;
  const worker = { state: 'installing', addEventListener: (_type, fn) => { onChange = fn; } };
  registration = { update: async () => {}, installing: worker };
  assert.equal((await load()).refreshAfterChunkError(), true);
  await settle();
  assert.equal(reloads, 0);
  worker.state = 'activated'; onChange();
  await settle();
  assert.equal(reloads, 1);
});

test('stops after two automatic reloads, but the Reload button still works', async () => {
  store.clear(); reloads = 0; registration = null;
  for (let page = 0; page < 2; page++) assert.equal((await load()).refreshAfterChunkError(), true);
  const third = await load();
  assert.equal(third.refreshAfterChunkError(), false);
  assert.equal(third.refreshAfterChunkError({ manual: true }), true);
  await settle();
  assert.equal(reloads, 3);
});

test('does nothing automatically while offline', async () => {
  store.clear(); reloads = 0; nav.onLine = false;
  assert.equal((await load()).refreshAfterChunkError(), false);
  await settle();
  assert.equal(reloads, 0);
  nav.onLine = true;
});
