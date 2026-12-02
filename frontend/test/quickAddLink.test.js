import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAddLink } from '../src/utils/quickAddLink.js';

const closed = { open: false, type: 'Expense' };

test('PWA shortcut opens Quick Add on Expense by default', () => {
  assert.deepEqual(parseQuickAddLink('https://x.app/dashboard?action=quick-add'), { open: true, type: 'Expense' });
});
test('type=income opens on Income, any case', () => {
  assert.deepEqual(parseQuickAddLink('/dashboard?action=quick-add&type=income'), { open: true, type: 'Income' });
  assert.deepEqual(parseQuickAddLink('/dashboard?type=INCOME&add=1'), { open: true, type: 'Income' });
});
test('older paste-sms shortcut still opens Quick Add', () => {
  assert.deepEqual(parseQuickAddLink('/dashboard?action=paste-sms'), { open: true, type: 'Expense' });
});
test('Android deep link opens Quick Add', () => {
  assert.deepEqual(parseQuickAddLink('vaultmanager://quick-add?type=income'), { open: true, type: 'Income' });
  assert.deepEqual(parseQuickAddLink('vaultmanager://quick-add?type=expense'), { open: true, type: 'Expense' });
});
test('unknown type falls back to Expense', () => {
  assert.deepEqual(parseQuickAddLink('/dashboard?action=quick-add&type=transfer'), { open: true, type: 'Expense' });
});
test('other URLs and bad input do not open it', () => {
  assert.deepEqual(parseQuickAddLink('/dashboard'), closed);
  assert.deepEqual(parseQuickAddLink('vaultmanager://bills'), closed);
  assert.deepEqual(parseQuickAddLink('http://[bad'), closed);
  assert.deepEqual(parseQuickAddLink(undefined), closed);
});
