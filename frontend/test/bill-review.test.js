import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialForm, mergeAi, validate, toTransaction, toBill, toPayment } from '../src/utils/billReview.js';

const f = (value, confidence = 'sure') => ({ value, confidence, evidence: '' });
const parsed = (over = {}) => ({
  merchant: f('CEB'), total: f('4250.00'), subtotal: f(''), tax: f(''),
  billDate: f('2026-11-03'), dueDate: f('2026-11-24'), currency: f('LKR'),
  accountNo: f('0123456789'), category: f('Utilities', 'check'),
  lineItems: [{ description: 'Energy', amount: '4000.00' }],
  kind: 'bill', frequency: 'Once', knownBiller: true, ...over,
});
const TODAY = '2026-12-05';
const accounts = [
  { id: 'a1', name: 'Cash', currency: 'LKR', archived: false },
  { id: 'a2', name: 'Dollar', currency: 'USD', archived: false },
];
const ready = (over = {}) => {
  const form = initialForm(parsed(), TODAY);
  for (const [k, v] of Object.entries(over)) form.fields[k] = { value: v, confidence: 'sure', source: 'user' };
  return form;
};

test('initialForm defaults saveAs by kind and frequency Once', () => {
  assert.equal(initialForm(parsed(), TODAY).saveAs, 'bill');
  assert.equal(initialForm(parsed({ kind: 'receipt' }), TODAY).saveAs, 'expense');
  const form = initialForm(parsed(), TODAY);
  assert.deepEqual(form.fields.frequency, { value: 'Once', confidence: 'sure' });
  assert.equal(form.fields.amount.value, '4250.00');
  assert.equal(form.fields.date.value, '2026-11-03');
  assert.equal(form.fields.notes.value, '');
  assert.equal(form.fields.notes.confidence, 'check');
  assert.equal(form.lineItems.length, 1);
});

test('blank bill date defaults to today but stays check', () => {
  const form = initialForm(parsed({ billDate: f('', 'sure') }), TODAY);
  assert.equal(form.fields.date.value, TODAY);
  assert.equal(form.fields.date.confidence, 'check');
});

test('mergeAi fills a blank total as check/ai', () => {
  const form = initialForm(parsed({ total: f('', 'check') }), TODAY);
  const m = mergeAi(form, { total: '4250', merchant: 'CEB' });
  assert.equal(m.fields.amount.value, '4250');
  assert.equal(m.fields.amount.confidence, 'check');
  assert.equal(m.fields.amount.source, 'ai');
});

test('mergeAi disagreement with a sure total becomes check with alt, keeps phone value', () => {
  const m = mergeAi(initialForm(parsed(), TODAY), { total: '4350.00' });
  assert.equal(m.fields.amount.value, '4250.00');
  assert.equal(m.fields.amount.confidence, 'check');
  assert.equal(m.fields.amount.alt, '4350.00');
});

test('mergeAi same money by cents leaves the field unchanged; never sure from AI', () => {
  const form = initialForm(parsed(), TODAY);
  const m = mergeAi(form, { total: '4250' });
  assert.deepEqual(m.fields.amount, form.fields.amount);
  const m2 = mergeAi(initialForm(parsed({ total: f('', 'check') }), TODAY), { total: '10.50' });
  assert.notEqual(m2.fields.amount.confidence, 'sure');
});

test('mergeAi never overwrites a user edit, only sets alt', () => {
  const form = ready({ amount: '999.00' });
  const m = mergeAi(form, { total: '4250.00' });
  assert.equal(m.fields.amount.value, '999.00');
  assert.equal(m.fields.amount.source, 'user');
  assert.equal(m.fields.amount.alt, '4250.00');
});

test('mergeAi ignores invalid AI amounts and dates, does not mutate input', () => {
  const form = initialForm(parsed({ total: f('', 'check') }), TODAY);
  const snapshot = JSON.stringify(form);
  const m = mergeAi(form, { total: 'abc', dueDate: '2026-02-30', billDate: '03/11/2026' });
  assert.equal(m.fields.amount.value, '');
  assert.equal(m.fields.dueDate.value, '2026-11-24');
  assert.equal(m.fields.dueDate.alt, undefined);
  assert.equal(JSON.stringify(form), snapshot);
});

test('mergeAi fills a defaulted (blank bill date) date and line items', () => {
  const form = initialForm(parsed({ billDate: f(''), lineItems: [] }), TODAY);
  const m = mergeAi(form, { billDate: '2026-11-03', lineItems: [{ description: 'Fee', amount: '5.00' }] });
  assert.equal(m.fields.date.value, '2026-11-03');
  assert.equal(m.fields.date.source, 'ai');
  assert.equal(m.lineItems.length, 1);
});

