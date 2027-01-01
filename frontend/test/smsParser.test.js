import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBankSMS, SAMPLE_BANK_SMS } from '../src/utils/smsParser.js';

const rejects = (sms, pattern) => {
  const r = parseBankSMS(sms);
  assert.equal(r.success, false, `should not become a transaction: ${sms}`);
  assert.match(r.error, pattern);
};
const reads = (sms, expected) => {
  const r = parseBankSMS(sms);
  assert.equal(r.success, true, `should be read: ${sms}`);
  for (const [key, value] of Object.entries(expected)) assert.equal(r[key], value, `${key}: ${sms}`);
};

test('a one-time password message is not a payment', () => {
  for (const sms of [
    'Your OTP is 482913 for LKR 9,999.00 at DARAZ. Do not share.',
    '482913 is your OTP for the purchase of LKR 9,999.00 at DARAZ',
    'Your One Time Password for transaction of LKR 9,999.00 at DARAZ is 482913',
    'Use verification code 482913 to pay Rs. 9,999.00',
    'OTP: 482913. Amount LKR 9,999.00',
    'Your OTP is: 482913 for LKR 9,999.00',
    'Your One Time Password (OTP) is 482913 for LKR 9,999.00 at DARAZ',
    'Your One-Time Password (OTP) for the purchase of LKR 9,999.00 at DARAZ is 482913',
    'Your OTP for Rs. 9,999.00 at DARAZ is 482913',
    'Your OTP code is 482913 for LKR 9,999.00',
    'Use 482913 as OTP for LKR 9,999.00 at DARAZ',
    '<#> 482913 is OTP for LKR 9,999.00',
    'OTP for txn of LKR 9,999.00 at DARAZ : 482913',
    'Your OTP is 482 913 for LKR 9,999.00 at DARAZ',
    'Your OTP is 4829 for LKR 9,999.00',
  ]) rejects(sms, /one-time password/i);
});

test('a payment that did not go through is not an expense', () => {
  for (const sms of [
    'Transaction of Rs 750 declined due to insufficient funds. Sampath Bank',
    'Your payment of LKR 1,500.00 at KEELLS was unsuccessful',
    'Transfer of LKR 5,000.00 has failed. HNB',
    'Your purchase of LKR 750.00 could not be completed',
    'Insufficient balance for transaction of LKR 750.00 at KEELLS',
    'Transaction of LKR 750.00 declined. Any amount debited will be refunded within 3 days',
    'Transaction of LKR 750.00 declined. Refund will be processed in 3 days',
    'Transaction of LKR 750.00 declined. Your account was not debited',
    'Transfer of LKR 5,000.00 to be credited to A/C 1234 has failed',
    'Your transaction of LKR 750.00 at KEELLS failed',
    'Transfer of LKR 5,000.00 to A/C 1234 failed',
    'Failed transaction of LKR 750.00 at KEELLS',
    'Your payment of Rs. 750.00 was not successful',
    'Transaction of LKR 750.00 was not completed',
    'Your transaction of LKR 750.00 cannot be processed',
    'Unable to process your payment of LKR 750.00',
    'Your transaction of LKR 750.00 was denied',
    'Payment of LKR 750.00 failed. Any debited amount will be automatically refunded',
    'Insufficient funds. LKR 750.00 was not debited',
    'LKR 750.00 could not be debited from A/C 1234',
  ]) rejects(sms, /did not go through/i);
});

test('real payments with a security footer are still read', () => {
  reads('LKR 1,500.00 debited from A/C 1234 at KEELLS on 03/12/2026. Never share your OTP or PIN with anyone.', { amount: 1500, type: 'Expense' });
  reads('Purchase of LKR 1,500.00 at KEELLS on 03/12/2026. If not authorised by you call 0112345678', { amount: 1500, type: 'Expense' });
});

test('a failure or OTP word in advice, a fee or a typed note does not block a real payment', () => {
  for (const [sms, amount] of [
    ['LKR 1,500.00 debited from A/C 1234 at KEELLS. If transaction was declined, call 0112345678', 1500],
    ['Purchase of LKR 1,500.00 at KEELLS. If not approved by you call 0112345678', 1500],
    ['Purchase of LKR 1,500.00 at KEELLS. Not approved by you? Call 0112345678', 1500],
    ['LKR 2,000.00 debited from AC 1234 at DARAZ. If declined at merchant, amount will be reversed in 7 days', 2000],
    ['Service charge of Rs 50.00 debited from A/C 1234 for declined ATM withdrawal', 50],
    ['paid 1500 because my card was declined', 1500],
    ['card was declined so paid 2000 cash at Keells', 2000],
    ['LKR 1,500.00 debited from A/C 1234. Never share your OTP - 1959 hotline', 1500],
    ['Do not give your OTP to anyone. LKR 1,500.00 debited at KEELLS. Your balance is 84200', 1500],
    ['LKR 1,500.00 debited at KEELLS. Bank will never ask OTP to verify. Hotline is 1959', 1500],
    ['LKR 1,500.00 debited at KEELLS\nNever share your OTP\nHotline 1959', 1500],
  ]) reads(sms, { amount, type: 'Expense' });
  reads('LKR 750.00 returned to A/C 1234 as transfer failed', { amount: 750 });
});

test('money back for a failed payment, and a failed-payment fee, are real', () => {
  reads('LKR 750.00 credited to A/C 1234 for declined transaction', { amount: 750, type: 'Income' });
  reads('LKR 500.00 charged to A/C 1234 due to insufficient funds', { amount: 500, type: 'Expense' });
});

test('currency is always a 3-letter code', () => {
  for (const [written, code] of [['Rs 750', 'LKR'], ['Rs. 750.00', 'LKR'], ['SLR 750', 'LKR'], ['LKR 750', 'LKR'], ['$750', 'USD'], ['€750', 'EUR'], ['£750', 'GBP'], ['₹750', 'INR'], ['750 Rs', 'LKR']]) {
    reads(`${written} spent at KEELLS`, { amount: 750, currency: code });
  }
});

test('the built-in examples are read correctly', () => {
  reads(SAMPLE_BANK_SMS[0], { amount: 4850, type: 'Expense', date: '2026-10-16', accountHint: '4821' });
  reads(SAMPLE_BANK_SMS[1], { amount: 185000, type: 'Income', date: '2026-10-15' });
  reads(SAMPLE_BANK_SMS[2], { amount: 2340, type: 'Expense', currency: 'LKR' });
});
