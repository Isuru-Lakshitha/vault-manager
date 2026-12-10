import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeBackAction, setExitAsker, askToExit } from '../src/utils/nativeBack.js';

test('an open modal or sheet closes before anything else', () => {
  assert.equal(nativeBackAction({ hasLayer: true, canGoBack: true, idx: 3 }), 'close-layer');
  assert.equal(nativeBackAction({ hasLayer: true, canGoBack: false, idx: 0 }), 'close-layer');
});

test('Back goes back a page when there is history', () => {
  assert.equal(nativeBackAction({ hasLayer: false, canGoBack: true, idx: 0 }), 'back');
  // The WebView says canGoBack=false, but React Router knows we moved.
  assert.equal(nativeBackAction({ hasLayer: false, canGoBack: false, idx: 2 }), 'back');
});

test('Back on the first page asks before leaving the app', () => {
  assert.equal(nativeBackAction({ hasLayer: false, canGoBack: false, idx: 0 }), 'confirm-exit');
  assert.equal(nativeBackAction({ hasLayer: false, canGoBack: false, idx: undefined }), 'confirm-exit');
});

test('with no dialog mounted, askToExit reports false so the app can still close', () => {
  assert.equal(askToExit(), false);
});

test('a mounted dialog is asked, and stops being asked after it unmounts', () => {
  let asked = 0;
  const off = setExitAsker(() => { asked += 1; });
  assert.equal(askToExit(), true);
  assert.equal(asked, 1);
  off();
  assert.equal(askToExit(), false);
  assert.equal(asked, 1);
});
