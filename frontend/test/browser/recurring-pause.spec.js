import { test, expect } from '@playwright/test';

// Recurring → Pause: the chooser pauses until a month, the badge reopens it to
// change the month, and a pause that ends this month says so once.
const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthsAhead = (n) => { const d = new Date(); return ym(new Date(d.getFullYear(), d.getMonth() + n, 1)); };

const addRule = (page, rule) => page.evaluate(async (r) => {
  const api = window.__vmApi;
  await api.createRecurringTransaction({ type: 'Expense', amount: 45, category: 'Bills', day_of_month: 25, from_account_id: 'bank', ...r });
  api.invalidateCache();
  window.dispatchEvent(new CustomEvent('vm:data-changed', { detail: { key: 'recurring' } }));
}, rule);

const storedRule = (page, name) => page.evaluate(async (n) => {
  const api = window.__vmApi;
  api.invalidateCache();
  return (await api.fetchRecurringTransactions()).find(r => r.name === n);
}, name);

test.beforeEach(async ({ page }) => {
  await page.route('https://api.frankfurter.dev/**', (route) => route.fulfill({ json: [{ base: 'LKR', quote: 'USD', rate: 0.003, date: '2026-10-21' }] }));
  await page.goto('/test/browser/recurring');
  await expect(page.locator('main h1').first()).toHaveText(/Recurring/);
});

test('pause until next month, then change the month from the badge', async ({ page }) => {
  await addRule(page, { name: 'Internet' });
  await page.getByRole('button', { name: 'Pause reminder' }).first().click();

  const chooser = page.getByRole('dialog', { name: 'Pause: Internet' });
  await expect(chooser).toBeVisible();
  await chooser.getByRole('button', { name: /^Resume / }).first().click();
  await expect(chooser).toBeHidden();
  expect((await storedRule(page, 'Internet')).resume_month).toBe(monthsAhead(1));

  const badge = page.getByRole('button', { name: /^Paused, resumes .+: change when Internet resumes$/ });
  await expect(badge).toContainText(/RESUMES/);
  await badge.click();

  const change = page.getByRole('dialog', { name: 'Change pause: Internet' });
  await expect(change).toBeVisible();
  await change.getByLabel('Resume month').fill(monthsAhead(4));
  await change.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(change).toBeHidden();
  const saved = await storedRule(page, 'Internet');
  expect(saved.paused).toBe(true);
  expect(saved.resume_month).toBe(monthsAhead(4));
});

test('a pause that ends this month shows a one-time note', async ({ page }) => {
  await addRule(page, { name: 'Gym', paused: true, resume_month: monthsAhead(0) });
  await expect(page.getByText('Gym is back this month')).toBeVisible();
  // Not repeated when the rules load again.
  await addRule(page, { name: 'Other' });
  await expect(page.getByText('Other', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Gym is back this month')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('mm_resumed_reminders_seen'))).toContain(':' + monthsAhead(0));
});
