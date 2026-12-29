import { test, expect } from '@playwright/test';

// The Analytics tabs split into pages/analytics/ all render with real data.
test('analytics: overview, cash flow, categories, trends and weekday tabs render without errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/DevTools|\[vite\]|favicon/i.test(m.text())) errors.push(m.text()); });
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.003, date: '2026-10-21' }] }));
  await page.goto('/test/browser/accounts');
  await page.evaluate(async () => {
    const api = window.__vmApi;
    const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
    for (const [n, type, amount, category] of [[1, 'Income', 5000, 'Salary'], [2, 'Expense', 420, '🍔 Food'], [5, 'Expense', 120, 'Transport'], [12, 'Expense', 900, 'Rent'], [40, 'Expense', 300, '🍔 Food']]) {
      await api.createTransaction({ type, amount, category, notes: category, date: d(n), ...(type === 'Income' ? { to_account_id: 'bank' } : { from_account_id: 'bank' }) });
    }
    api.invalidateCache();
  });
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  await expect(page.locator('main h1').first()).toHaveText('Analytics');
  await page.getByRole('tablist', { name: 'Analytics sections' }).getByRole('tab', { name: /All views/ }).click();
  for (const label of ['OVERVIEW', 'CASH FLOW', 'CATEGORIES', 'TRENDS', 'WEEKDAY']) {
    await page.getByRole('button', { name: label, exact: true }).first().click();
    await page.waitForTimeout(300);
  }
  expect(errors).toEqual([]);
});

// Coming back to the app, or any data change, reloads the page's data in the background.
test('analytics: the chosen month stays when the data reloads', async ({ page }) => {
  await page.goto('/test/browser/accounts');
  await page.evaluate(async () => {
    const api = window.__vmApi;
    for (const date of ['2026-01-15', '2026-02-15']) {
      await api.createTransaction({ type: 'Income', amount: 100, category: 'Salary', date, to_account_id: 'bank' });
    }
    api.invalidateCache();
  });
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  const month = page.getByRole('combobox', { name: 'Month' });
  for (const choice of ['2026-01', '']) { // a month, then "All Time"
    await month.selectOption(choice);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(600);
    await expect(month).toHaveValue(choice);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('vm:data-changed')));
    await page.waitForTimeout(600);
    await expect(month).toHaveValue(choice);
  }
});

test('analytics: a new month is followed and shown even before it has records', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 31, 12));
  await page.goto('/test/browser/accounts');
  await page.evaluate(async () => {
    const api = window.__vmApi;
    for (const date of ['2026-11-15', '2026-12-15']) {
      await api.createTransaction({ type: 'Income', amount: 100, category: 'Salary', date, to_account_id: 'bank' });
    }
    api.invalidateCache();
  });
  await page.getByRole('link', { name: 'Analytics', exact: true }).click();
  const month = page.getByRole('combobox', { name: 'Month' });
  const comeBack = async () => {
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(600);
  };
  await expect(month).toHaveValue('2026-12');
  await page.clock.setFixedTime(new Date(2027, 0, 1, 12));
  await comeBack();
  await expect(month).toHaveValue('2027-01'); // was on the current month: moves on, though January is empty
  await month.selectOption('2026-11');
  await page.clock.setFixedTime(new Date(2027, 1, 1, 12));
  await comeBack();
  await expect(month).toHaveValue('2026-11'); // chosen by the user: stays
});
