import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesFromPdfItems, checkBillFile } from '../src/utils/billText.js';

const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });

test('items on the same y join into one line, left to right', () => {
  assert.deepEqual(linesFromPdfItems([item('4,250.00', 200, 700), item('Amount Payable', 10, 700)]), ['Amount Payable 4,250.00']);
});
test('y within 2 points counts as the same line', () => {
  assert.deepEqual(linesFromPdfItems([item('Total', 10, 700), item('99.00', 100, 698.5)]), ['Total 99.00']);
});
test('different y give separate lines, top first', () => {
  assert.deepEqual(linesFromPdfItems([item('Second', 10, 680), item('First', 10, 700)]), ['First', 'Second']);
});
test('blank items are ignored and empty input gives no lines', () => {
  assert.deepEqual(linesFromPdfItems([item('  ', 10, 700), item('', 20, 700)]), []);
  assert.deepEqual(linesFromPdfItems([]), []);
  assert.deepEqual(linesFromPdfItems(undefined), []);
});

test('checkBillFile accepts jpg, png and pdf within limits', () => {
  assert.equal(checkBillFile({ type: 'image/jpeg', name: 'a.jpg', size: 1000 }), '');
  assert.equal(checkBillFile({ type: 'application/pdf', name: 'a.pdf', size: 10 * 1024 * 1024 }), '');
  assert.equal(checkBillFile({ type: '', name: 'bill.PDF', size: 5 }), '');
});
test('checkBillFile rejects big files and other types', () => {
  assert.match(checkBillFile({ type: 'application/pdf', name: 'a.pdf', size: 10 * 1024 * 1024 + 1 }), /10 MB/);
  assert.match(checkBillFile({ type: 'image/png', name: 'a.png', size: 25 * 1024 * 1024 + 1 }), /25 MB/);
  assert.equal(checkBillFile({ type: 'text/plain', name: 'a.txt', size: 5 }), 'Choose a JPG, PNG or PDF');
  assert.equal(checkBillFile({ type: '', name: 'noext', size: 5 }), 'Choose a JPG, PNG or PDF');
  assert.equal(checkBillFile(null), 'Choose a JPG, PNG or PDF');
});
test('HEIC files pass the check (decoding decides later)', () => {
  assert.equal(checkBillFile({ type: 'image/heic', name: 'IMG.HEIC', size: 5 }), '');
});
