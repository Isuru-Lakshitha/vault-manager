import { test, expect } from '@playwright/test';

// Home-screen shortcuts ("Add income" / "Add expense") open Quick Add on the
// right type with the cursor already in the amount box.
test('quick add shortcut: opens on Income with the amount box focused', async ({ page }) => {
  await page.goto('/test/browser/accounts?action=quick-add&type=income');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const amount = dialog.getByLabel('Transaction amount');
  await expect(amount).toBeFocused();
  await expect(dialog.getByRole('button', { name: '💰 Income', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: '💸 Expense', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await amount.pressSequentially('1500');
  await expect(amount).toHaveValue('1,500');
});

test('quick add shortcut: plain shortcut opens on Expense', async ({ page }) => {
  await page.goto('/test/browser/accounts?action=quick-add');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Transaction amount')).toBeFocused();
  await expect(dialog.getByRole('button', { name: '💸 Expense', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
