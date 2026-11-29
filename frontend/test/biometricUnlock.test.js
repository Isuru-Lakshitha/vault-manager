import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
globalThis.window = {};
const bio = await import('../src/utils/biometricUnlock.js');

test('browser: on only for the user who turned it on and owns the PIN', () => {
  store.clear();
  assert.equal(bio.biometricEnabled('alice'), false);
  store.set('vm_webauthn_cred_id', JSON.stringify({ id: 'AA==' }));
  store.set('vm_bio_owner', 'alice');
  store.set('vm_pin_owner', 'alice');
  assert.equal(bio.biometricEnabled('alice'), true);
  assert.equal(bio.biometricEnabled('bob'), false, 'another account on the same device');
  assert.equal(bio.biometricEnabled(undefined), false);
  store.set('vm_pin_owner', 'bob');
  assert.equal(bio.biometricEnabled('alice'), false, 'PIN now belongs to someone else');
  bio.disableBiometric();
  assert.equal(store.has('vm_bio_owner'), false);
});

test('Android app: needs its own Keystore hash, not the WebAuthn id', () => {
  store.clear();
  window.Capacitor = { isNativePlatform: () => true };
  store.set('vm_webauthn_cred_id', JSON.stringify({ id: 'AA==' }));
  store.set('vm_bio_owner', 'alice');
  assert.equal(bio.biometricEnabled('alice'), false);
  store.set('vm_bio_native', 'abc123');
  assert.equal(bio.biometricEnabled('alice'), true);
  bio.disableBiometric();
  assert.equal(bio.biometricEnabled('alice'), false);
  assert.equal(store.has('vm_webauthn_cred_id'), false);
  delete window.Capacitor;
});

test('verify never unlocks when biometrics are off', async () => {
  store.clear();
  assert.equal(await bio.verifyBiometric('alice'), false);
});
