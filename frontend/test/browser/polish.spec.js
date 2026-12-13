import { test, expect } from '@playwright/test';

test('the theme switch shows which theme is selected', async ({ page }) => {
  await page.goto('/test/browser/settings');
  await expect(page.locator('.theme-seg-pill')).toBeVisible();
});

test('the goals search box is wide enough to read', async ({ page }) => {
  await page.goto('/test/browser/goals');
  const box = await page.getByRole('searchbox', { name: 'Search goals' }).boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(180);
});
