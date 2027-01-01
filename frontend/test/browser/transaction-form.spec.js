import { test, expect } from '@playwright/test';

// The Transactions page's own add/edit form (pages/transactions/TransactionFormModal).
test('transactions: adding through the form saves it and debits the account', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.003, date: '2026-10-21' }] }));
  await page.goto('/test/browser/transactions');
  await page.getByRole('button', { name: 'New transaction' }).click();
  const form = page.getByRole('dialog', { name: /New Transaction/ });
  await expect(form).toBeVisible();
  await form.getByPlaceholder(/0\.00/).first().fill('250');
  await form.getByPlaceholder(/remembered note/).fill('Groceries test');
  await form.getByRole('button', { name: '+ Save' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText('Groceries test').filter({ visible: true }).first()).toBeVisible();

  const balance = () => page.evaluate(async () => {
    const api = window.__vmApi;
    api.invalidateCache();
    return (await api.fetchAccounts()).find((a) => a.id === 'bank').balance;
  });
  expect(await balance()).toBe(750);

});

const readSms = async (page, sms, { stay = false, open = false } = {}) => {
  if (!stay) await page.goto('/test/browser/transactions');
  if (!open) await page.getByRole('button', { name: 'New transaction' }).click();
  const form = page.getByRole('dialog', { name: /New Transaction/ });
  await form.getByRole('button', { name: /SMS/ }).first().click();
  await form.locator('textarea').first().fill(sms);
  await form.getByRole('button', { name: /Parse & Auto-Fill/ }).click();
  return form;
};

test('transactions: a dollar SMS fills in the account currency', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.004, date: '2026-10-21' }] }));
  const form = await readSms(page, '$10.00 spent at NETFLIX');
  await expect(form.getByPlaceholder(/0\.00/).first()).toHaveValue(/^2,?500(\.00)?$/);
});

test('transactions: a dollar SMS without a rate leaves the amount empty', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.abort());
  const form = await readSms(page, '$10.00 spent at NETFLIX');
  await expect(page.getByText(/No exchange rate for .*Enter the amount in LKR/)).toBeVisible();
  await expect(form.getByPlaceholder(/0\.00/).first()).toHaveValue(/^0?$/);
});

test('transactions: closing the SMS box keeps an amount the user corrected', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.abort());
  const form = await readSms(page, '$10.00 spent at NETFLIX');
  const amount = form.getByPlaceholder(/0\.00/).first();
  await expect(page.getByText(/No exchange rate for/)).toBeVisible();
  await amount.fill('3050');
  await form.getByRole('button', { name: /Done & Close/ }).click();
  await expect(amount).toHaveValue(/^3,?050(\.00)?$/);
});

test('transactions: picking an account in another currency converts again, but never a typed amount', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.004, date: '2026-10-21' }] }));
  await page.goto('/test/browser/transactions');
  await page.evaluate(() => window.__vmApi.createAccount({ name: 'Dollar account', type: 'Bank', balance: 500, currency: 'USD' }));
  const form = await readSms(page, '$10.00 spent at NETFLIX', { stay: true });
  const amount = form.getByPlaceholder(/0\.00/).first();
  const from = form.getByText('From Account', { exact: true }).locator('..');
  const pick = async (current, next) => {
    await from.getByText(current).first().click();
    await page.getByText(next).filter({ visible: true }).last().click();
  };
  await expect(amount).toHaveValue(/^2,?500(\.00)?$/);
  await pick(/Bank/, /Dollar account/);
  await expect(form.getByText('Amount (USD)')).toBeVisible();
  await expect(amount).toHaveValue(/^10(\.00)?$/);
  await amount.fill('12');
  await pick(/Dollar account/, /Test Bank/);
  await expect(form.getByText('Amount (LKR)')).toBeVisible();
  await expect(amount).toHaveValue(/^12(\.00)?$/);
});

test('transactions: while a new rate loads the amount is empty, and a typed amount stays', async ({ page }) => {
  let release;
  let hold = false;
  const held = new Promise((resolve) => { release = resolve; });
  // No rate while the page opens (so none is cached); after that, a slow one.
  await page.route('https://api.frankfurter.dev/**', async (route) => {
    if (!hold) { await route.abort(); return; }
    await held;
    await route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.004, date: '2026-10-21' }] });
  });
  await page.goto('/test/browser/transactions');
  await page.evaluate(() => window.__vmApi.createAccount({ name: 'Dollar account', type: 'Bank', balance: 500, currency: 'USD' }));
  await page.getByRole('button', { name: 'New transaction' }).click();
  const form = page.getByRole('dialog', { name: /New Transaction/ });
  const from = form.getByText('From Account', { exact: true }).locator('..');
  const pick = async (current, next) => {
    await from.getByText(current).first().click();
    await page.getByText(next).filter({ visible: true }).last().click();
  };
  await pick(/Test Bank/, /Dollar account/);
  hold = true;
  await readSms(page, '$24.99 spent at NETFLIX', { stay: true, open: true });
  const amount = form.getByPlaceholder(/0\.00/).first();
  await expect(amount).toHaveValue('24.99');
  await pick(/Dollar account/, /Test Bank/);
  await expect(amount).toHaveValue(/^0?$/);
  await amount.fill('7000');
  release();
  await page.waitForTimeout(500);
  await expect(amount).toHaveValue(/^7,?000(\.00)?$/);
});

test('transactions: switching an SMS to income uses the other account\'s currency', async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.004, date: '2026-10-21' }] }));
  await page.goto('/test/browser/transactions');
  await page.evaluate(() => window.__vmApi.createAccount({ name: 'Dollar account', type: 'Bank', balance: 500, currency: 'USD' }));
  const form = await readSms(page, '$50.00 spent at AMAZON', { stay: true });
  const amount = form.getByPlaceholder(/0\.00/).first();
  await expect(amount).toHaveValue(/^12,?500(\.00)?$/);
  await form.getByRole('button', { name: /Income/ }).first().click();
  const to = form.getByText(/^To Account|^Account|Deposit/).first().locator('..');
  await to.getByText(/Test Bank/).first().click();
  await page.getByText(/Dollar account/).filter({ visible: true }).last().click();
  await expect(form.getByText('Amount (USD)')).toBeVisible();
  await expect(amount).toHaveValue(/^50(\.00)?$/);
});
