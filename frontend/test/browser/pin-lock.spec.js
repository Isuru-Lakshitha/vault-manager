import { test, expect } from '@playwright/test';

// The PIN lock's card is dark in both themes, so its text can't use the light
// theme's dark text color.
for (const theme of ['dark', 'light']) {
  test(`PIN lock: the app name is readable in the ${theme} theme`, async ({ page }) => {
    await page.goto('/test/browser/pin');
    const name = page.getByRole('heading', { name: 'VaultManager' });
    await name.waitFor();
    await page.evaluate((t) => document.body.classList.toggle('light-mode', t === 'light'), theme);
    const colors = () => name.evaluate((h) => [h, h.querySelector('span')].map((el) => getComputedStyle(el).webkitTextFillColor));
    await expect.poll(colors).toEqual(['rgb(232, 234, 237)', 'rgb(232, 234, 237)']);
  });
}
