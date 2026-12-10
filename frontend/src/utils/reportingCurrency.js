import { currencyRate } from './exchangeRates.js';
export function transactionCurrency(transaction, accounts, base) {
  const targetId = transaction.from_account_id || transaction.to_account_id;
  const account = targetId != null ? accounts.find(a => String(a.id) === String(targetId)) : null;
  return transaction.currency || account?.currency || base;
}
// Reports are current-reference-rate estimates, not historical booked exchange values.
export function reportingTransactions(transactions, accounts, base, rates) {
  return transactions.filter(t => !t.reversed_at && !t.reversal_of).map(transaction => {
    const currency = transactionCurrency(transaction, accounts, base);
    const rate = currencyRate(currency, base, rates);
    if (!Number.isFinite(rate)) throw new Error(`Cannot calculate report: ${currency}/${base} rates unavailable. Reconnect and retry.`);
    const convert = amount => Math.round(Number(amount) * rate * 100) / 100;
    return { ...transaction, original_amount: transaction.amount, original_currency: currency,
      currency: base, amount: convert(transaction.amount), fee_amount: convert(transaction.fee_amount || 0),
      ...(transaction.splits ? { splits: transaction.splits.map(split => ({ ...split, amount: convert(split.amount) })) } : {}) };
  });
}

/**
 * Income and expense totals of `rows`, one entry per currency (in cents, so
 * no float drift). Used where showing each currency is clearer than converting.
 */
export function sumByCurrency(rows, accounts, base = undefined) {
  const map = new Map();
  for (const t of rows) {
    const currency = transactionCurrency(t, accounts, base);
    const e = map.get(currency) || { currency, inc: 0, exp: 0 };
    const cents = Math.round((Number(t.amount) || 0) * 100);
    if (t.type === 'Income') e.inc += cents;
    else if (t.type === 'Expense' || t.type === 'Loan Payment') e.exp += cents;
    map.set(currency, e);
  }
  return [...map.values()].map(({ currency, inc, exp }) => ({ currency, income: inc / 100, expense: exp / 100 }));
}
