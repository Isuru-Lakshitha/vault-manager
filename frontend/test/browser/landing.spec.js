import { test, expect } from '@playwright/test';

// The landing page: text and buttons first, 3D only on wide screens.
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/DevTools|\[vite\]|favicon|WebGL|GPU stall/i.test(m.text())) errors.push(m.text()); });
  return errors;
};

test('main heading and both buttons lead to sign-up and sign-in', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/test/browser/landing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/one private vault/);
  const hero = page.locator('.lp-hero');
  await expect(hero.getByRole('link', { name: /create free account/i })).toHaveAttribute('href', '/dashboard?signup=1');
  await expect(hero.getByRole('link', { name: /^sign in$/i })).toHaveAttribute('href', '/dashboard');
  await expect(page.getByRole('link', { name: 'Read the privacy policy' })).toHaveAttribute('href', '/privacy');
  expect(errors).toEqual([]);
});

test('3D vault on wide screens; the still card on phones', async ({ page }, info) => {
  const errors = watch(page);
  await page.goto('/test/browser/landing');
  if (info.project.name === 'mobile') {
    await page.waitForTimeout(3000);
    await expect(page.locator('.lp-vault')).toHaveCount(0);
    await expect(page.locator('.lp-card')).toBeVisible();
  } else {
    await expect.poll(() => page.locator('.lp-vault').getAttribute('data-status'), { timeout: 15000 }).toMatch(/ready|unsupported/);
  }
  expect(errors).toEqual([]);
});

test('Data Saver keeps the 3D off', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'phones never load it');
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  await page.goto('/test/browser/landing');
  await page.waitForTimeout(3000);
  await expect(page.locator('.lp-vault')).toHaveCount(0);
});

test('the sign-up link opens the sign-up form', async ({ page }) => {
  await page.goto('/test/browser/login?signup=1');
  await expect(page.getByRole('heading', { name: 'Create your vault' })).toBeVisible();
});

test('back-to-top button appears after scrolling and returns to the top', async ({ page }) => {
  await page.goto('/test/browser/landing');
  const btn = page.getByRole('button', { name: 'Back to top' });
  await expect(btn).toHaveCount(0); // hidden from assistive tech at the top
  await page.locator('#privacy').scrollIntoViewIfNeeded();
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => page.evaluate(() => Math.max(window.scrollY, document.body.scrollTop))).toBeLessThan(5);
  await expect(page.locator('.lp-logo')).toBeFocused();
});

test('back-to-top also works when the body is the scroller (phones)', async ({ page }) => {
  await page.goto('/test/browser/landing');
  await page.addStyleTag({ content: 'html, body { height: 100%; overflow-y: auto; }' });
  const btn = page.getByRole('button', { name: 'Back to top' });
  await page.locator('#privacy').scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeGreaterThan(500);
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => page.evaluate(() => document.body.scrollTop)).toBeLessThan(5);
});
