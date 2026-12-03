import { test, expect } from '@playwright/test';

const savedFeedback = (page) => page.evaluate(async () => {
  const { getDocs, collection, db } = window.__vmDb;
  const snap = await getDocs(collection(db, 'users', 'browser-test', 'feedback'));
  return snap.docs.map((d) => d.data());
});

// Settings → Send feedback saves a note under the signed-in user.
test('settings: send feedback saves it under the user and clears the box', async ({ page }) => {
  await page.goto('/test/browser/settings');
  await page.getByText('Send feedback', { exact: true }).first().click();
  const box = page.getByLabel('What happened?');
  const send = page.getByRole('button', { name: 'Send feedback' });
  await expect(box).toBeVisible();

  // Nothing (or only spaces) typed: Send stays off and nothing is saved.
  await expect(send).toBeDisabled();
  await box.fill('   ');
  await expect(send).toBeDisabled();

  await box.fill('  The save button froze on the Bills page  ');
  await send.click();
  await expect(page.getByText('Thanks! Your feedback was sent.')).toBeVisible();
  await expect(box).toHaveValue('');

  const saved = await savedFeedback(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].message).toBe('The save button froze on the Bills page');
  expect(saved[0].platform).toBe('web');
  expect(saved[0].created_at).toBeTruthy();
  expect(Object.keys(saved[0]).sort()).toEqual(['app_version', 'created_at', 'message', 'platform', 'ua']);
});

test('settings: feedback box stops at 2000 characters', async ({ page }) => {
  await page.goto('/test/browser/settings');
  await page.getByText('Send feedback', { exact: true }).first().click();
  const box = page.getByLabel('What happened?');
  await box.fill('x'.repeat(2100));
  await expect(box).toHaveValue('x'.repeat(2000));
  await expect(page.getByText('2000/2000')).toBeVisible();
});

test('settings: feedback sent while offline says it will go when back online', async ({ page, context }) => {
  await page.goto('/test/browser/settings');
  await page.getByText('Send feedback', { exact: true }).first().click();
  await context.setOffline(true);
  await page.getByLabel('What happened?').fill('Offline note');
  await page.getByRole('button', { name: 'Send feedback' }).click();
  await expect(page.getByText('Saved. It will be sent when you are back online.')).toBeVisible();
  await expect(page.getByLabel('What happened?')).toHaveValue('');
  await context.setOffline(false);
});
