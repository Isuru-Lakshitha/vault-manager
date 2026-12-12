import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldLock, lockGraceMs, readUnlock, markUnlocked, clearUnlock, NEVER_RELOAD_GRACE_MS } from '../src/utils/appLock.js';

const NOW = 1_800_000_000_000;
const base = { pinSet: true, pinOwner: 'u1', uid: 'u1', unlockedUid: 'u1', now: NOW, graceMs: 5 * 60_000 };

test('a reload soon after activity stays unlocked', () => {
  assert.equal(shouldLock({ ...base, lastActiveAt: NOW - 2_000 }), false);
  assert.equal(shouldLock({ ...base, lastActiveAt: NOW - 4 * 60_000 }), false);
});

test('locks once the grace period has passed', () => {
  assert.equal(shouldLock({ ...base, lastActiveAt: NOW - 5 * 60_000 - 1 }), true);
});

test('locks with no stamp, another account, a bad or future stamp', () => {
  assert.equal(shouldLock({ ...base, unlockedUid: undefined, lastActiveAt: undefined }), true);
  assert.equal(shouldLock({ ...base, unlockedUid: 'u2', lastActiveAt: NOW }), true);
  assert.equal(shouldLock({ ...base, lastActiveAt: 'x' }), true);
  assert.equal(shouldLock({ ...base, lastActiveAt: NOW + 10 * 60_000 }), true);
});

test('Immediate always locks on load, even with a fresh or future stamp', () => {
  assert.equal(shouldLock({ ...base, graceMs: lockGraceMs('0'), lastActiveAt: NOW - 1 }), true);
  assert.equal(shouldLock({ ...base, graceMs: 0, lastActiveAt: NOW }), true);
  assert.equal(shouldLock({ ...base, graceMs: 0, lastActiveAt: NOW + 30_000 }), true);
});

test('a stamp even slightly in the future locks (clock moved back)', () => {
  assert.equal(shouldLock({ ...base, lastActiveAt: NOW + 1 }), true);
});

test('no PIN, signed out, or another account\'s PIN: no lock', () => {
  assert.equal(shouldLock({ ...base, pinSet: false }), false);
  assert.equal(shouldLock({ ...base, uid: null }), false);
  assert.equal(shouldLock({ ...base, pinOwner: 'u2', unlockedUid: undefined }), false);
  assert.equal(shouldLock({ ...base, pinOwner: null, unlockedUid: undefined }), true); // old PIN with no owner still locks
});

test('lockGraceMs maps the Auto-Lock setting', () => {
  assert.equal(lockGraceMs(null), 5 * 60_000);
  assert.equal(lockGraceMs('1'), 60_000);
  assert.equal(lockGraceMs('60'), 3_600_000);
  assert.equal(lockGraceMs('0'), 0);
  assert.equal(lockGraceMs('-1'), NEVER_RELOAD_GRACE_MS);
  assert.equal(lockGraceMs('junk'), 0);
});

test('markUnlocked / readUnlock / clearUnlock store only uid and time', () => {
  const m = new Map();
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  assert.deepEqual(readUnlock(ls), {});
  markUnlocked('u1', NOW, ls);
  assert.deepEqual(readUnlock(ls), { uid: 'u1', at: NOW });
  assert.deepEqual(Object.keys(JSON.parse(m.get('vm_unlock'))).sort(), ['at', 'uid']);
  markUnlocked('', NOW, ls); // no account: no change
  assert.deepEqual(readUnlock(ls), { uid: 'u1', at: NOW });
  clearUnlock(ls);
  assert.deepEqual(readUnlock(ls), {});
  // With no store given, clearUnlock empties both local and session storage.
  const mk = () => { const mm = new Map(); return { mm, getItem: (k) => (mm.has(k) ? mm.get(k) : null), setItem: (k, v) => mm.set(k, String(v)), removeItem: (k) => mm.delete(k) }; };
  const L = mk(), Sx = mk(); const saved = [globalThis.localStorage, globalThis.sessionStorage];
  globalThis.localStorage = L; globalThis.sessionStorage = Sx;
  try {
    markUnlocked('u1', NOW, L); markUnlocked('u1', NOW, Sx);
    clearUnlock();
    assert.equal(L.mm.has('vm_unlock'), false); assert.equal(Sx.mm.has('vm_unlock'), false);
  } finally { [globalThis.localStorage, globalThis.sessionStorage] = saved; }
  m.set('vm_unlock', '{bad json');
  assert.deepEqual(readUnlock(ls), {});
});
