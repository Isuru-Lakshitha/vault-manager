import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumByCurrency } from '../src/utils/reportingCurrency.js';

const accounts = [{ id: 'usd', currency: 'USD' }, { id: 'lkr', currency: 'LKR' }];

test('day totals keep each currency apart (never $ + Rs at face value)', () => {
  const rows = [
    { type: 'Income', amount: 6500, to_account_id: 'usd' },
    { type: 'Expense', amount: 1850, from_account_id: 'usd' },
    { type: 'Expense', amount: 2000, from_account_id: 'lkr' },
    { type: 'Transfer', amount: 999, from_account_id: 'lkr', to_account_id: 'usd' },
  ];
  const out = Object.fromEntries(sumByCurrency(rows, accounts, 'LKR').map(r => [r.currency, r]));
  assert.deepEqual(out.USD, { currency: 'USD', income: 6500, expense: 1850 });
  assert.deepEqual(out.LKR, { currency: 'LKR', income: 0, expense: 2000 });
});

test('sums in cents, so 0.1 + 0.2 shows as 0.30', () => {
  const rows = [{ type: 'Expense', amount: 0.1, from_account_id: 'lkr' }, { type: 'Expense', amount: 0.2, from_account_id: 'lkr' }];
  assert.equal(sumByCurrency(rows, accounts, 'LKR')[0].expense, 0.3);
});
