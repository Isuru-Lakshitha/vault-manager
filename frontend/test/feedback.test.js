import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeedback, FEEDBACK_MAX } from '../src/utils/feedbackService.js';

const meta = { appVersion: '20261202_1530', platform: 'android', ua: 'Mozilla/5.0' };

test('feedback is trimmed and carries version, platform and browser info', () => {
  assert.deepEqual(buildFeedback('  Save button froze  ', meta), {
    message: 'Save button froze', app_version: '20261202_1530', platform: 'android', ua: 'Mozilla/5.0',
  });
});
test('empty or whitespace-only feedback is refused', () => {
  assert.throws(() => buildFeedback('   \n ', meta), /write what happened/i);
  assert.throws(() => buildFeedback(undefined, meta), /write what happened/i);
});
test('feedback longer than the limit is refused, the limit itself is fine', () => {
  assert.equal(FEEDBACK_MAX, 2000);
  assert.equal(buildFeedback('a'.repeat(2000), meta).message.length, 2000);
  assert.throws(() => buildFeedback('a'.repeat(2001), meta), /2000/);
});
test('long browser info and version are cut to the stored limits; unknown platform becomes web', () => {
  const out = buildFeedback('hi', { appVersion: 'v'.repeat(60), platform: 'ios', ua: 'u'.repeat(500) });
  assert.equal(out.ua.length, 300);
  assert.equal(out.app_version.length, 40);
  assert.equal(out.platform, 'web');
});
