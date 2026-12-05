import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, findTotal } from '../src/utils/billParser.js';

test('parseMoney reads Sri Lankan amount formats into cents', () => {
  assert.equal(parseMoney('Rs. 4,250.00'), 425000);
  assert.equal(parseMoney('1,234/='), 123400);
  assert.equal(parseMoney('LKR 99.5'), 9950);
});

test('parseMoney rejects more than 2 decimals and non-numbers', () => {
  assert.equal(parseMoney('12.345'), null);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney(''), null);
});

test('findTotal picks Grand Total as sure when the sums agree', () => {
  const r = findTotal(['Sub Total 1,000.00', 'VAT 180.00', 'Grand Total 1,180.00']);
  assert.equal(r.value, '1180.00');
  assert.equal(r.confidence, 'sure');
  assert.equal(r.evidence, 'Grand Total 1,180.00');
});

test('a plain Total is only check', () => {
  const r = findTotal(['Total 500.00']);
  assert.equal(r.value, '500.00');
  assert.equal(r.confidence, 'check');
});

test('two different top-priority totals leave the field blank', () => {
  const r = findTotal(['Amount Payable 4,250.00', 'Total Due 4,520.00']);
  assert.deepEqual(r, { value: '', confidence: 'check', evidence: '' });
});

test('excluded labels are never the total', () => {
  for (const line of [
    'Total Items 5',
    'Cash 2,000.00',
    'Change 820.00',
    'Balance B/F 300.00',
    'Arrears 270.00',
    'Discount 50.00',
    'Sub Total 1,000.00',
  ]) {
    assert.equal(findTotal([line]).value, '', line);
  }
});

test('Total Items does not hide the real total', () => {
  assert.equal(findTotal(['Total Items 5', 'Total 500.00']).value, '500.00');
});

test('amount on the next line is not used', () => {
  assert.equal(findTotal(['TOTAL', '1,180.00']).value, '');
});

test('low OCR line confidence makes the total check', () => {
  const r = findTotal([{ text: 'Grand Total 1,180.00', conf: 62 }]);
  assert.equal(r.value, '1180.00');
  assert.equal(r.confidence, 'check');
});

test('sum mismatch makes the total check', () => {
  const r = findTotal(['Sub Total 1,000.00', 'VAT 180.00', 'Grand Total 1,200.00']);
  assert.equal(r.value, '1200.00');
  assert.equal(r.confidence, 'check');
});

test('discount is subtracted in the sum check', () => {
  const r = findTotal(['Subtotal 1,000.00', 'Discount 100.00', 'Net Amount 900.00']);
  assert.equal(r.confidence, 'sure');
});

test('trailing numbers never become the total', () => {
  for (const line of [
    'Grand Total 1,180.00 (5 items)',
    'Grand Total 1,180.00 (incl. VAT 18%)',
    'Grand Total 1.180,00',
    'Grand Total 5',
    'Grand Total 0.00',
  ]) {
    assert.deepEqual(findTotal([line]), { value: '', confidence: 'check', evidence: '' }, line);
  }
});

test('a bare integer is never a total, a Rs marker or /= is accepted', () => {
  assert.equal(findTotal(['Total Due 4250']).value, '');
  assert.equal(findTotal(['Total Due Rs. 4,250']).value, '4250.00');
  assert.equal(findTotal(['Total Due 4,250/=']).value, '4250.00');
});

test('two top labels with the same value are sure', () => {
  const r = findTotal(['Grand Total 1,180.00', 'Net Amount 1,180.00']);
  assert.equal(r.value, '1180.00');
  assert.equal(r.confidence, 'sure');
});

test('best-confidence line is the evidence and decides sure', () => {
  const r = findTotal([
    { text: 'Grand Total 1,180.00', conf: 55 },
    { text: 'Net Amount 1,180.00', conf: 91 },
  ]);
  assert.equal(r.confidence, 'sure');
  assert.equal(r.evidence, 'Net Amount 1,180.00');
});

test('a Total Tax line is not added to the tax sum', () => {
  const r = findTotal(['Sub Total 1,000.00', 'VAT 180.00', 'Total Tax 180.00', 'Grand Total 1,180.00']);
  assert.equal(r.confidence, 'sure');
});
