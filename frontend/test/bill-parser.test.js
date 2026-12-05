import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, findTotal, parseDate, findDates, parseBill, KNOWN_BILLERS } from '../src/utils/billParser.js';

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

test('a plain Total that disagrees with the top-priority amount makes it check, not sure', () => {
  const r = findTotal(['TOTAL 2,350.00', 'Amount Payable 2,530.00']);
  assert.equal(r.value, '2530.00');
  assert.equal(r.confidence, 'check');
  // A plain Total that agrees does not weaken it.
  assert.equal(findTotal(['TOTAL 2,530.00', 'Amount Payable 2,530.00']).confidence, 'sure');
});

test('"Last Date of Payment" is a due label and does not clash with Bill Date', () => {
  const r = findDates(['Bill Date  : 03/11/2026', 'Last Date of Payment : 24/11/2026']);
  assert.equal(r.billDate.value, '2026-11-03');
  assert.equal(r.dueDate.value, '2026-11-24');
});

test('"Payment Due Date" is a due label and does not clash with Statement Date', () => {
  const r = findDates(['Statement Date : 30/11/2026', 'Payment Due Date : 15/12/2026']);
  assert.equal(r.billDate.value, '2026-11-30');
  assert.equal(r.dueDate.value, '2026-12-15');
});

