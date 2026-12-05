import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, findTotal, parseDate, findDates } from '../src/utils/billParser.js';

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

test('parseDate reads every accepted format as 2026-10-21', () => {
  for (const raw of ['2026-10-21', '21/10/2026', '21-10-2026', '21.10.2026', '21 Oct 2026', 'Oct 21, 2026', '21-OCT-26']) {
    assert.equal(parseDate(raw)?.iso, '2026-10-21', raw);
  }
});

test('parseDate marks day/month-ambiguous and 2-digit-year dates', () => {
  assert.deepEqual(parseDate('05/06/2026'), { iso: '2026-06-05', ambiguous: true });
  assert.equal(parseDate('21/10/26').ambiguous, true);
  assert.equal(parseDate('21/10/2026').ambiguous, false);
  assert.equal(parseDate('21 Oct 2026').ambiguous, false);
});

test('parseDate rejects impossible dates and years outside 2000-2099', () => {
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('21/10/1999'), null);
  assert.equal(parseDate('21/10/2100'), null);
  assert.equal(parseDate('hello'), null);
});

test('findDates reads bill date and due date by label', () => {
  const r = findDates(['Bill Date: 01/11/2026', 'Due Date: 21/11/2026']);
  assert.equal(r.billDate.value, '2026-11-01');
  assert.equal(r.billDate.confidence, 'sure');
  assert.equal(r.dueDate.value, '2026-11-21');
  assert.equal(r.dueDate.confidence, 'sure');
  assert.equal(r.dueDate.evidence, 'Due Date: 21/11/2026');
});

test('a lone unlabelled date is a check bill date, never a due date', () => {
  const r = findDates(['21/10/2026']);
  assert.equal(r.billDate.value, '2026-10-21');
  assert.equal(r.billDate.confidence, 'check');
  assert.equal(r.dueDate.value, '');
});

test('an unlabelled date is ignored when there are other dates', () => {
  assert.equal(findDates(['21/10/2026', '22/10/2026']).billDate.value, '');
});

test('due date before bill date makes both check', () => {
  const r = findDates(['Date 10/11/2026', 'Pay before 01/11/2026']);
  assert.equal(r.billDate.confidence, 'check');
  assert.equal(r.dueDate.confidence, 'check');
  assert.equal(r.billDate.value, '2026-11-10');
});

test('two different bill dates leave billDate blank', () => {
  assert.equal(findDates(['Date 01/11/2026', 'Date 02/11/2026']).billDate.value, '');
});

test('plain "Date" does not match inside "Due Date" or "Last Date for Payment"', () => {
  const r = findDates(['Due Date: 21/11/2026', 'Last Date for Payment 25/11/2026']);
  assert.equal(r.billDate.value, '');
  assert.equal(findDates(['Last Date for Payment 25/11/2026']).dueDate.value, '2026-11-25');
});

test('a labelled line with two different dates leaves that field blank', () => {
  const r = findDates(['Bill Date: 01/11/2026 to 30/11/2026', 'Due Date: 21/11/2026']);
  assert.equal(r.billDate.value, '');
  assert.equal(r.dueDate.value, '2026-11-21');
});

test('both labels on one line are read separately', () => {
  const r = findDates(['Bill Date 01/11/2026 Due Date 21/11/2026']);
  assert.equal(r.billDate.value, '2026-11-01');
  assert.equal(r.dueDate.value, '2026-11-21');
});

test('ambiguous, invalid and low-confidence OCR dates are not sure', () => {
  assert.equal(findDates(['Bill Date: 05/06/2026']).billDate.confidence, 'check');
  assert.equal(findDates(['Bill Date: 31/02/2026']).billDate.value, '');
  assert.equal(findDates([{ text: 'Bill Date: 21/10/2026', conf: 60 }]).billDate.confidence, 'check');
  assert.equal(findDates([{ text: 'Bill Date: 21/10/2026', conf: 95 }]).billDate.confidence, 'sure');
});

test('other due labels are recognised', () => {
  for (const l of ['Pay Before', 'Payment Due', 'Pay on or before', 'Due Date']) {
    assert.equal(findDates([`${l}: 21/11/2026`]).dueDate.value, '2026-11-21', l);
  }
});

test('a day above 12 elsewhere proves day-first order, but 2-digit years stay check', () => {
  assert.equal(findDates(['Bill Date: 01/11/2026', 'Due Date: 21/11/2026']).billDate.confidence, 'sure');
  assert.equal(findDates(['Bill Date: 01/11/26', 'Due Date: 21/11/2026']).billDate.confidence, 'check');
  assert.equal(findDates(['Bill Date: 01/11/2026', 'Due Date: 02/11/2026']).billDate.confidence, 'check');
});

test('only a four-digit-year d/m/y date proves day-first order', () => {
  // ISO order says nothing about how dd/mm is written
  assert.equal(findDates(['Date 05/06/2026', 'Printed 2026-10-21 10:45']).billDate.confidence, 'check');
  // 2-digit-year junk is not proof
  assert.equal(findDates(['Date 05/06/2026', 'Tel 25.12.50']).billDate.confidence, 'check');
  assert.equal(findDates(['Date 05/06/2026', 'Ref 13.05.26']).billDate.confidence, 'check');
  // a real four-digit-year day above 12 still proves it
  assert.equal(findDates(['Date 05/06/2026', 'Printed 21/10/2026']).billDate.confidence, 'sure');
});

test('an ISO date with both parts up to 12 is not ambiguous', () => {
  assert.equal(parseDate('2026-05-06').ambiguous, false);
  assert.equal(findDates(['Date 2026-05-06']).billDate.confidence, 'sure');
});
