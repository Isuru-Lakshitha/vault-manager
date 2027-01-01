import { convertCurrency } from './format.js';

/**
 * The amount to fill in for an account, from what parseBankSMS read.
 * A foreign amount is converted at the reference rate. Without a usable rate
 * it is left empty (0): the foreign number must never pass as local money.
 * If the message also gives the bank's own figure in the account currency (close
 * to the estimate, so not a fee or a balance), that exact figure is used.
 * status: 'same' | 'converted' | 'no-rate'
 */
export async function amountForAccount(sms, accountCurrency, loadRates) {
  if (!sms.currencyWritten || sms.currency === accountCurrency) return { amount: sms.amount, status: 'same' };
  let amount = NaN;
  try { amount = convertCurrency(sms.amount, sms.currency, accountCurrency, await loadRates()); } catch { /* offline or rates down */ }
  const exact = amount > 0 && sms.amounts?.find((a) => a.currency === accountCurrency && Math.abs(a.amount - amount) <= amount * 0.15);
  if (exact) return { amount: exact.amount, status: 'same' };
  return amount > 0 ? { amount, status: 'converted' } : { amount: 0, status: 'no-rate' };
}
