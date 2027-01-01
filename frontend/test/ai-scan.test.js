import test from 'node:test';
import assert from 'node:assert/strict';
import { aiScanEnabled, requestAiScan, messageFor, prepareScanData } from '../src/utils/aiScan.js';

const prepare = async () => ({ mime: 'image/jpeg', base64: 'AAAA' });
const failWith = (code, message = 'x') => async () => { throw Object.assign(new Error(message), { code }); };

test('the AI button is off unless the build turns it on', () => {
  for (const env of [undefined, {}, { VITE_AI_SCAN_ENABLED: '' }, { VITE_AI_SCAN_ENABLED: 'false' }]) assert.equal(aiScanEnabled(env), false);
  assert.equal(aiScanEnabled({ VITE_AI_SCAN_ENABLED: 'true' }), true);
});

test('success returns the function result untouched', async () => {
  const ai = { merchant: 'CEB', total: '100.00' };
  const seen = [];
  const out = await requestAiScan({ previewDataUrl: 'data:image/jpeg;base64,AAAA' }, { prepare, call: async (d) => { seen.push(d); return ai; } });
  assert.equal(out, ai);
  assert.deepEqual(seen, [{ mime: 'image/jpeg', base64: 'AAAA' }]);
});

test('a function that is not deployed says AI is not set up yet', async () => {
  for (const code of ['functions/not-found', 'not-found']) {
    assert.deepEqual(await requestAiScan({}, { prepare, call: failWith(code) }), { error: "AI reading isn't set up yet" });
  }
});

test('daily limit shows the server message', async () => {
  const out = await requestAiScan({}, { prepare, call: failWith('functions/resource-exhausted', 'Daily AI scan limit reached (20)') });
  assert.deepEqual(out, { error: 'Daily AI scan limit reached (20)' });
});

test('signed-out users are asked to sign in', async () => {
  assert.deepEqual(await requestAiScan({}, { prepare, call: failWith('functions/unauthenticated') }), { error: 'Sign in to use AI reading' });
});

test('anything else (offline, model down, bad input, a failure preparing the file) is a general failure', async () => {
  for (const code of ['functions/unavailable', 'functions/internal', undefined]) {
    assert.deepEqual(await requestAiScan({}, { prepare, call: failWith(code) }), { error: 'AI reading failed. Try again later.' });
  }
  assert.deepEqual(await requestAiScan({}, { prepare: failWith(undefined), call: async () => ({}) }), { error: 'AI reading failed. Try again later.' });
  assert.equal(messageFor(null), 'AI reading failed. Try again later.');
});

test("the function's own invalid-argument message (too many pages, too large) is shown", () => {
  const err = Object.assign(new Error('AI reading takes PDFs of up to 3 pages'), { code: 'functions/invalid-argument' });
  assert.equal(messageFor(err), 'AI reading takes PDFs of up to 3 pages');
});

test('a PDF over 7 MB is refused on the phone before anything is sent', async () => {
  const big = new Blob([new Uint8Array(7 * 1024 * 1024 + 1)], { type: 'application/pdf' });
  let called = false;
  const out = await requestAiScan({ file: big }, { call: async () => { called = true; return {}; } });
  assert.deepEqual(out, { error: 'This PDF is too large for AI reading (max 7 MB)' });
  assert.equal(called, false);
});

test('a .pdf with no type is treated as a PDF (same rule as billText)', async () => {
  // Over the PDF cap: only the PDF branch throws too-large, so this proves it was taken.
  await assert.rejects(prepareScanData({ file: { name: 'bill.PDF', type: '', size: 8 * 1024 * 1024 } }), { code: 'too-large' });
  await assert.rejects(prepareScanData({ file: { name: 'bill.pdf', type: 'application/pdf', size: 8 * 1024 * 1024 } }), { code: 'too-large' });
});