test('a missing due date blocks bill', () => {
  const form = initialForm(parsed({ dueDate: f('') }), TODAY);
  const r = validate(form, { accounts, bills: [] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.dueDate);
});

test('valid bill passes; expense needs account', () => {
  assert.equal(validate(initialForm(parsed(), TODAY), { accounts, bills: [] }).ok, true);
  const exp = initialForm(parsed({ kind: 'receipt' }), TODAY);
  const r = validate(exp, { accounts, bills: [] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.account);
  assert.equal(validate(exp, { accounts, bills: [], accountId: 'a1' }).ok, true);
});

test('billPaid needs account and payment date', () => {
  const form = initialForm(parsed(), TODAY);
  form.saveAs = 'billPaid';
  assert.ok(validate(form, { accounts, bills: [] }).errors.account);
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a1' }).ok, true);
});

test('attach needs ctx.transactionId only', () => {
  const form = initialForm(parsed({ total: f(''), dueDate: f('') }), TODAY);
  form.saveAs = 'attach';
  assert.ok(validate(form, { accounts, bills: [] }).errors.transaction);
  assert.equal(validate(form, { accounts, bills: [], transactionId: 't1' }).ok, true);
});

test('USD bill with LKR account is an error with the exact message', () => {
  const form = initialForm(parsed({ currency: f('USD') }), TODAY);
  form.saveAs = 'billPaid';
  const r = validate(form, { accounts, bills: [], accountId: 'a1' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.account, 'This bill is in USD but the account is LKR');
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a2' }).ok, true);
  // plain bill-to-pay uses no account
  const b = initialForm(parsed({ currency: f('USD') }), TODAY);
  assert.equal(validate(b, { accounts, bills: [], accountId: 'a1' }).ok, true);
});

test('bill limits: frequency, amount, name, notes', () => {
  const form = initialForm(parsed(), TODAY);
  form.fields.frequency = f('Daily');
  assert.ok(validate(form, { accounts, bills: [] }).errors.frequency);
  const z = ready({ amount: '0' });
  assert.ok(validate(z, { accounts, bills: [] }).errors.amount);
  const n = ready({ merchant: 'x'.repeat(101) });
  assert.ok(validate(n, { accounts, bills: [] }).errors.merchant);
  const o = ready({ notes: 'x'.repeat(501) });
  assert.ok(validate(o, { accounts, bills: [] }).errors.notes);
});

test('duplicate bill name gives a note with the stored name, bills only', () => {
  const bills = [{ id: 'b1', name: ' ceb ' }];
  const r = validate(initialForm(parsed(), TODAY), { accounts, bills });
  assert.deepEqual(r.notes, ['You already have a bill named ceb']);
  assert.equal(r.ok, true);
  const exp = initialForm(parsed({ kind: 'receipt' }), TODAY);
  assert.deepEqual(validate(exp, { accounts, bills, accountId: 'a1' }).notes, []);
});

test('toBill never includes paid and truncates notes to 500', () => {
  const form = initialForm(parsed({ lineItems: Array.from({ length: 60 }, (_, i) => ({ description: 'Item number ' + i, amount: '1.00' })) }), TODAY);
  const b = toBill(form);
  assert.equal('paid' in b, false);
  assert.deepEqual(Object.keys(b).sort(), ['amount', 'category', 'currency', 'due_date', 'frequency', 'name', 'notes'].sort());
  assert.equal(b.amount, 4250);
  assert.equal(b.due_date, '2026-11-24');
  assert.equal(b.frequency, 'Once');
  assert.ok(b.notes.length <= 500);
  assert.ok(b.notes.startsWith('Acc 0123456789'));
});

test('toTransaction rounds cents correctly and shapes the payload', () => {
  for (const [s, n] of [['0.10', 0.1], ['0.20', 0.2], ['1.005', 1.01], ['19.99', 19.99]]) {
    const form = ready({ amount: s });
    assert.equal(toTransaction(form, { accountId: 'a1' }).amount, n);
  }
  const t = toTransaction(initialForm(parsed({ kind: 'receipt' }), TODAY), { accountId: 'a1', receiptUrl: 'receipt:r1', receiptName: 'bill.pdf' });
  assert.deepEqual(t, {
    type: 'Expense', amount: 4250, date: '2026-11-03', category: 'Utilities',
    notes: 'CEB · Acc 0123456789', from_account_id: 'a1', to_account_id: '',
    receipt_url: 'receipt:r1', receipt_name: 'bill.pdf', is_tax_deductible: false, tax_category: '',
  });
});

test('toTransaction tax deductible fields', () => {
  const form = initialForm(parsed(), TODAY);
  form.fields.taxDeductible = { value: true, confidence: 'sure' };
  form.fields.taxCategory = { value: 'Utilities', confidence: 'sure' };
  const t = toTransaction(form, { accountId: 'a1' });
  assert.equal(t.is_tax_deductible, true);
  assert.equal(t.tax_category, 'Utilities');
  assert.equal(t.receipt_url, '');
});

test('toPayment matches payBill payment shape and uses the payment date, not the bill date', () => {
  assert.deepEqual(toPayment(initialForm(parsed(), TODAY), 'a1'), { amount: 4250, date: TODAY, account_id: 'a1' });
  const form = initialForm(parsed(), TODAY);
  form.fields.paidDate = { value: '2026-11-10', confidence: 'check', source: 'user' };
  assert.equal(toPayment(form, 'a1').date, '2026-11-10');
});

test('bill already paid: payment date defaults to today, needs a check, and is not the issue date', () => {
  const form = initialForm(parsed(), TODAY);
  assert.deepEqual(form.fields.paidDate, { value: TODAY, confidence: 'check', evidence: '' });
  // The issue date stays on `date` (used by Expense) and is still sure.
  assert.equal(form.fields.date.value, '2026-11-03');
  assert.equal(form.fields.date.confidence, 'sure');
  // Switching mode does not change it.
  form.saveAs = 'billPaid';
  assert.equal(form.fields.paidDate.value, TODAY);
  assert.equal(form.fields.paidDate.confidence, 'check');
});

test('mergeAi never fills or changes the payment date', () => {
  const form = initialForm(parsed({ billDate: f('') }), TODAY);
  form.saveAs = 'billPaid';
  const m = mergeAi(form, { billDate: '2026-11-03' });
  assert.deepEqual(m.fields.paidDate, { value: TODAY, confidence: 'check', evidence: '' });
  assert.equal(toPayment(m, 'a1').date, TODAY);
});

test('billPaid validates the payment date, expense validates the bill date', () => {
  const form = initialForm(parsed(), TODAY);
  form.saveAs = 'billPaid';
  form.fields.paidDate = { value: '', confidence: 'check', source: 'user' };
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a1' }).errors.paidDate, 'Required');
  form.fields.paidDate = { value: '2026-02-30', confidence: 'check', source: 'user' };
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a1' }).errors.paidDate, 'Enter a valid date');
  form.saveAs = 'expense';
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a1' }).ok, true);
});

test('currency check uses the same fallbacks as createBill and payBill', () => {
  for (const saveAs of ['expense', 'billPaid']) {
    // Blank bill currency is saved as the display currency.
    const blank = initialForm(parsed({ currency: f('') }), TODAY);
    blank.saveAs = saveAs;
    const r = validate(blank, { accounts, bills: [], accountId: 'a1', displayCurrency: 'USD' });
    assert.equal(r.errors.account, 'This bill is in USD but the account is LKR', saveAs);
    assert.equal(validate(blank, { accounts, bills: [], accountId: 'a2', displayCurrency: 'USD' }).ok, true, saveAs);
    // No display currency given: LKR.
    assert.equal(validate(blank, { accounts, bills: [], accountId: 'a1' }).ok, true, saveAs);
    // An account with no currency is treated as LKR.
    const noCur = [{ id: 'a3', name: 'Old', archived: false }];
    const usd = initialForm(parsed({ currency: f('USD') }), TODAY);
    usd.saveAs = saveAs;
    assert.equal(validate(usd, { accounts: noCur, bills: [], accountId: 'a3' }).errors.account, 'This bill is in USD but the account is LKR', saveAs);
    assert.equal(validate(blank, { accounts: noCur, bills: [], accountId: 'a3' }).ok, true, saveAs);
    assert.ok(validate(blank, { accounts: noCur, bills: [], accountId: 'a3', displayCurrency: 'EUR' }).errors.account, saveAs);
  }
});

test('billPaid rejects an unknown frequency; blank is allowed', () => {
  const form = initialForm(parsed(), TODAY);
  form.saveAs = 'billPaid';
  form.fields.frequency = f('Daily');
  assert.ok(validate(form, { accounts, bills: [], accountId: 'a1' }).errors.frequency);
  form.fields.frequency = f('');
  assert.equal(validate(form, { accounts, bills: [], accountId: 'a1' }).ok, true);
  assert.equal(toBill(form).frequency, 'Once');
});

test('a typed date without source user is not overwritten by AI, only alt', () => {
  const form = initialForm(parsed({ billDate: f('') }), TODAY);
  form.fields.date = { ...form.fields.date, value: '2026-12-01' };
  const m = mergeAi(form, { billDate: '2026-11-03' });
  assert.equal(m.fields.date.value, '2026-12-01');
  assert.equal(m.fields.date.alt, '2026-11-03');
});

test('toBill never cuts the user notes; line items are trimmed whole with an ellipsis', () => {
  const lineItems = Array.from({ length: 60 }, (_, i) => ({ description: 'Item number ' + i, amount: '1.00' }));
  const form = initialForm(parsed({ lineItems }), TODAY);
  form.fields.notes = { value: 'my own note', confidence: 'check', source: 'user' };
  const n = toBill(form).notes;
  assert.ok(n.length <= 500);
  assert.ok(n.startsWith('Acc 0123456789 · my own note · Items:'));
  assert.ok(n.endsWith('…'));
  assert.ok(!/Item number \d*$/.test(n.slice(0, -1)) || /1\.00$/.test(n.slice(0, -1)));
});