test('"Please pay by" and "Pay by" are due labels', () => {
  assert.equal(findDates(['Bill Date : 25/11/2026', 'Please pay by 12/12/2026']).dueDate.value, '2026-12-12');
  assert.equal(findDates(['Bill Date : 25/11/2026', 'Pay by 12/12/2026']).dueDate.value, '2026-12-12');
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

const CEB = [
  'CEYLON ELECTRICITY BOARD',
  'Account No: 0123456789',
  'Current charges 3,980.00',
  'Arrears 270.00',
  'Amount Payable 4,250.00',
  'Due Date 21/11/2026',
];

test('parseBill reads a CEB bill', () => {
  const b = parseBill(CEB.join('\n'), { source: 'pdf' });
  assert.equal(b.merchant.value, 'Ceylon Electricity Board (CEB)');
  assert.equal(b.merchant.confidence, 'sure');
  assert.equal(b.category.value, '⚡ Utilities');
  assert.equal(b.category.confidence, 'sure');
  assert.equal(b.accountNo.value, '0123456789');
  assert.equal(b.accountNo.confidence, 'sure');
  assert.equal(b.total.value, '4250.00');
  assert.equal(b.total.confidence, 'sure');
  assert.ok(b.lineItems.some((i) => i.description === 'Current charges' && i.amount === '3980.00'));
  assert.equal(b.kind, 'bill');
  assert.equal(b.frequency, 'Once');
  assert.equal(b.knownBiller, true);
  assert.equal(b.currency.value, 'LKR');
  // No currency on the bill: LKR is a default, so it must be checked.
  assert.equal(b.currency.confidence, 'check');
  assert.equal(b.currency.evidence, '');
});

test('OCR lines below 80 confidence make the account number check', () => {
  const b = parseBill(CEB.map((text) => ({ text, conf: text.startsWith('Account') ? 60 : 95 })), { source: 'ocr' });
  assert.equal(b.accountNo.value, '0123456789');
  assert.equal(b.accountNo.confidence, 'check');
});

test('account number: no token after the label means blank', () => {
  assert.equal(parseBill('Shop\nAccount No:\nTotal 100.00').accountNo.value, '');
  assert.equal(parseBill('Shop\nAccount No: 12\nTotal 100.00').accountNo.value, '');
  assert.equal(parseBill('Shop\nAccount No: ABC\nTotal 100.00').accountNo.value, '');
  assert.equal(parseBill('Shop\nAcc No: 1234-5/6\nTotal 100.00').accountNo.value, '1234-5/6');
});

test('Dialog bill is Phone, Keells receipt is Food and a receipt', () => {
  const d = parseBill('Dialog Axiata PLC\nAccount No: 077123456\nAmount Due 1,500.00');
  assert.equal(d.category.value, '📱 Phone');
  assert.equal(d.kind, 'bill');
  const k = parseBill('KEELLS SUPER\nMilk 250.00\nBread 120.00\nTotal 370.00\nCash 500.00');
  assert.equal(k.category.value, '🍔 Food');
  assert.equal(k.kind, 'receipt');
  assert.equal(k.knownBiller, true);
});

test('a Dialog footer on a supermarket receipt does not win', () => {
  const lines = ['KEELLS SUPER', 'Milk 250.00', 'Total 250.00', 'Paid via Dialog'];
  assert.equal(parseBill(lines.join('\n')).merchant.value, 'Keells');
  const filler = Array.from({ length: 20 }, (_, i) => `Item ${i} 10.00`);
  const far = parseBill(['Corner Shop', ...filler, 'Paid via Dialog'].join('\n'));
  assert.equal(far.knownBiller, false);
});

test('earliest biller line wins when two match', () => {
  const b = parseBill('Arpico Super\nDialog 5.00\nTotal 5.00');
  assert.equal(b.merchant.value, 'Arpico');
});

test('unknown shop: merchant is the first letter line, check, category blank', () => {
  const b = parseBill('123\nZZ Qwerty Co\nWidget 100.00\nTotal 100.00');
  assert.equal(b.merchant.value, 'ZZ Qwerty Co');
  assert.equal(b.merchant.confidence, 'check');
  assert.equal(b.category.value, '');
  assert.equal(b.category.confidence, 'check');
  assert.equal(b.knownBiller, false);
});

test('tax sums VAT and SSCL lines, ignores total lines and multi-amount lines', () => {
  const b = parseBill('Shop\nVAT 180.00\nSSCL 25.00\nTotal Tax 205.00\nTotal 1,205.00', { source: 'pdf' });
  assert.equal(b.tax.value, '205.00');
  assert.equal(b.tax.confidence, 'sure');
  assert.equal(parseBill('Shop\nVAT 180.00\nSSCL 25.00', { source: 'ocr' }).tax.confidence, 'check');
  assert.equal(parseBill('Shop\nVAT 180.00 25.00').tax.value, '');
  assert.equal(parseBill('Shop\nTotal 100.00').tax.value, '');
});

test('currency follows the total line', () => {
  const b = parseBill('Acme\nTotal USD 120.00', { source: 'pdf' });
  assert.equal(b.currency.value, 'USD');
  assert.equal(b.currency.confidence, 'sure');
  assert.equal(parseBill('Acme\nGrand Total € 50.00').currency.value, 'EUR');
  assert.equal(parseBill('Acme\nGrand Total £50.00', { source: 'ocr' }).currency.confidence, 'check');
  assert.equal(parseBill('Acme\nPrice $ 50.00\nTotal 50.00').currency.value, 'LKR');
});

test('line items stop at the first total, skip tax/cash lines, never change the total', () => {
  const b = parseBill('Shop\nRice 1kg 250.00\nMilk 2 x 150.00 300.00\nVAT 10.00\nSub Total 560.00\nCoke 100.00\nTotal 660.00');
  assert.deepEqual(b.lineItems, [{ description: 'Rice 1kg', amount: '250.00' }]);
  assert.equal(b.total.value, '660.00');
});

test('line items are capped at 50', () => {
  const lines = ['Shop', ...Array.from({ length: 80 }, (_, i) => `Item${i} 1.00`), 'Total 80.00'];
  assert.equal(parseBill(lines.join('\n')).lineItems.length, 50);
});

test('KNOWN_BILLERS lists the billers', () => {
  assert.ok(KNOWN_BILLERS.length >= 14);
  assert.ok(KNOWN_BILLERS.every((b) => b.name && b.match instanceof RegExp && b.category));
});

test('a reference number is check and does not make a receipt a bill', () => {
  const b = parseBill('Corner Shop\nRef No: 4471\nTotal 100.00');
  assert.equal(b.accountNo.value, '4471');
  assert.equal(b.accountNo.confidence, 'check');
  assert.equal(b.kind, 'receipt');
  assert.equal(parseBill('Corner Shop\nConsumer No: 4471\nTotal 100.00').kind, 'bill');
});

test('tax ignores rates, registration numbers and amounts not below the total', () => {
  assert.equal(parseBill('Shop\nVAT 15.00%\nTotal 500.00', { source: 'pdf' }).tax.value, '');
  assert.equal(parseBill('Shop\nVAT 18% 90.00\nTotal 590.00', { source: 'pdf' }).tax.value, '90.00');
  assert.equal(parseBill('Shop\nVAT Reg No 114.00\nTotal 500.00', { source: 'pdf' }).tax.value, '');
  assert.equal(parseBill('Shop\nVAT 600.00\nTotal 500.00', { source: 'pdf' }).tax.confidence, 'check');
});

test('a biller word outside the first 3 lines is only check', () => {
  const late = parseBill('Shop A\nMain St\nTel 011\nOpen daily\nDialog Pay\nTotal 5.00');
  assert.equal(late.merchant.value, 'Dialog');
  assert.equal(late.merchant.confidence, 'check');
  assert.equal(late.category.confidence, 'check');
  const counter = parseBill('Shop A\nMain St\nTel 011\nPay at CEB counter\nTotal 5.00');
  assert.equal(counter.merchant.confidence, 'check');
  assert.equal(parseBill('Shop A\nDialog\nTotal 5.00').merchant.confidence, 'sure');
});

test('merchant fallback skips banners and generic words', () => {
  assert.equal(parseBill('*** WELCOME ***\nTax Invoice\nZZ Qwerty Co\nTotal 5.00').merchant.value, 'ZZ Qwerty Co');
});

test('line items skip phone-like numbers and strip a trailing currency symbol', () => {
  const b = parseBill('Shop\nCall 0112345678.00\nCoke $ 100.00\nTotal 100.00');
  assert.deepEqual(b.lineItems, [{ description: 'Coke', amount: '100.00' }]);
});

test('empty input gives blank fields and a receipt', () => {
  const b = parseBill('');
  assert.equal(b.merchant.value, '');
  assert.equal(b.kind, 'receipt');
  assert.deepEqual(b.lineItems, []);
});
