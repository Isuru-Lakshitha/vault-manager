import test from 'node:test';
import assert from 'node:assert/strict';
import { amountForAccount } from '../src/utils/smsAmount.js';

const rates = async () => ({ LKR: 1, USD: 300.125, EUR: 350, _source: 'test', _date: '2026-12-31' });
const noRates = async () => { throw new Error('offline'); };
const mustNotLoad = async () => { throw new Error('rates are not needed here'); };
const usd = { amount: 750, currency: 'USD', currencyWritten: true };

test('the same currency, or none written, is left alone and needs no rates', async () => {
  assert.deepEqual(await amountForAccount({ amount: 750, currency: 'LKR', currencyWritten: true }, 'LKR', mustNotLoad), { amount: 750, status: 'same' });
  assert.deepEqual(await amountForAccount(usd, 'USD', mustNotLoad), { amount: 750, status: 'same' });
  assert.deepEqual(await amountForAccount({ amount: 500, currency: 'LKR', currencyWritten: false }, 'USD', mustNotLoad), { amount: 500, status: 'same' });
});

test('another currency is converted into the account currency, in cents', async () => {
  assert.deepEqual(await amountForAccount(usd, 'LKR', rates), { amount: 225093.75, status: 'converted' });
  assert.deepEqual(await amountForAccount({ amount: 3333, currency: 'LKR', currencyWritten: true }, 'USD', rates), { amount: 11.11, status: 'converted' });
});

test('without a rate the amount is left empty, never the foreign number', async () => {
  assert.deepEqual(await amountForAccount(usd, 'LKR', noRates), { amount: 0, status: 'no-rate' });
  assert.deepEqual(await amountForAccount({ ...usd, currency: 'AED' }, 'LKR', rates), { amount: 0, status: 'no-rate' });
  assert.deepEqual(await amountForAccount({ amount: 0.01, currency: 'LKR', currencyWritten: true }, 'USD', rates), { amount: 0, status: 'no-rate' });
});

test("the bank's own figure wins over the estimate, but a fee does not", async () => {
  const sms = (local) => ({ amount: 10, currency: 'USD', currencyWritten: true, amounts: [{ amount: 10, currency: 'USD' }, { amount: local, currency: 'LKR' }] });
  assert.deepEqual(await amountForAccount(sms(3050), 'LKR', rates), { amount: 3050, status: 'same' });
  assert.deepEqual(await amountForAccount(sms(50), 'LKR', rates), { amount: 3001.25, status: 'converted' });
});
